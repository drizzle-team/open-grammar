import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type DocumentOptions, type SchemaDescription } from '../../dialects/mysql/src/index.ts';
import { cursor, includesAll, includesNone, labels, relationNames } from '../kit/completion.ts';

const schema: SchemaDescription = {
	schemas: [
		{
			name: 'shop',
			relations: [
				{
					name: 'users',
					kind: 'table',
					columns: [{ name: 'id', type: 'int', isPrimaryKey: true }, { name: 'name', type: 'varchar(100)' }, {
						name: 'Email',
						type: 'text',
					}, { name: 'order', type: 'text' }],
				},
				{
					name: 'orders',
					kind: 'table',
					columns: [{ name: 'id' }, { name: 'user_id' }, { name: 'total' }],
					foreignKeys: [{ columns: ['user_id'], references: { name: 'users', columns: ['id'] } }],
				},
				{ name: 'Order Items', kind: 'view', columns: [{ name: 'order_id' }] },
			],
		},
		{ name: 'audit', relations: [{ name: 'log', kind: 'table', columns: [{ name: 'at' }, { name: 'message' }] }] },
	],
	searchPath: ['shop'],
};

const syntaxAt = (text: string, options: DocumentOptions = {}) =>
	createDocument(cursor(text)[0], options).syntaxAt(cursor(text)[1]);
const scopeAt = (text: string) => createDocument(cursor(text)[0]).scopeAt(cursor(text)[1]);
const suggestAt = (text: string, description?: SchemaDescription, options: DocumentOptions = {}) =>
	createDocument(cursor(text)[0], { ...options, schema: description }).suggest(cursor(text)[1]);

// Grammar

test('syntax: the select list is a column and a function position without the keywords that are names', () => {
	const result = syntaxAt('SELECT | FROM users u');
	assert.deepEqual(result.positions, ['column', 'function']);
	includesAll(result.keywords, [
		'DISTINCT',
		'CASE',
		'NOT',
		'NULL',
		'EXISTS',
		'INTERVAL',
		'SQL_CALC_FOUND_ROWS',
		'STRAIGHT_JOIN',
	]);
	// A keyword that some version does not reserve is a name in an expression, and the words of INSERT are no words of SELECT.
	includesNone(result.keywords, [
		'ACTION',
		'ACCOUNT',
		'COMMENT',
		'ENGINE',
		'LOW_PRIORITY',
		'DELAYED',
		'IGNORE',
		'QUICK',
		'SELECT',
		'UPDATE',
	]);
	assert.ok(result.keywords.length < 120, `${result.keywords.length} keywords`);
});

test('syntax: the words after INSERT, REPLACE, UPDATE and DELETE are the ones that the statement takes', () => {
	includesAll(syntaxAt('INSERT |').keywords, ['LOW_PRIORITY', 'DELAYED', 'HIGH_PRIORITY', 'IGNORE', 'INTO']);
	includesNone(syntaxAt('INSERT |').keywords, ['QUICK', 'DISTINCT', 'SQL_NO_CACHE']);
	includesAll(syntaxAt('INSERT LOW_PRIORITY |').keywords, ['IGNORE', 'INTO']);
	includesNone(syntaxAt('INSERT LOW_PRIORITY |').keywords, ['DELAYED', 'HIGH_PRIORITY', 'LOW_PRIORITY']);
	includesNone(syntaxAt('REPLACE |').keywords, ['IGNORE', 'HIGH_PRIORITY']);
	includesAll(syntaxAt('DELETE |').keywords, ['LOW_PRIORITY', 'QUICK', 'IGNORE', 'FROM']);
	includesNone(syntaxAt('DELETE QUICK |').keywords, ['LOW_PRIORITY', 'QUICK', 'DELAYED']);
	includesNone(syntaxAt('UPDATE |').keywords, ['QUICK', 'DELAYED', 'HIGH_PRIORITY']);
});

test('syntax: FROM, JOIN, INTO and the tables of DDL are relation positions', () => {
	for (
		const text of [
			'SELECT * FROM |',
			'SELECT * FROM users u JOIN |',
			'SELECT * FROM users, |',
			'DELETE FROM |',
			'INSERT INTO |',
			'REPLACE INTO |',
			'UPDATE |',
			'CREATE INDEX i ON |',
			'DROP TABLE |',
			'DROP VIEW IF EXISTS |',
			'TRUNCATE TABLE |',
			'ALTER TABLE |',
			'LOCK TABLES |',
			'CREATE TRIGGER tr BEFORE INSERT ON |',
			'SHOW COLUMNS FROM |',
			'CREATE TABLE t LIKE |',
		]
	) {
		const result = syntaxAt(text);
		assert.deepEqual(result.positions, ['relation'], text);
		includesNone(result.keywords, ['ACTION', 'ACCOUNT', 'LEFT']);
	}
});

test('syntax: a new name is a plain name, and a database, a routine, a savepoint and a prepared statement have their own position', () => {
	for (
		const text of [
			'CREATE TABLE |',
			'CREATE TABLE IF NOT EXISTS |',
			'CREATE VIEW |',
			'CREATE PROCEDURE |',
			'CREATE INDEX |',
			'CREATE DATABASE |',
			'DROP TRIGGER |',
			'DROP EVENT |',
			'ALTER TABLE t ADD COLUMN |',
			'ALTER TABLE t RENAME TO |',
			'WITH |',
		]
	) {
		assert.deepEqual(syntaxAt(text).positions, ['name'], text);
	}
	for (const text of ['USE |', 'SHOW TABLES FROM |', 'DROP DATABASE |', 'ALTER DATABASE |']) {
		assert.deepEqual(syntaxAt(text).positions, ['schema'], text);
	}
	for (const text of ['CALL |', 'DROP PROCEDURE |', 'DROP FUNCTION IF EXISTS |', 'SHOW CREATE PROCEDURE |']) {
		assert.deepEqual(syntaxAt(text).positions, ['routine'], text);
	}
	for (const text of ['ROLLBACK TO |', 'ROLLBACK WORK TO SAVEPOINT |', 'RELEASE SAVEPOINT |']) {
		assert.deepEqual(syntaxAt(text).positions, ['savepoint'], text);
	}
	for (const text of ['EXECUTE |', 'DEALLOCATE PREPARE |', 'DROP PREPARE |']) {
		assert.deepEqual(syntaxAt(text).positions, ['preparedStatement'], text);
	}
});

test('syntax: after database. the position is a relation, and after alias. a column', () => {
	assert.deepEqual(syntaxAt('SELECT * FROM shop.|').qualifier, ['shop']);
	assert.deepEqual(syntaxAt('SELECT * FROM shop.|').positions, ['relation']);
	const result = syntaxAt('SELECT u.| FROM users u');
	assert.deepEqual(result.qualifier, ['u']);
	includesAll(result.positions, ['column']);
	assert.deepEqual(result.keywords, []);
	assert.deepEqual(syntaxAt('SELECT shop.users.| FROM shop.users').qualifier, ['shop', 'users']);
	assert.deepEqual(syntaxAt('SELECT `Shop`.`Users`.na| FROM t').qualifier, ['Shop', 'Users']);
	assert.deepEqual(syntaxAt('SELECT "Shop".na| FROM t', { sqlMode: 'ANSI_QUOTES' }).qualifier, ['Shop']);
});

test('syntax: the column places of the writes and of DDL are column positions', () => {
	for (
		const text of [
			'UPDATE users SET |',
			'UPDATE users SET a = 1, |',
			'INSERT INTO users (|',
			'INSERT INTO users (a, |',
			'INSERT INTO users (a) VALUES (1) ON DUPLICATE KEY UPDATE |',
			'SELECT * FROM a JOIN b USING (|',
			'SELECT * FROM a JOIN b USING (x, |',
			'CREATE TABLE t (a INT, PRIMARY KEY (|',
			'CREATE TABLE t (a INT, KEY k (a, |',
			'CREATE TABLE t (a INT, UNIQUE (|',
			'CREATE TABLE t (a INT, FOREIGN KEY (|',
			'CREATE TABLE t (a INT REFERENCES u (|',
			'CREATE INDEX i ON t (|',
			'ALTER TABLE t DROP COLUMN |',
			'ALTER TABLE t DROP |',
			'ALTER TABLE t CHANGE |',
			'ALTER TABLE t MODIFY COLUMN |',
			'ALTER TABLE t ALTER COLUMN |',
			'ALTER TABLE t RENAME COLUMN |',
			'ALTER TABLE t ADD COLUMN b INT AFTER |',
		]
	) {
		assert.deepEqual(syntaxAt(text).positions, ['column'], text);
	}
	includesAll(syntaxAt('CREATE TABLE t (a INT, CHECK (|').positions, ['column', 'function']);
});

test('syntax: a column definition, CAST and a parameter want a type', () => {
	for (
		const text of [
			'CREATE TABLE t (a |',
			'ALTER TABLE t ADD COLUMN b |',
			'SELECT CAST(a AS |',
			'CREATE PROCEDURE p (IN a |',
			'CREATE FUNCTION f () RETURNS |',
		]
	) {
		assert.deepEqual(syntaxAt(text).positions, ['type'], text);
	}
});

test('syntax: after a FROM item the clause, join and hint keywords follow', () => {
	const keywords = syntaxAt('SELECT * FROM users |').keywords;
	includesAll(keywords, [
		'WHERE',
		'JOIN',
		'LEFT',
		'NATURAL',
		'CROSS',
		'STRAIGHT_JOIN',
		'USE',
		'FORCE',
		'IGNORE',
		'ORDER',
		'AS',
		'PARTITION',
	]);
	includesNone(keywords, ['ACTION', 'ACCOUNT']);
	includesAll(syntaxAt('SELECT * FROM users u JOIN orders o |').keywords, ['ON', 'USING']);
});

test('syntax: the second statement of a text starts fresh, and a broken part still gets a result', () => {
	includesAll(syntaxAt('SELECT 1; SELECT * FROM |').positions, ['relation']);
	includesAll(syntaxAt('SELECT 1; |').keywords, ['SELECT', 'INSERT', 'CREATE', 'SHOW', 'SET', 'USE']);
	includesAll(syntaxAt('SELECT a, , | FROM t').positions, ['column']);
});

test('syntax: no suggestion inside a string or a comment', () => {
	for (
		const text of [
			"SELECT * FROM t WHERE a = 'x|y'",
			"SELECT * FROM t WHERE a = 'x|",
			'SELECT * FROM t WHERE a = "x|',
			'SELECT 1 -- a |',
			'SELECT 1 # a |',
			'SELECT 1 /* a | */',
			'SELECT 1 /* a |',
			"SELECT 'a|b'",
		]
	) {
		assert.deepEqual(suggestAt(text, schema).suggestions, [], text);
	}
	includesAll(labels(suggestAt("SELECT * FROM t WHERE a = 'x' |", schema)), ['AND']);
	includesAll(labels(suggestAt('SELECT 1 /* a */ |', schema)), ['FROM']);
});

// Statement scope

test('scope: the select list before FROM sees the FROM clause', () => {
	const result = scopeAt('SELECT | FROM users u');
	assert.deepEqual(result.relations, [{
		kind: 'table',
		name: 'users',
		alias: 'u',
		start: 13,
		end: 20,
		nameRange: { start: 13, end: 18 },
	}]);
});

test('scope: a join gives both relations, and a CTE and a derived table their columns', () => {
	assert.deepEqual(relationNames(scopeAt('SELECT u.| FROM users u JOIN orders o ON o.user_id = u.id').relations), [
		'table:u',
		'table:o',
	]);
	const text = 'WITH recent AS (SELECT id, total FROM orders) SELECT r.| FROM recent r';
	assert.deepEqual(scopeAt(text).relations, [{
		kind: 'cte',
		name: 'recent',
		alias: 'r',
		columns: ['id', 'total'],
		start: 61,
		end: 69,
		nameRange: { start: 61, end: 67 },
	}]);
	assert.deepEqual(labels(suggestAt(text)), ['id', 'total']);
	assert.deepEqual(labels(suggestAt('SELECT d.| FROM (SELECT id AS a, total FROM orders) d')), ['a', 'total']);
	assert.deepEqual(labels(suggestAt('SELECT d.| FROM (SELECT 1, 2) AS d (x, y)')), ['x', 'y']);
	assert.deepEqual(labels(suggestAt('SELECT v.| FROM (VALUES ROW(1, 2)) v')), ['column_0', 'column_1']);
	assert.deepEqual(
		labels(
			suggestAt("SELECT j.| FROM JSON_TABLE('[]', '$[*]' COLUMNS (id INT PATH '$.id', name TEXT PATH '$.n')) AS j"),
		),
		['id', 'name'],
	);
});

test('scope: a star in a CTE or a derived table gives the columns of its relations', () => {
	const columns = (text: string): string[] => labels(suggestAt(text, schema), 'column');
	const orders = ['id', 'user_id', 'total'];
	assert.deepEqual(
		columns('with recent as (select * from orders) select 1 from recent r join users u on u.id = r.|'),
		orders,
	);
	assert.deepEqual(columns('select r.| from (select * from orders) r'), orders);
	assert.deepEqual(columns('with r as (select *, total * 2 as twice from orders) select r.| from r'), [
		...orders,
		'twice',
	]);
	assert.deepEqual(
		columns('with r as (select o.*, u.name from users u join orders o on o.user_id = u.id) select r.| from r'),
		[...orders, 'name'],
	);
	assert.deepEqual(columns('with a as (select * from orders), b as (select * from a) select b.| from b'), orders);
	assert.deepEqual(columns('with r (x, y, z) as (select * from orders) select r.| from r'), ['x', 'y', 'z']);
	assert.deepEqual(
		columns('create table notes (id int, body text); with r as (select * from notes) select r.| from r'),
		['id', 'body'],
	);
});

test('scope: the tables of INSERT, UPDATE and DELETE, also of several tables', () => {
	assert.deepEqual(relationNames(scopeAt('UPDATE users SET |').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('INSERT INTO users (|').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('INSERT INTO users VALUES (|').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('DELETE FROM users AS x WHERE |').relations), ['table:x']);
	assert.deepEqual(
		relationNames(scopeAt('UPDATE users u JOIN orders o ON o.user_id = u.id SET u.name = o.|').relations),
		['table:u', 'table:o'],
	);
	assert.deepEqual(relationNames(scopeAt('UPDATE users u, orders o SET | WHERE 1').relations), ['table:u', 'table:o']);
	assert.deepEqual(
		relationNames(scopeAt('DELETE u FROM users u JOIN orders o ON o.user_id = u.id WHERE |').relations),
		['table:u', 'table:o'],
	);
	assert.deepEqual(relationNames(scopeAt('DELETE FROM u USING users u, orders o WHERE |').relations), [
		'table:u',
		'table:o',
	]);
	assert.deepEqual(labels(suggestAt('UPDATE users u, orders o SET |', schema), 'column'), [
		'id',
		'name',
		'Email',
		'order',
		'user_id',
		'total',
	]);
});

test('scope: ON DUPLICATE KEY UPDATE sees the target and the row alias, and VALUES() is a function there', () => {
	assert.deepEqual(
		relationNames(scopeAt('INSERT INTO users (id) VALUES (1) ON DUPLICATE KEY UPDATE name = |').relations),
		['table:users'],
	);
	assert.deepEqual(
		relationNames(scopeAt('INSERT INTO users (id) VALUES (1) AS new ON DUPLICATE KEY UPDATE name = |').relations),
		['table:users', 'table:new'],
	);
	assert.deepEqual(
		labels(suggestAt('INSERT INTO users (id) VALUES (1) AS n ON DUPLICATE KEY UPDATE name = n.|', schema)),
		['id', 'name', 'Email', 'order'],
	);
	assert.deepEqual(
		labels(suggestAt('INSERT INTO users (id) VALUES (1) AS n (a, b) ON DUPLICATE KEY UPDATE name = n.|', schema)),
		['a', 'b'],
	);
	assert.deepEqual(labels(suggestAt('INSERT INTO users (id) VALUES (1) ON DUPLICATE KEY UPDATE |', schema), 'column'), [
		'id',
		'name',
		'Email',
		'order',
	]);
	includesAll(
		labels(suggestAt('INSERT INTO users (id) VALUES (1) ON DUPLICATE KEY UPDATE name = VAL|', schema), 'function'),
		['VALUES'],
	);
});

test('scope: WHERE, GROUP BY and ORDER BY see the FROM clause, and a correlated subquery sees the outer query', () => {
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM users WHERE |').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM users ORDER BY |').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM users GROUP BY | HAVING count(*) > 1').relations), [
		'table:users',
	]);
	assert.deepEqual(
		relationNames(
			scopeAt('SELECT * FROM users u WHERE EXISTS (SELECT 1 FROM orders o WHERE o.user_id = u.|)').relations,
		),
		['table:o', 'table:u'],
	);
});

test('scope: ON sees the two sides of its join, also the tables that a join without ON groups with them', () => {
	const names = (text: string) => relationNames(scopeAt(text).relations);
	assert.deepEqual(names('SELECT * FROM a, b JOIN c ON |'), ['table:b', 'table:c']);
	assert.deepEqual(names('SELECT * FROM a JOIN b JOIN c ON |'), ['table:a', 'table:b', 'table:c']);
	assert.deepEqual(names('SELECT * FROM a JOIN b ON | JOIN c ON 1'), ['table:a', 'table:b']);
	assert.deepEqual(names('SELECT * FROM users u, (SELECT | FROM orders) o'), ['table:orders']);
	assert.deepEqual(names('SELECT * FROM users u, LATERAL (SELECT | FROM orders) o'), ['table:orders', 'table:u']);
	assert.deepEqual(names('SELECT * FROM users u JOIN |'), ['table:u']);
});

test('scope: a select-list alias is a column in GROUP BY, HAVING and ORDER BY, also inside an expression', () => {
	for (
		const text of [
			'select name as n from users order by n + |',
			'select name as n from users group by |',
			'select name n from users having |',
			'select name as n from users order by |',
		]
	) {
		const alias = suggestAt(text, schema).suggestions.find((suggestion) => suggestion.label === 'n');
		assert.deepEqual(
			alias && { kind: alias.kind, origin: alias.origin },
			{ kind: 'column', origin: 'statement' },
			text,
		);
	}
	for (const text of ['select name as n, | from users', 'select name as n from users where |']) {
		assert.ok(!labels(suggestAt(text, schema)).includes('n'), text);
	}
});

test('scope: NEW and OLD in a trigger', () => {
	const names = (text: string) => relationNames(scopeAt(text).relations);
	assert.deepEqual(names('CREATE TRIGGER tr AFTER UPDATE ON users FOR EACH ROW UPDATE orders SET total = |'), [
		'table:orders',
		'table:NEW',
		'table:OLD',
	]);
	assert.deepEqual(names('CREATE TRIGGER tr BEFORE INSERT ON users FOR EACH ROW SET NEW.name = |'), ['table:NEW']);
	assert.deepEqual(
		names('CREATE TRIGGER tr BEFORE DELETE ON users FOR EACH ROW BEGIN DELETE FROM orders WHERE user_id = |; END'),
		['table:orders', 'table:OLD'],
	);
	assert.deepEqual(labels(suggestAt('CREATE TRIGGER tr BEFORE INSERT ON users FOR EACH ROW SET new.|', schema)), [
		'id',
		'name',
		'Email',
		'order',
	]);
});

test('scope: names after a missing or broken part are found through the recovery', () => {
	const names = (text: string) => relationNames(scopeAt(text).relations);
	assert.deepEqual(names('select from users u where u.|'), ['table:u']);
	assert.deepEqual(names('select a, , b from users u where |'), ['table:u']);
	assert.deepEqual(names('select * from users u join orders o on o.user_id = and |'), ['table:u', 'table:o']);
	assert.deepEqual(names('select * from users u where id = (select from orders o where o.|'), ['table:o', 'table:u']);
	assert.deepEqual(names('update users set name = where |'), ['table:users']);
	assert.deepEqual(names('select count( from users u where u.|'), ['table:u']);
	assert.deepEqual(labels(suggestAt('select * from users u, orders o where u.id = o.| group', schema)), [
		'id',
		'user_id',
		'total',
	]);
});

test('scope: CREATE INDEX sees its table', () => {
	assert.deepEqual(labels(suggestAt('CREATE INDEX i ON users (|', schema), 'column'), ['id', 'name', 'Email', 'order']);
});

// Schema

test('schema: a column position gets the star, the columns, the alias and the keywords, then the functions', () => {
	const list = suggestAt('SELECT | FROM users u', schema);
	const found = labels(list);
	assert.equal(found[0], '*');
	assert.deepEqual(labels(list, 'column'), ['id', 'name', 'Email', 'order']);
	includesAll(labels(list, 'alias'), ['u']);
	includesAll(labels(list, 'function'), [
		'COUNT',
		'COALESCE',
		'JSON_EXTRACT',
		'CONCAT',
		'LEFT',
		'IF',
		'NOW',
		'ROW_NUMBER',
		'CAST',
	]);
	assert.ok(found.indexOf('u') < found.indexOf('DISTINCT'));
	assert.ok(found.indexOf('DISTINCT') < found.indexOf('COUNT'));
	includesAll(labels(createDocument('select  from users', { schema, keywordCase: 'lower' }).suggest(7), 'function'), [
		'count',
		'json_extract',
		'left',
	]);
});

test('schema: a function has its class, and a version gets its own functions', () => {
	const functions = suggestAt('SELECT | FROM users', schema).suggestions.filter((suggestion) =>
		suggestion.kind === 'function'
	);
	const detailOf = (label: string) => functions.find((suggestion) => suggestion.label === label)?.detail;
	assert.equal(detailOf('COUNT'), 'aggregate function');
	assert.equal(detailOf('GROUP_CONCAT'), 'aggregate function');
	assert.equal(detailOf('AVG'), 'aggregate function');
	assert.equal(detailOf('ROW_NUMBER'), 'window function');
	assert.equal(detailOf('LOWER'), undefined);
	includesAll(labels(suggestAt('SELECT md|', undefined, { version: '8.0.46' }), 'function'), ['MD5']);
	includesNone(labels(suggestAt('SELECT md|'), 'function'), ['MD5']);
	includesAll(labels(suggestAt('SELECT vector_|'), 'function'), ['VECTOR_DIM']);
	includesNone(labels(suggestAt('SELECT vector_|', undefined, { version: '8.4.13' }), 'function'), ['VECTOR_DIM']);
});

test('schema: the column places of CREATE TABLE and ALTER TABLE get the columns of their table', () => {
	const users = ['id', 'name', 'Email', 'order'];
	const columns = (text: string): string[] => labels(suggestAt(text, schema), 'column');
	assert.deepEqual(columns('create table t (id int, name text, primary key (|))'), ['id', 'name']);
	assert.deepEqual(columns('create table t (id int, name text, unique key (|))'), ['id', 'name']);
	assert.deepEqual(columns('create table t (id int, name text, key k (id, |))'), ['id', 'name']);
	assert.deepEqual(columns('create table t (id int check (|), name text)'), ['id', 'name']);
	assert.deepEqual(columns('create table t (id int, name text, foreign key (|) references users (id))'), [
		'id',
		'name',
	]);
	assert.deepEqual(columns('create table t (uid int references users (|))'), users);
	assert.deepEqual(columns('create table t (uid int, foreign key (uid) references users (id, |))'), users);
	const check = suggestAt('create table t (id int, name text, check (|))', schema);
	assert.deepEqual(labels(check, 'column'), ['id', 'name']);
	includesAll(labels(check), ['NOT', 'CASE', 'COALESCE']);
	for (
		const command of [
			'rename column',
			'drop column',
			'drop',
			'change',
			'change column',
			'modify',
			'modify column',
			'alter column',
		]
	) {
		assert.deepEqual(columns(`alter table users ${command} |`), users, command);
	}
	includesAll(columns('alter table users add column x int after |'), users);
	assert.deepEqual(columns('alter table users rename column id to |'), []);
	assert.deepEqual(columns('alter table users add column |'), []);
	assert.deepEqual(columns('create index i on users (name, |)'), users);
	assert.deepEqual(relationNames(scopeAt('create table t as select id, | from users').relations), ['table:users']);
});

test('schema: a name gets backticks only where the server needs them', () => {
	const list = suggestAt('SELECT | FROM users u', schema);
	const insertOf = (label: string) => list.suggestions.find((suggestion) => suggestion.label === label)?.insertText;
	assert.equal(insertOf('Email'), undefined);
	assert.equal(insertOf('order'), '`order`');
	assert.equal(insertOf('name'), undefined);
	assert.equal(
		suggestAt('SELECT * FROM |', schema).suggestions.find((suggestion) => suggestion.label === 'Order Items')
			?.insertText,
		'`Order Items`',
	);
	assert.equal(
		suggestAt('SELECT * FROM |', schema).suggestions.find((suggestion) => suggestion.label === 'log')?.insertText,
		'audit.log',
	);
});

test('schema: after alias. only the columns of that relation, and after database. the relations of that database', () => {
	assert.deepEqual(labels(suggestAt('SELECT u.| FROM users u JOIN orders o ON o.user_id = u.id', schema)), [
		'id',
		'name',
		'Email',
		'order',
	]);
	assert.deepEqual(labels(suggestAt('SELECT * FROM users u JOIN orders o ON o.|', schema)), ['id', 'user_id', 'total']);
	assert.deepEqual(labels(suggestAt('SELECT * FROM audit.|', schema), 'relation'), ['log']);
	assert.deepEqual(labels(suggestAt('SELECT * FROM shop.us|', schema)), ['users']);
	assert.deepEqual(labels(suggestAt('SELECT shop.users.| FROM shop.users', schema)), ['id', 'name', 'Email', 'order']);
});

test('schema: a relation position gets the relations first, then the keywords and the databases', () => {
	const list = suggestAt('SELECT * FROM |', schema);
	includesAll(labels(list, 'relation'), ['users', 'orders', 'log', 'Order Items']);
	includesAll(labels(list, 'schema'), ['shop', 'audit']);
	assert.equal(list.suggestions[0].kind, 'relation');
	const cte = suggestAt('WITH recent AS (SELECT id FROM orders) SELECT * FROM |', schema);
	assert.deepEqual([cte.suggestions[0].label, cte.suggestions[0].kind], ['recent', 'cte']);
	assert.deepEqual(labels(suggestAt('USE |', schema)), ['shop', 'audit']);
});

test('schema: the case of names follows lower_case_table_names, and columns never compare with case', () => {
	assert.deepEqual(labels(suggestAt('SELECT U.| FROM Users u', schema)), ['id', 'name', 'Email', 'order']);
	assert.deepEqual(labels(suggestAt('SELECT | FROM USERS', schema), 'column'), ['id', 'name', 'Email', 'order']);
	assert.deepEqual(labels(suggestAt('create table Notes (Body text); select notes.| from notes')), ['Body']);
	assert.deepEqual(labels(suggestAt('create table notes (body text); select | from notes where BODY = 1'), 'column'), [
		'body',
	]);
});

test('schema: the prefix filters, and a match with the same case comes first', () => {
	const list = suggestAt('SELECT * FROM users WHERE na|me = 1', schema);
	assert.deepEqual(list.replace, { start: 26, end: 30 });
	assert.equal(list.suggestions[0].label, 'name');
	includesNone(labels(list), ['id', 'Email', 'NATURAL']);
	assert.equal(labels(suggestAt('SELECT E| FROM users', schema))[0], 'Email');
});

test('schema: a place that takes only a column name gets only columns', () => {
	for (
		const text of [
			'INSERT INTO users (|) VALUES (1)',
			'INSERT INTO users (id, |) VALUES (1)',
			'UPDATE users SET |',
			'UPDATE users SET id = 1, |',
			'SELECT * FROM users JOIN orders USING (|)',
			'INSERT INTO users (id) VALUES (1) ON DUPLICATE KEY UPDATE |',
		]
	) {
		const list = suggestAt(text, schema);
		assert.ok(labels(list, 'column').length > 0, text);
		assert.deepEqual(
			list.suggestions.filter((suggestion) => suggestion.kind !== 'column' && suggestion.kind !== 'keyword').map((
				suggestion,
			) => suggestion.label),
			[],
			text,
		);
	}
	assert.deepEqual(
		suggestAt('SELECT * FROM users JOIN orders USING (|)', schema).suggestions.map((suggestion) =>
			suggestion.insertText ?? suggestion.label
		),
		['id'],
	);
	for (
		const text of [
			'CREATE TABLE t (a INT, PRIMARY KEY (|))',
			'CREATE TABLE t (a INT, UNIQUE (|))',
			'CREATE TABLE t (a INT REFERENCES users (|))',
			'WITH x(|) AS (SELECT 1) SELECT 1',
		]
	) {
		assert.deepEqual(labels(suggestAt(text, schema), 'function'), [], text);
	}
});

test('columns: before FROM, the columns of all relations, each with its relation', () => {
	const list = suggestAt('SELECT |', schema);
	const id = list.suggestions.find((suggestion) =>
		suggestion.kind === 'column' && suggestion.insertText === 'users.id'
	);
	assert.equal(id?.detail, 'int, in users');
});

test('ambiguous columns: a name of two relations gives one qualified entry per relation, and USING keeps one', () => {
	const ids = suggestAt('select | from users u join orders o on o.user_id = u.id', schema).suggestions.filter((
		suggestion,
	) => suggestion.label === 'id');
	assert.deepEqual(
		ids.map((suggestion) => [suggestion.insertText, suggestion.detail]),
		[
			['u.id', 'int, in u'],
			['o.id', 'in o'],
		],
	);
	assert.equal(
		suggestAt('select | from users join orders using (id)', schema).suggestions.filter((suggestion) =>
			suggestion.label === 'id'
		).length,
		1,
	);
});

// Join conditions

test('join: ON offers the condition of a foreign key first, in both directions', () => {
	assert.deepEqual(suggestAt('select * from users u join orders o on |', schema).suggestions[0], {
		kind: 'join',
		label: 'o.user_id = u.id',
		detail: 'foreign key',
		origin: 'schema',
		foreignKey: {
			from: { relation: { name: 'orders', schema: 'shop' }, alias: 'o', columns: ['user_id'] },
			references: { relation: { name: 'users', schema: 'shop' }, alias: 'u', columns: ['id'] },
		},
	});
	assert.equal(
		suggestAt('select * from orders join users on |', schema).suggestions[0].label,
		'orders.user_id = users.id',
	);
	assert.equal(
		suggestAt('with o as (select * from orders) select * from users u join o on |', schema).suggestions[0].label,
		'o.user_id = u.id',
	);
	assert.equal(
		suggestAt('select * from users u join audit.log l join orders o on |', schema).suggestions[0].label,
		'o.user_id = u.id',
	);
	assert.equal(labels(suggestAt('select * from users u join orders o on o.id = |', schema), 'join').length, 0);
});

test('relations: after JOIN, the relations that a foreign key links to the query come first', () => {
	const list = suggestAt('select * from users u join |', schema);
	assert.equal(list.suggestions[0].label, 'orders');
	assert.equal(list.suggestions[0].detail, 'related table in shop');
});

// Keywords

test('keywords: the common statement keywords come first, with their phrases', () => {
	assert.deepEqual(labels(suggestAt('|')).slice(0, 5), ['SELECT', 'INSERT INTO', 'INSERT', 'UPDATE', 'DELETE']);
	assert.deepEqual(labels(suggestAt('sa|')), ['SAVEPOINT']);
	assert.deepEqual(labels(suggestAt('select * from users ord|'), 'keyword'), ['ORDER BY']);
	assert.deepEqual(labels(suggestAt('select * from users ord| by name'), 'keyword'), ['ORDER']);
	includesAll(labels(suggestAt('create table |'), 'keyword'), ['IF NOT EXISTS']);
	includesAll(labels(suggestAt('select * from users |'), 'keyword'), [
		'LEFT JOIN',
		'INNER JOIN',
		'CROSS JOIN',
		'NATURAL JOIN',
		'GROUP BY',
		'ORDER BY',
		'STRAIGHT_JOIN',
		'USE INDEX',
		'FORCE INDEX',
		'IGNORE INDEX',
	]);
	includesAll(labels(suggestAt('select * from users where a |'), 'keyword'), [
		'IS NULL',
		'IS NOT NULL',
		'NOT IN',
		'LIKE',
		'REGEXP',
		'BETWEEN',
		'SOUNDS LIKE',
		'MEMBER',
	]);
	includesAll(labels(suggestAt('insert into users (id) values (1) |'), 'keyword'), ['ON DUPLICATE KEY UPDATE', 'AS']);
});

test('keywords: lower case with the option, and the case that the person types', () => {
	const document = createDocument('select * from users ord', { keywordCase: 'lower' });
	assert.deepEqual(labels(document.suggest(23), 'keyword'), ['order by']);
	document.setKeywordCase('typed');
	assert.deepEqual(labels(document.suggest(23), 'keyword'), ['order by']);
});

// Quoted names

test('quoted prefix: the replace range starts at the backtick, and the names keep it', () => {
	const [source, offset] = cursor('select * from `Ord|');
	const list = createDocument(source, { schema }).suggest(offset);
	assert.deepEqual(list.replace, { start: 14, end: source.length });
	assert.deepEqual(
		list.suggestions.map((suggestion) => [suggestion.label, suggestion.insertText]),
		[
			['Order Items', '`Order Items`'],
			['orders', '`orders`'],
		],
	);
	assert.deepEqual(labels(suggestAt('select * from users where `Em|', schema)), ['Email']);
	assert.deepEqual(suggestAt('select `|').suggestions.filter((suggestion) => suggestion.kind === 'keyword'), []);
	for (const written of ['`users`', 'users', 'USERS']) {
		assert.deepEqual(
			labels(suggestAt(`select u.| from ${written} u`, schema)),
			['id', 'name', 'Email', 'order'],
			written,
		);
		assert.deepEqual(
			labels(suggestAt(`insert into ${written} (|`, schema), 'column'),
			['id', 'name', 'Email', 'order'],
			written,
		);
	}
	assert.deepEqual(suggestAt('select * from `Ord|er Items`', schema).replace, { start: 14, end: 27 });
	// With ANSI_QUOTES a double quote opens a name, and without it a string.
	assert.deepEqual(labels(suggestAt('select * from "Ord|', schema, { sqlMode: 'ANSI_QUOTES' })), [
		'Order Items',
		'orders',
	]);
	assert.deepEqual(suggestAt('select * from users where name = "Ord|', schema).suggestions, []);
});

// Document knowledge

test('document: CREATE TABLE, ALTER TABLE, the writes and a broken statement give columns elsewhere in the text', () => {
	const column = (text: string) => labels(suggestAt(text), 'column');
	assert.deepEqual(column('create table notes (id int primary key, body text); select | from notes'), ['id', 'body']);
	assert.deepEqual(column('select | from notes; create table notes (id int, body text)'), ['id', 'body']);
	assert.deepEqual(
		column(
			'create table notes (id int, body text); alter table notes add column title text, rename column body to text; select | from notes',
		),
		['id', 'text', 'title'],
	);
	assert.deepEqual(
		column(
			'create table notes (id int, body text); alter table notes drop column body, change id key_id bigint; select | from notes',
		),
		['key_id'],
	);
	assert.deepEqual(column('create table notes (id int, body text,); select | from notes'), ['id', 'body']);
	assert.deepEqual(
		column(
			'insert into notes (id, title) values (1, 2) on duplicate key update body = 1; update notes set at = 1; select | from notes',
		),
		['id', 'title', 'body', 'at'],
	);
	assert.deepEqual(column('insert into notes set id = 1; select | from notes'), ['id']);
	assert.deepEqual(
		column('update notes n join tags t on t.id = n.tag_id set n.title = 1, t.label = 2; select | from tags'),
		['id', 'label'],
	);
	assert.deepEqual(
		column('delete n from notes n join tags t on t.id = n.tag_id where n.body is null; select | from notes'),
		['tag_id', 'body'],
	);
	assert.deepEqual(column('select n.title from notes n where n.id > 1; select | from notes'), ['title', 'id']);
	assert.equal(
		suggestAt('create table notes (id int, body text); select | from notes').suggestions.find((suggestion) =>
			suggestion.label === 'id'
		)?.detail,
		'int, defined in this text',
	);
});

test('document: the word being typed does not suggest itself', () => {
	assert.deepEqual(labels(suggestAt('select nam| from notes'), 'column'), []);
});

test('document: a table and a view of the text get a definition detail, and a dropped or renamed one is gone', () => {
	const list = suggestAt('create table notes (id int); create view recent as select id from notes; select * from |');
	assert.deepEqual(
		list.suggestions.filter((suggestion) => suggestion.kind === 'relation').map((
			suggestion,
		) => [suggestion.label, suggestion.detail]),
		[
			['notes', 'table, defined in this text'],
			['recent', 'view, defined in this text'],
		],
	);
	assert.deepEqual(labels(suggestAt('create table notes (id int); drop table notes; select * from |'), 'relation'), []);
	assert.deepEqual(
		labels(suggestAt('create table notes (id int); rename table notes to memos; select * from |'), 'relation'),
		['memos'],
	);
	assert.deepEqual(
		labels(suggestAt('create table notes (id int); alter table notes rename to memos; select * from |'), 'relation'),
		['memos'],
	);
});

test('document: name problems read every statement, and a statement that the reader cannot read stops the proof', () => {
	const described: SchemaDescription = {
		schemas: [{ name: 'shop', relations: [{ name: 't', kind: 'table', columns: [{ name: 'a' }] }] }],
		searchPath: ['shop'],
	};
	const problems = (text: string) =>
		createDocument(text, { schema: described }).nameProblems().map((problem) => problem.message);
	assert.deepEqual(problems('select b from t'), ["Unknown column 'b' in 'field list'"]);
	assert.deepEqual(problems('alter table t add column b int; select b from t'), []);
	assert.deepEqual(problems('insert into t (a) values (1) on duplicate key update a = 2; select b from t'), [
		"Unknown column 'b' in 'field list'",
	]);
	assert.deepEqual(problems('update t set a = 1; delete from t where a = 1; select b from t'), [
		"Unknown column 'b' in 'field list'",
	]);
});

// The parts of MySQL

test('options: engines, character sets and collations after their options', () => {
	for (
		const text of ['CREATE TABLE t (a INT) ENGINE = |', 'CREATE TABLE t (a INT) ENGINE |', 'ALTER TABLE t ENGINE=|']
	) includesAll(labels(suggestAt(text)), ['InnoDB', 'MyISAM', 'MEMORY']);
	for (
		const text of [
			'CREATE TABLE t (a INT) DEFAULT CHARSET = |',
			'CREATE TABLE t (a VARCHAR(10) CHARACTER SET |)',
			'SET NAMES |',
			'SELECT CONVERT(a USING |) FROM t',
			'CREATE DATABASE d CHARACTER SET |',
		]
	) {
		includesAll(labels(suggestAt(text)), ['utf8mb4', 'latin1', 'ascii']);
	}
	for (
		const text of [
			'CREATE TABLE t (a INT) COLLATE = |',
			'SELECT a COLLATE | FROM t',
			'CREATE TABLE t (a TEXT COLLATE |)',
		]
	) includesAll(labels(suggestAt(text)), ['utf8mb4_0900_ai_ci', 'utf8mb4_bin']);
	assert.deepEqual(labels(suggestAt('CREATE TABLE t (a INT) ENGINE = Inno|')), ['InnoDB']);
});

test('types: the type names and the column attributes of CREATE TABLE', () => {
	includesAll(labels(suggestAt('CREATE TABLE t (a |'), 'type'), [
		'INT',
		'VARCHAR',
		'DECIMAL',
		'DATETIME',
		'JSON',
		'ENUM',
		'VECTOR',
	]);
	includesNone(labels(suggestAt('CREATE TABLE t (a |'), 'keyword'), ['INT', 'VARCHAR']);
	assert.deepEqual(labels(suggestAt('CREATE TABLE t (a VARCH|'), 'type'), ['VARCHAR', 'VARCHARACTER']);
	includesAll(labels(suggestAt('SELECT CAST(a AS |'), 'type'), [
		'SIGNED',
		'UNSIGNED',
		'CHAR',
		'DATE',
		'DECIMAL',
		'JSON',
	]);
	includesAll(labels(suggestAt('CREATE TABLE t (a INT |'), 'keyword'), [
		'NOT NULL',
		'NULL',
		'DEFAULT',
		'AUTO_INCREMENT',
		'PRIMARY KEY',
		'UNIQUE',
		'COMMENT',
		'UNSIGNED',
		'REFERENCES',
		'CHECK',
		'GENERATED ALWAYS',
		'INVISIBLE',
	]);
});

test('variables: the user variables that the text sets, and the system variables with GLOBAL and SESSION', () => {
	const text = 'SET @total = 1, @`odd name` := 2; SELECT a INTO @picked FROM t; ';
	assert.deepEqual(labels(suggestAt(`${text}SELECT @|`), 'variable'), ['@total', '@`odd name`', '@picked']);
	assert.deepEqual(labels(suggestAt(`${text}SELECT @to|`), 'variable'), ['@total']);
	assert.deepEqual(labels(suggestAt('SET @fresh| = 1'), 'variable'), []);
	const hidden =
		"SELECT 'set @quoted = 1'; -- SET @commented = 2\n/* SELECT 1 INTO @blocked */ /*!80000 SET @versioned = 3 */; ";
	assert.deepEqual(labels(suggestAt(`${hidden}SELECT @|`), 'variable'), ['@versioned']);
	includesAll(labels(suggestAt('SELECT @@|'), 'variable'), ['autocommit', 'sql_mode', 'max_connections', 'version']);
	includesAll(labels(suggestAt('SELECT @@global.|'), 'variable'), ['max_connections', 'sql_mode']);
	includesNone(labels(suggestAt('SELECT @@session.|'), 'variable'), ['max_connections']);
	includesNone(labels(suggestAt('SELECT @@global.|'), 'variable'), ['insert_id']);
	assert.deepEqual(syntaxAt('SET |').positions, ['variable']);
	includesAll(labels(suggestAt('SET |')), ['autocommit', 'sql_mode', 'GLOBAL', 'SESSION', 'NAMES', 'TRANSACTION']);
	includesNone(labels(suggestAt('SET |'), 'variable'), ['max_connections']);
	includesAll(labels(suggestAt('SET GLOBAL |'), 'variable'), ['max_connections']);
	includesAll(labels(suggestAt('SET SESSION sql_mode = |')), ['DEFAULT']);
	assert.deepEqual(labels(suggestAt('SELECT * FROM t WHERE a = @@max_conn|'), 'variable'), [
		'max_connect_errors',
		'max_connections',
	]);
});

test('show: the forms of SHOW and the words that each form takes', () => {
	includesAll(labels(suggestAt('SHOW |'), 'keyword'), [
		'TABLES',
		'DATABASES',
		'COLUMNS',
		'CREATE',
		'VARIABLES',
		'STATUS',
		'PROCESSLIST',
		'GRANTS',
		'INDEX',
		'FULL',
		'GLOBAL',
	]);
	assert.deepEqual(labels(suggestAt('SHOW GLOBAL |'), 'keyword'), ['STATUS', 'VARIABLES']);
	includesAll(labels(suggestAt('SHOW FULL |'), 'keyword'), ['TABLES', 'COLUMNS', 'PROCESSLIST']);
	includesNone(labels(suggestAt('SHOW FULL |'), 'keyword'), ['STATUS', 'DATABASES']);
	assert.deepEqual(labels(suggestAt('SHOW TABLES FROM |', schema)), ['shop', 'audit']);
	assert.deepEqual(labels(suggestAt('SHOW COLUMNS FROM |', schema), 'relation'), [
		'users',
		'orders',
		'log',
		'Order Items',
	]);
	includesAll(labels(suggestAt('SHOW CREATE |'), 'keyword'), [
		'TABLE',
		'VIEW',
		'PROCEDURE',
		'FUNCTION',
		'TRIGGER',
		'EVENT',
		'DATABASE',
		'USER',
	]);
});

test('grant: the privileges, also those that are no reserved words, and the objects', () => {
	const privileges = labels(suggestAt('GRANT |'), 'keyword');
	includesAll(privileges, [
		'SELECT',
		'INSERT',
		'ALL PRIVILEGES',
		'ALTER ROUTINE',
		'CREATE TEMPORARY TABLES',
		'SUPER',
		'RELOAD',
		'PROCESS',
		'REPLICATION CLIENT',
		'SYSTEM_VARIABLES_ADMIN',
	]);
	includesAll(labels(suggestAt('GRANT SELECT, |'), 'keyword'), ['INSERT', 'SUPER']);
	includesAll(labels(suggestAt('GRANT SELECT ON |', schema)), ['users', 'shop']);
	includesNone(labels(suggestAt('GRANT SELECT ON t TO |'), 'keyword'), ['SUPER', 'RELOAD']);
});

test('programs: the parameters, the variables, the cursors and the labels of a body', () => {
	const procedure =
		'CREATE PROCEDURE p (IN amount INT, OUT result INT) outer_block: BEGIN DECLARE total, counter INT DEFAULT 0; DECLARE c CURSOR FOR SELECT id FROM users; ';
	const variables = (text: string) => labels(suggestAt(`${procedure}${text} END`, schema), 'variable');
	assert.deepEqual(variables('SET total = |;'), ['total', 'counter', 'amount', 'result']);
	assert.deepEqual(syntaxAt(`${procedure}SET |; END`).positions, ['variable']);
	includesAll(labels(suggestAt(`${procedure}SET |; END`)), ['total', 'counter', 'amount', 'result', 'autocommit']);
	includesAll(variables('SELECT id INTO |  FROM users;'), ['total', 'counter']);
	includesAll(variables('SELECT * FROM users WHERE id = |;'), ['total', 'amount']);
	includesAll(labels(suggestAt(`${procedure}SELECT * FROM users WHERE id = |; END`, schema), 'column'), ['id', 'name']);
	assert.deepEqual(labels(suggestAt(`${procedure}OPEN |; END`), 'cursor'), ['c']);
	assert.deepEqual(labels(suggestAt(`${procedure}FETCH c INTO |; END`), 'variable'), [
		'total',
		'counter',
		'amount',
		'result',
	]);
	assert.deepEqual(labels(suggestAt(`${procedure}inner_loop: LOOP LEAVE |; END LOOP; END`), 'label'), [
		'inner_loop',
		'outer_block',
	]);
	// A variable that the body declares after the cursor is not visible yet.
	assert.deepEqual(
		labels(suggestAt('CREATE PROCEDURE p () BEGIN SET |; DECLARE late INT; END'), 'variable').filter((name) =>
			name === 'late'
		),
		[],
	);
	assert.deepEqual(labels(suggestAt('CREATE FUNCTION f (x INT) RETURNS INT RETURN x + |'), 'variable'), ['x']);
	assert.deepEqual(labels(suggestAt('SELECT | FROM users', schema), 'variable'), []);
});

test('programs: an incomplete body and a DELIMITER script still get suggestions', () => {
	includesAll(labels(suggestAt('CREATE PROCEDURE p (IN amount INT) BEGIN SELECT * FROM users WHERE id = |', schema)), [
		'id',
		'amount',
	]);
	includesAll(labels(suggestAt('CREATE PROCEDURE p () BEGIN IF 1 THEN SELECT * FROM |', schema), 'relation'), [
		'users',
	]);
	const script =
		'DELIMITER //\nCREATE PROCEDURE p (IN amount INT)\nBEGIN\n  SELECT * FROM users u WHERE u.| = amount;\n  SELECT 1;\nEND//\nDELIMITER ;\nSELECT 1;';
	assert.deepEqual(labels(suggestAt(script, schema)), ['id', 'name', 'Email', 'order']);
	includesAll(labels(suggestAt('DELIMITER //\nSELECT * FROM |//\n', schema), 'relation'), ['users']);
});

test('routines: CALL offers the procedures of the text, and a body teaches no column', () => {
	includesAll(
		labels(suggestAt('create procedure add_user (in n int) insert into users (id) values (n); call |'), 'function'),
		['add_user'],
	);
	for (
		const text of [
			'create procedure add_user () select 1; call |',
			'create procedure add_user () select 1; call a|',
			'drop function |',
		]
	) {
		includesNone(labels(suggestAt(text), 'function'), ['CONCAT', 'concat', 'NOW', 'now', 'ABS', 'abs']);
	}
	assert.deepEqual(
		labels(suggestAt('create procedure p () select amount from notes; select | from notes'), 'column'),
		[],
	);
});

test('functions: the native functions of every version are offered, also those without a help topic', () => {
	includesAll(labels(suggestAt('SELECT ext|'), 'function'), ['EXTRACTVALUE', 'EXTRACT']);
	includesAll(labels(suggestAt('SELECT json_merge|'), 'function'), ['JSON_MERGE_PATCH', 'JSON_MERGE_PRESERVE']);
});

test('programs: the statements of a body get the rules of their own kind', () => {
	const body = 'CREATE PROCEDURE p () BEGIN ';
	assert.deepEqual(syntaxAt(`${body}ALTER TABLE users DROP COLUMN |`).positions, ['column']);
	assert.deepEqual(syntaxAt(`${body}CREATE TABLE |`).positions, ['name']);
	assert.deepEqual(syntaxAt(`${body}ROLLBACK TO |`).positions, ['savepoint']);
	assert.deepEqual(syntaxAt(`${body}CALL |`).positions, ['routine']);
	includesAll(labels(suggestAt(`${body}DROP TABLE |`), 'keyword'), ['IF EXISTS']);
	assert.deepEqual(labels(suggestAt(`${body}SHOW GLOBAL |`), 'keyword'), ['STATUS', 'VARIABLES']);
	includesNone(syntaxAt(`${body}SELECT 1; INSERT LOW_PRIORITY |`).keywords, ['DELAYED', 'LOW_PRIORITY']);
	includesAll(labels(suggestAt(`${body}GRANT |`), 'keyword'), ['SUPER', 'ALL PRIVILEGES']);
});

test('scope: NEW and OLD take the spelling of the body, also when table names compare with case', () => {
	assert.deepEqual(
		labels(
			suggestAt('CREATE TRIGGER tr BEFORE INSERT ON users FOR EACH ROW SET new.|', schema, { lowerCaseTableNames: 0 }),
		),
		['id', 'name', 'Email', 'order'],
	);
	assert.deepEqual(labels(suggestAt('SELECT U.| FROM users U', schema, { lowerCaseTableNames: 0 })), [
		'id',
		'name',
		'Email',
		'order',
	]);
	assert.deepEqual(labels(suggestAt('SELECT u.| FROM users U', schema, { lowerCaseTableNames: 0 })), []);
});

test('scope: a table of the schema in another case is no table when table names compare with case', () => {
	assert.deepEqual(labels(suggestAt('SELECT Users.| FROM Users', schema, { lowerCaseTableNames: 0 })), []);
	assert.deepEqual(labels(suggestAt('SELECT Users.| FROM Users', schema)), ['id', 'name', 'Email', 'order']);
	const described: SchemaDescription = {
		schemas: [{ name: 'shop', relations: [] }, {
			name: 'information_schema',
			relations: [{ name: 'TABLES', kind: 'view', columns: [{ name: 'TABLE_NAME' }] }],
		}],
		searchPath: ['shop'],
	};
	assert.deepEqual(
		labels(suggestAt('SELECT t.| FROM Information_Schema.tables t', described, { lowerCaseTableNames: 0 })),
		['TABLE_NAME'],
	);
});

test('session names: prepared statements and savepoints of the text', () => {
	assert.deepEqual(labels(suggestAt("PREPARE stmt FROM 'select 1'; EXECUTE |"), 'preparedStatement'), ['stmt']);
	assert.deepEqual(
		labels(suggestAt("PREPARE stmt FROM 'select 1'; DEALLOCATE PREPARE stmt; EXECUTE |"), 'preparedStatement'),
		[],
	);
	assert.deepEqual(labels(suggestAt('SAVEPOINT before_load; ROLLBACK TO |'), 'savepoint'), ['before_load']);
});

test('document: setSchema reads information_schema by the rules of lower_case_table_names, as createDocument does', () => {
	const described: SchemaDescription = {
		schemas: [{ name: 'shop', relations: [] }, {
			name: 'information_schema',
			relations: [{ name: 'TABLES', kind: 'view', columns: [{ name: 'TABLE_NAME' }] }],
		}],
		searchPath: ['shop'],
	};
	const document = createDocument('select * from information_schema.tables', { lowerCaseTableNames: 0 });
	document.setSchema(described);
	assert.deepEqual(
		document.nameProblems(),
		createDocument('select * from information_schema.tables', { lowerCaseTableNames: 0, schema: described })
			.nameProblems(),
	);
	assert.deepEqual(document.nameProblems(), []);
});

test('document: the schema of a document is the description that the caller gave, for each value of lower_case_table_names', () => {
	const described: SchemaDescription = {
		schemas: [{ name: 'shop', relations: [] }, { name: 'information_schema', relations: [] }],
		searchPath: ['shop'],
	};
	for (const lowerCaseTableNames of [0, 1, 2] as const) {
		const document = createDocument('select 1', { schema: described, lowerCaseTableNames });
		assert.equal(document.schema, described);
		const other: SchemaDescription = { ...described };
		document.setSchema(other);
		assert.equal(document.schema, other);
	}
});

test('CREATE DATABASE makes a schema, and DROP DATABASE drops it', () => {
	assert.deepEqual(
		labels(suggestAt('CREATE DATABASE shop; SELECT * FROM |'), 'schema').filter((name) => name === 'shop'),
		['shop'],
	);
	assert.deepEqual(
		labels(suggestAt('CREATE DATABASE shop; DROP DATABASE shop; SELECT * FROM |'), 'schema').filter((name) =>
			name === 'shop'
		),
		[],
	);
});

test('a procedure of the text is offered after CALL and is no function in an expression', () => {
	assert.deepEqual(
		labels(suggestAt('CREATE PROCEDURE p() BEGIN SELECT | FROM users; END', schema), 'function').filter((name) =>
			name === 'p'
		),
		[],
	);
	assert.deepEqual(
		labels(suggestAt('CREATE PROCEDURE p() SELECT 1; SELECT |', schema), 'function').filter((name) => name === 'p'),
		[],
	);
	assert.deepEqual(
		labels(suggestAt('CREATE PROCEDURE p() SELECT 1; CALL |', schema), 'function').filter((name) => name === 'p'),
		['p'],
	);
	assert.deepEqual(
		labels(suggestAt('CREATE FUNCTION f() RETURNS INT RETURN 1; SELECT |', schema), 'function').filter((name) =>
			name === 'f'
		),
		['f'],
	);
});

test('USING offers the columns that both sides of the join have', () => {
	assert.deepEqual(labels(suggestAt('SELECT * FROM users JOIN orders USING (|)', schema), 'column'), ['id']);
	assert.deepEqual(labels(suggestAt('SELECT * FROM users u JOIN orders o USING (|)', schema), 'column'), ['id']);
});
