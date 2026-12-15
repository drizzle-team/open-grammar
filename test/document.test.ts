import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readDocument, type DocumentKnowledge, type KnownRelation, type TextRange } from '../src/postgres/completion/index.ts';

function relationOf(knowledge: DocumentKnowledge, name: string, schema?: string): KnownRelation | undefined {
	return knowledge.relations.find((relation) => relation.name === name && relation.schema === schema);
}

/** The columns of a relation as "name type origin", or "name origin" without a type. */
function columnsOf(text: string, name: string, schema?: string, ignore?: TextRange): string[] | undefined {
	const relation = relationOf(readDocument(text, ignore), name, schema);
	return relation?.columns.map((column) => [column.name, column.type, column.origin].filter((part) => part !== undefined).join(' '));
}

function names(text: string): string[] {
	return readDocument(text).relations.map((relation) => (relation.schema !== undefined ? `${relation.schema}.${relation.name}` : relation.name));
}

test('document: CREATE TABLE gives its columns with the written types', () => {
	const knowledge = readDocument('create table audit_log (id bigint primary key, "Actor" text, at timestamp with time zone, tags varchar(20)[])');
	assert.deepEqual(relationOf(knowledge, 'audit_log'), {
		name: 'audit_log',
		kind: 'table',
		origin: 'definition',
		columns: [
			{ name: 'id', type: 'bigint', origin: 'definition' },
			{ name: 'Actor', type: 'text', origin: 'definition' },
			{ name: 'at', type: 'timestamp with time zone', origin: 'definition' },
			{ name: 'tags', type: 'varchar(20)[]', origin: 'definition' },
		],
		isComplete: true,
	});
});

test('document: names are downcased unless quoted, and no schema is guessed', () => {
	assert.deepEqual(names('CREATE TABLE Users (Id int); CREATE TABLE "Mixed" (a int); SELECT * FROM Public.Orders'), ['users', 'Mixed', 'public.orders']);
	assert.deepEqual(columnsOf('CREATE TABLE Users (Id int)', 'users'), ['id int definition']);
});

test('document: ALTER TABLE ADD COLUMN, DROP COLUMN, RENAME COLUMN and ALTER COLUMN TYPE apply in text order', () => {
	const text = `create table t (a int, b int, c int);
		alter table t add column d text;
		alter table t drop column a;
		alter table t rename column b to bb;
		alter table t alter column c type bigint`;
	assert.deepEqual(columnsOf(text, 't'), ['bb int definition', 'c bigint definition', 'd text definition']);
});

test('document: a change before the definition does not survive the definition', () => {
	assert.deepEqual(columnsOf('alter table t add column x int; create table t (a int)', 't'), ['a int definition']);
});

test('document: RENAME TO and SET SCHEMA move the relation with its columns', () => {
	const text = 'create table t (a int); alter table t rename to u; alter table u set schema archive';
	assert.deepEqual(names(text), ['archive.u']);
	assert.deepEqual(columnsOf(text, 'u', 'archive'), ['a int definition']);
	assert.deepEqual(names('create view v as select 1 as x; alter view v rename to w'), ['w']);
});

test('document: DROP TABLE removes the relation, and a later use brings it back as used', () => {
	assert.deepEqual(names('create table t (a int); drop table t'), []);
	const text = 'create table t (a int); drop table if exists t, other; select b from t';
	assert.deepEqual(relationOf(readDocument(text), 't'), { name: 't', origin: 'usage', columns: [{ name: 'b', origin: 'usage' }], isComplete: false });
});

test('document: a temporary table is a table', () => {
	assert.deepEqual(columnsOf('create temp table scratch (n int)', 'scratch'), ['n int definition']);
});

test('document: a view gives the output names of its query, or its column list', () => {
	assert.deepEqual(columnsOf('create view v as select id, name as label, count(*), price::numeric from items', 'v'), ['id definition', 'label definition', 'count definition', 'price definition']);
	assert.deepEqual(columnsOf('create view v (x, y) as select a, b from items', 'v'), ['x definition', 'y definition']);
	assert.equal(relationOf(readDocument('create materialized view m as select 1 as one'), 'm')?.kind, 'materialized view');
});

test('document: CREATE TABLE AS and SELECT INTO take the columns, also through * of a known table', () => {
	const text = 'create table t (a int, b text); create table copy as select * from t; select a into only_a from t';
	assert.deepEqual(columnsOf(text, 'copy'), ['a int definition', 'b text definition']);
	assert.equal(relationOf(readDocument(text), 'copy')?.isComplete, true);
	assert.deepEqual(columnsOf(text, 'only_a'), ['a definition']);
	assert.equal(relationOf(readDocument('create table c as select * from unknown_table'), 'c')?.isComplete, false);
});

test('document: LIKE, INHERITS, PARTITION OF and OF type take the columns that the text holds', () => {
	const text = `create table base (id int, created_at timestamptz);
		create type pair as (left_value int, right_value int);
		create table child (extra text) inherits (base);
		create table copied (like base, note text);
		create table part partition of base for values from (1) to (10);
		create table typed of pair`;
	assert.deepEqual(columnsOf(text, 'child'), ['id int definition', 'created_at timestamptz definition', 'extra text definition']);
	assert.deepEqual(columnsOf(text, 'copied'), ['id int definition', 'created_at timestamptz definition', 'note text definition']);
	assert.deepEqual(columnsOf(text, 'part'), ['id int definition', 'created_at timestamptz definition']);
	assert.deepEqual(columnsOf(text, 'typed'), ['left_value int definition', 'right_value int definition']);
	assert.equal(relationOf(readDocument(text), 'child')?.isComplete, true);
});

test('document: a complete definition wins over the uses, an incomplete one takes the used columns too', () => {
	assert.deepEqual(columnsOf('create table t (a int); select t.b from t', 't'), ['a int definition']);
	const text = 'create table t (like unknown_table, a int); select t.b from t';
	assert.deepEqual(columnsOf(text, 't'), ['a int definition', 'b usage']);
	assert.equal(relationOf(readDocument(text), 't')?.isComplete, false);
});

test('document: a foreign table and a sequence', () => {
	const knowledge = readDocument('create foreign table remote_users (id int, name text) server s; create sequence order_numbers');
	assert.equal(relationOf(knowledge, 'remote_users')?.kind, 'foreign table');
	assert.deepEqual(columnsOf('create foreign table remote_users (id int) server s', 'remote_users'), ['id int definition']);
	assert.equal(relationOf(knowledge, 'order_numbers')?.kind, 'sequence');
});

test('document: CREATE SCHEMA gives the schema, and its elements are in it', () => {
	const knowledge = readDocument('create schema billing create table invoices (id int) create view open_invoices as select id from invoices');
	assert.deepEqual(knowledge.schemas, [{ name: 'billing', origin: 'definition' }]);
	assert.deepEqual(names('create schema billing create table invoices (id int)'), ['billing.invoices']);
});

test('document: DROP SCHEMA removes the schema and its objects, and RENAME moves them', () => {
	assert.deepEqual(names('create schema s; create table s.t (a int); create table u (a int); drop schema s cascade'), ['u']);
	const renamed = readDocument('create schema s; create table s.t (a int); alter schema s rename to r');
	assert.deepEqual(renamed.schemas, [{ name: 'r', origin: 'definition' }]);
	assert.deepEqual(renamed.relations.map((relation) => relation.schema), ['r']);
});

test('document: a schema that the text only uses is a used schema', () => {
	assert.deepEqual(readDocument('select * from audit.events').schemas, [{ name: 'audit', origin: 'usage' }]);
});

test('document: types of every form and domains, with DROP and RENAME', () => {
	const text = `create type mood as enum ('happy', 'sad');
		create type point2 as (x float8, y float8);
		create type shell;
		create type floatrange as range (subtype = float8);
		create domain positive_int as int check (value > 0);
		create type gone as enum ('x');
		drop type gone;
		alter type shell rename to placeholder_type`;
	assert.deepEqual(
		readDocument(text).types.map((type) => type.name),
		['mood', 'point2', 'floatrange', 'positive_int', 'placeholder_type'],
	);
});

test('document: functions, procedures and aggregates with a short signature', () => {
	const knowledge = readDocument(`create function api.full_name(first text, last text) returns text as 'x' language sql;
		create procedure archive(days int) language sql as 'x';
		create aggregate total(numeric) (sfunc = numeric_add, stype = numeric);
		create function gone() returns int as 'x' language sql;
		drop function gone`);
	assert.deepEqual(knowledge.functions, [
		{ name: 'full_name', schema: 'api', signature: '(first text, last text) returns text', origin: 'definition' },
		{ name: 'archive', signature: '(days int)', origin: 'definition' },
		{ name: 'total', signature: '(numeric)', origin: 'definition' },
	]);
});

test('document: a schema-qualified call is a known function, an unqualified call is not', () => {
	assert.deepEqual(readDocument('select util.slugify(name), lower(name), pg_catalog.upper(name) from t').functions, [{ name: 'slugify', schema: 'util', origin: 'usage' }]);
});

test('document: INSERT gives its column list and the ON CONFLICT columns', () => {
	const text = 'insert into events (kind, payload) values (1, 2) on conflict (event_id) do update set seen = excluded.seen, count = events.count + 1';
	assert.deepEqual(columnsOf(text, 'events'), ['kind usage', 'payload usage', 'event_id usage', 'seen usage', 'count usage']);
});

test('document: UPDATE SET, WHERE and MERGE give columns of the target', () => {
	assert.deepEqual(columnsOf('update accounts set balance = balance - 1 where id = 7', 'accounts'), ['balance usage', 'id usage']);
	const merge = 'merge into stock s using deliveries d on d.item = s.item when matched then update set amount = s.amount + d.amount when not matched then insert (item, amount) values (d.item, d.amount)';
	assert.deepEqual(columnsOf(merge, 'stock'), ['item usage', 'amount usage']);
	assert.deepEqual(columnsOf(merge, 'deliveries'), ['item usage', 'amount usage']);
});

test('document: a qualified reference gives the column of the relation that the alias or the name stands for', () => {
	const text = 'select u.name, orders.total, public.items.price from users u join orders on orders.user_id = u.id, public.items';
	assert.deepEqual(columnsOf(text, 'users'), ['id usage', 'name usage']);
	assert.deepEqual(columnsOf(text, 'orders'), ['user_id usage', 'total usage']);
	assert.deepEqual(columnsOf(text, 'items', 'public'), ['price usage']);
});

test('document: an unqualified column belongs to the relation only when FROM holds one real relation', () => {
	assert.deepEqual(columnsOf('select name from users where active', 'users'), ['name usage', 'active usage']);
	assert.deepEqual(columnsOf('select name from users, orders', 'users'), []);
	assert.deepEqual(columnsOf('select name from users, generate_series(1, 3) g', 'users'), []);
});

test('document: a correlated subquery resolves the outer alias', () => {
	assert.deepEqual(columnsOf('select * from users u where exists (select 1 from orders o where o.user_id = u.id)', 'users'), ['id usage']);
});

test('document: no column is learned from a CTE, a subquery or a function in FROM', () => {
	const text = 'with recent as (select id from orders) select r.id, r.extra, s.x, g.n from recent r, (select 1 as x) s, generate_series(1, 2) g(n)';
	assert.deepEqual(names(text), ['orders']);
	assert.deepEqual(columnsOf(text, 'orders'), ['id usage']);
	assert.deepEqual(columnsOf('with recent as (select 1 as total) select total from recent', 'recent'), undefined);
});

test('document: an output alias in ORDER BY is no column, and EXCLUDED is no relation', () => {
	assert.deepEqual(columnsOf('select count(*) as n from t group by kind order by n', 't'), ['kind usage']);
	assert.deepEqual(names('insert into t (a) values (1) on conflict (a) do update set a = excluded.a'), ['t']);
});

test('document: CREATE INDEX, REFERENCES, COMMENT ON COLUMN and ALTER TABLE name columns', () => {
	const text = `create index on orders (user_id, lower(note));
		create table lines (order_id int references orders (id));
		comment on column orders.total is 'Sum';
		alter table orders alter column status set default 'new'`;
	assert.deepEqual(columnsOf(text, 'orders'), ['user_id usage', 'note usage', 'id usage', 'total usage', 'status usage']);
});

test('document: TRUNCATE, LOCK and COPY name relations', () => {
	assert.deepEqual(names('truncate a, b; lock table c; copy d (x, y) from stdin'), ['a', 'b', 'c', 'd']);
	assert.deepEqual(columnsOf('copy d (x, y) from stdin', 'd'), ['x usage', 'y usage']);
});

test('document: an unqualified name in a function body can be a parameter, so it is no column', () => {
	const text = 'create function f(amount int) returns int begin atomic select amount from payments; end';
	assert.deepEqual(columnsOf(text, 'payments'), []);
});

test('document: the word in the ignore range is not learned', () => {
	const text = 'select na from users';
	assert.deepEqual(relationOf(readDocument(text, { start: 7, end: 9 }), 'users')?.columns, []);
	assert.deepEqual(names('select * from use'), ['use']);
	assert.deepEqual(readDocument('select * from use', { start: 14, end: 17 }).relations, []);
});

test('document: a broken statement still gives its relations, its qualified columns and its CREATE TABLE columns', () => {
	assert.deepEqual(columnsOf('select u.name, u.email from users u where', 'users'), ['name usage', 'email usage']);
	assert.deepEqual(columnsOf('select u.name, u. from users u', 'users', undefined, { start: 17, end: 17 }), ['name usage']);
	assert.deepEqual(columnsOf('select u.name from users u', 'users', undefined, { start: 9, end: 9 }), ['name usage']);
	assert.deepEqual(columnsOf('create table draft (id int, title text, body', 'draft'), ['id int definition', 'title text definition', 'body definition']);
	assert.deepEqual(columnsOf('insert into t (a, b', 't'), ['a usage', 'b usage']);
	assert.deepEqual(columnsOf('update t set a = 1, b =', 't'), ['a usage', 'b usage']);
});

test('document: a broken statement or a statement without facts does not lose the others', () => {
	const text = 'create table a (x int); selec garbage from where; ;; vacuum; set search_path = x; create table b (y int); select from from from';
	assert.deepEqual(names(text), ['a', 'b']);
});

test('document: the result is cached, and an edit of one statement gives the new facts', () => {
	const text = 'create table a (x int); create table b (y int)';
	assert.equal(readDocument(text), readDocument(text));
	assert.deepEqual(columnsOf('create table a (x int); create table b (z int)', 'b'), ['z int definition']);
	assert.deepEqual(columnsOf(text, 'a'), ['x int definition']);
});
