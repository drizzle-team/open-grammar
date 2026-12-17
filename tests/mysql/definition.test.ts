import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse, type MysqlOptions } from '../../dialects/mysql/src/index.ts';

function errorsOf(source: string, options?: MysqlOptions): string[] {
	return parse(source, options).errors.map((error) => `${error.kind} ${error.message} at "${source.slice(error.start, error.end)}"`);
}

function assertAccepted(statements: readonly string[], options?: MysqlOptions): void {
	for (const statement of statements) assert.deepEqual(errorsOf(statement, options), [], statement);
}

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
		'CREATE DATABASE IF NOT EXISTS shop DEFAULT CHARACTER SET = utf8mb4 COLLATE utf8mb4_bin ENCRYPTION = \'N\'',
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
		'CREATE TABLE items (id INT, order_id INT, CONSTRAINT fk_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE ON UPDATE SET NULL, INDEX idx_order USING BTREE (order_id DESC, (id + 1)) COMMENT \'x\' INVISIBLE, FULLTEXT KEY (note), CHECK (id > 0) NOT ENFORCED, CONSTRAINT c2 CHECK (id < 10))',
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
		'ALTER TABLE t ENGINE = InnoDB COMMENT = \'x\', FORCE',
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

function firstError(source: string): { kind: string; message: string; code?: string; text: string } | undefined {
	const error = parse(source).errors[0];
	return error === undefined ? undefined : { kind: error.kind, message: error.message, code: error.code, text: source.slice(error.start, error.end) };
}

test('the grammar checks report the errors that the servers raise in data definition, with their SQLSTATE', () => {
	const cases: [string, string, string, string][] = [
		['CREATE TABLE t (a INT DEFAULT 0 AUTO_INCREMENT)', "Invalid default value for 'a'", '42000', 'a INT DEFAULT 0 AUTO_INCREMENT'],
		["CREATE TABLE t (a TEXT DEFAULT 'x')", "BLOB, TEXT, GEOMETRY or JSON column 'a' can't have a default value", '42000', "DEFAULT 'x'"],
		['CREATE TABLE t (a INT ON UPDATE NOW())', "Invalid ON UPDATE clause for 'a' column", 'HY000', 'ON UPDATE NOW()'],
		['CREATE TABLE t (a INT AS (1) DEFAULT 1)', 'Incorrect usage of DEFAULT and generated column', 'HY000', 'DEFAULT 1'],
		['CREATE TABLE t (a INT SRID 4326)', 'Incorrect usage of SRID and non-geometry column', 'HY000', 'SRID 4326'],
		['CREATE TABLE t (a TEXT, FULLTEXT KEY (a DESC))', 'Incorrect usage of spatial/fulltext/hash index and explicit index order', 'HY000', 'a DESC'],
		['CREATE TABLE t (a INT, KEY i (a(0)))', "Key part 'a' length cannot be 0", 'HY000', 'a(0)'],
		['CREATE TABLE t (a TIME(7))', "Too-big precision 7 specified for 'a'. Maximum is 6.", '42000', 'TIME(7)'],
		['CREATE TABLE t (a CHAR(256))', "Column length too big for column 'a' (max = 255); use BLOB or TEXT instead", '42000', 'CHAR(256)'],
		['CREATE TABLE t (a YEAR(2))', 'Invalid display width. Use YEAR instead.', 'HY000', 'YEAR(2)'],
		['CREATE TABLE t (a INT DEFAULT (shop.price()))', "Default value expression of column 'a' contains a disallowed function.", 'HY000', 'shop.price()'],
		['CREATE TABLE t (a CHAR(1) CHARSET latin1 COLLATE utf8mb4_bin)', "COLLATION 'utf8mb4_bin' is not valid for CHARACTER SET 'latin1'", '42000', 'COLLATE utf8mb4_bin'],
		['CREATE TABLE t (a INT) CHARSET latin1 CHARSET utf8mb4', "Conflicting declarations: 'CHARACTER SET latin1' and 'CHARACTER SET utf8mb4'", 'HY000', 'CHARSET utf8mb4'],
		['CREATE TABLE t (a INT) CHARSET = klingon', "Unknown character set: 'klingon'", '42000', 'klingon'],
		['CREATE TABLE t (a INT) AUTOEXTEND_SIZE = big', 'A size parameter was incorrectly specified, either number or on the form 10M', 'HY000', 'big'],
		["CREATE TABLE t (a INT) ENGINE_ATTRIBUTE = 'not json'", `Invalid json attribute, error: "Invalid value." at pos 0: 'not json'`, 'HY000', "'not json'"],
		['ALTER TABLE t ALGORITHM = fastest', "Unknown ALGORITHM 'fastest'", 'HY000', 'fastest'],
		['DROP INDEX i ON t LOCK = total', "Unknown LOCK type 'total'", 'HY000', 'total'],
		['CREATE TABLE t (a INT) PARTITION BY HASH (a) (PARTITION p VALUES LESS THAN (1))', 'Only RANGE PARTITIONING can use VALUES LESS THAN in partition definition', 'HY000', 'VALUES LESS THAN (1)'],
		['CREATE TABLE t (a INT) PARTITION BY LIST (a)', 'For LIST partitions each partition must be defined', 'HY000', 'PARTITION BY LIST (a)'],
		['CREATE TABLE t (a INT) PARTITION BY HASH (a) PARTITIONS 0', 'Number of partitions = 0 is not an allowed value', 'HY000', '0'],
		['CREATE TABLE t (a INT) PARTITION BY RANGE (a) (PARTITION p VALUES LESS THAN (1, 2))', 'Cannot have more than one value for this type of RANGE partitioning', 'HY000', 'VALUES LESS THAN (1, 2)'],
		['CREATE TABLE t (a INT) PARTITION BY RANGE COLUMNS (a) (PARTITION p VALUES LESS THAN (1, 2))', 'Inconsistency in usage of column lists for partitioning', 'HY000', 'VALUES LESS THAN (1, 2)'],
		['CREATE TABLE t (a INT, b INT) PARTITION BY LIST COLUMNS (a, b) (PARTITION p VALUES IN (1, (2, 3)))', 'This partition function is not allowed', 'HY000', 'VALUES IN (1, (2, 3))'],
		['ALTER TABLE t ADD PARTITION (PARTITION p VALUES LESS THAN (limit_column))', "Unknown column 'limit_column' in 'partition function'", '42S22', 'limit_column'],
		["CREATE SPATIAL REFERENCE SYSTEM 4326 NAME 'n'", 'Missing mandatory attribute DEFINITION.', 'SR006', "CREATE SPATIAL REFERENCE SYSTEM 4326 NAME 'n'"],
		["CREATE SPATIAL REFERENCE SYSTEM 4326 NAME 'n' NAME 'm' DEFINITION 'd'", 'Multiple definitions of attribute NAME.', 'SR006', 'NAME'],
		["CREATE SPATIAL REFERENCE SYSTEM 4326 NAME ' n' DEFINITION 'd'", "The spatial reference system name can't be an empty string or start or end with whitespace.", 'SR006', "' n'"],
		["CREATE SPATIAL REFERENCE SYSTEM 0 NAME 'n' DEFINITION 'd'", 'SRID 0 is not modifiable.', 'SR000', '0'],
		["CREATE SPATIAL REFERENCE SYSTEM 4294967296 NAME 'n' DEFINITION 'd'", "SRID value is out of range in 'CREATE SPATIAL REFERENCE SYSTEM'", '22003', '4294967296'],
		['CREATE VIEW v AS SELECT 1 INTO @x', "View's SELECT contains a 'INTO' clause", 'HY000', 'INTO @x'],
		['CREATE VIEW v AS SELECT @x', "View's SELECT contains a variable or parameter", 'HY000', '@x'],
		['CREATE JSON DUALITY VIEW v (a) AS SELECT 1', 'Invalid JSON duality view definition: Specifying column list is not supported for duality views.', 'HY000', 'v (a) AS SELECT 1'],
		['CREATE JSON DUALITY VIEW v AS SELECT 1 WITH CHECK OPTION', 'Invalid JSON duality view definition: WITH [LOCAL/CASCADED] CHECK OPTION clause is not supported.', 'HY000', 'v AS SELECT 1 WITH CHECK OPTION'],
		["SELECT JSON_DUALITY_OBJECT('_id': a) FROM t", 'JSON_DUALITY_OBJECT() can only be used to define a JSON duality view.', 'HY000', "JSON_DUALITY_OBJECT('_id': a)"],
		["CREATE EXTERNAL TABLE t (a INT) FILES = (URI 'oci://bucket/a/')", 'External storage engine is not specified', 'HY000', "CREATE EXTERNAL TABLE t (a INT) FILES = (URI 'oci://bucket/a/')"],
	];
	for (const [source, message, code, text] of cases) assert.deepEqual(firstError(source), { kind: 'check', message, code, text }, source);
});

test('a form that the servers reject while they parse is a syntax error at the token where they stop', () => {
	const cases: [string, string][] = [
		['CREATE TABLE t (a INT) DEFAULT ENCRYPTION = 1', 'ENCRYPTION'],
		['CREATE TABLE t (a INT) READ ONLY = 1', 'READ'],
		['CREATE TABLE t (a INT) PACK_KEYS = 2', '2'],
		["CREATE DATABASE d CHARSET utf8mb4, COLLATE utf8mb4_bin", ','],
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
		["CREATE FULLTEXT INDEX i ON t (a) USING BTREE", 'USING'],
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
