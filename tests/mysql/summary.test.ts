import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	createDocument,
	type DocumentOptions,
	format,
	type StatementSummary,
	utils,
} from '../../dialects/mysql/src/index.ts';

/** The summary of a text with one statement. */
function summary(sql: string, options: DocumentOptions = { sqlMode: '', version: '9.7.4' }): StatementSummary {
	const document = createDocument(sql, options);
	assert.equal(document.statements.length, 1, sql);
	return document.summary(0);
}

/** The commands of the writes, with `lock` for a locking clause. Undefined for a statement with an error. */
function writes(sql: string, options?: DocumentOptions): string[] | undefined {
	return summary(sql, options).writes?.map((write) => (write.isLock ? `lock ${write.command}` : write.command));
}

test('a query reads and gives rows, and SHOW, DESCRIBE, HELP, EXPLAIN and HANDLER ... READ read', () => {
	for (
		const sql of [
			'SELECT a FROM t',
			'VALUES ROW(1)',
			'TABLE t',
			'(SELECT 1) UNION (SELECT 2) LIMIT 1',
			'SHOW TABLES',
			'SHOW CREATE TABLE t',
			'SHOW GRANTS',
			'DESCRIBE t',
			"HELP 'x'",
			'EXPLAIN SELECT * FROM t',
			'EXPLAIN FOR CONNECTION 1',
			'HANDLER t READ FIRST',
		]
	) {
		assert.deepEqual([writes(sql), summary(sql).returnsRows], [[], true], sql);
	}
	assert.equal(summary('SHOW TABLES').command, 'SHOW');
	assert.equal(summary('(SELECT 1) ORDER BY 1 LIMIT 1').command, 'SELECT');
});

test('a locking clause is a lock, and FOR SHARE and LOCK IN SHARE MODE too', () => {
	assert.deepEqual(writes('SELECT * FROM t FOR UPDATE'), ['lock FOR UPDATE']);
	assert.deepEqual(writes('SELECT * FROM t FOR SHARE NOWAIT'), ['lock FOR SHARE NOWAIT']);
	assert.deepEqual(writes('SELECT * FROM t LOCK IN SHARE MODE'), ['lock LOCK IN SHARE MODE']);
	assert.deepEqual(writes('SELECT * FROM (SELECT * FROM t FOR UPDATE) AS d'), ['lock FOR UPDATE']);
});

test('INTO OUTFILE and INTO DUMPFILE write a file, and INTO a user variable writes the variable', () => {
	assert.deepEqual(writes("SELECT a FROM t INTO OUTFILE '/tmp/f'"), ['INTO OUTFILE']);
	assert.deepEqual(writes("SELECT a INTO DUMPFILE '/tmp/f' FROM t"), ['INTO DUMPFILE']);
	assert.deepEqual(writes('SELECT a FROM t INTO @a'), ['INTO']);
	assert.equal(summary('SELECT a FROM t INTO @a').returnsRows, false);
	assert.deepEqual(writes('TABLE t INTO @a'), ['INTO']);
	assert.deepEqual(writes('SELECT @a := 1'), ['SET']);
});

test('the changes of rows, CALL, DO, PREPARE, EXECUTE and LOAD DATA are writes', () => {
	assert.deepEqual(writes('INSERT INTO t VALUES (1)'), ['INSERT']);
	assert.deepEqual(writes('REPLACE INTO t VALUES (1)'), ['REPLACE']);
	assert.deepEqual(writes('UPDATE t SET a = 1'), ['UPDATE']);
	assert.deepEqual(writes('DELETE t1 FROM t1 JOIN t2'), ['DELETE']);
	assert.deepEqual(writes('CALL p()'), ['CALL']);
	assert.deepEqual(writes('DO 1'), ['DO']);
	assert.deepEqual(writes("PREPARE s FROM 'SELECT 1'"), ['PREPARE']);
	assert.deepEqual(writes('EXECUTE s'), ['EXECUTE']);
	assert.equal(summary('EXECUTE s').returnsRows, true);
	assert.deepEqual(writes('DEALLOCATE PREPARE s'), ['DEALLOCATE PREPARE']);
	assert.deepEqual(writes("LOAD DATA INFILE 'f' INTO TABLE t"), ['LOAD DATA']);
	assert.deepEqual(writes("LOAD XML INFILE 'f' INTO TABLE t"), ['LOAD XML']);
});

test('HANDLER ... OPEN and HANDLER ... CLOSE are writes', () => {
	assert.deepEqual(writes('HANDLER t OPEN'), ['HANDLER']);
	assert.deepEqual(writes('HANDLER t CLOSE'), ['HANDLER']);
});

test('EXPLAIN of a change of rows is a write, EXPLAIN ANALYZE runs the query, and EXPLAIN ... INTO writes a user variable', () => {
	// A server with super_read_only refuses EXPLAIN of INSERT, UPDATE, REPLACE and DELETE.
	assert.deepEqual(writes('EXPLAIN DELETE FROM t'), ['DELETE']);
	assert.deepEqual(writes('EXPLAIN REPLACE INTO t VALUES (1)'), ['REPLACE']);
	assert.deepEqual(writes('EXPLAIN ANALYZE DELETE t1 FROM t1 JOIN t2'), ['DELETE']);
	assert.deepEqual(writes('EXPLAIN ANALYZE UPDATE t1 JOIN t2 SET t1.a = 1'), ['UPDATE']);
	assert.deepEqual(writes('EXPLAIN ANALYZE SELECT * FROM t'), []);
	assert.deepEqual(writes('EXPLAIN ANALYZE SELECT * FROM t FOR UPDATE'), ['lock FOR UPDATE']);
	assert.deepEqual(writes('EXPLAIN FORMAT = JSON INTO @plan SELECT * FROM t'), ['INTO']);
	assert.equal(summary('EXPLAIN FORMAT = JSON INTO @plan SELECT * FROM t').returnsRows, false);
	assert.deepEqual(writes('EXPLAIN SELECT * FROM t FOR UPDATE'), []);
});

test('SET is a write: of a session, a global or a persisted variable, of a user variable and of a password', () => {
	for (
		const sql of [
			"SET sql_mode = ''",
			'SET SESSION transaction_read_only = 0',
			'SET GLOBAL max_connections = 10',
			'SET PERSIST max_connections = 10',
			'SET PERSIST_ONLY a = 1',
			'SET @a = 1',
			"SET PASSWORD = 'x'",
			'SET NAMES utf8mb4',
			'SET TRANSACTION READ WRITE',
			'SET ROLE ALL',
		]
	) {
		assert.equal(writes(sql)?.length, 1, sql);
	}
});

test('a hint that sets a variable for one statement does not make a read a write', () => {
	assert.deepEqual(writes('SELECT /*+ SET_VAR(sort_buffer_size = 16M) */ * FROM t'), []);
});

test('transactions, locks and the statements of administration are writes', () => {
	const expected: [string, string][] = [
		['START TRANSACTION READ ONLY', 'START TRANSACTION'],
		['BEGIN', 'START TRANSACTION'],
		['COMMIT', 'COMMIT'],
		['ROLLBACK TO s', 'ROLLBACK'],
		['SAVEPOINT s', 'SAVEPOINT'],
		['XA RECOVER', 'XA RECOVER'],
		['LOCK TABLES t READ', 'LOCK TABLES'],
		['UNLOCK TABLES', 'UNLOCK TABLES'],
		['KILL QUERY 5', 'KILL'],
		['FLUSH TABLES WITH READ LOCK', 'FLUSH'],
		['RESET REPLICA', 'RESET'],
		['RESET PERSIST', 'RESET PERSIST'],
		['ANALYZE TABLE t', 'ANALYZE TABLE'],
		['CHECKSUM TABLE t', 'CHECKSUM TABLE'],
		['SHUTDOWN', 'SHUTDOWN'],
		["INSTALL PLUGIN p SONAME 'p.so'", 'INSTALL PLUGIN'],
		['START REPLICA', 'START REPLICA'],
		["CHANGE REPLICATION SOURCE TO SOURCE_HOST = 'h'", 'CHANGE REPLICATION SOURCE'],
		["PURGE BINARY LOGS TO 'f'", 'PURGE BINARY LOGS'],
		['USE d', 'USE'],
		["CLONE LOCAL DATA DIRECTORY '/d'", 'CLONE'],
		["BINLOG 'x'", 'BINLOG'],
		["SIGNAL SQLSTATE '45000'", 'SIGNAL'],
	];
	for (const [sql, command] of expected) {
		assert.deepEqual([summary(sql).command, writes(sql)], [command, [command]], sql);
	}
});

test('data definition and the creation of programs are writes with the command of the statement', () => {
	const expected: [string, string][] = [
		['CREATE DEFINER = u PROCEDURE p() SELECT 1', 'CREATE PROCEDURE'],
		['CREATE FUNCTION f() RETURNS INT RETURN 1', 'CREATE FUNCTION'],
		["CREATE AGGREGATE FUNCTION f RETURNS STRING SONAME 'f.so'", 'CREATE FUNCTION'],
		['CREATE TRIGGER g BEFORE INSERT ON t FOR EACH ROW SET NEW.a = 1', 'CREATE TRIGGER'],
		['CREATE EVENT e ON SCHEDULE AT NOW() DO DELETE FROM t', 'CREATE EVENT'],
		['CREATE ALGORITHM = MERGE VIEW v AS SELECT 1', 'CREATE VIEW'],
		['CREATE TABLE t (a INT)', 'CREATE TABLE'],
		['CREATE TABLE t AS SELECT 1', 'CREATE TABLE'],
		['ALTER TABLE t ADD b INT', 'ALTER TABLE'],
		['DROP TEMPORARY TABLE t', 'DROP TABLE'],
		['DROP UNDO TABLESPACE u', 'DROP UNDO TABLESPACE'],
		['RENAME TABLE a TO b', 'RENAME TABLE'],
		['TRUNCATE t', 'TRUNCATE'],
		['CREATE USER u', 'CREATE USER'],
		['DROP ROLE r', 'DROP ROLE'],
		['GRANT SELECT ON *.* TO u', 'GRANT'],
		['REVOKE r FROM u', 'REVOKE'],
		["CREATE SPATIAL REFERENCE SYSTEM 4000 NAME 'n' DEFINITION 'd'", 'CREATE SPATIAL REFERENCE SYSTEM'],
		["ALTER PROCEDURE p COMMENT 'c'", 'ALTER PROCEDURE'],
	];
	for (const [sql, command] of expected) {
		assert.deepEqual([summary(sql).command, writes(sql)], [command, [command]], sql);
	}
});

test('a statement with an error has no writes, so it never looks like a read', () => {
	assert.equal(writes('SELECT FROM'), undefined);
	assert.equal(writes('DELETE t'), undefined);
	assert.equal(writes('/*!99999 DROP TABLE t */;'), undefined);
});

test('a version comment that a server of the version reads as SQL counts, and one for a later version does not', () => {
	assert.deepEqual(writes('/*!50000 DELETE FROM t */', { sqlMode: '', version: '8.0.46' }), ['DELETE']);
	assert.deepEqual(writes('SELECT 1 /*!80413 FOR UPDATE */', { sqlMode: '', version: '8.4.13' }), ['lock FOR UPDATE']);
	assert.deepEqual(writes('SELECT 1 /*!80414 FOR UPDATE */', { sqlMode: '', version: '8.4.13' }), []);
	assert.deepEqual(writes('/*!80400 EXPLAIN */ SELECT * FROM t FOR UPDATE', { sqlMode: '', version: '8.0.46' }), [
		'lock FOR UPDATE',
	]);
	assert.deepEqual(writes('/*!80400 EXPLAIN */ SELECT * FROM t FOR UPDATE', { sqlMode: '', version: '9.7.4' }), []);
	// 8.0 reads five of the six digits, and 8.4 reads all six.
	assert.deepEqual(writes('SELECT 1 /*!080000 FOR UPDATE */', { sqlMode: '', version: '8.4.13' }), ['lock FOR UPDATE']);
});

test('without the version option, a version comment that the supported servers read differently counts as a write', () => {
	assert.deepEqual(writes('/*!80400 EXPLAIN */ SELECT * FROM t FOR UPDATE', { sqlMode: '' }), ['VERSION COMMENT']);
	assert.deepEqual(writes('SELECT 1 /*!99999 FOR UPDATE */', { sqlMode: '' }), ['VERSION COMMENT']);
	assert.deepEqual(writes('SELECT 1 /*!090000 , 2 */', { sqlMode: '' }), ['VERSION COMMENT']);
	assert.deepEqual(writes('/*!40101 SELECT 1 */', { sqlMode: '' }), []);
	assert.deepEqual(writes('/*! SELECT 1 */', { sqlMode: '' }), []);
});

test('without the sql_mode option, the writes of a reading with NO_BACKSLASH_ESCAPES or ANSI_QUOTES count', () => {
	const sql = "SELECT 'a\\'; DELETE FROM t; -- '";
	assert.deepEqual(writes(sql, { version: '9.7.4' }), ['SQL_MODE']);
	assert.deepEqual(writes(sql, { sqlMode: '', version: '9.7.4' }), []);
	// With multi-statements, a server runs the statements of the reading before a statement with an error.
	assert.deepEqual(writes("SELECT 'a\\'; DELETE FROM t; x '", { version: '9.7.4' }), ['SQL_MODE']);
	// With NO_BACKSLASH_ESCAPES the string ends at the second quote, and with ANSI_QUOTES the name ends there.
	assert.deepEqual(writes('SELECT "a\\"; DELETE FROM t; -- "', { version: '9.7.4' }), ['SQL_MODE', 'SQL_MODE']);
	assert.deepEqual(writes("SELECT 'it''s'", { version: '9.7.4' }), []);
	assert.deepEqual(writes("SELECT 'a\\'b'", { version: '9.7.4' }), []);
});

/** The commands and the texts of the writes of each statement of a text. */
function writeTexts(sql: string): string[][] {
	const document = createDocument(sql, { sqlMode: '', version: '9.7.4' });
	return document.statements.map((statement) =>
		(document.summary(statement).writes ?? []).map((write) => `${write.command} ${sql.slice(write.start, write.end)}`)
	);
}

test('a call of a function that is not built into every supported version is a write, because a stored function can write', () => {
	assert.deepEqual(writeTexts('SELECT fw()'), [['FUNCTION fw()']]);
	assert.deepEqual(writeTexts('SELECT a FROM t WHERE db.fw(a) = 1'), [['FUNCTION db.fw(a)']]);
	assert.deepEqual(writeTexts('SELECT * FROM t WHERE a IN (SELECT fw() FROM u)'), [['FUNCTION fw()']]);
	assert.deepEqual(writeTexts('EXPLAIN SELECT fw()'), [['FUNCTION fw()']]);
	assert.deepEqual(writeTexts('EXPLAIN ANALYZE SELECT * FROM (SELECT fw()) AS d'), [['FUNCTION fw()']]);
	// MD5 is no function of 9.7.
	assert.deepEqual(writeTexts("SELECT MD5('a')"), [["FUNCTION MD5('a')"]]);
	assert.deepEqual(
		writeTexts(
			"SELECT ABS(-1), CONCAT('a', 'b'), COUNT(*), ROW_NUMBER() OVER (), CURRENT_DATE, IF(1, 2, 3), DATE_ADD(NOW(), INTERVAL 1 DAY), SLEEP(0), BENCHMARK(1, 1), LAST_INSERT_ID()",
		),
		[[]],
	);
});

test('the built-in functions that change the session or the server are writes', () => {
	assert.deepEqual(
		writeTexts("SELECT GET_LOCK('a', 1), RELEASE_LOCK('a'), RELEASE_ALL_LOCKS(), LAST_INSERT_ID(5), UUID_SHORT()"),
		[
			[
				"FUNCTION GET_LOCK('a', 1)",
				"FUNCTION RELEASE_LOCK('a')",
				'FUNCTION RELEASE_ALL_LOCKS()',
				'FUNCTION LAST_INSERT_ID(5)',
				'FUNCTION UUID_SHORT()',
			],
		],
	);
});

test('EXPLAIN without ANALYZE evaluates assignments and calls, but takes no lock', () => {
	assert.deepEqual(writeTexts('EXPLAIN SELECT @a := 1'), [['SET @a := 1']]);
	assert.deepEqual(writeTexts('EXPLAIN SELECT * FROM t FOR UPDATE'), [[]]);
});

test('a query of a view that the text defines before it is a write when the view calls a function that can write', () => {
	assert.deepEqual(writeTexts('CREATE VIEW v AS SELECT fw() AS x; SELECT * FROM V; SELECT * FROM w'), [
		['CREATE VIEW CREATE VIEW v AS SELECT fw() AS x'],
		['FUNCTION V'],
		[],
	]);
	assert.deepEqual(
		writeTexts('CREATE VIEW v AS SELECT fw() AS x; CREATE VIEW w AS SELECT * FROM v; EXPLAIN SELECT * FROM db.w'),
		[['CREATE VIEW CREATE VIEW v AS SELECT fw() AS x'], ['CREATE VIEW CREATE VIEW w AS SELECT * FROM v'], [
			'FUNCTION db.w',
		]],
	);
	assert.deepEqual(writeTexts('SELECT * FROM v; CREATE VIEW v AS SELECT 1 AS x; SELECT * FROM v'), [[], [
		'CREATE VIEW CREATE VIEW v AS SELECT 1 AS x',
	], []]);
});

test('utils.ast.writesOf gives the nodes of the writes of the summary', () => {
	const statement = createDocument('SELECT a FROM t FOR UPDATE').ast(0);
	assert.deepEqual(utils.ast.writesOf(statement).map((node) => node.kind), ['lockingClause']);
	assert.deepEqual(utils.ast.writesOf(createDocument('SHOW TABLES').ast(0)), []);
});

/** The commands of the writes of each statement of a text, with the version unknown. */
function textWrites(sql: string): (string[] | undefined)[] {
	const document = createDocument(sql, { sqlMode: '' });
	return document.statements.map((statement) => document.summary(statement).writes?.map((write) => write.command));
}

test('a version comment that a later server reads is never lost for a caller that loops over the statements', () => {
	assert.deepEqual(textWrites('/*!99999 DROP TABLE t */'), [['VERSION COMMENT']]);
	assert.deepEqual(textWrites('/*!99999 DROP TABLE t */;'), [['VERSION COMMENT']]);
	assert.deepEqual(textWrites('SELECT 1; /*!99999 DROP TABLE t */'), [[], ['VERSION COMMENT']]);
	assert.deepEqual(textWrites('SELECT 1; /*!80400 DROP TABLE t */'), [[], ['VERSION COMMENT', 'DROP TABLE']]);
	assert.deepEqual(textWrites('/*!99999 DROP TABLE t */ SELECT 1'), [['VERSION COMMENT']]);
	assert.deepEqual(textWrites('SELECT 1; /*!99999 DROP TABLE t */ SELECT 2'), [[], ['VERSION COMMENT']]);
	assert.deepEqual(textWrites('DELIMITER //\nSELECT 1 //\n/*!99999 DROP TABLE t */ //\n/*!99999 DROP TABLE u */\n'), [
		[],
		['VERSION COMMENT'],
		['VERSION COMMENT'],
	]);
});

test('a plain comment, a hint and a version comment that every supported server reads keep their statements', () => {
	assert.deepEqual(textWrites('SELECT 1; /* plain */ -- line\n# hash'), [[]]);
	assert.deepEqual(textWrites('/* plain */'), []);
	assert.deepEqual(textWrites('SELECT /*+ BKA(t) */ 1'), [[]]);
	assert.deepEqual(textWrites('SELECT 1; /*!80000 SELECT 2 */'), [[], []]);
	assert.deepEqual(textWrites('/*!40101 SET NAMES utf8 */;'), [['SET']]);
});

test('a statement of only a version comment keeps the text for the formatter, the name problems and the completion', () => {
	const sql = 'SELECT a FROM t; /*!99999 DROP TABLE t */';
	assert.equal(format(sql).includes('/*!99999 DROP TABLE t */'), true);
	const document = createDocument(sql, {
		schema: {
			searchPath: ['d'],
			schemas: [{ name: 'd', relations: [{ name: 't', kind: 'table', columns: [{ name: 'a' }] }] }],
		},
	});
	assert.deepEqual(document.nameProblems(), []);
	assert.equal(document.statements[1].start, sql.length);
	assert.ok(document.suggest(sql.indexOf('a FROM')).suggestions.some((suggestion) => suggestion.label === 'a'));
});
