import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Explain } from '../../../dialects/postgres/src/ast/index.ts';
import {
	assertSameAst,
	ast,
	binary,
	column,
	integer,
	relation,
	select,
	statementData,
	string,
	target,
} from './helpers.ts';

const option = (name: string, value: unknown = null) => ({ kind: 'utilityOption', name, value });
const list = (...values: string[]) => ({ kind: 'utilityOptionList', values: values.map(string) });
const allColumns = { kind: 'allColumns', qualifier: [] };
const selectOne = select({ targets: [target(integer(1))] });

test('EXPLAIN with options and an inner statement', () => {
	assert.deepStrictEqual(
		statementData('EXPLAIN (FORMAT json, COSTS off, ANALYZE, SETTINGS true, SERIALIZE 1) SELECT 1'),
		{
			kind: 'explain',
			options: [
				option('format', string('json')),
				option('costs', string('off')),
				option('analyze'),
				option('settings', string('true')),
				option('serialize', integer(1)),
			],
			statement: selectOne,
		},
	);
	assert.deepStrictEqual(statementData('EXPLAIN EXECUTE p(1)'), {
		kind: 'explain',
		options: [],
		statement: { kind: 'execute', name: 'p', parameters: [integer(1)] },
	});
	assert.equal(
		(statementData('EXPLAIN DECLARE c CURSOR FOR SELECT 1') as { statement: { kind: string } }).statement.kind,
		'declareCursor',
	);
	assert.equal(
		(statementData('EXPLAIN CREATE TABLE t AS EXECUTE p') as { statement: { kind: string } }).statement.kind,
		'createTableAsExecute',
	);
	assert.equal(
		(statementData('EXPLAIN REFRESH MATERIALIZED VIEW v') as { statement: { kind: string } }).statement.kind,
		'refreshMaterializedView',
	);
});

test('the old and the new EXPLAIN options give one AST', () => {
	assertSameAst([
		'EXPLAIN ANALYZE VERBOSE SELECT 1',
		'EXPLAIN ANALYSE VERBOSE SELECT 1',
		'EXPLAIN (ANALYZE, VERBOSE) SELECT 1',
		'EXPLAIN (ANALYSE, VERBOSE) SELECT 1',
	]);
	assertSameAst(['EXPLAIN VERBOSE SELECT 1', 'EXPLAIN (VERBOSE) SELECT 1']);
	assertSameAst(['EXPLAIN (FORMAT JSON) SELECT 1', "EXPLAIN (format 'json') SELECT 1"]);
});

test('COPY a table with the old option syntax', () => {
	assert.deepStrictEqual(
		statementData(
			"COPY BINARY t (a) FROM STDIN USING DELIMITERS ',' WITH CSV HEADER FORCE QUOTE a, b DELIMITER AS ';' WHERE a > 1",
		),
		{
			kind: 'copy',
			relation: relation(['t']),
			columns: ['a'],
			query: null,
			isFrom: true,
			isProgram: false,
			fileName: null,
			options: [
				option('format', string('binary')),
				option('delimiter', string(',')),
				option('format', string('csv')),
				option('header'),
				option('force_quote', list('a', 'b')),
				option('delimiter', string(';')),
			],
			where: binary('>', column('a'), integer(1)),
		},
	);
});

test('COPY a query to a program with the list option syntax', () => {
	assert.deepStrictEqual(
		statementData(
			"COPY (SELECT 1) TO PROGRAM 'gzip' (FORMAT csv, FORCE_QUOTE *, force_not_null (a, b), header match, default '\\N', on_error ignore)",
		),
		{
			kind: 'copy',
			relation: null,
			columns: [],
			query: selectOne,
			isFrom: false,
			isProgram: true,
			fileName: 'gzip',
			options: [
				option('format', string('csv')),
				option('force_quote', allColumns),
				option('force_not_null', list('a', 'b')),
				option('header', string('match')),
				option('default', string('\\N')),
				option('on_error', string('ignore')),
			],
			where: null,
		},
	);
	assert.equal((statementData("COPY t TO '/tmp/f'") as { fileName: unknown }).fileName, '/tmp/f');
});

test('the old and the new COPY options give one AST', () => {
	assertSameAst([
		'COPY t TO STDOUT CSV HEADER',
		'COPY t TO STDOUT WITH (FORMAT csv, HEADER)',
		"COPY t TO STDOUT (format 'csv', header)",
	]);
	assertSameAst(['COPY t FROM STDIN BINARY FREEZE', 'COPY t FROM STDIN (FORMAT binary, FREEZE)']);
	assertSameAst([
		"COPY t FROM STDIN NULL AS 'x' QUOTE '\"' ESCAPE 'e' ENCODING 'utf8'",
		"COPY t FROM STDIN (NULL 'x', QUOTE '\"', ESCAPE 'e', ENCODING 'utf8')",
	]);
	assertSameAst(['COPY t TO STDOUT CSV FORCE QUOTE *', 'COPY t TO STDOUT (FORMAT csv, FORCE_QUOTE *)']);
	assertSameAst([
		'COPY t FROM STDIN CSV FORCE NOT NULL a, b FORCE NULL c',
		'COPY t FROM STDIN (FORMAT csv, FORCE_NOT_NULL (a, b), FORCE_NULL (c))',
	]);
	assertSameAst(['COPY t FROM STDIN', 'COPY t FROM STDOUT']);
	assertSameAst(['COPY t TO STDOUT JSON', 'COPY t TO STDOUT (FORMAT json)']);
	assertSameAst(['COPY BINARY t FROM STDIN', 'COPY t FROM STDIN BINARY', 'COPY t FROM STDIN (FORMAT binary)']);
	assertSameAst([
		"COPY t FROM STDIN USING DELIMITERS ','",
		"COPY t FROM STDIN DELIMITERS ','",
		"COPY t FROM STDIN DELIMITER ','",
		"COPY t FROM STDIN (DELIMITER ',')",
	]);
});

test('VACUUM and ANALYZE', () => {
	assert.deepStrictEqual(statementData('VACUUM (PARALLEL 2, INDEX_CLEANUP auto) ONLY t (a, b), s.u'), {
		kind: 'vacuum',
		options: [option('parallel', integer(2)), option('index_cleanup', string('auto'))],
		relations: [
			{ kind: 'vacuumRelation', relation: relation(['t'], { isOnly: true }), columns: ['a', 'b'] },
			{ kind: 'vacuumRelation', relation: relation(['s', 'u']), columns: [] },
		],
	});
	assert.deepStrictEqual(statementData('ANALYZE (SKIP_LOCKED) t'), {
		kind: 'analyze',
		options: [option('skip_locked')],
		relations: [{ kind: 'vacuumRelation', relation: relation(['t']), columns: [] }],
	});
	assertSameAst([
		'VACUUM FULL FREEZE VERBOSE ANALYZE t',
		'VACUUM (FULL, FREEZE, VERBOSE, ANALYZE) t',
		'VACUUM FULL FREEZE VERBOSE ANALYSE t',
	]);
	assertSameAst(['ANALYZE VERBOSE t', 'ANALYSE VERBOSE t', 'ANALYZE (VERBOSE) t']);
	assertSameAst(['VACUUM t', 'VACUUM t *']);
});

test('CLUSTER and REPACK', () => {
	const repack = (fields: Record<string, unknown>) => ({
		kind: 'repack',
		command: 'repack',
		options: [],
		relation: null,
		columns: [],
		indexName: null,
		usesIndex: false,
		...fields,
	});
	assert.deepStrictEqual(
		statementData('REPACK (VERBOSE) t (a) USING INDEX i'),
		repack({
			options: [option('verbose')],
			relation: relation(['t']),
			columns: ['a'],
			indexName: 'i',
			usesIndex: true,
		}),
	);
	assert.deepStrictEqual(statementData('REPACK t USING INDEX'), repack({ relation: relation(['t']), usesIndex: true }));
	assert.deepStrictEqual(statementData('REPACK'), repack({}));
	assert.deepStrictEqual(statementData('CLUSTER'), repack({ command: 'cluster', usesIndex: true }));
	assert.deepStrictEqual(
		statementData('CLUSTER (VERBOSE) t USING i'),
		repack({
			command: 'cluster',
			options: [option('verbose')],
			relation: relation(['t']),
			indexName: 'i',
			usesIndex: true,
		}),
	);
	assertSameAst(['CLUSTER VERBOSE i ON t', 'CLUSTER VERBOSE t USING i', 'CLUSTER (VERBOSE) t USING i']);
	assertSameAst(['CLUSTER VERBOSE', 'CLUSTER (VERBOSE)']);
});

test('REINDEX', () => {
	assert.deepStrictEqual(statementData('REINDEX (VERBOSE) TABLE CONCURRENTLY s.t'), {
		kind: 'reindex',
		target: 'table',
		options: [option('verbose'), option('concurrently')],
		relation: relation(['s', 't']),
		name: null,
	});
	assert.deepStrictEqual(statementData('REINDEX SCHEMA s'), {
		kind: 'reindex',
		target: 'schema',
		options: [],
		relation: null,
		name: 's',
	});
	assert.deepStrictEqual(statementData('REINDEX SYSTEM s'), {
		kind: 'reindex',
		target: 'system',
		options: [],
		relation: null,
		name: 's',
	});
	assert.deepStrictEqual(statementData('REINDEX DATABASE'), {
		kind: 'reindex',
		target: 'database',
		options: [],
		relation: null,
		name: null,
	});
	assert.equal((statementData('REINDEX INDEX i') as { target: unknown }).target, 'index');
	assertSameAst(['REINDEX TABLE CONCURRENTLY t', 'REINDEX (CONCURRENTLY) TABLE t']);
	assertSameAst(['REINDEX (VERBOSE) DATABASE CONCURRENTLY d', 'REINDEX (VERBOSE, CONCURRENTLY) DATABASE d']);
});

test('CHECKPOINT, TRUNCATE, LOCK, REFRESH and DISCARD', () => {
	assert.deepStrictEqual(statementData('CHECKPOINT (FLUSH_UNLOGGED)'), {
		kind: 'checkpoint',
		options: [option('flush_unlogged')],
	});
	assert.deepStrictEqual(statementData('CHECKPOINT'), { kind: 'checkpoint', options: [] });
	assert.deepStrictEqual(statementData('TRUNCATE TABLE ONLY a, b * RESTART IDENTITY CASCADE'), {
		kind: 'truncate',
		relations: [relation(['a'], { isOnly: true }), relation(['b'])],
		restartsIdentity: true,
		behavior: 'cascade',
	});
	assertSameAst(['TRUNCATE t', 'TRUNCATE TABLE t CONTINUE IDENTITY RESTRICT']);
	assert.deepStrictEqual(statementData('LOCK a, b IN SHARE ROW EXCLUSIVE MODE NOWAIT'), {
		kind: 'lock',
		relations: [relation(['a']), relation(['b'])],
		mode: 'shareRowExclusive',
		waitPolicy: 'noWait',
	});
	assertSameAst(['LOCK t', 'LOCK TABLE t IN ACCESS EXCLUSIVE MODE']);
	assert.deepStrictEqual(statementData('REFRESH MATERIALIZED VIEW CONCURRENTLY s.v WITH NO DATA'), {
		kind: 'refreshMaterializedView',
		isConcurrent: true,
		relation: relation(['s', 'v']),
		hasData: false,
	});
	assertSameAst(['REFRESH MATERIALIZED VIEW v', 'REFRESH MATERIALIZED VIEW v WITH DATA']);
	assert.deepStrictEqual(statementData('DISCARD PLANS'), { kind: 'discard', target: 'plans' });
	assertSameAst(['DISCARD TEMP', 'DISCARD TEMPORARY']);
});

test('an option of the old syntax covers its keyword', () => {
	const sql = 'EXPLAIN ANALYZE VERBOSE SELECT 1';
	const options = (ast(sql) as Explain).options;
	assert.deepStrictEqual(
		options.map((item) => sql.slice(item.start, item.end)),
		['ANALYZE', 'VERBOSE'],
	);
});
