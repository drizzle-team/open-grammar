import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	assertSameAst,
	binary,
	call,
	column,
	expression,
	expressionData,
	integer,
	select,
	sortItem,
	statementData,
	string,
	target,
} from './helpers.ts';

const numeric = (value: string) => ({ kind: 'numericLiteral', value });

test('numbers: hexadecimal is a 64-bit integer, separators are dropped, and a minus folds into the number', () => {
	assert.deepStrictEqual(expressionData('16'), integer(16));
	assert.deepStrictEqual(expressionData('0x10'), integer(16));
	assert.deepStrictEqual(expressionData('0xffffffffffffffff'), integer(-1));
	assert.deepStrictEqual(expressionData('1_000'), integer(1000));
	assert.deepStrictEqual(expressionData('-5'), integer(-5));
	assert.deepStrictEqual(expressionData('9007199254740993'), numeric('9007199254740993'));
	assert.deepStrictEqual(expressionData('99999999999999999999'), numeric('99999999999999999999'));
	assert.deepStrictEqual(expressionData('1.5e3'), numeric('1.5e3'));
	assert.deepStrictEqual(expressionData('-.5'), numeric('-.5'));
	assert.deepStrictEqual(expressionData('1_0.2_5'), numeric('10.25'));
	assert.deepStrictEqual(expressionData('+5'), { kind: 'unaryExpression', operator: ['+'], operand: integer(5) });
	assert.deepStrictEqual(expressionData('-(5)'), { kind: 'unaryExpression', operator: ['-'], operand: integer(5) });
	assert.deepStrictEqual(expressionData('~a'), { kind: 'unaryExpression', operator: ['~'], operand: column('a') });
});

test('strings, blobs, NULL and the current time', () => {
	assert.deepStrictEqual(expressionData("'it''s'"), string("it's"));
	assert.deepStrictEqual(expressionData("X'0AfF'"), { kind: 'blobLiteral', value: '0aff' });
	assert.deepStrictEqual(expressionData('null'), { kind: 'nullLiteral' });
	assert.deepStrictEqual(expressionData('current_date'), { kind: 'sqlValueFunction', function: 'currentDate' });
	assert.deepStrictEqual(expressionData('CURRENT_TIME'), { kind: 'sqlValueFunction', function: 'currentTime' });
	assert.deepStrictEqual(expressionData('current_timestamp'), {
		kind: 'sqlValueFunction',
		function: 'currentTimestamp',
	});
});

test('a name keeps its spelling, and a name of one part says what SQLite reads it as without a column', () => {
	assert.deepStrictEqual(expressionData('Abc'), column('Abc'));
	assert.deepStrictEqual(expressionData('[A b]'), column('A b'));
	assert.deepStrictEqual(expressionData('`x``y`'), column('x`y'));
	assert.deepStrictEqual(expressionData('"x"'), { ...column('x'), withoutColumn: 'stringLiteral' });
	assert.deepStrictEqual(expressionData('TRUE'), { ...column('TRUE'), withoutColumn: 'booleanLiteral' });
	assert.deepStrictEqual(expressionData('false'), { ...column('false'), withoutColumn: 'booleanLiteral' });
	assert.deepStrictEqual(expressionData('[true]'), column('true'));
	assert.deepStrictEqual(expressionData('"T"."x"'), column('T', 'x'));
	assert.deepStrictEqual(expressionData("main.'t'.c"), column('main', 't', 'c'));
	assert.deepStrictEqual(expressionData('key'), column('key'));
});

test('parameters have the numbers that SQLite binds, and named ones keep their name', () => {
	const data = statementData('select ?, ?5, ?, :a, @b, :a, $c, ?') as { targets: { expression: unknown }[] };
	assert.deepStrictEqual(
		data.targets.map((item) => item.expression),
		[
			{ kind: 'parameter', number: 1, name: null },
			{ kind: 'parameter', number: 5, name: null },
			{ kind: 'parameter', number: 6, name: null },
			{ kind: 'parameter', number: 7, name: ':a' },
			{ kind: 'parameter', number: 8, name: '@b' },
			{ kind: 'parameter', number: 7, name: ':a' },
			{ kind: 'parameter', number: 9, name: '$c' },
			{ kind: 'parameter', number: 10, name: null },
		],
	);
});

test('binary operators have one name per operator', () => {
	const operators: [string, string][] = [
		['=', '='],
		['==', '='],
		['!=', '<>'],
		['<>', '<>'],
		['<', '<'],
		['<=', '<='],
		['>', '>'],
		['>=', '>='],
		['&', '&'],
		['|', '|'],
		['<<', '<<'],
		['>>', '>>'],
		['+', '+'],
		['-', '-'],
		['*', '*'],
		['/', '/'],
		['%', '%'],
		['||', '||'],
		['->', '->'],
		['->>', '->>'],
	];
	for (const [written, name] of operators) {
		assert.deepStrictEqual(expressionData(`a ${written} b`), binary(name, column('a'), column('b')), written);
	}
	assert.deepStrictEqual(expressionData('1 + 2 * 3'), binary('+', integer(1), binary('*', integer(2), integer(3))));
	assert.deepStrictEqual(expressionData('a - b - c'), binary('-', binary('-', column('a'), column('b')), column('c')));
});

test('AND and OR chains are flat, also through parentheses on the left', () => {
	assert.deepStrictEqual(expressionData('a and b and c'), {
		kind: 'and',
		operands: [column('a'), column('b'), column('c')],
	});
	assert.deepStrictEqual(expressionData('(a and b) and c'), {
		kind: 'and',
		operands: [column('a'), column('b'), column('c')],
	});
	assert.deepStrictEqual(expressionData('a and (b and c)'), {
		kind: 'and',
		operands: [column('a'), { kind: 'and', operands: [column('b'), column('c')] }],
	});
	assert.deepStrictEqual(expressionData('a or b and c or d'), {
		kind: 'or',
		operands: [column('a'), { kind: 'and', operands: [column('b'), column('c')] }, column('d')],
	});
	assert.deepStrictEqual(expressionData('not a'), { kind: 'not', operand: column('a') });
	assertSameAst(['select a', 'select (a)', 'select ((a))']);
});

test('IS, IS NOT and the DISTINCT FROM forms; IS NULL is a null test', () => {
	assert.deepStrictEqual(expressionData('a is b'), {
		kind: 'distinctFrom',
		left: column('a'),
		right: column('b'),
		isNegated: true,
	});
	assert.deepStrictEqual(expressionData('a is not distinct from b'), {
		kind: 'distinctFrom',
		left: column('a'),
		right: column('b'),
		isNegated: true,
	});
	assert.deepStrictEqual(expressionData('a is not b'), {
		kind: 'distinctFrom',
		left: column('a'),
		right: column('b'),
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData('a is distinct from b'), {
		kind: 'distinctFrom',
		left: column('a'),
		right: column('b'),
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData('a is distinct from null'), {
		kind: 'distinctFrom',
		left: column('a'),
		right: { kind: 'nullLiteral' },
		isNegated: false,
	});
	assertSameAst(['select a is null', 'select a isnull', 'select a is (null)']);
	assertSameAst(['select a is not null', 'select a notnull', 'select a not null']);
	assert.deepStrictEqual(expressionData('a isnull'), { kind: 'nullTest', expression: column('a'), isNegated: false });
	assert.deepStrictEqual(expressionData('a notnull'), { kind: 'nullTest', expression: column('a'), isNegated: true });
});

test('LIKE is shared, and GLOB, REGEXP and MATCH have their own node', () => {
	assert.deepStrictEqual(expressionData("a not like 'x%' escape '!'"), {
		kind: 'like',
		expression: column('a'),
		pattern: string('x%'),
		escape: string('!'),
		isNegated: true,
	});
	assert.deepStrictEqual(expressionData("a glob 'x*'"), {
		kind: 'patternMatch',
		operator: 'glob',
		expression: column('a'),
		pattern: string('x*'),
		escape: null,
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData("a NOT REGEXP 'x'"), {
		kind: 'patternMatch',
		operator: 'regexp',
		expression: column('a'),
		pattern: string('x'),
		escape: null,
		isNegated: true,
	});
	assert.deepStrictEqual(expressionData("a glob 'x' escape 'y'"), {
		kind: 'patternMatch',
		operator: 'glob',
		expression: column('a'),
		pattern: string('x'),
		escape: string('y'),
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData("a match 'x'"), {
		kind: 'patternMatch',
		operator: 'match',
		expression: column('a'),
		pattern: string('x'),
		escape: null,
		isNegated: false,
	});
});

test('BETWEEN, the IN forms, EXISTS and subqueries', () => {
	assert.deepStrictEqual(expressionData('a not between 1 and 2'), {
		kind: 'between',
		expression: column('a'),
		lower: integer(1),
		upper: integer(2),
		isNegated: true,
	});
	assert.deepStrictEqual(expressionData('a in (1, 2)'), {
		kind: 'inList',
		expression: column('a'),
		values: [integer(1), integer(2)],
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData('a not in ()'), {
		kind: 'inList',
		expression: column('a'),
		values: [],
		isNegated: true,
	});
	const query = select({ targets: [target(integer(1))] });
	assert.deepStrictEqual(expressionData('a in (select 1)'), {
		kind: 'inSubquery',
		expression: column('a'),
		query,
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData('a in t'), {
		kind: 'inTable',
		expression: column('a'),
		table: ['t'],
		arguments: null,
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData('a not in main.t'), {
		kind: 'inTable',
		expression: column('a'),
		table: ['main', 't'],
		arguments: null,
		isNegated: true,
	});
	assert.deepStrictEqual(expressionData('a in f()'), {
		kind: 'inTable',
		expression: column('a'),
		table: ['f'],
		arguments: [],
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData('a in f(1, 2)'), {
		kind: 'inTable',
		expression: column('a'),
		table: ['f'],
		arguments: [integer(1), integer(2)],
		isNegated: false,
	});
	assert.deepStrictEqual(expressionData('exists (select 1)'), { kind: 'exists', query });
	assert.deepStrictEqual(expressionData('(select 1)'), { kind: 'scalarSubquery', query });
	assert.deepStrictEqual(expressionData('(1, a)'), { kind: 'row', items: [integer(1), column('a')] });
});

test('CASE, CAST and COLLATE', () => {
	assert.deepStrictEqual(expressionData("case a when 1 then 'x' when 2 then 'y' else 'z' end"), {
		kind: 'case',
		argument: column('a'),
		whenClauses: [
			{ kind: 'whenClause', condition: integer(1), result: string('x') },
			{ kind: 'whenClause', condition: integer(2), result: string('y') },
		],
		defaultResult: string('z'),
	});
	assert.deepStrictEqual(expressionData('case when a then 1 end'), {
		kind: 'case',
		argument: null,
		whenClauses: [{ kind: 'whenClause', condition: column('a'), result: integer(1) }],
		defaultResult: null,
	});
	assert.deepStrictEqual(expressionData("cast(a as Unsigned Big 'Int')"), {
		kind: 'cast',
		expression: column('a'),
		type: { kind: 'typeName', name: 'Unsigned Big Int', modifiers: [] },
	});
	assert.deepStrictEqual(expressionData('cast(a as decimal(+10, -2.5))'), {
		kind: 'cast',
		expression: column('a'),
		type: { kind: 'typeName', name: 'decimal', modifiers: [integer(10), numeric('-2.5')] },
	});
	assert.deepStrictEqual(expressionData('cast(a as real(+1.5))'), {
		kind: 'cast',
		expression: column('a'),
		type: { kind: 'typeName', name: 'real', modifiers: [numeric('1.5')] },
	});
	assert.deepStrictEqual(expressionData('cast(a as)'), {
		kind: 'cast',
		expression: column('a'),
		type: { kind: 'typeName', name: '', modifiers: [] },
	});
	assert.deepStrictEqual(expressionData("a collate NoCase collate 'rtrim'"), {
		kind: 'collate',
		expression: { kind: 'collate', expression: column('a'), collation: ['NoCase'] },
		collation: ['rtrim'],
	});
});

test('function calls with DISTINCT, *, ORDER BY, FILTER and OVER', () => {
	assert.deepStrictEqual(expressionData('count(*)'), call(['count'], [], { hasStar: true }));
	assert.deepStrictEqual(
		expressionData('count(*) filter (where a)'),
		call(['count'], [], { hasStar: true, filter: column('a') }),
	);
	assert.deepStrictEqual(
		expressionData('Group_Concat(distinct a, b order by c desc)'),
		call(['Group_Concat'], [column('a'), column('b')], {
			isDistinct: true,
			orderBy: [sortItem(column('c'), { direction: 'desc' })],
		}),
	);
	assert.deepStrictEqual(expressionData('f(all a)'), call(['f'], [column('a')]));
	assert.deepStrictEqual(expressionData('f()'), call(['f'], []));
	assert.deepStrictEqual(expressionData('left(a)'), call(['left'], [column('a')]));
	assert.deepStrictEqual(expressionData('indexed(1)'), call(['indexed'], [integer(1)]));
	assert.deepStrictEqual(expressionData('left(*)'), call(['left'], [], { hasStar: true }));
	assert.deepStrictEqual(expressionData('indexed(*)'), call(['indexed'], [], { hasStar: true }));
	assert.deepStrictEqual(
		expressionData('indexed(*) over w'),
		call(['indexed'], [], { hasStar: true, over: { kind: 'windowReference', name: 'w' } }),
	);
	assert.deepStrictEqual(
		expressionData('right(*) filter (where a) over ()'),
		call(['right'], [], {
			hasStar: true,
			filter: column('a'),
			over: { kind: 'windowSpecification', referenceName: null, partitionBy: [], orderBy: [], frame: null },
		}),
	);
	assert.deepStrictEqual(
		expressionData('f(a order by b) over (w)'),
		call(['f'], [column('a')], {
			orderBy: [sortItem(column('b'))],
			over: { kind: 'windowSpecification', referenceName: 'w', partitionBy: [], orderBy: [], frame: null },
		}),
	);
	for (const name of ['indexed', 'left']) {
		assert.deepStrictEqual(
			expressionData(`${name}(a order by b)`),
			call([name], [column('a')], { orderBy: [sortItem(column('b'))] }),
		);
		assert.deepStrictEqual(
			expressionData(`${name}(a) over w`),
			call([name], [column('a')], { over: { kind: 'windowReference', name: 'w' } }),
		);
		assert.deepStrictEqual(
			expressionData(`${name}(a order by b) over w`),
			call([name], [column('a')], { orderBy: [sortItem(column('b'))], over: { kind: 'windowReference', name: 'w' } }),
		);
	}
	assert.deepStrictEqual(
		expressionData('f(a order by b) filter (where c)'),
		call(['f'], [column('a')], { orderBy: [sortItem(column('b'))], filter: column('c') }),
	);
});

test('RAISE in a trigger', () => {
	assert.deepStrictEqual(expressionData('raise(ignore)'), { kind: 'raise', action: 'ignore', message: null });
	assert.deepStrictEqual(expressionData("raise(rollback, 'no')"), {
		kind: 'raise',
		action: 'rollback',
		message: string('no'),
	});
	assert.deepStrictEqual(expressionData("raise(abort, 'no')"), {
		kind: 'raise',
		action: 'abort',
		message: string('no'),
	});
	assert.deepStrictEqual(expressionData("raise(FAIL, 'no')"), { kind: 'raise', action: 'fail', message: string('no') });
});

test('a node has the range of its text, and a folded minus covers the minus', () => {
	const sql = 'select - 5 + f( x )';
	const sum = expression('- 5 + f( x )');
	assert.equal(sum.kind, 'binaryExpression');
	if (sum.kind !== 'binaryExpression') return;
	assert.deepEqual([sum.left.start, sum.left.end], [sql.indexOf('-'), sql.indexOf('5') + 1]);
	assert.deepEqual([sum.right.start, sum.right.end], [sql.indexOf('f'), sql.length]);
});
