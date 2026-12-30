import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format, type FormatOptions, parse } from '../../dialects/mssql/src/index.ts';
import { format as formatPostgres } from '../../dialects/postgres/src/index.ts';
import { acceptedTexts } from '../kit/dialect.ts';
import {
	assertCommentsKept,
	assertFormatKeepsCorpus,
	assertLongStatementsFormat,
	longFormatCases,
	standardComments,
} from '../kit/format.ts';
import { kit, treeOf } from './kit.ts';

/** Checks the result, and that a second run changes nothing. */
function formatsTo(source: string, expected: string, options?: FormatOptions): void {
	const lines = expected.replace(/^\n/, '').replace(/\n\t*$/, '').replace(/^\t\t/gm, '');
	assert.equal(format(source, options), lines);
	assert.equal(format(lines, options), lines);
}

test('mssql format: the clauses of a query start lines, with TOP, INTO and the joins', () => {
	formatsTo(
		'select distinct top (10) percent with ties a, b as x into #t from t with (nolock) inner join u on t.id = u.id left outer join v on v.id = u.id cross apply f(t.a) as g outer apply (select 1 as c) as h where a > 1 group by a, b having count(*) > 1 order by a desc offset 5 rows fetch next 10 rows only',
		`
		select distinct top (10) percent with ties a, b as x
		into #t
		from t with (nolock)
		inner join u on t.id = u.id
		left outer join v on v.id = u.id
		cross apply f(t.a) as g
		outer apply (select 1 as c) as h
		where a > 1
		group by a, b
		having count(*) > 1
		order by a desc
		offset 5 rows fetch next 10 rows only
		`,
	);
});

test('mssql format: MERGE has one WHEN per line, and OUTPUT, PIVOT, FOR XML, FOR JSON and OPTION have their places', () => {
	formatsTo(
		'merge into dbo.target as t using dbo.source as s on t.id = s.id when matched and t.value <> s.value then update set value = s.value, changed = getdate() when not matched by target then insert (id, value) values (s.id, s.value) when not matched by source then delete output $action, inserted.id into @log (action, id);',
		`
		merge into dbo.target as t
		using dbo.source as s on t.id = s.id
		when matched and t.value <> s.value then
		  update set value = s.value, changed = getdate()
		when not matched by target then
		  insert (id, value) values (s.id, s.value)
		when not matched by source then delete
		output $action, inserted.id
		  into @log (action, id);
		`,
		{ lineWidth: 50 },
	);
	formatsTo(
		'insert into t (a, b) output inserted.a, inserted.b into @r exec dbo.p 1',
		'insert into t (a, b)\noutput inserted.a, inserted.b into @r\nexec dbo.p 1',
	);
	formatsTo(
		'select p.[1], p.[2] from (select a, b, c from t) as src pivot (sum(c) for b in ([1], [2])) as p order by p.a for json path, include_null_values option (hash join)',
		`
		select p.[1], p.[2]
		from (select a, b, c from t) as src pivot (sum(c) for b in ([1], [2])) as p
		order by p.a
		for json path, include_null_values
		option (hash join)
		`,
	);
	formatsTo(
		"select a from t for xml path('row'), root('rows'), type",
		"select a\nfrom t\nfor xml path('row'), root('rows'), type",
	);
	formatsTo(
		'delete top (10) from t output deleted.* where a = 1',
		'delete top (10) from t\noutput deleted.*\nwhere a = 1',
	);
});

test('mssql format: a procedure and a function have one parameter per line and the body indented', () => {
	formatsTo(
		"create procedure dbo.p @a int, @b varchar(10) = 'x' output with recompile as begin set nocount on; select @a end",
		`
		create procedure dbo.p
		  @a int,
		  @b varchar(10) = 'x' output
		with recompile
		as
		begin
		  set nocount on;
		  select @a
		end
		`,
	);
	formatsTo(
		'create or alter proc p (@a int) as set nocount on; select 1',
		'create or alter proc p (\n  @a int\n)\nas\n  set nocount on;\n  select 1',
	);
	formatsTo('create procedure p as select 1', 'create procedure p\nas\n  select 1');
	formatsTo(
		'create function dbo.f (@a int, @b int = 1) returns int with schemabinding as begin return @a + @b end',
		`
		create function dbo.f(
		  @a int,
		  @b int = 1
		)
		returns int
		with schemabinding
		as
		begin
		  return @a + @b
		end
		`,
	);
	formatsTo(
		'create function f () returns table as return (select 1 as a)',
		'create function f()\nreturns table\nas\nreturn (select 1 as a)',
	);
	formatsTo(
		'create function f() returns @t table (a int) as begin insert @t values (1) return end',
		'create function f()\nreturns @t table (\n  a int\n)\nas\nbegin\n  insert @t\n  values (1)\n  return\nend',
	);
	formatsTo(
		'create trigger tr on dbo.t after insert, update as begin set nocount on end',
		`
		create trigger tr on dbo.t
		after insert, update
		as
		begin
		  set nocount on
		end
		`,
	);
	formatsTo(
		'create view v with schemabinding as select a from dbo.t with check option',
		'create view v with schemabinding as\nselect a\nfrom dbo.t\nwith check option',
	);
});

test('mssql format: BEGIN ... END, IF ... ELSE, WHILE and TRY ... CATCH indent their statements', () => {
	formatsTo(
		'if @a = 1 begin select 1; select 2 end else if @b = 1 select 3; else begin try select 4 end try begin catch throw; end catch',
		`
		if @a = 1
		begin
		  select 1;
		  select 2
		end
		else if @b = 1
		  select 3;
		else
		begin try
		  select 4
		end try
		begin catch
		  throw;
		end catch
		`,
	);
	formatsTo(
		'while @i < 10 begin set @i += 1 if @i = 5 break end',
		'while @i < 10\nbegin\n  set @i += 1\n  if @i = 5\n    break\nend',
	);
	formatsTo('begin tran; update t set a = 1; commit', 'begin tran;\n\nupdate t\nset a = 1;\n\ncommit');
	formatsTo('start: if @i < 3 goto start', 'start:\n\nif @i < 3\n  goto start');
});

test('mssql format: DECLARE and EXECUTE break their lists when they do not fit', () => {
	formatsTo('declare @a int = 1, @b nvarchar(max)', 'declare @a int = 1, @b nvarchar(max)');
	formatsTo(
		'declare @a int = 1, @b table (x int, y int)',
		'declare\n  @a int = 1,\n  @b table (\n    x int,\n    y int\n  )',
	);
	formatsTo('declare c cursor fast_forward for select a from t', 'declare c cursor fast_forward for\nselect a\nfrom t');
	formatsTo('exec dbo.p @a = 1, @b = @c output', 'exec dbo.p @a = 1, @b = @c output');
	formatsTo(
		'exec dbo.some_procedure @first = 1, @second = @value output with recompile',
		'exec dbo.some_procedure\n  @first = 1,\n  @second = @value output\nwith recompile',
		{ lineWidth: 40 },
	);
});

test('mssql format: the keyword case changes keywords, and names, functions, types and variables keep their case', () => {
	formatsTo(
		"select top 5 a as [Select], Count(*), convert(int, b), cast(c as Varchar(10)), left(d, 2), @v, N'x', null, current_timestamp, x.value('.', 'int'), type from dbo.T with (nolock) where e is not null and f at time zone 'UTC' > 1 option (maxdop 1)",
		`
		SELECT TOP 5
		  a AS [Select],
		  Count(*),
		  convert(int, b),
		  cast(c AS Varchar(10)),
		  left(d, 2),
		  @v,
		  N'x',
		  NULL,
		  CURRENT_TIMESTAMP,
		  x.value('.', 'int'),
		  type
		FROM dbo.T WITH (NOLOCK)
		WHERE e IS NOT NULL AND f AT TIME ZONE 'UTC' > 1
		OPTION (MAXDOP 1)
		`,
		{ keywordCase: 'upper' },
	);
	formatsTo(
		"SET NOCOUNT ON; BEGIN TRY THROW 50000, N'x', 1; END TRY BEGIN CATCH END CATCH",
		"set nocount on;\n\nbegin try\n  throw 50000, N'x', 1;\nend try\nbegin catch\nend catch",
		{ keywordCase: 'lower' },
	);
	// The words of the forms of a statement are keywords, and its names keep their case.
	formatsTo(
		'alter index Ix on dbo.T rebuild with (fillfactor = 80, data_compression = page)',
		'ALTER INDEX Ix ON dbo.T REBUILD WITH (FILLFACTOR = 80, DATA_COMPRESSION = PAGE)',
		{ keywordCase: 'upper' },
	);
	formatsTo(
		"bulk insert dbo.T from 'f.csv' with (format = 'csv', firstrow = 2)",
		"BULK INSERT dbo.T FROM 'f.csv' WITH (FORMAT = 'csv', FIRSTROW = 2)",
		{ keywordCase: 'upper' },
	);
	formatsTo('alter table T set (lock_escalation = auto)', 'ALTER TABLE T SET (LOCK_ESCALATION = AUTO)', {
		keywordCase: 'upper',
	});
});

test('mssql format: names, variables, strings, operators and comments keep their meaning', () => {
	formatsTo(
		"select [a b].[c], \"q\", N'x' 'alias', #t.a, ##g.b, @@rowcount, $action, geography::Point(1, 2, 4326), @x.value('.', 'int'), t.c.m(1), json_object('a':1, b:2), a.b.c.d.e from dbo..t",
		`
		select
		  [a b].[c],
		  "q",
		  N'x' 'alias',
		  #t.a,
		  ##g.b,
		  @@rowcount,
		  $action,
		  geography::Point(1, 2, 4326),
		  @x.value('.', 'int'),
		  t.c.m(1),
		  json_object('a': 1, b: 2),
		  a.b.c.d.e
		from dbo..t
		`,
	);
	formatsTo(
		"update t set @a = a += 1, b.write('x', 0, 1), c -= - -1",
		"update t\nset @a = a += 1, b.write('x', 0, 1), c -= - -1",
	);
	formatsTo(
		'select * from t (nolock) join u with (index(ix), nolock) on 1 = 1',
		'select *\nfrom t (nolock)\njoin u with (index(ix), nolock) on 1 = 1',
	);
	formatsTo('exec p;2 1', 'exec p;2 1');
	formatsTo('/* a /* nested */ b */ select 1', '/* a /* nested */ b */\nselect 1');
	formatsTo('select "x" from t', 'select "x"\nfrom t', { quotedIdentifier: false });
});

test('mssql format: statements without a semicolon stay apart, GO stays on its line, and no semicolon is added or removed', () => {
	formatsTo('select 1 select 2;; select 3\ngo 3\nselect 4', 'select 1\nselect 2;\n;\nselect 3\ngo 3\nselect 4');
	formatsTo(
		'if 1 = 1 select 1 else select 2 ;with c as (select 1 as a) select a from c',
		'if 1 = 1\n  select 1\nelse\n  select 2;\n\nwith c as (select 1 as a)\nselect a\nfrom c',
	);
	// A name `go` at the start of a line would be the GO of the client.
	formatsTo('create table go (go int)', 'create table go ( go int\n)');
});

test('mssql format: a statement with an error keeps its text, and a text that is an expression or a condition is formatted as one', () => {
	assert.equal(format('select  1;  selec  2;select 3'), 'select 1;\nselec  2;\nselect 3');
	assert.equal(format('a+b  *c'), 'a + b * c');
	assert.equal(format("a=1  and b  like 'x%'"), "a = 1 and b like 'x%'");
	// `a` alone is a call of the procedure a, and the statement after it has the error.
	assert.equal(format('a  = = b'), 'a\n= = b');
});

/** The constructs of tests/shared/constructs.test.ts that SQL Server parses. */
const sharedConstructs: readonly string[] = [
	'select first_column, second_column, case when a = 1 then 2 else 3 end from t where first_column = 1 and second_column = 2',
	'with a as (select 1), b as (select column_one, column_two from some_table where column_one is not null) select * from a, b where exists (select 1 from b)',
	'insert into t(a,b) values(1,2),(3,4)',
	'insert into t (a) select b from u where c > 1',
	'update t set a=1 from u where t.id=u.id',
	'update t set a=1, b=2 where id=3',
	'delete from t where x in (select y from z)',
	'create table t(id int primary key,price numeric(10,2) default 0, unique (id), foreign key (id) references p (id) on delete cascade)',
	'select sum(x) over (partition by z order by w), count(*) over w from t window w as (order by a)',
	'select row_number() over (partition by some_long_column order by other_long_column rows between unbounded preceding and current row) from t',
	'select a from t union all select b from u except select c from v order by 1',
	'select * from a join b on a.id = b.id left join c on c.id = a.id cross join d where a.x = 1 group by a.y having count(*) > 1 order by 1 desc',
	"select case x when 1 then 'one' when 2 then 'two' else 'many' end as name from t",
	'create view v as select a, b from t',
	'create index i on t (a, b) where a > 0',
	'create index i on t (a, b)',
	'grant select, insert on t to u',
	'select a, -- first\n/* b */ b\n-- own\n, c from t -- tail\nwhere x = 1; -- end\n-- last',
];

test('mssql format: a construct that SQL Server shares with Postgres gets the layout of Postgres', () => {
	for (const sql of sharedConstructs) {
		assert.deepEqual(parse(sql).errors, [], sql);
		for (const lineWidth of [80, 30]) assert.equal(format(sql, { lineWidth }), formatPostgres(sql, { lineWidth }), sql);
	}
});

test('mssql format: very deep statements and very long lists keep their text or are formatted, without an error', () => {
	const lines = (count: number, item: (index: number) => string, separator: string) =>
		Array.from({ length: count }, (_, index) => item(index)).join(separator);
	assertLongStatementsFormat(kit, {}, [
		// `x in (...)` is no value in SQL Server, and a WHEN of a searched CASE needs a condition.
		...longFormatCases.filter((item) => !item.sql.startsWith('select x in') && !item.sql.startsWith('select case')),
		{ sql: `select 1 where x in (${lines(10000, () => '1', ', ')})`, lineCount: 10004 },
		{ sql: `select case ${'when a = 1 then 2 '.repeat(5000)}end`, lineCount: 5003 },
		{
			sql: `if @a = 0 select 0 ${lines(3000, (index) => `else if @a = ${index + 1} select ${index + 1}`, ' ')}`,
			lineCount: 6002,
		},
		{ sql: `create procedure p as ${lines(5000, (index) => `select ${index}`, ' ')}`, lineCount: 5002 },
		{
			sql: `select * from t0 ${lines(3000, (index) => `cross apply f(t${index}.a) as t${index + 1}`, ' ')}`,
			lineCount: 3002,
		},
		{ sql: `declare ${lines(10000, (index) => `@a${index} int`, ', ')}`, lineCount: 10001 },
	]);
	const nested = `${'begin '.repeat(3000)}select 1${' end'.repeat(3000)}`;
	assert.equal(format(nested), nested);
});

test('mssql format: every accepted corpus statement keeps its tokens and its tree, a second run changes nothing, and the result parses', () => {
	assertFormatKeepsCorpus(kit, acceptedTexts(kit), { invariants: { tree: treeOf } });
});

test('mssql format: comments between the tokens of corpus statements are never lost', () => {
	assertCommentsKept(kit, acceptedTexts(kit), { comments: standardComments, minimumChecked: 200 });
});
