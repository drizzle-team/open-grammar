import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { bisonPath, readReport, runBison, symbolNameOf } from '../generator/bison/bison.ts';
import { buildTables, defaultSubsetModes, grammarPath } from '../generator/main.ts';
import { grammarOf } from '../src/core/parser.ts';
import { acceptAction, actionFor, defaultReductionOf, errorAction, gotoFor, nonterminalsWithGoto, rightSideOfRule, type Tables } from '../src/core/tables.ts';
import { queryChecks } from '../src/postgres/checks.ts';
import { nestedListKinds } from '../src/postgres/cst-helpers.ts';
import { tables as postgresTables } from '../src/postgres/generated/tables.ts';
import { tables as queryTables } from '../src/postgres/query/generated/tables.ts';
import { checkedProductions } from '../src/postgres/statement-checks.ts';

const skip = existsSync(bisonPath) ? false : `Bison is not installed at ${bisonPath}. Set BISON to the path of Bison 3.8.2.`;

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

/** The gram.y text with only the statement kinds and modes of the query dialect. Bison removes the rules that are no longer used. */
function queryGrammarText(): string {
	let text = readFileSync(grammarPath, 'utf8');
	text = keepAlternatives(text, 'stmt', (alternative) => alternative.startsWith('/*EMPTY*/') || statements.includes(alternative.split(/\s/)[0]));
	text = keepAlternatives(text, 'toplevel_stmt', (alternative) => !alternative.startsWith('TransactionStmtLegacy'));
	return keepAlternatives(text, 'parse_toplevel', (alternative) => !alternative.startsWith('MODE_') || defaultSubsetModes.includes(alternative.split(/\s/)[0]));
}

function ruleText(tables: Tables, rule: number): string {
	return `${tables.symbolNames[tables.r1[rule]]}: ${Array.from(rightSideOfRule(tables, rule), (symbol) => tables.symbolNames[symbol]).join(' ')}`;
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
		if (rule === 'stmt' || rule === 'toplevel_stmt' || rule === 'parse_toplevel') continue;
		if (productions.join('\n') !== full.get(rule)?.join('\n')) differences.push(rule);
	}
	assert.deepEqual(differences, []);
});

test('the query dialect has exactly the checks of the rules that its tables hold', () => {
	const queryRules = new Set(queryTables.symbolNames.slice(queryTables.terminalCount));
	const key = (production: { readonly rule: string; readonly alternative: number }): string => `${production.rule}:${production.alternative}`;
	assert.deepEqual(queryChecks.map(key).sort(), checkedProductions.filter((production) => queryRules.has(production.rule)).map(key).sort());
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
		if (splicePositions[rule] === 0 && count === 1) side = right[0] === left ? 0 : right[right.length - 1] === left ? 1 : -1;
		const previous = sides.get(left);
		sides.set(left, previous === undefined || previous === side ? side : -1);
	}
	return [...sides].filter(([, side]) => side >= 0).map(([symbol]) => tables.symbolNames[symbol]).sort();
}

test('the nested list kinds of the CST helpers are those of the Postgres tables and a subset of them for the query tables', () => {
	assert.deepEqual(findNestedListKinds(postgresTables), [...nestedListKinds].sort());
	const queryRules = new Set(queryTables.symbolNames.slice(queryTables.terminalCount));
	assert.deepEqual(findNestedListKinds(queryTables), [...nestedListKinds].filter((kind) => queryRules.has(kind)).sort());
});

test('the committed query tables equal a fresh build of the subset', () => {
	const { tables } = buildTables(readFileSync(grammarPath, 'utf8'), [], { statements, modes: defaultSubsetModes });
	// The file stores an array in an Int16Array when its values fit, and the build gives Int32Array.
	const plain = (value: unknown): unknown => (ArrayBuffer.isView(value) ? Array.from(value as Int32Array) : value);
	for (const key of Object.keys(tables) as (keyof Tables)[]) {
		assert.deepEqual(plain(queryTables[key]), plain(tables[key]), `The field ${key} differs. Run npm run generate.`);
	}
});

test('the query tables give the same actions and gotos as Bison on the restricted gram.y', { skip }, () => {
	const dir = mkdtempSync(join(tmpdir(), 'pg-parser-query-bison-'));
	let xml: string;
	try {
		const path = join(dir, 'gram.y');
		writeFileSync(path, queryGrammarText());
		xml = runBison(path).report;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
	const report = readReport(xml);
	const { automaton } = buildTables(readFileSync(grammarPath, 'utf8'), [], { statements, modes: defaultSubsetModes });
	const tables = queryTables;
	const mismatches: string[] = [];
	const addMismatch = (text: string): void => {
		if (mismatches.length < 20) mismatches.push(text);
	};

	// Bison lists its useless rules and nonterminals after the useful ones. Only the useful ones have a counterpart.
	const usefulRules = new Set([...xml.matchAll(/<rule number="(\d+)" usefulness="useful"/g)].map((match) => Number(match[1]) + 1));
	const bisonSymbolOf = new Map<string, number>();
	report.symbolNames.forEach((name, symbol) => bisonSymbolOf.set(symbolNameOf(name), symbol));
	const symbolMap = tables.symbolNames.map((name, symbol) => (symbol === 2 ? 2 : (bisonSymbolOf.get(name) ?? -1)));
	symbolMap.forEach((bisonSymbol, symbol) => {
		if (bisonSymbol < 0) addMismatch(`the symbol ${tables.symbolNames[symbol]} is missing in the Bison report`);
	});
	const bisonRuleText = (rule: number): string => {
		const { leftSide, rightSide } = report.rules[rule];
		return `${symbolNameOf(report.symbolNames[leftSide])}: ${rightSide.map((symbol) => symbolNameOf(report.symbolNames[symbol])).join(' ')}`;
	};
	const bisonRuleOf = new Map<string, number>();
	for (const rule of usefulRules) bisonRuleOf.set(rule === 1 ? 'accept' : bisonRuleText(rule), rule);
	const ruleMap = [0, 1];
	for (let rule = 2; rule <= tables.ruleCount; rule++) ruleMap.push(bisonRuleOf.get(ruleText(tables, rule)) ?? -1);
	assert.equal(usefulRules.size, tables.ruleCount, 'Bison keeps a different number of rules.');
	assert.equal(new Set(ruleMap.slice(1)).size, tables.ruleCount, 'Every rule must have its own Bison rule with the same text.');
	assert.ok(!ruleMap.includes(-1), 'Every rule must have a Bison rule with the same text.');

	const kernelOf = (state: number): string =>
		[...automaton.states[state].kernel]
			.map((item) => {
				const rule = automaton.itemRules[item];
				return `${ruleMap[rule]}.${item - automaton.ruleItemStarts[rule]}`;
			})
			.sort()
			.join(' ');
	const bisonKernels = xml
		.slice(xml.indexOf('<automaton>'))
		.split('<state number="')
		.slice(1)
		.map((chunk) => {
			const itemset = chunk.slice(chunk.indexOf('<itemset>'), chunk.indexOf('</itemset>'));
			return [...itemset.matchAll(/<item rule-number="(\d+)" dot="(\d+)"/g)]
				.filter((match) => match[2] !== '0' || match[1] === '0')
				.map((match) => `${Number(match[1]) + 1}.${match[2]}`)
				.sort()
				.join(' ');
		});
	const bisonStateOf = new Map(bisonKernels.map((kernel, state) => [kernel, state]));
	assert.equal(report.states.length, tables.stateCount, 'Bison builds a different number of states.');
	const stateMap = automaton.states.map((_, state) => bisonStateOf.get(kernelOf(state)) ?? -1);
	assert.ok(!stateMap.includes(-1), 'Every state must have a Bison state with the same kernel.');

	let actionCount = 0;
	for (let state = 0; state < tables.stateCount; state++) {
		const expected = report.states[stateMap[state]];
		if (state === tables.finalState) {
			assert.ok(expected.isAccepting, 'The final state must accept in the Bison report.');
			continue;
		}
		const actions = new Map<number, string>();
		for (const [terminal, target] of expected.shifts) actions.set(terminal, `shift ${target}`);
		for (const terminal of expected.errors) actions.set(terminal, 'error');
		for (const [terminal, rule] of expected.reductions) actions.set(terminal, `reduce ${rule}`);
		const defaultAction = expected.defaultReduction === 0 ? 'error' : `reduce ${expected.defaultReduction}`;
		for (let terminal = 0; terminal < tables.terminalCount; terminal++) {
			const action = actionFor(tables, state, terminal);
			const text =
				action === acceptAction ? `shift ${stateMap[tables.finalState]}` : action === errorAction ? 'error' : action > 0 ? `shift ${stateMap[action]}` : `reduce ${ruleMap[-action]}`;
			const expectedText = actions.get(symbolMap[terminal]) ?? defaultAction;
			if (text !== expectedText) addMismatch(`state ${state}, terminal ${tables.symbolNames[terminal]}: ${text} against ${expectedText}`);
			actionCount++;
		}
		const defaultReduction = defaultReductionOf(tables, state);
		if ((defaultReduction === 0 ? 0 : ruleMap[defaultReduction]) !== expected.defaultReduction) addMismatch(`state ${state}: the default reduction differs`);
		const gotos = Array.from(nonterminalsWithGoto(tables, state), (nonterminal) => `${symbolMap[nonterminal]}:${stateMap[gotoFor(tables, state, nonterminal)]}`).sort();
		const expectedGotos = expected.gotos.map(([nonterminal, target]) => `${nonterminal}:${target}`).sort();
		if (gotos.join() !== expectedGotos.join()) addMismatch(`state ${state}: gotos ${gotos} against ${expectedGotos}`);
	}
	assert.deepEqual(mismatches, []);
	assert.equal(actionCount, (tables.stateCount - 1) * tables.terminalCount);
});
