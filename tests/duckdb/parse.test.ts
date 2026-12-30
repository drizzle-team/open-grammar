import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse, tokenize } from '../../dialects/duckdb/src/index.ts';

test('a script splits at each semicolon outside parentheses, and each statement parses on its own', () => {
	const result = parse('select 1; pragma version;\nselect x -> x + 1 from t');
	assert.equal(result.statements.length, 3);
	assert.deepEqual(result.errors, []);
});

test('a syntax error names the token as DuckDB does, and a missing end is the end of the input', () => {
	assert.deepEqual(parse('create table t(a int').errors.map((error) => error.message), [
		'syntax error at end of input',
	]);
	const sql = 'select a from t where b like like c';
	const [error] = parse(sql).errors;
	assert.equal(error.message, 'syntax error at or near "c"');
	assert.equal(sql.slice(error.start, error.end), 'c');
});

test('the syntax of DuckDB 2.0 parses: NOT GLOB, the postfix factorial, a trigger, a NEAREST join and EXCEPT after the star', () => {
	const sql = [
		'select a from t where b not glob c',
		'select 2 * 3!',
		'create trigger t after insert on x for each row insert into y values (1)',
		'select * from a join b nearest 2 by distance x',
		'select * except (a) from t',
	].join(';\n');
	assert.deepEqual(parse(sql).errors, []);
});

test('the lexer gives the tokens of DuckDB for its operators and parameters', () => {
	const kinds = tokenize('a->>b ** c // d : ?1 $2 ? #').tokens.filter((token) => !token.isTrivia).map((token) =>
		token.kind
	);
	assert.deepEqual(kinds, [
		'IDENT',
		'DOUBLE_ARROW',
		'IDENT',
		'POWER_OF',
		'IDENT',
		'INTEGER_DIVISION',
		'IDENT',
		'SINGLE_COLON',
		'PARAM',
		'PARAM',
		'?',
		'#',
	]);
});
