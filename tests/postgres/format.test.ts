import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatText } from '../../dialects/postgres/src/format/format.ts';
import { format, type FormatOptions } from '../../dialects/postgres/src/index.ts';
import { parse, tokenize } from '../../dialects/postgres/src/parse.ts';
import { corpusPath, readJson, type CorpusEntry } from './conformance/report.ts';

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
		"create table t(id int primary key,price numeric(10,2) default 0); create function f(a int) returns int language sql as $$ select  1 $$",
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
	for (const line of [
		'select -1, - -1, a - -1, +b',
		"select a::int[], b[1:2], array[[1, 2], [3]], '1'::numeric(3, 1)",
		'select count(*), f(a, b => 1), t.*, (c).d, x = any(y), x in (1, 2)',
		'select a === b, a <=> b, a operator(pg_catalog.+) b, @ c',
		'select sum(x) filter (where y) over (partition by z order by w)',
		'create operator === (leftarg = int, rightarg = int, procedure = f)',
		'grant select on t to u',
	])
		assert.equal(format(line), line);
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
	assert.equal(format('select  1;\nselect  from where  x;\nselect  2 from t'), 'select 1;\nselect  from where  x;\n\nselect 2\nfrom t');
	assert.equal(format("select 'open"), "select 'open");
	assert.equal(format(''), '');
	assert.equal(format(' -- only\n'), '-- only');
});

test('format: a text that is an expression is formatted as one', () => {
	assert.equal(format("((a=1)  AND(b = 'x  y'))"), "((a = 1) AND (b = 'x  y'))");
	assert.equal(format('first_column = 1 and second_column = 2', { lineWidth: 24 }), 'first_column = 1\nand second_column = 2');
	assert.equal(format('a -- first\n+  b'), 'a -- first\n  + b');
	assert.equal(format('a  = from'), 'a  = from');
});

test('format: the keyword case leaves names, types and functions alone', () => {
	assert.equal(format('select Name, Upper(x), null::Int from T', { keywordCase: 'upper' }), 'SELECT Name, Upper(x), NULL::Int\nFROM T');
	assert.equal(format('SELECT Name FROM T', { keywordCase: 'lower' }), 'select Name\nfrom T');
});

test('format: a very deep expression keeps its text or is formatted, without an error', () => {
	const deep = `select ${'('.repeat(20000)}1${')'.repeat(20000)}`;
	assert.equal(format(deep), deep);
	assert.equal(format(`select ${Array.from({ length: 10000 }, () => 'a').join('||')}`).split('\n').length, 10001);
});

test('format: every corpus statement keeps its tokens, and a second run changes nothing', () => {
	const kept: string[] = [];
	const unstable: string[] = [];
	for (const { sql } of readJson<CorpusEntry[]>(corpusPath)) {
		if (parse(sql).errors.length > 0) continue;
		const once = formatText(sql, {}, () => kept.push(sql));
		if (format(once) !== once) unstable.push(sql);
	}
	assert.deepEqual(kept, []);
	assert.deepEqual(unstable, []);
});

test('format: comments between the tokens of corpus statements are never lost', () => {
	let seed = 7;
	const random = (limit: number): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % limit;
	const comments = ['-- a\n', '/* b */ ', '\n-- c\n', '/* d\n e */', '\n/* f */\n'];
	const kept: string[] = [];
	readJson<CorpusEntry[]>(corpusPath).forEach(({ sql }, index) => {
		if (index % 10 !== 0) return;
		const text = tokenize(sql)
			.tokens.map((token) => sql.slice(token.start, token.end) + (token.kind === 'whitespace' && random(97) < 30 ? comments[random(101) % comments.length] : ''))
			.join('');
		if (parse(text).errors.length === 0) formatText(text, { lineWidth: 40, keywordCase: 'upper' }, () => kept.push(text));
	});
	assert.deepEqual(kept, []);
});
