import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type SchemaDescription } from '../../dialects/clickhouse/src/index.ts';

// The expected answers come from EXPLAIN QUERY TREE of ClickHouse 26.11.23.9 on the same tables, in the database `p`.
const schema: SchemaDescription = {
	schemas: [
		{
			name: 'p',
			relations: [
				{
					name: 't',
					kind: 'table',
					columns: [{ name: 'a' }, { name: 'arr' }, { name: 'n.x' }, { name: 'n.y' }, { name: 'tup' }, { name: 'm' }, {
						name: 'j',
					}],
				},
				{ name: 'u', kind: 'table', columns: [{ name: 'a' }, { name: 'b' }] },
				{ name: 'v', kind: 'table', columns: [{ name: 'a' }, { name: 'c' }] },
				{ name: 'w', kind: 'view', columns: [{ name: 'k' }] },
			],
		},
		{ name: 'system', relations: [{ name: 'numbers', kind: 'table', columns: [{ name: 'number' }] }] },
	],
	searchPath: ['p'],
};

function messagesOf(sql: string): string[] {
	return createDocument(sql, { schema })
		.nameProblems()
		.map((problem) => problem.message);
}

test('an unknown column, table or qualifier gives the message and the code of the server', () => {
	assert.deepEqual(messagesOf('SELECT zz FROM t'), ['Unknown expression identifier `zz`']);
	assert.deepEqual(messagesOf('SELECT t.zz FROM t'), ['Unknown expression identifier `t.zz`']);
	assert.deepEqual(messagesOf('SELECT x.zz FROM t'), ['Unknown expression identifier `x.zz`']);
	assert.deepEqual(messagesOf('SELECT u.b FROM t'), ['Unknown expression identifier `u.b`']);
	assert.deepEqual(messagesOf('SELECT a FROM nosuch'), ["Unknown table expression identifier 'nosuch'"]);
	assert.deepEqual(messagesOf('SELECT * FROM system.nosuch'), ["Unknown table expression identifier 'system.nosuch'"]);
	const [column] = createDocument('SELECT zz FROM t', { schema }).nameProblems();
	assert.equal(column.code, '47');
	assert.deepEqual([column.start, column.end], [7, 9]);
	assert.equal(createDocument('SELECT a FROM nosuch', { schema }).nameProblems()[0].code, '60');
});

test('every clause of a query checks its names', () => {
	for (
		const clause of [
			'WHERE zz',
			'PREWHERE zz',
			'GROUP BY zz',
			'HAVING zz',
			'ORDER BY zz',
			'QUALIFY zz',
			'LIMIT 1 BY zz',
		]
	) {
		assert.deepEqual(messagesOf(`SELECT a FROM t ${clause}`), ['Unknown expression identifier `zz`'], clause);
	}
	assert.deepEqual(messagesOf('SELECT count() OVER w FROM t WINDOW w AS (PARTITION BY zz)'), [
		'Unknown expression identifier `zz`',
	]);
	assert.deepEqual(messagesOf('SELECT * FROM t JOIN u ON t.a = v.a JOIN v ON 1'), [
		'Unknown expression identifier `v.a`',
	]);
});

test('an alias counts in every clause and in other select items, also inside an expression and in a subquery', () => {
	assert.deepEqual(messagesOf('SELECT a + 1 AS a2 FROM t WHERE a2 > 1'), []);
	assert.deepEqual(messagesOf('SELECT (a + 1 AS b) * b FROM t'), []);
	assert.deepEqual(messagesOf('SELECT b FROM t WHERE (a + 1 AS b) > 0'), []);
	assert.deepEqual(messagesOf('SELECT 1 AS q, q + 1 FROM u'), []);
	assert.deepEqual(messagesOf('SELECT a AS z, (SELECT z) FROM t'), []);
	assert.deepEqual(messagesOf('WITH 1 AS w SELECT w, (SELECT w) FROM t'), []);
	assert.deepEqual(messagesOf('SELECT a AS q FROM t ORDER BY q'), []);
});

test('lambda parameters, ARRAY JOIN aliases and the set of IN are no columns', () => {
	assert.deepEqual(messagesOf('SELECT arrayMap(x -> x + a, arr) FROM t'), []);
	assert.deepEqual(messagesOf('SELECT arrayMap((x, y) -> x + y, arr, arr) FROM t'), []);
	assert.deepEqual(messagesOf('SELECT e FROM t ARRAY JOIN arr AS e'), []);
	assert.deepEqual(messagesOf('SELECT arr, a FROM t ARRAY JOIN arr'), []);
	assert.deepEqual(messagesOf('SELECT x FROM t ARRAY JOIN [1, 2] AS x'), []);
	assert.deepEqual(messagesOf('SELECT t.e FROM t ARRAY JOIN arr AS e'), ['Unknown expression identifier `t.e`']);
	assert.deepEqual(messagesOf('SELECT zz FROM t ARRAY JOIN arr'), ['Unknown expression identifier `zz`']);
	assert.deepEqual(messagesOf('SELECT * FROM t WHERE a IN u'), []);
	assert.deepEqual(messagesOf('SELECT * FROM t WHERE a IN (u)'), []);
});

test('a query without FROM reads system.one, and some functions need no brackets', () => {
	assert.deepEqual(messagesOf('SELECT dummy, now, TODAY, currentDatabase'), []);
	assert.deepEqual(messagesOf('SELECT zz'), ['Unknown expression identifier `zz`']);
});

test('a WITH expression is resolved where its alias is used, and table function arguments name other objects', () => {
	assert.deepEqual(messagesOf('WITH a + 1 AS b SELECT b FROM t'), []);
	assert.deepEqual(messagesOf('WITH zz AS b SELECT 1 FROM t'), []);
	assert.deepEqual(messagesOf('SELECT * FROM mergeTreeIndex(currentDatabase(), t)'), []);
	assert.deepEqual(messagesOf("SELECT ARRAY['x'], arrayMap(_ | toString, [1, 2])"), []);
});

test('nested columns, subcolumns and names with a database resolve', () => {
	assert.deepEqual(messagesOf('SELECT n.x, n FROM t'), []);
	assert.deepEqual(messagesOf('SELECT t.n.x, arr.size0, tup.p, m.keys, j.some.path FROM t'), []);
	assert.deepEqual(messagesOf('SELECT p.t.a FROM t'), []);
	assert.deepEqual(messagesOf('SELECT n.x FROM t ARRAY JOIN n'), []);
});

test('virtual columns resolve, and a table name stays visible beside its alias', () => {
	assert.deepEqual(messagesOf('SELECT _part, _table, _partition_id FROM t'), []);
	assert.deepEqual(messagesOf('SELECT t.a FROM t AS x'), []);
	assert.deepEqual(messagesOf('SELECT a FROM t AS x WHERE x.a = t.a'), []);
	assert.deepEqual(messagesOf('SELECT t.a FROM t JOIN t AS t2 ON 1'), []);
});

test('a column of more than one table is no proven error, because ClickHouse can take the left one', () => {
	assert.deepEqual(messagesOf('SELECT a FROM t JOIN u ON t.a = u.a'), []);
	assert.deepEqual(messagesOf('SELECT a FROM t, u'), []);
	assert.deepEqual(messagesOf('SELECT a FROM t JOIN u USING (a)'), []);
});

test('a qualified name of a subquery output proves no name, and a table function has unknown columns', () => {
	// The server names the output `a` for the table `t.a` and `n.a` for a nested column, which the text does not tell apart.
	assert.deepEqual(messagesOf('SELECT a FROM (SELECT t.a FROM t)'), []);
	assert.deepEqual(messagesOf('SELECT zz FROM (SELECT a FROM t)'), ['Unknown expression identifier `zz`']);
	assert.deepEqual(messagesOf('SELECT zz FROM numbers(1)'), []);
	assert.deepEqual(messagesOf('SELECT number FROM system.numbers'), []);
	assert.deepEqual(messagesOf('WITH c1 AS (SELECT * FROM c2), c2 AS (SELECT 1 AS k) SELECT k FROM c1'), []);
});

test('the modifiers of a star name no columns that must exist, apart from REPLACE', () => {
	assert.deepEqual(messagesOf('SELECT * EXCEPT (zz) FROM t'), []);
	assert.deepEqual(messagesOf('SELECT * APPLY toString FROM t'), []);
	assert.deepEqual(messagesOf("SELECT COLUMNS('zz') FROM t"), []);
	assert.deepEqual(messagesOf('SELECT * REPLACE (zz + 1 AS a) FROM t'), ['Unknown expression identifier `zz`']);
});

test('statements outside a query check their table and columns with the messages of the server', () => {
	const cases: [string, string[]][] = [
		['DROP TABLE nosuch', ['Table p.nosuch does not exist']],
		['DROP TABLE IF EXISTS nosuch', []],
		['TRUNCATE TABLE nosuch', ['Table p.nosuch does not exist']],
		['OPTIMIZE TABLE nosuch', ['Table p.nosuch does not exist']],
		['DESCRIBE TABLE nosuch', ['Table p.nosuch does not exist']],
		['CHECK TABLE nosuch', ['Table p.nosuch does not exist']],
		['EXISTS TABLE nosuch', []],
		['RENAME TABLE nosuch TO x', ["Table `p`.`nosuch` doesn't exist"]],
		['ALTER TABLE nosuch ADD COLUMN q Int8', ['Could not find table: nosuch']],
		['ALTER TABLE u DROP COLUMN zz', ['Wrong column name. Cannot find column `zz` to drop']],
		['ALTER TABLE u DROP COLUMN IF EXISTS zz', []],
		['ALTER TABLE u RENAME COLUMN zz TO q', ['Wrong column name. Cannot find column `zz` to rename']],
		['ALTER TABLE u MODIFY COLUMN zz Int8', ['Wrong column. Cannot find column `zz` to modify']],
		["ALTER TABLE u COMMENT COLUMN zz 'x'", ['Wrong column name. Cannot find column `zz` to comment']],
		['ALTER TABLE u ADD COLUMN q Int8 AFTER zz', ['Wrong column name. Cannot find column zz to insert after']],
		['ALTER TABLE u DELETE WHERE zz = 1', ['Unknown expression or function identifier `zz`']],
		['DELETE FROM u WHERE zz = 1', ['Unknown expression identifier `zz`']],
		['CREATE VIEW vv AS SELECT zz FROM u', ['Unknown expression identifier `zz`']],
		['CREATE TABLE x2 ENGINE = Memory AS SELECT zz FROM u', ['Unknown expression identifier `zz`']],
		['CREATE TABLE x1 AS nosuch', ["Table `nosuch` doesn't exist"]],
		['INSERT INTO u (zz) VALUES (1)', ['No such column zz in table u']],
		['INSERT INTO u SELECT zz FROM u', ['Unknown expression identifier `zz`']],
		['CREATE INDEX i ON nosuch (a) TYPE minmax', ['Could not find table: nosuch']],
		['EXPLAIN AST SELECT zz FROM u', []],
		['EXPLAIN SELECT zz FROM u', ['Unknown expression identifier `zz`']],
	];
	for (const [sql, expected] of cases) assert.deepEqual(messagesOf(sql), expected, sql);
});
