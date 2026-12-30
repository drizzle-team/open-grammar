import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { grammar as queryGrammar, queryStatements } from '../../dialects/postgres/grammar/query.ts';
import { grammarPath } from '../../dialects/postgres/import/bison.ts';
import { nestedListKinds } from '../../dialects/postgres/src/ast/cst.ts';
import { checkedProductions } from '../../dialects/postgres/src/checks/index.ts';
import { queryChecks } from '../../dialects/postgres/src/checks/queries.ts';
import { tables as postgresTables } from '../../dialects/postgres/src/generated/tables.ts';
import { tables as queryTables } from '../../dialects/postgres/src/query/generated/tables.ts';
import { ast } from '../../dialects/postgres/src/query/index.ts';
import { bisonPath, runBison } from '../../generator/bison/bison.ts';
import { compareWithBisonReport } from '../../generator/bison/compare.ts';
import { compileGrammar } from '../../generator/compile.ts';
import { buildTables } from '../../generator/main.ts';
import { grammarOf } from '../../shared/parser/parser.ts';
import { rightSideOfRule, type Tables } from '../../shared/parser/tables.ts';

const skip = existsSync(bisonPath)
	? false
	: `Bison is not installed at ${bisonPath}. Set BISON to the path of Bison 3.8.2.`;

const statements = ['SelectStmt', 'ViewStmt', 'CreateMatViewStmt'];

/**
 * Keeps the alternatives of one rule of the grammar text for which `keep` is true. It works on the layout of gram.y:
 * every alternative after the first starts on a line with three tabs and a bar.
 */
function keepAlternatives(text: string, rule: string, keep: (alternative: string) => boolean): string {
	const start = text.indexOf(`\n${rule}:`) + 1;
	const end = text.indexOf('\n\t\t;', start);
	assert.ok(start > 0 && end > start, `The rule ${rule} is missing in the grammar text.`);
	const alternatives = text
		.slice(start + rule.length + 1, end)
		.split(/\n(?=\t\t\t\| )/)
		.map((alternative) => alternative.replace(/^\s*\|?\s*/, ''));
	const kept = alternatives.filter(keep);
	return `${text.slice(0, start)}${rule}:\n\t\t\t${kept.join('\n\t\t\t| ')}${text.slice(end)}`;
}

/** The modes of the query dialect. */
const queryModes = ['MODE_TYPE_NAME'];

/** The gram.y text with only the statement kinds and modes of the query dialect. Bison removes the rules that are no longer used. */
function queryGrammarText(): string {
	let text = readFileSync(grammarPath, 'utf8');
	text = keepAlternatives(
		text,
		'stmt',
		(alternative) => alternative.startsWith('/*EMPTY*/') || statements.includes(alternative.split(/\s/)[0]),
	);
	text = keepAlternatives(text, 'toplevel_stmt', (alternative) => !alternative.startsWith('TransactionStmtLegacy'));
	return keepAlternatives(
		text,
		'parse_toplevel',
		(alternative) => !alternative.startsWith('MODE_') || queryModes.includes(alternative.split(/\s/)[0]),
	);
}

function ruleText(tables: Tables, rule: number): string {
	return `${tables.symbolNames[tables.r1[rule]]}: ${
		Array.from(rightSideOfRule(tables, rule), (symbol) => tables.symbolNames[symbol]).join(' ')
	}`;
}

/** The production texts of each rule, in the order of the tables. */
function productionsByRule(tables: Tables): Map<string, string[]> {
	const result = new Map<string, string[]>();
	for (let rule = 2; rule <= tables.ruleCount; rule++) {
		const name = tables.symbolNames[tables.r1[rule]];
		const list = result.get(name) ?? [];
		list.push(ruleText(tables, rule));
		result.set(name, list);
	}
	return result;
}

test('every rule of the query tables has the productions of gram.y in the same order, apart from the start rules', () => {
	// The grammar checks and the AST builders find a production by its alternative index or its text, so both must match.
	const full = productionsByRule(postgresTables);
	const differences: string[] = [];
	for (const [rule, productions] of productionsByRule(queryTables)) {
		// `gram.y` has no rule for `CURRENT OF c`, so only the query tables have `current_of_clause`.
		if (rule === 'stmt' || rule === 'toplevel_stmt' || rule === 'parse_toplevel' || rule === 'current_of_clause') {
			continue;
		}
		if (productions.join('\n') !== full.get(rule)?.join('\n')) differences.push(rule);
	}
	assert.deepEqual(differences, []);
});

test('the query dialect has exactly the checks of the rules that its tables hold', () => {
	const queryRules = new Set(queryTables.symbolNames.slice(queryTables.terminalCount));
	const key = (production: { readonly rule: string; readonly alternative: number }): string =>
		`${production.rule}:${production.alternative}`;
	assert.deepEqual(
		queryChecks.map(key).sort(),
		checkedProductions.filter((production) => queryRules.has(production.rule)).map(key).sort(),
	);
});

test('the start tokens of the query tables are the start tokens of the definitions', () => {
	const starts = productionsByRule(queryTables).get('parse_toplevel')!.flatMap((production) =>
		production.match(/MODE_\w+/) ?? []
	);
	// The definitions of the node kinds of one rule have the same start token.
	assert.deepEqual([...new Set(Object.values(ast).map(({ mode }) => mode))].sort(), starts.sort());
});

/** The list rules that nest once per item, as `childrenOfKind` must know them. */
function findNestedListKinds(tables: Tables): string[] {
	const { splicePositions } = grammarOf(tables);
	const sides = new Map<number, number>();
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		const left = tables.r1[rule];
		const right = rightSideOfRule(tables, rule);
		const count = right.filter((symbol) => symbol === left).length;
		if (count === 0) continue;
		let side = -1;
		if (splicePositions[rule] === 0 && count === 1) {
			side = right[0] === left
				? 0
				: right[right.length - 1] === left
				? 1
				: -1;
		}
		const previous = sides.get(left);
		sides.set(left, previous === undefined || previous === side ? side : -1);
	}
	return [...sides].filter(([, side]) => side >= 0).map(([symbol]) => tables.symbolNames[symbol]).sort();
}

test('the nested list kinds of the CST helpers are those of the Postgres tables and a subset of them for the query tables', () => {
	assert.deepEqual(findNestedListKinds(postgresTables), [...nestedListKinds].sort());
	const queryRules = new Set(queryTables.symbolNames.slice(queryTables.terminalCount));
	assert.deepEqual(
		findNestedListKinds(queryTables),
		[...nestedListKinds].filter((kind) => queryRules.has(kind)).sort(),
	);
});

const buildQuery = (): ReturnType<typeof buildTables> => buildTables(compileGrammar(queryGrammar).grammar);

test('the query definition keeps the statements and the modes that the Bison comparison removes from gram.y', () => {
	const kept = compileGrammar(queryGrammar).grammar.productions.filter((production) =>
		production.ruleName === 'stmt' && production.symbols.length === 1
	).map((production) => production.symbols[0]);
	assert.deepEqual(kept.sort(), [...statements].sort());
	assert.deepEqual(queryGrammar.modes?.map((item) => item.name), queryModes);
});

test('the committed query tables equal a fresh build of the query definition', () => {
	const { tables } = buildQuery();
	// The file stores an array in an Int16Array when its values fit, and the build gives Int32Array.
	const plain = (value: unknown): unknown => (ArrayBuffer.isView(value) ? Array.from(value as Int32Array) : value);
	for (const key of Object.keys(tables) as (keyof Tables)[]) {
		assert.deepEqual(plain(queryTables[key]), plain(tables[key]), `The field ${key} differs. Run bun run generate.`);
	}
});

test('the query statements give the same actions and gotos as Bison on the restricted gram.y', { skip }, () => {
	const dir = mkdtempSync(join(tmpdir(), 'open-grammar-query-bison-'));
	let xml: string;
	try {
		const path = join(dir, 'gram.y');
		writeFileSync(path, queryGrammarText());
		xml = runBison(path).report;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
	// gram.y has no start token for the other definitions of `ast`, so the comparison takes the grammar without them.
	const { automaton, tables } = buildTables(compileGrammar(queryStatements).grammar);
	assert.deepEqual(compareWithBisonReport(automaton, tables, xml), []);
});
