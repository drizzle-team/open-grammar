import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type CreateTable, type Expression, type FromItem, type Insert, type Select, type SelectStatement, type Update, type Values } from '../../../dialects/sqlite/src/index.ts';
import { ast } from './helpers.ts';

// The ASTs of these statements are too deep for `deepStrictEqual` and `JSON.stringify`, so the tests walk them in loops.

const count = 20_000;

function targetOf(sql: string): Expression {
	return (ast(sql) as Select).targets[0].expression;
}

test('VALUES and INSERT with 100,000 rows', () => {
	const rows = Array.from({ length: 100_000 }, (_, index) => `(${index}, 'x')`).join(', ');
	const values = ast(`values ${rows}`) as Values;
	assert.equal(values.rows.length, 100_000);
	assert.equal(values.rows[99_999][0].kind === 'integerLiteral' && values.rows[99_999][0].value, 99_999);
	const insert = ast(`insert into t (a, b) values ${rows}`) as Insert;
	assert.equal((insert.query as Values).rows.length, 100_000);
});

test('long lists: targets, ORDER BY, SET, IN, columns, ON CONFLICT clauses and trigger steps', () => {
	const items = Array.from({ length: count }, (_, index) => `c${index}`);
	const select = ast(`select ${items.join(', ')} from t order by ${items.join(', ')}`) as Select;
	assert.equal(select.targets.length, count);
	assert.equal(select.orderBy.length, count);
	assert.equal((ast(`update t set ${items.map((item) => `${item} = 1`).join(', ')}`) as Update).assignments.length, count);
	const list = targetOf(`select a in (${items.join(', ')})`);
	assert.equal(list.kind === 'inList' && list.values.length, count);
	// SQLite allows at most 2,000 columns in a table when it runs the statement, but its parser takes more.
	const table = ast(`create table t (${items.map((item) => `${item} int not null`).join(', ')}, primary key (${items.join(', ')}))`) as CreateTable;
	assert.equal(table.elements.length, count + 1);
	assert.equal(table.elements[count].kind === 'primaryKeyConstraint' && table.elements[count].columns.length, count);
	const duplicate = createDocument(`create table t (${items.join(', ')}, c5)`);
	assert.deepEqual(duplicate.errors.map((error) => error.message), ['duplicate column name: c5']);
	const upserts = Array.from({ length: count }, (_, index) => `on conflict (c${index}) do nothing`).join(' ');
	assert.equal((ast(`insert into t select 1 where true ${upserts}`) as Insert).upserts.length, count);
	const trigger = ast(`create trigger r after insert on t begin ${'delete from u; '.repeat(count)}end`);
	assert.equal(trigger.kind === 'createTrigger' && trigger.steps.length, count);
});

test('a chain of 20,000 joins and of 20,000 commas', () => {
	for (const separator of [' join ', ', ']) {
		const select = ast(`select * from ${Array.from({ length: count + 1 }, (_, index) => `t${index}`).join(separator)}`) as Select;
		let item: FromItem = select.from[0];
		let depth = 0;
		for (; item.kind === 'join'; item = item.left) depth++;
		assert.equal(depth, count);
		assert.equal(item.kind === 'relation' && item.name[0], 't0');
	}
});

test('a compound select of 20,000 parts', () => {
	let statement: SelectStatement = ast(Array.from({ length: count }, (_, index) => `select ${index}`).join(' union all ')) as SelectStatement;
	let depth = 0;
	for (; statement.kind === 'setOperation'; statement = statement.left) depth++;
	assert.equal(depth, count - 1);
});

test('20,000 operators, AND items, COLLATE clauses, postfix tests and parentheses', () => {
	const sum = targetOf(`select ${Array.from({ length: count }, (_, index) => index).join(' + ')}`);
	let depth = 0;
	for (let current = sum; current.kind === 'binaryExpression'; current = current.left) depth++;
	assert.equal(depth, count - 1);
	const and = targetOf(`select ${Array.from({ length: count }, (_, index) => `a${index}`).join(' and ')}`);
	assert.equal(and.kind === 'and' && and.operands.length, count);
	const collated = targetOf(`select a${' collate nocase'.repeat(count)}`);
	depth = 0;
	for (let current = collated; current.kind === 'collate'; current = current.expression) depth++;
	assert.equal(depth, count);
	const tested = targetOf(`select a${' isnull'.repeat(count)}`);
	depth = 0;
	for (let current = tested; current.kind === 'nullTest'; current = current.expression) depth++;
	assert.equal(depth, count);
	const sql = `select ${'('.repeat(count)}1${')'.repeat(count)}`;
	const parenthesized = targetOf(sql);
	assert.equal(parenthesized.kind, 'integerLiteral');
	assert.equal(parenthesized.start, sql.indexOf('1'));
});

test('nesting that the SQL writes builds to the depth that SQLite itself accepts', () => {
	// The depths are the largest that SQLite prepares. Deeper nesting fails in SQLite with "Expression tree is too large" or "Recursion limit".
	let statement = ast(`select ${'(select '.repeat(43)}1${')'.repeat(43)}`) as Select;
	for (let depth = 0; depth < 43; depth++) {
		const inner: Expression = statement.targets[0].expression;
		assert.equal(inner.kind, 'scalarSubquery');
		if (inner.kind === 'scalarSubquery') statement = inner.query as Select;
	}
	assert.equal(targetOf(`select ${'abs('.repeat(831)}1${')'.repeat(831)}`).kind, 'functionCall');
	assert.equal((ast(`select * from ${'(select * from '.repeat(415)}t${')'.repeat(415)}`) as Select).from[0].kind, 'subquerySource');
	assert.equal(targetOf(`select ${'case when '.repeat(830)}1${' then 1 end'.repeat(830)}`).kind, 'case');
	assert.equal(targetOf(`select ${'- '.repeat(999)}a`).kind, 'unaryExpression');
});
