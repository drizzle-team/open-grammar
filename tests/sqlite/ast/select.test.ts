import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Join, Select, SetOperation } from '../../../dialects/sqlite/src/index.ts';
import {
	alias,
	assertSameAst,
	ast,
	binary,
	call,
	column,
	integer,
	relation,
	select,
	sortItem,
	statementData,
	string,
	tail,
	target,
} from './helpers.ts';

const join = (joinType: string, left: unknown, right: unknown, fields: Record<string, unknown> = {}) => ({
	kind: 'join',
	joinType,
	isNatural: false,
	left,
	right,
	on: null,
	using: [],
	alias: null,
	...fields,
});

test('a select gives its targets, FROM and WHERE', () => {
	assert.deepStrictEqual(
		statementData('select a, 1 from t where a'),
		select({ targets: [target(column('a')), target(integer(1))], from: [relation(['t'])], where: column('a') }),
	);
});

test('targets: *, t.*, aliases with and without AS, and an alias written as a string', () => {
	assert.deepStrictEqual(
		statementData('select *, T.*, a AS x, b y, c \'z\', d AS "W" from t'),
		select({
			targets: [
				target({ kind: 'allColumns', qualifier: [] }),
				target({ kind: 'allColumns', qualifier: ['T'] }),
				target(column('a'), 'x'),
				target(column('b'), 'y'),
				target(column('c'), 'z'),
				target(column('d'), 'W'),
			],
			from: [relation(['t'])],
		}),
	);
	assert.equal((statementData('select distinct a') as { isDistinct: boolean }).isDistinct, true);
	assertSameAst(['select a', 'select all a']);
});

test('relations with a schema, an alias, INDEXED BY and NOT INDEXED, table functions and subqueries', () => {
	assert.deepStrictEqual((statementData('select * from Main.T as X indexed by I') as { from: unknown[] }).from, [
		relation(['Main', 'T'], { alias: alias('X'), indexedBy: 'I' }),
	]);
	assert.deepStrictEqual((statementData('select * from t not indexed') as { from: unknown[] }).from, [
		relation(['t'], { canUseIndex: false }),
	]);
	assert.deepStrictEqual((statementData("select * from 't' 'u'") as { from: unknown[] }).from, [
		relation(['t'], { alias: alias('u') }),
	]);
	assert.deepStrictEqual((statementData('select * from main.json_each(a, 1) j') as { from: unknown[] }).from, [
		{ kind: 'functionSource', function: call(['main', 'json_each'], [column('a'), integer(1)]), alias: alias('j') },
	]);
	assert.deepStrictEqual((statementData('select * from (select 1) s') as { from: unknown[] }).from, [{
		kind: 'subquerySource',
		query: select({ targets: [target(integer(1))] }),
		alias: alias('s'),
	}]);
});

test('a comma in FROM is a join of the chain, like JOIN, and the join words give the join type', () => {
	const a = relation(['a']);
	const b = relation(['b']);
	assert.deepStrictEqual((statementData('select * from a, b') as { from: unknown[] }).from, [join('inner', a, b)]);
	assertSameAst(['select * from a, b', 'select * from a join b', 'select * from a inner join b']);
	assert.deepStrictEqual((statementData('select * from a, b join c on a.x = c.x') as { from: unknown[] }).from, [
		join('inner', join('inner', a, b), relation(['c']), { on: binary('=', column('a', 'x'), column('c', 'x')) }),
	]);
	assert.deepStrictEqual((statementData('select * from a, b on 1') as { from: unknown[] }).from, [
		join('inner', a, b, { on: integer(1) }),
	]);
	const types: [string, string, boolean][] = [
		['left', 'left', false],
		['LEFT OUTER', 'left', false],
		['right outer', 'right', false],
		['full', 'full', false],
		['left right', 'full', false],
		['cross', 'cross', false],
		['natural', 'inner', true],
		['natural left', 'left', true],
		['natural inner', 'inner', true],
	];
	for (const [words, joinType, isNatural] of types) {
		assert.deepStrictEqual((statementData(`select * from a ${words} join b`) as { from: unknown[] }).from, [
			join(joinType, a, b, { isNatural }),
		], words);
	}
	assert.deepStrictEqual((statementData('select * from a join b using (x, "Y")') as { from: unknown[] }).from, [
		join('inner', a, b, { using: ['x', 'Y'] }),
	]);
});

test('parentheses in FROM: a join keeps the alias after them, and one item moves out of them as SQLite does', () => {
	const a = relation(['a']);
	const b = relation(['b']);
	assertSameAst(['select * from (a join b) join c', 'select * from a join b join c']);
	assert.deepStrictEqual((statementData('select * from (a join b) as j') as { from: unknown[] }).from, [
		join('inner', a, b, { alias: alias('j') }),
	]);
	assert.deepStrictEqual((statementData('select * from c join (a join b)') as { from: unknown[] }).from, [
		join('inner', relation(['c']), join('inner', a, b)),
	]);
	assert.deepStrictEqual((statementData('select * from (a as x)') as { from: unknown[] }).from, [
		relation(['a'], { alias: alias('x') }),
	]);
	assert.deepStrictEqual((statementData('select * from (a as x indexed by i) as y') as { from: unknown[] }).from, [
		relation(['a'], { alias: alias('y') }),
	]);
	assert.deepStrictEqual((statementData('select * from c join (a as x)') as { from: unknown[] }).from, [
		join('inner', relation(['c']), relation(['a'])),
	]);
	const select = ast('select * from c join ((a join b) as j) on 1') as Select;
	const outer = select.from[0] as Join;
	assert.equal(outer.right.kind === 'join' && outer.right.alias, null);
});

test('WHERE, GROUP BY, HAVING, ORDER BY and LIMIT; LIMIT a, b is LIMIT b OFFSET a', () => {
	assert.deepStrictEqual(
		statementData(
			'select a from t where b group by a, b having count(*) > 1 order by a desc nulls first, b asc, c nulls last limit 10 offset 5',
		),
		select({
			targets: [target(column('a'))],
			from: [relation(['t'])],
			where: column('b'),
			groupBy: [column('a'), column('b')],
			having: binary('>', call(['count'], [], { hasStar: true }), integer(1)),
			orderBy: [
				sortItem(column('a'), { direction: 'desc', nulls: 'first' }),
				sortItem(column('b')),
				sortItem(column('c'), { nulls: 'last' }),
			],
			limit: integer(10),
			offset: integer(5),
		}),
	);
	assertSameAst(['select 1 limit 10 offset 5', 'select 1 limit 5, 10']);
	assert.deepStrictEqual((statementData('select 1 limit 3') as { limit: unknown; offset: unknown }).offset, null);
});

test('windows: the WINDOW clause, references and frames with the implied end', () => {
	const data = statementData(
		'select f() over (w partition by a order by b rows between unbounded preceding and current row exclude ties) from t window w as (partition by c), v as (w range 1 preceding), u as (order by a groups between 1 following and unbounded following exclude no others), x as (w rows current row exclude current row), y as (w order by a range 2 following exclude group)',
	) as { targets: { expression: { over: unknown } }[]; windows: unknown[] };
	assert.deepStrictEqual(data.targets[0].expression.over, {
		kind: 'windowSpecification',
		referenceName: 'w',
		partitionBy: [column('a')],
		orderBy: [sortItem(column('b'))],
		frame: {
			kind: 'windowFrame',
			unit: 'rows',
			startBound: { kind: 'frameBound', boundType: 'unboundedPreceding', offset: null },
			endBound: { kind: 'frameBound', boundType: 'currentRow', offset: null },
			exclusion: 'ties',
		},
	});
	const specification = (fields: Record<string, unknown>) => ({
		kind: 'windowSpecification',
		referenceName: null,
		partitionBy: [],
		orderBy: [],
		frame: null,
		...fields,
	});
	const bound = (boundType: string, offset: unknown = null) => ({ kind: 'frameBound', boundType, offset });
	assert.deepStrictEqual(data.windows, [
		{ kind: 'windowDefinition', name: 'w', specification: specification({ partitionBy: [column('c')] }) },
		{
			kind: 'windowDefinition',
			name: 'v',
			specification: specification({
				referenceName: 'w',
				frame: {
					kind: 'windowFrame',
					unit: 'range',
					startBound: bound('preceding', integer(1)),
					endBound: bound('currentRow'),
					exclusion: null,
				},
			}),
		},
		{
			kind: 'windowDefinition',
			name: 'u',
			specification: specification({
				orderBy: [sortItem(column('a'))],
				frame: {
					kind: 'windowFrame',
					unit: 'groups',
					startBound: bound('following', integer(1)),
					endBound: bound('unboundedFollowing'),
					exclusion: null,
				},
			}),
		},
		{
			kind: 'windowDefinition',
			name: 'x',
			specification: specification({
				referenceName: 'w',
				frame: {
					kind: 'windowFrame',
					unit: 'rows',
					startBound: bound('currentRow'),
					endBound: bound('currentRow'),
					exclusion: 'currentRow',
				},
			}),
		},
		{
			kind: 'windowDefinition',
			name: 'y',
			specification: specification({
				referenceName: 'w',
				orderBy: [sortItem(column('a'))],
				frame: {
					kind: 'windowFrame',
					unit: 'range',
					startBound: bound('following', integer(2)),
					endBound: bound('currentRow'),
					exclusion: 'group',
				},
			}),
		},
	]);
	const partitioned = statementData('select f() over (w partition by a) from t') as {
		targets: { expression: { over: unknown } }[];
	};
	assert.deepStrictEqual(
		partitioned.targets[0].expression.over,
		specification({ referenceName: 'w', partitionBy: [column('a')] }),
	);
});

test('compound selects: the ORDER BY and LIMIT of the last select belong to the compound', () => {
	const one = select({ targets: [target(integer(1))] });
	const two = select({ targets: [target(integer(2))] });
	assert.deepStrictEqual(statementData('select 1 union all select 2 order by 1 limit 3'), {
		kind: 'setOperation',
		operator: 'union',
		isAll: true,
		left: one,
		right: two,
		...tail,
		orderBy: [sortItem(integer(1))],
		limit: integer(3),
	});
	const chain = statementData('select 1 union select 2 intersect select 1 except values (3)') as {
		kind: string;
		operator: string;
		left: { operator: string; left: { operator: string } };
	};
	assert.deepEqual([chain.operator, chain.left.operator, chain.left.left.operator], ['except', 'intersect', 'union']);
	const sql = 'select 1 union select 2 order by 1';
	const compound = ast(sql) as SetOperation;
	assert.deepEqual([compound.right.start, compound.right.end], [sql.indexOf('select 2'), sql.indexOf(' order')]);
	assert.deepEqual([compound.start, compound.end], [0, sql.length]);
});

test('VALUES has rows, and WITH goes into the statement', () => {
	assert.deepStrictEqual(statementData("values (1, 'a'), (2, 'b'), (3, 'c')"), {
		kind: 'values',
		rows: [[integer(1), string('a')], [integer(2), string('b')], [integer(3), string('c')]],
		with: null,
	});
	const cte = (name: string, fields: Record<string, unknown>) => ({
		kind: 'commonTableExpression',
		name,
		columns: [],
		materialized: null,
		query: select({ targets: [target(integer(1))] }),
		...fields,
	});
	assert.deepStrictEqual(
		statementData(
			'with recursive c(x, "Y") as (select 1), d as materialized (select 1), e as not materialized (select 1) select * from c',
		),
		{
			...select({ targets: [target({ kind: 'allColumns', qualifier: [] })], from: [relation(['c'])] }),
			with: {
				kind: 'with',
				isRecursive: true,
				queries: [
					cte('c', { columns: ['x', 'Y'] }),
					cte('d', { materialized: 'materialized' }),
					cte('e', { materialized: 'notMaterialized' }),
				],
			},
		},
	);
	const sql = 'with c as (select 1) values (1) union select 2';
	const statement = ast(sql) as SetOperation;
	assert.equal(statement.with?.queries[0].name, 'c');
	assert.equal(statement.left.kind === 'values' && statement.left.with, null);
	assert.deepEqual([statement.start, statement.end, statement.with?.start, statement.with?.end], [
		0,
		sql.length,
		0,
		'with c as (select 1)'.length,
	]);
});
