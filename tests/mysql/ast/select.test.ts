import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Select } from '../../../dialects/mysql/src/index.ts';
import {
	alias,
	assertSameAst,
	ast,
	column,
	data,
	integer,
	relation,
	select,
	statementData,
	string,
	target,
} from './helpers.ts';

test('a simple query has the shared nodes of a select', () => {
	assert.deepEqual(
		statementData('SELECT a, t.b FROM db.t WHERE a'),
		select({
			targets: [target(column('a')), target(column('t', 'b'))],
			from: [relation(['db', 't'])],
			where: column('a'),
		}),
	);
});

test('the hint, the modifiers, WITH ROLLUP, QUALIFY, INTO and the locking clauses are fields of the select', () => {
	const statement = ast(
		'select /*+ NO_ICP(t) */ sql_no_cache distinct straight_join high_priority a from t group by a with rollup qualify b into @x for update of t skip locked lock in share mode',
	) as Select;
	assert.deepEqual(
		data({
			hint: statement.hint,
			isDistinct: statement.isDistinct,
			modifiers: statement.modifiers,
			hasRollup: statement.hasRollup,
			qualify: statement.qualify,
		}),
		{
			hint: '/*+ NO_ICP(t) */',
			isDistinct: true,
			modifiers: ['highPriority', 'straightJoin', 'sqlNoCache'],
			hasRollup: true,
			qualify: column('b'),
		},
	);
	assert.deepEqual(data(statement.into), { kind: 'intoVariables', variables: [{ kind: 'userVariable', name: 'x' }] });
	assert.deepEqual(data(statement.locking), [
		{ kind: 'lockingClause', strength: 'update', tables: [['t']], waitPolicy: 'skipLocked' },
		{ kind: 'lockingClause', strength: 'share', tables: [], waitPolicy: 'wait' },
	]);
	assertSameAst(['select a into @x from t', 'select a from t into @x']);
	assertSameAst(['select a into @x from t order by a limit 1', 'select a from t order by a limit 1 into @x']);
	assert.equal(ast('select a into @x from t order by a limit 1').kind, 'select');
});

test('INTO OUTFILE keeps its options in the written order', () => {
	const statement = ast(
		"select a from t into outfile 'f' character set latin1 columns terminated by ',' optionally enclosed by '\"' lines starting by 0x3e",
	) as Select;
	assert.deepEqual(data(statement.into), {
		kind: 'intoOutfile',
		file: string('f'),
		characterSet: 'latin1',
		options: [
			{ kind: 'exportOption', clause: 'fields', option: 'terminatedBy', value: string(',') },
			{ kind: 'exportOption', clause: 'fields', option: 'optionallyEnclosedBy', value: string('"') },
			{
				kind: 'exportOption',
				clause: 'lines',
				option: 'startingBy',
				value: { kind: 'hexadecimalLiteral', value: '3e', characterSet: null },
			},
		],
	});
});

test('a table has its partitions, index hints and sample, and a derived table its columns and LATERAL', () => {
	const statement = ast(
		'select 1 from t partition (p1, p2) as x use index for join (i1, primary) ignore key (i2) tablesample bernoulli (10), lateral (select 1) as d (c)',
	) as Select;
	assert.deepEqual(data(statement.from), [
		relation(['t'], {
			alias: alias('x'),
			partitions: ['p1', 'p2'],
			indexHints: [
				{ kind: 'indexHint', action: 'use', scope: 'join', indexes: ['i1', 'primary'] },
				{ kind: 'indexHint', action: 'ignore', scope: null, indexes: ['i2'] },
			],
			tableSample: { kind: 'tableSample', method: 'bernoulli', percentage: integer(10) },
		}),
		{
			kind: 'subquerySource',
			query: select({ targets: [target(integer(1))] }),
			alias: alias('d', ['c']),
			isLateral: true,
		},
	]);
});

test('TABLE t is SELECT * FROM t, and VALUES has ORDER BY and LIMIT', () => {
	assert.deepEqual(statementData('table t order by a limit 1'), statementData('select * from t order by a limit 1'));
	const values = statementData('values row(1, 2), row(3, default) order by 1 limit 2') as Record<string, unknown>;
	assert.deepEqual([values.kind, values.rows, values.limit], ['values', [[integer(1), integer(2)], [integer(3), {
		kind: 'default',
	}]], integer(2)]);
});

test('clauses after a query in parentheses go into it, unless it has its own, and WITH goes into the query', () => {
	assertSameAst(['(select a from t) order by a limit 1', 'select a from t order by a limit 1']);
	assertSameAst(['with c as (select 1) (select * from c)', 'with c as (select 1) select * from c']);
	const nested = statementData('(select a from t limit 2) order by a limit 1') as Record<string, unknown>;
	assert.deepEqual([nested.kind, (nested.query as Record<string, unknown>).limit, nested.limit], [
		'parenthesizedQuery',
		integer(2),
		integer(1),
	]);
	const union = statementData('select 1 union all (select 2) order by 1') as Record<string, unknown>;
	assert.deepEqual([union.kind, union.isAll, (union.orderBy as unknown[]).length], ['setOperation', true, 1]);
});

test('GROUP BY takes ROLLUP, CUBE, GROUPING SETS and (), and a window has its frame', () => {
	const statement = ast(
		'select row_number() over (partition by a order by b rows between 1 preceding and unbounded following exclude ties) from t group by rollup (a), grouping sets ((a), ())',
	) as Select;
	assert.deepEqual(data(statement.groupBy), [
		{ kind: 'rollup', items: [column('a')] },
		{ kind: 'groupingSets', items: [column('a'), { kind: 'emptyGroupingSet' }] },
	]);
	const over = (statement.targets[0].expression as { over: unknown }).over;
	assert.deepEqual(data(over), {
		kind: 'windowSpecification',
		referenceName: null,
		partitionBy: [column('a')],
		orderBy: [{ kind: 'sortItem', expression: column('b'), direction: 'asc' }],
		frame: {
			kind: 'windowFrame',
			unit: 'rows',
			startBound: { kind: 'frameBound', boundType: 'preceding', offset: integer(1) },
			endBound: { kind: 'frameBound', boundType: 'unboundedFollowing', offset: null },
			exclusion: 'ties',
		},
	});
});

test('JSON_TABLE has its columns', () => {
	const statement = ast(
		"select * from json_table(@j, '$[*]' columns (n for ordinality, a int path '$.a' default '0' on empty error on error, b json exists path '$.b', nested path '$.c' columns (c text path '$'))) as j",
	) as Select;
	assert.deepEqual(data(statement.from[0]), {
		kind: 'jsonTable',
		document: { kind: 'userVariable', name: 'j' },
		path: string('$[*]'),
		columns: [
			{ kind: 'ordinalityColumn', name: 'n' },
			{
				kind: 'jsonTableValueColumn',
				name: 'a',
				type: {
					kind: 'typeName',
					name: 'int',
					length: null,
					scale: null,
					isUnsigned: false,
					isZerofill: false,
					characterSet: null,
					isBinary: false,
					values: [],
					isArray: false,
				},
				collation: null,
				path: string('$.a'),
				onEmpty: { kind: 'jsonBehavior', behavior: 'default', expression: string('0') },
				onError: { kind: 'jsonBehavior', behavior: 'error', expression: null },
			},
			{
				kind: 'jsonTableExistsColumn',
				name: 'b',
				type: {
					kind: 'typeName',
					name: 'json',
					length: null,
					scale: null,
					isUnsigned: false,
					isZerofill: false,
					characterSet: null,
					isBinary: false,
					values: [],
					isArray: false,
				},
				collation: null,
				path: string('$.b'),
				onEmpty: null,
				onError: null,
			},
			{
				kind: 'jsonTableNestedColumns',
				path: string('$.c'),
				columns: [
					{
						kind: 'jsonTableValueColumn',
						name: 'c',
						type: {
							kind: 'typeName',
							name: 'text',
							length: null,
							scale: null,
							isUnsigned: false,
							isZerofill: false,
							characterSet: null,
							isBinary: false,
							values: [],
							isArray: false,
						},
						collation: null,
						path: string('$'),
						onEmpty: null,
						onError: null,
					},
				],
			},
		],
		alias: alias('j'),
	});
});
