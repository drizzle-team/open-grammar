import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Drop, Rename } from '../../../dialects/postgres/src/ast/index.ts';
import { assertSameAst, ast, relation, statementData, type } from './helpers.ts';

const objectName = (...name: string[]) => ({ kind: 'objectName', name });
const member = (name: string, table: unknown) => ({ kind: 'objectMember', name, relation: table });
const parameter = (typeName: unknown) => ({
	kind: 'functionParameter',
	name: null,
	mode: null,
	type: typeName,
	defaultValue: null,
});

function drop(objectType: string, objects: unknown[], fields: Record<string, unknown> = {}) {
	return {
		kind: 'drop',
		objectType,
		objects,
		hasIfExists: false,
		isConcurrent: false,
		behavior: 'restrict',
		...fields,
	};
}

function rename(objectType: string, object: unknown, newName: string, fields: Record<string, unknown> = {}) {
	return {
		kind: 'rename',
		objectType,
		relationType: null,
		object,
		newName,
		hasIfExists: false,
		behavior: 'restrict',
		...fields,
	};
}

const comment = (sql: string): unknown => {
	const statement = statementData(`COMMENT ON ${sql} IS 'x'`) as {
		kind: string;
		objectType: string;
		object: unknown;
		comment: unknown;
	};
	assert.equal(statement.comment, 'x');
	return { objectType: statement.objectType, object: statement.object };
};

test('DROP of every object form', () => {
	assert.deepStrictEqual(
		statementData('DROP TABLE IF EXISTS a, s.b CASCADE'),
		drop('table', [objectName('a'), objectName('s', 'b')], { hasIfExists: true, behavior: 'cascade' }),
	);
	assert.deepStrictEqual(
		statementData('DROP INDEX CONCURRENTLY IF EXISTS i'),
		drop('index', [objectName('i')], { hasIfExists: true, isConcurrent: true }),
	);
	assert.deepStrictEqual(
		statementData('DROP SCHEMA a, b RESTRICT'),
		drop('schema', [objectName('a'), objectName('b')]),
	);
	assert.deepStrictEqual(
		statementData('DROP TRIGGER IF EXISTS tr ON s.t'),
		drop('trigger', [member('tr', relation(['s', 't']))], { hasIfExists: true }),
	);
	assert.deepStrictEqual(
		statementData('DROP DOMAIN d, int[]'),
		drop('domain', [type(['d']), type(['int4'], { arrayBounds: [null] })]),
	);
	assert.deepStrictEqual(
		statementData('DROP TYPE IF EXISTS s.t'),
		drop('type', [type(['s', 't'])], { hasIfExists: true }),
	);
	assert.deepStrictEqual(
		statementData('DROP TEXT SEARCH CONFIGURATION c'),
		drop('textSearchConfiguration', [objectName('c')]),
	);
	assert.deepStrictEqual(statementData('DROP FOREIGN DATA WRAPPER w'), drop('foreignDataWrapper', [objectName('w')]));
	assert.deepStrictEqual(statementData('DROP SERVER s'), drop('foreignServer', [objectName('s')]));
	assert.deepStrictEqual(statementData('DROP MATERIALIZED VIEW m'), drop('materializedView', [objectName('m')]));
	assertSameAst(['DROP LANGUAGE l', 'DROP PROCEDURAL LANGUAGE l']);
	assertSameAst(['DROP TABLE t', 'DROP TABLE t RESTRICT']);
});

test('COMMENT ON objects of every form', () => {
	assert.deepStrictEqual(statementData('COMMENT ON TABLE t IS NULL'), {
		kind: 'comment',
		objectType: 'table',
		object: objectName('t'),
		comment: null,
	});
	assert.deepStrictEqual(comment('COLUMN s.t.a'), { objectType: 'column', object: objectName('s', 't', 'a') });
	assert.deepStrictEqual(comment('SCHEMA s'), { objectType: 'schema', object: objectName('s') });
	assert.deepStrictEqual(comment('TYPE int'), { objectType: 'type', object: type(['int4']) });
	assert.deepStrictEqual(comment('FUNCTION f(int)'), {
		objectType: 'function',
		object: { kind: 'functionSignature', name: ['f'], parameters: [parameter(type(['int4']))] },
	});
	assert.deepStrictEqual(comment('PROCEDURE p'), {
		objectType: 'procedure',
		object: { kind: 'functionSignature', name: ['p'], parameters: null },
	});
	assert.deepStrictEqual(comment('AGGREGATE a(*)'), {
		objectType: 'aggregate',
		object: { kind: 'aggregateSignature', name: ['a'], parameters: [], orderedParameters: [] },
	});
	assert.deepStrictEqual(comment('OPERATOR + (int, NONE)'), {
		objectType: 'operator',
		object: { kind: 'operatorSignature', name: ['+'], leftType: type(['int4']), rightType: null },
	});
	assert.deepStrictEqual(comment('CONSTRAINT c ON t'), {
		objectType: 'tableConstraint',
		object: member('c', relation(['t'])),
	});
	assert.deepStrictEqual(comment('CONSTRAINT c ON DOMAIN s.d'), {
		objectType: 'domainConstraint',
		object: { kind: 'domainConstraintReference', name: 'c', domain: ['s', 'd'] },
	});
	assert.deepStrictEqual(comment('POLICY p ON t'), { objectType: 'policy', object: member('p', relation(['t'])) });
	assert.deepStrictEqual(comment('TRANSFORM FOR int LANGUAGE sql'), {
		objectType: 'transform',
		object: { kind: 'transformReference', type: type(['int4']), language: 'sql' },
	});
	assert.deepStrictEqual(comment('OPERATOR FAMILY s.f USING btree'), {
		objectType: 'operatorFamily',
		object: { kind: 'operatorClassReference', name: ['s', 'f'], accessMethod: 'btree' },
	});
	assert.deepStrictEqual(comment('LARGE OBJECT 4294967295'), {
		objectType: 'largeObject',
		object: { kind: 'largeObjectReference', id: { kind: 'numericLiteral', value: '4294967295' } },
	});
	assert.deepStrictEqual(comment('CAST (int AS text)'), {
		objectType: 'cast',
		object: { kind: 'castReference', source: type(['int4']), target: type(['text']) },
	});
	assert.deepStrictEqual(comment('TEXT SEARCH PARSER p'), { objectType: 'textSearchParser', object: objectName('p') });
	assert.deepStrictEqual(comment('EVENT TRIGGER e'), { objectType: 'eventTrigger', object: objectName('e') });
});

test('RENAME of objects, columns, constraints and attributes', () => {
	assert.deepStrictEqual(
		statementData('ALTER TABLE IF EXISTS ONLY t RENAME COLUMN a TO b'),
		rename('column', member('a', relation(['t'], { isOnly: true })), 'b', { relationType: 'table', hasIfExists: true }),
	);
	assert.deepStrictEqual(
		statementData('ALTER MATERIALIZED VIEW m RENAME a TO b'),
		rename('column', member('a', relation(['m'])), 'b', { relationType: 'materializedView' }),
	);
	assert.deepStrictEqual(
		statementData('ALTER TABLE t RENAME CONSTRAINT c TO d'),
		rename('tableConstraint', member('c', relation(['t'])), 'd'),
	);
	assert.deepStrictEqual(
		statementData('ALTER DOMAIN s.d RENAME CONSTRAINT c TO d'),
		rename('domainConstraint', { kind: 'domainConstraintReference', name: 'c', domain: ['s', 'd'] }, 'd'),
	);
	assert.deepStrictEqual(
		statementData('ALTER TYPE t RENAME ATTRIBUTE a TO b CASCADE'),
		rename('attribute', member('a', relation(['t'])), 'b', { relationType: 'type', behavior: 'cascade' }),
	);
	assert.deepStrictEqual(statementData('ALTER TABLE s.t RENAME TO u'), rename('table', relation(['s', 't']), 'u'));
	assert.deepStrictEqual(
		statementData('ALTER INDEX IF EXISTS i RENAME TO j'),
		rename('index', relation(['i']), 'j', { hasIfExists: true }),
	);
	assert.deepStrictEqual(
		statementData('ALTER POLICY IF EXISTS p ON t RENAME TO q'),
		rename('policy', member('p', relation(['t'])), 'q', { hasIfExists: true }),
	);
	assert.deepStrictEqual(
		statementData('ALTER OPERATOR CLASS c USING hash RENAME TO d'),
		rename('operatorClass', { kind: 'operatorClassReference', name: ['c'], accessMethod: 'hash' }, 'd'),
	);
	assert.deepStrictEqual(
		statementData('ALTER FUNCTION f(int) RENAME TO g'),
		rename('function', { kind: 'functionSignature', name: ['f'], parameters: [parameter(type(['int4']))] }, 'g'),
	);
	assert.deepStrictEqual(
		statementData('ALTER AGGREGATE a(*) RENAME TO b'),
		rename('aggregate', { kind: 'aggregateSignature', name: ['a'], parameters: [], orderedParameters: [] }, 'b'),
	);
	assert.deepStrictEqual(
		statementData('ALTER TEXT SEARCH DICTIONARY s.d RENAME TO e'),
		rename('textSearchDictionary', objectName('s', 'd'), 'e'),
	);
	assert.deepStrictEqual(statementData('ALTER DATABASE d RENAME TO e'), rename('database', objectName('d'), 'e'));
	assert.deepStrictEqual(
		statementData('ALTER FOREIGN DATA WRAPPER w RENAME TO x'),
		rename('foreignDataWrapper', objectName('w'), 'x'),
	);
	assertSameAst(['ALTER ROLE r RENAME TO s', 'ALTER USER r RENAME TO s', 'ALTER GROUP r RENAME TO s']);
	assertSameAst(['ALTER TABLE t RENAME COLUMN a TO b', 'ALTER TABLE t RENAME a TO b']);
	assertSameAst(['ALTER LANGUAGE l RENAME TO m', 'ALTER PROCEDURAL LANGUAGE l RENAME TO m']);
});

test('SET SCHEMA', () => {
	const schema = (objectType: string, object: unknown, hasIfExists = false) => ({
		kind: 'alterObjectSchema',
		objectType,
		object,
		newSchema: 's',
		hasIfExists,
	});
	assert.deepStrictEqual(statementData('ALTER EXTENSION e SET SCHEMA s'), schema('extension', objectName('e')));
	assert.deepStrictEqual(
		statementData('ALTER TABLE IF EXISTS ONLY t SET SCHEMA s'),
		schema('table', relation(['t'], { isOnly: true }), true),
	);
	assert.deepStrictEqual(
		statementData('ALTER MATERIALIZED VIEW IF EXISTS m SET SCHEMA s'),
		schema('materializedView', relation(['m']), true),
	);
	assert.deepStrictEqual(
		statementData('ALTER OPERATOR = (int, int) SET SCHEMA s'),
		schema('operator', { kind: 'operatorSignature', name: ['='], leftType: type(['int4']), rightType: type(['int4']) }),
	);
	assert.deepStrictEqual(statementData('ALTER TYPE x.t SET SCHEMA s'), schema('type', objectName('x', 't')));
});

test('OWNER TO', () => {
	const owner = (objectType: string, object: unknown, newOwner: unknown) => ({
		kind: 'alterOwner',
		objectType,
		object,
		newOwner,
	});
	assert.deepStrictEqual(
		statementData('ALTER LARGE OBJECT 1 OWNER TO CURRENT_USER'),
		owner('largeObject', { kind: 'largeObjectReference', id: { kind: 'integerLiteral', value: 1 } }, {
			kind: 'roleSpecification',
			roleType: 'currentUser',
			name: null,
		}),
	);
	assert.deepStrictEqual(
		statementData('ALTER SCHEMA s OWNER TO r'),
		owner('schema', objectName('s'), { kind: 'roleSpecification', roleType: 'name', name: 'r' }),
	);
	assert.deepStrictEqual(
		statementData('ALTER OPERATOR FAMILY f USING gist OWNER TO PUBLIC'),
		owner('operatorFamily', { kind: 'operatorClassReference', name: ['f'], accessMethod: 'gist' }, {
			kind: 'roleSpecification',
			roleType: 'public',
			name: null,
		}),
	);
	assertSameAst(['ALTER LANGUAGE l OWNER TO r', 'ALTER PROCEDURAL LANGUAGE l OWNER TO r']);
});

test('DEPENDS ON EXTENSION', () => {
	const depends = (objectType: string, object: unknown, removesDependency: boolean) => ({
		kind: 'alterObjectDepends',
		objectType,
		object,
		extension: 'e',
		removesDependency,
	});
	assert.deepStrictEqual(
		statementData('ALTER TRIGGER tr ON t NO DEPENDS ON EXTENSION e'),
		depends('trigger', member('tr', relation(['t'])), true),
	);
	assert.deepStrictEqual(
		statementData('ALTER INDEX i DEPENDS ON EXTENSION e'),
		depends('index', relation(['i']), false),
	);
	assert.deepStrictEqual(
		statementData('ALTER ROUTINE r DEPENDS ON EXTENSION e'),
		depends('routine', { kind: 'functionSignature', name: ['r'], parameters: null }, false),
	);
});

test('an object member covers its name and its table', () => {
	const sql = 'ALTER TABLE t RENAME COLUMN a TO b';
	const object = (ast(sql) as Rename).object;
	assert.equal(sql.slice(object.start, object.end), 't RENAME COLUMN a');
	const dropSql = 'DROP TRIGGER tr ON t';
	const member = (ast(dropSql) as Drop).objects[0];
	assert.equal(dropSql.slice(member.start, member.end), 'tr ON t');
});
