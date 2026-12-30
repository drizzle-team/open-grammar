import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type FromItem, type Statement } from '../../../dialects/mysql/src/index.ts';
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

/** The number of joins on the left spine of a FROM item, walked without recursion. */
function leftDepth(item: FromItem): number {
	let depth = 0;
	for (let current = item; current.kind === 'join'; current = current.left) depth++;
	return depth;
}

test('a chain of joins without conditions, which the CST nests on the right, builds into a left-deep tree', () => {
	const statement = build(`SELECT 1 FROM t0 ${repeat(count, (index) => `JOIN t${index + 1}`, ' ')}`);
	assert.equal(statement.kind === 'select' && leftDepth(statement.from[0]), count);
});

test('chains of joins with conditions, of both kinds of joins, and of commas build', () => {
	const withConditions = build(`SELECT 1 FROM t0 ${repeat(count, (index) => `JOIN t${index + 1} ON 1`, ' ')}`);
	assert.equal(withConditions.kind === 'select' && leftDepth(withConditions.from[0]), count);
	const mixed = build(
		`SELECT 1 FROM t0 ${
			repeat(count, (index) => (index % 2 === 0 ? `JOIN t${index + 1}` : `JOIN t${index + 1} ON 1`), ' ')
		}`,
	);
	assert.equal(mixed.kind === 'select' && leftDepth(mixed.from[0]), count);
	const commas = build(`SELECT 1 FROM ${repeat(count, (index) => `t${index}`, ', ')}`);
	assert.equal(commas.kind === 'select' && commas.from.length, count);
});

test('long chains of operators, prefix operators, assignments, set operations and lists build', () => {
	const sources = [
		repeat(count, () => 'SELECT 1', ' UNION '),
		`SELECT ${repeat(count, () => 'a', ' AND ')}`,
		`SELECT ${repeat(count, () => 'a', ' || ')}`,
		`SELECT ${repeat(count, () => 'a', ' + ')}`,
		`SELECT ${repeat(count, (index) => `@a${index} :=`, ' ')} 1`,
		`SELECT ${'NOT '.repeat(count)}a`,
		`SELECT ${'INTERVAL 1 DAY + '.repeat(count)}a`,
		`SELECT ${'- '.repeat(count)}a`,
		`SELECT a ${repeat(count, () => 'BETWEEN b AND c', ' ')}`,
		`SELECT a ${'COLLATE utf8mb4_bin '.repeat(count)}`,
		`SELECT ${'('.repeat(count)}a${')'.repeat(count)}`,
		`${'('.repeat(count)}SELECT 1${')'.repeat(count)}`,
		`INSERT INTO t VALUES ${repeat(count, () => '(1)', ', ')}`,
		`SELECT ${repeat(count, () => 'a', ', ')}`,
		`SELECT 'a'${" 'b'".repeat(count)}`,
		`CREATE TABLE t (a int) ${"COMMENT = 'x' ".repeat(count)}`,
		`CREATE TABLE t (${repeat(count, (index) => `c${index} int`, ', ')})`,
	];
	for (const sql of sources) assert.equal(typeof build(sql).kind, 'string', sql.slice(0, 40));
});

test('INSERT with 100,000 rows, and chains of 20,000 joins, parentheses, AND items, operators and set operations build into the shared nodes', () => {
	assertLongStatementsBuild(build);
});
