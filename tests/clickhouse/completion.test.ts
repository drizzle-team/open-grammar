import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type SchemaDescription } from '../../dialects/clickhouse/src/index.ts';
import { cursor, includesAll, includesNone, labels, relationNames } from '../kit/completion.ts';

const schema: SchemaDescription = {
	schemas: [
		{
			name: 'default',
			relations: [
				{
					name: 'users',
					kind: 'table',
					columns: [{ name: 'id' }, { name: 'name' }, { name: 'Email' }, { name: 'from' }],
				},
				{ name: 'orders', kind: 'table', columns: [{ name: 'id' }, { name: 'user_id' }, { name: 'total' }] },
				{ name: 'Order Items', kind: 'view', columns: [{ name: 'order_id' }] },
			],
		},
		{ name: 'logs', relations: [{ name: 'events', kind: 'table', columns: [{ name: 'at' }, { name: 'message' }] }] },
	],
};

const syntaxAt = (text: string) => createDocument(cursor(text)[0]).syntaxAt(cursor(text)[1]);
const scopeAt = (text: string) => createDocument(cursor(text)[0]).scopeAt(cursor(text)[1]);
const suggestAt = (text: string, options: { readonly keywordCase?: 'upper' | 'lower' } = {}) =>
	createDocument(cursor(text)[0], { schema, ...options }).suggest(cursor(text)[1]);

test('syntax: the select list is a column and a function position with the keywords of constructs, and no keyword that is a name', () => {
	const result = syntaxAt('SELECT | FROM users u');
	includesAll(result.positions, ['column', 'function']);
	includesAll(result.keywords, ['DISTINCT', 'CASE', 'NOT', 'INTERVAL', 'EXISTS']);
	includesNone(result.keywords, ['SELECT', 'FROM', 'KEY', 'LEFT', 'SETTINGS']);
	includesAll(syntaxAt('SELECT * FROM |').positions, ['relation']);
});

test('syntax: no suggestion inside a string, a comment of ClickHouse or the inline data of INSERT', () => {
	for (
		const text of [
			"SELECT 'a|'",
			'SELECT 1 -- a|',
			'SELECT 1 # a|',
			'SELECT 1 #! a|',
			'INSERT INTO users FORMAT CSV\n1,a|',
			'INSERT INTO users VALUES (1, a|',
		]
	) {
		assert.deepEqual(labels(suggestAt(text)), [], text);
	}
});

test('syntax: the statement after an INSERT with inline data gets its own completion', () => {
	assert.ok(labels(suggestAt('INSERT INTO users FORMAT CSV\n1,a\n\nSELECT * FROM |')).includes('users'));
	// The data of a format other than Values ends at an empty line, so a statement on the next line is still data.
	assert.ok(
		labels(suggestAt('INSERT INTO users FORMAT JSONEachRow {"id": 1}\n\nSELECT | FROM users')).includes('Email'),
	);
	assert.deepEqual(labels(suggestAt('INSERT INTO users FORMAT JSONEachRow {"id": 1}\nSELECT | FROM users')), []);
});

test('scope: a join, a subquery with its outputs, a CTE and the target of a statement without a query', () => {
	assert.deepEqual(relationNames(scopeAt('SELECT | FROM users u JOIN orders o ON o.user_id = u.id').relations), [
		'table:u',
		'table:o',
	]);
	assert.deepEqual(
		relationNames(scopeAt('SELECT * FROM users u JOIN orders o ON | JOIN logs.events e ON 1').relations),
		['table:u', 'table:o'],
	);
	assert.deepEqual(scopeAt('SELECT | FROM (SELECT id AS k, name FROM users) s').relations[0].columns, ['k', 'name']);
	assert.deepEqual(scopeAt('WITH c AS (SELECT id AS k FROM users) SELECT c.| FROM c').relations[0].kind, 'cte');
	assert.deepEqual(relationNames(scopeAt('SELECT * FROM t WHERE x IN (SELECT | FROM orders)').relations), [
		'table:orders',
		'table:t',
	]);
	assert.deepEqual(
		relationNames(scopeAt('SELECT * FROM users WHERE x IN (SELECT 1 FROM (SELECT | FROM orders) AS s)').relations),
		['table:orders'],
	);
	assert.deepEqual(relationNames(scopeAt('ALTER TABLE orders DROP COLUMN |').relations), ['table:orders']);
	assert.deepEqual(scopeAt('SELECT a + 1 AS b FROM users WHERE |').selectAliases.map((alias) => alias.name), ['b']);
});

test('schema: a column position gets the star, the columns, the aliases, the keywords and the functions in their spelling', () => {
	const list = labels(suggestAt('SELECT | FROM users u', { keywordCase: 'upper' }));
	assert.equal(list[0], '*');
	includesAll(list, ['id', 'name', 'Email', 'from', 'DISTINCT', 'toUInt8', 'count', 'arrayMap']);
	includesNone(list, ['TOUINT8', 'COUNT']);
	assert.deepEqual(labels(suggestAt('SELECT u.| FROM users u')), ['id', 'name', 'Email', 'from']);
	assert.equal(
		suggestAt('SELECT * FROM |').suggestions.find((suggestion) => suggestion.label === 'Order Items')?.insertText,
		'`Order Items`',
	);
	assert.ok(labels(suggestAt('SELECT * FROM logs.|')).includes('events'));
	assert.ok(labels(suggestAt('SELECT * FROM n|')).includes('numbers'));
});

test('schema: a name gets quotes only where the parser would read something else', () => {
	const inserted = (text: string, label: string) =>
		suggestAt(text).suggestions.find((suggestion) => suggestion.label === label)?.insertText ?? label;
	assert.equal(inserted('SELECT | FROM users', 'from'), '`from`');
	assert.equal(inserted('SELECT | FROM users', 'Email'), 'Email');
	assert.equal(inserted('SELECT * FROM |', 'Order Items'), '`Order Items`');
	assert.equal(labels(suggestAt('SELECT "Em| FROM users'))[0], 'Email');
});

test('words: engines, formats, settings, codecs and data types come from the server, in their spelling', () => {
	includesAll(labels(suggestAt('CREATE TABLE t (a UInt8) ENGINE = |')), ['MergeTree', 'ReplacingMergeTree', 'Memory']);
	includesAll(labels(suggestAt('SELECT 1 FORMAT |')), ['JSONEachRow', 'PrettyCompact']);
	assert.ok(
		!labels(suggestAt('SELECT 1 FORMAT |')).includes('RowBinaryWithDefaults'),
		'An input format that writes nothing is not offered after SELECT.',
	);
	assert.ok(labels(suggestAt('INSERT INTO users FORMAT |')).includes('RowBinaryWithDefaults'));
	assert.deepEqual(labels(suggestAt('SELECT 1 SETTINGS max_threa|')).slice(0, 1), ['max_threads']);
	assert.ok(labels(suggestAt('SET max_threa|')).includes('max_threads'));
	assert.ok(labels(suggestAt('SELECT 1 SETTINGS max_threads = 1, max_bl|')).includes('max_block_size'));
	assert.ok(labels(suggestAt('CREATE TABLE t (a UInt8 CODEC(ZS|')).includes('ZSTD'));
	includesAll(labels(suggestAt('CREATE TABLE t (a |')), ['UInt8', 'LowCardinality', 'Nullable']);
	assert.ok(labels(suggestAt('SELECT CAST(1 AS Dec|')).includes('Decimal'));
});

test('words: the combinators of an aggregate function come after its whole name only', () => {
	const after = labels(suggestAt('SELECT sum| FROM orders'));
	includesAll(after, ['sum', 'sumIf', 'sumArray', 'sumState', 'sumMerge']);
	assert.deepEqual(labels(suggestAt('SELECT sumI| FROM orders')), ['sumIf']);
	includesNone(labels(suggestAt('SELECT su| FROM orders')), ['sumIf', 'sumArray']);
	includesNone(labels(suggestAt('SELECT | FROM orders')), ['sumIf', 'countIf', 'avgState']);
});

test('columns: the virtual columns come only when the person types their start', () => {
	includesAll(labels(suggestAt('SELECT _pa| FROM users')), ['_part', '_partition_id']);
	includesNone(labels(suggestAt('SELECT | FROM users')), ['_part']);
});

test('keywords: the statement keywords come first, with their phrases', () => {
	includesAll(labels(suggestAt('|')).slice(0, 12), ['SELECT', 'INSERT INTO', 'CREATE TABLE', 'ALTER TABLE']);
	includesAll(labels(suggestAt('SELECT * FROM users |')), [
		'WHERE',
		'PREWHERE',
		'ARRAY JOIN',
		'LEFT JOIN',
		'GROUP BY',
		'SETTINGS',
		'FORMAT',
	]);
});
