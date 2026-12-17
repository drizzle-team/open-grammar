import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type SchemaDescription, type ScopeRelation, type SuggestionList } from '../../dialects/sqlite/src/index.ts';
import { createDocument as createLibsqlDocument } from '../../dialects/libsql/src/index.ts';
import { openDatabase } from './conformance/database.ts';

/** Splits a text with one "|" into the source and the cursor offset. */
function cursor(text: string): [string, number] {
	const offset = text.indexOf('|');
	assert.ok(offset >= 0, 'The text has no cursor');
	return [text.slice(0, offset) + text.slice(offset + 1), offset];
}

const schema: SchemaDescription = {
	schemas: [
		{
			name: 'main',
			relations: [
				{ name: 'users', kind: 'table', columns: [{ name: 'id', type: 'INTEGER', isPrimaryKey: true }, { name: 'name', type: 'TEXT' }, { name: 'Email', type: 'TEXT' }, { name: 'order', type: 'TEXT' }] },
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
};

const syntaxAt = (text: string) => createDocument(cursor(text)[0]).syntaxAt(cursor(text)[1]);
const scopeAt = (text: string) => createDocument(cursor(text)[0]).scopeAt(cursor(text)[1]);
const suggestAt = (text: string, description?: SchemaDescription) => createDocument(cursor(text)[0], { schema: description }).suggest(cursor(text)[1]);

function labels(list: SuggestionList, kind?: string): string[] {
	return list.suggestions.filter((suggestion) => kind === undefined || suggestion.kind === kind).map((suggestion) => suggestion.label);
}

function relationNames(relations: readonly ScopeRelation[]): string[] {
	return relations.map((relation) => `${relation.kind}:${relation.alias ?? relation.name ?? ''}`);
}

function includesAll(found: readonly string[], expected: readonly string[]): void {
	for (const item of expected) assert.ok(found.includes(item), `${item} is missing from ${JSON.stringify(found.slice(0, 40))}`);
}

function includesNone(found: readonly string[], unexpected: readonly string[]): void {
	for (const item of unexpected) assert.ok(!found.includes(item), `${item} must not be in ${JSON.stringify(found.slice(0, 40))}`);
}

// Grammar

test('syntax: the select list is a column and a function position with the keywords of real constructs', () => {
	const result = syntaxAt('SELECT | FROM users u');
	includesAll(result.positions, ['column', 'function']);
	includesAll(result.keywords, ['DISTINCT', 'CASE', 'NOT', 'NULL', 'EXISTS', 'CAST', 'CURRENT_TIMESTAMP']);
	// A keyword with a fallback to a name, and a join word, are names in an expression.
	includesNone(result.keywords, ['ABORT', 'REPLACE', 'KEY', 'LEFT', 'INDEXED', 'SELECT', 'INSERT']);
});

test('syntax: FROM, JOIN, DELETE FROM, INSERT INTO and x IN are relation positions without keywords that are names', () => {
	for (const text of ['SELECT * FROM |', 'SELECT * FROM users u JOIN |', 'SELECT * FROM users, |', 'DELETE FROM |', 'INSERT INTO |', 'UPDATE |', 'SELECT * FROM t WHERE a IN |', 'CREATE INDEX i ON |', 'DROP TABLE |']) {
		const result = syntaxAt(text);
		assert.deepEqual(result.positions, ['relation'], text);
		includesNone(result.keywords, ['ABORT', 'LEFT', 'INDEXED', 'KEY']);
	}
});

test('syntax: ON of a join is a column position, and DROP INDEX and DROP TRIGGER take a plain name', () => {
	assert.deepEqual(syntaxAt('SELECT * FROM a JOIN b ON |').positions, ['column', 'function']);
	assert.deepEqual(syntaxAt('DROP INDEX |').positions, ['name']);
	assert.deepEqual(syntaxAt('DROP TRIGGER IF EXISTS |').positions, ['name']);
	assert.deepEqual(syntaxAt('DROP VIEW |').positions, ['relation']);
});

test('syntax: after schema. the position is a relation, and after alias. a column', () => {
	assert.deepEqual(syntaxAt('SELECT * FROM main.|').qualifier, ['main']);
	assert.deepEqual(syntaxAt('SELECT * FROM main.|').positions, ['relation']);
	const result = syntaxAt('SELECT u.| FROM users u');
	assert.deepEqual(result.qualifier, ['u']);
	includesAll(result.positions, ['column']);
	assert.deepEqual(result.keywords, []);
	assert.deepEqual(syntaxAt('SELECT main.users.| FROM main.users').qualifier, ['main', 'users']);
	assert.deepEqual(syntaxAt('SELECT [Main].`Users`.na| FROM t').qualifier, ['Main', 'Users']);
});

test('syntax: SET of UPDATE and the column list of INSERT are column positions', () => {
	assert.deepEqual(syntaxAt('UPDATE users SET |').positions, ['column']);
	assert.deepEqual(syntaxAt('UPDATE users SET a = 1, |').positions, ['column']);
	assert.deepEqual(syntaxAt('INSERT INTO users (|').positions, ['column']);
	assert.deepEqual(syntaxAt('INSERT INTO users (a, |').positions, ['column']);
});

test('syntax: a column definition and a cast want a type', () => {
	assert.deepEqual(syntaxAt('CREATE TABLE t (a |').positions, ['type']);
	includesAll(syntaxAt('SELECT CAST(a AS |').positions, ['type']);
});

test('syntax: after a FROM item the clause and join keywords follow', () => {
	const keywords = syntaxAt('SELECT * FROM users |').keywords;
	includesAll(keywords, ['WHERE', 'JOIN', 'LEFT', 'NATURAL', 'CROSS', 'INDEXED', 'ORDER', 'AS']);
	includesNone(keywords, ['ABORT', 'KEY']);
	includesAll(syntaxAt('SELECT * FROM users u JOIN orders o |').keywords, ['ON', 'USING']);
});

test('syntax: the conflict actions of INSERT OR and ON CONFLICT', () => {
	includesAll(syntaxAt('INSERT OR |').keywords, ['ABORT', 'FAIL', 'IGNORE', 'REPLACE', 'ROLLBACK']);
	includesAll(syntaxAt('CREATE TABLE t (a UNIQUE ON CONFLICT |').keywords, ['ABORT', 'FAIL', 'IGNORE', 'REPLACE', 'ROLLBACK']);
});

test('syntax: OVER and FILTER as the last word before the cursor', () => {
	includesAll(syntaxAt('SELECT count(*) OVER |').positions, ['name']);
	includesAll(syntaxAt('SELECT count(*) OVER (|').keywords, ['PARTITION', 'ORDER', 'RANGE', 'ROWS', 'GROUPS']);
	includesAll(syntaxAt('SELECT count(*) FILTER (|').keywords, ['WHERE']);
	includesAll(syntaxAt('SELECT a AS over FROM t |').keywords, ['WHERE']);
});

test('syntax: the second statement of a text starts fresh, and a broken part still gets a result', () => {
	includesAll(syntaxAt('SELECT 1; SELECT * FROM |').positions, ['relation']);
	includesAll(syntaxAt('SELECT 1; |').keywords, ['SELECT', 'INSERT', 'CREATE', 'PRAGMA']);
	includesAll(syntaxAt('SELECT a, , | FROM t').positions, ['column']);
});

test('syntax: no suggestion inside a string or a comment', () => {
	for (const text of ["SELECT * FROM t WHERE a = 'x|y'", "SELECT * FROM t WHERE a = 'x|", 'SELECT 1 -- a |', 'SELECT 1 /* a | */', 'SELECT 1 /* a |', "SELECT 'a|b'"]) {
		assert.deepEqual(suggestAt(text, schema).suggestions, [], text);
	}
	includesAll(labels(suggestAt("SELECT * FROM t WHERE a = 'x' |", schema)), ['AND']);
	includesAll(labels(suggestAt('SELECT 1 /* a */ |', schema)), ['FROM']);
});

test('syntax: the expected set holds the source token kinds, also a keyword that the grammar takes as a name', () => {
	const document = createDocument('select a from');
	assert.deepEqual(document.errors.map((error) => [error.message, error.start]), [['incomplete input', 13]]);
	const expected = document.expectedAt(13);
	includesAll(expected, ['ID', 'STRING', 'LP', 'JOIN_KW', 'INDEXED', 'KEY', 'REPLACE']);
	includesNone(expected, ['SELECT', 'WHERE', 'ANY']);
});

// Statement scope

test('scope: the select list before FROM sees the FROM clause', () => {
	const result = scopeAt('SELECT | FROM users u');
	assert.deepEqual(result.relations, [{ kind: 'table', name: 'users', alias: 'u', start: 13, end: 20, nameRange: { start: 13, end: 18 } }]);
});

test('scope: a join gives both relations, and a CTE its columns', () => {
	assert.deepEqual(relationNames(scopeAt('SELECT u.| FROM users u JOIN orders o ON o.user_id = u.id').relations), ['table:u', 'table:o']);
	const text = 'WITH recent AS (SELECT id, total FROM orders) SELECT r.| FROM recent r';
	assert.deepEqual(scopeAt(text).relations, [{ kind: 'cte', name: 'recent', alias: 'r', columns: ['id', 'total'], start: 61, end: 69, nameRange: { start: 61, end: 67 } }]);
	assert.deepEqual(labels(suggestAt(text)), ['id', 'total']);
});

test('scope: a star in a CTE or a subquery gives the columns of its relations', () => {
	const columns = (text: string): string[] => labels(suggestAt(text, schema), 'column');
	const orders = ['id', 'user_id', 'total'];
	assert.deepEqual(columns('with recent as (select * from orders) select 1 from recent r join users u on u.id = r.|'), orders);
	assert.deepEqual(columns('select r.| from (select * from orders) r'), orders);
	assert.deepEqual(columns('with r as (select *, total * 2 as twice from orders) select r.| from r'), [...orders, 'twice']);
	assert.deepEqual(columns('with r as (select o.*, u.name from users u join orders o on o.user_id = u.id) select r.| from r'), [...orders, 'name']);
	assert.deepEqual(columns('with a as (select * from orders), b as (select * from a) select b.| from b'), orders);
	assert.deepEqual(columns('with r (x, y, z) as (select * from orders) select r.| from r'), ['x', 'y', 'z']);
	assert.deepEqual(columns('create table notes (id integer, body text); with r as (select * from notes) select r.| from r'), ['id', 'body']);
	assert.deepEqual(columns('select v.| from (values (1, 2)) v'), ['column1', 'column2']);
});

test('scope: UPDATE, INSERT and DELETE targets are visible, and RETURNING of UPDATE sees only the target', () => {
	assert.deepEqual(relationNames(scopeAt('UPDATE users SET |').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('INSERT INTO users (|').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('DELETE FROM users AS x WHERE |').relations), ['table:x']);
	assert.deepEqual(relationNames(scopeAt('UPDATE users AS u SET name = o.| FROM orders o').relations), ['table:u', 'table:o']);
	assert.deepEqual(relationNames(scopeAt('UPDATE users SET name = 1 FROM orders o RETURNING |').relations), ['table:users']);
});

test('scope: WHERE, GROUP BY and ORDER BY see the FROM clause, and a correlated subquery sees the outer query', () => {
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM users WHERE |').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM users ORDER BY |').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM users GROUP BY | HAVING count(*) > 1').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM users u WHERE EXISTS (SELECT 1 FROM orders o WHERE o.user_id = u.|)').relations), ['table:o', 'table:u']);
});

test('scope: a misspelled FROM gives no alias of the select list', () => {
	assert.deepEqual(scopeAt('select * frm users where |').selectAliases, []);
	includesNone(labels(suggestAt('select * frm users where |', schema), 'column'), ['users']);
	assert.deepEqual(scopeAt('select a, b c from users where |').selectAliases.map((alias) => alias.name), ['c']);
});

test('scope: by the rule of SQLite, ON and a table function see every item of their list, and a subquery in FROM none', () => {
	const names = (text: string) => relationNames(scopeAt(text).relations);
	assert.deepEqual(names('SELECT * FROM a JOIN b ON | JOIN c ON 1'), ['table:a', 'table:b', 'table:c']);
	assert.deepEqual(names('SELECT * FROM a JOIN (b JOIN c ON |) ON 1'), ['table:b', 'table:c']);
	assert.deepEqual(names('SELECT * FROM a, json_each(|)'), ['table:a', 'function:json_each']);
	assert.deepEqual(names('SELECT * FROM users u, (SELECT | FROM orders) o'), ['table:orders']);
	assert.deepEqual(names('SELECT * FROM users u JOIN |'), ['table:u']);
});

test('scope: a select-list alias is a column in ON, WHERE, GROUP BY, HAVING and ORDER BY, also inside an expression', () => {
	for (const text of ['select name as n from users where |', 'select name as n from users order by n + |', 'select name as n from users group by |', 'select name n from users having |']) {
		const alias = suggestAt(text, schema).suggestions.find((suggestion) => suggestion.label === 'n');
		assert.deepEqual(alias && { kind: alias.kind, origin: alias.origin }, { kind: 'column', origin: 'statement' }, text);
	}
	assert.ok(!labels(suggestAt('select name as n, | from users', schema)).includes('n'));
});

test('scope: NEW and OLD in a trigger, EXCLUDED in an upsert', () => {
	const names = (text: string) => relationNames(scopeAt(text).relations);
	assert.deepEqual(names('CREATE TRIGGER tr AFTER UPDATE ON users BEGIN UPDATE orders SET total = |; END'), ['table:orders', 'table:new', 'table:old']);
	assert.deepEqual(names('CREATE TRIGGER tr AFTER INSERT ON users WHEN | BEGIN SELECT 1; END'), ['table:new']);
	assert.deepEqual(names('CREATE TRIGGER tr BEFORE DELETE ON users BEGIN DELETE FROM orders WHERE user_id = |; END'), ['table:orders', 'table:old']);
	assert.deepEqual(labels(suggestAt('CREATE TRIGGER tr AFTER INSERT ON users BEGIN SELECT new.|; END', schema)), ['id', 'name', 'Email', 'order']);
	assert.deepEqual(names('INSERT INTO users (id) VALUES (1) ON CONFLICT (id) DO UPDATE SET name = |'), ['table:users', 'table:excluded']);
	assert.deepEqual(labels(suggestAt('INSERT INTO users (id) VALUES (1) ON CONFLICT (id) DO UPDATE SET name = excluded.|', schema)), ['id', 'name', 'Email', 'order']);
});

test('scope: names after a missing or broken part are found through the recovery', () => {
	const names = (text: string) => relationNames(scopeAt(text).relations);
	assert.deepEqual(names('select from users u where u.|'), ['table:u']);
	assert.deepEqual(names('select a, , b from users u where |'), ['table:u']);
	assert.deepEqual(names('select * from users u join orders o on o.user_id = and |'), ['table:u', 'table:o']);
	assert.deepEqual(names('select * from users u where id = (select from orders o where o.|'), ['table:o', 'table:u']);
	assert.deepEqual(names('update users set name = where |'), ['table:users']);
	assert.deepEqual(names('select count( from users u where u.|'), ['table:u']);
	assert.deepEqual(labels(suggestAt('select * from users u, orders o where u.id = o.| group', schema)), ['id', 'user_id', 'total']);
});

test('scope: CREATE INDEX sees its table', () => {
	assert.deepEqual(labels(suggestAt('CREATE INDEX i ON users (|', schema), 'column'), ['id', 'name', 'Email', 'order']);
	assert.deepEqual(labels(suggestAt('CREATE INDEX i ON users (name) WHERE |', schema), 'column'), ['id', 'name', 'Email', 'order']);
});

// Schema

test('schema: a column position gets the star, the columns, the alias and the keywords, then the functions', () => {
	const list = suggestAt('SELECT | FROM users u', schema);
	const found = labels(list);
	assert.equal(found[0], '*');
	assert.deepEqual(labels(list, 'column'), ['id', 'name', 'Email', 'order']);
	includesAll(labels(list, 'alias'), ['u']);
	// The built-in functions follow the keyword case.
	includesAll(labels(list, 'function'), ['COUNT', 'COALESCE', 'JSON_EXTRACT', 'CAST']);
	assert.ok(found.indexOf('u') < found.indexOf('DISTINCT'));
	assert.ok(found.indexOf('DISTINCT') < found.indexOf('COUNT'));
	includesAll(labels(createDocument('select  from users', { schema, keywordCase: 'lower' }).suggest(7), 'function'), ['count', 'json_extract', 'cast']);
});

test('schema: the column places of CREATE TABLE and ALTER TABLE get the columns of their table, in SQLite and libSQL', () => {
	const users = ['id', 'name', 'Email', 'order'];
	for (const create of [createDocument, createLibsqlDocument]) {
		const suggestIn = (text: string): SuggestionList => create(cursor(text)[0], { schema }).suggest(cursor(text)[1]);
		const columns = (text: string): string[] => labels(suggestIn(text), 'column');
		assert.deepEqual(columns('create table t (id integer, name text, primary key (|))'), ['id', 'name']);
		assert.deepEqual(columns('create table t (id integer, name text, unique (|))'), ['id', 'name']);
		// SQLite takes no column after a table constraint, so only a column constraint has columns after it.
		assert.deepEqual(columns('create table t (id integer check (|), name text)'), ['id', 'name']);
		assert.deepEqual(columns('create table t (id integer, name text, foreign key (|) references users (id))'), ['id', 'name']);
		assert.deepEqual(columns('create table t (id integer, name text, foreign key (id, |) references users (id))'), ['id', 'name']);
		assert.deepEqual(columns('create table t (uid integer references users (|))'), users);
		assert.deepEqual(columns('create table t (uid integer, foreign key (uid) references users (id, |))'), users);
		const check = suggestIn('create table t (id integer, name text, check (|))');
		assert.deepEqual(labels(check, 'column'), ['id', 'name']);
		includesAll(labels(check), ['NOT', 'CASE', 'COALESCE']);
		assert.deepEqual(columns('alter table users rename column |'), users);
		assert.deepEqual(columns('alter table users drop column |'), users);
		assert.deepEqual(columns('alter table users rename column id to |'), []);
		assert.deepEqual(columns('alter table users add column |'), []);
		const query = cursor('create table t as select id, | from users');
		assert.deepEqual(relationNames(create(query[0]).scopeAt(query[1]).relations), ['table:users']);
	}
	assert.deepEqual(labels(createLibsqlDocument('alter table users alter column ', { schema }).suggest(31), 'column'), users);
});

test('schema: a name is quoted only when SQLite needs the quotes', () => {
	const list = suggestAt('SELECT | FROM users u', schema);
	const insertOf = (label: string) => list.suggestions.find((suggestion) => suggestion.label === label)?.insertText;
	// SQLite ignores the case of names, so a name with capitals needs no quotes.
	assert.equal(insertOf('Email'), undefined);
	assert.equal(insertOf('order'), '"order"');
	assert.equal(insertOf('id'), undefined);
	assert.equal(suggestAt('SELECT * FROM |', schema).suggestions.find((suggestion) => suggestion.label === 'Order Items')?.insertText, '"Order Items"');
});

test('schema: after alias. only the columns of that relation, and after schema. the relations of that schema', () => {
	assert.deepEqual(labels(suggestAt('SELECT u.| FROM users u JOIN orders o ON o.user_id = u.id', schema)), ['id', 'name', 'Email', 'order']);
	assert.deepEqual(labels(suggestAt('SELECT * FROM users u JOIN orders o ON o.|', schema)), ['id', 'user_id', 'total']);
	assert.deepEqual(labels(suggestAt('SELECT * FROM audit.|', schema), 'relation'), ['log']);
	assert.deepEqual(labels(suggestAt('SELECT * FROM main.us|', schema)), ['users']);
	assert.deepEqual(labels(suggestAt('SELECT main.users.| FROM main.users', schema)), ['id', 'name', 'Email', 'order']);
});

test('schema: a relation position gets the relations first, then the keywords and the schemas', () => {
	const list = suggestAt('SELECT * FROM |', schema);
	includesAll(labels(list, 'relation'), ['users', 'orders', 'log', 'Order Items']);
	includesAll(labels(list, 'schema'), ['main', 'audit']);
	assert.equal(list.suggestions[0].kind, 'relation');
	// SQLite searches every attached database for an unqualified name.
	assert.equal(list.suggestions.find((suggestion) => suggestion.label === 'log')?.insertText, undefined);
	const cte = suggestAt('WITH recent AS (SELECT id FROM orders) SELECT * FROM |', schema);
	assert.deepEqual([cte.suggestions[0].label, cte.suggestions[0].kind], ['recent', 'cte']);
});

test('schema: names compare without regard to case, as SQLite compares them', () => {
	assert.deepEqual(labels(suggestAt('SELECT U.| FROM Users u', schema)), ['id', 'name', 'Email', 'order']);
	assert.deepEqual(labels(suggestAt('SELECT * FROM MAIN.|', schema), 'relation'), ['users', 'orders', 'Order Items']);
	assert.deepEqual(labels(suggestAt('SELECT | FROM USERS', schema), 'column'), ['id', 'name', 'Email', 'order']);
	assert.deepEqual(labels(suggestAt('create table Notes (Body text); select notes.| from notes')), ['Body']);
	assert.deepEqual(labels(suggestAt('create table notes (body text); alter table NOTES add column Title; select | from notes'), 'column'), ['body', 'Title']);
});

test('schema: the prefix filters, and a match with the same case comes first', () => {
	const list = suggestAt('SELECT * FROM users WHERE na|me = 1', schema);
	assert.deepEqual(list.replace, { start: 26, end: 30 });
	assert.equal(list.suggestions[0].label, 'name');
	includesNone(labels(list), ['id', 'Email', 'NATURAL']);
	assert.equal(labels(suggestAt('SELECT E| FROM users', schema))[0], 'Email');
});

test('schema: UPDATE SET, the INSERT column list and a correlated subquery get the right columns', () => {
	assert.deepEqual(labels(suggestAt('UPDATE users SET |', schema), 'column'), ['id', 'name', 'Email', 'order']);
	assert.deepEqual(labels(suggestAt('INSERT INTO orders (|', schema), 'column'), ['id', 'user_id', 'total']);
	const found = labels(suggestAt('SELECT * FROM users u WHERE EXISTS (SELECT 1 FROM orders o WHERE o.user_id = |)', schema), 'column');
	includesAll(found, ['user_id', 'total', 'name', 'Email']);
	assert.ok(found.indexOf('total') < found.indexOf('name'));
});

test('schema: a place that takes only a column name gets only columns', () => {
	for (const text of ['INSERT INTO users (|) VALUES (1)', 'INSERT INTO users (id, |) VALUES (1)', 'UPDATE users SET |', 'UPDATE users SET id = 1, |', 'SELECT * FROM users JOIN orders USING (|)']) {
		const list = suggestAt(text, schema);
		assert.ok(labels(list, 'column').length > 0, text);
		assert.deepEqual(
			list.suggestions.filter((suggestion) => suggestion.kind !== 'column' && suggestion.kind !== 'keyword').map((suggestion) => suggestion.label),
			[],
			text,
		);
	}
	assert.deepEqual(
		suggestAt('SELECT * FROM users JOIN orders USING (|)', schema).suggestions.map((suggestion) => suggestion.insertText ?? suggestion.label),
		['id', 'name', 'Email', '"order"', 'user_id', 'total'],
	);
	for (const text of ['CREATE TABLE t (a INT, PRIMARY KEY (|))', 'CREATE TABLE t (a INT, UNIQUE (|))']) assert.deepEqual(labels(suggestAt(text, schema), 'function'), [], text);
	for (const text of ['WITH x(|) AS (SELECT 1) SELECT 1', 'CREATE TABLE t (a INT REFERENCES users (|))', 'CREATE TABLE t (a INT, FOREIGN KEY (|) REFERENCES users)']) {
		assert.deepEqual(labels(suggestAt(text, schema), 'function'), [], text);
	}
	includesAll(labels(suggestAt('CREATE INDEX i ON users (|)', schema), 'function'), ['ABS', 'LOWER']);
});

test('columns: before FROM, the columns of all relations, each with its relation', () => {
	const list = suggestAt('SELECT |', schema);
	const id = list.suggestions.find((suggestion) => suggestion.kind === 'column' && suggestion.insertText === 'users.id');
	assert.equal(id?.detail, 'INTEGER, in users');
	assert.ok(list.suggestions.some((suggestion) => suggestion.insertText === 'log.at'));
});

test('columns: rowid comes only when the person types its start', () => {
	assert.ok(!labels(suggestAt('SELECT | FROM users', schema)).includes('rowid'));
	assert.deepEqual(labels(suggestAt('SELECT ro| FROM users', schema), 'column'), ['rowid']);
	assert.deepEqual(labels(suggestAt('SELECT u.r| FROM users u', schema), 'column'), ['rowid']);
	const both = suggestAt('SELECT ro| FROM users u JOIN orders o ON 1', schema).suggestions.filter((suggestion) => suggestion.label === 'rowid');
	assert.deepEqual(both.map((suggestion) => suggestion.insertText), ['u.rowid', 'o.rowid']);
	assert.deepEqual(labels(suggestAt('SELECT ro| FROM (SELECT 1 AS x)', schema), 'column'), []);
	const withoutRowid: SchemaDescription = { schemas: [{ name: 'main', relations: [{ name: 'pairs', kind: 'table', columns: [{ name: 'a' }], hasSystemColumns: false }] }] };
	assert.deepEqual(labels(suggestAt('SELECT ro| FROM pairs', withoutRowid), 'column'), []);
});

test('ambiguous columns: a name of two relations gives one qualified entry per relation, and USING keeps one', () => {
	const ids = suggestAt('select | from users u join orders o on o.user_id = u.id', schema).suggestions.filter((suggestion) => suggestion.label === 'id');
	assert.deepEqual(
		ids.map((suggestion) => [suggestion.insertText, suggestion.detail]),
		[
			['u.id', 'INTEGER, in u'],
			['o.id', 'in o'],
		],
	);
	assert.equal(suggestAt('select | from users join orders using (id)', schema).suggestions.filter((suggestion) => suggestion.label === 'id').length, 1);
});

// Join conditions

test('join: ON offers the condition of a foreign key first, in both directions', () => {
	assert.deepEqual(suggestAt('select * from users u join orders o on |', schema).suggestions[0], {
		kind: 'join',
		label: 'o.user_id = u.id',
		detail: 'foreign key',
		origin: 'schema',
		foreignKey: { from: { relation: { name: 'orders', schema: 'main' }, alias: 'o', columns: ['user_id'] }, references: { relation: { name: 'users', schema: 'main' }, alias: 'u', columns: ['id'] } },
	});
	assert.equal(suggestAt('select * from orders join users on |', schema).suggestions[0].label, 'orders.user_id = users.id');
	assert.equal(suggestAt('with o as (select * from orders) select * from users u join o on |', schema).suggestions[0].label, 'o.user_id = u.id');
	assert.equal(labels(suggestAt('select * from users u join orders o on o.id = |', schema), 'join').length, 0);
});

test('relations: after JOIN, the relations that a foreign key links to the query come first', () => {
	const list = suggestAt('select * from users u join |', schema);
	assert.equal(list.suggestions[0].label, 'orders');
	assert.equal(list.suggestions[0].detail, 'related table in main');
});

// Keywords

test('keywords: the common statement keywords come first, with their phrases', () => {
	assert.deepEqual(labels(suggestAt('|')).slice(0, 6), ['SELECT', 'INSERT INTO', 'INSERT', 'UPDATE', 'DELETE FROM', 'WITH']);
	assert.deepEqual(labels(suggestAt('sa|')), ['SAVEPOINT']);
	assert.deepEqual(labels(suggestAt('select * from users ord|'), 'keyword'), ['ORDER BY']);
	assert.deepEqual(labels(suggestAt('select * from users ord| by name'), 'keyword'), ['ORDER']);
	assert.deepEqual(labels(suggestAt('create table |'), 'keyword'), ['IF NOT EXISTS']);
	includesAll(labels(suggestAt('select * from users |'), 'keyword'), ['LEFT JOIN', 'INNER JOIN', 'CROSS JOIN', 'NATURAL JOIN', 'GROUP BY', 'ORDER BY']);
	includesAll(labels(suggestAt('select * from users where a |'), 'keyword'), ['IS NULL', 'IS NOT NULL', 'NOT IN', 'LIKE', 'GLOB', 'REGEXP', 'BETWEEN']);
});

test('keywords: lower case with the option, and the case that the person types', () => {
	const document = createDocument('select * from users ord', { keywordCase: 'lower' });
	assert.deepEqual(labels(document.suggest(23), 'keyword'), ['order by']);
	document.setKeywordCase('typed');
	assert.deepEqual(labels(document.suggest(23), 'keyword'), ['order by']);
});

test('functions: a called keyword and a built-in function are functions where a value goes', () => {
	const list = suggestAt('select co| from users', schema);
	includesAll(labels(list, 'function'), ['COUNT', 'COALESCE', 'CONCAT', 'CONCAT_WS']);
	// The editor adds the parentheses to a function where a column goes.
	assert.ok(list.syntax.positions.includes('column'));
	includesAll(labels(suggestAt('select js|'), 'function'), ['JSON', 'JSON_EXTRACT', 'JSON_GROUP_ARRAY', 'JSONB']);
	// A table function stands where a table goes, with a typed letter.
	includesAll(labels(suggestAt('select * from js|'), 'function'), ['JSON_EACH', 'JSON_TREE']);
	includesAll(labels(suggestAt('select * from pragma_t|'), 'function'), ['PRAGMA_TABLE_INFO']);
	includesNone(labels(suggestAt('select * from |'), 'function'), ['JSON_EACH']);
	includesNone(labels(suggestAt('select * from js|'), 'function'), ['JSON_EXTRACT']);
});

test('functions: the functions of FTS3, FTS4 and Geopoly are offered, as for snippet and bm25 of FTS5', () => {
	includesAll(labels(suggestAt('select ma| from mail'), 'function'), ['MATCHINFO']);
	includesAll(labels(suggestAt('select o| from mail'), 'function'), ['OFFSETS', 'OPTIMIZE']);
	includesAll(labels(suggestAt('select geopoly_a|'), 'function'), ['GEOPOLY_AREA']);
	includesAll(labels(suggestAt('select * from fts|'), 'function'), ['FTS3TOKENIZE']);
	includesNone(labels(suggestAt('select * from fts|'), 'function'), ['FTS3_TOKENIZER']);
});

// The parts of SQLite

test('pragma: the names of the pragmas and their values', () => {
	includesAll(labels(suggestAt('PRAGMA |')), ['JOURNAL_MODE', 'FOREIGN_KEYS', 'TABLE_INFO', 'USER_VERSION']);
	assert.deepEqual(labels(createDocument('PRAGMA jour', { keywordCase: 'typed' }).suggest(11)), ['journal_mode', 'journal_size_limit']);
	includesAll(labels(suggestAt('PRAGMA main.|')), ['JOURNAL_MODE']);
	includesAll(labels(suggestAt('PRAGMA journal_mode = |')), ['DELETE', 'TRUNCATE', 'PERSIST', 'MEMORY', 'WAL', 'OFF']);
	includesAll(labels(suggestAt('PRAGMA synchronous = |')), ['OFF', 'NORMAL', 'FULL', 'EXTRA']);
	includesAll(labels(suggestAt('PRAGMA foreign_keys = |')), ['ON', 'OFF']);
	// A view comes after the tables.
	assert.deepEqual(labels(suggestAt('PRAGMA table_info(|', schema), 'relation'), ['users', 'orders', 'log', 'Order Items']);
});

test('create table: the common type names, the table options and the conflict actions', () => {
	includesAll(labels(suggestAt('CREATE TABLE t (a |'), 'type'), ['INTEGER', 'TEXT', 'REAL', 'BLOB', 'NUMERIC', 'ANY']);
	assert.deepEqual(labels(suggestAt('CREATE TABLE t (a IN|'), 'type'), ['INTEGER', 'INT']);
	includesAll(labels(suggestAt('CREATE TABLE t (a INTEGER) |'), 'keyword'), ['STRICT', 'WITHOUT ROWID']);
	includesNone(labels(suggestAt('CREATE TABLE t (a INTEGER) |'), 'keyword'), ['WITHOUT']);
	includesAll(labels(suggestAt('CREATE TABLE t (a INTEGER) STRICT, |'), 'keyword'), ['WITHOUT ROWID']);
	includesAll(labels(suggestAt('CREATE TABLE t (a INTEGER PRIMARY KEY |'), 'keyword'), ['AUTOINCREMENT', 'ON CONFLICT', 'ASC', 'DESC']);
});

// Quoted names

test('quoted prefix: the replace range starts at the quote, and the names keep the quote style', () => {
	for (const [open, close] of [
		['"', '"'],
		['[', ']'],
		['`', '`'],
	]) {
		const [source, offset] = cursor(`select * from ${open}Ord|`);
		const list = createDocument(source, { schema }).suggest(offset);
		assert.deepEqual(list.replace, { start: 14, end: source.length }, open);
		assert.deepEqual(
			list.suggestions.map((suggestion) => [suggestion.label, suggestion.insertText]),
			[
				['Order Items', `${open}Order Items${close}`],
				['orders', `${open}orders${close}`],
			],
			open,
		);
		assert.deepEqual(labels(suggestAt(`select * from users where ${open}Em|`, schema)), ['Email'], open);
		assert.deepEqual(suggestAt(`select ${open}|`).suggestions.filter((suggestion) => suggestion.kind === 'keyword'), [], open);
	}
	// A name in single quotes is a name where no value can stand, and a string elsewhere.
	assert.deepEqual(
		suggestAt("select * from 'Ord|", schema).suggestions.map((suggestion) => suggestion.insertText),
		["'Order Items'", "'orders'"],
	);
	assert.deepEqual(suggestAt("select * from users where name = 'Ord|", schema).suggestions, []);
	for (const written of ["'users'", '"users"', '[users]', '`users`']) {
		assert.deepEqual(labels(suggestAt(`select u.| from ${written} u`, schema)), ['id', 'name', 'Email', 'order'], written);
		assert.deepEqual(labels(suggestAt(`insert into ${written} (|`, schema), 'column'), ['id', 'name', 'Email', 'order'], written);
	}
	assert.deepEqual(suggestAt('select * from [Ord|er Items]', schema).replace, { start: 14, end: 27 });
	assert.deepEqual(suggestAt('select * from "|"', schema).replace, { start: 14, end: 16 });
});

// Document knowledge

test('document: CREATE TABLE, ALTER TABLE and a broken statement give columns elsewhere in the text', () => {
	const column = (text: string) => labels(suggestAt(text), 'column');
	assert.deepEqual(column('create table notes (id integer primary key, body text); select | from notes'), ['id', 'body']);
	assert.deepEqual(column('select | from notes; create table notes (id integer, body text)'), ['id', 'body']);
	assert.deepEqual(column('create table notes (id, body); alter table notes add column title text; alter table notes rename column body to text; select | from notes'), ['id', 'text', 'title']);
	assert.deepEqual(column('create table notes (id, body,); select | from notes'), ['id', 'body']);
	assert.deepEqual(column('insert into notes (id, title) values (1, 2); update notes set body = 1; select | from notes'), ['id', 'title', 'body']);
	assert.deepEqual(column('select n.title from notes n where n.id > 1; select | from notes'), ['title', 'id']);
	assert.equal(suggestAt('create table notes (id integer, body text); select | from notes').suggestions.find((suggestion) => suggestion.label === 'id')?.detail, 'integer, defined in this text');
});

test('document: the word being typed does not suggest itself, and rowid is no column of the text', () => {
	assert.deepEqual(labels(suggestAt('select nam| from notes'), 'column'), []);
	assert.deepEqual(labels(suggestAt('select rowid, oid from notes where id = 1; select | from notes'), 'column'), ['id']);
});

test('document: a table of the text gets a definition detail, and a dropped one is gone', () => {
	const list = suggestAt('create table notes (id); create view recent as select id from notes; select * from |');
	assert.deepEqual(
		list.suggestions.filter((suggestion) => suggestion.kind === 'relation').map((suggestion) => [suggestion.label, suggestion.detail]),
		[
			['notes', 'table, defined in this text'],
			['recent', 'view, defined in this text'],
		],
	);
	assert.deepEqual(labels(suggestAt('create table notes (id); drop table notes; select * from |'), 'relation'), []);
});

// The oracle for the scope in ON: generated joins, prepared in SQLite.

const joinTables: Readonly<Record<string, readonly string[]>> = { ta: ['id', 'a1', 'a2'], tb: ['id', 'b1', 'b2'], tc: ['id', 'c1', 'c2'], td: ['id', 'd1', 'd2'] };
const joinSchema: SchemaDescription = { schemas: [{ name: 'main', relations: Object.entries(joinTables).map(([name, columns]) => ({ name, kind: 'table', columns: columns.map((column) => ({ name: column })) })) }] };

/** A pseudo-random generator with a fixed seed, so that the generated set is the same in every run. */
function seededRandom(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let value = Math.imul(state ^ (state >>> 15), 1 | state);
		value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

/** A FROM clause of comma items, joins, nested joins in parentheses and subqueries in ON, with `@` in each ON condition. */
function generateJoin(random: () => number): { readonly text: string; readonly aliases: ReadonlyMap<string, string> } {
	const aliases = new Map<string, string>();
	const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
	const table = (): string => {
		const name = pick(Object.keys(joinTables));
		const alias = `r${aliases.size}`;
		aliases.set(alias, name);
		return `${name} ${alias}`;
	};
	const item = (depth: number): string => {
		if (depth > 1 || random() < 0.45) return table();
		const left = item(depth + 1);
		const right = item(depth + 1);
		const kind = pick(['join', 'left join', 'right join', 'full join', 'cross join', 'using']);
		const wrapped = right.includes(' join ') ? `(${right})` : right;
		if (kind === 'cross join') return `${left} cross join ${wrapped}`;
		if (kind === 'using') return `${left} join ${wrapped} using (id)`;
		const condition = random() < 0.2 ? `exists (select 1 from ${table()} where @)` : '@';
		return `${left} ${kind} ${wrapped} on ${condition}`;
	};
	const items = Array.from({ length: 1 + Math.floor(random() * 3) }, () => item(0));
	return { text: `select 1 from ${items.join(', ')}`, aliases };
}

test('the columns that the scope offers in ON agree with SQLite', () => {
	const database = openDatabase();
	try {
		database.exec(Object.entries(joinTables).map(([name, columns]) => `create table ${name} (${columns.join(', ')});`).join('\n'));
		const accepts = (sql: string): boolean => database.prepare(sql).message === null;
		const random = seededRandom(11);
		let checked = 0;
		const failures: string[] = [];
		for (let count = 0; count < 150; count++) {
			const join = generateJoin(random);
			const slots = join.text.split('@').length - 1;
			if (slots === 0) continue;
			const chosen = Math.floor(random() * slots);
			let slot = 0;
			const text = join.text.replace(/@/g, () => (slot++ === chosen ? '@' : 'true'));
			const offset = text.indexOf('@');
			const withCursor = (condition: string): string => `${text.slice(0, offset)}${condition}${text.slice(offset + 1)}`;
			if (!accepts(withCursor('true'))) continue;
			const document = createDocument(withCursor('true'), { schema: joinSchema });
			const visible = new Set(document.scopeAt(offset).relations.map((relation) => relation.alias));
			for (const [alias, name] of join.aliases) {
				for (const column of joinTables[name]) {
					const isAccepted = accepts(withCursor(`${alias}.${column} is not null`));
					checked++;
					if (isAccepted !== visible.has(alias)) failures.push(`${withCursor('|')}: ${alias}.${column} is ${isAccepted ? 'accepted' : 'rejected'} by SQLite`);
				}
			}
			for (const suggestion of document.suggest(offset).suggestions.filter((entry) => entry.kind === 'column')) {
				const inserted = suggestion.insertText ?? suggestion.label;
				checked++;
				if (!accepts(withCursor(`${inserted} is not null`))) failures.push(`${withCursor('|')}: the suggestion ${inserted} is rejected by SQLite`);
			}
		}
		assert.deepEqual(failures, []);
		assert.ok(checked > 1000, `${checked} checks`);
	} finally {
		database.close();
	}
});

test('a column of each keyword name is inserted so that SQLite reads back its value', () => {
	const database = openDatabase();
	try {
		const words = ['key', 'action', 'replace', 'left', 'if', 'filter', 'over', 'window', 'temp', 'rowid', 'indexed', 'current_date', 'cast', 'raise', 'null', 'order', 'select', 'default', 'glob', 'match'];
		database.exec(`create table t (${words.map((word) => `"${word}"`).join(', ')})`);
		database.exec(`insert into t values (${words.map((word) => `'${word}'`).join(', ')})`);
		const description: SchemaDescription = { schemas: [{ name: 'main', relations: [{ name: 't', kind: 'table', columns: words.map((name) => ({ name })) }] }] };
		const columns = suggestAt('select | from t', description).suggestions.filter((suggestion) => suggestion.kind === 'column');
		assert.equal(columns.length, words.length);
		const quoted: string[] = [];
		for (const column of columns) {
			const inserted = column.insertText ?? column.label;
			if (inserted !== column.label) quoted.push(column.label);
			for (const sql of [`select ${inserted} as value from t`, `select value from (select ${inserted} as value from t where ${inserted} = '${column.label}')`]) {
				assert.deepEqual(database.rows(sql).map((row) => ({ ...row })), [{ value: column.label }], sql);
			}
		}
		assert.deepEqual(quoted, ['current_date', 'cast', 'raise', 'null', 'order', 'select', 'default']);
	} finally {
		database.close();
	}
});

test('each pragma value that the completion offers sets a setting of its own in SQLite', () => {
	const pragmas = labels(createDocument('PRAGMA ', { keywordCase: 'lower' }).suggest(7));
	let checked = 0;
	for (const pragma of pragmas) {
		const values = labels(suggestAt(`PRAGMA ${pragma} = |`));
		const settings = values.map((value) => {
			// Some settings, such as auto_vacuum, change only in a new database, and journal_mode WAL needs a database file.
			const database = openDatabase(`file:/pragma-${checked++}.db?vfs=unix-excl`);
			try {
				if (pragma === 'wal_checkpoint') return JSON.stringify(database.rows(`PRAGMA ${pragma}(${value})`).length) + value;
				// A pragma such as journal_mode gives the new setting. SQLite does not read case_sensitive_like back, so LIKE shows it.
				const written = database.rows(`PRAGMA ${pragma} = ${value}`);
				const read = pragma === 'case_sensitive_like' ? "SELECT 'a' LIKE 'A' AS value" : `PRAGMA ${pragma}`;
				return JSON.stringify(written.length > 0 ? written : database.rows(read));
			} finally {
				database.close();
			}
		});
		assert.equal(new Set(settings).size, values.length, `${pragma}: ${values.join(', ')} give ${settings.join(', ')}`);
	}
	assert.ok(checked > 40, `${checked} values`);
});

test('a trigger body teaches the columns of a table that the text never creates, in the order of the text', () => {
	const text = 'CREATE TRIGGER g BEFORE UPDATE ON t7 BEGIN DELETE FROM t7 WHERE a = 1; END; UPDATE t7 SET b = 7; UPDATE t7 SET |';
	assert.deepEqual(labels(suggestAt(text), 'column'), ['a', 'b']);
});
