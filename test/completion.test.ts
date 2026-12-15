import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	completeScope,
	completeSyntax,
	readDocument,
	suggest,
	type DocumentKnowledge,
	type SchemaDescription,
	type ScopeRelation,
	type SuggestionList,
} from '../src/postgres/completion/index.ts';
import { createDocument } from '../src/postgres/sql-document.ts';

/** Splits a text with one "|" into the source and the cursor offset. */
function cursor(text: string): [string, number] {
	const offset = text.indexOf('|');
	assert.ok(offset >= 0, 'The text has no cursor');
	return [text.slice(0, offset) + text.slice(offset + 1), offset];
}

const syntaxAt = (text: string) => completeSyntax(...cursor(text));
const scopeAt = (text: string) => completeScope(...cursor(text));

const schema: SchemaDescription = {
	schemas: [
		{
			name: 'public',
			relations: [
				{ name: 'users', kind: 'table', columns: [{ name: 'id', type: 'integer' }, { name: 'name', type: 'text' }, { name: 'Email', type: 'text' }, { name: 'user', type: 'text' }] },
				{ name: 'orders', kind: 'table', columns: [{ name: 'id' }, { name: 'user_id' }, { name: 'total' }] },
				{ name: 'Order Items', kind: 'view', columns: [{ name: 'order_id' }] },
			],
			functions: [{ name: 'now', signature: 'now() returns timestamptz' }, { name: 'lower' }],
			types: ['mood'],
		},
		{ name: 'audit', relations: [{ name: 'log', kind: 'table', columns: [{ name: 'at' }, { name: 'message' }] }], functions: [{ name: 'log_event' }] },
	],
};

function labels(list: SuggestionList, kind?: string): string[] {
	return list.suggestions.filter((suggestion) => kind === undefined || suggestion.kind === kind).map((suggestion) => suggestion.label);
}

/** The suggestion list without a schema, or with the one given. */
const suggestAt = (text: string, description?: SchemaDescription) => suggest(...cursor(text), description);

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
	includesAll(result.keywords, ['DISTINCT', 'CASE', 'NOT', 'NULL', 'EXISTS', 'COALESCE', 'CAST', 'TRUE']);
	includesNone(result.keywords, ['ABORT', 'ACCESS', 'SELECT', 'INSERT']);
	assert.deepEqual(result.qualifier, []);
	assert.equal(result.prefix, '');
});

test('syntax: FROM is a relation position', () => {
	const result = syntaxAt('SELECT * FROM |');
	includesAll(result.positions, ['relation']);
	includesNone(result.positions, ['column', 'name']);
	includesAll(result.keywords, ['LATERAL', 'ONLY']);
	includesNone(result.keywords, ['ABORT', 'SELECT', 'WHERE']);
});

test('syntax: an open parenthesis accepts a subquery', () => {
	includesAll(syntaxAt('SELECT (|').keywords, ['SELECT', 'VALUES', 'NOT', 'CASE']);
});

test('syntax: after schema. the position is a relation and the qualifier is the schema', () => {
	const result = syntaxAt('SELECT * FROM public.|');
	assert.deepEqual(result.qualifier, ['public']);
	includesAll(result.positions, ['relation']);
	assert.deepEqual(result.keywords, []);
});

test('syntax: after alias. the position is a column, and no keyword is offered', () => {
	const result = syntaxAt('SELECT u.| FROM users u');
	assert.deepEqual(result.qualifier, ['u']);
	includesAll(result.positions, ['column']);
	assert.deepEqual(result.keywords, []);
});

test('syntax: the qualifier holds every dotted name before the cursor', () => {
	assert.deepEqual(syntaxAt('SELECT public.users.| FROM public.users').qualifier, ['public', 'users']);
	assert.deepEqual(syntaxAt('SELECT "Public".Users.na| FROM t').qualifier, ['Public', 'users']);
});

test('syntax: a word before the cursor is the prefix and is not fed to the parser', () => {
	const result = syntaxAt('sel|');
	assert.equal(result.prefix, 'sel');
	assert.deepEqual(result.replace, { start: 0, end: 3 });
	includesAll(result.keywords, ['SELECT']);
	assert.deepEqual(labels(suggestAt('sel|')), ['SELECT']);
});

test('syntax: a cursor in the middle of a word replaces the whole word', () => {
	const result = syntaxAt('SELECT * FROM users WHERE na|me = 1');
	assert.equal(result.prefix, 'na');
	assert.deepEqual(result.replace, { start: 26, end: 30 });
	includesAll(result.positions, ['column']);
});

test('syntax: SET of UPDATE is a column position', () => {
	assert.deepEqual(syntaxAt('UPDATE users SET |').positions, ['column']);
});

test('syntax: the column list of INSERT is a column position', () => {
	assert.deepEqual(syntaxAt('INSERT INTO users (|').positions, ['column']);
});

test('syntax: a column definition wants a type', () => {
	const result = syntaxAt('CREATE TABLE t (a |');
	assert.deepEqual(result.positions, ['type']);
	includesAll(result.keywords, ['INTEGER', 'VARCHAR', 'TIMESTAMP', 'NUMERIC']);
	includesNone(result.keywords, ['ABORT']);
});

test('syntax: a cast wants a type', () => {
	includesAll(syntaxAt('SELECT 1::|').positions, ['type']);
});

test('syntax: a name after SCHEMA is a schema position', () => {
	assert.deepEqual(syntaxAt('DROP SCHEMA |').positions, ['schema']);
	assert.deepEqual(syntaxAt('GRANT USAGE ON SCHEMA |').positions, ['schema']);
});

test('syntax: after an ORDER BY item the sort keywords follow', () => {
	const result = syntaxAt('SELECT * FROM t ORDER BY a |');
	includesAll(result.keywords, ['ASC', 'DESC', 'NULLS', 'LIMIT', 'OFFSET', 'USING']);
	includesNone(result.keywords, ['WHERE', 'FROM']);
});

test('syntax: after a join the join condition keywords follow', () => {
	includesAll(syntaxAt('SELECT * FROM users u JOIN orders o |').keywords, ['ON', 'USING']);
});

test('syntax: a prefix after NOT still gets the NOT_LA keywords', () => {
	const result = syntaxAt('SELECT * FROM t WHERE a NOT LI|');
	assert.equal(result.prefix, 'LI');
	includesAll(result.keywords, ['LIKE', 'ILIKE', 'IN', 'BETWEEN', 'SIMILAR']);
});

test('syntax: the second statement of a text starts fresh', () => {
	includesAll(syntaxAt('SELECT 1; SELECT * FROM |').positions, ['relation']);
	includesAll(syntaxAt('SELECT 1; |').keywords, ['SELECT', 'INSERT', 'CREATE']);
	includesAll(syntaxAt('SELECT 1 |; SELECT 2').keywords, ['FROM', 'WHERE', 'UNION']);
});

test('syntax: an aggregate call accepts DISTINCT and a column', () => {
	const result = syntaxAt('SELECT count(|');
	includesAll(result.positions, ['column']);
	includesAll(result.keywords, ['DISTINCT', 'ALL']);
});

test('syntax: a cursor after a broken part of the statement still gets a result', () => {
	includesAll(syntaxAt('SELECT a, , | FROM t').positions, ['column']);
	includesAll(syntaxAt('SELECT FROM WHERE x = |').positions, ['column']);
});

test('suggest: without a schema and without knowledge, a WHERE position gives only names of the statement and keywords', () => {
	const list = suggestAt('SELECT * FROM users WHERE |');
	assert.ok(list.suggestions.every((suggestion) => suggestion.kind === 'keyword' || suggestion.origin === 'statement'));
	includesAll(labels(list), ['users', 'NOT', 'EXISTS', 'CASE']);
});

// Statement scope

test('scope: the select list before FROM sees the FROM clause', () => {
	const result = scopeAt('SELECT | FROM users u');
	assert.deepEqual(result.relations, [{ kind: 'table', name: 'users', alias: 'u' }]);
	includesAll(result.positions, ['column']);
});

test('scope: a join gives both relations', () => {
	const result = scopeAt('SELECT u.| FROM users u JOIN orders o ON o.user_id = u.id');
	assert.deepEqual(relationNames(result.relations), ['table:u', 'table:o']);
});

test('scope: a CTE reference gets the columns of the CTE', () => {
	const text = 'WITH recent AS (SELECT id, total FROM orders) SELECT r.| FROM recent r';
	const result = scopeAt(text);
	assert.deepEqual(result.relations, [{ kind: 'cte', name: 'recent', alias: 'r', columns: ['id', 'total'] }]);
	assert.deepEqual(result.commonTableExpressions, [{ kind: 'cte', name: 'recent', columns: ['id', 'total'] }]);
	assert.deepEqual(labels(suggestAt(text)), ['id', 'total']);
});

test('scope: UPDATE, INSERT and DELETE targets are visible', () => {
	assert.deepEqual(relationNames(scopeAt('UPDATE users SET |').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('INSERT INTO users (|').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('DELETE FROM users WHERE |').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('DELETE FROM users AS x USING orders o WHERE |').relations), ['table:x', 'table:o']);
	assert.deepEqual(relationNames(scopeAt('UPDATE users u SET name = o.| FROM orders o').relations), ['table:u', 'table:o']);
});

test('scope: WHERE and ORDER BY see the FROM clause', () => {
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM users WHERE |').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM users ORDER BY |').relations), ['table:users']);
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM users GROUP BY | HAVING count(*) > 1').relations), ['table:users']);
});

test('scope: a correlated subquery sees the outer alias, innermost first', () => {
	const result = scopeAt('SELECT * FROM users u WHERE EXISTS (SELECT 1 FROM orders o WHERE o.user_id = u.|)');
	assert.deepEqual(relationNames(result.relations), ['table:o', 'table:u']);
});

test('scope: a subquery in FROM gives its alias and the names of its select list', () => {
	const result = scopeAt('SELECT s.| FROM (SELECT id AS x, name, count(*), u.email FROM users u) s');
	assert.deepEqual(result.relations, [{ kind: 'subquery', alias: 's', columns: ['x', 'name', 'email'] }]);
	assert.deepEqual(labels(suggestAt('SELECT s.| FROM (SELECT id AS x FROM users) AS s')), ['x']);
});

test('scope: a subquery in FROM sees the items next to it only with LATERAL', () => {
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM users u, (SELECT | FROM orders) o').relations), ['table:orders']);
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM users u, LATERAL (SELECT | FROM orders) o').relations), ['table:orders', 'table:u']);
});

test('scope: a later CTE sees the earlier ones, and not itself without RECURSIVE', () => {
	const result = scopeAt('WITH a AS (SELECT 1 AS x), b AS (SELECT | FROM a) SELECT 1');
	assert.deepEqual(result.commonTableExpressions, [{ kind: 'cte', name: 'a', columns: ['x'] }]);
	assert.deepEqual(result.relations, [{ kind: 'cte', name: 'a', columns: ['x'] }]);
});

test('scope: a recursive CTE sees itself', () => {
	const result = scopeAt('WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM t WHERE |) SELECT * FROM t');
	assert.deepEqual(result.relations, [{ kind: 'cte', name: 't', columns: ['n'] }]);
});

test('scope: the main query sees all CTEs, and a relation position offers them', () => {
	const text = 'WITH a AS (SELECT 1 AS x), b AS (SELECT 2 AS y) SELECT * FROM |';
	assert.deepEqual(scopeAt(text).commonTableExpressions.map((expression) => expression.name), ['a', 'b']);
	assert.deepEqual(scopeAt(text).relations, []);
	assert.deepEqual(labels(suggestAt(text), 'cte'), ['a', 'b']);
});

test('scope: a function in FROM gives its alias and column names', () => {
	assert.deepEqual(scopeAt('SELECT g.| FROM generate_series(1, 3) AS g(n)').relations, [{ kind: 'function', alias: 'g', columns: ['n'] }]);
});

test('scope: MERGE sees its target and its source', () => {
	assert.deepEqual(relationNames(scopeAt('MERGE INTO users u USING orders o ON o.user_id = u.| WHEN MATCHED THEN DELETE').relations), ['table:u', 'table:o']);
});

test('scope: a schema-qualified table keeps its schema', () => {
	assert.deepEqual(scopeAt('SELECT | FROM audit.log').relations, [{ kind: 'table', name: 'log', schema: 'audit' }]);
});

test('scope: a cursor inside a broken statement still sees the FROM clause', () => {
	assert.deepEqual(relationNames(scopeAt('SELECT u.| FROM users u WHERE AND').relations), ['table:u']);
	assert.deepEqual(relationNames(scopeAt('SELECT a, | FROM users u WHERE id = ').relations), ['table:u']);
	assert.deepEqual(relationNames(scopeAt('SELECT (| FROM users u').relations), ['table:u']);
});

test('scope: only the statement at the cursor counts', () => {
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM orders; SELECT | FROM users').relations), ['table:users']);
});

test('scope: the word at the cursor is no relation', () => {
	assert.deepEqual(scopeAt('SELECT * FROM |').relations, []);
	assert.deepEqual(scopeAt('SELECT * FROM us|').relations, []);
});

test('scope: suggest gives aliases and keywords at a column position', () => {
	const list = suggestAt('SELECT | FROM users u');
	assert.equal(list.suggestions[0].label, 'u');
	assert.equal(list.suggestions[0].kind, 'alias');
	includesAll(labels(list, 'keyword'), ['DISTINCT', 'CASE']);
	assert.deepEqual(labels(list, 'column'), []);
});

// Schema

test('schema: a column position gets the columns, the alias and the functions, then the keywords', () => {
	const list = suggestAt('SELECT | FROM users u', schema);
	const found = labels(list);
	includesAll(labels(list, 'column'), ['id', 'name', 'Email']);
	includesNone(labels(list, 'column'), ['user_id', 'total']);
	includesAll(labels(list, 'alias'), ['u']);
	includesAll(labels(list, 'function'), ['now', 'lower']);
	assert.equal(list.suggestions[0].kind, 'column');
	assert.ok(found.indexOf('u') < found.indexOf('now'));
	assert.ok(found.indexOf('now') < found.indexOf('DISTINCT'));
});

test('schema: a name that needs quotes gets an insert text', () => {
	const list = suggestAt('SELECT | FROM users u', schema);
	assert.equal(list.suggestions.find((suggestion) => suggestion.label === 'Email')?.insertText, '"Email"');
	assert.equal(list.suggestions.find((suggestion) => suggestion.label === 'user')?.insertText, '"user"');
	assert.equal(list.suggestions.find((suggestion) => suggestion.label === 'id')?.insertText, undefined);
	assert.equal(suggestAt('SELECT * FROM |', schema).suggestions.find((suggestion) => suggestion.label === 'Order Items')?.insertText, '"Order Items"');
});

test('schema: after alias. only the columns of that relation', () => {
	const list = suggestAt('SELECT u.| FROM users u JOIN orders o ON o.user_id = u.id', schema);
	assert.deepEqual(labels(list), ['id', 'name', 'Email', 'user']);
	assert.deepEqual(labels(suggestAt('SELECT * FROM users u JOIN orders o ON o.|', schema)), ['id', 'user_id', 'total']);
});

test('schema: a relation position gets the relations first, then the schemas', () => {
	const list = suggestAt('SELECT * FROM |', schema);
	const found = labels(list);
	includesAll(labels(list, 'relation'), ['users', 'orders', 'Order Items']);
	includesAll(labels(list, 'schema'), ['public', 'audit']);
	includesNone(labels(list, 'relation'), ['log']);
	assert.equal(list.suggestions[0].kind, 'relation');
	assert.ok(found.indexOf('orders') < found.indexOf('audit'));
	assert.ok(found.indexOf('audit') < found.indexOf('LATERAL'));
});

test('schema: after schema. the relations of that schema', () => {
	assert.deepEqual(labels(suggestAt('SELECT * FROM audit.|', schema), 'relation'), ['log']);
	assert.deepEqual(labels(suggestAt('SELECT * FROM public.us|', schema)), ['users']);
});

test('schema: a CTE comes before the tables at a relation position', () => {
	const list = suggestAt('WITH recent AS (SELECT id FROM orders) SELECT * FROM |', schema);
	assert.equal(list.suggestions[0].label, 'recent');
	assert.equal(list.suggestions[0].kind, 'cte');
});

test('schema: the columns of a CTE and of a subquery come from the query text', () => {
	assert.deepEqual(labels(suggestAt('WITH recent AS (SELECT id, total FROM orders) SELECT r.| FROM recent r', schema)), ['id', 'total']);
	assert.deepEqual(labels(suggestAt('SELECT x.| FROM (SELECT id AS x1 FROM users) x', schema)), ['x1']);
});

test('schema: the prefix filters case-insensitive, and a match with the same case comes first', () => {
	const list = suggestAt('SELECT * FROM users WHERE na|me = 1', schema);
	assert.deepEqual(list.replace, { start: 26, end: 30 });
	assert.equal(list.suggestions[0].label, 'name');
	includesAll(labels(list), ['NATIONAL']);
	includesNone(labels(list), ['id', 'Email']);
	const upper = labels(suggestAt('SELECT E| FROM users', schema));
	assert.equal(upper[0], 'Email');
	includesAll(upper, ['EXISTS', 'EXTRACT']);
});

test('schema: a fully qualified column prefix reads the schema relation', () => {
	assert.deepEqual(labels(suggestAt('SELECT public.users.| FROM public.users', schema)), ['id', 'name', 'Email', 'user']);
	assert.deepEqual(labels(suggestAt('SELECT a.| FROM audit.log a', schema)), ['at', 'message']);
});

test('schema: a type position gets the types of the schema and the type keywords', () => {
	const list = suggestAt('CREATE TABLE t (a |', schema);
	assert.equal(list.suggestions[0].label, 'mood');
	includesAll(labels(list, 'keyword'), ['INTEGER', 'VARCHAR']);
});

test('schema: the search path decides which relations need no qualifier', () => {
	const list = suggestAt('SELECT * FROM |', { ...schema, searchPath: ['audit'] });
	assert.deepEqual(labels(list, 'relation'), ['log']);
	assert.deepEqual(labels(suggestAt('SELECT | FROM log', { ...schema, searchPath: ['audit'] }), 'column'), ['at', 'message']);
});

test('schema: UPDATE SET and the INSERT column list get the target columns', () => {
	assert.deepEqual(labels(suggestAt('UPDATE users SET |', schema), 'column'), ['id', 'name', 'Email', 'user']);
	assert.deepEqual(labels(suggestAt('INSERT INTO orders (|', schema), 'column'), ['id', 'user_id', 'total']);
});

test('schema: a correlated subquery offers the columns of both queries', () => {
	const found = labels(suggestAt('SELECT * FROM users u WHERE EXISTS (SELECT 1 FROM orders o WHERE o.user_id = |)', schema), 'column');
	includesAll(found, ['user_id', 'total', 'name', 'Email']);
	assert.ok(found.indexOf('total') < found.indexOf('name'));
});

const longQuery = `WITH recent_orders AS (
	SELECT o.id, o.user_id, o.total, o.created_at
	FROM orders o
	WHERE o.created_at > now() - interval '30 days'
),
order_totals AS (
	SELECT user_id, sum(total) AS total_amount, count(*) AS order_count
	FROM recent_orders
	GROUP BY user_id
)
SELECT
	u.id,
	u.name,
	u.email,
	t.total_amount,
	t.order_count,
	CASE WHEN t.total_amount > 1000 THEN 'gold'
		WHEN t.total_amount > 100 THEN 'silver'
		ELSE 'bronze' END AS tier,
	(SELECT max(r.total) FROM recent_orders r WHERE r.user_id = u.id) AS largest,
	coalesce(u.nickname, u.name) AS display_name
FROM users u
JOIN order_totals t ON t.user_id = u.id
LEFT JOIN audit.log l ON l.message = u.name
WHERE u.active
	AND u.created_at < now()
	AND t.order_count > 2
	AND u.| = 1
ORDER BY t.total_amount DESC
LIMIT 50`;

test('suggest: the time per call on a 30-line query', (context) => {
	assert.equal(longQuery.split('\n').length, 30);
	const [source, offset] = cursor(longQuery);
	for (const [name, description] of [['without a schema', undefined], ['with a schema', schema]] as const) {
		for (let index = 0; index < 20; index++) suggest(source, offset, description);
		const times: number[] = [];
		for (let index = 0; index < 100; index++) {
			const started = performance.now();
			suggest(source, offset, description);
			times.push(performance.now() - started);
		}
		times.sort((left, right) => left - right);
		context.diagnostic(`suggest ${name}: median ${times[50].toFixed(3)} ms, p90 ${times[90].toFixed(3)} ms`);
	}
	// The text uses u.email, u.nickname, u.active and u.created_at, which the schema does not have.
	assert.deepEqual(labels(suggest(source, offset, schema)), ['id', 'name', 'Email', 'user']);
});

// Document knowledge

function detailOf(list: SuggestionList, label: string): string | undefined {
	return list.suggestions.find((suggestion) => suggestion.label === label)?.detail;
}

test('document: a CREATE TABLE earlier in the text gives the columns later', () => {
	const list = suggestAt('create table audit_log (id bigint, actor text, action text, at timestamptz);\nselect | from audit_log');
	assert.deepEqual(labels(list, 'column'), ['id', 'actor', 'action', 'at']);
	assert.equal(list.suggestions[0].origin, 'definition');
	assert.equal(detailOf(list, 'actor'), 'text, defined in this text');
});

test('document: a CREATE TABLE after the cursor counts too', () => {
	assert.deepEqual(labels(suggestAt('select a.| from audit_log a;\ncreate table audit_log (id int, actor text)')), ['id', 'actor']);
});

test('document: ALTER TABLE ADD COLUMN, DROP COLUMN and RENAME change the columns', () => {
	const text = 'create table t (a int, b int); alter table t add column c text; alter table t drop column a; alter table t rename column b to bb;\nselect t.| from t';
	assert.deepEqual(labels(suggestAt(text)), ['bb', 'c']);
});

test('document: DROP TABLE and RENAME TO change the relations at a relation position', () => {
	const found = labels(suggestAt('create table old_name (a int); create table gone (b int); drop table gone; alter table old_name rename to new_name;\nselect * from |'), 'relation');
	assert.deepEqual(found, ['new_name']);
});

test('document: a view and CREATE TABLE AS give their output columns', () => {
	assert.deepEqual(labels(suggestAt('create view v as select id, name as label from users;\nselect v.| from v')), ['id', 'label']);
	assert.deepEqual(labels(suggestAt('create table snapshot as select 1 as one, 2 as two;\nselect s.| from snapshot s')), ['one', 'two']);
	assert.equal(detailOf(suggestAt('create view v as select 1 as x;\nselect * from |'), 'v'), 'view, defined in this text');
});

test('document: INSERT and UPDATE elsewhere in the text show used columns', () => {
	const text = "insert into events (kind, payload) values (1, '{}');\nupdate events set seen = true;\nselect | from events";
	const list = suggestAt(text);
	assert.deepEqual(labels(list, 'column'), ['kind', 'payload', 'seen']);
	assert.equal(detailOf(list, 'kind'), 'used in this text');
	assert.equal(list.suggestions[0].origin, 'usage');
});

test('document: qualified references and single-relation queries show used columns', () => {
	const text = 'select o.total from orders o;\nselect status from orders where placed_at > now();\nselect | from orders';
	assert.deepEqual(labels(suggestAt(text), 'column'), ['total', 'status', 'placed_at']);
});

test('document: no column is learned from a CTE alias', () => {
	const text = 'with r as (select 1 as x) select r.x, r.ghost from r;\nselect * from orders o where o.|';
	assert.deepEqual(labels(suggestAt(text)), []);
	assert.deepEqual(labels(suggestAt('with r as (select 1 as x) select r.ghost from r;\nselect * from |'), 'relation'), []);
});

test('document: the word being typed does not suggest itself', () => {
	assert.deepEqual(labels(suggestAt('select stat| from orders'), 'column'), []);
	assert.deepEqual(labels(suggestAt('select * from ord|'), 'relation'), []);
	assert.deepEqual(labels(suggestAt('select status from orders;\nselect stat| from orders'), 'column'), ['status']);
});

test('document: a broken statement elsewhere in the text does not break anything', () => {
	const text = 'create table a (x int);\nselect from where (((;\nselect a.| from a;\ninsert into';
	assert.deepEqual(labels(suggestAt(text)), ['x']);
});

test('document: with a schema, the schema columns come first, the columns that the text defines follow, and used columns that the schema lacks are left out', () => {
	const text = 'alter table users add column last_seen timestamptz;\nselect u.nickname from users u;\nselect u.| from users u';
	const list = suggestAt(text, schema);
	assert.deepEqual(labels(list), ['id', 'name', 'Email', 'user', 'last_seen']);
	assert.deepEqual(
		list.suggestions.map((suggestion) => suggestion.origin),
		['schema', 'schema', 'schema', 'schema', 'definition'],
	);
	assert.equal(detailOf(list, 'id'), 'integer');
	assert.equal(detailOf(list, 'last_seen'), 'timestamptz, defined in this text');
});

test('document: with a schema, the column order is schema, then definition, then usage', () => {
	const text = 'create table notes (like base_notes, body text);\nselect n.color from notes n;\nselect | from users u, notes n';
	const found = labels(suggestAt(text, schema), 'column');
	assert.ok(found.indexOf('Email') < found.indexOf('body'));
	assert.ok(found.indexOf('body') < found.indexOf('color'));
});

test('document: with a schema, a relation that only the text knows is listed after the schema relations', () => {
	const list = suggestAt('create table audit_log (id int);\nselect * from |', schema);
	const found = labels(list, 'relation');
	assert.deepEqual(found, ['users', 'orders', 'Order Items', 'audit_log']);
	assert.equal(detailOf(list, 'audit_log'), 'table, defined in this text');
	assert.equal(detailOf(list, 'users'), 'table in public');
	assert.deepEqual(labels(suggestAt('select * from users;\nselect * from |', schema), 'relation'), ['users', 'orders', 'Order Items']);
});

test('document: with a schema, a misspelled name in the text is not suggested', () => {
	assert.deepEqual(labels(suggestAt('select emial from users;\nselect u.| from users u', schema)), ['id', 'name', 'Email', 'user']);
	assert.deepEqual(labels(suggestAt('select emial from users where |', schema), 'column'), ['id', 'name', 'Email', 'user']);
	assert.deepEqual(labels(suggestAt('select * from userz;\nselect * from |', schema), 'relation'), ['users', 'orders', 'Order Items']);
	assert.deepEqual(labels(suggestAt('select emial from users;\nselect u.| from users u')), ['emial']);
	assert.deepEqual(labels(suggestAt('select * from userz;\nselect * from |'), 'relation'), ['userz']);
});

test('document: a used relation stays when the description lacks its schema', () => {
	assert.deepEqual(labels(suggestAt('select * from userz;\nselect * from |', { schemas: [] }), 'relation'), ['userz']);
	assert.deepEqual(labels(suggestAt('select * from billing.invoices;\nselect * from billing.|', schema), 'relation'), ['invoices']);
});

test('document: types and functions from the text at a type and a function position', () => {
	const text = "create type mood2 as enum ('a');\ncreate domain positive as int;\ncreate function score(x int) returns int as 'x' language sql;\n";
	assert.deepEqual(labels(suggestAt(`${text}create table t (a |`), 'type'), ['mood2', 'positive']);
	const list = suggestAt(`${text}select | from t`);
	assert.deepEqual(labels(list, 'function'), ['score']);
	assert.equal(detailOf(list, 'score'), '(x int) returns int, defined in this text');
	assert.deepEqual(labels(suggestAt(`${text}create table t (a |`, schema), 'type'), ['mood', 'mood2', 'positive']);
});

test('document: schema-qualified names of the text after schema.', () => {
	const text = "create schema billing;\ncreate table billing.invoices (id int, total numeric);\nselect util.slugify('x');\n";
	assert.deepEqual(labels(suggestAt(`${text}select * from billing.|`)), ['invoices']);
	assert.deepEqual(labels(suggestAt(`${text}select i.| from billing.invoices i`)), ['id', 'total']);
	assert.deepEqual(labels(suggestAt(`${text}select util.|`), 'function'), ['slugify']);
	includesAll(labels(suggestAt(`${text}select * from |`), 'schema'), ['billing', 'util']);
	assert.deepEqual(labels(suggestAt(`${text}select * from |`), 'relation'), []);
});

test('document: a relation of the text on the search path needs no qualifier', () => {
	assert.deepEqual(labels(suggestAt('create table public.items (sku text);\nselect | from items'), 'column'), ['sku']);
	assert.deepEqual(labels(suggestAt('create table public.items (sku text);\nselect * from |'), 'relation'), ['items']);
});

test('document: relation. before the FROM clause gives the columns of that relation', () => {
	assert.deepEqual(labels(suggestAt('create table t (a int, b int);\nselect t.|'), 'column'), ['a', 'b']);
	assert.deepEqual(labels(suggestAt('select orders.|', schema), 'column'), ['id', 'user_id', 'total']);
});

test('document: names of the statement have the origin "statement", keywords have none', () => {
	const list = suggestAt('with r as (select 1 as x) select | from r');
	assert.equal(list.suggestions.find((suggestion) => suggestion.label === 'x')?.origin, 'statement');
	assert.equal(list.suggestions.find((suggestion) => suggestion.label === 'r')?.origin, 'statement');
	assert.equal(list.suggestions.find((suggestion) => suggestion.kind === 'keyword')?.origin, undefined);
});

/** The schema and the relation of each suggestion of a kind, by label. */
function ownersOf(list: SuggestionList, kind: string): Record<string, unknown> {
	return Object.fromEntries(list.suggestions.filter((suggestion) => suggestion.kind === kind).map((suggestion) => [suggestion.label, { schema: suggestion.schema, relation: suggestion.relation }]));
}

test('schema: a relation, a function and a type carry their schema, and a column carries its relation', () => {
	const relations = ownersOf(suggestAt('SELECT * FROM |', { ...schema, searchPath: ['public', 'audit'] }), 'relation');
	assert.deepEqual(relations.users, { schema: 'public', relation: undefined });
	assert.deepEqual(relations.log, { schema: 'audit', relation: undefined });
	assert.deepEqual(ownersOf(suggestAt('SELECT audit.|', schema), 'function').log_event, { schema: 'audit', relation: undefined });
	assert.deepEqual(ownersOf(suggestAt('CREATE TABLE t (a |', schema), 'type').mood, { schema: 'public', relation: undefined });
	const columns = ownersOf(suggestAt('SELECT | FROM users u JOIN audit.log l ON true', schema), 'column');
	assert.deepEqual(columns.name, { schema: undefined, relation: { name: 'users', schema: 'public' } });
	assert.deepEqual(columns.message, { schema: undefined, relation: { name: 'log', schema: 'audit' } });
	assert.deepEqual(ownersOf(suggestAt('SELECT orders.|', schema), 'column').total, { schema: undefined, relation: { name: 'orders', schema: 'public' } });
});

test('document: the schema and the relation of a fact from the text, when the text gives them', () => {
	const text = 'create table billing.invoices (id int);\ncreate table notes (body text);\ncreate function util.slugify(x text) returns text as $$ x $$ language sql;\n';
	assert.deepEqual(ownersOf(suggestAt(`${text}select * from billing.|`), 'relation').invoices, { schema: 'billing', relation: undefined });
	assert.deepEqual(ownersOf(suggestAt(`${text}select | from notes`), 'column').body, { schema: undefined, relation: { name: 'notes' } });
	assert.deepEqual(ownersOf(suggestAt(`${text}select i.| from billing.invoices i`), 'column').id, { schema: undefined, relation: { name: 'invoices', schema: 'billing' } });
	assert.deepEqual(ownersOf(suggestAt(`${text}select util.|`), 'function').slugify, { schema: 'util', relation: undefined });
	assert.deepEqual(ownersOf(suggestAt(`${text}select * from |`), 'relation').notes, { schema: undefined, relation: undefined });
	const statementColumns = ownersOf(suggestAt('with r as (select 1 as x) select | from r, (select 2 as y) s'), 'column');
	assert.deepEqual(statementColumns.x, { schema: undefined, relation: { name: 'r' } });
	assert.deepEqual(statementColumns.y, { schema: undefined, relation: undefined });
});

test('document: readDocument shows the same facts that suggest uses', () => {
	const knowledge: DocumentKnowledge = readDocument('create table t (a int); select t.b from t');
	assert.deepEqual(knowledge.relations.map((relation) => relation.name), ['t']);
});

// An unqualified column of the single relation in scope

/** The first suggestions as "kind:label", from the pure functions and from an instance, which must agree. */
function firstOf(text: string, count: number): string[] {
	const [source, offset] = cursor(text);
	const pure = suggest(source, offset).suggestions.slice(0, count).map((suggestion) => `${suggestion.kind}:${suggestion.label}`);
	const instance = createDocument(source).suggest(offset).suggestions.slice(0, count).map((suggestion) => `${suggestion.kind}:${suggestion.label}`);
	assert.deepEqual(instance, pure);
	return pure;
}

const others = '\nselect * from products;\ninsert into orders (total) values (1);';

test('document: the statement at the cursor gives its unqualified column of the single relation', () => {
	assert.deepEqual(firstOf(`SELECT id from categories where |;${others}`, 2), ['column:id', 'relation:categories']);
	assert.deepEqual(firstOf('SELECT id from categories where |;', 2), ['column:id', 'relation:categories']);
	assert.deepEqual(firstOf('SELECT id from categories where |', 2), ['column:id', 'relation:categories']);
	assert.deepEqual(firstOf('SELECT id from categories where i|;', 1), ['column:id']);
});

test('document: an unqualified column of a complete statement is known in another statement', () => {
	assert.deepEqual(firstOf('SELECT id FROM categories WHERE id = 1;\nselect * from categories where |;', 2), ['column:id', 'relation:categories']);
});

test('document: a qualified column with an alias is known at the cursor', () => {
	assert.deepEqual(firstOf('SELECT c.id FROM categories c WHERE |;', 2), ['column:id', 'alias:c']);
});

test('document: with two relations in scope an unqualified column belongs to neither', () => {
	assert.deepEqual(labels(suggestAt('SELECT id FROM categories, products WHERE |;'), 'column'), []);
	assert.deepEqual(labels(suggestAt('SELECT id FROM categories c JOIN products p ON |;'), 'column'), []);
});

test('document: an alias of the select list is no column, the column that it selects is one', () => {
	assert.deepEqual(firstOf('SELECT id AS x FROM categories ORDER BY |;', 2), ['column:x', 'column:id']);
	assert.deepEqual(columnsOf('SELECT id AS x FROM categories ORDER BY x', 'categories'), ['id']);
	assert.deepEqual(columnsOf('SELECT id AS x FROM categories GROUP BY x', 'categories'), ['id']);
	assert.deepEqual(columnsOf('SELECT id AS id FROM categories WHERE id = 1', 'categories'), ['id']);
});

test('document: an alias of a nested query does not hide a column of the outer query', () => {
	assert.deepEqual(columnsOf('SELECT id FROM categories WHERE id IN (SELECT x AS id FROM o)', 'categories'), ['id']);
});

test('document: a CTE column or a subquery output does not become a column of a real table', () => {
	assert.deepEqual(columnsOf('WITH c AS (SELECT 1 AS y) SELECT (SELECT y FROM t) FROM c', 't'), []);
	assert.deepEqual(columnsOf('SELECT (SELECT y FROM t) FROM (SELECT 1 AS y) s', 't'), []);
});

test('document: a broken statement gives the unqualified columns of its single relation', () => {
	assert.deepEqual(columnsOf('SELECT id FROM categories WHERE id = SELECT', 'categories'), ['id']);
	assert.deepEqual(columnsOf('SELECT id, FROM categories WHERE', 'categories'), ['id']);
	assert.deepEqual(columnsOf('SELECT id FROM categories WHERE id IN (SELECT name FROM o WHERE', 'o'), ['name']);
	assert.deepEqual(columnsOf('SELECT id FROM categories WHERE id IN (SELECT name FROM o WHERE', 'categories'), ['id']);
	assert.deepEqual(columnsOf('SELECT id FROM categories, products WHERE', 'categories'), []);
	assert.deepEqual(columnsOf('UPDATE categories SET name = 1 WHERE id =', 'categories'), ['id', 'name']);
});

function columnsOf(text: string, name: string): string[] | undefined {
	return readDocument(text).relations.find((relation) => relation.name === name)?.columns.map((column) => column.name);
}

// Names of the session

const prepared = 'prepare items_of_order (integer) as select * from order_items where order_id = $1;\n';

test('session: DEALLOCATE offers the prepared statements first, then ALL and PREPARE', () => {
	assert.deepEqual(firstOf(`${prepared}deallocate |`, 3), ['preparedStatement:items_of_order', 'keyword:ALL', 'keyword:PREPARE']);
	assert.deepEqual(firstOf(`${prepared}deallocate prepare |`, 2), ['preparedStatement:items_of_order', 'keyword:ALL']);
	assert.equal(suggestAt(`${prepared}deallocate |`).suggestions[0].detail, 'prepared in this text');
});

test('session: EXECUTE, EXPLAIN EXECUTE and CREATE TABLE AS EXECUTE offer the prepared statements', () => {
	assert.deepEqual(firstOf(`${prepared}execute |`, 1), ['preparedStatement:items_of_order']);
	assert.deepEqual(firstOf(`${prepared}explain execute |`, 1), ['preparedStatement:items_of_order']);
	assert.deepEqual(firstOf(`${prepared}create table copy_of_items as execute |`, 1), ['preparedStatement:items_of_order']);
	assert.deepEqual(firstOf(`${prepared}execute items|`, 1), ['preparedStatement:items_of_order']);
});

test('session: a PREPARE after the cursor counts too', () => {
	assert.deepEqual(firstOf(`execute |;\n${prepared}`, 1), ['preparedStatement:items_of_order']);
});

test('session: DEALLOCATE removes a name for the later statements, and a new PREPARE brings it back', () => {
	assert.deepEqual(labels(suggestAt(`${prepared}deallocate items_of_order;\nexecute |`), 'preparedStatement'), []);
	assert.deepEqual(labels(suggestAt(`${prepared}deallocate all;\nexecute |`), 'preparedStatement'), []);
	assert.deepEqual(labels(suggestAt(`execute |;\ndeallocate all;\n${prepared}`), 'preparedStatement'), ['items_of_order']);
	assert.deepEqual(labels(suggestAt(`${prepared}deallocate items_of_order;\n${prepared}execute |`), 'preparedStatement'), ['items_of_order']);
});

const declared = 'declare recent_orders cursor for select * from orders;\n';

test('session: FETCH, MOVE and CLOSE offer the cursors', () => {
	assert.deepEqual(firstOf(`${declared}fetch next from |`, 1), ['cursor:recent_orders']);
	assert.deepEqual(firstOf(`${declared}move in |`, 1), ['cursor:recent_orders']);
	assert.deepEqual(firstOf(`${declared}fetch 5 from |`, 1), ['cursor:recent_orders']);
	assert.deepEqual(firstOf(`${declared}close |`, 2), ['cursor:recent_orders', 'keyword:ALL']);
});

test('session: WHERE CURRENT OF offers the cursors', () => {
	assert.deepEqual(firstOf(`${declared}update orders set status = 'seen' where current of |`, 1), ['cursor:recent_orders']);
	assert.deepEqual(firstOf(`${declared}delete from orders where current of |`, 1), ['cursor:recent_orders']);
});

test('session: CLOSE removes a cursor and CLOSE ALL removes all', () => {
	assert.deepEqual(labels(suggestAt(`${declared}close recent_orders;\nclose |`), 'cursor'), []);
	assert.deepEqual(labels(suggestAt(`${declared}close all;\nfetch from |`), 'cursor'), []);
});

test('session: RELEASE and ROLLBACK TO offer the savepoints', () => {
	const text = 'savepoint before_import;\n';
	assert.deepEqual(firstOf(`${text}release |`, 2), ['savepoint:before_import', 'keyword:SAVEPOINT']);
	assert.deepEqual(firstOf(`${text}release savepoint |`, 1), ['savepoint:before_import']);
	assert.deepEqual(firstOf(`${text}rollback to |`, 2), ['savepoint:before_import', 'keyword:SAVEPOINT']);
	assert.deepEqual(firstOf(`${text}rollback work to savepoint |`, 1), ['savepoint:before_import']);
	assert.deepEqual(firstOf(`${text}rollback transaction to |`, 1), ['savepoint:before_import']);
});

test('session: LISTEN, NOTIFY and UNLISTEN offer the channels of LISTEN and NOTIFY', () => {
	const text = "listen order_events;\nnotify stock_events, 'low';\n";
	assert.deepEqual(firstOf(`${text}listen |`, 2), ['channel:order_events', 'channel:stock_events']);
	assert.deepEqual(firstOf(`${text}notify |`, 2), ['channel:order_events', 'channel:stock_events']);
	assert.deepEqual(firstOf(`${text}unlisten |`, 2), ['channel:order_events', 'channel:stock_events']);
});

test('session: a name that a statement defines is not offered at the definition, nor at a plain name position', () => {
	const text = `${prepared}${declared}savepoint before_import;\nlisten order_events;\n`;
	const sessionKinds = ['preparedStatement', 'cursor', 'savepoint', 'channel'];
	for (const position of ['prepare |', 'declare |', 'savepoint |', 'alter table orders rename to |', 'create index | on orders (id)', 'select * from orders |']) {
		const kinds = suggestAt(`${text}${position}`).suggestions.map((suggestion) => suggestion.kind);
		includesNone(kinds, sessionKinds);
	}
});

test('session: the knowledge lists the session names with their origins', () => {
	const knowledge = readDocument(`${prepared}${declared}savepoint before_import;\nlisten order_events;`);
	assert.deepEqual(knowledge.preparedStatements, [{ name: 'items_of_order', origin: 'definition' }]);
	assert.deepEqual(knowledge.cursors, [{ name: 'recent_orders', origin: 'definition' }]);
	assert.deepEqual(knowledge.savepoints, [{ name: 'before_import', origin: 'definition' }]);
	assert.deepEqual(knowledge.channels, [{ name: 'order_events', origin: 'usage' }]);
});

test('session: the session names keep the relations of the prepared query', () => {
	assert.deepEqual(readDocument(prepared).relations.map((relation) => `${relation.name}[${relation.columns.map((column) => column.name)}]`), ['order_items[order_id]']);
});

// The implicit pg_catalog

const withCatalog: SchemaDescription = {
	schemas: [
		...schema.schemas,
		{
			name: 'pg_catalog',
			relations: [{ name: 'pg_class', kind: 'table', columns: [{ name: 'relname' }, { name: 'relkind' }] }, { name: 'users', kind: 'view', columns: [{ name: 'catalog_column' }] }],
			functions: [{ name: 'count' }],
			types: ['int4'],
		},
	],
	searchPath: ['public'],
};

test('pg_catalog: a search path without it still finds its relations, functions and types without a qualifier', () => {
	assert.deepEqual(labels(suggestAt('select relk| from pg_class', withCatalog), 'column'), ['relkind']);
	includesAll(labels(suggestAt('select | from users', withCatalog), 'function'), ['count']);
	includesAll(labels(suggestAt('select 1::|', withCatalog), 'type'), ['int4']);
});

test('pg_catalog: its relations come after the relations of the named search path', () => {
	assert.deepEqual(labels(suggestAt('select * from |', withCatalog), 'relation'), ['users', 'orders', 'Order Items', 'pg_class']);
});

test('pg_catalog: it comes first for name resolution, as in Postgres', () => {
	assert.deepEqual(labels(suggestAt('select | from users', withCatalog), 'column').slice(0, 1), ['catalog_column']);
});

test('pg_catalog: a search path that names it keeps its order', () => {
	const named = { ...withCatalog, searchPath: ['public', 'pg_catalog'] };
	assert.deepEqual(labels(suggestAt('select | from users', named), 'column').slice(0, 2), ['id', 'name']);
	const first = { ...withCatalog, searchPath: ['pg_catalog', 'public'] };
	assert.deepEqual(labels(suggestAt('select * from |', first), 'relation').slice(0, 2), ['pg_class', 'users']);
});

test('pg_catalog: without it in the description, nothing changes', () => {
	assert.deepEqual(labels(suggestAt('select * from |', schema), 'relation'), ['users', 'orders', 'Order Items']);
});

// Keyword order, select-list aliases, ambiguous columns and quoted prefixes

test('keywords: the common statement keywords come first at the start of a statement', () => {
	assert.deepEqual(labels(suggestAt('se|')), ['SELECT', 'SET', 'SECURITY']);
	assert.deepEqual(labels(suggestAt('|')).slice(0, 8), ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'WITH', 'CREATE', 'ALTER', 'DROP']);
	// SECURITY LABEL is a statement of Postgres, so the grammar is right to take SECURITY here.
	assert.ok(syntaxAt('|').keywords.includes('SECURITY'));
});

test('keywords: the common clause keywords come first inside a statement, the rest stay alphabetical', () => {
	const keywords = labels(suggestAt('select * from users |', schema), 'keyword');
	assert.deepEqual(keywords.slice(0, 4), ['WHERE', 'JOIN', 'LEFT', 'INNER']);
	const rest = keywords.slice(keywords.indexOf('CROSS') + 1);
	assert.deepEqual(rest, [...rest].sort());
	assert.deepEqual(labels(suggestAt('select * from users where id = 1 o|', schema), 'keyword').slice(0, 3), ['OR', 'ORDER', 'OFFSET']);
});

test('aliases: a select-list alias is a column in ORDER BY and GROUP BY, with the origin statement', () => {
	for (const text of [
		'select name as n from users order by |',
		'select name as n from users group by |',
		'select name as n from users order by id, |',
		'select name as n from users order by | limit 5',
		'select name as n from users order by | for update',
		'select name n from users union select id from orders order by |',
	]) {
		const alias = suggestAt(text, schema).suggestions.find((suggestion) => suggestion.label === 'n');
		assert.deepEqual(alias && { kind: alias.kind, origin: alias.origin }, { kind: 'column', origin: 'statement' }, text);
	}
});

test('aliases: a select-list alias is not offered outside a whole ORDER BY or GROUP BY item', () => {
	for (const text of [
		'select name as n from users where |',
		'select name as n, | from users',
		'select name as n from users order by n + |',
		'select array_agg(name order by |) as n from users',
		'select name as n from users group by rollup (|)',
	]) {
		assert.ok(!labels(suggestAt(text, schema)).includes('n'), text);
	}
});

test('ambiguous columns: a name of two relations gives one qualified entry per relation', () => {
	const list = suggestAt('select | from users u join orders o on o.user_id = u.id', schema);
	const ids = list.suggestions.filter((suggestion) => suggestion.label === 'id');
	assert.deepEqual(
		ids.map((suggestion) => [suggestion.insertText, suggestion.detail, suggestion.relation?.name]),
		[
			['u.id', 'integer, in u', 'users'],
			['o.id', 'in o', 'orders'],
		],
	);
	assert.equal(list.suggestions.find((suggestion) => suggestion.label === 'name')?.insertText, undefined);
	const unnamed = suggestAt('select | from users, "Order Items", orders', schema).suggestions.filter((suggestion) => suggestion.label === 'id');
	assert.deepEqual(unnamed.map((suggestion) => suggestion.insertText), ['users.id', 'orders.id']);
});

test('ambiguous columns: a USING join on the name keeps one plain entry', () => {
	const ids = suggestAt('select | from users join orders using (id)', schema).suggestions.filter((suggestion) => suggestion.label === 'id');
	assert.equal(ids.length, 1);
	assert.equal(ids[0].insertText, undefined);
	assert.deepEqual(completeScope(...cursor('select | from users join orders using (id, name)')).usingColumns, ['id', 'name']);
});

test('quoted prefix: the replace range starts at the quote, and the names are inserted with quotes', () => {
	const [source, offset] = cursor('select * from "Ord|');
	const list = suggest(source, offset, schema);
	assert.deepEqual(list.replace, { start: source.indexOf('"'), end: source.length });
	assert.deepEqual(list.suggestions.map((suggestion) => [suggestion.label, suggestion.insertText]), [
		['Order Items', '"Order Items"'],
		['orders', '"orders"'],
	]);
	assert.deepEqual(labels(suggestAt('select * from users where "Em|', schema)), ['Email']);
	assert.deepEqual(suggestAt('select "|').suggestions.filter((suggestion) => suggestion.kind === 'keyword'), []);
	// An unclosed quote makes the lexer read on to the next quote. The range still ends at the end of the typed name.
	for (const text of ['select * from "Ord| where id = 1;\nselect "x" from t', 'select * from "Ord|\nwhere id = 1', 'select * from "Ord|']) {
		assert.deepEqual(suggestAt(text, schema).replace, { start: 14, end: 18 }, text);
	}
	assert.deepEqual(suggestAt('select * from "Or|d where id = 1', schema).replace, { start: 14, end: 18 });
	// The lexer reads `"Na from "` as one closed name, but the unclosed quote at the end shows that the quotes are not in pairs.
	assert.deepEqual(suggestAt('select "Na| from "Order Items"', schema).replace, { start: 7, end: 10 });
	// Between the two quotes that an editor adds, the range holds both of them.
	const empty = suggestAt('select * from "|"', schema);
	assert.deepEqual(empty.replace, { start: 14, end: 16 });
	assert.equal(empty.suggestions[0].insertText, '"users"');
	// Inside a closed quoted name, the range is the whole name. After its closing quote, the name is complete.
	assert.deepEqual(suggestAt('select * from "Ord|er Items"', schema).replace, { start: 14, end: 27 });
	assert.deepEqual(suggestAt('select * from "Order Items"|', schema).replace, { start: 27, end: 27 });
});
