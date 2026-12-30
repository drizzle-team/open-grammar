import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AstBuildError } from '../../../dialects/postgres/src/ast/index.ts';
import { assertSameAst, ast, binary, column, integer, statementData, string, type } from './helpers.ts';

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
const attribute = (name: string, attributeType: unknown, collation: string[] | null = null) => ({
	kind: 'functionColumn',
	name,
	type: attributeType,
	collation,
});

test('CREATE AGGREGATE in the new and the old syntax', () => {
	assert.deepStrictEqual(
		statementData('CREATE OR REPLACE AGGREGATE s.a(int ORDER BY text) (sfunc = f, stype = int4, initcond = 0)'),
		{
			kind: 'createAggregate',
			hasOrReplace: true,
			isOldStyle: false,
			name: ['s', 'a'],
			parameters: [parameter()],
			orderedParameters: [parameter({ type: text })],
			options: [option('sfunc', type(['f'])), option('stype', type(['int4'])), option('initcond', integer(0))],
		},
	);
	assert.deepStrictEqual(
		statementData("CREATE AGGREGATE a (basetype = int4, sfunc = f, stype = int4, initcond = '0')"),
		{
			kind: 'createAggregate',
			hasOrReplace: false,
			isOldStyle: true,
			name: ['a'],
			parameters: [],
			orderedParameters: [],
			options: [
				option('basetype', type(['int4'])),
				option('sfunc', type(['f'])),
				option('stype', type(['int4'])),
				option('initcond', string('0')),
			],
		},
	);
	const star = statementData('CREATE AGGREGATE a (*) (sfunc = f, stype = int4)') as {
		isOldStyle: boolean;
		parameters: unknown[];
	};
	assert.equal(star.isOldStyle, false);
	assert.deepStrictEqual(star.parameters, []);
});

test('CREATE OPERATOR', () => {
	assert.deepStrictEqual(
		statementData('CREATE OPERATOR s.=== (leftarg = int4, procedure = f, commutator = OPERATOR(s.===), hashes)'),
		{
			kind: 'createOperator',
			name: ['s', '==='],
			options: [
				option('leftarg', int4),
				option('procedure', type(['f'])),
				option('commutator', { kind: 'operatorArgument', operator: ['s', '==='] }),
				option('hashes', null),
			],
		},
	);
});

test('every form of CREATE TYPE has its own node', () => {
	assert.deepStrictEqual(statementData('CREATE TYPE s.t'), { kind: 'createShellType', name: ['s', 't'] });
	assert.deepStrictEqual(statementData('CREATE TYPE t (input = f_in, output = f_out, internallength = 16)'), {
		kind: 'createBaseType',
		name: ['t'],
		options: [
			option('input', type(['f_in'])),
			option('output', type(['f_out'])),
			option('internallength', integer(16)),
		],
	});
	assert.deepStrictEqual(statementData('CREATE TYPE t AS (a int, b text COLLATE "C")'), {
		kind: 'createCompositeType',
		name: ['t'],
		attributes: [attribute('a', int4), attribute('b', text, ['C'])],
	});
	assert.deepStrictEqual(statementData('CREATE TYPE t AS ()'), {
		kind: 'createCompositeType',
		name: ['t'],
		attributes: [],
	});
	assert.deepStrictEqual(statementData("CREATE TYPE t AS ENUM ('a', 'b')"), {
		kind: 'createEnumType',
		name: ['t'],
		labels: ['a', 'b'],
	});
	assert.deepStrictEqual(statementData('CREATE TYPE t AS ENUM ()'), {
		kind: 'createEnumType',
		name: ['t'],
		labels: [],
	});
	assert.deepStrictEqual(statementData('CREATE TYPE t AS RANGE (subtype = float8)'), {
		kind: 'createRangeType',
		name: ['t'],
		options: [option('subtype', type(['float8']))],
	});
});

test('CREATE TEXT SEARCH objects', () => {
	const options = [option('template', type(['simple']))];
	assert.deepStrictEqual(statementData('CREATE TEXT SEARCH DICTIONARY d (template = simple)'), {
		kind: 'createTextSearchDictionary',
		name: ['d'],
		options,
	});
	assert.deepStrictEqual(statementData('CREATE TEXT SEARCH CONFIGURATION c (copy = english)'), {
		kind: 'createTextSearchConfiguration',
		name: ['c'],
		options: [option('copy', type(['english']))],
	});
	assert.deepStrictEqual(statementData('CREATE TEXT SEARCH TEMPLATE s.t (lexize = f)'), {
		kind: 'createTextSearchTemplate',
		name: ['s', 't'],
		options: [option('lexize', type(['f']))],
	});
	assert.deepStrictEqual(statementData('CREATE TEXT SEARCH PARSER p (start = f)'), {
		kind: 'createTextSearchParser',
		name: ['p'],
		options: [option('start', type(['f']))],
	});
});

test('CREATE COLLATION with options or FROM, and ALTER COLLATION', () => {
	assert.deepStrictEqual(statementData("CREATE COLLATION IF NOT EXISTS s.c (provider = icu, locale = 'und')"), {
		kind: 'createCollation',
		hasIfNotExists: true,
		name: ['s', 'c'],
		options: [option('provider', type(['icu'])), option('locale', string('und'))],
		copiedFrom: null,
	});
	assert.deepStrictEqual(statementData('CREATE COLLATION c FROM "C"'), {
		kind: 'createCollation',
		hasIfNotExists: false,
		name: ['c'],
		options: [],
		copiedFrom: ['C'],
	});
	assert.equal(
		(statementData('CREATE COLLATION IF NOT EXISTS c FROM d') as { hasIfNotExists: boolean }).hasIfNotExists,
		true,
	);
	assert.deepStrictEqual(statementData("CREATE COLLATION c (locale = 'C')"), {
		kind: 'createCollation',
		hasIfNotExists: false,
		name: ['c'],
		options: [option('locale', string('C'))],
		copiedFrom: null,
	});
	assert.deepStrictEqual(statementData('ALTER COLLATION s.c REFRESH VERSION'), {
		kind: 'alterCollationRefreshVersion',
		name: ['s', 'c'],
	});
});

test('ALTER TYPE on the attributes of a composite type', () => {
	assert.deepStrictEqual(
		statementData(
			'ALTER TYPE t ADD ATTRIBUTE a int CASCADE, DROP ATTRIBUTE IF EXISTS b, DROP ATTRIBUTE c RESTRICT, ALTER ATTRIBUTE d SET DATA TYPE text COLLATE "C" CASCADE',
		),
		{
			kind: 'alterCompositeType',
			name: ['t'],
			actions: [
				{ kind: 'addAttribute', attribute: attribute('a', int4), behavior: 'cascade' },
				{ kind: 'dropAttribute', hasIfExists: true, name: 'b', behavior: 'restrict' },
				{ kind: 'dropAttribute', hasIfExists: false, name: 'c', behavior: 'restrict' },
				{ kind: 'alterAttributeType', name: 'd', type: text, collation: ['C'], behavior: 'cascade' },
			],
		},
	);
	assertSameAst(['ALTER TYPE t ALTER ATTRIBUTE d SET DATA TYPE text', 'ALTER TYPE t ALTER ATTRIBUTE d TYPE text']);
});

test('ALTER TYPE SET options, where = NONE is an option without a value', () => {
	assert.deepStrictEqual(statementData("ALTER TYPE t SET (send = f, receive = NONE, storage = 'plain', analyze)"), {
		kind: 'alterTypeOptions',
		name: ['t'],
		options: [
			option('send', type(['f'])),
			option('receive', null),
			option('storage', string('plain')),
			option('analyze', null),
		],
	});
	assertSameAst(['ALTER TYPE t SET (receive = NONE)', 'ALTER TYPE t SET (receive)']);
});

test('ALTER TYPE on the values of an enum', () => {
	const addValue = (fields: Record<string, unknown>) => ({
		kind: 'alterEnumAddValue',
		name: ['t'],
		hasIfNotExists: false,
		label: 'x',
		position: null,
		neighbor: null,
		...fields,
	});
	assert.deepStrictEqual(statementData("ALTER TYPE t ADD VALUE 'x'"), addValue({}));
	assert.deepStrictEqual(
		statementData("ALTER TYPE t ADD VALUE IF NOT EXISTS 'x' BEFORE 'y'"),
		addValue({ hasIfNotExists: true, position: 'before', neighbor: 'y' }),
	);
	assert.deepStrictEqual(
		statementData("ALTER TYPE t ADD VALUE 'x' AFTER 'y'"),
		addValue({ position: 'after', neighbor: 'y' }),
	);
	assert.deepStrictEqual(statementData("ALTER TYPE t RENAME VALUE 'a' TO 'b'"), {
		kind: 'alterEnumRenameValue',
		name: ['t'],
		oldLabel: 'a',
		newLabel: 'b',
	});
});

test('CREATE DOMAIN with a collation, a default and constraints', () => {
	const check = binary('>', column('value'), integer(0));
	assert.deepStrictEqual(
		statementData('CREATE DOMAIN s.d AS int COLLATE "C" DEFAULT 1 CONSTRAINT c CHECK (VALUE > 0) NOT NULL'),
		{
			kind: 'createDomain',
			name: ['s', 'd'],
			type: int4,
			collation: ['C'],
			default: { kind: 'columnDefault', name: null, expression: integer(1) },
			notNull: { kind: 'columnNotNull', name: null, isInheritable: true },
			explicitNull: null,
			checks: [{ kind: 'columnCheck', name: 'c', expression: check, isInheritable: true, isEnforced: true }],
		},
	);
	assertSameAst(['CREATE DOMAIN d AS int', 'CREATE DOMAIN d int']);
	assertSameAst(['CREATE DOMAIN d int NOT NULL DEFAULT 1', 'CREATE DOMAIN d int DEFAULT 1 NOT NULL']);
	const checks =
		(statementData('CREATE DOMAIN d int NULL CHECK (VALUE > 0) CHECK (VALUE > 0)') as { checks: unknown[] }).checks;
	assert.equal(checks.length, 2);
	for (
		const clauses of [
			'DEFAULT 1 DEFAULT 1',
			'NOT NULL NULL',
			'UNIQUE',
			'PRIMARY KEY',
			'REFERENCES u',
			'GENERATED ALWAYS AS (1) STORED',
			'GENERATED ALWAYS AS IDENTITY',
		]
	) {
		assert.throws(() => ast(`CREATE DOMAIN d int ${clauses}`), AstBuildError, clauses);
	}
});

test('every action of ALTER DOMAIN', () => {
	const action = (sql: string): unknown => (statementData(`ALTER DOMAIN d ${sql}`) as { action: unknown }).action;
	assert.deepStrictEqual(statementData('ALTER DOMAIN s.d SET DEFAULT 1'), {
		kind: 'alterDomain',
		name: ['s', 'd'],
		action: { kind: 'domainSetDefault', expression: integer(1) },
	});
	assert.deepStrictEqual(action('DROP DEFAULT'), { kind: 'domainDropDefault' });
	assert.deepStrictEqual(action('SET NOT NULL'), { kind: 'domainSetNotNull' });
	assert.deepStrictEqual(action('DROP NOT NULL'), { kind: 'domainDropNotNull' });
	assert.deepStrictEqual(action('ADD CONSTRAINT c CHECK (VALUE > 0) NOT VALID'), {
		kind: 'domainAddConstraint',
		constraint: {
			kind: 'checkConstraint',
			name: 'c',
			expression: binary('>', column('value'), integer(0)),
			isInheritable: true,
			isEnforced: true,
			isValidated: false,
		},
	});
	assert.deepStrictEqual(action('ADD NOT NULL'), {
		kind: 'domainAddConstraint',
		constraint: { kind: 'columnNotNull', name: null, isInheritable: true },
	});
	assert.deepStrictEqual(action('DROP CONSTRAINT IF EXISTS c CASCADE'), {
		kind: 'domainDropConstraint',
		hasIfExists: true,
		name: 'c',
		behavior: 'cascade',
	});
	assert.deepStrictEqual(action('DROP CONSTRAINT c'), {
		kind: 'domainDropConstraint',
		hasIfExists: false,
		name: 'c',
		behavior: 'restrict',
	});
	assert.deepStrictEqual(action('VALIDATE CONSTRAINT c'), { kind: 'domainValidateConstraint', name: 'c' });
	const sql = 'ALTER DOMAIN d DROP DEFAULT';
	const statement = ast(sql) as unknown as { action: { start: number; end: number } };
	assert.equal(sql.slice(statement.action.start, statement.action.end), 'DROP DEFAULT');
});
