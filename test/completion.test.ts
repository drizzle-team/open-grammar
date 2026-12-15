import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	completeSchema,
	completeScope,
	completeSyntax,
	suggest,
	type CompletionMode,
	type SchemaDescription,
	type ScopeRelation,
	type SuggestionList,
} from '../src/postgres/completion/index.ts';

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

const suggestAt = (text: string, mode: CompletionMode, description: SchemaDescription = schema) => suggest(...cursor(text), mode, description);

function relationNames(relations: readonly ScopeRelation[]): string[] {
	return relations.map((relation) => `${relation.kind}:${relation.alias ?? relation.name ?? ''}`);
}

function includesAll(found: readonly string[], expected: readonly string[]): void {
	for (const item of expected) assert.ok(found.includes(item), `${item} is missing from ${JSON.stringify(found.slice(0, 40))}`);
}

function includesNone(found: readonly string[], unexpected: readonly string[]): void {
	for (const item of unexpected) assert.ok(!found.includes(item), `${item} must not be in ${JSON.stringify(found.slice(0, 40))}`);
}

// Mode "syntax"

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
	assert.deepEqual(labels(suggestAt('sel|', 'syntax')), ['SELECT']);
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

test('syntax: suggest returns only keywords', () => {
	const list = suggestAt('SELECT * FROM users WHERE |', 'syntax');
	assert.ok(list.suggestions.length > 0);
	assert.ok(list.suggestions.every((suggestion) => suggestion.kind === 'keyword'));
	includesAll(labels(list), ['NOT', 'EXISTS', 'CASE']);
});

// Mode "scope"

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
	assert.deepEqual(labels(suggestAt(text, 'scope')), ['id', 'total']);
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
	assert.deepEqual(labels(suggestAt('SELECT s.| FROM (SELECT id AS x FROM users) AS s', 'scope')), ['x']);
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
	assert.deepEqual(labels(suggestAt(text, 'scope'), 'cte'), ['a', 'b']);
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
	const list = suggestAt('SELECT | FROM users u', 'scope');
	assert.equal(list.suggestions[0].label, 'u');
	assert.equal(list.suggestions[0].kind, 'alias');
	includesAll(labels(list, 'keyword'), ['DISTINCT', 'CASE']);
	assert.deepEqual(labels(list, 'column'), []);
});

// Mode "schema"

test('schema: a column position gets the columns, the alias and the functions, then the keywords', () => {
	const list = suggestAt('SELECT | FROM users u', 'schema');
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
	const list = suggestAt('SELECT | FROM users u', 'schema');
	assert.equal(list.suggestions.find((suggestion) => suggestion.label === 'Email')?.insertText, '"Email"');
	assert.equal(list.suggestions.find((suggestion) => suggestion.label === 'user')?.insertText, '"user"');
	assert.equal(list.suggestions.find((suggestion) => suggestion.label === 'id')?.insertText, undefined);
	assert.equal(suggestAt('SELECT * FROM |', 'schema').suggestions.find((suggestion) => suggestion.label === 'Order Items')?.insertText, '"Order Items"');
});

test('schema: after alias. only the columns of that relation', () => {
	const list = suggestAt('SELECT u.| FROM users u JOIN orders o ON o.user_id = u.id', 'schema');
	assert.deepEqual(labels(list), ['id', 'name', 'Email', 'user']);
	assert.deepEqual(labels(suggestAt('SELECT * FROM users u JOIN orders o ON o.|', 'schema')), ['id', 'user_id', 'total']);
});

test('schema: a relation position gets the relations first, then the schemas', () => {
	const list = suggestAt('SELECT * FROM |', 'schema');
	const found = labels(list);
	includesAll(labels(list, 'relation'), ['users', 'orders', 'Order Items']);
	includesAll(labels(list, 'schema'), ['public', 'audit']);
	includesNone(labels(list, 'relation'), ['log']);
	assert.equal(list.suggestions[0].kind, 'relation');
	assert.ok(found.indexOf('orders') < found.indexOf('audit'));
	assert.ok(found.indexOf('audit') < found.indexOf('LATERAL'));
});

test('schema: after schema. the relations of that schema', () => {
	assert.deepEqual(labels(suggestAt('SELECT * FROM audit.|', 'schema'), 'relation'), ['log']);
	assert.deepEqual(labels(suggestAt('SELECT * FROM public.us|', 'schema')), ['users']);
});

test('schema: a CTE comes before the tables at a relation position', () => {
	const list = suggestAt('WITH recent AS (SELECT id FROM orders) SELECT * FROM |', 'schema');
	assert.equal(list.suggestions[0].label, 'recent');
	assert.equal(list.suggestions[0].kind, 'cte');
});

test('schema: the columns of a CTE and of a subquery come from the query text', () => {
	assert.deepEqual(labels(suggestAt('WITH recent AS (SELECT id, total FROM orders) SELECT r.| FROM recent r', 'schema')), ['id', 'total']);
	assert.deepEqual(labels(suggestAt('SELECT x.| FROM (SELECT id AS x1 FROM users) x', 'schema')), ['x1']);
});

test('schema: the prefix filters case-insensitive, and a match with the same case comes first', () => {
	const list = suggestAt('SELECT * FROM users WHERE na|me = 1', 'schema');
	assert.deepEqual(list.replace, { start: 26, end: 30 });
	assert.equal(list.suggestions[0].label, 'name');
	includesAll(labels(list), ['NATIONAL']);
	includesNone(labels(list), ['id', 'Email']);
	const upper = labels(suggestAt('SELECT E| FROM users', 'schema'));
	assert.equal(upper[0], 'Email');
	includesAll(upper, ['EXISTS', 'EXTRACT']);
});

test('schema: a fully qualified column prefix reads the schema relation', () => {
	assert.deepEqual(labels(suggestAt('SELECT public.users.| FROM public.users', 'schema')), ['id', 'name', 'Email', 'user']);
	assert.deepEqual(labels(suggestAt('SELECT a.| FROM audit.log a', 'schema')), ['at', 'message']);
});

test('schema: a type position gets the types of the schema and the type keywords', () => {
	const list = suggestAt('CREATE TABLE t (a |', 'schema');
	assert.equal(list.suggestions[0].label, 'mood');
	includesAll(labels(list, 'keyword'), ['INTEGER', 'VARCHAR']);
});

test('schema: the search path decides which relations need no qualifier', () => {
	const list = suggestAt('SELECT * FROM |', 'schema', { ...schema, searchPath: ['audit'] });
	assert.deepEqual(labels(list, 'relation'), ['log']);
	assert.deepEqual(labels(completeSchema(...cursor('SELECT | FROM log'), { ...schema, searchPath: ['audit'] }), 'column'), ['at', 'message']);
});

test('schema: UPDATE SET and the INSERT column list get the target columns', () => {
	assert.deepEqual(labels(suggestAt('UPDATE users SET |', 'schema'), 'column'), ['id', 'name', 'Email', 'user']);
	assert.deepEqual(labels(suggestAt('INSERT INTO orders (|', 'schema'), 'column'), ['id', 'user_id', 'total']);
});

test('schema: a correlated subquery offers the columns of both queries', () => {
	const found = labels(suggestAt('SELECT * FROM users u WHERE EXISTS (SELECT 1 FROM orders o WHERE o.user_id = |)', 'schema'), 'column');
	includesAll(found, ['user_id', 'total', 'name', 'Email']);
	assert.ok(found.indexOf('total') < found.indexOf('name'));
});

test('suggest: mode "schema" needs a schema description', () => {
	assert.throws(() => suggest('SELECT ', 7, 'schema'), TypeError);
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
	for (const mode of ['syntax', 'scope', 'schema'] as const) {
		for (let index = 0; index < 20; index++) suggest(source, offset, mode, schema);
		const times: number[] = [];
		for (let index = 0; index < 100; index++) {
			const started = performance.now();
			suggest(source, offset, mode, schema);
			times.push(performance.now() - started);
		}
		times.sort((left, right) => left - right);
		context.diagnostic(`suggest "${mode}": median ${times[50].toFixed(3)} ms, p90 ${times[90].toFixed(3)} ms`);
	}
	assert.deepEqual(labels(suggest(source, offset, 'schema', schema)), ['id', 'name', 'Email', 'user']);
});
