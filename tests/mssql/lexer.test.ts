import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type MssqlOptions, tokenize } from '../../dialects/mssql/src/index.ts';

/** The kinds and texts of the tokens that are no white space. */
const tokens = (sql: string, options: MssqlOptions = {}) =>
	tokenize(sql, options)
		.tokens.filter((token) => token.kind !== 'whitespace')
		.map((token) => `${token.kind} ${sql.slice(token.start, token.end)}`);

test('names in brackets and in double quotes, and the names of temporary tables', () => {
	assert.deepEqual(tokens('[a b]]c] #t ##t @v @@ROWCOUNT'), [
		'QUOTED_IDENT [a b]]c]',
		'IDENT #t',
		'IDENT ##t',
		'VARIABLE @v',
		'VARIABLE @@ROWCOUNT',
	]);
	assert.deepEqual(tokens('"a""b"'), ['QUOTED_IDENT "a""b"']);
	assert.deepEqual(tokens('"a"', { quotedIdentifier: false }), ['STRING "a"']);
	assert.deepEqual(tokens('""'), ['STRING ""']);
});

test('SET QUOTED_IDENTIFIER changes the reading of the text after it, also in a branch that never runs', () => {
	assert.deepEqual(tokens('SELECT "x" SET QUOTED_IDENTIFIER OFF SELECT "x"').filter((token) => token.endsWith('"x"')), [
		'QUOTED_IDENT "x"',
		'STRING "x"',
	]);
	assert.deepEqual(tokens('IF 1 = 0 SET ANSI_NULLS, QUOTED_IDENTIFIER OFF; SELECT "x"').at(-1), 'STRING "x"');
	assert.deepEqual(
		tokens('SET QUOTED_IDENTIFIER ON SELECT "x"', { quotedIdentifier: false }).at(-1),
		'QUOTED_IDENT "x"',
	);
	assert.deepEqual(
		tokens('UPDATE t SET quoted_identifier = 1 SELECT "x"', { quotedIdentifier: false }).at(-1),
		'STRING "x"',
	);
});

test('strings, numbers, money and binary literals', () => {
	assert.deepEqual(tokens("'it''s' N'x' 12 1.5 .5 1e3 0x0aFF 0x $12.5 £ -3 €1e2"), [
		"STRING 'it''s'",
		"STRING N'x'",
		'INTEGER 12',
		'NUMBER 1.5',
		'NUMBER .5',
		'NUMBER 1e3',
		'BINARY 0x0aFF',
		'BINARY 0x',
		'MONEY $12.5',
		'MONEY £ -3',
		'MONEY €1e2',
	]);
});

test('$ names, labels and the operators', () => {
	assert.deepEqual(tokens('$action $PARTITION start: a::b'), [
		'PSEUDO_COLUMN $action',
		'DOLLAR_PARTITION $PARTITION',
		'LABEL start:',
		'IDENT a',
		'DOUBLE_COLON ::',
		'IDENT b',
	]);
	assert.deepEqual(tokens('a <> b != c !< d !> e <= f >= g += h || i ||= j << k >> l %= m'), [
		'IDENT a',
		'NOT_EQUALS_ANSI <>',
		'IDENT b',
		'NOT_EQUALS !=',
		'IDENT c',
		'NOT_LESS !<',
		'IDENT d',
		'NOT_GREATER !>',
		'IDENT e',
		'LESS_OR_EQUALS <=',
		'IDENT f',
		'GREATER_OR_EQUALS >=',
		'IDENT g',
		'ADD_EQUALS +=',
		'IDENT h',
		'CONCAT ||',
		'IDENT i',
		'CONCAT_EQUALS ||=',
		'IDENT j',
		'LEFT_SHIFT <<',
		'IDENT k',
		'RIGHT_SHIFT >>',
		'IDENT l',
		'MODULO_EQUALS %=',
		'IDENT m',
	]);
});

test('block comments nest, and an open string or comment is a lexical error', () => {
	assert.deepEqual(tokens('a /* x /* y */ z */ b -- c\nd'), [
		'IDENT a',
		'block_comment /* x /* y */ z */',
		'IDENT b',
		'line_comment -- c',
		'IDENT d',
	]);
	assert.deepEqual(
		tokenize("SELECT 'x").errors.map((error) => error.start),
		[7],
	);
	assert.deepEqual(
		tokenize('SELECT /* /* */').errors.map((error) => error.start),
		[7],
	);
});

test('GO is a command only at the start of a line, with an optional count', () => {
	assert.deepEqual(tokens('SELECT 1\n  GO 3\nSELECT go\ngo1\ngo:'), [
		'SELECT SELECT',
		'INTEGER 1',
		'GO GO',
		'INTEGER 3',
		'SELECT SELECT',
		'IDENT go',
		'IDENT go1',
		'LABEL go:',
	]);
	assert.deepEqual(tokens('/* c */ GO'), ['block_comment /* c */', 'GO GO']);
});
