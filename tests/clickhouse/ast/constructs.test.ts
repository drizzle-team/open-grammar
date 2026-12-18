import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type DocumentOptions, type Expression, type Statement } from '../../../dialects/clickhouse/src/index.ts';
import { astHelpers } from '../../kit/ast-helpers.ts';

const { assertSameAst, statementData } = astHelpers<Statement, Expression, DocumentOptions>(createDocument);

/** The fields of the AST of a statement that the test names, as plain data. */
function fields(sql: string, ...names: string[]): unknown {
	const node = statementData(sql) as Record<string, unknown>;
	return Object.fromEntries(names.map((name) => [name, node[name]]));
}

test('the forms that the server reads as another form give the AST of that form', () => {
	assertSameAst(['SELECT d + INTERVAL 1 DAY', 'SELECT DATE_ADD(DAY, 1, d)']);
	assertSameAst(["SELECT position(s, 'a')", "SELECT position('a' IN s)"]);
	assertSameAst(['SELECT * FROM t LEFT SEMI JOIN u USING a', 'SELECT * FROM t SEMI JOIN u USING a']);
	assertSameAst(['SELECT arrayMap((x, y) -> x + y, a, b)', 'SELECT arrayMap(x, y -> x + y, a, b)']);
	assertSameAst(['SELECT [1, 2]', 'SELECT ARRAY[1, 2]']);
	assertSameAst(['SELECT INF, NaN', 'SELECT inf, nan']);
	assertSameAst(['TRUNCATE t', 'TRUNCATE TABLE t']);
	assertSameAst(['GRANT SELECT ON test*.* TO u', 'GRANT SELECT ON test *.* TO u']);
});

test('EXPLAIN in brackets is a query of the table function viewExplain', () => {
	const select = statementData('SELECT * FROM (EXPLAIN SELECT 1)') as { from: { query: { from: { function: { name: string[] } }[] } }[] };
	assert.deepEqual(select.from[0].query.from[0].function.name, ['viewExplain']);
});

test('the statements that the grammar reads as words have a structure', () => {
	assert.deepEqual(fields("SHOW TABLES FROM db LIKE 'a%'", 'form', 'from', 'like'), {
		form: 'TABLES',
		from: 'db',
		like: { kind: 'namePattern', pattern: 'a%', isNegated: false, isCaseInsensitive: false },
	});
	assert.deepEqual(fields("BACKUP TABLE t TO Disk('b', 'x.zip')", 'operation', 'elements'), {
		operation: 'backup',
		elements: [{ kind: 'backupElement', objectType: 'table', name: ['t'], alias: null, clauses: [] }],
	});
	assert.deepEqual(fields('GRANT SELECT(a) ON db.t TO u WITH GRANT OPTION', 'privileges', 'withGrantOption'), {
		privileges: [{ kind: 'privilege', name: 'SELECT', columns: ['a'], on: { kind: 'grantObject', name: ['db', 't'], objectType: null, pattern: null } }],
		withGrantOption: true,
	});
});

test('a privilege on a source keeps the pattern of the sources', () => {
	const grant = statementData("GRANT READ ON S3('bucket/.*') TO u") as { privileges: { on: unknown }[] };
	assert.deepEqual(grant.privileges[0].on, { kind: 'grantObject', name: [], objectType: 'S3', pattern: 'bucket/.*' });
});

test('BACKUP reads ON CLUSTER before TO', () => {
	assert.deepEqual(fields("BACKUP TABLE t, TABLE u ON CLUSTER c TO Disk('b', 'x.zip') ASYNC", 'cluster', 'isAsync'), { cluster: 'c', isAsync: true });
});

test('TRUNCATE keeps the kind of its object', () => {
	assert.deepEqual(fields('TRUNCATE DICTIONARY d', 'objectType', 'name'), { objectType: 'dictionary', name: ['d'] });
	assert.deepEqual(fields('TRUNCATE VIEW v', 'objectType', 'name'), { objectType: 'view', name: ['v'] });
});

test('the rows after VALUES of an INSERT are a list of rows', () => {
	const insert = statementData("INSERT INTO t VALUES (1, 'a'), (2, 'b')") as { query: { kind: string; rows: unknown[][] } };
	assert.equal(insert.query.kind, 'values');
	assert.equal(insert.query.rows.length, 2);
});
