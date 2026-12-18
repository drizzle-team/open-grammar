import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createDocument, externalReadCommand } from '../../dialects/duckdb/src/index.ts';

/** The command, the commands of the writes and returnsRows of the only statement of a text. */
function summaryOf(sql: string): [string, string[], boolean] {
	const document = createDocument(sql);
	assert.deepEqual(document.errors, [], sql);
	const summary = document.summary(0);
	return [summary.command, (summary.writes ?? []).map((write) => write.command), summary.returnsRows];
}

test('queries, SHOW, DESCRIBE, SUMMARIZE, PIVOT and EXPLAIN without ANALYZE only read', () => {
	const reads: Record<string, [string, string[], boolean]> = {
		'SELECT 1': ['SELECT', [], true],
		'FROM t': ['SELECT', [], true],
		'VALUES (1)': ['SELECT', [], true],
		'SELECT abs(-1), list_value(1), count(*) FROM range(3)': ['SELECT', [], true],
		'DESCRIBE t': ['DESCRIBE', [], true],
		'SHOW TABLES': ['SHOW', [], true],
		'SUMMARIZE t': ['SUMMARIZE', [], true],
		'PIVOT t ON a USING sum(b)': ['PIVOT', [], true],
		'EXPLAIN SELECT 1': ['EXPLAIN', [], true],
		'PRAGMA table_info(t)': ['PRAGMA', [], true],
		"CALL pragma_table_info('t')": ['CALL', [], true],
		'SELECT * FROM duckdb_tables()': ['SELECT', [], true],
	};
	for (const [sql, expected] of Object.entries(reads)) assert.deepEqual(summaryOf(sql), expected, sql);
});

test('a read of a file, a URL or another database is an entry of its own, with the command EXTERNAL READ', () => {
	const external: Record<string, string[]> = {
		"SELECT * FROM read_csv('x.csv')": [externalReadCommand],
		"FROM 'data.parquet'": [externalReadCommand],
		'FROM data.csv': [externalReadCommand],
		'FROM "s3://bucket/x.parquet"': [externalReadCommand],
		"SELECT * FROM glob('*.csv')": [externalReadCommand],
		"DESCRIBE 'x.parquet'": [externalReadCommand],
		'FROM duckdb_logs': [externalReadCommand],
		"EXPLAIN SELECT * FROM read_parquet('x.parquet')": [externalReadCommand],
		'PRAGMA extension_versions': [externalReadCommand],
		"CALL read_text('x.txt')": [externalReadCommand],
	};
	for (const [sql, commands] of Object.entries(external)) assert.deepEqual(summaryOf(sql)[1], commands, sql);
});

test('the parts of a query that write: WITH queries, nextval, functions that DuckDB lacks, INTO and locks', () => {
	assert.deepEqual(summaryOf('WITH x AS (INSERT INTO t VALUES (1) RETURNING *) SELECT 1')[1], ['INSERT']);
	assert.deepEqual(summaryOf("WITH x AS (COPY t TO 'x.csv') SELECT 1")[1], ['COPY']);
	assert.deepEqual(summaryOf("SELECT nextval('s')")[1], ['FUNCTION']);
	assert.deepEqual(summaryOf('SELECT my_macro(1)')[1], ['FUNCTION']);
	assert.deepEqual(summaryOf('SELECT s.f(1)')[1], ['FUNCTION']);
	assert.deepEqual(summaryOf('SELECT 1 INTO t')[1], ['CREATE TABLE']);
	const lock = createDocument('SELECT * FROM t FOR UPDATE').summary(0).writes ?? [];
	assert.deepEqual(lock.map((write) => [write.command, write.isLock]), [['FOR UPDATE', true]]);
	assert.deepEqual(summaryOf('EXPLAIN ANALYZE SELECT nextval(\'s\')')[1], ['FUNCTION']);
	assert.deepEqual(summaryOf('EXPLAIN SELECT nextval(\'s\')')[1], []);
});

test('every other statement writes, with its command', () => {
	const writes: Record<string, string> = {
		'INSERT INTO t VALUES (1)': 'INSERT',
		'UPDATE t SET a = 1': 'UPDATE',
		'DELETE FROM t': 'DELETE',
		'TRUNCATE t': 'TRUNCATE',
		'MERGE INTO t USING s ON t.a = s.a WHEN MATCHED THEN DELETE': 'MERGE',
		'CREATE TABLE t (a INTEGER)': 'CREATE TABLE',
		'CREATE TABLE t AS SELECT 1': 'CREATE TABLE',
		'CREATE OR REPLACE TEMP VIEW v AS SELECT 1': 'CREATE VIEW',
		'CREATE MACRO m() AS 1': 'CREATE MACRO',
		'CREATE SECRET (TYPE s3)': 'CREATE SECRET',
		'DROP TABLE t': 'DROP TABLE',
		'DROP MACRO TABLE m': 'DROP MACRO TABLE',
		'ALTER VIEW v RENAME TO w': 'ALTER VIEW',
		"COPY t TO 'x.csv'": 'COPY',
		'COPY FROM DATABASE a TO b': 'COPY DATABASE',
		"EXPORT DATABASE 'd'": 'EXPORT DATABASE',
		"IMPORT DATABASE 'd'": 'IMPORT DATABASE',
		"ATTACH 'a.db'": 'ATTACH',
		'DETACH a': 'DETACH',
		'USE a': 'USE',
		'LOAD httpfs': 'LOAD',
		'FORCE INSTALL httpfs': 'INSTALL',
		'INSTALL AND LOAD httpfs': 'INSTALL',
		'UPDATE EXTENSIONS': 'UPDATE EXTENSIONS',
		'CREATE EXTENSION REPOSITORY r': 'CREATE EXTENSION REPOSITORY',
		'PRAGMA threads = 4': 'PRAGMA',
		'PRAGMA enable_profiling': 'PRAGMA',
		'CALL checkpoint()': 'CALL',
		'SET threads = 4': 'SET',
		'RESET ALL': 'RESET',
		'CHECKPOINT': 'CHECKPOINT',
		'FORCE CHECKPOINT': 'CHECKPOINT',
		'VACUUM': 'VACUUM',
		'ANALYZE t': 'ANALYZE',
		'BEGIN': 'BEGIN',
		'START TRANSACTION': 'BEGIN',
		'COMMIT': 'COMMIT',
		'END': 'COMMIT',
		'ABORT': 'ROLLBACK',
		'PREPARE p AS SELECT 1': 'PREPARE',
		'EXECUTE p': 'EXECUTE',
		'DEALLOCATE p': 'DEALLOCATE',
		"COMMENT ON TABLE t IS 'x'": 'COMMENT',
		'CREATE EXTERNAL RESOURCE quack': 'CREATE EXTERNAL RESOURCE',
		'CONNECT': 'CONNECT',
		'DISCONNECT': 'DISCONNECT',
		'EXPLAIN INSERT INTO t VALUES (1)': 'EXPLAIN',
	};
	for (const [sql, command] of Object.entries(writes)) {
		const [summaryCommand, writeCommands] = summaryOf(sql);
		assert.equal(summaryCommand, command, sql);
		assert.ok(writeCommands.length > 0, sql);
	}
	assert.deepEqual(summaryOf('INSERT INTO t VALUES (1) RETURNING *'), ['INSERT', ['INSERT'], true]);
	assert.deepEqual(summaryOf("ATTACH 'a.db' AS a").slice(0, 2), ['ATTACH', ['ATTACH']]);
});

test('a statement with an error has no writes, so it never looks like a read', () => {
	const summary = createDocument('SELECT FROM WHERE').summary(0);
	assert.equal(summary.writes, undefined);
});

test('DuckDB refuses none of the statements that the summary calls a read in a READ ONLY transaction without external access', () => {
	// tools/summary.ts runs the corpus and its own statements in DuckDB 2.0.1 and stores the answers.
	const report = JSON.parse(readFileSync(new URL('conformance/summary.json', import.meta.url), 'utf8')) as { counts: Record<string, number>; misses: unknown[]; ownMisses: unknown[] };
	assert.deepEqual([report.misses, report.ownMisses], [[], []]);
	assert.ok(report.counts.ran > 10_000);
});
