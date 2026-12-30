import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from '../../dialects/singlestore/src/index.ts';

const texts = (sql: string) => parse(sql).statements.map((statement) => sql.slice(statement.start, statement.end));

test('a body of the procedural language holds its semicolons without DELIMITER', () => {
	const procedure =
		'CREATE OR REPLACE PROCEDURE p() AS DECLARE a INT = 1; b INT; BEGIN a = 2; IF a > 1 THEN b = 1; END IF; END';
	assert.deepEqual(texts(`${procedure}; SELECT 1`), [procedure, 'SELECT 1']);
	assert.deepEqual(texts('DO DECLARE x INT; BEGIN x = 1; END; SELECT 2'), [
		'DO DECLARE x INT; BEGIN x = 1; END',
		'SELECT 2',
	]);
	assert.deepEqual(texts('CREATE TEMPORARY PROCEDURE t() AS BEGIN ECHO SELECT 1; END; SELECT 3'), [
		'CREATE TEMPORARY PROCEDURE t() AS BEGIN ECHO SELECT 1; END',
		'SELECT 3',
	]);
});

test('a body with a syntax error still ends at its END', () => {
	const procedure = 'CREATE PROCEDURE q() AS DECLARE a INT = ; BEGIN a = 1; END';
	assert.deepEqual(texts(`${procedure}; SELECT 2`), [procedure, 'SELECT 2']);
});

test('the delimiter of the mysql client ends a statement, as the pages of SingleStore use it', () => {
	const sql = 'DELIMITER //\nCREATE FUNCTION f(a INT) RETURNS INT AS BEGIN RETURN a; END //\nDELIMITER ;\nSELECT f(1);';
	assert.deepEqual(parse(sql).errors, []);
	assert.equal(parse(sql).statements.filter((statement) => statement.end > statement.start).length, 2);
});
