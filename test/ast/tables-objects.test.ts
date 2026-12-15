import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSameAst, binary, call, column, integer, relation, select, statementData, target, type } from './helpers.ts';

const option = (name: string, value: unknown) => ({ kind: 'definitionElement', namespace: null, name, value });
const number = (optionName: string, value: unknown) => ({ kind: 'sequenceNumberOption', option: optionName, value });
const selectOne = select({ targets: [target(integer(1))] });
const selectFromU = select({ targets: [target({ kind: 'allColumns', qualifier: [] })], from: [relation(['u'])] });

function indexElement(fields: Record<string, unknown>) {
	return { kind: 'indexElement', column: null, expression: null, collation: null, operatorClass: null, operatorClassOptions: [], direction: null, nulls: null, ...fields };
}

test('CREATE INDEX with every clause', () => {
	const sql = 'CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS i ON ONLY s.t USING gist (a DESC NULLS FIRST, lower(b), (c + 1)) INCLUDE (d) NULLS NOT DISTINCT WITH (fillfactor = 70) TABLESPACE ts WHERE a > 0';
	assert.deepStrictEqual(statementData(sql), {
		kind: 'createIndex',
		isUnique: true,
		isConcurrent: true,
		hasIfNotExists: true,
		name: 'i',
		table: ['s', 't'],
		isOnly: true,
		accessMethod: 'gist',
		elements: [
			indexElement({ column: 'a', direction: 'desc', nulls: 'first' }),
			indexElement({ expression: call(['lower'], [column('b')]) }),
			indexElement({ expression: binary('+', column('c'), integer(1)) }),
		],
		include: [indexElement({ column: 'd' })],
		areNullsDistinct: false,
		options: [option('fillfactor', integer(70))],
		tablespace: 'ts',
		where: binary('>', column('a'), integer(0)),
	});
	assert.deepStrictEqual(statementData('CREATE INDEX ON t (a)'), {
		kind: 'createIndex',
		isUnique: false,
		isConcurrent: false,
		hasIfNotExists: false,
		name: null,
		table: ['t'],
		isOnly: false,
		accessMethod: 'btree',
		elements: [indexElement({ column: 'a' })],
		include: [],
		areNullsDistinct: true,
		options: [],
		tablespace: null,
		where: null,
	});
	assertSameAst(['CREATE INDEX i ON t USING btree (a) NULLS DISTINCT', 'CREATE INDEX i ON t (a)']);
});

test('CREATE VIEW with every clause', () => {
	assert.deepStrictEqual(statementData('CREATE OR REPLACE TEMP VIEW s.v (a, b) WITH (security_barrier) AS SELECT 1 WITH LOCAL CHECK OPTION'), {
		kind: 'createView',
		name: ['s', 'v'],
		isOrReplace: true,
		persistence: 'temporary',
		isRecursive: false,
		columns: ['a', 'b'],
		options: [option('security_barrier', null)],
		query: selectOne,
		checkOption: 'local',
	});
	assert.deepStrictEqual(statementData('CREATE OR REPLACE RECURSIVE VIEW v (n) AS SELECT 1'), {
		kind: 'createView',
		name: ['v'],
		isOrReplace: true,
		persistence: 'permanent',
		isRecursive: true,
		columns: ['n'],
		options: [],
		query: selectOne,
		checkOption: null,
	});
	assert.equal((statementData('CREATE TEMPORARY RECURSIVE VIEW v (n) AS SELECT 1') as { persistence: unknown }).persistence, 'temporary');
	assertSameAst(['CREATE VIEW v AS SELECT 1 WITH CHECK OPTION', 'CREATE VIEW v AS SELECT 1 WITH CASCADED CHECK OPTION']);
	assertSameAst(['CREATE TEMP VIEW v AS SELECT 1', 'CREATE LOCAL TEMPORARY VIEW v AS SELECT 1']);
});

test('CREATE MATERIALIZED VIEW', () => {
	assert.deepStrictEqual(statementData('CREATE UNLOGGED MATERIALIZED VIEW IF NOT EXISTS s.m (a) USING heap WITH (fillfactor = 10) TABLESPACE ts AS SELECT * FROM u WITH NO DATA'), {
		kind: 'createMaterializedView',
		name: ['s', 'm'],
		isUnlogged: true,
		hasIfNotExists: true,
		columns: ['a'],
		accessMethod: 'heap',
		options: [option('fillfactor', integer(10))],
		tablespace: 'ts',
		query: selectFromU,
		hasData: false,
	});
	assertSameAst(['CREATE MATERIALIZED VIEW m AS SELECT 1 WITH DATA', 'CREATE MATERIALIZED VIEW m AS SELECT 1']);
});

test('CREATE TABLE AS', () => {
	assert.deepStrictEqual(statementData('CREATE TEMP TABLE IF NOT EXISTS s.t (a) USING heap WITH (fillfactor = 10) ON COMMIT DROP TABLESPACE ts AS SELECT * FROM u WITH NO DATA'), {
		kind: 'createTableAs',
		name: ['s', 't'],
		persistence: 'temporary',
		hasIfNotExists: true,
		columns: ['a'],
		accessMethod: 'heap',
		options: [option('fillfactor', integer(10))],
		onCommit: 'drop',
		tablespace: 'ts',
		query: selectFromU,
		hasData: false,
	});
	assertSameAst(['CREATE TABLE t AS SELECT 1 WITH DATA', 'CREATE TABLE t AS SELECT 1', 'CREATE TABLE t WITHOUT OIDS AS SELECT 1']);
	assert.deepStrictEqual((statementData('CREATE TABLE t AS (SELECT 1) ORDER BY 1') as { query: unknown }).query, select({ targets: [target(integer(1))], orderBy: [{ kind: 'sortItem', expression: integer(1), direction: 'asc', usingOperator: null, nulls: null }] }));
});

test('CREATE SEQUENCE with every option', () => {
	const sql = 'CREATE UNLOGGED SEQUENCE IF NOT EXISTS s.q AS smallint INCREMENT 2 MINVALUE -10 NO MINVALUE MAXVALUE 1.5 NO MAXVALUE START 3 RESTART CACHE 4 CYCLE NO CYCLE OWNED BY t.a LOGGED UNLOGGED SEQUENCE NAME s.n';
	assert.deepStrictEqual(statementData(sql), {
		kind: 'createSequence',
		name: ['s', 'q'],
		persistence: 'unlogged',
		hasIfNotExists: true,
		options: [
			{ kind: 'sequenceDataType', type: type(['int2']) },
			number('increment', integer(2)),
			number('minValue', integer(-10)),
			number('minValue', null),
			number('maxValue', { kind: 'numericLiteral', value: '1.5' }),
			number('maxValue', null),
			number('start', integer(3)),
			number('restart', null),
			number('cache', integer(4)),
			{ kind: 'sequenceCycle', isCyclic: true },
			{ kind: 'sequenceCycle', isCyclic: false },
			{ kind: 'sequenceOwnedBy', column: ['t', 'a'] },
			{ kind: 'sequencePersistence', persistence: 'logged' },
			{ kind: 'sequencePersistence', persistence: 'unlogged' },
			{ kind: 'sequenceNameOption', name: ['s', 'n'] },
		],
	});
	assert.deepStrictEqual(statementData('CREATE SEQUENCE q'), { kind: 'createSequence', name: ['q'], persistence: 'permanent', hasIfNotExists: false, options: [] });
	assertSameAst(['CREATE TEMP SEQUENCE q INCREMENT BY 2 START WITH 1', 'CREATE TEMPORARY SEQUENCE q INCREMENT 2 START 1']);
});

test('ALTER SEQUENCE', () => {
	assert.deepStrictEqual(statementData('ALTER SEQUENCE IF EXISTS s.q RESTART WITH 5 OWNED BY NONE'), {
		kind: 'alterSequence',
		name: ['s', 'q'],
		hasIfExists: true,
		options: [number('restart', integer(5)), { kind: 'sequenceOwnedBy', column: ['none'] }],
	});
	assertSameAst(['ALTER SEQUENCE q RESTART WITH 5', 'ALTER SEQUENCE q RESTART 5']);
});

test('CREATE STATISTICS and ALTER STATISTICS', () => {
	assert.deepStrictEqual(statementData('CREATE STATISTICS IF NOT EXISTS s.st (ndistinct, mcv) ON a, lower(b), (c + 1) FROM t'), {
		kind: 'createStatistics',
		name: ['s', 'st'],
		hasIfNotExists: true,
		statisticsKinds: ['ndistinct', 'mcv'],
		elements: [
			{ kind: 'statisticsElement', column: 'a', expression: null },
			{ kind: 'statisticsElement', column: null, expression: call(['lower'], [column('b')]) },
			{ kind: 'statisticsElement', column: null, expression: binary('+', column('c'), integer(1)) },
		],
		from: [relation(['t'])],
	});
	assert.deepStrictEqual(statementData('CREATE STATISTICS ON a, b FROM t'), {
		kind: 'createStatistics',
		name: null,
		hasIfNotExists: false,
		statisticsKinds: [],
		elements: [
			{ kind: 'statisticsElement', column: 'a', expression: null },
			{ kind: 'statisticsElement', column: 'b', expression: null },
		],
		from: [relation(['t'])],
	});
	assertSameAst(['CREATE STATISTICS st ON (a), b FROM t', 'CREATE STATISTICS st ON a, b FROM t']);
	assert.deepStrictEqual(statementData('ALTER STATISTICS IF EXISTS s.st SET STATISTICS 100'), { kind: 'alterStatistics', name: ['s', 'st'], hasIfExists: true, target: 100 });
	assert.deepStrictEqual(statementData('ALTER STATISTICS st SET STATISTICS DEFAULT'), { kind: 'alterStatistics', name: ['st'], hasIfExists: false, target: null });
});
