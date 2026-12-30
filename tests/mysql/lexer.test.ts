import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type MysqlOptions, parse, tokenize } from '../../dialects/mysql/src/index.ts';

function kinds(source: string, options?: MysqlOptions): string[] {
	return tokenize(source, options)
		.tokens.filter((token) => !token.isTrivia)
		.map((token) => `${token.kind}:${source.slice(token.start, token.end)}`);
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

test('the lexer gives the token kinds of MySQL', () => {
	assert.deepEqual(
		kinds(
			"SELECT 'it''s', \"a\\\"b\", `c``d`, N'e', _utf8mb4'f', X'0F', 0x1F, b'01', 0b1, 12, 1.5, .5e3, 1e3, 1abc, @v, @'w', @@global.sql_mode",
		),
		[
			'SELECT:SELECT',
			"STRING_LITERAL:'it''s'",
			',:,',
			'STRING_LITERAL:"a\\"b"',
			',:,',
			'IDENT:`c``d`',
			',:,',
			"NATIONAL_STRING:N'e'",
			',:,',
			'CHARSET_INTRODUCER:_utf8mb4',
			"STRING_LITERAL:'f'",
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
			'DECIMAL_NUMBER:1.5',
			',:,',
			'FLOAT_NUMBER:.5e3',
			',:,',
			'FLOAT_NUMBER:1e3',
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
		],
	);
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
	assert.deepEqual(kinds('t.select, select.from, t. select'), [
		'IDENT:t',
		'.:.',
		'IDENT:select',
		',:,',
		'IDENT:select',
		'.:.',
		'IDENT:from',
		',:,',
		'IDENT:t',
		'.:.',
		'SELECT:select',
	]);
	assert.equal(firstError('SELECT t.select, t.12 FROM db.from'), undefined);
});

test('# and -- before white space start a comment, and --x is two minus signs', () => {
	assert.deepEqual(kinds('SELECT 1 # note\n, 2 -- note\n, 3 --x'), [
		'SELECT:SELECT',
		'NUM:1',
		',:,',
		'NUM:2',
		',:,',
		'NUM:3',
		'-:-',
		'-:-',
		'IDENT:x',
	]);
	assert.equal(firstError('SELECT 1 --'), undefined);
	assert.deepEqual(
		tokenize('SELECT 1 # a\n-- b').tokens.filter((token) => token.isTrivia && token.kind !== 'whitespace').map((
			token,
		) => token.kind),
		['line_comment', 'line_comment'],
	);
});

test('a backslash escapes a quote, unless NO_BACKSLASH_ESCAPES is set', () => {
	assert.deepEqual(kinds("SELECT 'a\\'b'"), ['SELECT:SELECT', "STRING_LITERAL:'a\\'b'"]);
	assert.deepEqual(firstError("SELECT 'a\\'b'", { sqlMode: 'NO_BACKSLASH_ESCAPES' }), {
		kind: 'lexical',
		message: 'The string has no closing quote.',
		code: '42000',
		text: "b'",
	});
});

test('ANSI_QUOTES makes a double-quoted text an identifier', () => {
	assert.deepEqual(kinds('SELECT "a" FROM t'), ['SELECT:SELECT', 'STRING_LITERAL:"a"', 'FROM:FROM', 'IDENT:t']);
	assert.deepEqual(kinds('SELECT "a" FROM t', { sqlMode: 'ANSI_QUOTES' }), [
		'SELECT:SELECT',
		'IDENT:"a"',
		'FROM:FROM',
		'IDENT:t',
	]);
	assert.deepEqual(kinds('SELECT "a" FROM t', { sqlMode: 'ANSI' }), [
		'SELECT:SELECT',
		'IDENT:"a"',
		'FROM:FROM',
		'IDENT:t',
	]);
});

test('with ANSI_QUOTES a backslash is no escape in a name in double quotes', () => {
	const text = 'SELECT @"a\\"; DELETE FROM t; SELECT "';
	for (const sqlMode of ['ANSI_QUOTES', 'ANSI']) {
		const statements = createDocument(text, { sqlMode }).statements.map((statement) =>
			text.slice(statement.start, statement.end)
		);
		assert.deepEqual(statements, ['SELECT @"a\\"', 'DELETE FROM t', 'SELECT "'], sqlMode);
	}
	assert.deepEqual(kinds('SELECT 1 AS "a\\"', { sqlMode: 'ANSI_QUOTES' }), [
		'SELECT:SELECT',
		'NUM:1',
		'AS:AS',
		'IDENT:"a\\"',
	]);
	assert.deepEqual(kinds('CREATE USER "u\\"@"h\\"', { sqlMode: 'ANSI_QUOTES' }), [
		'CREATE:CREATE',
		'USER:USER',
		'IDENT:"u\\"',
		'USER_VARIABLE:@"h\\"',
	]);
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
	assert.deepEqual(kinds('NOT a', { sqlMode: 'HIGH_NOT_PRECEDENCE' }), ['NOT_HIGH_PRECEDENCE:NOT', 'IDENT:a']);
	assert.equal(firstError('SELECT a NOT IN (1), b IS NOT NULL FROM t', { sqlMode: 'HIGH_NOT_PRECEDENCE' }), undefined);
	assert.deepEqual(kinds('count(*), count (*)'), [
		'COUNT:count',
		'(:(',
		'*:*',
		'):)',
		',:,',
		'IDENT:count',
		'(:(',
		'*:*',
		'):)',
	]);
	assert.deepEqual(kinds('count (*)', { sqlMode: 'IGNORE_SPACE' }), ['COUNT:count', '(:(', '*:*', '):)']);
	assert.equal(firstError('SELECT count (*) FROM t')?.text, '*');
	assert.equal(firstError('SELECT count (*) FROM t', { sqlMode: 'IGNORE_SPACE' }), undefined);
});

test('a version comment holds SQL for the versions from its number on', () => {
	assert.deepEqual(kinds('SELECT 1 /*!50000 + 2 */ /*!99999 + 3 */ /*! + 4 */'), [
		'SELECT:SELECT',
		'NUM:1',
		'+:+',
		'NUM:2',
		'+:+',
		'NUM:4',
	]);
	assert.equal(firstError('SELECT 1 /*!80500 FROM */', { version: '8.4.13' }), undefined);
	assert.equal(
		firstError('SELECT 1 /*!80400 FROM */', { version: '8.4.13' })?.message,
		'syntax error at the end of the statement',
	);
	// 8.4 and later read six digits before white space. 8.0 reads five, and the sixth digit is SQL.
	assert.equal(firstError('SELECT /*!080000 4 */', { version: '8.4.13' }), undefined);
	assert.equal(firstError('SELECT /*!080000 4 */', { version: '8.0.46' })?.text, '4');
	assert.equal(firstError('SELECT 1 /*!50000 /* inner */ + 2 */'), undefined);
	assert.equal(firstError('SELECT 1 /*!99999 /* inner */ + 2 */'), undefined);
	assert.equal(firstError('SELECT 1 /*!50000 + 2')?.message, 'The version comment has no closing */.');
});

test('a character set introducer stands before a string or a number, and N before a string', () => {
	assert.equal(firstError("SELECT _utf8mb4'a' 'b', _binary 0x41, _latin1 b'1', N'x' 'y'"), undefined);
	assert.deepEqual(kinds("SELECT _nosuch'a'"), ['SELECT:SELECT', 'IDENT:_nosuch', "STRING_LITERAL:'a'"]);
	assert.equal(firstError('SELECT _utf8mb4')?.message, 'syntax error at the end of the statement');
	assert.deepEqual(firstError("SELECT _utf8 x'F09F8DA3'"), {
		kind: 'check',
		message: "Invalid utf8mb3 character string: 'F09F8D'",
		code: 'HY000',
		text: "_utf8 x'F09F8DA3'",
	});
});
