import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	alias,
	assertSameAst,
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
const input = (expression: unknown, format: unknown = null) => ({ kind: 'jsonInput', expression, format });
const jsonFormat = (encoding: string | null = null) => ({ kind: 'jsonFormat', encoding });
const returning = (name: string, format: unknown = null) => ({ kind: 'jsonReturning', type: type([name]), format });
const behavior = (kind: string, expression: unknown = null) => ({ kind: 'jsonBehavior', behavior: kind, expression });

test('JSON_OBJECT', () => {
	assert.deepStrictEqual(
		expressionData(
			"JSON_OBJECT('k' VALUE a FORMAT JSON ENCODING UTF8 ABSENT ON NULL WITH UNIQUE KEYS RETURNING jsonb)",
		),
		{
			kind: 'jsonObject',
			entries: [{ kind: 'jsonKeyValue', key: string('k'), value: input(a, jsonFormat('utf8')) }],
			isAbsentOnNull: true,
			hasUniqueKeys: true,
			returning: returning('jsonb'),
		},
	);
	assertSameAst(["JSON_OBJECT('k' VALUE a)", "JSON_OBJECT('k' : a NULL ON NULL WITHOUT UNIQUE KEYS)"], expressionData);
	assert.deepStrictEqual(expressionData('JSON_OBJECT()'), {
		kind: 'jsonObject',
		entries: [],
		isAbsentOnNull: false,
		hasUniqueKeys: false,
		returning: null,
	});
	assert.deepStrictEqual(
		expressionData("JSON_OBJECT('a', 1)"),
		call(['pg_catalog', 'json_object'], [string('a'), integer(1)]),
	);
});

test('JSON_ARRAY with values and with a query', () => {
	assert.deepStrictEqual(expressionData('JSON_ARRAY(a, b NULL ON NULL)'), {
		kind: 'jsonArray',
		elements: [input(a), input(b)],
		isAbsentOnNull: false,
		returning: null,
	});
	assertSameAst(['JSON_ARRAY(a)', 'JSON_ARRAY(a ABSENT ON NULL)'], expressionData);
	assert.deepStrictEqual(expressionData('JSON_ARRAY(SELECT 1 RETURNING json)'), {
		kind: 'jsonArrayQuery',
		query: select({ targets: [target(integer(1))] }),
		format: null,
		returning: returning('json'),
	});
});

test('JSON, JSON_SCALAR and JSON_SERIALIZE', () => {
	assert.deepStrictEqual(expressionData('JSON(a WITH UNIQUE)'), {
		kind: 'jsonParse',
		input: input(a),
		hasUniqueKeys: true,
	});
	assert.deepStrictEqual(expressionData('JSON_SCALAR(a)'), { kind: 'jsonScalar', expression: a });
	assert.deepStrictEqual(expressionData('JSON_SERIALIZE(a RETURNING bytea FORMAT JSON)'), {
		kind: 'jsonSerialize',
		input: input(a),
		returning: returning('bytea', jsonFormat()),
	});
});

test('JSON_QUERY, JSON_VALUE and JSON_EXISTS', () => {
	assert.deepStrictEqual(
		expressionData(
			"JSON_QUERY(a, '$.x' PASSING b AS v RETURNING text WITH CONDITIONAL WRAPPER OMIT QUOTES EMPTY ON EMPTY DEFAULT 1 ON ERROR)",
		),
		{
			kind: 'jsonQuery',
			context: input(a),
			path: string('$.x'),
			passing: [{ kind: 'jsonArgument', value: input(b), name: 'v' }],
			returning: returning('text'),
			wrapper: 'conditional',
			quotes: 'omit',
			onEmpty: behavior('emptyArray'),
			onError: behavior('default', integer(1)),
		},
	);
	const clauses = (sql: string) => {
		const query = expressionData(sql) as { wrapper: unknown; quotes: unknown };
		return [query.wrapper, query.quotes];
	};
	assert.deepStrictEqual(clauses("JSON_QUERY(a, '$')"), [null, null]);
	assert.deepStrictEqual(clauses("JSON_QUERY(a, '$' WITHOUT ARRAY WRAPPER KEEP QUOTES ON SCALAR STRING)"), [
		'none',
		'keep',
	]);
	assertSameAst(
		["JSON_QUERY(a, '$' WITH WRAPPER)", "JSON_QUERY(a, '$' WITH UNCONDITIONAL ARRAY WRAPPER)"],
		expressionData,
	);
	assert.deepStrictEqual(expressionData("JSON_VALUE(a, '$' RETURNING int NULL ON EMPTY)"), {
		kind: 'jsonValue',
		context: input(a),
		path: string('$'),
		passing: [],
		returning: returning('int4'),
		onEmpty: behavior('null'),
		onError: null,
	});
	assert.deepStrictEqual(expressionData("JSON_EXISTS(a FORMAT JSON, '$' TRUE ON ERROR)"), {
		kind: 'jsonExists',
		context: input(a, jsonFormat()),
		path: string('$'),
		passing: [],
		onError: behavior('true'),
	});
});

test('JSON aggregates', () => {
	assert.deepStrictEqual(expressionData('JSON_OBJECTAGG(a : b ABSENT ON NULL) FILTER (WHERE a) OVER w'), {
		kind: 'jsonObjectAggregate',
		entry: { kind: 'jsonKeyValue', key: a, value: input(b) },
		isAbsentOnNull: true,
		hasUniqueKeys: false,
		returning: null,
		filter: a,
		over: { kind: 'windowReference', name: 'w' },
	});
	assert.deepStrictEqual(expressionData('JSON_ARRAYAGG(a ORDER BY b NULL ON NULL)'), {
		kind: 'jsonArrayAggregate',
		element: input(a),
		orderBy: [{ kind: 'sortItem', expression: b, direction: 'asc', usingOperator: null, nulls: null }],
		isAbsentOnNull: false,
		returning: null,
		filter: null,
		over: null,
	});
});

test('JSON_TABLE in FROM', () => {
	const sql =
		"SELECT * FROM JSON_TABLE(a, '$[*]' AS p PASSING 1 AS x COLUMNS (n FOR ORDINALITY, v int PATH '$.v' NULL ON ERROR, j jsonb FORMAT JSON WITH WRAPPER, e bool EXISTS, NESTED PATH '$.c' AS q COLUMNS (c text)) ERROR ON ERROR) AS jt";
	const statement = statementData(sql) as { from: unknown[] };
	assert.deepStrictEqual(statement.from[0], {
		kind: 'jsonTable',
		context: input(a),
		path: string('$[*]'),
		pathName: 'p',
		passing: [{ kind: 'jsonArgument', value: input(integer(1)), name: 'x' }],
		columns: [
			{ kind: 'ordinalityColumn', name: 'n' },
			{
				kind: 'jsonTableValueColumn',
				name: 'v',
				type: type(['int4']),
				format: null,
				path: '$.v',
				wrapper: null,
				quotes: null,
				onEmpty: null,
				onError: behavior('null'),
			},
			{
				kind: 'jsonTableValueColumn',
				name: 'j',
				type: type(['jsonb']),
				format: jsonFormat(),
				path: null,
				wrapper: 'unconditional',
				quotes: null,
				onEmpty: null,
				onError: null,
			},
			{ kind: 'jsonTableExistsColumn', name: 'e', type: type(['bool']), path: null, onError: null },
			{
				kind: 'jsonTableNestedColumns',
				path: '$.c',
				pathName: 'q',
				columns: [{
					kind: 'jsonTableValueColumn',
					name: 'c',
					type: type(['text']),
					format: null,
					path: null,
					wrapper: null,
					quotes: null,
					onEmpty: null,
					onError: null,
				}],
			},
		],
		onError: behavior('error'),
		isLateral: false,
		alias: alias('jt'),
	});
});
