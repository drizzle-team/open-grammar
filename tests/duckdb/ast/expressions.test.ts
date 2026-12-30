import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSameAst, binary, call, column, expression, expressionData, integer, star, string } from './helpers.ts';

test('literals: strings with their parts and escapes, numbers, bit strings, blobs and parameters', () => {
	assert.deepEqual(expressionData("'a''b'\n'c'"), string("a'bc"));
	assert.deepEqual(expressionData("E'a\\tb\\x41'"), string('a\tbA'));
	assert.deepEqual(expressionData('$tag$x$$y$tag$'), string('x$$y'));
	assert.deepEqual(expressionData('1_000'), integer(1000));
	assert.deepEqual(expressionData('9223372036854775808'), { kind: 'numericLiteral', value: '9223372036854775808' });
	assert.deepEqual(expressionData('- 1.5'), { kind: 'numericLiteral', value: '-1.5' });
	assert.deepEqual(expressionData('-(5)'), integer(-5));
	assert.deepEqual(expressionData("B'101'"), { kind: 'bitStringLiteral', value: '101' });
	assert.deepEqual(expressionData("X'1F'"), { kind: 'hexStringLiteral', value: '1F' });
	assert.deepEqual(expressionData('#2'), { kind: 'positionalReference', index: 2 });
	const parameters = expression('[?, ?, $5]');
	assert.deepEqual(
		parameters.kind === 'listLiteral' && parameters.items.map((item) => item.kind === 'parameter' && item.number),
		[1, 2, 5],
	);
	assert.deepEqual(expressionData('$name'), { kind: 'parameter', number: 1, name: 'name' });
});

test('names keep the spelling of the source without their quotes', () => {
	assert.deepEqual(expressionData('"My Col"'), column('My Col'));
	assert.deepEqual(expressionData('`a``b`'), column('a`b'));
	assert.deepEqual(expressionData('Name'), column('Name'));
	assert.deepEqual(expressionData('s.T.c'), column('s', 'T', 'c'));
});

test('operators: == is =, != is <>, and the other operators keep their text', () => {
	assertSameAst(['SELECT a = b', 'SELECT a == b']);
	assertSameAst(['SELECT a <> b', 'SELECT a != b']);
	assert.deepEqual(expressionData('a // b'), binary('//', column('a'), column('b')));
	assert.deepEqual(expressionData('a ** b'), binary('**', column('a'), column('b')));
	assert.deepEqual(expressionData('a ~~ b'), binary('~~', column('a'), column('b')));
	assert.deepEqual(expressionData('3!'), { kind: 'postfixExpression', operator: ['!'], operand: integer(3) });
	assert.deepEqual(expressionData('a NOT GLOB b'), {
		kind: 'patternMatch',
		operator: 'glob',
		expression: column('a'),
		pattern: column('b'),
		escape: null,
		isNegated: true,
	});
	assert.deepEqual(expressionData('a ILIKE b'), {
		kind: 'like',
		expression: column('a'),
		pattern: column('b'),
		escape: null,
		isNegated: false,
		isCaseInsensitive: true,
	});
	assert.deepEqual(expressionData('a OPERATOR(main.+) b'), {
		...binary('+', column('a'), column('b')),
		operator: ['main', '+'],
	});
});

test('lambdas: the keyword form and the arrow, which groups as DuckDB 2.0 groups it', () => {
	assert.deepEqual(expressionData('lambda x, y: x + y'), {
		kind: 'lambda',
		parameters: ['x', 'y'],
		body: binary('+', column('x'), column('y')),
	});
	assert.deepEqual(expressionData('x -> x + 1'), binary('->', column('x'), binary('+', column('x'), integer(1))));
	assert.deepEqual(expressionData('a = b -> c'), binary('=', column('a'), binary('->', column('b'), column('c'))));
	assert.deepEqual(
		expressionData("j -> 'a' ->> 'b' = 'x'"),
		binary('=', binary('->>', binary('->', column('j'), string('a')), string('b')), string('x')),
	);
	const grouped = expression('a OR b -> c');
	assert.equal(grouped.kind === 'or' && grouped.end, 'SELECT a OR b -> c'.length);
});

test('lists, structs, maps, comprehensions, subscripts, slices and fields', () => {
	assert.deepEqual(expressionData('[1, 2]'), { kind: 'listLiteral', items: [integer(1), integer(2)] });
	assert.deepEqual(expressionData('ARRAY[1]'), { kind: 'arrayConstructor', elements: [integer(1)] });
	assert.deepEqual(expressionData("{'a': 1, b: 2}"), {
		kind: 'structLiteral',
		fields: [{ kind: 'structField', name: 'a', value: integer(1) }, {
			kind: 'structField',
			name: 'b',
			value: integer(2),
		}],
	});
	assert.deepEqual(expressionData("MAP {1: 'x'}"), {
		kind: 'mapLiteral',
		entries: [{ kind: 'mapEntry', key: integer(1), value: string('x') }],
	});
	assert.deepEqual(expressionData('[x FOR x IN l IF x > 1]'), {
		kind: 'listComprehension',
		expression: column('x'),
		variables: ['x'],
		list: column('l'),
		condition: binary('>', column('x'), integer(1)),
	});
	assert.deepEqual(expressionData('l[1]'), { kind: 'subscript', expression: column('l'), index: integer(1) });
	assert.deepEqual(expressionData('l[1:2:3]'), {
		kind: 'slice',
		expression: column('l'),
		lower: integer(1),
		upper: integer(2),
		step: integer(3),
	});
	assert.deepEqual(expressionData('l[:-:2]'), {
		kind: 'slice',
		expression: column('l'),
		lower: null,
		upper: null,
		step: integer(2),
	});
	assert.deepEqual(expressionData('(s).f'), { kind: 'fieldAccess', expression: column('s'), field: 'f' });
	assert.deepEqual(expressionData('l[1].f'), {
		kind: 'fieldAccess',
		expression: { kind: 'subscript', expression: column('l'), index: integer(1) },
		field: 'f',
	});
});

test('method calls: on an expression the expression is the first argument, and on a name the name can be a schema', () => {
	assert.deepEqual(expressionData('(1).add(2)'), call(['add'], [integer(1), integer(2)]));
	assert.deepEqual(expressionData('a.upper()'), call(['a', 'upper'], []));
	assert.deepEqual(
		expressionData('a.b[1].c(2)'),
		call(['c'], [{ kind: 'subscript', expression: column('a', 'b'), index: integer(1) }, integer(2)]),
	);
});

test('calls: named arguments, count(*), DISTINCT, ORDER BY, FILTER, IGNORE NULLS, WITHIN GROUP and EXPORT_STATE', () => {
	assert.deepEqual(
		expressionData('f(x := 1, y => 2)'),
		call(['f'], [{ kind: 'namedArgument', name: 'x', value: integer(1) }, {
			kind: 'namedArgument',
			name: 'y',
			value: integer(2),
		}]),
	);
	assert.deepEqual(expressionData('count(*)'), call(['count'], [], { hasStar: true }));
	const aggregate = expression('sum(DISTINCT a ORDER BY b) FILTER (WHERE c) EXPORT_STATE');
	assert.ok(
		aggregate.kind === 'functionCall' && aggregate.isDistinct && aggregate.orderBy.length === 1
			&& aggregate.filter !== null && aggregate.isExportState,
	);
	const window = expression('first(x IGNORE NULLS) OVER (PARTITION BY a ORDER BY b ROWS 1 PRECEDING)');
	assert.ok(
		window.kind === 'functionCall' && window.nullTreatment === 'ignoreNulls'
			&& window.over?.kind === 'windowSpecification' && window.over.frame?.endBound.boundType === 'currentRow',
	);
	const percentile = expression('percentile_cont(0.5) WITHIN GROUP (ORDER BY x)');
	assert.ok(percentile.kind === 'functionCall' && percentile.withinGroup.length === 1);
});

test('the forms of the SQL standard are calls of the DuckDB functions', () => {
	assert.deepEqual(expressionData('EXTRACT(year FROM d)'), call(['date_part'], [string('year'), column('d')]));
	assert.deepEqual(expressionData('POSITION(a IN b)'), call(['position'], [column('b'), column('a')]));
	assert.deepEqual(
		expressionData('SUBSTRING(a FROM 2 FOR 3)'),
		call(['substring'], [column('a'), integer(2), integer(3)]),
	);
	assert.deepEqual(expressionData("TRIM(LEADING 'x' FROM y)"), call(['ltrim'], [column('y'), string('x')]));
	assert.deepEqual(expressionData('NULLIF(a, b)'), call(['nullif'], [column('a'), column('b')]));
	assert.deepEqual(expressionData('COALESCE(a, b)'), { kind: 'coalesce', arguments: [column('a'), column('b')] });
});

test('star modifiers and COLUMNS', () => {
	assert.deepEqual(
		expressionData('* EXCLUDE (a, t.b) REPLACE (c + 1 AS c) RENAME (d AS e)'),
		star({
			exclude: [['a'], ['t', 'b']],
			replace: [{ kind: 'starReplace', expression: binary('+', column('c'), integer(1)), name: 'c' }],
			rename: [{ kind: 'starRename', column: ['d'], name: 'e' }],
		}),
	);
	assertSameAst(['SELECT * EXCLUDE (a) FROM t', 'SELECT * EXCEPT (a) FROM t']);
	assert.deepEqual(expressionData("COLUMNS('a.*')"), { kind: 'columns', expression: string('a.*') });
	assert.deepEqual(expressionData('*COLUMNS(*)'), {
		kind: 'unpack',
		expression: { kind: 'columns', expression: star() },
	});
});

test('casts and types: keyword types have the names of DuckDB, and arrays are lists or arrays of a size', () => {
	const type = (text: string) => {
		const cast = expression(`x::${text}`);
		return cast.kind === 'cast'
			? JSON.parse(
				JSON.stringify(cast.type, (key, value: unknown) => (key === 'start' || key === 'end' ? undefined : value)),
			)
			: null;
	};
	assert.deepEqual(type('int'), { kind: 'typeName', name: ['INTEGER'], modifiers: [] });
	assert.deepEqual(type('double precision'), { kind: 'typeName', name: ['DOUBLE'], modifiers: [] });
	assert.deepEqual(type('varchar(3)'), { kind: 'typeName', name: ['VARCHAR'], modifiers: [integer(3)] });
	assert.deepEqual(type('timestamp with time zone'), {
		kind: 'typeName',
		name: ['TIMESTAMP WITH TIME ZONE'],
		modifiers: [],
	});
	assert.deepEqual(type('int4'), { kind: 'typeName', name: ['int4'], modifiers: [] });
	assert.deepEqual(type('main.text'), { kind: 'typeName', name: ['main', 'text'], modifiers: [] });
	assert.deepEqual(type('int[]'), {
		kind: 'listType',
		elementType: { kind: 'typeName', name: ['INTEGER'], modifiers: [] },
	});
	assert.deepEqual(type('int[3]'), {
		kind: 'arrayType',
		elementType: { kind: 'typeName', name: ['INTEGER'], modifiers: [] },
		size: integer(3),
	});
	assert.deepEqual(type('struct(a int)'), {
		kind: 'structType',
		fields: [{ kind: 'typeField', name: 'a', type: { kind: 'typeName', name: ['INTEGER'], modifiers: [] } }],
	});
	assert.deepEqual(type('map(int, varchar)'), {
		kind: 'mapType',
		types: [{ kind: 'typeName', name: ['INTEGER'], modifiers: [] }, {
			kind: 'typeName',
			name: ['VARCHAR'],
			modifiers: [],
		}],
	});
	assertSameAst(['SELECT CAST(x AS int)', 'SELECT x::integer']);
	const tryCast = expression('TRY_CAST(x AS int)');
	assert.ok(tryCast.kind === 'cast' && tryCast.isTry);
	assert.deepEqual(expressionData('INTERVAL 3 DAYS'), { kind: 'interval', value: integer(3), unit: 'day' });
	assert.deepEqual(expressionData("INTERVAL '1' YEAR TO MONTH"), {
		kind: 'interval',
		value: string('1'),
		unit: 'yearToMonth',
	});
});

test('IN, ANY and ALL', () => {
	assert.equal(expression('a IN (1, 2)').kind, 'inList');
	assert.equal(expression('a IN l').kind, 'inExpression');
	const any = expression('a = ANY (SELECT 1)');
	assert.ok(any.kind === 'quantifiedComparison' && any.quantifier === 'any' && any.query !== null);
	const all = expression("a NOT LIKE ALL (['x'])");
	assert.ok(
		all.kind === 'quantifiedComparison' && all.quantifier === 'all' && all.operator[0] === '!~~' && all.list !== null,
	);
});
