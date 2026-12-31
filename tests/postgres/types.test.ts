import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDocument } from '../../dialects/postgres/src/index.ts';
import {
	analyzeTypes,
	describeSchema,
	type PostgresType,
	type TypeAnalysis,
	type TypedSchema,
} from '../../dialects/postgres/src/types/index.ts';
import { describeDatabase, readTypeNames } from './database-schema.ts';

function statementsOf(sql: string) {
	const document = createDocument(sql);
	assert.deepEqual(document.errors.map((error) => error.message), [], sql);
	return document.statements.map((_, index) => document.ast(index));
}

const definitions = `
create type mood as enum ('sad', 'ok', 'happy');
create domain email as text not null check (value like '%@%');
create domain score as int;
create type address as (street text, zip int);
create schema app;
create type app.level as enum ('low', 'high');
create table users (
	id int primary key generated always as identity,
	name text not null,
	mail email,
	age smallint,
	mood mood default 'ok',
	points numeric(10, 2) not null default 0,
	tags text[],
	data jsonb,
	home address,
	created timestamptz not null default now()
);
create table posts (
	id bigserial primary key,
	author int not null references users (id),
	title varchar(200) not null,
	body text,
	score score,
	kind app.level not null,
	length int generated always as (char_length(title)) stored
);
create table pairs (a int, b text, c float8, primary key (a, b));
create view authors as select u.id, u.name, count(p.id) as posts, max(p.title) as last
	from users u left join posts p on p.author = u.id group by u.id;
create materialized view titles as select title, body from posts;
create table copy as select id, name from users;
create function twice(value int) returns int language sql as 'select $1 * 2';
create function pick(value int, other int default 1) returns table (first int, second text) language sql as $$ select 1, 'x' $$;
create function app.join_all(variadic parts text[]) returns text language sql as $$ select 'x'::text $$;
create domain sizes as int[];
create table boxes (all_sizes sizes[]);
create function label(value users) returns text language sql as $$ select 'x'::text $$;
insert into users (name, mail, age, tags, data, home) values
	('a', 'a@b', 1, '{x,null}', '{"a": null}', row('s', 1)), ('b', 'b@b', null, null, null, null);
insert into posts (author, title, kind) values (1, 't', 'low');
insert into pairs values (1, 'x', null);
refresh materialized view titles;
`;

let db: PGlite;
let schema: TypedSchema;
let databaseSchema: TypedSchema;
let typeNames: Map<number, string>;

before(async () => {
	db = await PGlite.create();
	await db.exec(definitions);
	schema = describeSchema(statementsOf(definitions));
	databaseSchema = await describeDatabase(db);
	typeNames = await readTypeNames(db);
});

after(() => db.close());

function analyze(sql: string, from: TypedSchema = schema): TypeAnalysis {
	return analyzeTypes(statementsOf(sql)[0], { schema: from });
}

function nameOf(type: PostgresType | null): string {
	return type === null ? 'unknown' : `${type.schema}.${type.name}`;
}

/** The type that Postgres sends for a column: the one under a domain. */
function sentNameOf(type: PostgresType | null): string {
	let current = type;
	while (current !== null && current.baseType !== null) current = current.baseType;
	return nameOf(current);
}

/** `name type`, and `?` after the type of a column that can be NULL. */
function columnsOf(sql: string): string[] {
	return analyze(sql).columns.map(({ name, type, isNullable }) =>
		`${name} ${type?.name ?? 'unknown'}${isNullable ? '?' : ''}`
	);
}

function parametersOf(sql: string): string[] {
	return analyze(sql).parameters.map(({ type, isNullable }) => `${type?.name ?? 'unknown'}${isNullable ? '?' : ''}`);
}

/** Compares the analysis of a statement that Postgres accepts with the description that Postgres gives. */
async function assertAccepted(sql: string): Promise<void> {
	const described = await db.describeQuery(sql).catch((error: Error) => assert.fail(`${error.message}: ${sql}`));
	for (const from of [schema, databaseSchema]) {
		const { columns, isComplete, parameters, problems } = analyze(sql, from);
		assert.deepEqual(problems, [], sql);
		assert.equal(isComplete, true, sql);
		assert.deepEqual(
			columns.map((column) => `${column.name} ${sentNameOf(column.type)}`),
			described.resultFields.map((field) => `${field.name} ${typeNames.get(field.dataTypeID)}`),
			sql,
		);
		assert.deepEqual(
			parameters.map((parameter) => nameOf(parameter.type)),
			described.queryParams.map((parameter) => typeNames.get(parameter.dataTypeID)),
			sql,
		);
	}
}

/** Compares the first problem with the error of Postgres: the code, the message and the position. */
async function assertRejected(sql: string): Promise<void> {
	const error = await db.describeQuery(sql).then(
		() => assert.fail(`Postgres accepts: ${sql}`),
		(caught: { code: string; message: string; position?: string }) => caught,
	);
	for (const from of [schema, databaseSchema]) {
		const found = analyze(sql, from).problems.map(({ code, message, start }) =>
			error.position === undefined ? `${code} ${message}` : `${code} ${message} at ${start}`
		);
		const expected = `${error.code} ${error.message}`;
		assert.ok(
			found.includes(error.position === undefined ? expected : `${expected} at ${Number(error.position) - 1}`),
			`${sql}\nPostgres: ${expected} at ${Number(error.position) - 1}\nfound: ${found.join('; ')}`,
		);
	}
}

test('the columns and parameters of queries have the types that Postgres gives', async () => {
	const statements = [
		'select * from users',
		'select u.id, p.* from users u join posts p on p.author = u.id where u.id = $1',
		'select id, name as label, age + 1, points * 2, points / age from users where name = $1 and age > $2',
		'select count(*), sum(age), avg(age), max(points), min(created), array_agg(name) from users',
		"select data -> 'a', data ->> 'a', data #>> '{a,b}', data['a'] from users where data @> $1",
		'select tags[1], tags[1:2], tags || $1, array_length(tags, 1), cardinality(tags) from users where $2 = any(tags)',
		'select (home).street, (home).zip, home from users',
		'select case when age > 1 then 1 else 2.5 end, coalesce(age, 0), nullif(name, $1), greatest(age, points) from users',
		'select id from users where id = any($1) and name like $2 and mood = $3 and created > $4 limit $5 offset $6',
		"select id from users where created > now() - interval '1 day' and created between $1 and $2",
		'select name, row_number() over (partition by mood order by id), lag(age) over w from users window w as (order by id)',
		'with recursive t (n) as (select 1 union all select n + 1 from t where n < $1) select n from t',
		'with moved as (delete from posts where id = $1 returning id, title) select * from moved',
		'select id, title from posts union all select id, name from users order by 1',
		'select 1 union select 2.5 union select $1',
		'select x, y from (values (1, null), (2, $1)) v (x, y)',
		'select * from pick(1)',
		'select twice(2), pick(1, 2), app.join_all($1, $2)',
		'select g, i from generate_series(1, 3) with ordinality as g (g, i)',
		'select * from jsonb_each($1)',
		'select * from unnest($1::int[], $2::text[]) as u (id, name)',
		'select u.name, l.title from users u left join lateral (select title from posts where author = u.id limit 1) l on true',
		'select authors.*, titles.*, copy.* from authors, titles, copy',
		'select extract(year from created), created::date, date_trunc($1, created), age(created), to_char(created, $2) from users',
		"select 'a' || $1, $2::int, cast($3 as mood), $4 || name from users",
		'select upper(name), length(name), substring(name from 1 for 2), trim(name), position(\'a\' in name), name collate "C" from users',
		'select exists (select 1 from posts), (select max(id) from posts), array(select title from posts), 1 in (select id from users)',
		'select row(1, name), (id, name) = (1, $1) from users',
		"select json_build_object('id', id, 'name', name), jsonb_agg(u), to_jsonb(u) from users u group by u.id",
		"select string_agg(name, ', ' order by id), count(*) filter (where age > 1), count(distinct name) from users",
		'select percentile_cont(0.5) within group (order by age), mode() within group (order by mood) from users',
		'select score, score + 1, mail, lower(mail) from posts, users',
		'select id, mood from users order by mood desc nulls last, created',
		'select distinct on (author) author, title from posts order by author, id desc',
		'select grouping(mood), mood, count(*) from users group by rollup (mood)',
		'select id, name, count(*) from users group by id',
		"select '[1,2)'::int4range, int4range(1, 2), lower(int4range(1, 2)), 1 <@ int4range(1, 2)",
		'select current_date, current_timestamp, localtime, current_user, current_schema',
		"select json_value(data, '$.a'), json_query(data, '$.a'), json_exists(data, '$.a'), json_value(data, '$.b' returning int) from users",
		"select * from json_table('[]', '$[*]' columns (id int path '$.id', name text path '$.name', n for ordinality)) j",
		'select a, b from pairs natural join (select 1 as a) x',
		'select a, x.b, y.b from pairs x full join pairs y using (a)',
		'select -age, @ points, 2 ^ 3, 5 / 2, 5 % 2, 5 / 2.0, 1 = 1, not true from users',
		"select date '2020-01-01' + 1, date '2020-01-01' - date '2019-01-01', timestamp '2020-01-01' - now()",
		'select 2147483648, 9223372036854775808, 1.5, 1e3, 0x10, true, null',
		'select $1',
		'select $1 + 1, $2 + $1',
		'select ctid, tableoid, xmin from users',
		"select id from users where mood in ('sad', $1) and age in (1, 2, $2) and mood <> 'ok'",
		'select make_interval(days => 1), make_interval(0, 1)',
		'values (1, $1), ($2, null)',
		// Arrays of rows, and the types that are arrays next to their array types.
		'select row(1, 2) = any (array[row(1, 2)]), array_agg(row(id)) || row(1), array_to_json(array_agg(u)) from users u',
		"select tags = '{}', array[1] = '{1}' from users",
		"select v[0], v::oid[], 1 = any(v), array_length(v, 1) from (select '1 2'::oidvector) as t (v)",
		'select unnest(int4multirange(int4range(1, 2))), range_merge(int4multirange())',
		'select stavalues1::text from pg_statistic',
		"select * from rows from (unnest(array[1], array['a']), generate_series(1, 2)) with ordinality as z (a, b, c, n)",
		// A function of the row as a column, and a column as a function of the row.
		'select u.label, label(u), (home).street, street(home) from users u',
		'select (data).name, (data).text, data::text from users',
		"select regexp_replace(name, 'a', 'b', flags => 'g') from users",
		// A domain over an array has an array type of its own.
		"select array['{1}'::sizes], array_agg(value) from (select '{1}'::sizes) as t (value)",
		// GROUP BY.
		'select * from pairs group by 1, 2, 3',
		'select id, name, mood, count(*) from users group by grouping sets ((id, mood), (id, age))',
		'select age + points, (select max(id) from posts where author = age + points) from users group by age + points',
		'select mood, sum(age), rank() over (order by sum(age)) from users group by mood',
		'select unnest(tags), count(*) from users group by unnest(tags)',
		// The names of SEARCH and CYCLE in the recursive query.
		'with recursive t as (select 1 as a union all select * from t where not c) cycle a set c using p select * from t',
		'select last_value, is_called from posts_id_seq',
	];
	for (const sql of statements) await assertAccepted(sql);
});

test('the columns and parameters of writes have the types that Postgres gives', async () => {
	const statements = [
		'insert into users (name, mail, age, mood, tags, data) values ($1, $2, $3, $4, $5, $6) returning id, created',
		'insert into users (name, mail) values ($1, $2), ($3, default) returning *',
		'insert into posts (author, title, kind) select id, $1, $2 from users where id = $3',
		'insert into pairs values ($1, $2, $3) on conflict (a, b) do update set c = excluded.c + $4 where pairs.c < $5 returning a, old.c, new.c',
		'insert into users (name) values (default)',
		'update users set name = $1, age = age + $2, tags[1] = $3, home.zip = $4 where id = $5 returning id, old.name, new.name',
		'update users set (name, age) = ($1, $2) where id = $3',
		'update users set (name, age) = (select title, 1 from posts limit 1)',
		'update posts p set title = u.name from users u where u.id = p.author and u.name = $1 returning p.id, u.name',
		'delete from posts using users u where author = u.id and u.name = $1 returning posts.*, u.id',
		`merge into pairs p using (values ($1::int, 'x')) v (a, b) on p.a = v.a and p.b = v.b
			when matched and p.c > $2 then update set c = $3
			when not matched then insert values (v.a, v.b, $4)
			returning merge_action(), p.*, v.a`,
		'merge into pairs p using (values (1)) v (x) on p.a = v.x when matched then delete returning *',
		"insert into boxes values (array['{1}'::sizes])",
		'update boxes set all_sizes[2] = array[1], all_sizes[3][1] = array[2]',
		"update users set tags[1:2] = $1, data['a']['b'] = $2",
		'insert into pairs (a, b) values (generate_series(1, 2), $1)',
		"update pairs set (a, b, c) = row(v.*) from (values (1, 'x', 2.5)) v (a, b, c) where pairs.a = v.a",
	];
	for (const sql of statements) await assertAccepted(sql);
});

test('a statement that Postgres rejects has a problem with its message, code and position', async () => {
	const statements = [
		'select nope from users',
		'select u.nope from users u',
		'select x.id from users',
		'select id from users u, posts p',
		'select * from nope',
		'select name + 1 from users',
		"select 'a' + 'b'",
		'select - name from users',
		'select nope(1)',
		'select lower(1, 2)',
		'select lower(id) from users',
		'select twice(name) from users',
		'select id from users where name',
		'select id from users where id = name',
		'select id from users where count(*) > 1',
		'select sum(count(*)) from users',
		'select name, count(*) from users',
		'select title, count(*) from posts group by author',
		'select * from posts group by title',
		'select u.id, (select u.name) from users u group by u.id, u.age having u.name = $1 order by u.nope',
		'select id from users group by id having p.id = 1',
		'select row_number() from users',
		'select lower(name) over () from users',
		'select id from users where row_number() over () = 1',
		"select mood from users where mood = 'angry'",
		"select 'x'::mood",
		"select 'x'::int",
		"select id from users where id = 'x'",
		'select created::int from users',
		'select 1::nope',
		'select case when 1 then 2 end',
		'select case when true then 1 else name end from users',
		'select coalesce(id, name) from users',
		'select array[1, true]',
		'select (select id, name from users)',
		'select 1 in (select id, name from users)',
		'select 1 union select 1, 2',
		'select id from users union select created from users',
		'select id from users order by 3',
		'select id from users limit name',
		"select id from users limit 'x'",
		'select data from users group by data::json',
		'select distinct data::json from users',
		'select distinct name from users order by id',
		'select distinct on (id) id, name from users order by name',
		'select id from users join posts on name',
		'select id from users join posts using (nope)',
		'select 1 from users u, posts u',
		'select $1 is null',
		'select id from users where id = $1 and name = $1',
		'select array[]',
		'insert into nope values (1)',
		'insert into users (nope) values (1)',
		'insert into users (name, age) values ($1)',
		'insert into users (name) values (1, 2)',
		'insert into users (age) values (now())',
		'insert into users (id) values (1)',
		'insert into posts (length) values (1)',
		"insert into users (mood) values ('angry')",
		'insert into pairs values (1, 2, true)',
		'insert into users (name) select 1, 2',
		'update users set nope = 1',
		'update users set age = name',
		'update posts set length = 2',
		'update users set name = $1 where count(*) = 1',
		'delete from users where nope = 1',
		'values (1), (1, 2)',
		'values (1), (true)',
		'select users.id from users u',
		'update users u set age = users.age',
		'select max(p.id) from (select u.id) p, users u',
		'select (home).nope from users',
		'select (id).nope from users',
		'select (now())[1]',
		'select 1 + any (array[1])',
		'select cast(now() as int)',
		'select * from pairs p (a, b, c, d)',
		'select sum(id) over (rows count(*) preceding) from users',
		'insert into users (name, name) values (1, 2)',
		'update users set name = $1, name = $2',
		'insert into pairs values (generate_series(1, 2)), (1)',
	];
	for (const sql of statements) await assertRejected(sql);
});

test('a column is nullable when the query can give NULL', () => {
	assert.deepEqual(columnsOf('select id, name, mail, age from users'), [
		'id int4',
		'name text',
		'mail email',
		'age int2?',
	]);
	// Outer joins.
	assert.deepEqual(
		columnsOf('select u.id, p.id from users u left join posts p on p.author = u.id'),
		['id int4', 'id int8?'],
	);
	assert.deepEqual(columnsOf('select u.id, p.id from users u right join posts p on true'), ['id int4?', 'id int8']);
	assert.deepEqual(columnsOf('select u.id, p.id from users u full join posts p using (id)'), ['id int4?', 'id int8?']);
	assert.deepEqual(columnsOf('select id from users u full join posts p using (id)'), ['id int8']);
	// Conditions.
	assert.deepEqual(columnsOf('select age from users where age is not null'), ['age int2']);
	assert.deepEqual(columnsOf('select age from users where age > 1 and name = $1'), ['age int2']);
	assert.deepEqual(columnsOf('select age from users where age > 1 or name = $1'), ['age int2?']);
	assert.deepEqual(columnsOf('select age from users where age = 1 or age = 2'), ['age int2']);
	assert.deepEqual(columnsOf('select age from users where age is distinct from 1'), ['age int2?']);
	assert.deepEqual(
		columnsOf('select p.id, p.body from users u left join posts p on p.author = u.id where p.title = $1'),
		['id int8', 'body text?'],
	);
	// Aggregates.
	assert.deepEqual(columnsOf('select count(*), sum(id), max(name) from users'), [
		'count int8',
		'sum int8?',
		'max text?',
	]);
	assert.deepEqual(
		columnsOf('select mood, count(*), sum(id), max(age), array_agg(age) from users group by mood'),
		['mood mood?', 'count int8', 'sum int8', 'max int2?', 'array_agg _int2'],
	);
	assert.deepEqual(columnsOf('select id, count(*) from users group by rollup (id)'), ['id int4?', 'count int8']);
	// Expressions.
	assert.deepEqual(
		columnsOf(
			"select coalesce(age, 0) as a, nullif(id, 1) as b, case when true then 1 end as c, data ->> 'x' as d from users",
		),
		['a int4', 'b int4?', 'c int4?', 'd text?'],
	);
	assert.deepEqual(
		columnsOf('select upper(name) as a, name || $1 as b, id + 1 as c, id + age as d, tags[1] as e from users'),
		['a text', 'b text', 'c int4', 'd int4?', 'e text?'],
	);
	assert.deepEqual(
		columnsOf(
			'select (select name from users limit 1) as a, (select count(*) from users) as b, exists (select 1) as c',
		),
		['a text?', 'b int8', 'c bool'],
	);
	assert.deepEqual(
		columnsOf(
			"select 1 = any ('{1,null}') as a, 1 = any ('{1}') as b, substring(name, 'x') as c, substring(name, 1) as d from users",
		),
		['a bool?', 'b bool', 'c text?', 'd text'],
	);
	assert.deepEqual(
		columnsOf('select generate_series(1, 2) as a, generate_series(1, 3) as b, 1 as c'),
		['a int4?', 'b int4?', 'c int4'],
	);
	assert.deepEqual(columnsOf('select * from (select id from users) u group by grouping sets (id)'), ['id int4?']);
	assert.deepEqual(columnsOf('select 1 as a union select null'), ['a int4?']);
	assert.deepEqual(columnsOf('select id, posts, last from authors'), ['id int4', 'posts int8', 'last text?']);
	assert.deepEqual(
		columnsOf('insert into pairs values (1, $1, 1) on conflict do nothing returning a, c, old.a'),
		['a int4', 'c float8?', 'a int4?'],
	);
	assert.deepEqual(
		columnsOf('with recursive t (n) as (select 1 union all select nullif(n, 5) from t) select n from t'),
		['n int4?'],
	);
});

test('a parameter takes NULL when the statement stores or tests it', () => {
	assert.deepEqual(parametersOf('insert into users (name, age) values ($1, $2)'), ['text', 'int2?']);
	assert.deepEqual(parametersOf('update users set mood = $1 where id = $2'), ['mood?', 'int4']);
	assert.deepEqual(parametersOf('select id from users where $1::int is null or id = $1'), ['int4?']);
	assert.deepEqual(parametersOf('update users set name = coalesce($1, name)'), ['text?']);
	assert.deepEqual(parametersOf('insert into posts (score, kind) select $1, $2'), ['score?', 'level']);
});

test('an INSERT without a value for a required column has a problem, and a default gives the value', () => {
	const messagesOf = (sql: string) => analyze(sql).problems.map((problem) => problem.message);
	assert.deepEqual(messagesOf('insert into users (age) values (1)'), [
		'null value in column "name" of relation "users" violates not-null constraint',
	]);
	assert.deepEqual(messagesOf("insert into users (name, mail) values ('a', 'a@b')"), []);
	assert.deepEqual(messagesOf('insert into users (name, mail) values (null, $1)'), [
		'null value in column "name" of relation "users" violates not-null constraint',
	]);
	assert.deepEqual(messagesOf("insert into users (id, name) overriding system value values (1, 'a')"), []);
	// A trigger can set the column.
	const withTrigger = describeSchema(statementsOf(
		'create table t (a int not null); create trigger x before insert on t for each row execute function f()',
	));
	assert.deepEqual(analyze('insert into t default values', withTrigger).problems, []);
});

test('nothing is reported where the description does not give enough', () => {
	const problemsOf = (sql: string, from?: TypedSchema) =>
		analyzeTypes(statementsOf(sql)[0], from === undefined ? {} : { schema: from }).problems;
	assert.deepEqual(problemsOf("select a + 'x', f(a), a::thing from t where a"), []);
	assert.deepEqual(problemsOf('select f(1), 1 <-> 2', { schemas: [{ name: 'public', relations: [] }] }), []);
	const untyped: TypedSchema = {
		schemas: [{ name: 'public', relations: [{ name: 't', kind: 'table', columns: [{ name: 'a' }] }], functions: [] }],
	};
	assert.deepEqual(problemsOf('select a + 1, lower(a), a = $1, coalesce(a, 1) from t where a group by a', untyped), []);
	assert.equal(problemsOf('select nope from t', untyped).length, 1);
	// The functions of an extension are not in the statements.
	const extended = describeSchema(statementsOf('create extension pg_trgm; create table t (a text)'));
	assert.deepEqual(problemsOf("select similarity(a, 'x'), a <-> 'x' from t where a % 'x'", extended), []);
});

test('describeSchema follows the changes of a schema', async () => {
	const changes = `
		create table a (id serial primary key, x int, old text);
		alter table a add column y varchar(10) not null default 'x', alter column x type bigint, drop column old;
		alter table a rename column y to z;
		alter table a rename to b;
		create type color as enum ('red');
		alter type color add value 'blue' before 'red';
		alter table b add column c color[], add constraint k check (x > 0);
		alter type color rename to shade;
		create table child (extra int) inherits (b);
		create table like_b (like b including all, w int);
		create table parts (id int not null, at date not null) partition by range (at);
		create table part_1 partition of parts for values from ('2020-01-01') to ('2021-01-01');
		create schema other create table inner_table (id int primary key);
		alter table child set schema other;
		create view v as select z, c from b;
		create table gone (id int);
		drop table gone;
		set search_path to other, public;
		create table placed (c shade, i inner_table);
	`;
	const own = await PGlite.create();
	try {
		await own.exec(changes);
		const described = describeSchema(statementsOf(changes));
		const expected = await describeDatabase(own);
		const linesOf = (from: TypedSchema): string[] =>
			from.schemas.filter(({ name }) => name === 'public' || name === 'other').flatMap((namespace) =>
				namespace.relations.filter((relation) => relation.kind !== 'sequence').map((relation) => {
					const columns = relation.columns.map((column) =>
						[
							column.name,
							// `other` is in the search path of the database, so its names have no schema there.
							column.type?.replace('other.', ''),
							relation.kind === 'view' || column.isNotNull ? 'not null' : 'null',
							column.isPrimaryKey === true ? 'key' : '',
							column.hasDefault === true ? 'default' : '',
						].join(' ')
					);
					return `${namespace.name}.${relation.name}: ${columns.join(', ')}`;
				})
			).sort();
		assert.deepEqual(linesOf(described), linesOf(expected));
	} finally {
		await own.close();
	}
});

test('typeOf gives the type of each expression of the statement', () => {
	const [ast] = statementsOf('select points + 1 from users');
	const analysis = analyzeTypes(ast, { schema });
	assert.ok(ast.kind === 'select');
	const { expression } = ast.targets[0];
	assert.ok(expression.kind === 'binaryExpression');
	assert.equal(analysis.typeOf(expression)?.name, 'numeric');
	assert.equal(analysis.typeOf(expression.left)?.name, 'numeric');
	assert.equal(analysis.typeOf(expression.right)?.name, 'int4');
	assert.equal(analysis.typeOf(ast), null);
});
