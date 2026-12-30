import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse, tokenize } from '../../dialects/mariadb/src/index.ts';
import { keywords } from '../../dialects/mariadb/src/keywords.ts';

const keywordList: Array<{ word: string }> = JSON.parse(
	readFileSync(join(import.meta.dirname, 'conformance', 'keywords.json'), 'utf8'),
);

test('the lexer knows the keywords of INFORMATION_SCHEMA.KEYWORDS of the supported versions, and no other word', () => {
	assert.deepEqual([...keywords].sort(), keywordList.map((keyword) => keyword.word).sort());
});

test('a word that only MySQL knows is a name', () => {
	assert.deepEqual(parse('select lateral, qualify from library').errors, []);
	assert.equal(tokenize('lateral').tokens[0].kind, 'IDENT');
});

test('each version reads the version comments of MySQL and MariaDB as the servers do', () => {
	const text = (sql: string, version: string) =>
		tokenize(sql, { version })
			.tokens.filter((token) => !token.isTrivia)
			.map((token) => sql.slice(token.start, token.end))
			.join(' ');
	assert.equal(text('select 1 /*!50701 + 1 */', '13.1.2'), 'select 1');
	assert.equal(text('select 1 /*M!50701 + 1 */', '13.1.2'), 'select 1 + 1');
	assert.equal(text('select 1 /*M!110000 + 1 */', '10.11.20'), 'select 1');
	assert.equal(text('select 1 /*M!110000 + 1 */', '11.4.14'), 'select 1 + 1');
	assert.equal(text('select 1 /*!100100+1 */', '10.11.20'), 'select 1 + 1');
});

test('the statements of MariaDB parse, and the forms that MariaDB lacks are syntax errors', () => {
	for (
		const sql of [
			'CREATE OR REPLACE SEQUENCE s START WITH 10 INCREMENT BY 2',
			'SELECT NEXT VALUE FOR s, PREVIOUS VALUE FOR s',
			'INSERT INTO t (a) VALUES (1), (2) RETURNING a',
			'SELECT * FROM t FOR SYSTEM_TIME AS OF NOW() AS v',
			'SELECT a FROM t1 INTERSECT ALL SELECT a FROM t2',
			"EXECUTE IMMEDIATE CONCAT('SELECT ', 1) USING DEFAULT",
			'IF @a > 0 THEN SELECT 1; ELSE SELECT 2; END IF',
			'BEGIN NOT ATOMIC DECLARE x INT; SET x = 1; END',
			'SELECT * FROM t FOR UPDATE SKIP LOCKED',
			'SELECT * FROM t LIMIT 10 ROWS EXAMINED 1000',
			'SELECT * FROM (VALUES (1, 2), (3, 4)) AS v',
			'SELECT RANK() OVER (ORDER BY a) FROM t',
			"CREATE TABLE t (a INT, PERIOD FOR p(b, c)) WITH SYSTEM VERSIONING TRANSACTIONAL = 1 MY_OPTION = 'x'",
			'GRANT BINLOG ADMIN, SELECT ON *.* TO PUBLIC',
		]
	) {
		assert.deepEqual(parse(sql).errors, [], sql);
	}
	for (
		const sql of [
			'TABLE t',
			'VALUES ROW(1)',
			'SELECT * FROM t FOR SHARE',
			"CREATE TABLESPACE ts ADD DATAFILE 'f'",
			'GRANT CONFIG ON *.* TO u',
		]
	) {
		assert.equal(parse(sql).errors[0]?.kind, 'syntax', sql);
	}
});

test('a compound statement and a stored program are one statement with the semicolons of their body', () => {
	const sql = 'IF 1 THEN SELECT 1; SELECT 2; END IF; CREATE OR REPLACE PROCEDURE p() BEGIN SELECT 1; END; SELECT 3';
	assert.equal(parse(sql).statements.filter((statement) => statement.start !== statement.end).length, 3);
	const named = 'CREATE OR REPLACE PROCEDURE p() BEGIN DECLARE begin INT; SELECT 1; END; SELECT 2';
	assert.equal(parse(named).statements.filter((statement) => statement.start !== statement.end).length, 2);
	assert.deepEqual(parse(named).errors, []);
});
