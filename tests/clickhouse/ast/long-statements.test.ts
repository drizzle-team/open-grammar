import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type Statement } from '../../../dialects/clickhouse/src/index.ts';
import { assertLongStatementsBuild } from '../../kit/long-statements.ts';

const count = 20_000;

function repeat(times: number, item: (index: number) => string, separator: string): string {
	return Array.from({ length: times }, (_, index) => item(index)).join(separator);
}

function build(sql: string): Statement {
	const document = createDocument(sql);
	assert.deepEqual(document.errors, []);
	return document.ast(0);
}

test('long chains of operators, names, casts, joins, set operations and lists build', () => {
	const sources = [
		`SELECT ${repeat(count, () => 'a', ' OR ')}`,
		`SELECT ${repeat(count, () => 'a', ' || ')}`,
		`SELECT ${'NOT '.repeat(count)}a`,
		`SELECT ${'- '.repeat(count)}a`,
		`SELECT a${'.b'.repeat(count)}`,
		`SELECT a${'[1]'.repeat(count)}`,
		`SELECT a${'::Int8'.repeat(count)}`,
		`SELECT 1 FROM ${repeat(count, (index) => `t${index}`, ', ')}`,
		`SELECT 1 FROM t ${'ARRAY JOIN a '.repeat(count)}`,
		`SELECT ${repeat(count, () => 'a', ', ')}`,
		`SELECT 1 ${repeat(count, () => 'PARALLEL WITH SELECT 1', ' ')}`,
		`SELECT * FROM view(${repeat(count, () => 'SELECT 1', ' UNION ALL ')})`,
		`CREATE TABLE t (${repeat(count, (index) => `c${index} UInt8`, ', ')}) ENGINE = Memory`,
		`ALTER TABLE t ${repeat(count, (index) => `DROP COLUMN c${index}`, ', ')}`,
		`ALTER TABLE t UPDATE ${repeat(count, (index) => `c${index} = 1`, ', ')} WHERE 1`,
	];
	for (const sql of sources) assert.equal(typeof build(sql).kind, 'string', sql.slice(0, 40));
});

test('INSERT with 100,000 rows, and chains of 20,000 joins, brackets, AND items, operators and set operations build into the shared nodes', () => {
	assertLongStatementsBuild(build);
});
