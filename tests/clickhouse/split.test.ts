import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from '../../dialects/clickhouse/src/index.ts';

const texts = (sql: string) => parse(sql).statements.map((statement) => sql.slice(statement.start, statement.end));

test('a semicolon ends a statement, but not inside the rows of VALUES', () => {
	assert.deepEqual(texts("SELECT 1; INSERT INTO t VALUES (';'), (2); SELECT 2"), [
		'SELECT 1',
		"INSERT INTO t VALUES (';'), (2)",
		'SELECT 2',
	]);
});

test('the data of another format ends at an empty line, without a semicolon', () => {
	assert.deepEqual(texts('INSERT INTO t FORMAT CSV\n1;2\n\nSELECT 1'), ['INSERT INTO t FORMAT CSV\n1;2', 'SELECT 1']);
});

test('\\G ends a statement', () => {
	assert.deepEqual(texts('SELECT 1\\G SELECT 2'), ['SELECT 1', 'SELECT 2']);
});
