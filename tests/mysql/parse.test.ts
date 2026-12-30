import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { type CstElement, type MysqlOptions, parse } from '../../dialects/mysql/src/index.ts';
import { reservedKeywords } from '../../dialects/mysql/src/keywords.ts';

function errorsOf(source: string, options?: MysqlOptions): string[] {
	return parse(source, options).errors.map((error) =>
		`${error.kind} ${error.message} at "${source.slice(error.start, error.end)}"`
	);
}

function assertAccepted(statements: readonly string[], options?: MysqlOptions): void {
	for (const statement of statements) assert.deepEqual(errorsOf(statement, options), [], statement);
}

function statementTexts(source: string, options?: MysqlOptions): string[] {
	return parse(source, options).statements.map((statement) => source.slice(statement.start, statement.end));
}

function firstError(
	source: string,
	options?: MysqlOptions,
): { kind: string; message: string; code?: string; text: string } | undefined {
	const error = parse(source, options).errors[0];
	return error === undefined
		? undefined
		: { kind: error.kind, message: error.message, code: error.code, text: source.slice(error.start, error.end) };
}

function tokenKindsOf(element: CstElement): string[] {
	return element.type === 'token' ? [element.kind] : element.children.flatMap(tokenKindsOf);
}

test('an optimizer hint directly after SELECT, INSERT, REPLACE, UPDATE or DELETE is a token of the CST', () => {
	for (
		const source of [
			'SELECT /*+ BKA(t) */ 1',
			'INSERT /*+ SET_VAR(a=1) */ INTO t VALUES (1)',
			'REPLACE /*+ x */ INTO t VALUES (1)',
			'UPDATE /*+ x */ t SET a = 1',
			'DELETE /*+ x */ FROM t',
		]
	) {
		const result = parse(source);
		assert.deepEqual(result.errors, [], source);
		assert.ok(tokenKindsOf(result.statements[0].cst).includes('HINT'), source);
	}
	const elsewhere = parse('SELECT 1 /*+ not a hint */ FROM t');
	assert.deepEqual(elsewhere.errors, []);
	assert.ok(!tokenKindsOf(elsewhere.statements[0].cst).includes('HINT'));
	assert.equal(firstError('SELECT /*+ x')?.message, 'The optimizer hint has no closing */.');
});

test('a syntax error names the token where the servers stop, with the SQLSTATE of error 1064', () => {
	assert.deepEqual(firstError('SELEC 1'), {
		kind: 'syntax',
		message: 'syntax error near "SELEC"',
		code: '42000',
		text: 'SELEC',
	});
	assert.deepEqual(firstError('SELECT 1 FROM'), {
		kind: 'syntax',
		message: 'syntax error at the end of the statement',
		code: '42000',
		text: '',
	});
	assert.equal(firstError('SELECT 1 FROM t WHERE x y')?.text, 'y');
	assert.equal(firstError('SELECT 1 AS ?')?.text, '?');
});

test('? is a parameter of a prepared statement where an expression or a count of LIMIT can stand', () => {
	assert.equal(firstError('SELECT ?, a FROM t WHERE b = ? AND c IN (?, ?) LIMIT ?, ?'), undefined);
	assert.equal(firstError('INSERT INTO t (a) VALUES (?) ON DUPLICATE KEY UPDATE a = ?'), undefined);
	assert.equal(firstError('SELECT * FROM ?')?.text, '?');
});

test('the parser takes the queries and writes of the manual', () => {
	const statements = [
		'WITH RECURSIVE c (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c WHERE n < 5) SELECT * FROM c',
		'SELECT a, COUNT(DISTINCT b) AS n FROM t GROUP BY a WITH ROLLUP HAVING n > 1 ORDER BY a DESC LIMIT 10 OFFSET 5',
		'SELECT a, RANK() OVER w, SUM(b) OVER (PARTITION BY a ORDER BY b ROWS BETWEEN 1 PRECEDING AND CURRENT ROW) FROM t WINDOW w AS (ORDER BY a)',
		'SELECT * FROM t1 LEFT JOIN (t2, t3) ON t1.a = t2.a NATURAL JOIN t4 STRAIGHT_JOIN t5 USE INDEX (i) FOR UPDATE OF t1 SKIP LOCKED',
		"SELECT * FROM t PARTITION (p1) AS x FORCE INDEX FOR JOIN (PRIMARY), LATERAL (SELECT 1) AS d (c), JSON_TABLE(@j, '$[*]' COLUMNS (i FOR ORDINALITY, v INT PATH '$.v' DEFAULT '0' ON EMPTY)) AS j",
		'(SELECT a FROM t ORDER BY a LIMIT 1) UNION DISTINCT (SELECT b FROM u) EXCEPT SELECT 3 INTERSECT TABLE v ORDER BY 1',
		'VALUES ROW(1, 2), ROW(3, 4) ORDER BY column_0',
		'TABLE t ORDER BY a LIMIT 2',
		"SELECT a INTO OUTFILE '/tmp/a' FIELDS TERMINATED BY ',' OPTIONALLY ENCLOSED BY '\"' LINES TERMINATED BY '\\n' FROM t",
		"SELECT CAST(a AS CHAR(10) CHARACTER SET utf8mb4), CONVERT(b USING latin1), TRIM(LEADING 'x' FROM c), SUBSTRING(d FROM 2 FOR 3), EXTRACT(YEAR FROM e), DATE_ADD(f, INTERVAL 1 DAY), TIMESTAMPDIFF(MONTH, g, h) FROM t",
		"SELECT a MEMBER OF ('[1]'), b SOUNDS LIKE c, d NOT REGEXP 'x', e BETWEEN 1 AND 2, f IS NOT UNKNOWN, MATCH (g) AGAINST ('h' IN BOOLEAN MODE), CASE WHEN 1 THEN 2 ELSE 3 END, {d '2020-01-01'} FROM t",
		'INSERT LOW_PRIORITY IGNORE INTO t (a, b) VALUES (1, DEFAULT), (2, 3) AS new ON DUPLICATE KEY UPDATE b = new.b',
		'INSERT INTO t SET a = 1, b := 2',
		'INSERT INTO t (a) WITH c AS (SELECT 1) SELECT * FROM c',
		'REPLACE DELAYED INTO t VALUES (1)',
		'UPDATE LOW_PRIORITY IGNORE t SET a = a + 1 WHERE b = 2 ORDER BY c LIMIT 3',
		'WITH c AS (SELECT 1) UPDATE t1, t2 SET t1.a = t2.a WHERE t1.b = t2.b',
		'DELETE QUICK IGNORE FROM t AS a WHERE a.x = 1 ORDER BY a.y LIMIT 1',
		'DELETE t1, t2.* FROM t1 JOIN t2 ON t1.a = t2.a',
		'DELETE FROM t1.*, t2 USING t1, t2',
		'SELECT * FROM t QUALIFY ROW_NUMBER() OVER (ORDER BY a) = 1',
		'SELECT a FROM t GROUP BY GROUPING SETS ((a), ())',
	];
	for (const source of statements) assert.equal(firstError(source), undefined, source);
});

test('each non-reserved keyword can be a column and an alias, and each reserved keyword cannot', () => {
	const keywords = JSON.parse(readFileSync(join(import.meta.dirname, 'conformance', 'keywords.json'), 'utf8')) as Array<
		{ word: string; reserved: Record<string, boolean> }
	>;
	const options = new Set(['SQL_BUFFER_RESULT', 'SQL_NO_CACHE']);
	const wrong: string[] = [];
	for (const keyword of keywords) {
		const isReserved = ['8.0.46', '8.4.13', '9.7.4'].every((version) => keyword.reserved[version] === true);
		const asAlias = firstError(`SELECT 1 AS ${keyword.word}`) === undefined;
		const asColumn = isReserved || firstError(`SELECT ${keyword.word} FROM t`) === undefined;
		const isName = !isReserved && !options.has(keyword.word);
		if (asAlias !== isName || asColumn !== (isReserved || isName)) wrong.push(keyword.word);
	}
	assert.deepEqual(wrong, []);
	const reservedSomewhere = keywords.filter((keyword) => Object.values(keyword.reserved).includes(true)).map((
		keyword,
	) => keyword.word);
	assert.deepEqual([...reservedKeywords], reservedSomewhere);
});

test('the parser takes DROP, RENAME and TRUNCATE of tables', () => {
	assertAccepted([
		'DROP TABLE orders',
		'DROP TEMPORARY TABLE IF EXISTS shop.orders, items RESTRICT',
		'DROP TABLE a, b CASCADE',
		'RENAME TABLE orders TO old_orders, shop.items TO archive.items',
		'TRUNCATE TABLE orders',
		'TRUNCATE shop.orders',
	]);
});

test('the parser takes the statements of databases and views', () => {
	assertAccepted([
		"CREATE DATABASE IF NOT EXISTS shop DEFAULT CHARACTER SET = utf8mb4 COLLATE utf8mb4_bin ENCRYPTION = 'N'",
		'CREATE SCHEMA shop',
		'ALTER DATABASE shop READ ONLY = 1',
		'ALTER SCHEMA DEFAULT CHARSET latin1',
		'DROP DATABASE IF EXISTS shop',
		"CREATE OR REPLACE ALGORITHM = MERGE DEFINER = 'admin'@'localhost' SQL SECURITY INVOKER VIEW shop.v (a, b) AS SELECT 1, 2 WITH CASCADED CHECK OPTION",
		'CREATE DEFINER = CURRENT_USER() VIEW IF NOT EXISTS v AS SELECT a FROM t GROUP BY a WITH ROLLUP',
		'CREATE VIEW v AS SELECT a FROM t GROUP BY a WITH ROLLUP WITH CHECK OPTION',
		'ALTER SQL SECURITY DEFINER VIEW v AS TABLE t',
		'DROP VIEW IF EXISTS v, w CASCADE',
	]);
});

test('the parser takes CREATE TABLE with columns, types, indexes, constraints, options and partitions', () => {
	assertAccepted([
		"CREATE TABLE shop.orders (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, code CHAR(8) CHARACTER SET ascii COLLATE ascii_bin UNIQUE KEY COMMENT 'code', total DECIMAL(10, 2) DEFAULT -1.5, state ENUM('new', 'paid') DEFAULT 'new', note TEXT, created TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3), location POINT NOT NULL SRID 4326, embedding VECTOR(3))",
		'CREATE TEMPORARY TABLE IF NOT EXISTS t (a INT, b INT AS (a + 1) STORED, c INT GENERATED ALWAYS AS (a * 2) VIRTUAL INVISIBLE, d DOUBLE PRECISION, e NATIONAL CHAR VARYING(10), f LONG VARCHAR, g SERIAL)',
		"CREATE TABLE items (id INT, order_id INT, CONSTRAINT fk_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE ON UPDATE SET NULL, INDEX idx_order USING BTREE (order_id DESC, (id + 1)) COMMENT 'x' INVISIBLE, FULLTEXT KEY (note), CHECK (id > 0) NOT ENFORCED, CONSTRAINT c2 CHECK (id < 10))",
		"CREATE TABLE t (a INT) ENGINE = InnoDB, DEFAULT CHARSET = utf8mb4 ROW_FORMAT DYNAMIC COMMENT 'table' AUTO_INCREMENT 10 STATS_PERSISTENT DEFAULT TABLESPACE ts STORAGE DISK UNION = (a, b)",
		'CREATE TABLE t LIKE shop.orders',
		'CREATE TABLE t (LIKE shop.orders)',
		'CREATE TABLE t (a INT) IGNORE AS SELECT 1 AS a',
		'CREATE TABLE t SELECT 1 AS a',
		'CREATE TABLE t (a INT) (SELECT 1 AS a)',
		"CREATE TABLE t (a INT, b DATE) PARTITION BY RANGE COLUMNS (a, b) SUBPARTITION BY LINEAR KEY ALGORITHM = 2 (a) SUBPARTITIONS 2 (PARTITION p0 VALUES LESS THAN (10, '2020-01-01') ENGINE = InnoDB COMMENT 'p0' (SUBPARTITION s0, SUBPARTITION s1 TABLESPACE ts), PARTITION p1 VALUES LESS THAN (MAXVALUE, MAXVALUE) (SUBPARTITION s2, SUBPARTITION s3))",
		'CREATE TABLE t (a INT) PARTITION BY LIST (a) (PARTITION p0 VALUES IN (1, 2), PARTITION p1 VALUES IN (3))',
		'CREATE TABLE t (a INT) PARTITION BY HASH (a) PARTITIONS 4',
	]);
});

test('the parser takes ALTER TABLE, CREATE INDEX and DROP INDEX', () => {
	assertAccepted([
		'ALTER TABLE t ADD COLUMN c INT NOT NULL AFTER b, ADD (d INT, e INT), ADD INDEX (c), ADD CONSTRAINT pk PRIMARY KEY (c), DROP COLUMN x, DROP PRIMARY KEY, DROP FOREIGN KEY fk, DROP INDEX i',
		'ALTER TABLE t ALTER COLUMN c SET DEFAULT (1 + 1), ALTER c DROP DEFAULT, ALTER INDEX i INVISIBLE, ALTER CHECK c1 NOT ENFORCED, CHANGE COLUMN a b INT FIRST, MODIFY c BIGINT',
		'ALTER TABLE t RENAME COLUMN a TO b, RENAME INDEX i TO j, RENAME TO u',
		'ALTER TABLE t CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_bin, ALGORITHM = INPLACE, LOCK = NONE',
		"ALTER TABLE t ENGINE = InnoDB COMMENT = 'x', FORCE",
		'ALTER TABLE t DISCARD TABLESPACE',
		'ALTER TABLE t ADD PARTITION (PARTITION p3 VALUES LESS THAN (30))',
		'ALTER TABLE t REORGANIZE PARTITION p0, p1 INTO (PARTITION p VALUES LESS THAN (20))',
		'ALTER TABLE t EXCHANGE PARTITION p WITH TABLE u WITHOUT VALIDATION',
		'ALTER TABLE t TRUNCATE PARTITION ALL',
		'ALTER TABLE t REMOVE PARTITIONING',
		'ALTER TABLE t PARTITION BY HASH (a) PARTITIONS 2',
		'CREATE UNIQUE INDEX i USING HASH ON t (a(10), b) KEY_BLOCK_SIZE = 8 ALGORITHM = INPLACE LOCK = SHARED',
		'CREATE SPATIAL INDEX i ON t (g)',
		'DROP INDEX i ON t ALGORITHM = COPY LOCK = EXCLUSIVE',
	]);
});

test('the parser takes tablespaces, log file groups, servers, spatial reference systems and resource groups', () => {
	assertAccepted([
		"CREATE TABLESPACE ts ADD DATAFILE 'ts.ibd' FILE_BLOCK_SIZE = 8192 ENGINE = InnoDB",
		"CREATE UNDO TABLESPACE undo_3 ADD DATAFILE 'undo_3.ibu'",
		"CREATE TABLESPACE ts ADD DATAFILE 'ts.dat' USE LOGFILE GROUP lg INITIAL_SIZE = 32M WAIT ENGINE NDB",
		"ALTER TABLESPACE ts ADD DATAFILE 'more.dat' INITIAL_SIZE 4M ENGINE NDB",
		'ALTER TABLESPACE ts RENAME TO ts2',
		'ALTER UNDO TABLESPACE undo_3 SET INACTIVE',
		"ALTER TABLESPACE ts ENCRYPTION = 'Y'",
		'DROP UNDO TABLESPACE undo_3',
		"CREATE LOGFILE GROUP lg ADD UNDOFILE 'undo.dat' INITIAL_SIZE = 16M UNDO_BUFFER_SIZE 2M ENGINE = NDB",
		"ALTER LOGFILE GROUP lg ADD UNDOFILE 'undo2.dat' ENGINE NDB",
		'DROP LOGFILE GROUP lg ENGINE = NDB',
		"CREATE SERVER s FOREIGN DATA WRAPPER mysql OPTIONS (USER 'remote', HOST '192.0.2.1', DATABASE 'shop', PORT 3306)",
		"ALTER SERVER s OPTIONS (PASSWORD 'secret')",
		'DROP SERVER IF EXISTS s',
		"CREATE OR REPLACE SPATIAL REFERENCE SYSTEM 4120 NAME 'Greek' ORGANIZATION 'EPSG' IDENTIFIED BY 4120 DEFINITION 'GEOGCS[]' DESCRIPTION 'x'",
		"CREATE SPATIAL REFERENCE SYSTEM IF NOT EXISTS 4121 NAME 'n' DEFINITION 'd'",
		'DROP SPATIAL REFERENCE SYSTEM IF EXISTS 4120',
		'CREATE RESOURCE GROUP batch TYPE = USER VCPU = 0-3, 8 THREAD_PRIORITY = 10 DISABLE',
		'ALTER RESOURCE GROUP batch VCPU 2 THREAD_PRIORITY -5 ENABLE',
		'ALTER RESOURCE GROUP batch DISABLE FORCE',
		'DROP RESOURCE GROUP batch FORCE',
	]);
});

test('deeply nested program bodies do not overflow the stack', () => {
	const depth = 20000;
	const blocks = `CREATE PROCEDURE p() ${'BEGIN '.repeat(depth)}SELECT 1;${' END;'.repeat(depth - 1)} END`;
	assert.equal(parse(blocks).errors.length, 0);
	const conditions = `CREATE PROCEDURE p() ${'IF a THEN '.repeat(depth)}SELECT 1;${' END IF;'.repeat(depth)}`;
	assert.equal(statementTexts(conditions).length, 1);
	assert.equal(parse(conditions).errors.length, 0);
});

test('the parser takes the stored programs and the body language of the manual', () => {
	const statements = [
		"CREATE DEFINER = 'admin'@'localhost' PROCEDURE IF NOT EXISTS db.p(IN a INT UNSIGNED, OUT b VARCHAR(20) CHARACTER SET utf8mb4, INOUT c DECIMAL(10, 2)) COMMENT 'x' NOT DETERMINISTIC READS SQL DATA SQL SECURITY INVOKER BEGIN DECLARE x, y INT DEFAULT 0; DECLARE e CONDITION FOR SQLSTATE '45000'; DECLARE c1 CURSOR FOR SELECT 1; DECLARE EXIT HANDLER FOR e, SQLEXCEPTION, NOT FOUND BEGIN END; OPEN c1; FETCH NEXT FROM c1 INTO x; CLOSE c1; END",
		"CREATE FUNCTION f(n INT) RETURNS ENUM('a', 'b') DETERMINISTIC RETURN IF(n > 0, 'a', 'b')",
		'CREATE PROCEDURE p() outer_block: BEGIN l: LOOP IF a THEN LEAVE l; ELSEIF b THEN ITERATE l; ELSE SET a = 1; END IF; END LOOP l; w: WHILE a DO SET a = a - 1; END WHILE w; REPEAT SET a = 1; UNTIL a END REPEAT; CASE a WHEN 1 THEN SELECT 1; ELSE BEGIN END; END CASE; END outer_block',
		"CREATE PROCEDURE p() BEGIN DECLARE n INT; GET STACKED DIAGNOSTICS CONDITION 1 n = MYSQL_ERRNO; RESIGNAL SET MESSAGE_TEXT = 'x'; SIGNAL SQLSTATE VALUE '45000' SET MYSQL_ERRNO = 1001, MESSAGE_TEXT = n; END",
		'CREATE FUNCTION f() RETURNS INT LANGUAGE JAVASCRIPT USING (lib, db.lib2 AS other) AS $$ return 1 $$',
		"CREATE AGGREGATE FUNCTION IF NOT EXISTS g RETURNS REAL SONAME 'g.so'",
		'CREATE TRIGGER IF NOT EXISTS t BEFORE UPDATE ON items FOR EACH ROW PRECEDES other SET NEW.a = OLD.a + 1',
		"CREATE EVENT e ON SCHEDULE EVERY 1 HOUR STARTS CURRENT_TIMESTAMP + INTERVAL 1 DAY ENDS '2030-01-01' ON COMPLETION NOT PRESERVE DISABLE ON REPLICA COMMENT 'c' DO CALL p()",
		"ALTER DEFINER = CURRENT_USER EVENT e ON SCHEDULE AT '2030-01-01 00:00:00' RENAME TO f ENABLE",
		"CREATE LIBRARY IF NOT EXISTS db.lib COMMENT 'tools' LANGUAGE JAVASCRIPT AS $js$ export function f() {} $js$",
		"ALTER PROCEDURE p COMMENT 'x' SQL SECURITY DEFINER",
		'DROP FUNCTION IF EXISTS db.f',
		'DROP LIBRARY lib',
	];
	for (const source of statements) assert.equal(firstError(source), undefined, source);
});

test('the parser takes the statements of accounts, sessions and administration of the manual', () => {
	const statements = [
		"CREATE USER IF NOT EXISTS 'u'@'%' IDENTIFIED WITH caching_sha2_password BY RANDOM PASSWORD AND IDENTIFIED WITH authentication_ldap_sasl, v@localhost DEFAULT ROLE r REQUIRE SUBJECT 's' AND ISSUER 'i' WITH MAX_QUERIES_PER_HOUR 10 PASSWORD EXPIRE INTERVAL 90 DAY ACCOUNT LOCK COMMENT 'c'",
		"ALTER USER u IDENTIFIED BY 'new' REPLACE 'old' RETAIN CURRENT PASSWORD, v DISCARD OLD PASSWORD",
		'ALTER USER u ADD 2 FACTOR IDENTIFIED WITH authentication_webauthn',
		"GRANT SELECT (a, b), INSERT ON TABLE db.t TO u, 'r'@'%' WITH GRANT OPTION AS admin WITH ROLE ALL EXCEPT r2",
		'GRANT r1, r2 TO u WITH ADMIN OPTION',
		"GRANT PROXY ON 'p'@'h' TO u",
		'REVOKE IF EXISTS ALL PRIVILEGES, GRANT OPTION FROM u IGNORE UNKNOWN USER',
		'SET DEFAULT ROLE ALL TO u, v',
		"SET PASSWORD FOR u = 'x' REPLACE 'y' RETAIN CURRENT PASSWORD",
		'SET GLOBAL max_connections = 10, @a := 1, @@session.sql_mode = DEFAULT, NAMES utf8mb4 COLLATE utf8mb4_bin',
		'SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED, READ ONLY',
		'START TRANSACTION WITH CONSISTENT SNAPSHOT, READ WRITE',
		'COMMIT WORK AND NO CHAIN NO RELEASE',
		'ROLLBACK TO SAVEPOINT s',
		'LOCK TABLES t READ LOCAL, u AS v WRITE',
		"XA START 'gtrid', 'bqual', 1",
		"PREPARE s FROM 'SELECT ?'",
		'EXECUTE s USING @a, @b',
		"LOAD DATA LOCAL INFILE 'f.csv' IGNORE INTO TABLE t CHARACTER SET latin1 FIELDS TERMINATED BY ',' ENCLOSED BY '\"' LINES TERMINATED BY '\\n' IGNORE 1 LINES (a, @b) SET c = @b",
		'HANDLER t READ i >= (1, 2) WHERE a > 0 LIMIT 5',
		"SHOW EXTENDED FULL COLUMNS FROM t IN db LIKE 'a%'",
		'SHOW GRANTS FOR u USING r',
		"SHOW BINLOG EVENTS IN 'log.000001' FROM 4 LIMIT 2, 10",
		'EXPLAIN ANALYZE FORMAT = JSON INTO @plan FOR SCHEMA db SELECT * FROM t',
		"CHANGE REPLICATION SOURCE TO SOURCE_HOST = 'h', SOURCE_PORT = 3306, PRIVILEGE_CHECKS_USER = 'p'@'h', IGNORE_SERVER_IDS = (1, 2) FOR CHANNEL c",
		"CHANGE REPLICATION FILTER REPLICATE_DO_TABLE = (db.t), REPLICATE_WILD_IGNORE_TABLE = ('db.%'), REPLICATE_REWRITE_DB = ((a, b))",
		"START REPLICA SQL_THREAD UNTIL SOURCE_LOG_FILE = 'f', SOURCE_LOG_POS = 4 USER = 'u' PASSWORD = 'p'",
		'FLUSH NO_WRITE_TO_BINLOG BINARY LOGS, PRIVILEGES',
		'FLUSH TABLES t1, t2 WITH READ LOCK',
		'RESET BINARY LOGS AND GTIDS TO 5',
		'ANALYZE TABLE t UPDATE HISTOGRAM ON a, b WITH 16 BUCKETS AUTO UPDATE',
		'CHECK TABLE t1, t2 FOR UPGRADE QUICK',
		"INSTALL COMPONENT 'file://component_validate_password' SET GLOBAL validate_password.length = 10",
		'ALTER INSTANCE RELOAD TLS FOR CHANNEL mysql_admin NO ROLLBACK ON ERROR',
		"CLONE INSTANCE FROM 'u'@'h':3306 IDENTIFIED BY 'p' DATA DIRECTORY = '/d' REQUIRE NO SSL",
		'CREATE RESOURCE GROUP g TYPE = USER VCPU = 0-3, 5 THREAD_PRIORITY = 10 ENABLE',
		"CREATE MASKING POLICY m (c) CASE WHEN CURRENT_ROLE_IN('admin') THEN c ELSE 'x' END",
		'KILL QUERY 5',
	];
	for (const source of statements) assert.equal(firstError(source), undefined, source);
});

test('BEGIN starts a transaction at the top level and a block in a program body', () => {
	assert.equal(firstError('BEGIN WORK'), undefined);
	assert.equal(firstError('CREATE PROCEDURE p() BEGIN BEGIN WORK; END')?.text, ';');
});
