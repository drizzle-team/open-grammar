import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type MysqlOptions, parse, tokenize } from '../../dialects/mysql/src/index.ts';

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
	const body = tokenize('AS $js$ a; $$ b $js$ x', { version: '9.7.4' }).tokens.filter((token) => !token.isTrivia).map((
		token,
	) => token.kind);
	assert.deepEqual(body, ['AS', 'DOLLAR_QUOTED_STRING', 'IDENT']);
	assert.equal(firstError('SELECT 1 AS $$x$$', { version: '8.0.46' }), undefined);
	assert.equal(firstError('SELECT 1 AS $$x$$', { version: '8.4.13' })?.text, '$$x$$');
	assert.equal(firstError('CREATE FUNCTION f() RETURNS INT LANGUAGE JAVASCRIPT AS $$ return 1;')?.kind, 'lexical');
});

test('a statement ends at ;, and a DELIMITER line of the mysql client sets another delimiter', () => {
	assert.deepEqual(statementTexts('SELECT 1; SELECT 2;; SELECT 3'), ['SELECT 1', 'SELECT 2', '', 'SELECT 3']);
	const script =
		'DELIMITER $$\nCREATE PROCEDURE p() BEGIN SELECT 1; END$$\nSELECT 2; SELECT 3 $$\ndelimiter ;\nSELECT 4;';
	assert.deepEqual(statementTexts(script), [
		'CREATE PROCEDURE p() BEGIN SELECT 1; END',
		'SELECT 2',
		'SELECT 3',
		'SELECT 4',
	]);
	const delimiterLines = tokenize(script).tokens.filter((token) => token.kind === 'line_comment').map((token) =>
		script.slice(token.start, token.end)
	);
	assert.deepEqual(delimiterLines, ['DELIMITER $$', 'delimiter ;']);
	assert.deepEqual(statementTexts("SELECT 'a//b'\nDELIMITER //\nSELECT 1 //"), [
		"SELECT 'a//b'\nDELIMITER //\nSELECT 1 //",
	]);
});

test('a program body keeps the ; between its statements', () => {
	const bodies = [
		'CREATE PROCEDURE p() BEGIN SELECT 1; IF a THEN SELECT 2; ELSEIF b THEN SELECT 3; END IF; END',
		'CREATE DEFINER = u@h FUNCTION f() RETURNS INT BEGIN DECLARE x INT; CASE WHEN 1 THEN SET x = 1; END CASE; RETURN CASE x WHEN 1 THEN 2 END; END',
		'CREATE TRIGGER t BEFORE INSERT ON a FOR EACH ROW BEGIN SET NEW.b = IF(1, 2, 3); lbl: LOOP LEAVE lbl; END LOOP lbl; END',
		'CREATE EVENT e ON SCHEDULE EVERY 1 DAY DO BEGIN WHILE x DO SET x = 0; END WHILE; REPEAT SET x = 1; UNTIL x END REPEAT; END',
		'CREATE PROCEDURE p() SELECT 1',
	];
	for (const body of bodies) assert.deepEqual(statementTexts(`${body}; SELECT 9`), [body, 'SELECT 9'], body);
});

test('a ; inside a version comment that the server reads ends no statement, and is a syntax error', () => {
	assert.deepEqual(statementTexts('SELECT 1 /*!80000 ; SELECT 2 */'), ['SELECT 1 /*!80000 ; SELECT 2']);
	assert.equal(firstError('SELECT 1 /*!80000 ; SELECT 2 */')?.text, ';');
	assert.equal(firstError('/*!80000 SELECT 1; SET @a = 1 */')?.text, ';');
	assert.deepEqual(statementTexts('SELECT 1 /*!99999 ; SELECT 2 */; SELECT 3'), ['SELECT 1', 'SELECT 3']);
	assert.equal(parse('SELECT 1 /*!90000 ; SELECT 2 */', { version: '8.4.13' }).errors.length, 0);
});
