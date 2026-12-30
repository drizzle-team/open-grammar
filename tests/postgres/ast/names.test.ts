import assert from 'node:assert/strict';
import { test } from 'node:test';
import { binary, column, expressionData, integer, relation, statementData, type } from './helpers.ts';

test('an identifier is downcased unless it is quoted', () => {
	assert.deepStrictEqual(expressionData('MyCol'), column('mycol'));
	assert.deepStrictEqual(expressionData('"MyCol"'), column('MyCol'));
	assert.deepStrictEqual(expressionData('"a""b"'), column('a"b'));
});

test('a Unicode identifier is decoded, also with UESCAPE', () => {
	assert.deepStrictEqual(expressionData('U&"d\\0061t"'), column('dat'));
	assert.deepStrictEqual(expressionData('U&"d!0061t" UESCAPE \'!\''), column('dat'));
});

test('a keyword used as a name is in lower case', () => {
	assert.deepStrictEqual(expressionData('t.Name'), column('t', 'name'));
});

test('a column reference keeps all its parts', () => {
	assert.deepStrictEqual(expressionData('db.s.t.a'), column('db', 's', 't', 'a'));
});

test('a star after a qualifier is allColumns', () => {
	assert.deepStrictEqual(expressionData('s.t.*'), { kind: 'allColumns', qualifier: ['s', 't'] });
});

test('subscripts, slices and field selections after a column', () => {
	assert.deepStrictEqual(expressionData('t.a[1][2:][:3].f'), {
		kind: 'indirection',
		base: column('t', 'a'),
		path: [
			{ kind: 'subscript', index: integer(1) },
			{ kind: 'slice', lower: integer(2), upper: null },
			{ kind: 'slice', lower: null, upper: integer(3) },
			{ kind: 'fieldSelection', name: 'f' },
		],
	});
});

test('field selection on an expression in parentheses', () => {
	assert.deepStrictEqual(expressionData('(t.c).f'), {
		kind: 'indirection',
		base: column('t', 'c'),
		path: [{ kind: 'fieldSelection', name: 'f' }],
	});
	assert.deepStrictEqual(expressionData('(t.c).*'), {
		kind: 'indirection',
		base: column('t', 'c'),
		path: [{ kind: 'allFieldsSelection' }],
	});
});

test('a qualified relation name', () => {
	const statement = statementData('SELECT 1 FROM "Public".users') as { from: unknown[] };
	assert.deepStrictEqual(statement.from[0], relation(['Public', 'users']));
});

test('any_name in COLLATE and a qualified function name', () => {
	assert.deepStrictEqual(expressionData('a COLLATE pg_catalog."C"'), {
		kind: 'collate',
		expression: column('a'),
		collation: ['pg_catalog', 'C'],
	});
	assert.deepStrictEqual((expressionData('s.f(1)') as { name: unknown }).name, ['s', 'f']);
});

test('qualified operator names', () => {
	assert.deepStrictEqual(expressionData('a OPERATOR(pg_catalog.+) 1'), {
		kind: 'binaryExpression',
		operator: ['pg_catalog', '+'],
		left: column('a'),
		right: integer(1),
	});
	assert.deepStrictEqual(expressionData('a OPERATOR(+) 1'), binary('+', column('a'), integer(1)));
	assert.deepStrictEqual(expressionData('a ~~ b'), binary('~~', column('a'), column('b')));
});

test('a type name keeps its schema', () => {
	assert.deepStrictEqual(expressionData('x::public.mytype'), {
		kind: 'cast',
		expression: column('x'),
		type: type(['public', 'mytype']),
	});
});

test('an identifier u followed by the operator & is no Unicode identifier', () => {
	assert.deepStrictEqual(expressionData('u&1'), binary('&', column('u'), integer(1)));
});
