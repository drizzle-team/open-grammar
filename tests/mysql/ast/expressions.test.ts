import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSameAst, binary, call, column, expressionData, integer, string } from './helpers.ts';

test('a string keeps its escapes, its introducer and the national character set, and adjacent strings are one string', () => {
	assert.deepEqual(expressionData(String.raw`'a\nb\%' "c""d" 'e'`), string('a\nb\\%c"de'));
	assert.deepEqual(expressionData(`_utf8mb4'x'`), string('x', 'utf8mb4'));
	assert.deepEqual(expressionData(`N'x'`), string('x', 'utf8mb3'));
	assert.deepEqual(expressionData(String.raw`'a\nb'`, { sqlMode: 'NO_BACKSLASH_ESCAPES' }), string(String.raw`a\nb`));
});

test('"x" is a string, or a name with ANSI_QUOTES, and || is OR, or a concatenation with PIPES_AS_CONCAT', () => {
	assert.deepEqual(expressionData('"x"'), string('x'));
	assert.deepEqual(expressionData('"x"', { sqlMode: 'ANSI_QUOTES' }), column('x'));
	assert.deepEqual(expressionData('a || b'), { kind: 'or', operands: [column('a'), column('b')] });
	assert.deepEqual(expressionData('a || b', { sqlMode: 'ANSI' }), binary('||', column('a'), column('b')));
});

test('names keep their spelling, and quotes are removed', () => {
	assert.deepEqual(expressionData('`My``Col`.Name'), column('My`Col', 'Name'));
	assert.deepEqual(expressionData('Db.Tbl.Col'), column('Db', 'Tbl', 'Col'));
	assert.deepEqual(expressionData('NOW()'), call(['NOW'], []));
});

test('the binary and bit values, the temporal literals and the numbers have their own nodes', () => {
	assert.deepEqual(expressionData('0xaBc'), { kind: 'hexadecimalLiteral', value: '0abc', characterSet: null });
	assert.deepEqual(expressionData("_latin1 b'01'"), { kind: 'bitValueLiteral', value: '01', characterSet: 'latin1' });
	assert.deepEqual(expressionData("DATE '2020-01-02'"), { kind: 'temporalLiteral', type: 'date', value: '2020-01-02' });
	assert.deepEqual(expressionData('-18446744073709551615'), { kind: 'numericLiteral', value: '-18446744073709551615' });
	assert.deepEqual(expressionData('1.5e3'), { kind: 'numericLiteral', value: '1.5e3' });
	assert.deepEqual(expressionData('- 1'), integer(-1));
});

test('variables and assignments', () => {
	assert.deepEqual(expressionData("@a := @`b` + @'c'"), {
		kind: 'variableAssignment',
		variable: { kind: 'userVariable', name: 'a' },
		value: binary('+', { kind: 'userVariable', name: 'b' }, { kind: 'userVariable', name: 'c' }),
	});
	assert.deepEqual(expressionData('@@global.max_connections'), {
		kind: 'systemVariable',
		scope: 'global',
		name: ['max_connections'],
	});
	assertSameAst(['@@local.x', '@@session.x', '@@SESSION.x'], expressionData);
	assert.deepEqual(expressionData('@@x'), { kind: 'systemVariable', scope: null, name: ['x'] });
});

test('the operators of MySQL have one form', () => {
	assertSameAst(['a <> b', 'a != b'], expressionData);
	assertSameAst(['a % b', 'a MOD b'], expressionData);
	assertSameAst(['a AND b', 'a && b'], expressionData);
	assertSameAst(['NOT a', '!a'], expressionData);
	assertSameAst(['a REGEXP b', 'a RLIKE b'], expressionData);
	assertSameAst(['a = ANY (SELECT 1)', 'a = SOME (SELECT 1)'], expressionData);
	assertSameAst(['(1, 2)', 'ROW(1, 2)'], expressionData);
	assertSameAst(['CAST(a AS BINARY)', 'BINARY a', 'CONVERT(a, BINARY)'], expressionData);
	assertSameAst(['SUBSTRING(a, 1, 2)', 'SUBSTRING(a FROM 1 FOR 2)'], expressionData);
	assertSameAst(['TRIM(a)', 'TRIM(BOTH FROM a)'], expressionData);
	assert.deepEqual(expressionData('a <=> b'), binary('<=>', column('a'), column('b')));
	assert.deepEqual(
		expressionData('a XOR b DIV c'),
		binary('XOR', column('a'), binary('DIV', column('b'), column('c'))),
	);
	assert.deepEqual(expressionData("a->'$.b'"), binary('->', column('a'), string('$.b')));
	assert.deepEqual(expressionData('a IS NOT UNKNOWN'), {
		kind: 'booleanTest',
		expression: column('a'),
		value: 'unknown',
		isNegated: true,
	});
	assert.deepEqual(expressionData('a NOT REGEXP b'), {
		kind: 'regexpMatch',
		expression: column('a'),
		pattern: column('b'),
		isNegated: true,
	});
	assert.deepEqual(expressionData('a MEMBER OF (b)'), { kind: 'memberOf', value: column('a'), array: column('b') });
	assert.deepEqual(expressionData('a SOUNDS LIKE b'), { kind: 'soundsLike', left: column('a'), right: column('b') });
	assert.deepEqual(
		expressionData('a + INTERVAL 1 DAY_HOUR'),
		binary('+', column('a'), { kind: 'interval', value: integer(1), unit: 'dayHour' }),
	);
	assert.deepEqual(
		expressionData('INTERVAL 1 DAY + a'),
		binary('+', { kind: 'interval', value: integer(1), unit: 'day' }, column('a')),
	);
});

test('the functions with keywords between their arguments have their nodes', () => {
	assert.deepEqual(expressionData('TRIM(LEADING x FROM a)'), {
		kind: 'trim',
		side: 'leading',
		characters: column('x'),
		expression: column('a'),
	});
	assert.deepEqual(expressionData('EXTRACT(YEAR_MONTH FROM a)'), {
		kind: 'extract',
		field: 'yearMonth',
		source: column('a'),
	});
	assert.deepEqual(expressionData('CONVERT(a USING utf8mb4)'), {
		kind: 'convertUsing',
		expression: column('a'),
		characterSet: 'utf8mb4',
	});
	assert.deepEqual(expressionData('TIMESTAMPDIFF(DAY, a, b)'), {
		kind: 'timestampDiff',
		unit: 'day',
		startValue: column('a'),
		endValue: column('b'),
	});
	assert.deepEqual(expressionData("MATCH (a, b) AGAINST ('x' IN BOOLEAN MODE)"), {
		kind: 'fullTextMatch',
		columns: [column('a'), column('b')],
		query: string('x'),
		mode: 'boolean',
		hasQueryExpansion: false,
	});
	assert.deepEqual(
		expressionData('CHAR(77 USING utf8mb4)'),
		call(['CHAR'], [integer(77)], { characterSet: 'utf8mb4' }),
	);
	assert.deepEqual(
		expressionData("GROUP_CONCAT(DISTINCT a ORDER BY a DESC SEPARATOR ';')"),
		call(['GROUP_CONCAT'], [column('a')], {
			isDistinct: true,
			orderBy: [{ kind: 'sortItem', expression: column('a'), direction: 'desc' }],
			separator: string(';'),
		}),
	);
	assert.deepEqual(expressionData('COUNT(*)'), call(['COUNT'], [], { hasStar: true }));
	assert.deepEqual(
		expressionData('NTH_VALUE(a, 2) FROM LAST IGNORE NULLS OVER w'),
		call(['NTH_VALUE'], [column('a'), integer(2)], {
			isFromLast: true,
			nullTreatment: 'ignore',
			over: { kind: 'windowReference', name: 'w' },
		}),
	);
});
