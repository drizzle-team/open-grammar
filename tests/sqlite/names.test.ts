import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type SchemaDescription } from '../../dialects/sqlite/src/index.ts';

const schema: SchemaDescription = {
	schemas: [
		{
			name: 'main',
			relations: [
				{ name: 'Users', kind: 'table', columns: [{ name: 'Id' }, { name: 'name' }, { name: 'email' }] },
				{ name: 'orders', kind: 'table', columns: [{ name: 'id' }, { name: 'user_id' }, { name: 'total' }] },
				{ name: 'tags', kind: 'table', columns: [{ name: 'id' }, { name: 'label' }], hasSystemColumns: false },
				{ name: 'notes', kind: 'table', columns: [{ name: 'rowid' }, { name: 'body' }] },
				{ name: 'big_orders', kind: 'view', columns: [{ name: 'id' }, { name: 'total' }] },
			],
		},
		{ name: 'temp', relations: [] },
	],
};

/** The messages of the name problems. `null` gives a document without a schema description. */
function messagesOf(sql: string, description: SchemaDescription | null = schema): string[] {
	return createDocument(sql, description === null ? {} : { schema: description })
		.nameProblems()
		.map((problem) => problem.message);
}

test('names compare without regard to the case of ASCII letters, and keep their spelling in the messages', () => {
	assert.deepEqual(messagesOf('select ID, NAME, users.EMAIL from USERS'), []);
	assert.deepEqual(messagesOf('select "id", [Name] from MAIN.users'), []);
	assert.deepEqual(messagesOf('with C(X) as (select 1) select c.x from c'), []);
	assert.deepEqual(messagesOf('select U.name from users as u join ORDERS o on O.USER_ID = u.id'), []);
	assert.deepEqual(messagesOf('create table T (A); select t.a, T.B from t', null), ['no such column: T.B']);
	assert.deepEqual(messagesOf('select Nickname from USERS'), ['no such column: Nickname']);
	assert.deepEqual(messagesOf('select * from Main.Customers'), ['no such table: Main.Customers']);
});

test('the same statements in upper case give the same problems', () => {
	const statements = [
		'select name, nickname from users u join orders o on o.user_id = u.id',
		'select id from users, orders',
		'select x.id from users',
		'select * from customers',
		'insert into users (nickname) values (1)',
		'update users set nickname = 1',
		'with c as (select id from users) select c.id, c.name from c',
		'select rowid, oid from users join tags on 1',
		'select label from tags where tags.rowid > 1',
		'select name as n from users where n is not null order by n',
		'select * from users join orders using (id) where user_id > 0',
	];
	for (const sql of statements) {
		const upper = messagesOf(sql.toUpperCase()).map((message) => message.toLowerCase());
		assert.deepEqual(upper, messagesOf(sql).map((message) => message.toLowerCase()), sql);
	}
	assert.ok(statements.some((sql) => messagesOf(sql).length > 0));
});

test('rowid, oid and _rowid_ are columns of a table, except for a table WITHOUT ROWID', () => {
	assert.deepEqual(messagesOf('select rowid, oid, _rowid_, users.ROWID from users'), []);
	assert.deepEqual(messagesOf('select rowid from tags'), ['no such column: rowid']);
	assert.deepEqual(
		messagesOf('create table w (a primary key) without rowid; select rowid from w; select oid from users'),
		['no such column: rowid'],
	);
	assert.deepEqual(messagesOf('create table w (a primary key, b); select oid, b from w', null), []);
});

test('a view and a subquery have no rowid, and a real column of that name hides only that name', () => {
	assert.deepEqual(messagesOf('select rowid from big_orders'), ['no such column: rowid']);
	assert.deepEqual(messagesOf('select rowid from (select id from users)'), ['no such column: rowid']);
	assert.deepEqual(messagesOf('select rowid, oid, _rowid_ from notes'), []);
});

test('an unqualified rowid of a join is the rowid of its one table, and ambiguous with two', () => {
	assert.deepEqual(messagesOf('select rowid from users join (select 1)'), []);
	assert.deepEqual(messagesOf('select rowid from users join tags on 1'), []);
	assert.deepEqual(messagesOf('select rowid from users join orders on 1'), ['ambiguous column name: rowid']);
	assert.deepEqual(messagesOf('select users.rowid from users join orders on 1'), []);
});

test('the messages are the ones of SQLite, without a code and without a hint', () => {
	const problems = createDocument(
		'select nme, x.id from users; select * from userz; insert into users (nam) values (1); update users set nam = 1; select id from users, orders',
		{ schema },
	).nameProblems();
	assert.deepEqual(
		problems.map((problem) => [problem.kind, problem.message]),
		[
			['unknownColumn', 'no such column: nme'],
			['unknownRelation', 'no such column: x.id'],
			['unknownRelation', 'no such table: userz'],
			['unknownColumn', 'table users has no column named nam'],
			['unknownColumn', 'no such column: nam'],
			['ambiguousColumn', 'ambiguous column name: id'],
		],
	);
	assert.ok(problems.every((problem) => problem.code === undefined && problem.hint === undefined));
	assert.deepEqual(messagesOf('select main.users.nickname from users'), ['no such column: main.users.nickname']);
	assert.deepEqual(messagesOf('select x.* from users'), ['no such table: x']);
});

test('a replacement quotes a name only where SQLite needs it', () => {
	const description: SchemaDescription = {
		schemas: [{
			name: 'main',
			relations: [{ name: 'Users', kind: 'table', columns: [{ name: 'Order' }, { name: 'first name' }] }],
		}, { name: 'temp', relations: [] }],
	};
	const problems = createDocument('select ordr, first_nme from users; select * from userz', { schema: description })
		.nameProblems();
	assert.deepEqual(
		problems.map((problem) => problem.replacements.map((replacement) => replacement.text)),
		[['"Order"'], ['"first name"'], ['Users']],
	);
	const range = problems[2];
	assert.deepEqual([range.start, range.end], [49, 54]);
});

test('a name that no column has is a value: a string in double quotes, and true and false', () => {
	assert.deepEqual(messagesOf('select "nickname", true, FALSE from users'), []);
	assert.deepEqual(messagesOf('select "id" from users, orders'), ['ambiguous column name: id']);
});

test('the rules of SQLite for names in queries', () => {
	// An alias of the select list counts in WHERE, HAVING, ON and expressions of ORDER BY when no column has the name.
	assert.deepEqual(
		messagesOf('select name as n, count(*) as c from users where n > 0 group by n having c > 1 order by n || 1'),
		[],
	);
	assert.deepEqual(messagesOf('select name as n from users where m > 0'), ['no such column: m']);
	// Two output columns with the name: ORDER BY takes the first.
	assert.deepEqual(messagesOf('select id as x, name as x from users order by x'), []);
	// A table name is no value.
	assert.deepEqual(messagesOf('select users from users'), ['no such column: users']);
	// `t.name` never calls a function.
	assert.deepEqual(messagesOf('select u.length from users u'), ['no such column: u.length']);
	// RETURNING has no old and new.
	assert.deepEqual(messagesOf('update users set name = 1 returning old.name'), ['no such column: old.name']);
	// A CTE sees every CTE of its WITH clause, also without RECURSIVE.
	assert.deepEqual(messagesOf('with a as (select * from b), b as (select 1 as x) select x from a'), []);
	assert.deepEqual(messagesOf('with c as (select 1 union all select * from c limit 3) select * from c'), []);
	// The ORDER BY of a compound select can name the columns of any of its selects.
	assert.deepEqual(messagesOf('select id from users union select total from orders order by total, orders.id'), []);
	// SQLite does not look at the names of a CTE that no query uses.
	assert.deepEqual(messagesOf('with unused as (select nickname from users) select 1'), []);
	// An expression column without an alias has the text of the expression as its name.
	assert.deepEqual(messagesOf('select [count(*)], [ID + 1] from (select count(*), id + 1 from users)'), []);
	assert.deepEqual(messagesOf('create table t2 as select count(*), name from users; select [count(*)] from t2'), []);
	assert.deepEqual(messagesOf('select nickname from (select count(*) as c, name from users)'), [
		'no such column: nickname',
	]);
	// The columns of excluded need the qualifier.
	assert.deepEqual(
		messagesOf('insert into orders (id) values (1) on conflict (id) do update set total = excluded.total + total'),
		[],
	);
});

test('the tables of the catalog exist in every schema, and a schema that the description does not hold proves nothing', () => {
	assert.deepEqual(
		messagesOf(
			"select * from sqlite_master, temp.sqlite_schema, main.sqlite_temp_master, pragma_table_list, json_each('[]')",
		),
		[],
	);
	assert.deepEqual(messagesOf('select * from aux.users'), []);
	assert.deepEqual(messagesOf('select * from userz', { schemas: [{ name: 'main', relations: [] }] }), []);
	assert.deepEqual(messagesOf("attach 'x.db' as aux; select * from userz"), []);
	assert.deepEqual(messagesOf('create view v as select nickname from users; select * from v'), []);
});

test('ALTER TABLE in the text adds and renames columns and tables', () => {
	assert.deepEqual(messagesOf('alter table users add column nickname; select nickname from users'), []);
	assert.deepEqual(messagesOf('alter table users rename column name to nickname; select nickname from users'), []);
	assert.deepEqual(messagesOf('alter table users rename to people; select name from people'), []);
});

test('a definition with errors gives no problems in the text', () => {
	assert.deepEqual(messagesOf('create table t (a,); select a from t'), []);
	assert.deepEqual(messagesOf('alter table users add column; select nickname from users'), []);
	assert.deepEqual(messagesOf('create table t (a); select a, b from t'), ['no such column: b']);
	assert.deepEqual(messagesOf('create index i on users (name); select nickname from users'), [
		'no such column: nickname',
	]);
});

test('DROP TABLE and DROP VIEW report a table that does not exist', () => {
	assert.deepEqual(messagesOf('drop table userz; drop view if exists nosuch; drop view nosuch; drop table Users'), [
		'no such table: userz',
		'no such view: nosuch',
	]);
});

test('the document gives the problems of its current text and schema, and none for a statement with errors', () => {
	const document = createDocument('select nickname from users');
	assert.deepEqual(document.nameProblems(), []);
	document.setSchema(schema);
	assert.equal(document.schema, schema);
	assert.deepEqual(
		document.nameProblems().map((problem) => [problem.message, problem.start, problem.end, problem.statement]),
		[['no such column: nickname', 7, 15, 0]],
	);
	document.update('select 1; select nickname from users');
	assert.deepEqual(document.nameProblems().map((problem) => [problem.message, problem.start, problem.statement]), [[
		'no such column: nickname',
		17,
		1,
	]]);
	document.update('create index i on users (a); selec nickname from users');
	assert.deepEqual(document.nameProblems().map((problem) => problem.message), ['no such column: a']);
});

test('CREATE INDEX checks its table and its columns, and CREATE TRIGGER its table, with the schema of the new object', () => {
	assert.deepEqual(messagesOf('create index i on userz (name)'), ['no such table: main.userz']);
	assert.deepEqual(messagesOf('create index i on users (nickname, Name collate nocase desc)'), [
		'no such column: nickname',
	]);
	assert.deepEqual(messagesOf('create index i on users (name) where nickname > 1'), ['no such column: nickname']);
	assert.deepEqual(messagesOf('create index i on users (lower(nickname), orders.id, rowid)'), [
		'no such column: nickname',
		'no such column: orders.id',
		'no such column: rowid',
	]);
	assert.deepEqual(messagesOf('create table pairs (a, b); create index i on pairs (a, b)'), []);
	assert.deepEqual(messagesOf('create trigger t after insert on userz begin select 1; end'), [
		'no such table: main.userz',
	]);
	assert.deepEqual(messagesOf('create temp trigger t after insert on userz begin select 1; end'), [
		'no such table: userz',
	]);
	// SQLite checks the names of the body when the trigger runs.
	assert.deepEqual(messagesOf('create trigger t after insert on users begin select nickname from userz; end'), []);
});

test('x IN table checks the table', () => {
	assert.deepEqual(messagesOf('select * from orders where user_id in userz'), ['no such table: userz']);
	assert.deepEqual(messagesOf('select * from orders where user_id in users'), []);
	assert.deepEqual(messagesOf('with ids as (select id from users) select * from orders where user_id in ids'), []);
	assert.deepEqual(messagesOf('select * from orders where user_id in json_each()'), []);
});

// The expected messages are the answers of SQLite 3.55.0 to prepare with the same tables.
test('ALTER TABLE checks its table, and DROP COLUMN and RENAME COLUMN check the column', () => {
	assert.deepEqual(messagesOf('alter table nosuch rename to z'), ['no such table: nosuch']);
	assert.deepEqual(messagesOf('alter table main.nosuch add column c'), ['no such table: main.nosuch']);
	assert.deepEqual(messagesOf('alter table users drop column nosuch'), ['no such column: "nosuch"']);
	assert.deepEqual(messagesOf('alter table users rename column nosuch to z'), ['no such column: "nosuch"']);
	assert.deepEqual(messagesOf('alter table users rename nosuch to z'), ['no such column: "nosuch"']);
	assert.deepEqual(messagesOf('alter table users drop column EMAIL'), []);
	assert.deepEqual(messagesOf('alter table users rename to z'), []);
	assert.deepEqual(messagesOf('create table c (x); alter table c drop column x'), []);
	assert.deepEqual(messagesOf('alter table users add column nick; alter table users rename column nick to n'), []);
	const [problem] = createDocument('alter table users drop column nosuch', { schema }).nameProblems();
	assert.deepEqual([problem.start, problem.end], [30, 36]);
});

test('ANALYZE, REINDEX, PRAGMA and REFERENCES give no problems, because SQLite does not check them or they can name an index', () => {
	assert.deepEqual(messagesOf('analyze nosuch'), []);
	assert.deepEqual(messagesOf('reindex nosuch'), []);
	assert.deepEqual(messagesOf('pragma table_info(nosuch)'), []);
	assert.deepEqual(messagesOf('create table c (x references nosuch (y))'), []);
	assert.deepEqual(messagesOf('drop index nosuch'), []);
});
