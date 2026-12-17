import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDocument, parse, tokenize, type CstElement, type MysqlOptions } from '../../dialects/mysql/src/index.ts';
import { reservedKeywords } from '../../dialects/mysql/src/keywords.ts';

function kinds(source: string, options?: MysqlOptions): string[] {
	return tokenize(source, options)
		.tokens.filter((token) => !token.isTrivia)
		.map((token) => `${token.kind}:${source.slice(token.start, token.end)}`);
}

function statementTexts(source: string, options?: MysqlOptions): string[] {
	return parse(source, options).statements.map((statement) => source.slice(statement.start, statement.end));
}

function firstError(source: string, options?: MysqlOptions): { kind: string; message: string; code?: string; text: string } | undefined {
	const error = parse(source, options).errors[0];
	return error === undefined ? undefined : { kind: error.kind, message: error.message, code: error.code, text: source.slice(error.start, error.end) };
}

function tokenKindsOf(element: CstElement): string[] {
	return element.type === 'token' ? [element.kind] : element.children.flatMap(tokenKindsOf);
}

test('the lexer gives the token kinds of MySQL', () => {
	assert.deepEqual(kinds("SELECT 'it''s', \"a\\\"b\", `c``d`, N'e', _utf8mb4'f', X'0F', 0x1F, b'01', 0b1, 12, 1.5, .5e3, 1e3, 1abc, @v, @'w', @@global.sql_mode"), [
		'SELECT:SELECT',
		"TEXT_STRING:'it''s'",
		',:,',
		'TEXT_STRING:"a\\"b"',
		',:,',
		'IDENT:`c``d`',
		',:,',
		"NCHAR_STRING:N'e'",
		',:,',
		'UNDERSCORE_CHARSET:_utf8mb4',
		"TEXT_STRING:'f'",
		',:,',
		"HEX_NUMBER:X'0F'",
		',:,',
		'HEX_NUMBER:0x1F',
		',:,',
		"BIN_NUMBER:b'01'",
		',:,',
		'BIN_NUMBER:0b1',
		',:,',
		'NUM:12',
		',:,',
		'DECIMAL_NUM:1.5',
		',:,',
		'FLOAT_NUM:.5e3',
		',:,',
		'FLOAT_NUM:1e3',
		',:,',
		'IDENT:1abc',
		',:,',
		'USER_VARIABLE:@v',
		',:,',
		"USER_VARIABLE:@'w'",
		',:,',
		'AT_AT:@@',
		'IDENT:global',
		'.:.',
		'IDENT:sql_mode',
	]);
	assert.deepEqual(kinds('a <=> b <> c != d <= e >= f << g >> h && i || j := k -> l ->> m ! n ~ o'), [
		'IDENT:a',
		'NULL_SAFE_EQUAL:<=>',
		'IDENT:b',
		'NOT_EQUAL:<>',
		'IDENT:c',
		'NOT_EQUAL:!=',
		'IDENT:d',
		'LESS_OR_EQUAL:<=',
		'IDENT:e',
		'GREATER_OR_EQUAL:>=',
		'IDENT:f',
		'SHIFT_LEFT:<<',
		'IDENT:g',
		'SHIFT_RIGHT:>>',
		'IDENT:h',
		'AND_OPERATOR:&&',
		'IDENT:i',
		'OR_OPERATOR:||',
		'IDENT:j',
		'ASSIGN::=',
		'IDENT:k',
		'JSON_EXTRACT_OPERATOR:->',
		'IDENT:l',
		'JSON_UNQUOTE_OPERATOR:->>',
		'IDENT:m',
		'NOT_OPERATOR:!',
		'IDENT:n',
		'TILDE:~',
		'IDENT:o',
	]);
});

test('a word directly after a dot, or before a dot and a name, is a name, also a reserved word', () => {
	assert.deepEqual(kinds('t.select, select.from, t. select'), ['IDENT:t', '.:.', 'IDENT:select', ',:,', 'IDENT:select', '.:.', 'IDENT:from', ',:,', 'IDENT:t', '.:.', 'SELECT:select']);
	assert.equal(firstError('SELECT t.select, t.12 FROM db.from'), undefined);
});

test('# and -- before white space start a comment, and --x is two minus signs', () => {
	assert.deepEqual(kinds('SELECT 1 # note\n, 2 -- note\n, 3 --x'), ['SELECT:SELECT', 'NUM:1', ',:,', 'NUM:2', ',:,', 'NUM:3', "-:-", "-:-", 'IDENT:x']);
	assert.equal(firstError('SELECT 1 --'), undefined);
	assert.deepEqual(
		tokenize('SELECT 1 # a\n-- b').tokens.filter((token) => token.isTrivia && token.kind !== 'whitespace').map((token) => token.kind),
		['line_comment', 'line_comment'],
	);
});

test('a backslash escapes a quote, unless NO_BACKSLASH_ESCAPES is set', () => {
	assert.deepEqual(kinds("SELECT 'a\\'b'"), ['SELECT:SELECT', "TEXT_STRING:'a\\'b'"]);
	assert.deepEqual(firstError("SELECT 'a\\'b'", { sqlMode: 'NO_BACKSLASH_ESCAPES' }), {
		kind: 'lexical',
		message: 'The string has no closing quote.',
		code: '42000',
		text: "b'",
	});
});

test('ANSI_QUOTES makes a double-quoted text an identifier', () => {
	assert.deepEqual(kinds('SELECT "a" FROM t'), ['SELECT:SELECT', 'TEXT_STRING:"a"', 'FROM:FROM', 'IDENT:t']);
	assert.deepEqual(kinds('SELECT "a" FROM t', { sqlMode: 'ANSI_QUOTES' }), ['SELECT:SELECT', 'IDENT:"a"', 'FROM:FROM', 'IDENT:t']);
	assert.deepEqual(kinds('SELECT "a" FROM t', { sqlMode: 'ANSI' }), ['SELECT:SELECT', 'IDENT:"a"', 'FROM:FROM', 'IDENT:t']);
});

test('with ANSI_QUOTES a backslash is no escape in a name in double quotes', () => {
	const text = 'SELECT @"a\\"; DELETE FROM t; SELECT "';
	for (const sqlMode of ['ANSI_QUOTES', 'ANSI']) {
		const statements = createDocument(text, { sqlMode }).statements.map((statement) => text.slice(statement.start, statement.end));
		assert.deepEqual(statements, ['SELECT @"a\\"', 'DELETE FROM t', 'SELECT "'], sqlMode);
	}
	assert.deepEqual(kinds('SELECT 1 AS "a\\"', { sqlMode: 'ANSI_QUOTES' }), ['SELECT:SELECT', 'NUM:1', 'AS:AS', 'IDENT:"a\\"']);
	assert.deepEqual(kinds("CREATE USER \"u\\\"@\"h\\\"", { sqlMode: 'ANSI_QUOTES' }), ['CREATE:CREATE', 'USER:USER', 'IDENT:"u\\"', 'USER_VARIABLE:@"h\\"']);
	assert.equal(createDocument('SELECT "a\\"b"').statements.length, 1);
});

test('a user variable in double quotes is a string without ANSI_QUOTES and a name with it', () => {
	const nameOf = (sql: string, sqlMode: string) => {
		const json = JSON.stringify(createDocument(sql, { sqlMode }).ast(0));
		return JSON.parse(/\{"kind":"userVariable","name":("(?:[^"\\]|\\.)*")/.exec(json)?.[1] ?? 'null');
	};
	assert.equal(nameOf('SELECT @"a\\nb"', ''), 'a\nb');
	assert.equal(nameOf('SELECT @"a\\nb"', 'ANSI_QUOTES'), 'a\\nb');
	assert.equal(nameOf("SELECT @'a\\nb'", 'ANSI_QUOTES'), 'a\nb');
});

test('PIPES_AS_CONCAT, HIGH_NOT_PRECEDENCE and IGNORE_SPACE change the tokens', () => {
	assert.deepEqual(kinds('a || b'), ['IDENT:a', 'OR_OPERATOR:||', 'IDENT:b']);
	assert.deepEqual(kinds('a || b', { sqlMode: 'PIPES_AS_CONCAT' }), ['IDENT:a', 'CONCAT_OPERATOR:||', 'IDENT:b']);
	assert.deepEqual(kinds('NOT a', { sqlMode: 'HIGH_NOT_PRECEDENCE' }), ['NOT2:NOT', 'IDENT:a']);
	assert.equal(firstError('SELECT a NOT IN (1), b IS NOT NULL FROM t', { sqlMode: 'HIGH_NOT_PRECEDENCE' }), undefined);
	assert.deepEqual(kinds('count(*), count (*)'), ['COUNT:count', '(:(', '*:*', '):)', ',:,', 'IDENT:count', '(:(', '*:*', '):)']);
	assert.deepEqual(kinds('count (*)', { sqlMode: 'IGNORE_SPACE' }), ['COUNT:count', '(:(', '*:*', '):)']);
	assert.equal(firstError('SELECT count (*) FROM t')?.text, '*');
	assert.equal(firstError('SELECT count (*) FROM t', { sqlMode: 'IGNORE_SPACE' }), undefined);
});

test('a version comment holds SQL for the versions from its number on', () => {
	assert.deepEqual(kinds('SELECT 1 /*!50000 + 2 */ /*!99999 + 3 */ /*! + 4 */'), ['SELECT:SELECT', 'NUM:1', '+:+', 'NUM:2', '+:+', 'NUM:4']);
	assert.equal(firstError('SELECT 1 /*!80500 FROM */', { version: '8.4.13' }), undefined);
	assert.equal(firstError('SELECT 1 /*!80400 FROM */', { version: '8.4.13' })?.message, 'syntax error at the end of the statement');
	// 8.4 and later read six digits before white space. 8.0 reads five, and the sixth digit is SQL.
	assert.equal(firstError('SELECT /*!080000 4 */', { version: '8.4.13' }), undefined);
	assert.equal(firstError('SELECT /*!080000 4 */', { version: '8.0.46' })?.text, '4');
	assert.equal(firstError('SELECT 1 /*!50000 /* inner */ + 2 */'), undefined);
	assert.equal(firstError('SELECT 1 /*!99999 /* inner */ + 2 */'), undefined);
	assert.equal(firstError('SELECT 1 /*!50000 + 2')?.message, 'The version comment has no closing */.');
});

test('an optimizer hint directly after SELECT, INSERT, REPLACE, UPDATE or DELETE is a token of the CST', () => {
	for (const source of ['SELECT /*+ BKA(t) */ 1', 'INSERT /*+ SET_VAR(a=1) */ INTO t VALUES (1)', 'REPLACE /*+ x */ INTO t VALUES (1)', 'UPDATE /*+ x */ t SET a = 1', 'DELETE /*+ x */ FROM t']) {
		const result = parse(source);
		assert.deepEqual(result.errors, [], source);
		assert.ok(tokenKindsOf(result.statements[0].cst).includes('HINT'), source);
	}
	const elsewhere = parse('SELECT 1 /*+ not a hint */ FROM t');
	assert.deepEqual(elsewhere.errors, []);
	assert.ok(!tokenKindsOf(elsewhere.statements[0].cst).includes('HINT'));
	assert.equal(firstError('SELECT /*+ x')?.message, 'The optimizer hint has no closing */.');
});

test('a character set introducer stands before a string or a number, and N before a string', () => {
	assert.equal(firstError("SELECT _utf8mb4'a' 'b', _binary 0x41, _latin1 b'1', N'x' 'y'"), undefined);
	assert.deepEqual(kinds("SELECT _nosuch'a'"), ['SELECT:SELECT', 'IDENT:_nosuch', "TEXT_STRING:'a'"]);
	assert.equal(firstError('SELECT _utf8mb4')?.message, 'syntax error at the end of the statement');
	assert.deepEqual(firstError("SELECT _utf8 x'F09F8DA3'"), { kind: 'check', message: "Invalid utf8mb3 character string: 'F09F8D'", code: 'HY000', text: "_utf8 x'F09F8DA3'" });
});

test('a statement ends at ;, and a DELIMITER line of the mysql client sets another delimiter', () => {
	assert.deepEqual(statementTexts('SELECT 1; SELECT 2;; SELECT 3'), ['SELECT 1', 'SELECT 2', '', 'SELECT 3']);
	const script = 'DELIMITER $$\nCREATE PROCEDURE p() BEGIN SELECT 1; END$$\nSELECT 2; SELECT 3 $$\ndelimiter ;\nSELECT 4;';
	assert.deepEqual(statementTexts(script), ['CREATE PROCEDURE p() BEGIN SELECT 1; END', 'SELECT 2', 'SELECT 3', 'SELECT 4']);
	const delimiterLines = tokenize(script).tokens.filter((token) => token.kind === 'line_comment').map((token) => script.slice(token.start, token.end));
	assert.deepEqual(delimiterLines, ['DELIMITER $$', 'delimiter ;']);
	assert.deepEqual(statementTexts("SELECT 'a//b'\nDELIMITER //\nSELECT 1 //"), ["SELECT 'a//b'\nDELIMITER //\nSELECT 1 //"]);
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

test('a syntax error names the token where the servers stop, with the SQLSTATE of error 1064', () => {
	assert.deepEqual(firstError('SELEC 1'), { kind: 'syntax', message: 'syntax error near "SELEC"', code: '42000', text: 'SELEC' });
	assert.deepEqual(firstError('SELECT 1 FROM'), { kind: 'syntax', message: 'syntax error at the end of the statement', code: '42000', text: '' });
	assert.equal(firstError('SELECT 1 FROM t WHERE x y')?.text, 'y');
	assert.equal(firstError('SELECT 1 AS ?')?.text, '?');
});

test('? is a parameter of a prepared statement where an expression or a count of LIMIT can stand', () => {
	assert.equal(firstError('SELECT ?, a FROM t WHERE b = ? AND c IN (?, ?) LIMIT ?, ?'), undefined);
	assert.equal(firstError('INSERT INTO t (a) VALUES (?) ON DUPLICATE KEY UPDATE a = ?'), undefined);
	assert.equal(firstError('SELECT * FROM ?')?.text, '?');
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
		['SELECT CAST(a AS DECIMAL(3, 4)) FROM t', "For float(M,D), double(M,D) or decimal(M,D), M must be >= D (column '').", '42000'],
		['SELECT 1 INTO @a FROM t INTO @b', 'Multiple INTO clauses in one query block.', 'HY000'],
		['SELECT 1 INTO @a UNION SELECT 2', 'Misplaced INTO clause, INTO is not allowed inside subqueries, and must be placed at end of UNION clauses.', 'HY000'],
		['SELECT * FROM t, t', "Not unique table/alias: 't'", '42000'],
		['DELETE a.* FROM t AS b', "Unknown table 'a' in MULTI DELETE", '42S02'],
		['SELECT a FROM t UNION SELECT SQL_CALC_FOUND_ROWS a FROM t', "Incorrect usage/placement of 'SQL_CALC_FOUND_ROWS'", '42000'],
		['SELECT * FROM t WHERE a IN (SELECT a FROM t LIMIT 1)', "This version of MySQL doesn't yet support 'LIMIT & IN/ALL/ANY/SOME subquery'", '42000'],
	];
	for (const [source, message, code] of cases) {
		const error = firstError(source);
		assert.equal(error?.kind, 'check', source);
		assert.equal(error?.message, message, source);
		assert.equal(error?.code, code, source);
	}
	assert.equal(firstError("SELECT DATE '2020/10/01', TIME '1 10:00', TIMESTAMP '2020-10-01T10:00:00+05:30'"), undefined);
	assert.equal(firstError('WITH rollup AS (SELECT 1) SELECT * FROM rollup')?.text, 'WITH');
});

test('the parser takes the queries and writes of the manual', () => {
	const statements = [
		'WITH RECURSIVE c (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c WHERE n < 5) SELECT * FROM c',
		'SELECT a, COUNT(DISTINCT b) AS n FROM t GROUP BY a WITH ROLLUP HAVING n > 1 ORDER BY a DESC LIMIT 10 OFFSET 5',
		'SELECT a, RANK() OVER w, SUM(b) OVER (PARTITION BY a ORDER BY b ROWS BETWEEN 1 PRECEDING AND CURRENT ROW) FROM t WINDOW w AS (ORDER BY a)',
		'SELECT * FROM t1 LEFT JOIN (t2, t3) ON t1.a = t2.a NATURAL JOIN t4 STRAIGHT_JOIN t5 USE INDEX (i) FOR UPDATE OF t1 SKIP LOCKED',
		'SELECT * FROM t PARTITION (p1) AS x FORCE INDEX FOR JOIN (PRIMARY), LATERAL (SELECT 1) AS d (c), JSON_TABLE(@j, \'$[*]\' COLUMNS (i FOR ORDINALITY, v INT PATH \'$.v\' DEFAULT \'0\' ON EMPTY)) AS j',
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
	const keywords = JSON.parse(readFileSync(join(import.meta.dirname, 'conformance', 'keywords.json'), 'utf8')) as Array<{ word: string; reserved: Record<string, boolean> }>;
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
	const reservedSomewhere = keywords.filter((keyword) => Object.values(keyword.reserved).includes(true)).map((keyword) => keyword.word);
	assert.deepEqual([...reservedKeywords], reservedSomewhere);
});
