import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	assertSameAst,
	ast,
	binary,
	column,
	integer,
	relation,
	select,
	sortItem,
	statementData,
	tail,
	target,
} from './helpers.ts';

const a = column('a');
const b = column('b');
const one = target(integer(1));

test('a SELECT with every clause', () => {
	const sql =
		'SELECT DISTINCT ON (a) a AS x, b y INTO TEMP t2 FROM t WHERE a > 1 GROUP BY DISTINCT a, () HAVING count(*) > 1 WINDOW w AS (PARTITION BY a) ORDER BY a LIMIT 10 OFFSET 5 FOR UPDATE OF t SKIP LOCKED';
	assert.deepStrictEqual(
		statementData(sql),
		select({
			distinct: { kind: 'distinct', on: [a] },
			targets: [target(a, 'x'), target(b, 'y')],
			into: { kind: 'into', table: ['t2'], persistence: 'temporary' },
			from: [relation(['t'])],
			where: binary('>', a, integer(1)),
			groupBy: [a, { kind: 'emptyGroupingSet' }],
			isGroupByDistinct: true,
			having: binary('>', {
				kind: 'functionCall',
				name: ['count'],
				arguments: [],
				hasStar: true,
				isDistinct: false,
				isVariadic: false,
				orderBy: [],
				withinGroup: [],
				filter: null,
				nullTreatment: null,
				over: null,
			}, integer(1)),
			windows: [{
				kind: 'windowDefinition',
				name: 'w',
				specification: { kind: 'windowSpecification', referenceName: null, partitionBy: [a], orderBy: [], frame: null },
			}],
			orderBy: [sortItem(a)],
			limit: integer(10),
			offset: integer(5),
			locking: [{ kind: 'lockingClause', strength: 'update', tables: [['t']], waitPolicy: 'skipLocked' }],
		}),
	);
});

test('SELECT without targets, DISTINCT without ON, and SELECT ALL', () => {
	assert.deepStrictEqual(statementData('SELECT'), select());
	assert.deepStrictEqual(
		statementData('SELECT DISTINCT a'),
		select({ distinct: { kind: 'distinct', on: [] }, targets: [target(a)] }),
	);
	assertSameAst(['SELECT ALL a', 'SELECT a']);
	assert.deepStrictEqual(
		statementData('SELECT *'),
		select({ targets: [target({ kind: 'allColumns', qualifier: [] })] }),
	);
});

test('INTO spellings', () => {
	assertSameAst(['SELECT 1 INTO TEMPORARY TABLE t', 'SELECT 1 INTO LOCAL TEMP t', 'SELECT 1 INTO GLOBAL TEMPORARY t']);
	assert.deepStrictEqual((statementData('SELECT 1 INTO UNLOGGED t') as { into: unknown }).into, {
		kind: 'into',
		table: ['t'],
		persistence: 'unlogged',
	});
	assert.deepStrictEqual((statementData('SELECT 1 INTO s.t') as { into: unknown }).into, {
		kind: 'into',
		table: ['s', 't'],
		persistence: 'permanent',
	});
});

test('VALUES', () => {
	assert.deepStrictEqual(statementData('VALUES (1, 2), (3, DEFAULT) ORDER BY 1'), {
		kind: 'values',
		rows: [
			[integer(1), integer(2)],
			[integer(3), { kind: 'default' }],
		],
		...tail,
		orderBy: [sortItem(integer(1))],
	});
});

test('TABLE is SELECT * FROM', () => {
	assertSameAst(['TABLE ONLY t', 'SELECT * FROM ONLY t']);
});

test('set operations', () => {
	assert.deepStrictEqual(statementData('SELECT 1 UNION ALL SELECT 2 EXCEPT SELECT 3 ORDER BY 1'), {
		kind: 'setOperation',
		operator: 'except',
		isAll: false,
		left: {
			kind: 'setOperation',
			operator: 'union',
			isAll: true,
			left: select({ targets: [one] }),
			right: select({ targets: [target(integer(2))] }),
			...tail,
		},
		right: select({ targets: [target(integer(3))] }),
		...tail,
		orderBy: [sortItem(integer(1))],
	});
	assertSameAst(['SELECT 1 INTERSECT SELECT 2', 'SELECT 1 INTERSECT DISTINCT SELECT 2']);
});

test('parentheses around a select are dropped, and the outer clauses go inside', () => {
	assertSameAst(['((SELECT 1)) ORDER BY 1 LIMIT 2', 'SELECT 1 ORDER BY 1 LIMIT 2']);
	assert.deepStrictEqual(statementData('(SELECT 1 ORDER BY 1) UNION SELECT 2'), {
		kind: 'setOperation',
		operator: 'union',
		isAll: false,
		left: select({ targets: [one], orderBy: [sortItem(integer(1))] }),
		right: select({ targets: [target(integer(2))] }),
		...tail,
	});
});

test('WITH, WITH RECURSIVE, MATERIALIZED, SEARCH and CYCLE', () => {
	const statement = statementData(
		'WITH RECURSIVE r (n) AS NOT MATERIALIZED (SELECT 1) SEARCH BREADTH FIRST BY n SET s CYCLE n SET c TO 1 DEFAULT 0 USING p SELECT * FROM r',
	) as { with: unknown };
	assert.deepStrictEqual(statement.with, {
		kind: 'with',
		isRecursive: true,
		queries: [{
			kind: 'commonTableExpression',
			name: 'r',
			columns: ['n'],
			materialized: 'notMaterialized',
			query: select({ targets: [one] }),
			search: { kind: 'searchClause', isBreadthFirst: true, columns: ['n'], sequenceColumn: 's' },
			cycle: {
				kind: 'cycleClause',
				columns: ['n'],
				markColumn: 'c',
				markValue: integer(1),
				markDefault: integer(0),
				pathColumn: 'p',
			},
		}],
	});
	assertSameAst([
		'WITH RECURSIVE r AS (SELECT 1) CYCLE n SET c USING p SELECT 1',
		'WITH RECURSIVE r AS (SELECT 1) CYCLE n SET c TO true DEFAULT false USING p SELECT 1',
	]);
	const data = statementData('WITH x AS MATERIALIZED (DELETE FROM t RETURNING *) SELECT 1') as {
		with: { queries: { materialized: string; query: { kind: string } }[] };
	};
	assert.equal(data.with.queries[0].materialized, 'materialized');
	assert.equal(data.with.queries[0].query.kind, 'delete');
});

test('grouping sets', () => {
	const statement = statementData(
		'SELECT 1 GROUP BY ROLLUP (a, (a, b)), CUBE (a), GROUPING SETS ((), a, ROLLUP (b))',
	) as { groupBy: unknown };
	assert.deepStrictEqual(statement.groupBy, [
		{ kind: 'rollup', items: [a, { kind: 'row', items: [a, b] }] },
		{ kind: 'cube', items: [a] },
		{ kind: 'groupingSets', items: [{ kind: 'emptyGroupingSet' }, a, { kind: 'rollup', items: [b] }] },
	]);
});

test('ORDER BY with USING and NULLS', () => {
	const statement = statementData('SELECT 1 ORDER BY a USING > NULLS LAST, b DESC') as { orderBy: unknown };
	assert.deepStrictEqual(statement.orderBy, [
		sortItem(a, { direction: 'using', usingOperator: ['>'], nulls: 'last' }),
		sortItem(b, { direction: 'desc' }),
	]);
});

test('LIMIT, OFFSET and FETCH are one form', () => {
	assertSameAst([
		'SELECT 1 LIMIT 5 OFFSET 2',
		'SELECT 1 OFFSET 2 ROWS FETCH FIRST 5 ROWS ONLY',
		'SELECT 1 OFFSET 2 FETCH NEXT 5 ROW ONLY',
	]);
	assertSameAst(['SELECT 1 LIMIT ALL', 'SELECT 1']);
	const implied = ast('SELECT 1 ORDER BY 1 FETCH FIRST ROW WITH TIES');
	assert.ok(implied.kind === 'select');
	assert.deepStrictEqual(
		JSON.parse(
			JSON.stringify(
				[implied.limit, implied.hasTies],
				(key, value: unknown) => (key === 'start' || key === 'end' ? undefined : value),
			),
		),
		[integer(1), true],
	);
	assert.deepStrictEqual((statementData('SELECT 1 FETCH FIRST -1 ROWS ONLY') as { limit: unknown }).limit, integer(-1));
});

test('locking clauses', () => {
	const statement = statementData('SELECT 1 FOR NO KEY UPDATE FOR KEY SHARE OF a, b NOWAIT FOR SHARE') as {
		locking: unknown;
	};
	assert.deepStrictEqual(statement.locking, [
		{ kind: 'lockingClause', strength: 'noKeyUpdate', tables: [], waitPolicy: 'wait' },
		{ kind: 'lockingClause', strength: 'keyShare', tables: [['a'], ['b']], waitPolicy: 'noWait' },
		{ kind: 'lockingClause', strength: 'share', tables: [], waitPolicy: 'wait' },
	]);
	assertSameAst(['SELECT 1 FOR READ ONLY', 'SELECT 1']);
});
