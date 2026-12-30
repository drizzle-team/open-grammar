import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	binary,
	call,
	column,
	expressionData,
	integer,
	select,
	statementData,
	string,
	target,
	type,
} from './helpers.ts';

const a = column('a');
const b = column('b');
const c = column('c');

test('constants of every kind', () => {
	assert.deepStrictEqual(expressionData('42'), integer(42));
	assert.deepStrictEqual(expressionData('0x1F'), integer(31));
	assert.deepStrictEqual(expressionData('1_000'), integer(1000));
	assert.deepStrictEqual(expressionData('1.50'), { kind: 'numericLiteral', value: '1.50' });
	assert.deepStrictEqual(expressionData('9999999999'), { kind: 'numericLiteral', value: '9999999999' });
	assert.deepStrictEqual(expressionData("'it''s'"), string("it's"));
	assert.deepStrictEqual(expressionData("E'a\\nb'"), string('a\nb'));
	assert.deepStrictEqual(expressionData('$$x$$'), string('x'));
	assert.deepStrictEqual(expressionData("U&'\\0061'"), string('a'));
	assert.deepStrictEqual(expressionData("B'101'"), { kind: 'bitStringLiteral', value: '101' });
	assert.deepStrictEqual(expressionData("X'1F'"), { kind: 'bitStringLiteral', value: '00011111' });
	assert.deepStrictEqual(expressionData('true'), { kind: 'booleanLiteral', value: true });
	assert.deepStrictEqual(expressionData('FALSE'), { kind: 'booleanLiteral', value: false });
	assert.deepStrictEqual(expressionData('null'), { kind: 'nullLiteral' });
});

test('a minus before a numeric constant gives a negative constant', () => {
	assert.deepStrictEqual(expressionData('-1'), integer(-1));
	assert.deepStrictEqual(expressionData('- 2.5'), { kind: 'numericLiteral', value: '-2.5' });
	assert.deepStrictEqual(expressionData('-a'), { kind: 'unaryExpression', operator: ['-'], operand: a });
	assert.deepStrictEqual(expressionData('+1'), { kind: 'unaryExpression', operator: ['+'], operand: integer(1) });
});

test('parameters', () => {
	assert.deepStrictEqual(expressionData('$1'), { kind: 'parameter', number: 1 });
	assert.deepStrictEqual(expressionData('$2[1]'), {
		kind: 'indirection',
		base: { kind: 'parameter', number: 2 },
		path: [{ kind: 'subscript', index: integer(1) }],
	});
});

test('binary and unary operators', () => {
	assert.deepStrictEqual(expressionData('a + b * c'), binary('+', a, binary('*', b, c)));
	assert.deepStrictEqual(expressionData('a <= b'), binary('<=', a, b));
	assert.deepStrictEqual(expressionData('a != b'), binary('<>', a, b));
	assert.deepStrictEqual(expressionData('a || b'), binary('||', a, b));
	assert.deepStrictEqual(expressionData('@ a'), { kind: 'unaryExpression', operator: ['@'], operand: a });
});

test('AND and OR chains are flattened, also through parentheses', () => {
	assert.deepStrictEqual(expressionData('a AND b AND c'), { kind: 'and', operands: [a, b, c] });
	assert.deepStrictEqual(expressionData('a AND (b AND c)'), { kind: 'and', operands: [a, b, c] });
	assert.deepStrictEqual(expressionData('a OR b AND c'), {
		kind: 'or',
		operands: [a, { kind: 'and', operands: [b, c] }],
	});
	assert.deepStrictEqual(expressionData('NOT a'), { kind: 'not', operand: a });
});

test('IS tests', () => {
	assert.deepStrictEqual(expressionData('a IS NULL'), { kind: 'nullTest', expression: a, isNegated: false });
	assert.deepStrictEqual(expressionData('a NOTNULL'), { kind: 'nullTest', expression: a, isNegated: true });
	assert.deepStrictEqual(expressionData('a IS NOT TRUE'), {
		kind: 'booleanTest',
		expression: a,
		value: 'true',
		isNegated: true,
	});
	assert.deepStrictEqual(expressionData('a IS UNKNOWN'), {
		kind: 'booleanTest',
		expression: a,
		value: 'unknown',
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData('a IS NOT DISTINCT FROM b'), {
		kind: 'distinctFrom',
		left: a,
		right: b,
		isNegated: true,
	});
	assert.deepStrictEqual(expressionData('a IS DOCUMENT'), { kind: 'documentTest', expression: a, isNegated: false });
	assert.deepStrictEqual(expressionData('a IS NFKC NORMALIZED'), {
		kind: 'normalizedTest',
		expression: a,
		form: 'nfkc',
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData('a IS NOT NORMALIZED'), {
		kind: 'normalizedTest',
		expression: a,
		form: 'nfc',
		isNegated: true,
	});
	assert.deepStrictEqual(expressionData('a IS JSON OBJECT WITH UNIQUE KEYS'), {
		kind: 'jsonTest',
		expression: a,
		type: 'object',
		hasUniqueKeys: true,
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData('a IS NOT JSON'), {
		kind: 'jsonTest',
		expression: a,
		type: 'value',
		hasUniqueKeys: false,
		isNegated: true,
	});
});

test('LIKE, ILIKE and SIMILAR TO', () => {
	assert.deepStrictEqual(expressionData("a NOT ILIKE 'x%' ESCAPE '!'"), {
		kind: 'like',
		expression: a,
		pattern: string('x%'),
		escape: string('!'),
		isNegated: true,
		isCaseInsensitive: true,
	});
	assert.deepStrictEqual(expressionData("a LIKE 'x'"), {
		kind: 'like',
		expression: a,
		pattern: string('x'),
		escape: null,
		isNegated: false,
		isCaseInsensitive: false,
	});
	assert.deepStrictEqual(expressionData("a SIMILAR TO 'x'"), {
		kind: 'similarTo',
		expression: a,
		pattern: string('x'),
		escape: null,
		isNegated: false,
	});
});

test('BETWEEN', () => {
	assert.deepStrictEqual(expressionData('a NOT BETWEEN SYMMETRIC b AND c'), {
		kind: 'between',
		expression: a,
		lower: b,
		upper: c,
		isNegated: true,
		isSymmetric: true,
	});
	assert.deepStrictEqual(expressionData('a BETWEEN ASYMMETRIC b AND c'), {
		kind: 'between',
		expression: a,
		lower: b,
		upper: c,
		isNegated: false,
		isSymmetric: false,
	});
});

test('IN with a list and with a subquery', () => {
	assert.deepStrictEqual(expressionData('a IN (1, 2)'), {
		kind: 'inList',
		expression: a,
		values: [integer(1), integer(2)],
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData('a NOT IN (SELECT 1)'), {
		kind: 'inSubquery',
		expression: a,
		query: select({ targets: [target(integer(1))] }),
		isNegated: true,
	});
});

test('subquery expressions', () => {
	const query = select({ targets: [target(integer(1))] });
	assert.deepStrictEqual(expressionData('EXISTS (SELECT 1)'), { kind: 'exists', query });
	assert.deepStrictEqual(expressionData('(SELECT 1)'), { kind: 'scalarSubquery', query });
	assert.deepStrictEqual(expressionData('ARRAY(SELECT 1)'), { kind: 'arraySubquery', query });
	assert.deepStrictEqual(expressionData('a = ANY (SELECT 1)'), {
		kind: 'subqueryComparison',
		expression: a,
		operator: ['='],
		quantifier: 'any',
		query,
	});
	assert.deepStrictEqual(expressionData('a > ALL (b)'), {
		kind: 'arrayComparison',
		expression: a,
		operator: ['>'],
		quantifier: 'all',
		array: b,
	});
	assert.deepStrictEqual(expressionData('a LIKE SOME (b)'), {
		kind: 'arrayComparison',
		expression: a,
		operator: ['~~'],
		quantifier: 'any',
		array: b,
	});
});

test('CASE', () => {
	assert.deepStrictEqual(expressionData("CASE a WHEN 1 THEN 'x' ELSE 'y' END"), {
		kind: 'case',
		argument: a,
		whenClauses: [{ kind: 'whenClause', condition: integer(1), result: string('x') }],
		defaultResult: string('y'),
	});
	assert.deepStrictEqual(expressionData('CASE WHEN a THEN b END'), {
		kind: 'case',
		argument: null,
		whenClauses: [{ kind: 'whenClause', condition: a, result: b }],
		defaultResult: null,
	});
});

test('casts in every spelling', () => {
	const cast = { kind: 'cast', expression: string('1'), type: type(['date']) };
	assert.deepStrictEqual(expressionData("'1'::date"), cast);
	assert.deepStrictEqual(expressionData("CAST('1' AS date)"), cast);
	assert.deepStrictEqual(expressionData("date '1'"), cast);
	assert.deepStrictEqual(expressionData("s.t '1'"), { kind: 'cast', expression: string('1'), type: type(['s', 't']) });
	assert.deepStrictEqual(expressionData("t(3) '1'"), {
		kind: 'cast',
		expression: string('1'),
		type: type(['t'], { modifiers: [integer(3)] }),
	});
	assert.deepStrictEqual(expressionData('TREAT(a AS t)'), { kind: 'treat', expression: a, type: type(['t']) });
});

test('COLLATE, AT TIME ZONE and AT LOCAL', () => {
	assert.deepStrictEqual(expressionData('a COLLATE "C"'), { kind: 'collate', expression: a, collation: ['C'] });
	assert.deepStrictEqual(expressionData("a AT TIME ZONE 'UTC'"), {
		kind: 'atTimeZone',
		expression: a,
		zone: string('UTC'),
	});
	assert.deepStrictEqual(expressionData('a AT LOCAL'), { kind: 'atLocal', expression: a });
});

test('array and row constructors', () => {
	assert.deepStrictEqual(expressionData('ARRAY[1, 2]'), {
		kind: 'arrayConstructor',
		elements: [integer(1), integer(2)],
	});
	assert.deepStrictEqual(expressionData('ARRAY[[1], []]'), {
		kind: 'arrayConstructor',
		elements: [
			{ kind: 'arrayConstructor', elements: [integer(1)] },
			{ kind: 'arrayConstructor', elements: [] },
		],
	});
	assert.deepStrictEqual(expressionData('ROW(a, b)'), { kind: 'row', items: [a, b] });
	assert.deepStrictEqual(expressionData('ROW()'), { kind: 'row', items: [] });
	assert.deepStrictEqual(expressionData('(a, b, c)'), { kind: 'row', items: [a, b, c] });
	assert.deepStrictEqual(expressionData('(a, b) OVERLAPS (b, c)'), {
		kind: 'overlaps',
		left: { kind: 'row', items: [a, b] },
		right: { kind: 'row', items: [b, c] },
	});
});

test('GROUPING and DEFAULT', () => {
	assert.deepStrictEqual(expressionData('GROUPING(a, b)'), { kind: 'grouping', arguments: [a, b] });
	assert.deepStrictEqual(expressionData('DEFAULT'), { kind: 'default' });
});

test('DEFAULT as an operand of an expression', () => {
	const value = { kind: 'default' };
	assert.deepStrictEqual(expressionData('DEFAULT - 1'), binary('-', value, integer(1)));
	assert.deepStrictEqual(expressionData('DEFAULT || a || b'), binary('||', binary('||', value, a), b));
	assert.deepStrictEqual(expressionData('1 - DEFAULT'), binary('-', integer(1), value));
	assert.deepStrictEqual(expressionData('DEFAULT AND a'), { kind: 'and', operands: [value, a] });
	assert.deepStrictEqual(expressionData('DEFAULT OR a'), { kind: 'or', operands: [value, a] });
	assert.deepStrictEqual(expressionData('a OR DEFAULT'), { kind: 'or', operands: [a, value] });
	assert.deepStrictEqual(expressionData('(DEFAULT)'), value);
	assert.deepStrictEqual(expressionData('((DEFAULT)) - 1'), binary('-', value, integer(1)));
	assert.deepStrictEqual(expressionData('(DEFAULT - 1)'), binary('-', value, integer(1)));
	assert.deepStrictEqual(expressionData('(DEFAULT) AND a'), { kind: 'and', operands: [value, a] });
	assert.deepStrictEqual(expressionData('DEFAULT::text'), { kind: 'cast', expression: value, type: type(['text']) });
	assert.deepStrictEqual(
		expressionData('DEFAULT::text || a'),
		binary('||', { kind: 'cast', expression: value, type: type(['text']) }, a),
	);
	assert.deepStrictEqual(
		expressionData('f(DEFAULT, DEFAULT - 1)'),
		call(['f'], [value, binary('-', value, integer(1))]),
	);
});

test('DEFAULT as a value of INSERT and UPDATE', () => {
	const insert = statementData('INSERT INTO t VALUES (DEFAULT, DEFAULT - 1)') as { query: { rows: unknown } };
	assert.deepStrictEqual(insert.query.rows, [[{ kind: 'default' }, binary('-', { kind: 'default' }, integer(1))]]);
	const update = statementData('UPDATE t SET a = DEFAULT, b = DEFAULT - 1') as { assignments: { value: unknown }[] };
	assert.deepStrictEqual(
		update.assignments.map((assignment) => assignment.value),
		[{ kind: 'default' }, binary('-', { kind: 'default' }, integer(1))],
	);
});
