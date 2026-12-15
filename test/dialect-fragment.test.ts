import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseWith, type CstElement, type CstNode, type Dialect, type ParseResult, type Tables } from '../src/core/index.ts';
import { tables as postgresTables } from '../src/postgres/generated/tables.ts';
import { createPostgresDialect, type Keyword, type PostgresDialect } from '../src/postgres/index.ts';
import { createDocument, createDocumentWith } from '../src/postgres/sql-document.ts';
import { parse } from '../src/postgres/parse.ts';
import { tokenValue } from '../src/postgres/lexer.ts';

const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const fragmentsDir = join(repositoryDir, 'test', 'fixtures', 'fragments');
const outputDir = mkdtempSync(join(tmpdir(), 'pg-parser-fragments-'));

interface GeneratorRun {
	readonly exitCode: number;
	readonly stderr: string;
}

function runGenerator(fragments: readonly string[], output: string, options: readonly string[] = []): Promise<GeneratorRun> {
	const args = [join(repositoryDir, 'generator', 'main.ts'), ...fragments.flatMap((name) => ['--fragment', join(fragmentsDir, name)]), ...options, '--output', output];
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
		runGenerator(['purge.y', 'compressed.y'], join(outputDir, 'first')),
		runGenerator(['compressed.y', 'purge.y'], join(outputDir, 'second')),
		runGenerator(['conflict.y'], join(outputDir, 'conflict')),
		runGenerator(['purge.y'], join(outputDir, 'subset'), ['--statements', 'PurgeStmt,SelectStmt', '--modes', 'none']),
	]);
	assert.equal(firstOrder.exitCode, 0, firstOrder.stderr);
	tables = ((await import(pathToFileURL(join(outputDir, 'first', 'tables.ts')).href)) as { tables: Tables }).tables;
	const { keywords } = (await import(pathToFileURL(join(outputDir, 'first', 'keywords.ts')).href)) as { keywords: readonly Keyword[] };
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

const newStatements = ['PURGE TABLE public.events', 'CREATE TABLE t (a int) TABLESPACE fast COMPRESSED', 'CREATE INDEX i ON t (a) TABLESPACE fast COMPRESSED'];

test('the statements of the fragments parse with the derived dialect', () => {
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
	assert.ok(document.suggest(0).suggestions.some((suggestion) => suggestion.label === 'PURGE'));
	document.update('PURGE TABLE events; PURGE TABLE logs');
	assert.deepEqual(document.errors, []);
	assert.ok(!createDocument('').suggest(0).suggestions.some((suggestion) => suggestion.label === 'PURGE'));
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
	const entries = JSON.parse(readFileSync(join(repositoryDir, 'test', 'conformance', 'corpus.json'), 'utf8')) as { sql: string }[];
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

test('the order of the fragments does not change the output', () => {
	assert.equal(secondOrder.exitCode, 0, secondOrder.stderr);
	for (const file of ['tables.ts', 'keywords.ts']) {
		assert.equal(readFileSync(join(outputDir, 'second', file), 'utf8'), readFileSync(join(outputDir, 'first', file), 'utf8'), file);
	}
});

test('the fragments keep the terminal numbers and the rule numbers of gram.y', () => {
	assert.deepEqual(tables.symbolNames.slice(0, postgresTables.terminalCount), postgresTables.symbolNames.slice(0, postgresTables.terminalCount));
	for (let rule = 1; rule <= postgresTables.ruleCount; rule++) {
		assert.equal(tables.symbolNames[tables.r1[rule]], postgresTables.symbolNames[postgresTables.r1[rule]], `left side of rule ${rule}`);
		const right = (source: Tables): string[] =>
			Array.from(source.ruleRightSides.subarray(source.ruleRightSideOffsets[rule], source.ruleRightSideOffsets[rule + 1]), (symbol) => source.symbolNames[symbol]);
		assert.deepEqual(right(tables), right(postgresTables), `right side of rule ${rule}`);
	}
	assert.equal(tables.terminalCount, postgresTables.terminalCount + 2);
});

test('a fragment that adds a conflict stops the generator with a message that names the conflict', () => {
	assert.equal(conflict.exitCode, 1);
	assert.match(conflict.stderr, /reduce\/reduce conflicts/);
	assert.match(conflict.stderr, /reduce\/reduce on \S+: a_expr: TRANSIENT \(conflict\.y, line 4\); unreserved_keyword: TRANSIENT \(conflict\.y, line 2\)/);
});

test('a fragment combines with a subset of the statement kinds', async () => {
	assert.equal(subset.exitCode, 0, subset.stderr);
	const subsetTables = ((await import(pathToFileURL(join(outputDir, 'subset', 'tables.ts')).href)) as { tables: Tables }).tables;
	const { keywords } = (await import(pathToFileURL(join(outputDir, 'subset', 'keywords.ts')).href)) as { keywords: readonly Keyword[] };
	assert.ok(keywords.some((keyword) => keyword.token === 'PURGE'));
	const subsetDialect = createPostgresDialect({ tables: subsetTables, keywords });
	const result = parseWith(subsetDialect, 'PURGE TABLE events; select a from events; create table t (a int)');
	assert.deepEqual(
		result.statements.map((statement) => statement.errors[0]?.message ?? statementNode({ ...result, statements: [statement] }).kind),
		['PurgeStmt', 'SelectStmt', 'syntax error at or near "create"'],
	);
});
