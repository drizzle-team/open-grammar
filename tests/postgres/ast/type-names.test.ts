import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSameAst, expressionData, integer, string, type, typeData } from './helpers.ts';

test('the SQL keyword types have their internal names', () => {
	const cases: [string, string][] = [
		['int', 'int4'],
		['integer', 'int4'],
		['smallint', 'int2'],
		['bigint', 'int8'],
		['real', 'float4'],
		['float', 'float8'],
		['float(24)', 'float4'],
		['float(25)', 'float8'],
		['double precision', 'float8'],
		['boolean', 'bool'],
		['json', 'json'],
		['timestamp', 'timestamp'],
		['timestamp without time zone', 'timestamp'],
		['timestamp with time zone', 'timestamptz'],
		['time with time zone', 'timetz'],
		['varchar', 'varchar'],
		['character varying', 'varchar'],
		['bit varying', 'varbit'],
	];
	for (const [text, name] of cases) assert.deepStrictEqual(typeData(text), type([name]), text);
});

test('a generic type keeps its written name', () => {
	assert.deepStrictEqual(typeData('int4'), type(['int4']));
	assert.deepStrictEqual(typeData('"char"'), type(['char']));
	assert.deepStrictEqual(typeData('pg_catalog.int4'), type(['pg_catalog', 'int4']));
});

test('type modifiers', () => {
	assert.deepStrictEqual(typeData('numeric(10, 2)'), type(['numeric'], { modifiers: [integer(10), integer(2)] }));
	assert.deepStrictEqual(typeData('decimal'), type(['numeric']));
	assert.deepStrictEqual(typeData('varchar(20)'), type(['varchar'], { modifiers: [integer(20)] }));
	assert.deepStrictEqual(typeData('national character(3)'), type(['bpchar'], { modifiers: [integer(3)] }));
	assert.deepStrictEqual(typeData('timestamp(3) with time zone'), type(['timestamptz'], { modifiers: [integer(3)] }));
	assert.deepStrictEqual(typeData('bit(8)'), type(['bit'], { modifiers: [integer(8)] }));
	assert.deepStrictEqual(typeData("mytype(1, 'a')"), type(['mytype'], { modifiers: [integer(1), string('a')] }));
});

test('char and bit without a length have the implied length 1', () => {
	assert.deepStrictEqual(typeData('char'), type(['bpchar'], { modifiers: [integer(1)] }));
	assert.deepStrictEqual(typeData('bit'), type(['bit'], { modifiers: [integer(1)] }));
	assertSameAst(['CAST(x AS char)', 'CAST(x AS char(1))', 'CAST(x AS character)'], expressionData);
});

test('a typed literal of char has no implied length', () => {
	assert.deepStrictEqual(expressionData("char 'abc'"), {
		kind: 'cast',
		expression: string('abc'),
		type: type(['bpchar']),
	});
});

test('array bounds', () => {
	assert.deepStrictEqual(typeData('int[]'), type(['int4'], { arrayBounds: [null] }));
	assert.deepStrictEqual(typeData('int[3][]'), type(['int4'], { arrayBounds: [3, null] }));
	assert.deepStrictEqual(typeData('int ARRAY[4]'), type(['int4'], { arrayBounds: [4] }));
	assertSameAst(['CAST(x AS int ARRAY)', 'CAST(x AS int[])'], expressionData);
});

test('interval fields and precision', () => {
	assert.deepStrictEqual(typeData('interval'), type(['interval']));
	assert.deepStrictEqual(typeData('interval year to month'), type(['interval'], { intervalFields: 'yearToMonth' }));
	assert.deepStrictEqual(
		typeData('interval day to second(3)'),
		type(['interval'], { intervalFields: 'dayToSecond', modifiers: [integer(3)] }),
	);
	assert.deepStrictEqual(typeData('interval(2)'), type(['interval'], { modifiers: [integer(2)] }));
	assert.deepStrictEqual(expressionData("interval '1' hour"), {
		kind: 'cast',
		expression: string('1'),
		type: type(['interval'], { intervalFields: 'hour' }),
	});
});

test('SETOF', () => {
	assert.deepStrictEqual(typeData('SETOF int[]'), type(['int4'], { isSetOf: true, arrayBounds: [null] }));
});
