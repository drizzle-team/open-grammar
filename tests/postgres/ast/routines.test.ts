import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSameAst, ast, binary, column, integer, select, statementData, string, target, type } from './helpers.ts';

const int4 = type(['int4']);
const text = type(['text']);

function parameter(fields: Record<string, unknown>) {
	return { kind: 'functionParameter', name: null, mode: null, type: int4, defaultValue: null, ...fields };
}

const signature = (name: string[], parameters: unknown[] | null) => ({ kind: 'functionSignature', name, parameters });

const functionOptions = (fields: Record<string, unknown>) => ({
	isStrict: null,
	volatility: null,
	security: null,
	isLeakproof: null,
	cost: null,
	rows: null,
	support: null,
	parallel: null,
	settings: [],
	...fields,
});

function createFunction(fields: Record<string, unknown>) {
	return {
		kind: 'createFunction',
		isProcedure: false,
		hasOrReplace: false,
		name: ['f'],
		parameters: [],
		returns: null,
		language: null,
		transforms: [],
		isWindow: false,
		definition: null,
		body: null,
		...functionOptions(fields),
	};
}

test('CREATE FUNCTION with parameters, a return type and every option', () => {
	const sql =
		"CREATE OR REPLACE FUNCTION s.f(IN a int, b text DEFAULT 'x', OUT c int, INOUT d int, VARIADIC e int[] = '{}', s.t%TYPE) RETURNS SETOF int "
		+ 'LANGUAGE sql IMMUTABLE STRICT SECURITY DEFINER NOT LEAKPROOF '
		+ 'COST 10 ROWS 2.5 SUPPORT s.sup PARALLEL SAFE SET search_path = a, b SET work_mem FROM CURRENT RESET ALL RESET x '
		+ "TRANSFORM FOR TYPE int, FOR TYPE text WINDOW AS 'obj', 'link'";
	assert.deepStrictEqual(
		statementData(sql),
		createFunction({
			hasOrReplace: true,
			name: ['s', 'f'],
			parameters: [
				parameter({ name: 'a', mode: 'in' }),
				parameter({ name: 'b', type: text, defaultValue: string('x') }),
				parameter({ name: 'c', mode: 'out' }),
				parameter({ name: 'd', mode: 'inOut' }),
				parameter({
					name: 'e',
					mode: 'variadic',
					type: type(['int4'], { arrayBounds: [null] }),
					defaultValue: string('{}'),
				}),
				parameter({ type: type(['s', 't'], { isColumnTypeReference: true }) }),
			],
			returns: type(['int4'], { isSetOf: true }),
			language: 'sql',
			volatility: 'immutable',
			isStrict: true,
			security: 'definer',
			isLeakproof: false,
			cost: integer(10),
			rows: { kind: 'numericLiteral', value: '2.5' },
			support: ['s', 'sup'],
			parallel: 'safe',
			settings: [
				{ kind: 'setValue', name: ['search_path'], values: [string('a'), string('b')] },
				{ kind: 'setFromCurrent', name: ['work_mem'] },
				{ kind: 'resetAllSettings' },
				{ kind: 'resetSetting', name: ['x'] },
			],
			transforms: [int4, text],
			isWindow: true,
			definition: { kind: 'functionDefinition', definition: 'obj', linkSymbol: 'link' },
		}),
	);
});

test('the parameter modes and names in both orders', () => {
	const parameters = (sql: string): unknown =>
		(statementData(`DROP FUNCTION f(${sql})`) as { functions: { parameters: unknown }[] }).functions[0].parameters;
	assert.deepStrictEqual(parameters('a OUT int, IN OUT int, IN int, int'), [
		parameter({ name: 'a', mode: 'out' }),
		parameter({ mode: 'inOut' }),
		parameter({ mode: 'in' }),
		parameter({}),
	]);
	assertSameAst(['DROP FUNCTION f(IN OUT a int)', 'DROP FUNCTION f(INOUT a int)', 'DROP FUNCTION f(a INOUT int)']);
	assertSameAst([
		'CREATE FUNCTION f(a int = 1) RETURNS int AS $$x$$',
		'CREATE FUNCTION f(a int DEFAULT 1) RETURNS int AS $$x$$',
	]);
});

test('RETURNS TABLE and the SQL-standard bodies', () => {
	assert.deepStrictEqual(
		statementData('CREATE FUNCTION f(a int) RETURNS TABLE (b int, c text) LANGUAGE sql RETURN a + 1'),
		createFunction({
			parameters: [parameter({ name: 'a' })],
			returns: {
				kind: 'returnsTable',
				columns: [parameter({ name: 'b', mode: 'table' }), parameter({ name: 'c', mode: 'table', type: text })],
			},
			language: 'sql',
			body: { kind: 'functionReturn', value: binary('+', column('a'), integer(1)) },
		}),
	);
	assert.deepStrictEqual(
		statementData('CREATE PROCEDURE p() BEGIN ATOMIC SELECT 1; ; RETURN 2; END'),
		createFunction({
			isProcedure: true,
			name: ['p'],
			body: {
				kind: 'atomicBlock',
				statements: [select({ targets: [target(integer(1))] }), { kind: 'functionReturn', value: integer(2) }],
			},
		}),
	);
	assert.deepStrictEqual((statementData('CREATE PROCEDURE p() BEGIN ATOMIC END') as { body: unknown }).body, {
		kind: 'atomicBlock',
		statements: [],
	});
	assert.deepStrictEqual((statementData("CREATE PROCEDURE p() AS 'x'") as { body: unknown }).body, null);
	assert.deepStrictEqual(
		statementData("CREATE FUNCTION f(OUT a int) LANGUAGE sql AS 'select 1'"),
		createFunction({
			parameters: [parameter({ name: 'a', mode: 'out' })],
			language: 'sql',
			definition: { kind: 'functionDefinition', definition: 'select 1', linkSymbol: null },
		}),
	);
	assert.deepStrictEqual(
		(statementData("CREATE FUNCTION f() RETURNS SETOF t.c%TYPE AS 'x'") as { returns: unknown }).returns,
		type(['t', 'c'], { isSetOf: true, isColumnTypeReference: true }),
	);
});

test('one form for the spellings and the order of function options', () => {
	const options = (sql: string): unknown => statementData(`CREATE FUNCTION f() RETURNS int ${sql}`);
	assertSameAst(['STRICT', 'RETURNS NULL ON NULL INPUT'], options);
	assertSameAst(['SECURITY DEFINER', 'EXTERNAL SECURITY DEFINER'], options);
	assertSameAst(['SECURITY INVOKER', 'EXTERNAL SECURITY INVOKER'], options);
	assertSameAst(['LANGUAGE plpgsql', "LANGUAGE 'plpgsql'"], options);
	assertSameAst(["AS 'x'", 'AS $$x$$'], options);
	assertSameAst(["STABLE LANGUAGE sql AS 'x' COST 1", "AS 'x' COST 1 LANGUAGE sql STABLE"], options);
	assert.strictEqual(
		(statementData('ALTER FUNCTION f() CALLED ON NULL INPUT') as { isStrict: unknown }).isStrict,
		false,
	);
});

test('a repeated function option has no AST', () => {
	for (
		const [options, words] of [
			['LANGUAGE sql LANGUAGE sql', 'LANGUAGE'],
			["AS 'x' AS 'y'", 'AS'],
			['TRANSFORM FOR TYPE int TRANSFORM FOR TYPE text', 'TRANSFORM'],
			['WINDOW WINDOW', 'WINDOW'],
			['STRICT CALLED ON NULL INPUT', 'STRICT'],
			['IMMUTABLE STABLE', 'the volatility'],
			['SECURITY DEFINER SECURITY INVOKER', 'SECURITY'],
			['LEAKPROOF NOT LEAKPROOF', 'LEAKPROOF'],
			['COST 1 COST 2', 'COST'],
			['ROWS 1 ROWS 2', 'ROWS'],
			['SUPPORT a SUPPORT b', 'SUPPORT'],
			['PARALLEL safe PARALLEL unsafe', 'PARALLEL'],
		]
	) {
		assert.throws(() => ast(`CREATE FUNCTION f() RETURNS int ${options}`), {
			name: 'AstBuildError',
			message: `The statement repeats ${words}, which the server rejects, so it has no AST.`,
		});
	}
	assert.throws(() => ast('ALTER FUNCTION f() STABLE VOLATILE'), { name: 'AstBuildError' });
});

test('ALTER FUNCTION, PROCEDURE and ROUTINE', () => {
	assert.deepStrictEqual(statementData('ALTER PROCEDURE p(int) SECURITY DEFINER RESET ALL RESTRICT'), {
		kind: 'alterFunction',
		objectType: 'procedure',
		function: signature(['p'], [parameter({})]),
		...functionOptions({ security: 'definer', settings: [{ kind: 'resetAllSettings' }] }),
	});
	assert.equal((statementData('ALTER ROUTINE r IMMUTABLE') as { objectType: string }).objectType, 'routine');
	assertSameAst(['ALTER FUNCTION f() STRICT RESTRICT', 'ALTER FUNCTION f() STRICT']);
});

test('function signatures with and without argument lists', () => {
	assert.deepStrictEqual(statementData('DROP FUNCTION IF EXISTS s.f(int), g(), h, s.k, left CASCADE'), {
		kind: 'dropFunction',
		objectType: 'function',
		hasIfExists: true,
		functions: [
			signature(['s', 'f'], [parameter({})]),
			signature(['g'], []),
			signature(['h'], null),
			signature(['s', 'k'], null),
			signature(['left'], null),
		],
		behavior: 'cascade',
	});
	assertSameAst(['DROP PROCEDURE p', 'DROP PROCEDURE p RESTRICT']);
	assert.equal((statementData('DROP ROUTINE r') as { objectType: string }).objectType, 'routine');
	assert.deepStrictEqual(statementData('DROP PROCEDURE IF EXISTS p(int)'), {
		kind: 'dropFunction',
		objectType: 'procedure',
		hasIfExists: true,
		functions: [signature(['p'], [parameter({})])],
		behavior: 'restrict',
	});
	assert.equal((statementData('DROP ROUTINE IF EXISTS r') as { hasIfExists: boolean }).hasIfExists, true);
});

test('aggregate signatures, also of ordered-set aggregates', () => {
	const aggregate = (name: string[], parameters: unknown[], orderedParameters: unknown[] = []) => ({
		kind: 'aggregateSignature',
		name,
		parameters,
		orderedParameters,
	});
	assert.deepStrictEqual(
		statementData('DROP AGGREGATE IF EXISTS a(*), s.b(int, text), c(ORDER BY int), d(text ORDER BY VARIADIC "any")'),
		{
			kind: 'dropAggregate',
			hasIfExists: true,
			aggregates: [
				aggregate(['a'], []),
				aggregate(['s', 'b'], [parameter({}), parameter({ type: text })]),
				aggregate(['c'], [], [parameter({})]),
				aggregate(['d'], [parameter({ type: text })], [parameter({ mode: 'variadic', type: type(['any']) })]),
			],
			behavior: 'restrict',
		},
	);
	assert.deepStrictEqual(statementData('DROP AGGREGATE a(int) CASCADE'), {
		kind: 'dropAggregate',
		hasIfExists: false,
		aggregates: [aggregate(['a'], [parameter({})])],
		behavior: 'cascade',
	});
});

test('operator signatures with NONE', () => {
	const operator = (name: string[], leftType: unknown, rightType: unknown) => ({
		kind: 'operatorSignature',
		name,
		leftType,
		rightType,
	});
	assert.deepStrictEqual(
		statementData('DROP OPERATOR IF EXISTS + (int, int), a.b.- (NONE, int), ! (int, NONE) CASCADE'),
		{
			kind: 'dropOperator',
			hasIfExists: true,
			operators: [operator(['+'], int4, int4), operator(['a', 'b', '-'], null, int4), operator(['!'], int4, null)],
			behavior: 'cascade',
		},
	);
	assert.deepStrictEqual(statementData('DROP OPERATOR = (text, text)'), {
		kind: 'dropOperator',
		hasIfExists: false,
		operators: [operator(['='], text, text)],
		behavior: 'restrict',
	});
});

test('positions of function nodes', () => {
	const sql = 'CREATE FUNCTION f(a int DEFAULT 1) RETURNS int STRICT AS $$x$$ RETURN a';
	const statement = ast(sql) as unknown as {
		parameters: { start: number; end: number }[];
		definition: { start: number; end: number };
		body: { start: number; end: number };
	};
	assert.equal(sql.slice(statement.parameters[0].start, statement.parameters[0].end), 'a int DEFAULT 1');
	assert.equal(sql.slice(statement.definition.start, statement.definition.end), 'AS $$x$$');
	assert.equal(sql.slice(statement.body.start, statement.body.end), 'RETURN a');
});
