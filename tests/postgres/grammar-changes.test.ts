import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
	a_expr,
	CHECKPOINT,
	CheckPointStmt,
	CURRENT,
	cursor_name,
	Iconst,
	IDENT,
	LIMIT,
	limit_clause,
	OF,
	opt_float,
	opt_utility_option_list,
	postgresGrammar,
	precedence,
	select_limit_value,
	stmt,
	TABLE,
	WHERE,
	where_clause,
} from '../../dialects/postgres/grammar/postgres.ts';
import { grammarPath } from '../../dialects/postgres/import/bison.ts';
import { parse } from '../../dialects/postgres/src/dialect.ts';
import { createDocument, createDocumentWith } from '../../dialects/postgres/src/document.ts';
import { tables as postgresTables } from '../../dialects/postgres/src/generated/tables.ts';
import { createPostgresDialect, type Keyword, type PostgresDialect } from '../../dialects/postgres/src/index.ts';
import { tokenValue } from '../../dialects/postgres/src/lexer.ts';
import { bisonPath, runBison } from '../../generator/bison/bison.ts';
import {
	compareWithBisonReport,
	findChangedProductions,
	renderBisonGrammar,
	reportProductions,
} from '../../generator/bison/compare.ts';
import { compileGrammar } from '../../generator/compile.ts';
import { buildTables } from '../../generator/main.ts';
import {
	addAlternatives,
	addPrecedence,
	bindsLike,
	choice,
	defineGrammar,
	keyword,
	left,
	nothing,
	optional,
	removeAlternatives,
	removeRule,
	replacePrecedence,
	replaceRule,
	rule,
	sequence,
	token,
} from '../../generator/rules.ts';
import { type CstElement, type CstNode, type ParseResult, parseWith, type Tables } from '../../shared/parser/index.ts';
import { archiveOnly, purgeOnly } from './fixtures/changes/dialects.ts';
import * as purge from './fixtures/changes/purge.ts';

const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dialectsFile = join(repositoryDir, 'tests', 'postgres', 'fixtures', 'changes', 'dialects.ts');
const outputDir = mkdtempSync(join(tmpdir(), 'open-grammar-changes-'));
const skipBison = existsSync(bisonPath)
	? false
	: `Bison is not installed at ${bisonPath}. Set BISON to the path of Bison 3.8.2.`;

interface GeneratorRun {
	readonly exitCode: number;
	readonly stderr: string;
}

function runGenerator(dialect: string, output: string, options: readonly string[] = []): Promise<GeneratorRun> {
	const args = [
		join(repositoryDir, 'generator', 'main.ts'),
		'--grammar',
		dialectsFile,
		'--export',
		dialect,
		...options,
		'--output',
		output,
	];
	return new Promise((resolve) => {
		execFile(process.execPath, args, { encoding: 'utf8' }, (error, _stdout, stderr) => {
			resolve({ exitCode: error === null ? 0 : typeof error.code === 'number' ? error.code : 1, stderr });
		});
	});
}

let firstOrder: GeneratorRun;
let secondOrder: GeneratorRun;
let conflict: GeneratorRun;
let subset: GeneratorRun;
let tables: Tables;
let dialect: PostgresDialect;

// Each build of gram.y takes about 1.5 seconds, so the builds run in parallel processes.
before(async () => {
	[firstOrder, secondOrder, conflict, subset] = await Promise.all([
		runGenerator('purgeFirst', join(outputDir, 'first')),
		runGenerator('compressedFirst', join(outputDir, 'second')),
		runGenerator('conflicting', join(outputDir, 'conflict')),
		runGenerator('purgeOnly', join(outputDir, 'subset'), ['--statements', 'PurgeStmt,SelectStmt', '--modes', 'none']),
	]);
	assert.equal(firstOrder.exitCode, 0, firstOrder.stderr);
	tables = ((await import(pathToFileURL(join(outputDir, 'first', 'tables.ts')).href)) as { tables: Tables }).tables;
	const { keywords } = (await import(pathToFileURL(join(outputDir, 'first', 'keywords.ts')).href)) as {
		keywords: readonly Keyword[];
	};
	dialect = createPostgresDialect({ tables, keywords });
});

after(() => rmSync(outputDir, { recursive: true, force: true }));

function statementNode(result: ParseResult): CstNode {
	const toplevel = (result.statements[0].cst.children[0] as CstNode).children[0] as CstNode;
	return (toplevel.children[0] as CstNode).children[0] as CstNode;
}

function findNode(element: CstElement, kind: string): CstNode | undefined {
	if (element.type === 'token') return undefined;
	if (element.kind === kind) return element;
	for (const child of element.children) {
		const found = findNode(child, kind);
		if (found !== undefined) return found;
	}
	return undefined;
}

function tokenKinds(element: CstElement): string[] {
	if (element.type === 'token') return [element.kind];
	return element.children.flatMap((child) => tokenKinds(child));
}

const newStatements = [
	'PURGE TABLE public.events',
	'CREATE TABLE t (a int) TABLESPACE fast COMPRESSED',
	'CREATE INDEX i ON t (a) TABLESPACE fast COMPRESSED',
];

test('the statements of the change sets parse with the derived dialect', () => {
	const purge = parseWith(dialect, newStatements[0]);
	assert.deepEqual(purge.errors, []);
	assert.equal(statementNode(purge).kind, 'PurgeStmt');
	assert.deepEqual(tokenKinds(statementNode(purge)), ['PURGE', 'TABLE', 'IDENT', '.', 'IDENT']);

	for (const source of newStatements.slice(1)) {
		const result = parseWith(dialect, source);
		assert.deepEqual(result.errors, [], source);
		const option = findNode(result.statements[0].cst, 'OptTableSpace');
		assert.ok(option !== undefined, source);
		assert.deepEqual(tokenKinds(option), ['TABLESPACE', 'IDENT', 'COMPRESSED'], source);
	}
	assert.equal(statementNode(parseWith(dialect, newStatements[1])).kind, 'CreateStmt');
	assert.equal(statementNode(parseWith(dialect, newStatements[2])).kind, 'IndexStmt');
});

test('a document of the derived dialect parses and completes the new statement', () => {
	const document = createDocumentWith(dialect, 'PURGE TABLE events; SELECT 1');
	assert.deepEqual(document.errors, []);
	assert.equal(document.statements.length, 2);
	assert.ok(document.expectedAt(0).includes('PURGE'));
	assert.ok(document.suggest(0).suggestions.some((suggestion) => suggestion.label === 'PURGE TABLE'));
	document.update('PURGE TABLE events; PURGE TABLE logs');
	assert.deepEqual(document.errors, []);
	assert.ok(!createDocument('').suggest(0).suggestions.some((suggestion) => suggestion.label.startsWith('PURGE')));
});

test('the same statements are syntax errors for Postgres in the same process', () => {
	for (const source of newStatements) {
		assert.equal(parse(source).errors[0]?.kind, 'syntax', source);
		assert.deepEqual(parseWith(dialect, source).errors, [], source);
	}
});

test('the new keywords stay usable as names', () => {
	const source = 'SELECT purge, compressed FROM purge.compressed AS purge';
	assert.deepEqual(parseWith(dialect, source).errors, []);
	assert.deepEqual(parse(source).errors, []);
	const [word] = dialect.tokenize('Purge').tokens;
	assert.equal(word.kind, 'PURGE');
	assert.equal(tokenValue('Purge', word), 'purge');
});

test('SQL without the new words gives the same errors and the same tree in both dialects', () => {
	const entries = JSON.parse(
		readFileSync(join(repositoryDir, 'tests', 'postgres', 'conformance', 'corpus.json'), 'utf8'),
	) as { sql: string }[];
	let compared = 0;
	for (let index = 0; index < entries.length; index += 5) {
		const sql = entries[index].sql;
		if (/purge|compressed/i.test(sql)) continue;
		const plain = parse(sql);
		const derived = parseWith(dialect, sql);
		assert.deepEqual(derived.errors, plain.errors, sql);
		assert.deepEqual(derived.statements, plain.statements, sql);
		compared++;
	}
	assert.ok(compared > 10000);
});

test('the order of the change sets does not change the output', () => {
	assert.equal(secondOrder.exitCode, 0, secondOrder.stderr);
	for (const file of ['tables.ts', 'keywords.ts']) {
		const withoutHeader = (text: string): string => text.slice(text.indexOf('\n'));
		assert.equal(
			withoutHeader(readFileSync(join(outputDir, 'second', file), 'utf8')),
			withoutHeader(readFileSync(join(outputDir, 'first', file), 'utf8')),
			file,
		);
	}
});

test('the change sets keep the terminal numbers and the rule numbers of gram.y', () => {
	assert.deepEqual(
		tables.symbolNames.slice(0, postgresTables.terminalCount),
		postgresTables.symbolNames.slice(0, postgresTables.terminalCount),
	);
	for (let rule = 1; rule <= postgresTables.ruleCount; rule++) {
		assert.equal(
			tables.symbolNames[tables.r1[rule]],
			postgresTables.symbolNames[postgresTables.r1[rule]],
			`left side of rule ${rule}`,
		);
		const right = (source: Tables): string[] =>
			Array.from(
				source.ruleRightSides.subarray(source.ruleRightSideOffsets[rule], source.ruleRightSideOffsets[rule + 1]),
				(symbol) => source.symbolNames[symbol],
			);
		assert.deepEqual(right(tables), right(postgresTables), `right side of rule ${rule}`);
	}
	assert.equal(tables.terminalCount, postgresTables.terminalCount + 2);
});

test('a change set that adds a conflict stops the generator with a message that names the conflict', () => {
	assert.equal(conflict.exitCode, 1);
	assert.match(conflict.stderr, /reduce\/reduce conflicts/);
	assert.match(
		conflict.stderr,
		/reduce\/reduce on \S+: a_expr: TRANSIENT \(tests\/postgres\/fixtures\/changes\/conflict\.ts, line 7\); unreserved_keyword: TRANSIENT \(tests\/postgres\/fixtures\/changes\/conflict\.ts, line 5\)/,
	);
});

test('a change set combines with a subset of the statement kinds', async () => {
	assert.equal(subset.exitCode, 0, subset.stderr);
	const subsetTables =
		((await import(pathToFileURL(join(outputDir, 'subset', 'tables.ts')).href)) as { tables: Tables }).tables;
	const { keywords } = (await import(pathToFileURL(join(outputDir, 'subset', 'keywords.ts')).href)) as {
		keywords: readonly Keyword[];
	};
	assert.ok(keywords.some((keyword) => keyword.token === 'PURGE'));
	const subsetDialect = createPostgresDialect({ tables: subsetTables, keywords });
	const result = parseWith(subsetDialect, 'PURGE TABLE events; select a from events; create table t (a int)');
	assert.deepEqual(
		result.statements.map((statement) =>
			statement.errors[0]?.message ?? statementNode({ ...result, statements: [statement] }).kind
		),
		['PurgeStmt', 'SelectStmt', 'syntax error at or near "create"'],
	);
});

test('without change sets the result is exactly the imported Postgres grammar', () => {
	const plain = compileGrammar(postgresGrammar);
	const derived = compileGrammar(defineGrammar({ base: postgresGrammar, changes: [] }));
	assert.deepEqual(derived.grammar, plain.grammar);
	assert.deepEqual([derived.changedRules.size, derived.addedRules.size, derived.removedRules.length], [0, 0, 0]);
});

test('with one change set, every rule that no change touches still has the productions that Bison reads from gram.y', {
	skip: skipBison,
}, () => {
	const compiled = compileGrammar(purgeOnly);
	const touched = new Set([...compiled.changedRules.keys(), ...compiled.addedRules, ...compiled.removedRules]);
	assert.deepEqual([...touched].sort(), ['PurgeStmt', 'bare_label_keyword', 'stmt', 'unreserved_keyword']);
	assert.deepEqual(
		findChangedProductions(compiled.grammar, reportProductions(runBison(grammarPath).report), touched),
		[],
	);
	assert.ok(
		findChangedProductions(compiled.grammar, reportProductions(runBison(grammarPath).report), new Set()).includes(
			'stmt',
		),
		'The comparison must see the changed rule.',
	);
});

test(
	'with one change set, the tables equal the parser that Bison builds from the changed rules',
	{ skip: skipBison },
	() => {
		const compiled = compileGrammar(purgeOnly);
		const dir = mkdtempSync(join(tmpdir(), 'open-grammar-change-bison-'));
		try {
			const path = join(dir, 'grammar.y');
			writeFileSync(path, renderBisonGrammar(compiled.grammar));
			const { automaton, tables: changedTables } = buildTables(compiled.grammar);
			assert.deepEqual(compareWithBisonReport(automaton, changedTables, runBison(path).report), []);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	},
);

test('an inline list and an inline optional part become helper rules with generated names', async () => {
	const output = join(outputDir, 'archive');
	const run = await runGenerator('archiveOnly', output);
	assert.equal(run.exitCode, 0, run.stderr);
	const archiveTables = ((await import(pathToFileURL(join(output, 'tables.ts')).href)) as { tables: Tables }).tables;
	const { keywords } = (await import(pathToFileURL(join(output, 'keywords.ts')).href)) as {
		keywords: readonly Keyword[];
	};
	const archiveDialect = createPostgresDialect({ tables: archiveTables, keywords });
	const shape = (
		element: CstElement,
	): string => (element.type === 'token' ? element.kind : `${element.kind}(${element.children.map(shape).join(' ')})`);
	const withCascade = parseWith(archiveDialect, 'ARCHIVE TABLE a, b CASCADE');
	assert.deepEqual(withCascade.errors, []);
	assert.equal(
		shape(statementNode(withCascade)),
		'ArchiveStmt(ARCHIVE TABLE ArchiveStmt_qualified_name_list(qualified_name(ColId(IDENT)) , qualified_name(ColId(IDENT))) ArchiveStmt_optional_CASCADE(CASCADE))',
	);
	const withoutCascade = parseWith(archiveDialect, 'ARCHIVE TABLE a');
	assert.equal(
		shape(statementNode(withoutCascade)),
		'ArchiveStmt(ARCHIVE TABLE ArchiveStmt_qualified_name_list(qualified_name(ColId(IDENT))) ArchiveStmt_optional_CASCADE())',
	);
	assert.deepEqual([...compileGrammar(archiveOnly).addedRules].sort(), [
		'ArchiveStmt',
		'ArchiveStmt_optional_CASCADE',
		'ArchiveStmt_qualified_name_list',
	]);
});

/** The message of the error that compiling the change sets throws. */
function compileError(...changes: Record<string, unknown>[]): string {
	try {
		compileGrammar(defineGrammar({ base: postgresGrammar, changes }));
	} catch (error) {
		return (error as Error).message;
	}
	assert.fail('The change sets compile without an error.');
}

test('a removed alternative that the rule does not have stops the build and lists the alternatives of the rule', () => {
	const message = compileError({ removeMissing: removeAlternatives(stmt, a_expr) });
	assert.match(
		message,
		/^The change removeAlternatives \(removeMissing, tests\/postgres\/grammar-changes\.test\.ts line \d+\) removes the alternative "stmt: a_expr", but stmt has no such alternative\. Its alternatives are:\n  stmt: AlterEventTrigStmt\n/,
	);
});

test('a replaced rule whose expected alternatives changed stops the build with both lists', () => {
	const message = compileError({
		newWhere: replaceRule(where_clause, {
			expected: optional(sequence(WHERE, a_expr, CURRENT)),
			replacement: sequence(WHERE, a_expr),
		}),
	});
	assert.match(
		message,
		/^The change replaceRule \(newWhere, tests\/postgres\/grammar-changes\.test\.ts line \d+\) expects other alternatives of where_clause than the base grammar has\./,
	);
	assert.match(
		message,
		/Expected:\n  where_clause: WHERE a_expr CURRENT_P\n  where_clause: %empty\nFound:\n  where_clause: WHERE a_expr\n  where_clause: %empty$/,
	);
	const fits = compileGrammar(
		defineGrammar({
			base: postgresGrammar,
			changes: [{
				newWhere: replaceRule(where_clause, {
					expected: optional(sequence(WHERE, a_expr)),
					replacement: choice(sequence(WHERE, a_expr), sequence(WHERE, CURRENT, OF, cursor_name), nothing),
				}),
			}],
		}),
	);
	assert.deepEqual(
		fits.grammar.productions.filter((item) => item.ruleName === 'where_clause').map((item) => item.text),
		['where_clause: WHERE a_expr', 'where_clause: WHERE CURRENT_P OF cursor_name', 'where_clause: %empty'],
	);
});

test('a rule that two change sets add stops the build and names both places', () => {
	const first = { PurgeStmt: rule(() => sequence(TABLE)) };
	const second = { PurgeStmt: rule(() => sequence(TABLE, TABLE)) };
	assert.match(
		compileError(first, second),
		/^Two rules are named PurgeStmt: tests\/postgres\/grammar-changes\.test\.ts line \d+ and tests\/postgres\/grammar-changes\.test\.ts line \d+\. Give one of them another name\.$/,
	);
});

test('a change of a rule that the base does not have, or a rule without a name, stops the build', () => {
	const unnamed = rule(() => TABLE);
	assert.match(
		compileError({ addToNew: addAlternatives(unnamed, TABLE) }),
		/^The change addAlternatives \(addToNew, tests\/postgres\/grammar-changes\.test\.ts line \d+\) changes a rule that the base grammar does not have\./,
	);
	assert.match(
		compileError({ addUnnamed: addAlternatives(stmt, unnamed) }),
		/^The rule of tests\/postgres\/grammar-changes\.test\.ts line \d+ has no name\. Export it from its module/,
	);
	const hidden = keyword('hidden', 'unreserved', 'bare label');
	assert.match(
		compileError({ addHidden: addAlternatives(stmt, hidden) }),
		/^The keyword hidden of tests\/postgres\/grammar-changes\.test\.ts line \d+ is used by a change, but no change set exports it\./,
	);
});

test('two change sets that replace and extend the same rule stop the build and name both changes, in any order', () => {
	const replacing = {
		onlyWhere: replaceRule(where_clause, {
			expected: optional(sequence(WHERE, a_expr)),
			replacement: sequence(WHERE, a_expr),
		}),
	};
	const extending = { whereOf: addAlternatives(where_clause, sequence(WHERE, CURRENT, OF, cursor_name)) };
	const message = compileError(replacing, extending);
	assert.match(
		message,
		/^The rule where_clause has two changes that do not combine: replaceRule \(onlyWhere, tests\/postgres\/grammar-changes\.test\.ts line \d+\) and addAlternatives \(whereOf, tests\/postgres\/grammar-changes\.test\.ts line \d+\)\./,
	);
	assert.equal(compileError(extending, replacing), message);
});

test('the same keyword in two change sets stops the build', () => {
	const again = { PURGE: keyword('purge', 'unreserved', 'bare label') };
	assert.match(
		compileError(purge, again),
		/^The keyword token PURGE is declared twice: tests\/postgres\/fixtures\/changes\/purge\.ts line 5 and tests\/postgres\/grammar-changes\.test\.ts line \d+\.$/,
	);
});

test('a removed alternative in the middle of a rule removes the rule that only it used', () => {
	const compiled = compileGrammar(
		defineGrammar({ base: postgresGrammar, changes: [{ noCheckpoint: removeAlternatives(stmt, CheckPointStmt) }] }),
	);
	assert.ok(!compiled.grammar.productions.some((item) => item.text === 'stmt: CheckPointStmt'));
	assert.deepEqual(
		compiled.removedRules,
		['CheckPointStmt'],
		'A rule that the start rule no longer reaches is removed.',
	);
});

test('a grammar check runs on its own alternative after a change removes or reorders the alternatives before it', () => {
	const changes = {
		noShortLimit: removeAlternatives(limit_clause, sequence(LIMIT, select_limit_value)),
		emptyFloatFirst: replaceRule(opt_float, {
			expected: optional(sequence('(', Iconst, ')')),
			replacement: choice(nothing, sequence('(', Iconst, ')')),
		}),
	};
	const compiled = compileGrammar(defineGrammar({ base: postgresGrammar, changes: [changes] }));
	const changed = createPostgresDialect({ tables: buildTables(compiled.grammar).tables });
	const messages = (source: string) => parseWith(changed, source).errors.map((error) => error.message);
	assert.deepEqual(messages('SELECT 1 LIMIT 1, 2'), ['LIMIT #,# syntax is not supported']);
	assert.deepEqual(messages('SELECT 1 FETCH FIRST 1 ROW ONLY'), []);
	assert.deepEqual(messages('(SELECT 1 FETCH FIRST 1 ROW ONLY) FETCH FIRST 2 ROWS ONLY'), [
		'multiple LIMIT clauses not allowed',
	]);
	assert.deepEqual(messages('SELECT 1::float(0)'), ['precision for type float must be at least 1 bit']);
	assert.deepEqual(messages('SELECT 1::float, 1::float(53)'), []);
});

test(
	'a change set that removes a rule, adds a token with a precedence level and uses it builds the parser that Bison builds',
	{ skip: skipBison },
	() => {
		const REPEAT = token('REPEAT_OPERATOR');
		const changes = {
			noCheckpoint: removeAlternatives(stmt, CheckPointStmt),
			noCheckpointRule: removeRule(CheckPointStmt, { expected: sequence(CHECKPOINT, opt_utility_option_list) }),
			repeatLevel: addPrecedence(left(REPEAT)),
			repeatExpression: addAlternatives(a_expr, bindsLike(REPEAT, sequence(a_expr, REPEAT, a_expr))),
		};
		const compiled = compileGrammar(defineGrammar({ base: postgresGrammar, changes: [changes] }));
		assert.ok(!compiled.grammar.nonterminals.includes('CheckPointStmt'));
		assert.deepEqual(compiled.removedRules, ['CheckPointStmt']);
		assert.equal(compiled.grammar.terminals.at(-1), 'REPEAT_OPERATOR');
		assert.equal(
			compiled.grammar.precedences.get('REPEAT_OPERATOR')?.level,
			Math.max(...[...compiled.grammar.precedences.values()].map((item) => item.level)),
		);
		const dir = mkdtempSync(join(tmpdir(), 'open-grammar-change-bison-'));
		try {
			const path = join(dir, 'grammar.y');
			writeFileSync(path, renderBisonGrammar(compiled.grammar));
			const { automaton, tables: changedTables } = buildTables(compiled.grammar);
			assert.deepEqual(compareWithBisonReport(automaton, changedTables, runBison(path).report), []);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	},
);

test('a change set that replaces the precedence levels changes how the operators group, and other expected levels stop the build', () => {
	const additive = precedence.findIndex((level) => level.tokens.includes('+'));
	const swapped = [
		...precedence.slice(0, additive),
		precedence[additive + 1],
		precedence[additive],
		...precedence.slice(additive + 2),
	];
	const compiled = compileGrammar(
		defineGrammar({
			base: postgresGrammar,
			changes: [{ swapped: replacePrecedence({ expected: precedence, replacement: swapped }) }],
		}),
	);
	const changed = createPostgresDialect({ tables: buildTables(compiled.grammar).tables });
	const expression = findNode(statementNode(parseWith(changed, 'SELECT 1 + 2 * 3')), 'a_expr');
	assert.equal(
		expression?.children[1].type === 'token' ? expression.children[1].kind : undefined,
		'*',
		'1 + 2 * 3 is (1 + 2) * 3 when + binds more strongly.',
	);
	assert.match(
		compileError({ wrong: replacePrecedence({ expected: precedence.slice(1), replacement: swapped }) }),
		/^The change replacePrecedence \(wrong, tests\/postgres\/grammar-changes\.test\.ts line \d+\) expects other precedence levels\. The base grammar has:\n/,
	);
});

test('a conflict with a rule of Postgres names the line of that rule in dialects/postgres/grammar/postgres.ts', () => {
	const compiled = compileGrammar(
		defineGrammar({ base: postgresGrammar, changes: [{ identifierExpression: addAlternatives(a_expr, IDENT) }] }),
	);
	const line =
		readFileSync(join(repositoryDir, 'dialects', 'postgres', 'grammar', 'postgres.ts'), 'utf8').split('\n').findIndex((
			text,
		) => text.startsWith('export const ColId = ')) + 1;
	assert.ok(line > 0);
	assert.throws(
		() => buildTables(compiled.grammar),
		new RegExp(
			`ColId: IDENT \\(dialects/postgres/grammar/postgres\\.ts, line ${line}\\); a_expr: IDENT \\(tests/postgres/grammar-changes\\.test\\.ts, line \\d+\\)`,
		),
	);
});
