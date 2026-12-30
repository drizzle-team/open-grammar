import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type MysqlOptions, parse } from '../../dialects/mysql/src/index.ts';

function firstError(
	source: string,
	options?: MysqlOptions,
): { kind: string; message: string; code?: string; text: string } | undefined {
	const error = parse(source, options).errors[0];
	return error === undefined
		? undefined
		: { kind: error.kind, message: error.message, code: error.code, text: source.slice(error.start, error.end) };
}

test('the grammar checks report the errors that the servers raise in data definition, with their SQLSTATE', () => {
	const cases: [string, string, string, string][] = [
		[
			'CREATE TABLE t (a INT DEFAULT 0 AUTO_INCREMENT)',
			"Invalid default value for 'a'",
			'42000',
			'a INT DEFAULT 0 AUTO_INCREMENT',
		],
		[
			"CREATE TABLE t (a TEXT DEFAULT 'x')",
			"BLOB, TEXT, GEOMETRY or JSON column 'a' can't have a default value",
			'42000',
			"DEFAULT 'x'",
		],
		['CREATE TABLE t (a INT ON UPDATE NOW())', "Invalid ON UPDATE clause for 'a' column", 'HY000', 'ON UPDATE NOW()'],
		[
			'CREATE TABLE t (a INT AS (1) DEFAULT 1)',
			'Incorrect usage of DEFAULT and generated column',
			'HY000',
			'DEFAULT 1',
		],
		['CREATE TABLE t (a INT SRID 4326)', 'Incorrect usage of SRID and non-geometry column', 'HY000', 'SRID 4326'],
		[
			'CREATE TABLE t (a TEXT, FULLTEXT KEY (a DESC))',
			'Incorrect usage of spatial/fulltext/hash index and explicit index order',
			'HY000',
			'a DESC',
		],
		['CREATE TABLE t (a INT, KEY i (a(0)))', "Key part 'a' length cannot be 0", 'HY000', 'a(0)'],
		['CREATE TABLE t (a TIME(7))', "Too-big precision 7 specified for 'a'. Maximum is 6.", '42000', 'TIME(7)'],
		[
			'CREATE TABLE t (a CHAR(256))',
			"Column length too big for column 'a' (max = 255); use BLOB or TEXT instead",
			'42000',
			'CHAR(256)',
		],
		['CREATE TABLE t (a YEAR(2))', 'Invalid display width. Use YEAR instead.', 'HY000', 'YEAR(2)'],
		[
			'CREATE TABLE t (a INT DEFAULT (shop.price()))',
			"Default value expression of column 'a' contains a disallowed function.",
			'HY000',
			'shop.price()',
		],
		[
			'CREATE TABLE t (a CHAR(1) CHARSET latin1 COLLATE utf8mb4_bin)',
			"COLLATION 'utf8mb4_bin' is not valid for CHARACTER SET 'latin1'",
			'42000',
			'COLLATE utf8mb4_bin',
		],
		[
			'CREATE TABLE t (a INT) CHARSET latin1 CHARSET utf8mb4',
			"Conflicting declarations: 'CHARACTER SET latin1' and 'CHARACTER SET utf8mb4'",
			'HY000',
			'CHARSET utf8mb4',
		],
		['CREATE TABLE t (a INT) CHARSET = klingon', "Unknown character set: 'klingon'", '42000', 'klingon'],
		[
			'CREATE TABLE t (a INT) AUTOEXTEND_SIZE = big',
			'A size parameter was incorrectly specified, either number or on the form 10M',
			'HY000',
			'big',
		],
		[
			"CREATE TABLE t (a INT) ENGINE_ATTRIBUTE = 'not json'",
			`Invalid json attribute, error: "Invalid value." at pos 0: 'not json'`,
			'HY000',
			"'not json'",
		],
		['ALTER TABLE t ALGORITHM = fastest', "Unknown ALGORITHM 'fastest'", 'HY000', 'fastest'],
		['DROP INDEX i ON t LOCK = total', "Unknown LOCK type 'total'", 'HY000', 'total'],
		[
			'CREATE TABLE t (a INT) PARTITION BY HASH (a) (PARTITION p VALUES LESS THAN (1))',
			'Only RANGE PARTITIONING can use VALUES LESS THAN in partition definition',
			'HY000',
			'VALUES LESS THAN (1)',
		],
		[
			'CREATE TABLE t (a INT) PARTITION BY LIST (a)',
			'For LIST partitions each partition must be defined',
			'HY000',
			'PARTITION BY LIST (a)',
		],
		[
			'CREATE TABLE t (a INT) PARTITION BY HASH (a) PARTITIONS 0',
			'Number of partitions = 0 is not an allowed value',
			'HY000',
			'0',
		],
		[
			'CREATE TABLE t (a INT) PARTITION BY RANGE (a) (PARTITION p VALUES LESS THAN (1, 2))',
			'Cannot have more than one value for this type of RANGE partitioning',
			'HY000',
			'VALUES LESS THAN (1, 2)',
		],
		[
			'CREATE TABLE t (a INT) PARTITION BY RANGE COLUMNS (a) (PARTITION p VALUES LESS THAN (1, 2))',
			'Inconsistency in usage of column lists for partitioning',
			'HY000',
			'VALUES LESS THAN (1, 2)',
		],
		[
			'CREATE TABLE t (a INT, b INT) PARTITION BY LIST COLUMNS (a, b) (PARTITION p VALUES IN (1, (2, 3)))',
			'This partition function is not allowed',
			'HY000',
			'VALUES IN (1, (2, 3))',
		],
		[
			'ALTER TABLE t ADD PARTITION (PARTITION p VALUES LESS THAN (limit_column))',
			"Unknown column 'limit_column' in 'partition function'",
			'42S22',
			'limit_column',
		],
		[
			"CREATE SPATIAL REFERENCE SYSTEM 4326 NAME 'n'",
			'Missing mandatory attribute DEFINITION.',
			'SR006',
			"CREATE SPATIAL REFERENCE SYSTEM 4326 NAME 'n'",
		],
		[
			"CREATE SPATIAL REFERENCE SYSTEM 4326 NAME 'n' NAME 'm' DEFINITION 'd'",
			'Multiple definitions of attribute NAME.',
			'SR006',
			'NAME',
		],
		[
			"CREATE SPATIAL REFERENCE SYSTEM 4326 NAME ' n' DEFINITION 'd'",
			"The spatial reference system name can't be an empty string or start or end with whitespace.",
			'SR006',
			"' n'",
		],
		["CREATE SPATIAL REFERENCE SYSTEM 0 NAME 'n' DEFINITION 'd'", 'SRID 0 is not modifiable.', 'SR000', '0'],
		[
			"CREATE SPATIAL REFERENCE SYSTEM 4294967296 NAME 'n' DEFINITION 'd'",
			"SRID value is out of range in 'CREATE SPATIAL REFERENCE SYSTEM'",
			'22003',
			'4294967296',
		],
		['CREATE VIEW v AS SELECT 1 INTO @x', "View's SELECT contains a 'INTO' clause", 'HY000', 'INTO @x'],
		['CREATE VIEW v AS SELECT @x', "View's SELECT contains a variable or parameter", 'HY000', '@x'],
		[
			'CREATE JSON DUALITY VIEW v (a) AS SELECT 1',
			'Invalid JSON duality view definition: Specifying column list is not supported for duality views.',
			'HY000',
			'v (a) AS SELECT 1',
		],
		[
			'CREATE JSON DUALITY VIEW v AS SELECT 1 WITH CHECK OPTION',
			'Invalid JSON duality view definition: WITH [LOCAL/CASCADED] CHECK OPTION clause is not supported.',
			'HY000',
			'v AS SELECT 1 WITH CHECK OPTION',
		],
		[
			"SELECT JSON_DUALITY_OBJECT('_id': a) FROM t",
			'JSON_DUALITY_OBJECT() can only be used to define a JSON duality view.',
			'HY000',
			"JSON_DUALITY_OBJECT('_id': a)",
		],
		[
			"CREATE EXTERNAL TABLE t (a INT) FILES = (URI 'oci://bucket/a/')",
			'External storage engine is not specified',
			'HY000',
			"CREATE EXTERNAL TABLE t (a INT) FILES = (URI 'oci://bucket/a/')",
		],
	];
	for (const [source, message, code, text] of cases) {
		assert.deepEqual(firstError(source), { kind: 'check', message, code, text }, source);
	}
});

test('a form that the servers reject while they parse is a syntax error at the token where they stop', () => {
	const cases: [string, string][] = [
		['CREATE TABLE t (a INT) DEFAULT ENCRYPTION = 1', 'ENCRYPTION'],
		['CREATE TABLE t (a INT) READ ONLY = 1', 'READ'],
		['CREATE TABLE t (a INT) PACK_KEYS = 2', '2'],
		['CREATE DATABASE d CHARSET utf8mb4, COLLATE utf8mb4_bin', ','],
		['DROP DATABASE d, e', ','],
		['DROP RESOURCE GROUP g FORCE FORCE', 'FORCE'],
		['DROP TABLESPACE IF EXISTS ts', 'IF'],
		['CREATE DEFINER = CURRENT_USER ALGORITHM = MERGE VIEW v AS SELECT 1', 'ALGORITHM'],
		['CREATE OR REPLACE VIEW IF NOT EXISTS v AS SELECT 1', 'IF'],
		['ALTER TABLE t ADD c INT, DROP PARTITION p', 'PARTITION'],
		['ALTER TABLE t REBUILD PARTITION LOCAL', ''],
		['CREATE TABLE t (a INT) PARTITION BY HASH (a) PARTITIONS 3 (PARTITION x, PARTITION y)', '('],
		['CREATE TABLE t (a INT) PARTITION BY KEY ALGORITHM = 3 (a)', '3'],
		['CREATE TABLE t (a INT DEFAULT 1 AS (1))', 'AS'],
		['CREATE TABLE t (a INT REFERENCES u (b) ON DELETE CASCADE ON DELETE CASCADE)', 'DELETE'],
		['CREATE TABLE t (a INT COLLATE latin1_bin COLLATE latin1_bin)', 'COLLATE'],
		['CREATE FULLTEXT INDEX i ON t (a) USING BTREE', 'USING'],
		["CREATE INDEX i ON t (a) ALGORITHM = COPY COMMENT 'x'", 'COMMENT'],
		["CREATE JSON DUALITY VIEW v AS SELECT OTHER_OBJECT('_id': a) FROM t", ':'],
	];
	for (const [source, text] of cases) {
		const error = firstError(source);
		assert.equal(error?.kind, 'syntax', source);
		assert.equal(error?.text, text, source);
	}
});

test('a syntax error later in the statement comes before an error that the servers raise after the parse', () => {
	assert.equal(firstError('CREATE TABLE t (a INT) PARTITION BY RANGE (a) INTERVAL (10)')?.kind, 'syntax');
	assert.equal(firstError("CREATE TABLE t (a TEXT DEFAULT 'x' CHARSET latin1)")?.kind, 'syntax');
});

test('the checks of a program body see the parameters, the declarations and the labels around them', () => {
	const cases: [string, string, string][] = [
		['CREATE PROCEDURE p() BEGIN SELECT * FROM t LIMIT x; END', 'Undeclared variable: x', '42000'],
		['CREATE PROCEDURE p() l: BEGIN LEAVE m; END', 'LEAVE with no matching label: m', '42000'],
		['CREATE PROCEDURE p() l: BEGIN ITERATE l; END', 'ITERATE with no matching label: l', '42000'],
		['CREATE PROCEDURE p() l: BEGIN l: LOOP LEAVE l; END LOOP; END', 'Redefining label l', '42000'],
		['CREATE PROCEDURE p() l: BEGIN END k', 'End-label k without match', '42000'],
		['CREATE PROCEDURE p() BEGIN DECLARE a INT; DECLARE a INT; END', 'Duplicate variable: a', '42000'],
		[
			'CREATE PROCEDURE p() BEGIN DECLARE c CURSOR FOR SELECT 1; DECLARE x INT; END',
			'Variable or condition declaration after cursor or handler declaration',
			'42000',
		],
		['CREATE PROCEDURE p() BEGIN OPEN c; END', 'Undefined CURSOR: c', '42000'],
		['CREATE PROCEDURE p() BEGIN DECLARE EXIT HANDLER FOR x BEGIN END; END', 'Undefined CONDITION: x', '42000'],
		[
			"CREATE PROCEDURE p() BEGIN DECLARE EXIT HANDLER FOR SQLSTATE '00000' BEGIN END; END",
			"Bad SQLSTATE: '00000'",
			'42000',
		],
		['CREATE PROCEDURE p(a INT, a INT) SELECT 1', 'Duplicate parameter: a', '42000'],
		['CREATE PROCEDURE p() RETURN 1', 'RETURN is only allowed in a FUNCTION', '42000'],
		['CREATE FUNCTION f() RETURNS INT BEGIN END', 'No RETURN found in FUNCTION f', '42000'],
		[
			'CREATE FUNCTION f() RETURNS INT BEGIN SELECT 1; RETURN 1; END',
			'Not allowed to return a result set from a function',
			'0A000',
		],
		[
			'CREATE FUNCTION f() RETURNS INT BEGIN COMMIT; RETURN 1; END',
			'Explicit or implicit commit is not allowed in stored function or trigger.',
			'HY000',
		],
		[
			"CREATE TRIGGER t BEFORE INSERT ON x FOR EACH ROW BEGIN PREPARE s FROM 'SELECT 1'; END",
			'Dynamic SQL is not allowed in stored function or trigger',
			'0A000',
		],
		[
			'CREATE TRIGGER t BEFORE DELETE ON x FOR EACH ROW SET @a = NEW.a',
			'There is no NEW row in on DELETE trigger',
			'HY000',
		],
		['CREATE PROCEDURE p() LOCK TABLES t READ', 'LOCK is not allowed in stored procedures', '0A000'],
		[
			'CREATE PROCEDURE p() CREATE PROCEDURE q() SELECT 1',
			"Can't create a PROCEDURE from within another stored routine",
			'2F003',
		],
		[
			'CREATE FUNCTION f() RETURNS VARCHAR(16384) RETURN 1',
			"Column length too big for column '' (max = 16383); use BLOB or TEXT instead",
			'42000',
		],
	];
	for (const [source, message, code] of cases) {
		const error = firstError(source);
		assert.equal(error?.kind, 'check', source);
		assert.equal(error?.message, message, source);
		assert.equal(error?.code, code, source);
	}
	assert.equal(
		firstError('CREATE PROCEDURE p(x INT) BEGIN DECLARE y INT; SELECT a INTO y FROM t LIMIT x; END'),
		undefined,
	);
});

test('the checks of the other statements report the errors that the servers raise while they parse', () => {
	const cases: [string, string, string][] = [
		["EXPLAIN FORMAT = 'brief' SELECT 1", "Unknown EXPLAIN format name: 'brief'", 'HY000'],
		['EXPLAIN INTO @a SELECT 1', 'EXPLAIN INTO does not support implicit FORMAT.', '0A000'],
		["DROP USER 'u'@'h@h'", "Malformed hostname (illegal symbol: '@')", 'HY000'],
		["CREATE USER u REQUIRE SUBJECT 'a' AND SUBJECT 'b'", "Option 'SUBJECT' used twice in statement", 'HY000'],
		["SET NAMES 'nope'", "Unknown character set: 'nope'", '42000'],
		['ALTER USER u 4 FACTOR UNREGISTER', "Incorrect nth factor value: '4'", 'HY000'],
		[
			'START REPLICA UNTIL SOURCE_LOG_POS = 4',
			'Incorrect parameter or combination of parameters for START REPLICA UNTIL',
			'HY000',
		],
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
	assert.equal(
		firstError('CREATE FUNCTION f() RETURNS INT BEGIN CREATE TABLE t (a INT); RETURN 1; END')?.message,
		commit,
	);
	assert.equal(firstError('CREATE TRIGGER t BEFORE INSERT ON x FOR EACH ROW DROP VIEW v')?.message, commit);
	assert.equal(
		firstError('CREATE PROCEDURE p() ALTER VIEW v AS SELECT 2')?.message,
		'ALTER VIEW is not allowed in stored procedures',
	);
});

test('the grammar checks report the errors that the servers raise while they parse, with their SQLSTATE', () => {
	const cases: [string, string, string][] = [
		['SELECT abs(1, 2)', "Incorrect parameter count in the call to native function 'abs'", '42000'],
		['SELECT concat_ws()', "Incorrect parameter count in the call to native function 'concat_ws'", '42000'],
		['SELECT can_access_column()', "Access to native function 'can_access_column' is rejected.", 'HY000'],
		['SELECT DISTINCT ALL a FROM t', 'Incorrect usage of ALL and DISTINCT', 'HY000'],
		['SELECT * FROM (SELECT 1)', 'Every derived table must have its own alias', '42000'],
		['SELECT * FROM t LIMIT a', 'Undeclared variable: a', '42000'],
		["SELECT DATE '2020-02-30'", "Incorrect DATE value: '2020-02-30'", 'HY000'],
		["SELECT TIMESTAMP '2020-10-01'", "Incorrect DATETIME value: '2020-10-01'", 'HY000'],
		['SELECT CAST(a AS DATETIME(7)) FROM t', "Too-big precision 7 specified for 'CAST'. Maximum is 6.", '42000'],
		[
			'SELECT CAST(a AS DECIMAL(3, 4)) FROM t',
			"For float(M,D), double(M,D) or decimal(M,D), M must be >= D (column '').",
			'42000',
		],
		['SELECT 1 INTO @a FROM t INTO @b', 'Multiple INTO clauses in one query block.', 'HY000'],
		[
			'SELECT 1 INTO @a UNION SELECT 2',
			'Misplaced INTO clause, INTO is not allowed inside subqueries, and must be placed at end of UNION clauses.',
			'HY000',
		],
		['SELECT * FROM t, t', "Not unique table/alias: 't'", '42000'],
		['DELETE a.* FROM t AS b', "Unknown table 'a' in MULTI DELETE", '42S02'],
		[
			'SELECT a FROM t UNION SELECT SQL_CALC_FOUND_ROWS a FROM t',
			"Incorrect usage/placement of 'SQL_CALC_FOUND_ROWS'",
			'42000',
		],
		[
			'SELECT * FROM t WHERE a IN (SELECT a FROM t LIMIT 1)',
			"This version of MySQL doesn't yet support 'LIMIT & IN/ALL/ANY/SOME subquery'",
			'42000',
		],
	];
	for (const [source, message, code] of cases) {
		const error = firstError(source);
		assert.equal(error?.kind, 'check', source);
		assert.equal(error?.message, message, source);
		assert.equal(error?.code, code, source);
	}
	assert.equal(
		firstError("SELECT DATE '2020/10/01', TIME '1 10:00', TIMESTAMP '2020-10-01T10:00:00+05:30'"),
		undefined,
	);
	assert.equal(firstError('WITH rollup AS (SELECT 1) SELECT * FROM rollup')?.text, 'WITH');
});
