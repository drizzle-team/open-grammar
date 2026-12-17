import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse, tokenize, type MysqlOptions } from '../../dialects/mysql/src/index.ts';

function statementTexts(source: string, options?: MysqlOptions): string[] {
	return parse(source, options).statements.map((statement) => source.slice(statement.start, statement.end));
}

function firstError(source: string, options?: MysqlOptions): { kind: string; message: string; code?: string; text: string } | undefined {
	const error = parse(source, options).errors[0];
	return error === undefined ? undefined : { kind: error.kind, message: error.message, code: error.code, text: source.slice(error.start, error.end) };
}

const programs = [
	'CREATE DEFINER = CURRENT_USER() PROCEDURE p() BEGIN SELECT 1; SELECT 2; END',
	"CREATE DEFINER = 'u'@'%' PROCEDURE p() BEGIN SELECT 1; SELECT 2; END",
	'CREATE PROCEDURE p() DETERMINISTIC IF 1 THEN SELECT 1; END IF',
	'CREATE PROCEDURE p() BEGIN DECLARE CONTINUE HANDLER FOR SQLEXCEPTION IF 1 THEN SELECT 1; END IF; SELECT 2; END',
	'CREATE PROCEDURE p() l: LOOP SELECT 1; END LOOP l',
	'CREATE FUNCTION f(a INT) RETURNS INT DETERMINISTIC BEGIN IF (a > 1) THEN RETURN IF(a, 1, 2); END IF; RETURN CASE WHEN a THEN IF(a, 3, 4) END; END',
	'CREATE PROCEDURE IF NOT EXISTS p() BEGIN DROP TABLE IF EXISTS t; IF NOT EXISTS (SELECT 1) THEN SELECT 1; END IF; END',
	'CREATE FUNCTION f() RETURNS INT LANGUAGE JAVASCRIPT AS $$ return 1; $$',
	"CREATE FUNCTION f() RETURNS INT LANGUAGE JAVASCRIPT AS $js$ let a = '$$'; return 1; $js$",
	'CREATE TRIGGER t BEFORE INSERT ON x FOR EACH ROW BEGIN SET NEW.a = 1; END',
	'CREATE EVENT e ON SCHEDULE EVERY 1 DAY DO BEGIN SELECT 1; END',
	'ALTER EVENT e DO BEGIN SELECT 1; END',
	'CREATE FUNCTION g(low INT, end INT) RETURNS INT BEGIN IF low > end THEN RETURN end; END IF; RETURN low; END',
	'CREATE PROCEDURE p() BEGIN DECLARE x INT; SET x = CASE IF(1, 1, 0) WHEN 1 THEN 1 END; END',
	"CREATE PROCEDURE p() BEGIN DECLARE x INT; SET x = CASE REPEAT('a', 1) WHEN 'a' THEN 1 END; END",
	'CREATE PROCEDURE p() BEGIN DECLARE x INT; CASE IF(1, 1, 0) WHEN 1 THEN SET x = 1; END CASE; END',
	'CREATE PROCEDURE p() BEGIN DECLARE begin INT DEFAULT 1; SELECT begin; END',
	'CREATE PROCEDURE p() BEGIN SELECT a AS begin, b AS `loop`, c AS `if`, d AS end FROM t; END',
	'CREATE PROCEDURE p() BEGIN DECLARE end INT DEFAULT 1; SET end = 2; SELECT end; END',
	'CREATE PROCEDURE p() BEGIN SELECT 1 /*!80000 ; SELECT 2 */; END',
];

test('a program body is one statement, with and without DELIMITER lines', () => {
	for (const program of programs) {
		assert.deepEqual(statementTexts(`${program}; SELECT 9`), [program, 'SELECT 9'], program);
		assert.deepEqual(statementTexts(`DELIMITER //\n${program} //\nSELECT 9 //`), [program, 'SELECT 9'], program);
	}
});

test('8.4 and later read $$ ... $$ and $tag$ ... $tag$ as the body of a JavaScript program, and 8.0 reads $$ as a name', () => {
	const body = tokenize('AS $js$ a; $$ b $js$ x', { version: '9.7.4' }).tokens.filter((token) => !token.isTrivia).map((token) => token.kind);
	assert.deepEqual(body, ['AS', 'DOLLAR_QUOTED_STRING', 'IDENT']);
	assert.equal(firstError('SELECT 1 AS $$x$$', { version: '8.0.46' }), undefined);
	assert.equal(firstError('SELECT 1 AS $$x$$', { version: '8.4.13' })?.text, '$$x$$');
	assert.equal(firstError('CREATE FUNCTION f() RETURNS INT LANGUAGE JAVASCRIPT AS $$ return 1;')?.kind, 'lexical');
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
		'CREATE FUNCTION f(n INT) RETURNS ENUM(\'a\', \'b\') DETERMINISTIC RETURN IF(n > 0, \'a\', \'b\')',
		'CREATE PROCEDURE p() outer_block: BEGIN l: LOOP IF a THEN LEAVE l; ELSEIF b THEN ITERATE l; ELSE SET a = 1; END IF; END LOOP l; w: WHILE a DO SET a = a - 1; END WHILE w; REPEAT SET a = 1; UNTIL a END REPEAT; CASE a WHEN 1 THEN SELECT 1; ELSE BEGIN END; END CASE; END outer_block',
		"CREATE PROCEDURE p() BEGIN DECLARE n INT; GET STACKED DIAGNOSTICS CONDITION 1 n = MYSQL_ERRNO; RESIGNAL SET MESSAGE_TEXT = 'x'; SIGNAL SQLSTATE VALUE '45000' SET MYSQL_ERRNO = 1001, MESSAGE_TEXT = n; END",
		'CREATE FUNCTION f() RETURNS INT LANGUAGE JAVASCRIPT USING (lib, db.lib2 AS other) AS $$ return 1 $$',
		'CREATE AGGREGATE FUNCTION IF NOT EXISTS g RETURNS REAL SONAME \'g.so\'',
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
		"EXPLAIN ANALYZE FORMAT = JSON INTO @plan FOR SCHEMA db SELECT * FROM t",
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

test('the checks of a program body see the parameters, the declarations and the labels around them', () => {
	const cases: [string, string, string][] = [
		['CREATE PROCEDURE p() BEGIN SELECT * FROM t LIMIT x; END', 'Undeclared variable: x', '42000'],
		['CREATE PROCEDURE p() l: BEGIN LEAVE m; END', 'LEAVE with no matching label: m', '42000'],
		['CREATE PROCEDURE p() l: BEGIN ITERATE l; END', 'ITERATE with no matching label: l', '42000'],
		['CREATE PROCEDURE p() l: BEGIN l: LOOP LEAVE l; END LOOP; END', 'Redefining label l', '42000'],
		['CREATE PROCEDURE p() l: BEGIN END k', 'End-label k without match', '42000'],
		['CREATE PROCEDURE p() BEGIN DECLARE a INT; DECLARE a INT; END', 'Duplicate variable: a', '42000'],
		['CREATE PROCEDURE p() BEGIN DECLARE c CURSOR FOR SELECT 1; DECLARE x INT; END', 'Variable or condition declaration after cursor or handler declaration', '42000'],
		['CREATE PROCEDURE p() BEGIN OPEN c; END', 'Undefined CURSOR: c', '42000'],
		['CREATE PROCEDURE p() BEGIN DECLARE EXIT HANDLER FOR x BEGIN END; END', 'Undefined CONDITION: x', '42000'],
		["CREATE PROCEDURE p() BEGIN DECLARE EXIT HANDLER FOR SQLSTATE '00000' BEGIN END; END", "Bad SQLSTATE: '00000'", '42000'],
		['CREATE PROCEDURE p(a INT, a INT) SELECT 1', 'Duplicate parameter: a', '42000'],
		['CREATE PROCEDURE p() RETURN 1', 'RETURN is only allowed in a FUNCTION', '42000'],
		['CREATE FUNCTION f() RETURNS INT BEGIN END', 'No RETURN found in FUNCTION f', '42000'],
		['CREATE FUNCTION f() RETURNS INT BEGIN SELECT 1; RETURN 1; END', 'Not allowed to return a result set from a function', '0A000'],
		['CREATE FUNCTION f() RETURNS INT BEGIN COMMIT; RETURN 1; END', 'Explicit or implicit commit is not allowed in stored function or trigger.', 'HY000'],
		["CREATE TRIGGER t BEFORE INSERT ON x FOR EACH ROW BEGIN PREPARE s FROM 'SELECT 1'; END", 'Dynamic SQL is not allowed in stored function or trigger', '0A000'],
		['CREATE TRIGGER t BEFORE DELETE ON x FOR EACH ROW SET @a = NEW.a', 'There is no NEW row in on DELETE trigger', 'HY000'],
		['CREATE PROCEDURE p() LOCK TABLES t READ', 'LOCK is not allowed in stored procedures', '0A000'],
		['CREATE PROCEDURE p() CREATE PROCEDURE q() SELECT 1', "Can't create a PROCEDURE from within another stored routine", '2F003'],
		['CREATE FUNCTION f() RETURNS VARCHAR(16384) RETURN 1', "Column length too big for column '' (max = 16383); use BLOB or TEXT instead", '42000'],
	];
	for (const [source, message, code] of cases) {
		const error = firstError(source);
		assert.equal(error?.kind, 'check', source);
		assert.equal(error?.message, message, source);
		assert.equal(error?.code, code, source);
	}
	assert.equal(firstError('CREATE PROCEDURE p(x INT) BEGIN DECLARE y INT; SELECT a INTO y FROM t LIMIT x; END'), undefined);
});

test('the checks of the other statements report the errors that the servers raise while they parse', () => {
	const cases: [string, string, string][] = [
		["EXPLAIN FORMAT = 'brief' SELECT 1", "Unknown EXPLAIN format name: 'brief'", 'HY000'],
		['EXPLAIN INTO @a SELECT 1', 'EXPLAIN INTO does not support implicit FORMAT.', '0A000'],
		["DROP USER 'u'@'h@h'", "Malformed hostname (illegal symbol: '@')", 'HY000'],
		["CREATE USER u REQUIRE SUBJECT 'a' AND SUBJECT 'b'", "Option 'SUBJECT' used twice in statement", 'HY000'],
		["SET NAMES 'nope'", "Unknown character set: 'nope'", '42000'],
		['ALTER USER u 4 FACTOR UNREGISTER', "Incorrect nth factor value: '4'", 'HY000'],
		["START REPLICA UNTIL SOURCE_LOG_POS = 4", 'Incorrect parameter or combination of parameters for START REPLICA UNTIL', 'HY000'],
	];
	for (const [source, message, code] of cases) {
		const error = firstError(source);
		assert.equal(error?.kind, 'check', source);
		assert.equal(error?.message, message, source);
		assert.equal(error?.code, code, source);
	}
	const syntaxErrors: [string, string][] = [
		['COMMIT AND CHAIN RELEASE', 'RELEASE'],
		['CREATE ROLE event', 'event'],
		['GRANT r1, SELECT TO u', 'SELECT'],
		['SHOW FULL STATUS', 'STATUS'],
		['OPTIMIZE TABLE t QUICK', 'QUICK'],
		["CHANGE REPLICATION SOURCE TO SOURCE_PORT = '3306'", "'3306'"],
		['FLUSH SLOW LOGS, RELAY LOGS FOR CHANNEL c', 'c'],
	];
	for (const [source, text] of syntaxErrors) {
		const error = firstError(source);
		assert.equal(error?.kind, 'syntax', source);
		assert.equal(error?.text, text, source);
	}
});

test('a program body holds the statements of data definition, and a function cannot hold those that commit', () => {
	const bodies = [
		'CREATE PROCEDURE p() BEGIN CREATE TABLE t2 (a INT PRIMARY KEY, b VARCHAR(10)); ALTER TABLE t2 ADD COLUMN c INT; CREATE INDEX i ON t2 (b); DROP TABLE IF EXISTS t3; END',
		'CREATE EVENT e ON SCHEDULE EVERY 1 DAY DO BEGIN CREATE OR REPLACE VIEW v AS SELECT 1; RENAME TABLE a TO b; TRUNCATE TABLE b; END',
		'CREATE FUNCTION f() RETURNS INT BEGIN CREATE TEMPORARY TABLE t (a INT); DROP TEMPORARY TABLE t; RETURN 1; END',
	];
	for (const source of bodies) assert.equal(firstError(source), undefined, source);
	const commit = 'Explicit or implicit commit is not allowed in stored function or trigger.';
	assert.equal(firstError('CREATE FUNCTION f() RETURNS INT BEGIN CREATE TABLE t (a INT); RETURN 1; END')?.message, commit);
	assert.equal(firstError('CREATE TRIGGER t BEFORE INSERT ON x FOR EACH ROW DROP VIEW v')?.message, commit);
	assert.equal(firstError('CREATE PROCEDURE p() ALTER VIEW v AS SELECT 2')?.message, 'ALTER VIEW is not allowed in stored procedures');
});
