import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tokenize } from '../../dialects/clickhouse/src/index.ts';

const kinds = (sql: string, options = {}) =>
	tokenize(sql, options)
		.tokens.filter((token) => !token.isTrivia)
		.map((token) => `${token.kind} ${sql.slice(token.start, token.end)}`);

test('a dot after a name or a number is tuple access, so a.1.2 holds two numbers', () => {
	assert.deepEqual(kinds('a.1.2'), ['IDENT a', '. .', 'NUMBER 1', '. .', 'NUMBER 2']);
	assert.deepEqual(kinds('.5'), ['NUMBER .5']);
	assert.deepEqual(kinds('a.1e2'), ['IDENT a', '. .', 'IDENT 1e2']);
});

test('numbers have separators, hex and binary forms and exponents, and a number with letters is a word', () => {
	assert.deepEqual(kinds('1_000 0x1F 0b101 1e-3 0x1p3 1abc'), [
		'NUMBER 1_000',
		'NUMBER 0x1F',
		'NUMBER 0b101',
		'NUMBER 1e-3',
		'NUMBER 0x1p3',
		'IDENT 1abc',
	]);
	assert.deepEqual(tokenize('1.5abc').errors.map((error) => error.start), [0]);
});

test('strings and names in quotes take backslash escapes and doubled quotes', () => {
	assert.deepEqual(kinds(`'it''s' 'a\\'b' "x""y" \`z\` x'61' b'01' $tag$a ; b$tag$ $$c$$`), [
		"STRING 'it''s'",
		"STRING 'a\\'b'",
		'QUOTED_IDENT "x""y"',
		'QUOTED_IDENT `z`',
		"STRING x'61'",
		"STRING b'01'",
		'HEREDOC $tag$a ; b$tag$',
		'HEREDOC $$c$$',
	]);
	assert.deepEqual(tokenize("SELECT 'a").errors.map((error) => error.start), [7]);
});

test('comments are --, //, # before a space or !, and block comments that nest', () => {
	assert.deepEqual(kinds('1 -- a\n2 // b\n3 # c\n4 /* x /* y */ z */ 5'), [
		'NUMBER 1',
		'NUMBER 2',
		'NUMBER 3',
		'NUMBER 4',
		'NUMBER 5',
	]);
	assert.deepEqual(tokenize('#x').errors.length, 1);
});

test('a query parameter is a name and a type in braces', () => {
	assert.deepEqual(kinds('{p:UInt8}'), ['LEFT_BRACE {', 'IDENT p', ': :', 'IDENT UInt8', 'RIGHT_BRACE }']);
});

test('the inline data of an INSERT is one token after VALUES or after the name of the format', () => {
	assert.deepEqual(kinds("INSERT INTO t VALUES (1, ';'), (2); SELECT 1"), [
		'INSERT INSERT',
		'INTO INTO',
		'IDENT t',
		'VALUES VALUES',
		"INSERT_DATA (1, ';'), (2)",
		'; ;',
		'SELECT SELECT',
		'NUMBER 1',
	]);
	assert.deepEqual(kinds('INSERT INTO t FORMAT CSV\n1,2;3\n\nSELECT 1').slice(-3), [
		'INSERT_DATA 1,2;3',
		'SELECT SELECT',
		'NUMBER 1',
	]);
	assert.deepEqual(kinds('INSERT INTO values VALUES (1)').slice(-1), ['INSERT_DATA (1)']);
	assert.ok(!kinds('INSERT INTO t SELECT 1 FORMAT CSV').some((token) => token.startsWith('INSERT_DATA')));
	assert.deepEqual(kinds("INSERT INTO t SELECT * FROM input('a Int8') FORMAT CSV 1").slice(-1), ['INSERT_DATA 1']);
	assert.ok(!kinds("INSERT INTO t FROM INFILE 'f' FORMAT CSV").some((token) => token.startsWith('INSERT_DATA')));
	assert.ok(!kinds('SELECT * FROM values(1)').some((token) => token.startsWith('INSERT_DATA')));
});

test('with allow_settings_after_format_in_insert, SETTINGS after the format are tokens and the data follows them', () => {
	const sql = 'INSERT INTO t FORMAT CSV SETTINGS a = 1 x';
	assert.deepEqual(kinds(sql).slice(-1), ['INSERT_DATA SETTINGS a = 1 x']);
	assert.deepEqual(kinds(sql, { settingsAfterFormatInInsert: true }).slice(-2), ['NUMBER 1', 'INSERT_DATA x']);
});

test('white space outside of ASCII is white space', () => {
	assert.deepEqual(kinds('SELECT 1　+⁠2'), ['SELECT SELECT', 'NUMBER 1', '+ +', 'NUMBER 2']);
});
