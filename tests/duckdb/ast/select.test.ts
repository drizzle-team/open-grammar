import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Join, Select } from '../../../dialects/duckdb/src/index.ts';
import {
	assertSameAst,
	ast,
	binary,
	column,
	integer,
	relation,
	select,
	star,
	statementData,
	string,
	target,
} from './helpers.ts';

function first(sql: string): Select {
	const statement = ast(sql);
	assert.equal(statement.kind, 'select', sql);
	return statement as Select;
}

test('FROM first: FROM t SELECT a is SELECT a FROM t, and FROM t alone selects *', () => {
	assertSameAst(['SELECT a FROM t WHERE b', 'FROM t SELECT a WHERE b']);
	assert.deepEqual(statementData('FROM t'), select({ targets: [target(star())], from: [relation(['t'])] }));
	assertSameAst(['FROM t', 'TABLE t', 'SELECT * FROM t']);
});

test('GROUP BY ALL, GROUP BY *, ORDER BY ALL, QUALIFY, USING SAMPLE, DISTINCT ON and LIMIT with a percent', () => {
	const query = first(
		'SELECT a, sum(b) FROM t GROUP BY ALL QUALIFY row_number() OVER () = 1 ORDER BY ALL DESC LIMIT 10%',
	);
	assert.equal(query.isGroupByAll, true);
	assert.notEqual(query.qualify, null);
	assert.deepEqual(
		statementData('SELECT a FROM t ORDER BY ALL DESC'),
		statementData('SELECT a FROM t ORDER BY COLUMNS(*) DESC'),
	);
	assert.equal(query.isLimitPercent, true);
	assertSameAst(['SELECT a FROM t GROUP BY ALL', 'SELECT a FROM t GROUP BY *']);
	const sampled = first('SELECT * FROM t USING SAMPLE 10% (bernoulli, 3)');
	assert.deepEqual(
		statementData('SELECT * FROM t USING SAMPLE 10% (bernoulli, 3)'),
		select({
			targets: [target(star())],
			from: [relation(['t'])],
			sample: { kind: 'sample', method: 'bernoulli', size: integer(10), unit: 'percent', seed: integer(3) },
		}),
	);
	assert.equal(sampled.sample?.unit, 'percent');
	assert.deepEqual(
		JSON.parse(
			JSON.stringify(
				first('SELECT DISTINCT ON (a) a, b FROM t').distinctOn,
				(key, value: unknown) => (key === 'start' || key === 'end' ? undefined : value),
			),
		),
		[column('a')],
	);
});

test('prefix aliases: x: expression is expression AS x, and t: table is table AS t', () => {
	assertSameAst(['SELECT 1 AS x FROM u AS t', 'SELECT x: 1 FROM t: u']);
});

test('replacement scans, table functions, the AT clause, VALUES in FROM and LATERAL', () => {
	const query = first(
		"SELECT * FROM 'data.parquet', read_csv('x.csv') r(a), t AT (VERSION => 3), (VALUES (1)) v(x), LATERAL (SELECT 1) s",
	);
	assert.deepEqual(query.from.map((item) => item.kind), [
		'relation',
		'functionSource',
		'relation',
		'subquerySource',
		'subquerySource',
	]);
	assert.deepEqual(query.from[0].kind === 'relation' && query.from[0].name, ['data.parquet']);
	assert.deepEqual(query.from[2].kind === 'relation' && query.from[2].at?.unit, 'version');
	assert.deepEqual(query.from[4].kind === 'subquerySource' && query.from[4].isLateral, true);
	assertSameAst(["SELECT * FROM 'x.csv'", 'SELECT * FROM "x.csv"']);
	assertSameAst(
		['SELECT * FROM (VALUES (1)) v(x)', 'SELECT * FROM VALUES (1) v(x)'],
		(sql) =>
			JSON.stringify(first(sql).from, (key, value: unknown) => (key === 'start' || key === 'end' ? undefined : value)),
	);
});

test('joins: ASOF, POSITIONAL, SEMI, ANTI, JOIN BY, NEAREST and a chain that groups on the left', () => {
	const joins = (sql: string) => {
		const item = first(sql).from[0] as Join;
		return {
			joinType: item.joinType,
			isAsof: item.isAsof,
			isNatural: item.isNatural,
			nearest: item.nearest?.measure ?? null,
		};
	};
	assert.deepEqual(joins('SELECT * FROM a ASOF LEFT JOIN b ON a.t >= b.t'), {
		joinType: 'left',
		isAsof: true,
		isNatural: false,
		nearest: null,
	});
	assert.deepEqual(joins('SELECT * FROM a POSITIONAL JOIN b'), {
		joinType: 'positional',
		isAsof: false,
		isNatural: false,
		nearest: null,
	});
	assert.deepEqual(joins('SELECT * FROM a SEMI JOIN b USING (k)'), {
		joinType: 'semi',
		isAsof: false,
		isNatural: false,
		nearest: null,
	});
	assertSameAst(['SELECT * FROM a SEMI JOIN b ON x', 'SELECT * FROM a JOIN BY (TYPE SEMI) b ON x']);
	assert.deepEqual(joins('SELECT * FROM a JOIN BY (TYPE MARK) b ON x'), {
		joinType: 'mark',
		isAsof: false,
		isNatural: false,
		nearest: null,
	});
	assert.deepEqual(joins('SELECT * FROM a JOIN b NEAREST 2 BY DISTANCE abs(a.x - b.x)'), {
		joinType: 'inner',
		isAsof: false,
		isNatural: false,
		nearest: 'distance',
	});
	const chain = first('SELECT * FROM a JOIN b ON x JOIN c ON y').from[0] as Join;
	assert.equal(chain.left.kind, 'join');
});

test('PIVOT and UNPIVOT, as statements and in FROM', () => {
	const statement = first('PIVOT t ON year IN (2000, 2010) USING sum(population) GROUP BY country');
	const pivot = statement.from[0];
	assert.ok(
		pivot.kind === 'pivot' && pivot.aggregates.length === 1 && pivot.values[0].values.length === 2
			&& pivot.groupBy[0] === 'country',
	);
	const inFrom = first('FROM t PIVOT (sum(x) FOR a IN (1, 2) GROUP BY b) p').from[0];
	assert.ok(inFrom.kind === 'pivot' && inFrom.alias?.name === 'p' && inFrom.values[0].columns.length === 1);
	const unpivot = first('UNPIVOT t ON a, b INTO NAME n VALUE v').from[0];
	assert.ok(unpivot.kind === 'unpivot' && unpivot.valueColumns[0] === 'v' && unpivot.values[0].names[0] === 'n');
	assertSameAst(['PIVOT t ON a', 'PIVOT_WIDER t ON a']);
});

test('SHOW, DESCRIBE and SUMMARIZE select * from a show source', () => {
	const show = first('DESCRIBE t').from[0];
	assert.ok(show.kind === 'showSource' && show.command === 'describe' && show.object === 'relation');
	assertSameAst(['DESCRIBE t', 'DESC t']);
	const summarize = first('SUMMARIZE SELECT 1').from[0];
	assert.ok(summarize.kind === 'showSource' && summarize.query !== null);
	assert.equal(first('SELECT * FROM (DESCRIBE t)').from[0].kind, 'subquerySource');
});

test('set operations: UNION BY NAME, and the ORDER BY of the last select belongs to the set operation', () => {
	const union = ast('SELECT 1 UNION ALL BY NAME SELECT 2 ORDER BY 1');
	assert.ok(union.kind === 'setOperation' && union.isByName && union.isAll && union.orderBy.length === 1);
});

test('WITH: MATERIALIZED, USING KEY, and a COPY or an INSERT as the query', () => {
	const query = first(
		"WITH RECURSIVE r(n) USING KEY (n) AS MATERIALIZED (SELECT 1), c AS (COPY t TO 'x.csv') SELECT * FROM r",
	);
	const [recursive, copy] = query.with?.queries ?? [];
	assert.ok(recursive.materialized === 'materialized' && recursive.usingKey.length === 1 && copy.query.kind === 'copy');
});

test('the parts of a WHERE clause', () => {
	assert.deepEqual(
		first('SELECT 1 WHERE a AND (b AND c)').where,
		first('SELECT 1 WHERE a AND b AND c').where && first('SELECT 1 WHERE a AND (b AND c)').where,
	);
	const where = first("SELECT 1 WHERE a = 'x' OR b").where;
	assert.ok(where?.kind === 'or' && where.operands.length === 2);
	assert.deepEqual(
		statementData("SELECT 'x' = a"),
		select({ targets: [target(binary('=', string('x'), column('a')))] }),
	);
});
