import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type SchemaDescription } from '../../dialects/libsql/src/index.ts';

const schema: SchemaDescription = {
	schemas: [
		{
			name: 'main',
			relations: [{ name: 'users', kind: 'table', columns: [{ name: 'id' }, { name: 'name' }, { name: 'random' }] }],
		},
		{ name: 'temp', relations: [] },
	],
};

/** The source and the offset of a text with one "|". */
function cursor(text: string): [string, number] {
	return [text.replace('|', ''), text.indexOf('|')];
}

test('the document finds the name problems of SQLite, and knows the columns and functions that libSQL statements define', () => {
	const problems = (sql: string) => createDocument(sql, { schema }).nameProblems().map((problem) => problem.message);
	assert.deepEqual(problems('SELECT nam FROM users; SELECT * FROM missing_table'), [
		'no such column: nam',
		'no such table: missing_table',
	]);
	assert.deepEqual(problems('SELECT random, function FROM users'), ['no such column: function']);
	assert.deepEqual(problems('CREATE TABLE t (a); ALTER TABLE t ALTER COLUMN a TO b TEXT; SELECT b FROM t'), []);
	assert.deepEqual(problems('DROP FUNCTION f; SELECT 1 FROM users'), []);
	const columns = (sql: string) => {
		const [source, offset] = cursor(sql);
		return createDocument(source).suggest(offset).suggestions.filter((suggestion) => suggestion.kind === 'column').map((
			suggestion,
		) => suggestion.label);
	};
	assert.deepEqual(columns('CREATE TABLE t (a); ALTER TABLE t ALTER COLUMN a TO b TEXT; SELECT | FROM t'), ['b']);
	const functions = (sql: string) => {
		const [source, offset] = cursor(sql);
		return createDocument(source).suggest(offset).suggestions.filter((suggestion) =>
			suggestion.kind === 'function' && suggestion.label === 'wasm_add'
		).length;
	};
	assert.equal(functions("CREATE FUNCTION wasm_add LANGUAGE wasm AS 'x'; SELECT wa|"), 1);
	assert.equal(functions("CREATE FUNCTION wasm_add LANGUAGE wasm AS 'x'; DROP FUNCTION wasm_add; SELECT wa|"), 0);
});

test('ALTER TABLE checks its table and the column of DROP COLUMN, and CREATE FUNCTION names no table', () => {
	const schema = {
		schemas: [{ name: 'main', relations: [{ name: 't', kind: 'table' as const, columns: [{ name: 'a' }] }] }, {
			name: 'temp',
			relations: [],
		}],
	};
	const messagesOf = (sql: string): string[] =>
		createDocument(sql, { schema }).nameProblems().map((problem) => problem.message);
	assert.deepEqual(messagesOf('alter table nosuch alter column a to a integer'), ['no such table: nosuch']);
	assert.deepEqual(messagesOf('alter table t drop column nosuch'), ['no such column: "nosuch"']);
	assert.deepEqual(messagesOf("create function f language wasm as 'x'"), []);
});
