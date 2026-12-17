import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { formatText } from '../src/sqlite/libsql/format.ts';
import { createDocument, format, parse, utils, type SchemaDescription } from '../src/sqlite/libsql/index.ts';
import { createDocument as createSqliteDocument, format as formatSqlite, parse as parseSqlite } from '../src/sqlite/index.ts';
import { findDifferences, readAnswers } from '../tools/corpus/libsql.ts';
import { readCorpus } from '../tools/corpus/sqlite.ts';

/** The statements that libSQL adds to SQLite. */
const libsqlStatements = [
	'BEGIN READONLY',
	'BEGIN READONLY TRANSACTION',
	'CREATE TABLE t (a INTEGER PRIMARY KEY, b) RANDOM ROWID',
	'CREATE TABLE t (a) STRICT, RANDOM ROWID',
	"CREATE FUNCTION f LANGUAGE wasm AS 'body'",
	"CREATE FUNCTION IF NOT EXISTS f LANGUAGE wasm AS x'0061736d'",
	'DROP FUNCTION f',
	'DROP FUNCTION IF EXISTS f',
	'CREATE INDEX i USING vector ON t (b)',
	'CREATE UNIQUE INDEX IF NOT EXISTS main.i USING a, b ON t (b) WHERE b > 0',
	'ALTER TABLE t ALTER COLUMN b TO b TEXT NOT NULL DEFAULT 1',
	'ALTER TABLE main.t ALTER COLUMN b TO c',
	'ALTER TABLE t ALTER COLUMN b INT TO c TEXT',
	"EXPLAIN CREATE FUNCTION f LANGUAGE wasm AS 'body'",
];

const sqlite = new DatabaseSync(':memory:');

/** The message of node:sqlite for a statement that its parser rejects, or null when it parses. */
function sqliteSyntaxError(sql: string): string | null {
	try {
		sqlite.prepare(sql);
		return null;
	} catch (error) {
		const message = (error as Error).message;
		return /syntax error|incomplete input|unknown table option/.test(message) ? message : null;
	}
}

test('libSQL parses each statement that it adds, and SQLite rejects each of them', () => {
	for (const sql of libsqlStatements) {
		assert.deepEqual(parse(sql).errors, [], sql);
		assert.ok(createDocument(sql).ast(0), sql);
		assert.notDeepEqual(parseSqlite(sql).errors, [], sql);
		assert.notEqual(sqliteSyntaxError(sql), null, sql);
	}
});

test('the words that libSQL adds stay names, as in SQLite', () => {
	for (const sql of [
		'CREATE TABLE function (language, random, readonly)',
		'SELECT random(), function.language FROM function WHERE readonly',
		'CREATE INDEX random ON function (language)',
		'BEGIN; COMMIT',
		'ALTER TABLE t ALTER COLUMN language DROP NOT NULL',
		'CREATE TABLE readonly (a) WITHOUT ROWID',
	]) {
		assert.deepEqual(parse(sql).errors, [], sql);
		assert.deepEqual(parseSqlite(sql).errors, [], sql);
	}
});

test('libSQL accepts and rejects the statements of the stored answers of the libsql package', () => {
	assert.deepEqual(findDifferences(readAnswers()), []);
});

/** The AST of one statement as plain data without the offsets. */
function astData(sql: string): unknown {
	const document = createDocument(sql);
	assert.deepEqual(document.errors, [], sql);
	return JSON.parse(JSON.stringify(document.ast(0), (key, item: unknown) => (key === 'start' || key === 'end' ? undefined : item)));
}

const column = (name: string, type: string | null, constraints: unknown[] = []) => ({
	kind: 'columnDefinition',
	name,
	type: type === null ? null : { kind: 'typeName', name: type, modifiers: [] },
	collation: null,
	constraints,
});

test('each statement that libSQL adds has an AST', () => {
	assert.deepEqual(astData('begin readonly'), { kind: 'beginTransaction', mode: 'deferred', isReadOnly: true });
	assert.deepEqual(astData('begin immediate'), { kind: 'beginTransaction', mode: 'immediate', isReadOnly: false });
	assert.deepEqual(astData('create table t (a) strict, random rowid'), {
		kind: 'createTable',
		name: ['t'],
		hasIfNotExists: false,
		isTemporary: false,
		elements: [column('a', null)],
		hasRowid: true,
		isStrict: true,
		hasRandomRowid: true,
	});
	assert.deepEqual(astData('create table t (a) random rowid'), {
		kind: 'createTable',
		name: ['t'],
		hasIfNotExists: false,
		isTemporary: false,
		elements: [column('a', null)],
		hasRowid: true,
		isStrict: false,
		hasRandomRowid: true,
	});
	assert.deepEqual(astData("create function if not exists F language wasm as 'it''s'"), {
		kind: 'createUserFunction',
		hasIfNotExists: true,
		name: 'F',
		language: 'wasm',
		body: { kind: 'stringLiteral', value: "it's" },
	});
	assert.deepEqual(astData("create function f language wasm as X'0061AB'"), {
		kind: 'createUserFunction',
		hasIfNotExists: false,
		name: 'f',
		language: 'wasm',
		body: { kind: 'blobLiteral', value: '0061ab' },
	});
	assert.deepEqual(astData('drop function if exists "F"'), { kind: 'drop', objectType: 'function', objects: [{ kind: 'objectName', name: ['F'] }], hasIfExists: true });
	assert.deepEqual(astData('create unique index s.i using a, b on t (c) where c > 0'), {
		kind: 'createIndex',
		isUnique: true,
		hasIfNotExists: false,
		name: ['s', 'i'],
		table: ['s', 't'],
		elements: [{ kind: 'indexElement', column: 'c', expression: null, collation: null, direction: null, nulls: null }],
		where: { kind: 'binaryExpression', operator: ['>'], left: { kind: 'columnReference', name: ['c'], withoutColumn: null }, right: { kind: 'integerLiteral', value: 0 } },
		indexType: ['a', 'b'],
	});
	assert.deepEqual((astData('create index i on t (c)') as { indexType: unknown }).indexType, []);
	assert.deepEqual(astData('alter table main.t alter column b to c text not null'), {
		kind: 'alterTable',
		name: ['main', 't'],
		actions: [{ kind: 'alterColumn', column: 'b', definition: column('c', 'text', [{ kind: 'columnNotNull', name: null, conflictAction: null }]) }],
	});
	assert.deepEqual(astData('explain drop function f'), {
		kind: 'explain',
		isQueryPlan: false,
		statement: { kind: 'drop', objectType: 'function', objects: [{ kind: 'objectName', name: ['f'] }], hasIfExists: false },
	});
});

test('the summary names the command of each new statement and counts it as a write', () => {
	const summaries = (sql: string) => {
		const document = createDocument(sql);
		return document.statements.map((statement) => {
			const { command, writes, returnsRows } = document.summary(statement);
			return { command, writes: writes?.map((write) => write.command), returnsRows };
		});
	};
	assert.deepEqual(summaries("create function if not exists f language wasm as 'x'; drop function if exists f; create index i using v on t (a); alter table t alter column a to b; begin readonly; create table t (a) random rowid"), [
		{ command: 'CREATE FUNCTION', writes: ['CREATE FUNCTION'], returnsRows: false },
		{ command: 'DROP FUNCTION', writes: ['DROP FUNCTION'], returnsRows: false },
		{ command: 'CREATE INDEX', writes: ['CREATE INDEX'], returnsRows: false },
		{ command: 'ALTER TABLE', writes: ['ALTER TABLE'], returnsRows: false },
		{ command: 'BEGIN', writes: ['BEGIN'], returnsRows: false },
		{ command: 'CREATE TABLE', writes: ['CREATE TABLE'], returnsRows: false },
	]);
	assert.deepEqual(summaries('explain create function f language wasm as x\'00\'; select random() from function'), [
		{ command: 'EXPLAIN', writes: [], returnsRows: true },
		{ command: 'SELECT', writes: [], returnsRows: true },
	]);
});

test('the format keeps the tokens of each new statement, a second run changes nothing, and a new keyword as a name stays a name', () => {
	for (const sql of libsqlStatements) {
		for (const options of [{}, { lineWidth: 20, keywordCase: 'upper' } as const]) {
			const once = formatText(sql, options, () => assert.fail(`The format kept the text of ${sql}`));
			assert.equal(format(once, options), once, sql);
			assert.deepEqual(parse(once).errors, [], once);
		}
	}
	assert.equal(format('create unique index if not exists main.i using a, b on t (b) where b > 0', { lineWidth: 30 }), 'create unique index if not exists main.i\n  using a, b\n  on t (b)\n  where b > 0');
	assert.equal(format("create function f language wasm as x'00'", { keywordCase: 'upper' }), "CREATE FUNCTION f LANGUAGE wasm AS x'00'");
	assert.equal(format('select random() from function where readonly', { keywordCase: 'upper' }), 'SELECT random()\nFROM function\nWHERE readonly');
});

test('libSQL gives the errors of SQLite 3.53.3 on each statement of the SQLite corpus', () => {
	const differences: string[] = [];
	for (const { sql } of readCorpus()) {
		const errors = (result: ReturnType<typeof parse>) => result.errors.map(({ message, start, end }) => ({ message, start, end }));
		if (JSON.stringify(errors(parse(sql))) !== JSON.stringify(errors(parseSqlite(sql)))) differences.push(sql);
	}
	assert.deepEqual(differences, []);
});

/** The AST data of the first statement without offsets and without the fields of libSQL, or the message of the build error. */
function sqliteAstData(document: { ast(statement: number): unknown }): unknown {
	try {
		return JSON.stringify(document.ast(0), (key, item: unknown) => (['start', 'end', 'isReadOnly', 'hasRandomRowid', 'indexType'].includes(key) ? undefined : item));
	} catch (error) {
		return (error as Error).message;
	}
}

test('libSQL gives the AST and the format of SQLite for each statement of the SQLite corpus that SQLite accepts', () => {
	const astDifferences: string[] = [];
	const formatDifferences: string[] = [];
	for (const { sql, answer } of readCorpus()) {
		if (answer !== true || parseSqlite(sql).errors.length > 0) continue;
		if (sqliteAstData(createDocument(sql)) !== sqliteAstData(createSqliteDocument(sql))) astDifferences.push(sql);
		for (const options of [{}, { lineWidth: 40, keywordCase: 'upper', indent: '\t' } as const]) {
			if (format(sql, options) !== formatSqlite(sql, options)) formatDifferences.push(sql);
		}
	}
	assert.deepEqual(astDifferences, []);
	assert.deepEqual(formatDifferences, []);
});

const schema: SchemaDescription = {
	schemas: [
		{ name: 'main', relations: [{ name: 'users', kind: 'table', columns: [{ name: 'id' }, { name: 'name' }, { name: 'random' }] }] },
		{ name: 'temp', relations: [] },
	],
};

/** The source and the offset of a text with one "|". */
function cursor(text: string): [string, number] {
	return [text.replace('|', ''), text.indexOf('|')];
}

test('the document finds the name problems of SQLite, and knows the columns and functions that libSQL statements define', () => {
	const problems = (sql: string) => createDocument(sql, { schema }).nameProblems().map((problem) => problem.message);
	assert.deepEqual(problems('SELECT nam FROM users; SELECT * FROM missing_table'), ['no such column: nam', 'no such table: missing_table']);
	assert.deepEqual(problems('SELECT random, function FROM users'), ['no such column: function']);
	assert.deepEqual(problems('CREATE TABLE t (a); ALTER TABLE t ALTER COLUMN a TO b TEXT; SELECT b FROM t'), []);
	assert.deepEqual(problems('DROP FUNCTION f; SELECT 1 FROM users'), []);
	const columns = (sql: string) => {
		const [source, offset] = cursor(sql);
		return createDocument(source).suggest(offset).suggestions.filter((suggestion) => suggestion.kind === 'column').map((suggestion) => suggestion.label);
	};
	assert.deepEqual(columns('CREATE TABLE t (a); ALTER TABLE t ALTER COLUMN a TO b TEXT; SELECT | FROM t'), ['b']);
	const functions = (sql: string) => {
		const [source, offset] = cursor(sql);
		return createDocument(source).suggest(offset).suggestions.filter((suggestion) => suggestion.kind === 'function' && suggestion.label === 'wasm_add').length;
	};
	assert.equal(functions("CREATE FUNCTION wasm_add LANGUAGE wasm AS 'x'; SELECT wa|"), 1);
	assert.equal(functions("CREATE FUNCTION wasm_add LANGUAGE wasm AS 'x'; DROP FUNCTION wasm_add; SELECT wa|"), 0);
});

test('the completion offers the keywords of libSQL and the columns of the schema', () => {
	const labels = (sql: string) => {
		const [source, offset] = cursor(sql);
		return createDocument(source, { schema }).suggest(offset).suggestions.map((suggestion) => suggestion.label);
	};
	assert.ok(labels('CREATE |').includes('FUNCTION'));
	assert.ok(labels('BEGIN |').includes('READONLY'));
	assert.ok(!labels('BEGIN |', ).includes('FUNCTION'));
	assert.deepEqual(labels('SELECT * FROM users WHERE |').slice(0, 3), ['id', 'name', 'random']);
});

test('the highlighting reads the words of libSQL as keywords only where libSQL reads them so', () => {
	const classes = (sql: string) =>
		createDocument(sql)
			.highlight()
			.filter((token) => token.class !== 'whitespace')
			.map((token) => `${sql.slice(token.start, token.end)}:${token.class}`);
	assert.deepEqual(classes("CREATE FUNCTION f LANGUAGE wasm AS 'x'"), ['CREATE:keyword', 'FUNCTION:keyword', 'f:identifier', 'LANGUAGE:keyword', 'wasm:identifier', 'AS:keyword', "'x':string"]);
	assert.deepEqual(classes('SELECT language, random() FROM function'), ['SELECT:keyword', 'language:identifier', ',:punctuation', 'random:function', '(:punctuation', '):punctuation', 'FROM:keyword', 'function:identifier']);
});

test('utils finds the writes of libSQL statements and walks their nodes', () => {
	const document = createDocument("CREATE FUNCTION f LANGUAGE wasm AS 'x'; SELECT 1");
	assert.deepEqual(utils.ast.writesOf(document.ast(0)).map((node) => node.kind), ['createUserFunction']);
	assert.deepEqual(utils.ast.writesOf(document.ast(1)), []);
	assert.equal(utils.ast.find(createDocument('ALTER TABLE t ALTER COLUMN a TO b').ast(0), 'alterColumn')?.column, 'a');
});
