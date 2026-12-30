import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type StatementSummary } from '../../dialects/clickhouse/src/index.ts';

// The expected answers come from runs on the pinned server with readonly = 1 and readonly = 2
// (dialects/clickhouse/tools/summary.ts).

function summary(sql: string): StatementSummary {
	const document = createDocument(sql);
	assert.equal(document.statements.length, 1, sql);
	return document.summary(0);
}

function writes(sql: string): string[] | undefined {
	return summary(sql).writes?.map((write) => write.command);
}

test('queries, SHOW, DESCRIBE, EXISTS, CHECK and EXPLAIN read, and the server with readonly = 2 runs them', () => {
	for (
		const sql of [
			'SELECT a FROM t',
			'SELECT 1 UNION ALL SELECT 2',
			'WITH x AS (SELECT 1) SELECT * FROM x',
			'SELECT * FROM numbers(10)',
			'SELECT 1 SETTINGS max_threads = 1',
			'SHOW TABLES',
			'SHOW CREATE TABLE t',
			'DESCRIBE TABLE t',
			'EXISTS TABLE t',
			'CHECK TABLE t',
			'CHECK GRANT SELECT ON t',
			'EXPLAIN SELECT 1',
			'EXPLAIN PIPELINE SELECT 1',
			'EXPLAIN CURRENT TRANSACTION',
		]
	) {
		assert.deepEqual([writes(sql), summary(sql).returnsRows], [[], true], sql);
	}
	assert.equal(summary('SHOW TABLES').command, 'SHOW');
	assert.equal(summary('SELECT 1 UNION ALL SELECT 2').command, 'SELECT');
});

test('EXPLAIN without ANALYZE runs nothing of a write, and EXPLAIN ANALYZE has the effect of its statement', () => {
	assert.deepEqual(writes('EXPLAIN INSERT INTO t SELECT 1'), []);
	assert.deepEqual(writes('EXPLAIN SYNTAX CREATE TABLE t (a Int32) ENGINE = Memory'), []);
	assert.deepEqual(writes("EXPLAIN SELECT * FROM url('http://example.com')"), ['TABLE FUNCTION']);
	assert.notDeepEqual(writes('EXPLAIN ANALYZE INSERT INTO t SELECT 1'), []);
});

test('the changes of rows, of the schema, of access and of the server are writes', () => {
	for (
		const sql of [
			'INSERT INTO t VALUES (1)',
			"INSERT INTO FUNCTION file('f.csv') SELECT 1",
			'ALTER TABLE t DELETE WHERE 1',
			'ALTER TABLE t ADD COLUMN a Int32',
			'DELETE FROM t WHERE 1',
			'UPDATE t SET a = 1 WHERE 1',
			'CREATE TABLE t (a Int32) ENGINE = Memory',
			'CREATE VIEW v AS SELECT 1',
			'DROP TABLE t',
			'TRUNCATE TABLE t',
			'RENAME TABLE a TO b',
			'OPTIMIZE TABLE t FINAL',
			'CREATE USER u',
			'GRANT SELECT ON t TO u',
			'SYSTEM DROP DNS CACHE',
			'KILL QUERY WHERE 1',
			"BACKUP TABLE t TO Disk('backups', 'b.zip')",
			'SET max_threads = 1',
			'USE db',
		]
	) {
		assert.ok((writes(sql)?.length ?? 0) > 0, sql);
	}
	assert.deepEqual(writes('INSERT INTO t VALUES (1)'), ['INSERT']);
	assert.equal(summary('INSERT INTO t VALUES (1)').returnsRows, false);
});

test('KILL, OPTIMIZE and BACKUP give rows', () => {
	for (const sql of ['KILL QUERY WHERE 1', 'OPTIMIZE TABLE t', "BACKUP TABLE t TO Disk('backups', 'b.zip')"]) {
		assert.equal(summary(sql).returnsRows, true, sql);
	}
});

test('a query that sends requests to another system, runs a program or writes a file counts as a write', () => {
	assert.deepEqual(writes("SELECT * FROM url('http://example.com', CSV)"), ['TABLE FUNCTION']);
	assert.deepEqual(writes("SELECT * FROM remote('h', db.t)"), ['TABLE FUNCTION']);
	assert.deepEqual(writes("SELECT * FROM executable('a.sh', CSV, 'x String')"), ['TABLE FUNCTION']);
	assert.deepEqual(writes('SELECT * FROM unknownTableFunction()'), ['TABLE FUNCTION']);
	assert.deepEqual(writes("SELECT AIGenerate('text')"), ['FUNCTION']);
	assert.deepEqual(writes('SELECT someUserDefinedFunction(1)'), ['FUNCTION']);
	assert.deepEqual(writes("SELECT 1 INTO OUTFILE 'f.csv'"), ['INTO OUTFILE']);
	assert.deepEqual(writes('SELECT count(), COUNT(), sum(a) FROM t'), []);
});

test('a call writes also in a subquery, a CTE, DESCRIBE and EXISTS', () => {
	assert.deepEqual(writes("SELECT * FROM (SELECT * FROM url('http://example.com', CSV))"), ['TABLE FUNCTION']);
	assert.deepEqual(writes("WITH x AS (SELECT * FROM remote('h', db.t)) SELECT * FROM x"), ['TABLE FUNCTION']);
	assert.deepEqual(writes("SELECT a FROM t WHERE a IN (SELECT b FROM url('http://example.com', CSV))"), [
		'TABLE FUNCTION',
	]);
	assert.deepEqual(writes("DESCRIBE TABLE url('http://example.com', CSV)"), ['TABLE FUNCTION']);
	assert.deepEqual(writes("DESCRIBE (SELECT * FROM remote('h', db.t))"), ['TABLE FUNCTION']);
	assert.deepEqual(writes('DESCRIBE (SELECT someUserDefinedFunction(1))'), ['FUNCTION']);
});

test('the known functions that change a state or reach another system are writes', () => {
	assert.deepEqual(writes("SELECT generateSerialID('counter')"), ['FUNCTION']);
	assert.deepEqual(writes("SELECT dictGet('d', 'value', 1), dictHas('d', 1)"), ['FUNCTION', 'FUNCTION']);
	assert.deepEqual(writes("SELECT hasColumnInTable('h', 'db', 't', 'a')"), ['FUNCTION']);
	assert.deepEqual(writes("SELECT logTrace('message')"), ['FUNCTION']);
	assert.deepEqual(writes("SELECT joinGet('j', 'v', 1), file('f.txt')"), []);
});

test('PARALLEL WITH has the writes of its statements', () => {
	assert.deepEqual(writes('SELECT 1 PARALLEL WITH INSERT INTO t VALUES (1)'), ['INSERT']);
	assert.deepEqual(writes('SELECT 1 PARALLEL WITH SELECT 2'), []);
});

test('a statement with an error never reads', () => {
	for (const sql of ['SELEC 1', 'SELECT (1', 'INSERT INTO']) {
		assert.equal(writes(sql), undefined, sql);
	}
});
