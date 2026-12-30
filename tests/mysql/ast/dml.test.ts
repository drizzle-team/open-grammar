import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alias, assertSameAst, binary, column, integer, join, relation, statementData, string } from './helpers.ts';

const insertTarget = (...name: string[]) => ({ kind: 'insertTarget', name });
const assignmentTarget = (name: string, ...qualifier: string[]) => ({ kind: 'assignmentTarget', name, qualifier });
const assignment = (targetNode: unknown, value: unknown) => ({ kind: 'assignment', target: targetNode, value });
const values = (rows: unknown[][]) => ({
	kind: 'values',
	rows,
	with: null,
	orderBy: [],
	limit: null,
	offset: null,
	into: null,
	locking: [],
});

function insert(fields: Record<string, unknown>) {
	return {
		kind: 'insert',
		table: insertTarget('t'),
		columns: [],
		query: null,
		isReplace: false,
		hint: null,
		modifiers: [],
		partitions: [],
		assignments: [],
		rowAlias: null,
		onDuplicateKeyUpdate: [],
		...fields,
	};
}

test('INSERT has its rows, the row alias and ON DUPLICATE KEY UPDATE', () => {
	assert.deepEqual(
		statementData(
			'insert /*+ BKA(t) */ low_priority ignore into t partition (p1) (a, t.b) values (1, default), () as n (x, y) on duplicate key update a = n.x + 1, b := default',
		),
		insert({
			hint: '/*+ BKA(t) */',
			modifiers: ['lowPriority', 'ignore'],
			partitions: ['p1'],
			columns: [assignmentTarget('a'), assignmentTarget('b', 't')],
			query: values([[integer(1), { kind: 'default' }], []]),
			rowAlias: { kind: 'rowAlias', name: 'n', columns: ['x', 'y'] },
			onDuplicateKeyUpdate: [
				assignment(assignmentTarget('a'), binary('+', column('n', 'x'), integer(1))),
				assignment(assignmentTarget('b'), { kind: 'default' }),
			],
		}),
	);
	assertSameAst(['insert into t values (1)', 'insert t value (1)']);
});

test('INSERT ... SET has the assignments and no query, and REPLACE is an insert with isReplace', () => {
	assert.deepEqual(
		statementData("replace delayed t set a = 'x'"),
		insert({ isReplace: true, modifiers: ['delayed'], assignments: [assignment(assignmentTarget('a'), string('x'))] }),
	);
});

test('UPDATE of several tables has its tables, and ORDER BY and LIMIT', () => {
	const data = statementData(
		'update low_priority t1, t2 join t3 on true set t1.a = 1 where b order by c limit 2',
	) as Record<string, unknown>;
	assert.deepEqual(data.tables, [
		relation(['t1']),
		join('inner', relation(['t2']), relation(['t3']), { on: { kind: 'booleanLiteral', value: true } }),
	]);
	assert.deepEqual([data.modifiers, data.limit, 'offset' in data], [['lowPriority'], integer(2), false]);
});

test('the two forms of DELETE of several tables give one AST, and a DELETE of one table has its relation in from', () => {
	assertSameAst(['delete t1, db.t2.* from t1 join db.t2 where a', 'delete from t1, db.t2 using t1 join db.t2 where a']);
	const data = statementData('delete quick ignore from t as x partition (p) where a limit 2') as Record<
		string,
		unknown
	>;
	assert.deepEqual(data.from, [relation(['t'], { alias: alias('x'), partitions: ['p'] })]);
	assert.deepEqual([data.targets, data.modifiers, data.limit], [[], ['quick', 'ignore'], integer(2)]);
});
