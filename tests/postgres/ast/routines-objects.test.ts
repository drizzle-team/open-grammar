import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSameAst, ast, integer, statementData, string, type } from './helpers.ts';

const int4 = type(['int4']);
const text = type(['text']);
const option = (name: string, value: unknown) => ({ kind: 'definitionElement', namespace: null, name, value });
const parameter = (fields: Record<string, unknown> = {}) => ({
	kind: 'functionParameter',
	name: null,
	mode: null,
	type: int4,
	defaultValue: null,
	...fields,
});
const signature = (name: string[], parameters: unknown[] | null) => ({ kind: 'functionSignature', name, parameters });
const operatorClass = (name: string[], accessMethod: string) => ({
	kind: 'operatorClassReference',
	name,
	accessMethod,
});

test('ALTER OPERATOR SET options', () => {
	assert.deepStrictEqual(
		statementData(
			"ALTER OPERATOR = (int, int) SET (restrict = eqsel, join = NONE, hashes, commutator = ===, negator = OPERATOR(s.<>), a = 1, b = select, c = 'x')",
		),
		{
			kind: 'alterOperator',
			operator: { kind: 'operatorSignature', name: ['='], leftType: int4, rightType: int4 },
			options: [
				option('restrict', type(['eqsel'])),
				option('join', null),
				option('hashes', null),
				option('commutator', { kind: 'operatorArgument', operator: ['==='] }),
				option('negator', { kind: 'operatorArgument', operator: ['s', '<>'] }),
				option('a', integer(1)),
				option('b', { kind: 'keywordArgument', keyword: 'select' }),
				option('c', string('x')),
			],
		},
	);
});

test('CREATE OPERATOR CLASS with every item form', () => {
	const operator = (number: number, name: string[], operandTypes: unknown, orderFamily: unknown = null) => ({
		kind: 'operatorClassOperator',
		number,
		operator: name,
		operandTypes,
		orderFamily,
	});
	assert.deepStrictEqual(
		statementData(
			'CREATE OPERATOR CLASS s.c DEFAULT FOR TYPE int USING btree FAMILY s.f AS OPERATOR 1 <, OPERATOR 2 pg_catalog.< (int, int) FOR SEARCH, '
				+ 'OPERATOR 3 <-> (int, NONE) FOR ORDER BY s.o, FUNCTION 1 f(int), FUNCTION 2 (int, text) g, STORAGE text',
		),
		{
			kind: 'createOperatorClass',
			name: ['s', 'c'],
			isDefault: true,
			type: int4,
			accessMethod: 'btree',
			family: ['s', 'f'],
			items: [
				operator(1, ['<'], null),
				operator(2, ['pg_catalog', '<'], [int4, int4]),
				operator(3, ['<->'], [int4, null], ['s', 'o']),
				{ kind: 'operatorClassFunction', number: 1, operandTypes: [], function: signature(['f'], [parameter()]) },
				{ kind: 'operatorClassFunction', number: 2, operandTypes: [int4, text], function: signature(['g'], null) },
				{ kind: 'operatorClassStorage', type: text },
			],
		},
	);
	const plain = statementData('CREATE OPERATOR CLASS c FOR TYPE int USING hash AS STORAGE int') as {
		isDefault: boolean;
		family: unknown;
	};
	assert.equal(plain.isDefault, false);
	assert.equal(plain.family, null);
	assertSameAst([
		'CREATE OPERATOR CLASS c FOR TYPE int USING btree AS OPERATOR 1 < FOR SEARCH',
		'CREATE OPERATOR CLASS c FOR TYPE int USING btree AS OPERATOR 1 <',
	]);
});

test('CREATE, ALTER and DROP OPERATOR FAMILY and DROP OPERATOR CLASS', () => {
	assert.deepStrictEqual(statementData('CREATE OPERATOR FAMILY s.f USING btree'), {
		kind: 'createOperatorFamily',
		operatorFamily: operatorClass(['s', 'f'], 'btree'),
	});
	assert.deepStrictEqual(
		statementData(
			'ALTER OPERATOR FAMILY f USING btree ADD OPERATOR 1 < (int, text), FUNCTION 1 (int, text) cmp(int, text)',
		),
		{
			kind: 'alterOperatorFamilyAdd',
			operatorFamily: operatorClass(['f'], 'btree'),
			items: [
				{ kind: 'operatorClassOperator', number: 1, operator: ['<'], operandTypes: [int4, text], orderFamily: null },
				{
					kind: 'operatorClassFunction',
					number: 1,
					operandTypes: [int4, text],
					function: signature(['cmp'], [parameter(), parameter({ type: text })]),
				},
			],
		},
	);
	assert.deepStrictEqual(
		statementData('ALTER OPERATOR FAMILY f USING btree DROP OPERATOR 1 (int, text), FUNCTION 2 (int)'),
		{
			kind: 'alterOperatorFamilyDrop',
			operatorFamily: operatorClass(['f'], 'btree'),
			items: [
				{ kind: 'operatorFamilyDropItem', itemType: 'operator', number: 1, operandTypes: [int4, text] },
				{ kind: 'operatorFamilyDropItem', itemType: 'function', number: 2, operandTypes: [int4] },
			],
		},
	);
	assert.deepStrictEqual(statementData('DROP OPERATOR FAMILY IF EXISTS s.f USING btree CASCADE'), {
		kind: 'dropOperatorClass',
		isFamily: true,
		hasIfExists: true,
		operatorClass: operatorClass(['s', 'f'], 'btree'),
		behavior: 'cascade',
	});
	assert.equal(
		(statementData('DROP OPERATOR CLASS IF EXISTS c USING hash') as { hasIfExists: boolean }).hasIfExists,
		true,
	);
	assert.equal((statementData('DROP OPERATOR FAMILY f USING hash') as { isFamily: boolean }).isFamily, true);
	assert.deepStrictEqual(statementData('DROP OPERATOR CLASS c USING hash'), {
		kind: 'dropOperatorClass',
		isFamily: false,
		hasIfExists: false,
		operatorClass: operatorClass(['c'], 'hash'),
		behavior: 'restrict',
	});
	const sql = 'DROP OPERATOR CLASS c USING hash';
	const statement = ast(sql) as unknown as { operatorClass: { start: number; end: number } };
	assert.equal(sql.slice(statement.operatorClass.start, statement.operatorClass.end), 'c USING hash');
});

test('CREATE CAST with each method and context, and DROP CAST', () => {
	const cast = { kind: 'castReference', source: int4, target: text };
	assert.deepStrictEqual(statementData('CREATE CAST (int AS text) WITH FUNCTION f(int) AS IMPLICIT'), {
		kind: 'createCast',
		cast,
		method: 'function',
		function: signature(['f'], [parameter()]),
		context: 'implicit',
	});
	assert.deepStrictEqual(statementData('CREATE CAST (int AS text) WITHOUT FUNCTION AS ASSIGNMENT'), {
		kind: 'createCast',
		cast,
		method: 'binary',
		function: null,
		context: 'assignment',
	});
	assert.deepStrictEqual(statementData('CREATE CAST (int AS text) WITH INOUT'), {
		kind: 'createCast',
		cast,
		method: 'inOut',
		function: null,
		context: 'explicit',
	});
	assert.deepStrictEqual(statementData('DROP CAST IF EXISTS (int AS text) CASCADE'), {
		kind: 'dropCast',
		hasIfExists: true,
		cast,
		behavior: 'cascade',
	});
	const sql = 'DROP CAST (int AS text)';
	const statement = ast(sql) as unknown as { cast: { start: number; end: number } };
	assert.equal(sql.slice(statement.cast.start, statement.cast.end), 'int AS text');
});

test('CREATE TRANSFORM in both orders and DROP TRANSFORM', () => {
	const transform = { kind: 'transformReference', type: type(['hstore']), language: 'plpython3u' };
	const expected = {
		kind: 'createTransform',
		hasOrReplace: true,
		transform,
		fromSql: signature(['f'], [parameter({ type: type(['internal']) })]),
		toSql: signature(['g'], [parameter({ type: type(['internal']) })]),
	};
	assert.deepStrictEqual(
		statementData(
			'CREATE OR REPLACE TRANSFORM FOR hstore LANGUAGE plpython3u (FROM SQL WITH FUNCTION f(internal), TO SQL WITH FUNCTION g(internal))',
		),
		expected,
	);
	assertSameAst([
		'CREATE TRANSFORM FOR hstore LANGUAGE plpython3u (FROM SQL WITH FUNCTION f(internal), TO SQL WITH FUNCTION g(internal))',
		'CREATE TRANSFORM FOR hstore LANGUAGE plpython3u (TO SQL WITH FUNCTION g(internal), FROM SQL WITH FUNCTION f(internal))',
	]);
	const fromOnly = statementData('CREATE TRANSFORM FOR hstore LANGUAGE plpython3u (FROM SQL WITH FUNCTION f)') as {
		fromSql: unknown;
		toSql: unknown;
	};
	assert.deepStrictEqual([fromOnly.fromSql, fromOnly.toSql], [signature(['f'], null), null]);
	const toOnly = statementData('CREATE TRANSFORM FOR hstore LANGUAGE plpython3u (TO SQL WITH FUNCTION g)') as {
		fromSql: unknown;
		toSql: unknown;
	};
	assert.deepStrictEqual([toOnly.fromSql, toOnly.toSql], [null, signature(['g'], null)]);
	assert.deepStrictEqual(statementData('DROP TRANSFORM IF EXISTS FOR hstore LANGUAGE plpython3u CASCADE'), {
		kind: 'dropTransform',
		hasIfExists: true,
		transform,
		behavior: 'cascade',
	});
});

test('CREATE LANGUAGE, and its form without HANDLER as CREATE EXTENSION', () => {
	assert.deepStrictEqual(
		statementData('CREATE OR REPLACE TRUSTED PROCEDURAL LANGUAGE l HANDLER s.h INLINE i VALIDATOR v'),
		{
			kind: 'createLanguage',
			hasOrReplace: true,
			isTrusted: true,
			name: 'l',
			handler: ['s', 'h'],
			inlineHandler: ['i'],
			validator: ['v'],
		},
	);
	assertSameAst([
		'CREATE LANGUAGE l HANDLER h NO VALIDATOR',
		'CREATE LANGUAGE l HANDLER h',
		'CREATE PROCEDURAL LANGUAGE l HANDLER h',
	]);
	assert.equal((statementData('CREATE LANGUAGE l HANDLER h') as { validator: unknown }).validator, null);
	assertSameAst(['CREATE OR REPLACE TRUSTED LANGUAGE plpgsql', 'CREATE EXTENSION IF NOT EXISTS plpgsql']);
	assert.deepStrictEqual(statementData('CREATE LANGUAGE plpgsql'), {
		kind: 'createExtension',
		hasIfNotExists: false,
		name: 'plpgsql',
		schema: null,
		version: null,
		hasCascade: false,
	});
});

test('CREATE CONVERSION and CREATE ACCESS METHOD', () => {
	assert.deepStrictEqual(statementData("CREATE DEFAULT CONVERSION s.c FOR 'LATIN1' TO 'UTF8' FROM s.f"), {
		kind: 'createConversion',
		isDefault: true,
		name: ['s', 'c'],
		sourceEncoding: 'LATIN1',
		targetEncoding: 'UTF8',
		function: ['s', 'f'],
	});
	assert.equal((statementData("CREATE CONVERSION c FOR 'a' TO 'b' FROM f") as { isDefault: boolean }).isDefault, false);
	assert.deepStrictEqual(statementData('CREATE ACCESS METHOD m TYPE INDEX HANDLER s.h'), {
		kind: 'createAccessMethod',
		name: 'm',
		accessMethodType: 'index',
		handler: ['s', 'h'],
	});
	assert.equal(
		(statementData('CREATE ACCESS METHOD m TYPE TABLE HANDLER h') as { accessMethodType: string }).accessMethodType,
		'table',
	);
});

test('CREATE EXTENSION and ALTER EXTENSION UPDATE have the options as fields', () => {
	assert.deepStrictEqual(statementData("CREATE EXTENSION IF NOT EXISTS e WITH SCHEMA s VERSION '1.0' CASCADE"), {
		kind: 'createExtension',
		hasIfNotExists: true,
		name: 'e',
		schema: 's',
		version: '1.0',
		hasCascade: true,
	});
	assertSameAst(["CREATE EXTENSION e WITH VERSION '1'", "CREATE EXTENSION e VERSION '1'"]);
	assertSameAst(['CREATE EXTENSION e VERSION v1', "CREATE EXTENSION e VERSION 'v1'"]);
	assert.deepStrictEqual(statementData("ALTER EXTENSION e UPDATE TO '2.0'"), {
		kind: 'alterExtensionUpdate',
		name: 'e',
		version: '2.0',
	});
	assert.deepStrictEqual(statementData('ALTER EXTENSION e UPDATE'), {
		kind: 'alterExtensionUpdate',
		name: 'e',
		version: null,
	});
	assert.deepStrictEqual(statementData('CREATE EXTENSION e'), {
		kind: 'createExtension',
		hasIfNotExists: false,
		name: 'e',
		schema: null,
		version: null,
		hasCascade: false,
	});
	assertSameAst(['CREATE EXTENSION e CASCADE SCHEMA s', 'CREATE EXTENSION e SCHEMA s CASCADE']);
	for (
		const [sql, words] of [
			['CREATE EXTENSION e SCHEMA a SCHEMA b', 'SCHEMA'],
			["CREATE EXTENSION e VERSION '1' VERSION '2'", 'VERSION'],
			['CREATE EXTENSION e CASCADE CASCADE', 'CASCADE'],
			["ALTER EXTENSION e UPDATE TO '1' TO '2'", 'TO'],
		]
	) {
		assert.throws(() => ast(sql), {
			name: 'AstBuildError',
			message: `The statement repeats ${words}, which the server rejects, so it has no AST.`,
		});
	}
});

test('ALTER EXTENSION ADD and DROP for every object form', () => {
	const member = (sql: string): unknown => {
		const statement = statementData(`ALTER EXTENSION e ${sql}`) as { objectType: unknown; member: unknown };
		return [statement.objectType, statement.member];
	};
	assert.deepStrictEqual(statementData('ALTER EXTENSION e DROP TABLE s.t'), {
		kind: 'alterExtensionMembers',
		name: 'e',
		action: 'drop',
		objectType: 'table',
		member: { kind: 'objectName', name: ['s', 't'] },
	});
	assert.deepStrictEqual(member('ADD SCHEMA s'), ['schema', { kind: 'objectName', name: ['s'] }]);
	assert.deepStrictEqual(member('ADD TEXT SEARCH PARSER p'), ['textSearchParser', { kind: 'objectName', name: ['p'] }]);
	assert.deepStrictEqual(member('ADD AGGREGATE a(*)'), ['aggregate', {
		kind: 'aggregateSignature',
		name: ['a'],
		parameters: [],
		orderedParameters: [],
	}]);
	assert.deepStrictEqual(member('ADD CAST (int AS text)'), ['cast', {
		kind: 'castReference',
		source: int4,
		target: text,
	}]);
	assert.deepStrictEqual(member('ADD DOMAIN d'), ['domain', type(['d'])]);
	assert.deepStrictEqual(member('ADD TYPE t'), ['type', type(['t'])]);
	assert.deepStrictEqual(member('ADD FUNCTION f(int)'), ['function', signature(['f'], [parameter()])]);
	assert.deepStrictEqual(member('ADD PROCEDURE p'), ['procedure', signature(['p'], null)]);
	assert.deepStrictEqual(member('ADD ROUTINE r'), ['routine', signature(['r'], null)]);
	assert.deepStrictEqual(member('ADD OPERATOR + (int, int)'), ['operator', {
		kind: 'operatorSignature',
		name: ['+'],
		leftType: int4,
		rightType: int4,
	}]);
	assert.deepStrictEqual(member('ADD OPERATOR CLASS c USING btree'), ['operatorClass', operatorClass(['c'], 'btree')]);
	assert.deepStrictEqual(member('ADD OPERATOR FAMILY f USING hash'), ['operatorFamily', operatorClass(['f'], 'hash')]);
	assert.deepStrictEqual(member('ADD TRANSFORM FOR int LANGUAGE l'), ['transform', {
		kind: 'transformReference',
		type: int4,
		language: 'l',
	}]);
});

test('ALTER TEXT SEARCH DICTIONARY and CONFIGURATION', () => {
	assert.deepStrictEqual(statementData("ALTER TEXT SEARCH DICTIONARY s.d (stopwords = 'english', accept = 1)"), {
		kind: 'alterTextSearchDictionary',
		name: ['s', 'd'],
		options: [option('stopwords', string('english')), option('accept', integer(1))],
	});
	const configuration = (fields: Record<string, unknown>) => ({
		kind: 'alterTextSearchConfiguration',
		name: ['c'],
		tokenTypes: [],
		dictionaries: [],
		replacedDictionary: null,
		hasIfExists: false,
		...fields,
	});
	assert.deepStrictEqual(
		statementData('ALTER TEXT SEARCH CONFIGURATION c ADD MAPPING FOR word, asciiword WITH s.a, b'),
		configuration({ action: 'addMapping', tokenTypes: ['word', 'asciiword'], dictionaries: [['s', 'a'], ['b']] }),
	);
	assert.deepStrictEqual(
		statementData('ALTER TEXT SEARCH CONFIGURATION c ALTER MAPPING FOR word WITH a'),
		configuration({ action: 'alterMapping', tokenTypes: ['word'], dictionaries: [['a']] }),
	);
	assert.deepStrictEqual(
		statementData('ALTER TEXT SEARCH CONFIGURATION c ALTER MAPPING REPLACE a WITH b'),
		configuration({ action: 'replaceDictionary', dictionaries: [['b']], replacedDictionary: ['a'] }),
	);
	assert.deepStrictEqual(
		statementData('ALTER TEXT SEARCH CONFIGURATION c ALTER MAPPING FOR word REPLACE a WITH b'),
		configuration({
			action: 'replaceDictionary',
			tokenTypes: ['word'],
			dictionaries: [['b']],
			replacedDictionary: ['a'],
		}),
	);
	assertSameAst([
		'ALTER TEXT SEARCH CONFIGURATION c ALTER MAPPING FOR word WITH ordinality',
		'ALTER TEXT SEARCH CONFIGURATION c ALTER MAPPING FOR word WITH "ordinality"',
	]);
	assert.deepStrictEqual(
		statementData('ALTER TEXT SEARCH CONFIGURATION c DROP MAPPING FOR word'),
		configuration({ action: 'dropMapping', tokenTypes: ['word'] }),
	);
	assert.deepStrictEqual(
		statementData('ALTER TEXT SEARCH CONFIGURATION c DROP MAPPING IF EXISTS FOR word, url'),
		configuration({ action: 'dropMapping', tokenTypes: ['word', 'url'], hasIfExists: true }),
	);
});
