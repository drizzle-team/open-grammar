import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format, type FormatOptions, parse } from '../../dialects/duckdb/src/index.ts';
import { format as formatPostgres } from '../../dialects/postgres/src/index.ts';
import type { KitText } from '../kit/dialect.ts';
import {
	assertCommentsKept,
	assertFormatKeepsCorpus,
	assertLongStatementsFormat,
	standardComments,
} from '../kit/format.ts';
import { isParsed, readCorpus } from './conformance/oracle.ts';
import { kit } from './kit.ts';

/** Checks the result, and that a second run changes nothing. */
function formatsTo(source: string, expected: string, options?: FormatOptions): void {
	const lines = expected.replace(/^\n/, '').replace(/\n\t*$/, '').replace(/^\t\t/gm, '');
	assert.equal(format(source, options), lines);
	assert.equal(format(lines, options), lines);
}

// The corpus check compares the ASTs before and after the format. `oracle.ts --format` compares the trees of DuckDB.
const texts: readonly KitText<object>[] = readCorpus().map((entry) => ({
	sql: entry.sql,
	options: {},
	isAccepted: isParsed(entry.legacy) || isParsed(entry.peg),
}));
const isAccepted = (text: KitText<object>): boolean => text.isAccepted && parse(text.sql).errors.length === 0;
/**
 * The two statements of test/sql/parser/test_deep_expression_nesting.test nest 1,100 levels deep, which exceeds the call
 * stack of the layout, so they keep their text. DuckDB itself can stop the process on them.
 */
const isDeep = (text: KitText<object>): boolean => /^SELECT (\{'a':|\(SELECT ){1000}/.test(text.sql);
/**
 * Calls and parentheses nested 1,000 levels deep come near the call stack when the check compares their ASTs, so the
 * check of the corpus can keep their text in one run and not in another. The long statements check deep nesting.
 */
const isNearStackLimit = (text: KitText<object>): boolean => /^SELECT (abs\(|\(){1000}/.test(text.sql);
const accepted = texts.filter((text) => isAccepted(text) && !isDeep(text) && !isNearStackLimit(text));

test('format: a query that starts with FROM, and QUALIFY, USING SAMPLE and GROUP BY ALL, each start a line', () => {
	formatsTo(
		"from orders o join customers c using(customer_id) select c.name,sum(o.total) as total where o.status='paid' group by all qualify row_number() over(partition by c.region order by total desc)=1 using sample 10% order by all",
		`
		from orders o
		join customers c using (customer_id)
		select c.name, sum(o.total) as total
		where o.status = 'paid'
		group by all
		qualify row_number() over (partition by c.region order by total desc) = 1
		using sample 10%
		order by all
		`,
	);
	formatsTo('from t', 'from t');
});

test('format: each join of DuckDB starts a line', () => {
	formatsTo(
		'select * from a asof join b on a.t>=b.t positional join c semi join d on a.x=d.x anti join e using(x) join by(type semi) f on a.y=f.y inner join g approx nearest 2 by similarity f(a.e,g.e)',
		`
		select *
		from a
		asof join b on a.t >= b.t
		positional join c
		semi join d on a.x = d.x
		anti join e using (x)
		join by (type semi) f on a.y = f.y
		inner join g approx nearest 2 by similarity f(a.e, g.e)
		`,
	);
});

test('format: PIVOT and UNPIVOT give each part a line, and stay in FROM', () => {
	formatsTo(
		'pivot sales on year using sum(amount) group by region; unpivot monthly on jan,feb,mar into name month value amount; select * from sales pivot(sum(amount) for year in (2023,2024)) p',
		`
		pivot sales
		on year
		using sum(amount)
		group by region;

		unpivot monthly
		on jan, feb, mar
		into name month value amount;

		select *
		from sales pivot (sum(amount) for year in (2023, 2024)) p
		`,
	);
});

test('format: star modifiers, and samples of a table', () => {
	formatsTo(
		"select * exclude(a,b) replace(c+1 as c) rename(d as e), t.* except(a), columns(*), *columns('a') from t",
		`
		select * exclude (a, b) replace (c + 1 as c) rename (d as e), t.* except (a), columns(*), *columns('a')
		from t
		`,
		{ lineWidth: 120 },
	);
	formatsTo(
		'select * from t tablesample reservoir(10 rows) repeatable(1), u using sample 10%(bernoulli,3)',
		`
		select *
		from t tablesample reservoir(10 rows) repeatable(1), u
		using sample 10% (bernoulli, 3)
		`,
	);
});

test('format: a long struct or list literal breaks over lines like parentheses', () => {
	formatsTo(
		"select {'name':'Alice','tags':['admin','owner','billing'],'address':{'city':'Paris','zip':'75001'}} as person, list_transform([1,2,3],lambda x:x*2) as doubled",
		`
		select
		  {
		    'name': 'Alice',
		    'tags': [
		      'admin',
		      'owner',
		      'billing'
		    ],
		    'address': {
		      'city': 'Paris',
		      'zip': '75001'
		    }
		  } as person,
		  list_transform(
		    [1, 2, 3],
		    lambda x: x * 2
		  ) as doubled
		`,
		{ lineWidth: 40 },
	);
});

test('format: CREATE TABLE, COPY with its options, and macros', () => {
	formatsTo(
		"create table t(id integer primary key,tags varchar[],point struct(x double,y double)); copy t to 'out.parquet'(format parquet,partition_by(id),overwrite_or_ignore); create macro add(a,b:=1) as a+b; create macro recent(n) as table from events order by ts desc limit n",
		`
		create table t (
		  id integer primary key,
		  tags varchar[],
		  point struct(x double, y double)
		);

		copy t to 'out.parquet' (
		  format parquet,
		  partition_by (id),
		  overwrite_or_ignore
		);

		create macro add(a, b := 1) as a + b;

		create macro recent(n) as table
		from events
		order by ts desc
		limit n
		`,
	);
});

test('format: MERGE INTO puts USING and each WHEN on a line', () => {
	formatsTo(
		'merge into stock using deliveries d on stock.id=d.id when matched then update set n=stock.n+d.n when not matched then insert values(d.id,d.n)',
		`
		merge into stock
		using deliveries d on stock.id = d.id
		when matched then update set n = stock.n + d.n
		when not matched then insert values (d.id, d.n)
		`,
	);
});

test('format: the spaces of DuckDB operators, parameters, aliases, slices, method calls and literals', () => {
	for (
		const line of [
			"select x -> x + 1, lambda x, y: x + y, j ->> '$.a', j -> 'b'",
			'select n: 1 + 2, a[2:-1], a[1:-:2], a[:-1], s.a.b, s.upper().trim(), (x).abs()',
			'select 2 ** 3, 7 // 2, 5!, 1 **-2, $1, $name, ?, #1, 1_000_000',
			"select {'a': 1, b: [1, 2]}, map {1: 'x'}, [1, 2][1], x in [1, 2], row(1), (42,)",
			"select $$ a  b $$, $tag$x$tag$, 'line one'\n'line two'",
		]
	) {
		assert.equal(format(line), line);
	}
	assert.equal(format("select * from 'data/*.parquet' d, v: t"), "select *\nfrom 'data/*.parquet' d, v: t");
});

test('format: types, function names and names keep their case with keywordCase', () => {
	formatsTo(
		"select date '2020-01-01', x::Varchar[], Upper(s) as Name from T",
		"\n\t\tSELECT date '2020-01-01', x::Varchar[], Upper(s) AS Name\n\t\tFROM T\n\t",
		{ keywordCase: 'upper' },
	);
});

test('format: a text that is an expression is formatted as an expression', () => {
	assert.equal(format('x->x+1'), 'x -> x + 1');
});

test('format: the shared constructs get the layout of Postgres', () => {
	for (
		const sql of [
			'select first_column, second_column, case when a = 1 then 2 else 3 end from t where first_column = 1 and second_column = 2',
			'with a as (select 1), b as (select column_one, column_two from some_table where column_one is not null) select * from a, b where exists (select 1 from b)',
			'insert into t(a,b) values(1,2) on conflict(a) do update set b=excluded.b returning *',
			'update t set a=1 from u where t.id=u.id',
			'delete from t where x in (select y from z)',
			'create table t(id int primary key,price numeric(10,2) default 0, unique (id), foreign key (id) references p (id) on delete cascade)',
			'select a from t union all select b from u except select c from v order by 1',
			'select * from a join b on a.id = b.id left join c using (id) cross join d where a.x = 1 group by a.y having count(*) > 1 order by 1 desc limit 5 offset 10',
			'alter table t add column c int, drop column d',
			'create view v as select a, b from t',
			'select a, -- first\n/* b */ b\n-- own\n, c from t -- tail\nwhere x; -- end\n-- last',
		]
	) {
		for (const lineWidth of [80, 30]) assert.equal(format(sql, { lineWidth }), formatPostgres(sql, { lineWidth }), sql);
	}
});

test('format: a line comment before the semicolon goes after it, so that a second run changes nothing', () => {
	formatsTo('select 1 -- one\n;', 'select 1; -- one');
});

test('format: the corpus keeps its tokens and comments, and a second run changes nothing', () => {
	assertFormatKeepsCorpus(kit, accepted);
});

test('format: comments at random places stay', () => {
	assertCommentsKept(kit, accepted, { comments: standardComments, minimumChecked: 3000 });
});

test('format: long and deep statements format, and the deepest statements of the corpus keep their text', () => {
	assertLongStatementsFormat(kit, {});
	const deep = texts.filter((text) => isAccepted(text) && isDeep(text));
	assert.equal(deep.length, 2);
	for (const { sql } of deep) assert.equal(format(sql), sql);
});
