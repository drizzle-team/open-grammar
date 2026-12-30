import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, format, utils } from '../../../dialects/libsql/src/index.ts';
import {
	createDocument as createSqliteDocument,
	format as formatSqlite,
	parse as parseSqlite,
} from '../../../dialects/sqlite/src/index.ts';
import { readCorpus } from '../../sqlite/conformance/oracle.ts';

/** The AST of one statement as plain data without the offsets. */
function astData(sql: string): unknown {
	const document = createDocument(sql);
	assert.deepEqual(document.errors, [], sql);
	return JSON.parse(
		JSON.stringify(document.ast(0), (key, item: unknown) => (key === 'start' || key === 'end' ? undefined : item)),
	);
}

const column = (name: string, type: string | null, fields: Record<string, unknown> = {}) => ({
	kind: 'columnDefinition',
	name,
	type: type === null ? null : { kind: 'typeName', name: type, modifiers: [] },
	collation: null,
	default: null,
	generated: null,
	notNull: null,
	explicitNull: null,
	checks: [],
	primaryKey: null,
	unique: null,
	references: [],
	...fields,
});

test('each statement that libSQL adds has an AST', () => {
	assert.deepEqual(astData('begin readonly'), { kind: 'beginTransaction', mode: 'deferred', isReadOnly: true });
	assert.deepEqual(astData('begin immediate'), { kind: 'beginTransaction', mode: 'immediate', isReadOnly: false });
	assert.deepEqual(astData('create table t (a) strict, random rowid'), {
		kind: 'createTable',
		name: ['t'],
		hasIfNotExists: false,
		isTemporary: false,
		columns: [column('a', null)],
		constraints: [],
		hasRowid: true,
		isStrict: true,
		hasRandomRowid: true,
	});
	assert.deepEqual(astData('create table t (a) random rowid'), {
		kind: 'createTable',
		name: ['t'],
		hasIfNotExists: false,
		isTemporary: false,
		columns: [column('a', null)],
		constraints: [],
		hasRowid: true,
		isStrict: false,
		hasRandomRowid: true,
	});
	assert.deepEqual(astData("create function if not exists F language wasm as 'it''s'"), {
		kind: 'createUserFunction',
		hasIfNotExists: true,
		name: 'F',
		language: 'wasm',
		body: { kind: 'stringLiteral', value: "it's" },
	});
	assert.deepEqual(astData("create function f language wasm as X'0061AB'"), {
		kind: 'createUserFunction',
		hasIfNotExists: false,
		name: 'f',
		language: 'wasm',
		body: { kind: 'blobLiteral', value: '0061ab' },
	});
	assert.deepEqual(astData('drop function if exists "F"'), {
		kind: 'drop',
		objectType: 'function',
		objects: [{ kind: 'objectName', name: ['F'] }],
		hasIfExists: true,
	});
	assert.deepEqual(astData('create unique index s.i using a, b on t (c) where c > 0'), {
		kind: 'createIndex',
		isUnique: true,
		hasIfNotExists: false,
		name: ['s', 'i'],
		table: ['s', 't'],
		elements: [{ kind: 'indexElement', column: 'c', expression: null, collation: null, direction: null, nulls: null }],
		where: {
			kind: 'binaryExpression',
			operator: ['>'],
			left: { kind: 'columnReference', name: ['c'], withoutColumn: null },
			right: { kind: 'integerLiteral', value: 0 },
		},
		indexType: ['a', 'b'],
	});
	assert.deepEqual((astData('create index i on t (c)') as { indexType: unknown }).indexType, []);
	assert.deepEqual(astData('alter table main.t alter column b to c text not null'), {
		kind: 'alterTable',
		name: ['main', 't'],
		actions: [{
			kind: 'alterColumn',
			column: 'b',
			definition: column('c', 'text', { notNull: { kind: 'columnNotNull', name: null, conflictAction: null } }),
		}],
	});
	assert.deepEqual(astData('explain drop function f'), {
		kind: 'explain',
		isQueryPlan: false,
		statement: {
			kind: 'drop',
			objectType: 'function',
			objects: [{ kind: 'objectName', name: ['f'] }],
			hasIfExists: false,
		},
	});
});

/** The AST data of the first statement without offsets and without the fields of libSQL, or the message of the build error. */
function sqliteAstData(document: { ast(statement: number): unknown }): unknown {
	try {
		return JSON.stringify(
			document.ast(0),
			(
				key,
				item: unknown,
			) => (['start', 'end', 'isReadOnly', 'hasRandomRowid', 'indexType'].includes(key) ? undefined : item),
		);
	} catch (error) {
		return (error as Error).message;
	}
}

test('libSQL gives the AST and the format of SQLite for each statement of the SQLite corpus that SQLite accepts', () => {
	const astDifferences: string[] = [];
	const formatDifferences: string[] = [];
	for (const { sql, answer } of readCorpus()) {
		if (answer !== true || parseSqlite(sql).errors.length > 0) continue;
		if (sqliteAstData(createDocument(sql)) !== sqliteAstData(createSqliteDocument(sql))) astDifferences.push(sql);
		for (const options of [{}, { lineWidth: 40, keywordCase: 'upper', indent: '\t' } as const]) {
			if (format(sql, options) !== formatSqlite(sql, options)) formatDifferences.push(sql);
		}
	}
	assert.deepEqual(astDifferences, []);
	assert.deepEqual(formatDifferences, []);
});

test('the last DEFAULT of a column counts, as in libSQL', () => {
	const statement = createDocument('create table t (a default 1 default 2)').ast(0);
	assert.ok(statement.kind === 'createTable');
	const expression = statement.columns[0].default?.expression;
	assert.equal(expression?.kind === 'integerLiteral' ? expression.value : expression, 2);
});

test('utils finds the writes of libSQL statements and walks their nodes', () => {
	const document = createDocument("CREATE FUNCTION f LANGUAGE wasm AS 'x'; SELECT 1");
	assert.deepEqual(utils.ast.writesOf(document.ast(0)).map((node) => node.kind), ['createUserFunction']);
	assert.deepEqual(utils.ast.writesOf(document.ast(1)), []);
	assert.equal(utils.ast.find(createDocument('ALTER TABLE t ALTER COLUMN a TO b').ast(0), 'alterColumn')?.column, 'a');
});
