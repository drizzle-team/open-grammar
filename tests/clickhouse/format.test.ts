import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format, type FormatOptions, parse } from '../../dialects/clickhouse/src/index.ts';
import { format as formatPostgres } from '../../dialects/postgres/src/index.ts';
import { acceptedTexts } from '../kit/dialect.ts';
import {
	assertCommentsKept,
	assertFormatKeepsCorpus,
	assertLongStatementsFormat,
	longFormatCases,
	standardComments,
} from '../kit/format.ts';
import { isSameClickhouseAst, kit, treeOf } from './kit.ts';

/** Checks the result, and that a second run changes nothing. */
function formatsTo(source: string, expected: string, options?: FormatOptions): void {
	const lines = expected.replace(/^\n/, '').replace(/\n\t*$/, '').replace(/^\t\t/gm, '');
	assert.equal(format(source, options), lines);
	assert.equal(format(lines, options), lines);
}

test('clickhouse format: the clauses of a query start lines in the order of ClickHouse', () => {
	formatsTo(
		"with 10 as n select a, count() as c from t final array join arr as e prewhere a > 0 where b = 1 group by a with totals having c > n window w as (order by a) qualify c > 1 order by a with fill from 1 to 10 limit 1 by a limit 5 settings max_threads = 1 union all select 1, 2 into outfile 'x.csv' format CSV",
		`
		with 10 as n
		select a, count() as c
		from t final
		array join arr as e
		prewhere a > 0
		where b = 1
		group by a with totals
		having c > n
		window w as (order by a)
		qualify c > 1
		order by a with fill from 1 to 10
		limit 1 by a
		limit 5
		settings max_threads = 1
		union all
		select 1, 2
		into outfile 'x.csv'
		format CSV
		`,
	);
	formatsTo(
		'select a from t global any left join u using (a) left array join b as x, e paste join v where x settings max_threads = 8, max_memory_usage = 10000000000, max_execution_time = 10',
		`
		select a
		from t
		global any left join u using (a)
		left array join b as x, e
		paste join v
		where x
		settings
		  max_threads = 8,
		  max_memory_usage = 10000000000,
		  max_execution_time = 10
		`,
	);
	formatsTo(
		'from t |> where a > 1 |> select a, b |> order by a',
		'from t\n|> where a > 1\n|> select a, b\n|> order by a',
	);
});

test('clickhouse format: CREATE TABLE has one column per line, and the engine and each clause of the storage get a line', () => {
	formatsTo(
		"create table if not exists db.t on cluster c (id UInt64, name LowCardinality(String) default '' codec(ZSTD(1)), created DateTime64(3, 'UTC') materialized now(), index i name type bloom_filter granularity 4, projection p (select id order by name)) engine = ReplicatedMergeTree('/t/{shard}', '{replica}') partition by toYYYYMM(created) order by (id, created) ttl created + interval 30 day delete settings index_granularity = 8192 comment 'events'",
		`
		create table if not exists db.t on cluster c (
		  id UInt64,
		  name LowCardinality(String) default '' codec(ZSTD(1)),
		  created DateTime64(3, 'UTC') materialized now(),
		  index i name type bloom_filter granularity 4,
		  projection p (select id order by name)
		)
		engine = ReplicatedMergeTree('/t/{shard}', '{replica}')
		partition by toYYYYMM(created)
		order by (id, created)
		ttl created + interval 30 day delete
		settings index_granularity = 8192
		comment 'events'
		`,
	);
	formatsTo('create table t engine = Memory as select 1', 'create table t\nengine = Memory\nas\nselect 1');
	formatsTo('create table t2 as t1 engine = Memory', 'create table t2 as t1 engine = Memory');
});

test('clickhouse format: views, materialized views and dictionaries', () => {
	formatsTo(
		'create materialized view mv to totals (day Date, n UInt64) as select toDate(ts) as day, count() as n from events group by day',
		`
		create materialized view mv to totals (
		  day Date,
		  n UInt64
		) as
		select toDate(ts) as day, count() as n
		from events
		group by day
		`,
	);
	formatsTo(
		'create materialized view mv engine = SummingMergeTree order by day populate as select toDate(ts) as day from events',
		`
		create materialized view mv
		engine = SummingMergeTree
		order by day
		populate
		as
		select toDate(ts) as day
		from events
		`,
	);
	formatsTo(
		'create materialized view mv refresh every 1 hour append to t as select now()',
		'create materialized view mv\nrefresh every 1 hour append\nto t as\nselect now()',
	);
	formatsTo(
		"create dictionary d (id UInt64, name String default '' injective) primary key id source(clickhouse(host 'localhost' port 9000 table 'names')) lifetime(min 0 max 300) layout(hashed())",
		`
		create dictionary d (
		  id UInt64,
		  name String default '' injective
		)
		primary key id
		source(clickhouse(host 'localhost' port 9000 table 'names'))
		lifetime(min 0 max 300)
		layout(hashed())
		`,
	);
});

test('clickhouse format: ALTER has one command per line when it has more than one', () => {
	formatsTo(
		'alter table t on cluster c add column x UInt8 default 0 after a, drop column y, modify ttl d + interval 1 day',
		`
		alter table t on cluster c
		  add column x UInt8 default 0 after a,
		  drop column y,
		  modify ttl d + interval 1 day
		`,
	);
	formatsTo('alter table t update x = 1 in partition 1 where 1', 'alter table t update x = 1 in partition 1 where 1');
	formatsTo(
		'alter table t delete where a = 1 settings mutations_sync = 2',
		'alter table t delete where a = 1 settings mutations_sync = 2',
	);
});

test('clickhouse format: lambdas, long calls, CASE and the ternary break when they do not fit', () => {
	formatsTo(
		'select arrayMap(x -> x * 2 + some_long_column_name, arrayFilter(y -> y > 0, values_array)) as doubled from t',
		`
		select
		  arrayMap(
		    x -> x * 2 + some_long_column_name,
		    arrayFilter(
		      y -> y > 0,
		      values_array
		    )
		  ) as doubled
		from t
		`,
		{ lineWidth: 40 },
	);
	formatsTo(
		"select number_of_rows > 100 ? 'many rows here' : 'few rows here' as size, case when a = 1 then 'one' else 'many' end from t",
		`
		select
		  number_of_rows > 100
		    ? 'many rows here'
		    : 'few rows here' as size,
		  case
		    when a = 1 then 'one'
		    else 'many'
		  end
		from t
		`,
		{ lineWidth: 40 },
	);
	formatsTo('select a?b:c, (x, y) -> x + y', 'select a ? b : c, (x, y) -> x + y');
});

test('clickhouse format: the inline data of INSERT keeps its bytes and the line break before it', () => {
	formatsTo("insert into t(a,b) values(1,'x'),  (2,'y')", "insert into t (a, b)\nvalues (1,'x'),  (2,'y')");
	assert.equal(format('insert into t format CSV\n1,"a b"  ,2\n3,4\n'), 'insert into t\nformat CSV\n1,"a b"  ,2\n3,4\n');
	formatsTo('insert into t format TSV  1\t2  \n\nselect 1', 'insert into t\nformat TSV  1\t2  \n\nselect 1');
	formatsTo('insert into t values -- rows\n(1)', 'insert into t\nvalues -- rows\n(1)');
	formatsTo(
		'insert into t settings async_insert = 1 format JSONEachRow {"a": 1}',
		'insert into t\nsettings async_insert = 1\nformat JSONEachRow {"a": 1}',
	);
	formatsTo('insert into t (a) select b from u format Native', 'insert into t (a)\nselect b\nfrom u\nformat Native');
	assert.equal(
		format('insert into t values (1)  ;  insert into t values (2)'),
		'insert into t\nvalues (1);\n\ninsert into t\nvalues (2)',
	);
});

test('clickhouse format: the keyword case changes only keywords, and names, functions and types keep their case', () => {
	formatsTo(
		"select toDate(x), CAST(y AS Nullable(UInt8)), any(z), count(), key, interval 1 day, date '2020-01-01', true, null from t where select = 1 and a is not null",
		"SELECT toDate(x), CAST(y AS Nullable(UInt8)), any(z), count(), key, INTERVAL 1 day, DATE '2020-01-01', TRUE, NULL\nFROM t\nWHERE select = 1 AND a IS NOT NULL",
		{ keywordCase: 'upper', lineWidth: 120 },
	);
	formatsTo('alter table t delete in   partition 1 where 1', 'ALTER TABLE t DELETE IN   PARTITION 1 WHERE 1', {
		keywordCase: 'upper',
	});
	formatsTo(
		'CREATE TABLE t (a UInt8, b DOUBLE PRECISION) ENGINE = MergeTree ORDER BY a',
		'create table t (\n  a UInt8,\n  b DOUBLE PRECISION\n)\nengine = MergeTree\norder by a',
		{ keywordCase: 'lower' },
	);
});

test('clickhouse format: heredocs, parameters, settings, comments, tuple access, casts and numbers keep their meaning', () => {
	formatsTo(
		"select $doc$ a  b $doc$, {id:UInt64}, {t:Identifier}.x, a.1, a.b.c, t.1.2, x::Array(UInt8), [1,2]::Array(UInt8), (1,2)::Tuple(UInt8, UInt8), [3,4,5]::Array(Int64)[2]::Int8, CAST([1,2] AS Array(Int128)), 1e3, 0x1F, 1., .5 + 1, -1, - -1, @@version from t settings m = {'a': 'b'}",
		`
		select
		  $doc$ a  b $doc$,
		  {id:UInt64},
		  {t:Identifier}.x,
		  a.1,
		  a.b.c,
		  t.1.2,
		  x::Array(UInt8),
		  [1,2]::Array(UInt8),
		  (1,2)::Tuple(UInt8, UInt8),
		  [3,4,5]::Array(Int64)[2]::Int8,
		  CAST([1,2] AS Array(Int128)),
		  1e3,
		  0x1F,
		  1.,
		  .5 + 1,
		  -1,
		  - -1,
		  @@version
		from t
		settings m = {'a': 'b'}
		`,
	);
	formatsTo('select 1 -- one\n# two\n#! three\n, 2', 'select\n  1 -- one\n  # two\n  #! three\n  ,\n  2');
	formatsTo('# \nselect 1', '# \nselect 1');
});

test('clickhouse format: a statement with an error keeps its text, and a text that is an expression is formatted as one', () => {
	assert.equal(format('select  1;  selec  2;select 3'), 'select 1;\nselec  2;\nselect 3');
	assert.equal(format('a+b  *c'), 'a + b * c');
	assert.equal(format('a  = = b'), 'a  = = b');
	formatsTo('x+1 from t', 'x + 1\nfrom t', { implicitSelect: true });
});

/** The constructs of tests/shared/constructs.test.ts that ClickHouse parses. */
const sharedConstructs: readonly string[] = [
	'select first_column, second_column, case when a = 1 then 2 else 3 end from t where first_column = 1 and second_column = 2',
	'with a as (select 1), b as (select column_one, column_two from some_table where column_one is not null) select * from a, b where exists (select 1 from b)',
	'insert into t (a) select b from u where c > 1',
	'update t set a=1, b=2 where id=3',
	'delete from t where x in (select y from z)',
	'create table t2 as select a, b from t where c > 1',
	'select -1, - -1, a - -1, +b, count(*), f(a, b), t.*, x in (1, 2), x not in (select 1)',
	'select sum(x) filter (where y) over (partition by z order by w), count(*) over w from t window w as (order by a)',
	'select sum(x) over (partition by z order by w), count(*) over w from t window w as (order by a)',
	'select row_number() over (partition by some_long_column order by other_long_column rows between unbounded preceding and current row) from t',
	'select a from t union all select b from u except select c from v order by 1',
	'select * from a join b on a.id = b.id left join c using (id) cross join d where a.x = 1 group by a.y having count(*) > 1 order by 1 desc limit 5 offset 10',
	"select case x when 1 then 'one' when 2 then 'two' else 'many' end as name from t",
	'create view v as select a, b from t',
	'create index i on t (a, b)',
	'alter table t add column c int, drop column d',
	'explain select a from t where x = 1',
	'grant select, insert on t to u',
	'select a, -- first\n/* b */ b\n-- own\n, c from t -- tail\nwhere x; -- end\n-- last',
];

test('clickhouse format: a construct that ClickHouse shares with Postgres gets the layout of Postgres', () => {
	for (const sql of sharedConstructs) {
		assert.deepEqual(parse(sql).errors, [], sql);
		for (const lineWidth of [80, 30]) assert.equal(format(sql, { lineWidth }), formatPostgres(sql, { lineWidth }), sql);
	}
	// The rows of VALUES are inline data, so they keep their text.
	assert.equal(format('insert into t(a,b) values(1,2),(3,4)'), 'insert into t (a, b)\nvalues (1,2),(3,4)');
	assert.equal(formatPostgres('insert into t(a,b) values(1,2),(3,4)'), 'insert into t (a, b)\nvalues (1, 2), (3, 4)');
});

test('clickhouse format: very deep statements and very long lists keep their text or are formatted, without an error', () => {
	const lines = (count: number, item: (index: number) => string, separator: string) =>
		Array.from({ length: count }, (_, index) => item(index)).join(separator);
	assertLongStatementsFormat(kit, {}, [
		// The rows of VALUES are inline data on the line of VALUES, and a lightweight UPDATE needs WHERE.
		...longFormatCases.filter((item) => !item.sql.startsWith('insert') && !item.sql.startsWith('update')),
		{ sql: `insert into t values ${lines(10000, () => '(1)', ', ')}`, lineCount: 2 },
		{ sql: `update t set ${lines(10000, (index) => `c${index} = 1`, ', ')} where 1`, lineCount: 10003 },
		{ sql: `select * from t0 ${lines(3000, (index) => `array join a${index}`, ' ')}`, lineCount: 3002 },
		{ sql: `alter table t ${lines(5000, (index) => `add column c${index} UInt8`, ', ')}`, lineCount: 5001 },
	]);
});

test('clickhouse format: every accepted corpus statement keeps its tokens and its tree, a second run changes nothing, and the result parses', () => {
	assertFormatKeepsCorpus(kit, acceptedTexts(kit), { isSameAst: isSameClickhouseAst, invariants: { tree: treeOf } });
});

test('clickhouse format: comments between the tokens of corpus statements are never lost', () => {
	assertCommentsKept(kit, acceptedTexts(kit), {
		comments: [...standardComments, '# g\n', '#! h\n'],
		minimumChecked: 500,
	});
});
