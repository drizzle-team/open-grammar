import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { compareQueries, type SchemaDescription } from '../../dialects/postgres/src/query/index.ts';

const tables = `
	create table users (id integer primary key, name text, email varchar(255), age integer, created_at timestamptz, is_active boolean, tags text[], data jsonb);
	create table orders (id integer primary key, user_id integer, total numeric, status text, placed_at date);
	create schema app;
	create table app.items (id integer, order_id integer, title text);
`;

const column = (name: string) => ({ name });
const schema: SchemaDescription = {
	schemas: [
		{
			name: 'public',
			relations: [
				{ name: 'users', kind: 'table', columns: ['id', 'name', 'email', 'age', 'created_at', 'is_active', 'tags', 'data'].map(column) },
				{ name: 'orders', kind: 'table', columns: ['id', 'user_id', 'total', 'status', 'placed_at'].map(column) },
			],
		},
		{ name: 'app', relations: [{ name: 'items', kind: 'table', columns: ['id', 'order_id', 'title'].map(column) }] },
	],
};

/** Queries of views as a schema has them. */
const queries = [
	'select * from users',
	'select "id", "name" from "users"',
	'select "users"."id" from "users" where "users"."id" > 10',
	'select users.* from users',
	'select u.*, o.total from users u join orders o on o.user_id = u.id',
	'select users.*, orders.total from users, orders',
	'select id, title from app.items',
	'select "users"."name", "orders"."total" from "users" inner join "orders" on "orders"."user_id" = "users"."id"',
	'select name, total from users left join orders on user_id = users.id',
	'select name from users where age in (1, 2, 3) and name like \'a%\'',
	'select name from users where age between 18 and 65 or email is null',
	"select 1 as a, 'a' as b, true as c, null as d",
	"select '123'",
	"select name || '!' from users",
	'select count(*) from users',
	'select count(*), max(age) as oldest from users group by is_active having count(*) > 1',
	'select lower(name), age + 1 from users',
	'select age::text, name::varchar(10), id::bigint as big from users',
	"select id from users where created_at > '2026-01-01'",
	"select id from orders where placed_at > date '2026-01-01'",
	'select coalesce(name, email), nullif(age, 0), greatest(age, 1) from users',
	'select case when age > 18 then name else email end from users',
	"select case when age > 18 then 'adult' end from users",
	'select distinct status from orders order by status desc',
	'select id from users order by created_at desc nulls last limit 10 offset 5',
	'select user_id, sum(total) from orders group by user_id',
	'select id from users where exists (select 1 from orders where orders.user_id = users.id)',
	'select id from users where id in (select user_id from orders)',
	'select id, (select count(*) from orders o where o.user_id = u.id) as orders from users u',
	'with recent as (select * from orders where total > 10) select user_id from recent',
	'select id from users union all select user_id from orders',
	'select id from users union select user_id from orders order by 1',
	'select sub.id from (select id, name from users) sub',
	'select * from (select id, name from users) sub',
	'select row_number() over (partition by user_id order by total) from orders',
	'select current_date, now()',
	'select tags[1], data->>\'a\' from users',
	'select id from users where name ilike \'%x%\' and not is_active',
	'select id from users where age is not null and age <> 5',
	'select extract(year from created_at) from users',
	'select users.id, i.title from users cross join app.items i',
	'select o.id from orders o where o.status = any (array[\'a\', \'b\'])',
	'select id as user_id, name "userName" from users',
	'select -age as a, age * 2 + 1 as b, (age + 1) * 2 as c from users',
	'values (1, \'a\'), (2, \'b\')',
	'select users.name, orders.total from users join orders using (id)',
	'select u.name, x.total from users u, lateral (select total from orders o where o.user_id = u.id limit 1) x',
	'select sum(total) over w from orders window w as (partition by user_id)',
	'select status, count(*) from orders group by 1 order by 2 desc',
	'select upper(name) as label from users order by label',
	"select id from users where tags @> array['a'] and data ? 'k'",
	"select id from users where created_at > now() - interval '1 day'",
	'select public.users.id from public.users',
	'select id from users where age not in (1, 2) and name in (\'a\')',
	'select g from generate_series(1, 3) g',
	'select 1.50 as a, -1 as b, 1e3 as c',
	'select id from users where (age, id) = (1, 2)',
	'select user_id, total from orders where total > (select avg(total) from orders)',
	"select substring(name from 2 for 3), trim(name), position('a' in name) from users",
	'select a.id from users a join users b on a.id = b.id',
	'with a as (select id from users), b as (select id from a) select * from b',
	'select distinct on (user_id) user_id, total from orders order by user_id, total desc',
	"select now() at time zone 'utc'",
];

/** Queries that Postgres stores in a form that the comparison does not build. */
const unknownQueries = [
	'select * from users join orders using (id)',
	'select name from users natural join orders',
	'select u.id from users as u(id, nm)',
	"select id from users where email similar to '%a'",
	'select id, name from users where id = 1 for update',
];

test('compareQueries sees through the form in which Postgres stores the query of a view', async () => {
	const database = new PGlite();
	await database.exec(tables);
	const failures: string[] = [];
	for (const query of [...queries, ...unknownQueries]) {
		try {
			await database.exec(`create view v as ${query}`);
		} catch (error) {
			failures.push(`invalid: ${query}: ${(error as Error).message}`);
			continue;
		}
		const stored = (await database.query<{ text: string }>("select pg_get_viewdef('v'::regclass, true) as text")).rows[0].text;
		await database.exec('drop view v');
		const result = compareQueries(query, stored, { schema });
		if (result !== (unknownQueries.includes(query) ? 'unknown' : 'same')) failures.push(`${result}: ${query}\n  stored: ${stored.replace(/\s+/g, ' ')}`);
	}
	await database.close();
	assert.deepEqual(failures, []);
});

test('compareQueries keeps queries with another meaning apart', () => {
	const pairs = [
		['select * from users where id > 100', 'SELECT id, name, email, age, created_at, is_active, tags, data FROM users WHERE id > 101'],
		['select * from users', 'SELECT id, name FROM users'],
		['select id from users', 'SELECT id FROM orders'],
		['select id from users', 'SELECT id AS user_id FROM users'],
		['select age::text from users', 'SELECT age FROM users'],
		['select id from users order by id', 'SELECT id FROM users ORDER BY id DESC'],
		["select id from users where created_at > '2026-01-01'", "SELECT id FROM users WHERE created_at > '2026-01-02 00:00:00+00'::timestamp with time zone"],
		['select id from users union select user_id from orders', 'SELECT users.id FROM users UNION ALL SELECT orders.user_id AS id FROM orders'],
	];
	for (const [left, right] of pairs) assert.equal(compareQueries(left, right, { schema }), 'different', left);
});

test('compareQueries gives unknown when a name or a text cannot be read', () => {
	assert.equal(compareQueries('select * from users', 'SELECT id FROM users'), 'unknown');
	assert.equal(compareQueries('select id from users, orders', 'SELECT users.id FROM users, orders'), 'unknown');
	assert.equal(compareQueries('select id from users where', 'SELECT id FROM users', { schema }), 'unknown');
	assert.equal(compareQueries('select 1; select 2', 'SELECT 1', { schema }), 'unknown');
	assert.equal(compareQueries('create view v as select 1', 'SELECT 1', { schema }), 'unknown');
});

test('compareQueries compares two spellings of one time by the time', () => {
	const query = (text: string) => `select id from users where created_at > '${text}'`;
	assert.equal(compareQueries(query('2026-01-01 00:00:00+00'), query('2026-01-01 02:00:00+02')), 'same');
	assert.equal(compareQueries(query('2026-01-01'), query('2026-01-01 00:00:00+02')), 'same');
	assert.equal(compareQueries(query('2026-01-01 00:00:00+00'), query('2026-01-01 00:00:00+02')), 'different');
});
