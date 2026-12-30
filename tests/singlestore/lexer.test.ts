import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tokenize } from '../../dialects/singlestore/src/index.ts';

const kinds = (sql: string) => tokenize(sql).tokens.filter((token) => !token.isTrivia).map((token) => token.kind);

test('the operators of SingleStore are tokens of their own', () => {
	assert.deepEqual(kinds('a::b::$c::%d ::?e'), [
		'IDENT',
		'JSON_EXTRACT_PATH_OPERATOR',
		'IDENT',
		'JSON_STRING_OPERATOR',
		'IDENT',
		'JSON_NUMBER_OPERATOR',
		'IDENT',
		'JSON_MATCH_OPERATOR',
		'IDENT',
	]);
	assert.deepEqual(kinds('a :> b !:> c'), ['IDENT', 'CAST_OPERATOR', 'IDENT', 'FORCED_CAST_OPERATOR', 'IDENT']);
	assert.deepEqual(kinds('a <*> b <-> c'), [
		'IDENT',
		'DOT_PRODUCT_OPERATOR',
		'IDENT',
		'EUCLIDEAN_DISTANCE_OPERATOR',
		'IDENT',
	]);
	assert.deepEqual(kinds('f(a => 1) x += [1] 1 .. 2'), [
		'IDENT',
		'(',
		'IDENT',
		'NAMED_ARGUMENT_OPERATOR',
		'NUM',
		')',
		'IDENT',
		'ADD_ASSIGN_OPERATOR',
		'[',
		'NUM',
		']',
		'NUM',
		'RANGE_DOTS',
		'NUM',
	]);
});

test('the operators of MySQL stay as they are', () => {
	assert.deepEqual(kinds('a <=> b := c >= d -> e'), [
		'IDENT',
		'NULL_SAFE_EQUAL',
		'IDENT',
		'ASSIGN',
		'IDENT',
		'GREATER_OR_EQUAL',
		'IDENT',
		'JSON_EXTRACT_OPERATOR',
		'IDENT',
	]);
	assert.deepEqual(kinds('a <- b'), ['IDENT', '<', '-', 'IDENT']);
});

test('a name can hold $, and a version comment is read as the version 5.7.32', () => {
	assert.deepEqual(kinds('SELECT a$b'), ['SELECT', 'IDENT']);
	assert.deepEqual(kinds('SELECT 1 /*!50700 + 2 */ /*!80000 + 3 */'), ['SELECT', 'NUM', '+', 'NUM']);
});
