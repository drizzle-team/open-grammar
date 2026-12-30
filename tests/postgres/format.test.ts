import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format, type FormatOptions } from '../../dialects/postgres/src/index.ts';
import { acceptedTexts } from '../kit/dialect.ts';
import {
	assertCommentsKept,
	assertFormatKeepsCorpus,
	assertLongStatementsFormat,
	longFormatCases,
	standardComments,
} from '../kit/format.ts';
import { kit } from './kit.ts';

/** Checks the result, and that a second run changes nothing. */
function formatsTo(source: string, expected: string, options?: FormatOptions): void {
	const lines = expected.replace(/^\n/, '').replace(/\n\t*$/, '').replace(/^\t\t/gm, '');
	assert.equal(format(source, options), lines);
	assert.equal(format(lines, options), lines);
}

test('format: each clause and each join starts a line', () => {
	formatsTo(
		"select u.name,o.status from users u join orders o on o.user_id=u.id left join items i using(order_id) where o.status='paid' and total>20 group by 1 order by u.name desc limit 5",
		`
		select u.name, o.status
		from users u
		join orders o on o.user_id = u.id
		left join items i using (order_id)
		where o.status = 'paid' and total > 20
		group by 1
		order by u.name desc
		limit 5
		`,
	);
});

test('format: a clause that is too long gets one item per line', () => {
	formatsTo(
		'select first_column, second_column, case when a = 1 then 2 else 3 end from t where first_column = 1 and second_column = 2',
		`
		select
		  first_column,
		  second_column,
		  case
		    when a = 1 then 2
		    else 3
		  end
		from t
		where
		  first_column = 1
		  and second_column = 2
		`,
		{ lineWidth: 28 },
	);
});

test('format: a subquery stays on one line when it fits', () => {
	formatsTo(
		'with a as (select 1), b as (select column_one, column_two from some_table where column_one is not null) select * from a, b where exists (select 1 from b)',
		`
		with a as (select 1),
		b as (
		  select column_one, column_two
		  from some_table
		  where column_one is not null
		)
		select *
		from a, b
		where exists (select 1 from b)
		`,
	);
});

test('format: INSERT, UPDATE, DELETE and MERGE', () => {
	formatsTo(
		'insert into t(a,b) values(1,2) on conflict(a) do update set b=excluded.b returning *; update t set a=1 from u where t.id=u.id; delete from t using u where true',
		`
		insert into t (a, b)
		values (1, 2)
		on conflict (a) do update set b = excluded.b
		returning *;

		update t
		set a = 1
		from u
		where t.id = u.id;

		delete from t
		using u
		where true
		`,
	);
	formatsTo(
		'merge into a using b on a.id=b.id when matched then delete when not matched then insert(id) values(b.id)',
		`
		merge into a
		using b on a.id = b.id
		when matched then delete
		when not matched then insert (id) values (b.id)
		`,
	);
});

test('format: the columns of a table and the options of a function get their own lines', () => {
	formatsTo(
		'create table t(id int primary key,price numeric(10,2) default 0); create function f(a int) returns int language sql as $$ select  1 $$',
		`
		create table t (
		  id int primary key,
		  price numeric(10, 2) default 0
		);

		create function f(a int) returns int
		language sql
		as $$ select  1 $$
		`,
	);
});

test('format: spaces of signs, casts, subscripts, calls and operators', () => {
	for (
		const line of [
			'select -1, - -1, a - -1, +b',
			"select a::int[], b[1:2], array[[1, 2], [3]], '1'::numeric(3, 1)",
			'select count(*), f(a, b => 1), t.*, (c).d, x = any(y), x in (1, 2)',
			'select a === b, a <=> b, a operator(pg_catalog.+) b, @ c',
			'select sum(x) filter (where y) over (partition by z order by w)',
			'create operator === (leftarg = int, rightarg = int, procedure = f)',
			'grant select on t to u',
		]
	) {
		assert.equal(format(line), line);
	}
});

test('format: a national string keeps its N next to the quote, and the type NCHAR keeps its space', () => {
	formatsTo("select N'x', n'y', nchar 'z' from t", "\n\t\tselect N'x', n'y', nchar 'z'\n\t\tfrom t\n\t");
	formatsTo("select N'x'", "\n\t\tSELECT N'x'\n\t", { keywordCase: 'upper' });
});

test('format: a line comment before the semicolon goes after it, so that a second run changes nothing', () => {
	formatsTo('select 1 -- one\n;\nselect 2', '\n\t\tselect 1; -- one\n\t\tselect 2\n\t');
});

test('format: comments keep their place', () => {
	formatsTo(
		'-- head\nselect a, -- first\n/* b */ b\n-- own\n, c from t -- tail\nwhere x; -- end\n-- last',
		`
		-- head
		select
		  a, -- first
		  /* b */ b
		  -- own
		  ,
		  c
		from t -- tail
		where x; -- end

		-- last
		`,
	);
});

test('format: a list of a statement without clauses breaks at its commas only when it does not fit', () => {
	formatsTo('drop table a,b; truncate a ,b', 'drop table a, b;\ntruncate a, b');
	formatsTo(
		'drop table first_long_table_name, second_long_table_name, third_much_longer_table_name',
		`
		drop table first_long_table_name,
		second_long_table_name,
		third_much_longer_table_name
		`,
	);
});

test('format: a statement with an error keeps its text, and the others are formatted', () => {
	assert.equal(
		format('select  1;\nselect  from where  x;\nselect  2 from t'),
		'select 1;\nselect  from where  x;\n\nselect 2\nfrom t',
	);
	assert.equal(format("select 'open"), "select 'open");
	assert.equal(format(''), '');
	assert.equal(format(' -- only\n'), '-- only');
});

test('format: a text that is an expression is formatted as one', () => {
	assert.equal(format("((a=1)  AND(b = 'x  y'))"), "((a = 1) AND (b = 'x  y'))");
	assert.equal(
		format('first_column = 1 and second_column = 2', { lineWidth: 24 }),
		'first_column = 1\nand second_column = 2',
	);
	assert.equal(format('a -- first\n+  b'), 'a -- first\n  + b');
	assert.equal(format('a  = from'), 'a  = from');
});

test('format: the keyword case leaves names, types and functions alone', () => {
	assert.equal(
		format('select Name, Upper(x), null::Int from T', { keywordCase: 'upper' }),
		'SELECT Name, Upper(x), NULL::Int\nFROM T',
	);
	assert.equal(format('SELECT Name FROM T', { keywordCase: 'lower' }), 'select Name\nfrom T');
});

test('format: very deep statements and very long lists keep their text or are formatted, without an error', () => {
	assertLongStatementsFormat(kit, {}, [...longFormatCases, {
		sql: `select ${Array.from({ length: 10000 }, () => 'a').join('||')}`,
		lineCount: 10001,
	}]);
});

test('format: every accepted corpus statement keeps its tokens, a second run changes nothing, the result parses and has the same AST', () => {
	assertFormatKeepsCorpus(kit, acceptedTexts(kit));
});

test('format: comments between the tokens of corpus statements are never lost', () => {
	assertCommentsKept(kit, acceptedTexts(kit), { comments: standardComments, minimumChecked: 5000 });
});
