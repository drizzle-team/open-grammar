import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Expression, Join, Select, Values } from '../../../dialects/postgres/src/ast/index.ts';
import { parse } from '../../../dialects/postgres/src/dialect.ts';
import { assertLongStatementsBuild } from '../../kit/long-statements.ts';
import { ast } from './helpers.ts';

// The ASTs of these statements are too deep for `deepStrictEqual` and `JSON.stringify`, so the tests walk them in loops.

function rowsOf(count: number): string {
	return Array.from({ length: count }, (_, index) => `(${index}, 'name ${index}')`).join(', ');
}

test('VALUES with 100,000 rows', () => {
	const values = ast(`VALUES ${rowsOf(100_000)}`) as Values;
	assert.equal(values.rows.length, 100_000);
	assert.deepEqual(values.rows[0].map((item) => item.kind), ['integerLiteral', 'stringLiteral']);
	assert.deepEqual(values.rows[99_999][0], {
		kind: 'integerLiteral',
		value: 99_999,
		start: values.rows[99_999][0].start,
		end: values.rows[99_999][0].end,
	});
});

test('a chain of joins in parentheses with an alias keeps the alias on its join', () => {
	const select = ast('SELECT * FROM ((a JOIN b ON true) j JOIN c USING (x)) JOIN d ON true') as Select;
	const outer = select.from[0] as Join;
	const middle = outer.left as Join;
	const inner = middle.left as Join;
	assert.equal(outer.alias, null);
	assert.deepEqual(middle.using, ['x']);
	assert.equal(inner.alias?.name, 'j');
	assert.equal(inner.start, 'SELECT * FROM ('.length);
});

/** The depth of the casts down from the expression, and the expression under them. */
function unwrapCasts(expression: Expression): { depth: number; inner: Expression } {
	let depth = 0;
	let inner = expression;
	while (inner.kind === 'cast') {
		inner = inner.expression;
		depth++;
	}
	return { depth, inner };
}

function targetOf(sql: string): Expression {
	return (ast(sql) as Select).targets[0].expression;
}

test('20,000 casts, parentheses and both mixed', () => {
	const count = 20_000;
	const casts = unwrapCasts(targetOf(`SELECT 1${'::int'.repeat(count)}`));
	assert.equal(casts.depth, count);
	assert.equal(casts.inner.kind, 'integerLiteral');

	const sql = `SELECT ${'('.repeat(count)}1${')'.repeat(count)}`;
	const parenthesized = targetOf(sql);
	assert.equal(parenthesized.kind, 'integerLiteral');
	assert.equal(parenthesized.start, sql.indexOf('1'));

	const mixed = targetOf(`SELECT ${'('.repeat(count)}1${')::int'.repeat(count)}`);
	assert.equal(mixed.end - mixed.start, mixed.cst.end - mixed.cst.start);
	const unwrapped = unwrapCasts(mixed);
	assert.equal(unwrapped.depth, count);
	assert.equal(unwrapped.inner.kind, 'integerLiteral');
});

test('20,000 parentheses around a chain of || as pg_dump writes it', () => {
	const count = 20_000;
	let expression = targetOf(
		`SELECT ${'('.repeat(count)}a${Array.from({ length: count }, (_, index) => ` || 'x${index}')`).join('')}`,
	);
	for (let index = count - 1; index >= 0; index--) {
		assert.equal(expression.kind, 'binaryExpression');
		if (expression.kind !== 'binaryExpression') return;
		assert.deepEqual(expression.right.kind === 'stringLiteral' && expression.right.value, `x${index}`);
		expression = expression.left;
	}
	assert.equal(expression.kind, 'columnReference');
});

test('20,000 parentheses around a chain of AND give one node', () => {
	const count = 20_000;
	const expression = targetOf(
		`SELECT ${'('.repeat(count)}a${Array.from({ length: count }, (_, index) => ` AND b${index})`).join('')}`,
	);
	assert.equal(expression.kind, 'and');
	if (expression.kind === 'and') assert.equal(expression.operands.length, count + 1);
});

test('the check for a second ORDER BY finds the location in 20,000 parentheses', () => {
	const count = 20_000;
	const sql = `(SELECT a FROM t ORDER BY 1) ORDER BY ${'('.repeat(count)}a${')::int'.repeat(count)}`;
	const [error] = parse(sql).statements[0].errors;
	assert.equal(error.message, 'multiple ORDER BY clauses not allowed');
	assert.equal(error.start, sql.indexOf('a)'));
});

test('INSERT with 100,000 rows, and chains of 20,000 joins, parentheses, AND items, operators and set operations build into the shared nodes', () => {
	assertLongStatementsBuild(ast);
});
