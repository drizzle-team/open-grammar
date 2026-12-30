import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AstBuildError } from '../../../dialects/postgres/src/ast/index.ts';
import {
	assertSameAst,
	ast,
	binary,
	column,
	integer,
	sequenceOptions,
	statementData,
	string,
	type,
} from './helpers.ts';

function alterTable(actions: unknown[], fields: Record<string, unknown> = {}) {
	return {
		kind: 'alterTable',
		objectType: 'table',
		name: ['t'],
		isOnly: false,
		hasIfExists: false,
		actions,
		...fields,
	};
}

/** The actions of `ALTER TABLE t <text>`. */
function actions(text: string): unknown {
	return (statementData(`ALTER TABLE t ${text}`) as { actions: unknown }).actions;
}

const columnDefinition = (name: string, columnType: unknown) => ({
	kind: 'columnDefinition',
	name,
	type: columnType,
	storage: null,
	compression: null,
	options: [],
	collation: null,
	default: null,
	generated: null,
	identity: null,
	notNull: null,
	explicitNull: null,
	checks: [],
	primaryKey: null,
	unique: null,
	references: [],
});
const option = (name: string, value: unknown) => ({ kind: 'definitionElement', namespace: null, name, value });

test('the object types, IF EXISTS and ONLY', () => {
	const drop = { kind: 'dropConstraint', name: 'c', hasIfExists: false, behavior: 'restrict' };
	assert.deepStrictEqual(
		statementData('ALTER TABLE IF EXISTS ONLY s.t DROP CONSTRAINT c'),
		alterTable([drop], { name: ['s', 't'], isOnly: true, hasIfExists: true }),
	);
	const forms: [string, string][] = [
		['INDEX', 'index'],
		['SEQUENCE', 'sequence'],
		['VIEW', 'view'],
		['MATERIALIZED VIEW', 'materializedView'],
		['FOREIGN TABLE', 'foreignTable'],
	];
	for (const [keyword, objectType] of forms) {
		assert.deepStrictEqual(
			statementData(`ALTER ${keyword} t SET TABLESPACE ts`),
			alterTable([{ kind: 'setTablespace', tablespace: 'ts' }], { objectType }),
		);
		assert.deepStrictEqual(
			statementData(`ALTER ${keyword} IF EXISTS t SET TABLESPACE ts`),
			alterTable([{ kind: 'setTablespace', tablespace: 'ts' }], { objectType, hasIfExists: true }),
		);
	}
	assertSameAst(['ALTER TABLE t * SET LOGGED', 'ALTER TABLE t SET LOGGED']);
});

test('ALL IN TABLESPACE', () => {
	assert.deepStrictEqual(statementData('ALTER TABLE ALL IN TABLESPACE a SET TABLESPACE b'), {
		kind: 'alterTableMoveAll',
		objectType: 'table',
		tablespace: 'a',
		roles: [],
		newTablespace: 'b',
		isNoWait: false,
	});
	const owned = (keyword: string) =>
		statementData(`ALTER ${keyword} ALL IN TABLESPACE a OWNED BY r, CURRENT_USER SET TABLESPACE b NOWAIT`) as {
			objectType: string;
			roles: unknown[];
			isNoWait: boolean;
		};
	for (
		const [keyword, objectType] of [
			['TABLE', 'table'],
			['INDEX', 'index'],
			['MATERIALIZED VIEW', 'materializedView'],
		]
	) {
		const statement = owned(keyword);
		assert.equal(statement.objectType, objectType);
		assert.deepStrictEqual(statement.roles, [
			{ kind: 'roleSpecification', roleType: 'name', name: 'r' },
			{ kind: 'roleSpecification', roleType: 'currentUser', name: null },
		]);
		assert.equal(statement.isNoWait, true);
	}
	assert.equal(
		(statementData('ALTER INDEX ALL IN TABLESPACE a SET TABLESPACE b') as { objectType: string }).objectType,
		'index',
	);
	assert.equal(
		(statementData('ALTER MATERIALIZED VIEW ALL IN TABLESPACE a SET TABLESPACE b') as { objectType: string })
			.objectType,
		'materializedView',
	);
});

test('column actions', () => {
	assert.deepStrictEqual(
		actions(
			'ADD COLUMN IF NOT EXISTS a int, ALTER a SET DEFAULT 1, ALTER COLUMN a DROP DEFAULT, ALTER a SET NOT NULL, ALTER a DROP NOT NULL, ALTER a SET EXPRESSION AS (b * 2), ALTER a DROP EXPRESSION IF EXISTS, ALTER a DROP EXPRESSION',
		),
		[
			{ kind: 'addColumn', hasIfNotExists: true, column: columnDefinition('a', type(['int4'])) },
			{ kind: 'alterColumnDefault', column: 'a', expression: integer(1) },
			{ kind: 'alterColumnDefault', column: 'a', expression: null },
			{ kind: 'alterColumnNotNull', column: 'a', isNotNull: true },
			{ kind: 'alterColumnNotNull', column: 'a', isNotNull: false },
			{ kind: 'setExpression', column: 'a', expression: binary('*', column('b'), integer(2)) },
			{ kind: 'dropExpression', column: 'a', hasIfExists: true },
			{ kind: 'dropExpression', column: 'a', hasIfExists: false },
		],
	);
	assert.deepStrictEqual(
		actions(
			'ALTER a SET STATISTICS -1, ALTER 2 SET STATISTICS DEFAULT, ALTER a SET (n_distinct = 5), ALTER a RESET (n_distinct), ALTER a SET STORAGE main, ALTER a SET COMPRESSION DEFAULT',
		),
		[
			{ kind: 'setStatistics', column: 'a', columnNumber: null, target: -1 },
			{ kind: 'setStatistics', column: null, columnNumber: 2, target: null },
			{ kind: 'alterColumnOptions', column: 'a', isReset: false, options: [option('n_distinct', integer(5))] },
			{ kind: 'alterColumnOptions', column: 'a', isReset: true, options: [option('n_distinct', null)] },
			{ kind: 'setStorage', column: 'a', storage: 'main' },
			{ kind: 'setCompression', column: 'a', compression: 'default' },
		],
	);
	assert.deepStrictEqual(
		actions('DROP COLUMN IF EXISTS a CASCADE, DROP b, ALTER c TYPE text COLLATE "C" USING c::text'),
		[
			{ kind: 'dropColumn', column: 'a', hasIfExists: true, behavior: 'cascade' },
			{ kind: 'dropColumn', column: 'b', hasIfExists: false, behavior: 'restrict' },
			{
				kind: 'alterColumnType',
				column: 'c',
				type: type(['text']),
				collation: ['C'],
				using: { kind: 'cast', expression: column('c'), type: type(['text']) },
			},
		],
	);
	assertSameAst(['ALTER TABLE t ADD a int', 'ALTER TABLE t ADD COLUMN a int']);
	assertSameAst(['ALTER TABLE t ADD IF NOT EXISTS a int', 'ALTER TABLE t ADD COLUMN IF NOT EXISTS a int']);
	assertSameAst(['ALTER TABLE t ALTER COLUMN a SET DATA TYPE int', 'ALTER TABLE t ALTER a TYPE int']);
	assertSameAst(['ALTER TABLE t DROP COLUMN a RESTRICT', 'ALTER TABLE t DROP a']);
});

test('identity actions', () => {
	assert.deepStrictEqual(
		actions(
			'ALTER a ADD GENERATED ALWAYS AS IDENTITY (MINVALUE 1 CACHE 5), ALTER a SET INCREMENT BY 2 RESTART SET GENERATED BY DEFAULT SET NO CYCLE, ALTER a DROP IDENTITY IF EXISTS, ALTER a DROP IDENTITY',
		),
		[
			{
				kind: 'addIdentity',
				column: 'a',
				generation: 'always',
				options: sequenceOptions({ minValue: integer(1), cache: integer(5) }),
			},
			{
				kind: 'setIdentity',
				column: 'a',
				generation: 'byDefault',
				options: sequenceOptions({ increment: integer(2), restart: 'start', isCyclic: false }),
			},
			{ kind: 'dropIdentity', column: 'a', hasIfExists: true },
			{ kind: 'dropIdentity', column: 'a', hasIfExists: false },
		],
	);
	assert.deepStrictEqual(actions('ALTER a RESTART WITH 7'), [{
		kind: 'setIdentity',
		column: 'a',
		generation: null,
		options: sequenceOptions({ restart: integer(7) }),
	}]);
	assertSameAst(['ALTER TABLE t ALTER a RESTART WITH 7', 'ALTER TABLE t ALTER a RESTART 7']);
	assertSameAst([
		'ALTER TABLE t ALTER a SET CYCLE SET GENERATED ALWAYS',
		'ALTER TABLE t ALTER a SET GENERATED ALWAYS SET CYCLE',
	]);
	for (
		const text of ['RESTART RESTART WITH 7', 'SET CYCLE SET NO CYCLE', 'SET GENERATED ALWAYS SET GENERATED BY DEFAULT']
	) {
		assert.throws(() => ast(`ALTER TABLE t ALTER a ${text}`), AstBuildError, text);
	}
});

test('constraint actions', () => {
	const alterConstraint = (fields: Record<string, unknown>) => ({
		kind: 'alterConstraint',
		name: 'c',
		deferral: null,
		isEnforced: null,
		isInheritable: null,
		...fields,
	});
	assert.deepStrictEqual(
		actions(
			'ADD CONSTRAINT c CHECK (a > 0), ALTER CONSTRAINT c DEFERRABLE INITIALLY DEFERRED, ALTER CONSTRAINT c INITIALLY IMMEDIATE, ALTER CONSTRAINT c NOT ENFORCED, ALTER CONSTRAINT c NO INHERIT, ALTER CONSTRAINT c INHERIT, ALTER CONSTRAINT c, VALIDATE CONSTRAINT c, DROP CONSTRAINT IF EXISTS c CASCADE',
		),
		[
			{
				kind: 'addConstraint',
				constraint: {
					kind: 'checkConstraint',
					name: 'c',
					expression: binary('>', column('a'), integer(0)),
					isInheritable: true,
					isEnforced: true,
					isValidated: true,
				},
			},
			alterConstraint({ deferral: 'initiallyDeferred' }),
			alterConstraint({ deferral: 'notDeferrable' }),
			alterConstraint({ isEnforced: false }),
			alterConstraint({ isInheritable: false }),
			alterConstraint({ isInheritable: true }),
			alterConstraint({}),
			{ kind: 'validateConstraint', name: 'c' },
			{ kind: 'dropConstraint', name: 'c', hasIfExists: true, behavior: 'cascade' },
		],
	);
	assert.deepStrictEqual(actions('ALTER CONSTRAINT c ENFORCED'), [alterConstraint({ isEnforced: true })]);
});

test('relation actions', () => {
	assert.deepStrictEqual(
		actions(
			'SET WITHOUT OIDS, CLUSTER ON i, SET WITHOUT CLUSTER, SET LOGGED, SET UNLOGGED, INHERIT s.p, NO INHERIT p, OF s.ty, NOT OF, OWNER TO r, SET ACCESS METHOD heap, SET ACCESS METHOD DEFAULT, SET (fillfactor = 50), RESET (fillfactor)',
		),
		[
			{ kind: 'setWithoutOids' },
			{ kind: 'setCluster', index: 'i' },
			{ kind: 'setCluster', index: null },
			{ kind: 'setPersistence', persistence: 'logged' },
			{ kind: 'setPersistence', persistence: 'unlogged' },
			{ kind: 'alterInherit', isRemoved: false, parent: ['s', 'p'] },
			{ kind: 'alterInherit', isRemoved: true, parent: ['p'] },
			{ kind: 'setOf', type: ['s', 'ty'] },
			{ kind: 'setOf', type: null },
			{ kind: 'setOwner', owner: { kind: 'roleSpecification', roleType: 'name', name: 'r' } },
			{ kind: 'setAccessMethod', accessMethod: 'heap' },
			{ kind: 'setAccessMethod', accessMethod: null },
			{ kind: 'alterRelationOptions', isReset: false, options: [option('fillfactor', integer(50))] },
			{ kind: 'alterRelationOptions', isReset: true, options: [option('fillfactor', null)] },
		],
	);
	assert.deepStrictEqual(
		actions(
			'REPLICA IDENTITY NOTHING, REPLICA IDENTITY FULL, REPLICA IDENTITY DEFAULT, REPLICA IDENTITY USING INDEX i',
		),
		[
			{ kind: 'setReplicaIdentity', identity: 'nothing', index: null },
			{ kind: 'setReplicaIdentity', identity: 'full', index: null },
			{ kind: 'setReplicaIdentity', identity: 'default', index: null },
			{ kind: 'setReplicaIdentity', identity: 'index', index: 'i' },
		],
	);
	assert.deepStrictEqual(
		actions(
			'ENABLE ROW LEVEL SECURITY, DISABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY, NO FORCE ROW LEVEL SECURITY',
		),
		[
			{ kind: 'setRowSecurity', setting: 'enable' },
			{ kind: 'setRowSecurity', setting: 'disable' },
			{ kind: 'setRowSecurity', setting: 'force' },
			{ kind: 'setRowSecurity', setting: 'noForce' },
		],
	);
});

test('trigger and rule states', () => {
	const trigger = (firing: string, selection: string, name: string | null) => ({
		kind: 'setTriggerState',
		firing,
		selection,
		trigger: name,
	});
	assert.deepStrictEqual(
		actions(
			'ENABLE TRIGGER g, ENABLE ALWAYS TRIGGER g, ENABLE REPLICA TRIGGER g, ENABLE TRIGGER ALL, ENABLE TRIGGER USER, DISABLE TRIGGER g, DISABLE TRIGGER ALL, DISABLE TRIGGER USER, ENABLE TRIGGER "all"',
		),
		[
			trigger('enabled', 'named', 'g'),
			trigger('always', 'named', 'g'),
			trigger('replica', 'named', 'g'),
			trigger('enabled', 'all', null),
			trigger('enabled', 'user', null),
			trigger('disabled', 'named', 'g'),
			trigger('disabled', 'all', null),
			trigger('disabled', 'user', null),
			trigger('enabled', 'named', 'all'),
		],
	);
	assert.deepStrictEqual(actions('ENABLE RULE r, ENABLE ALWAYS RULE r, ENABLE REPLICA RULE r, DISABLE RULE r'), [
		{ kind: 'setRuleState', firing: 'enabled', rule: 'r' },
		{ kind: 'setRuleState', firing: 'always', rule: 'r' },
		{ kind: 'setRuleState', firing: 'replica', rule: 'r' },
		{ kind: 'setRuleState', firing: 'disabled', rule: 'r' },
	]);
});

test('generic options of a foreign table and its columns', () => {
	const change = (action: string, name: string, value: unknown) => ({
		kind: 'genericOptionChange',
		action,
		name,
		value,
	});
	assert.deepStrictEqual(
		(statementData("ALTER FOREIGN TABLE t OPTIONS (ADD a '1', SET b '2', DROP c), ALTER x OPTIONS (d '3')") as {
			actions: unknown;
		}).actions,
		[
			{
				kind: 'alterGenericOptions',
				options: [change('add', 'a', string('1')), change('set', 'b', string('2')), change('drop', 'c', null)],
			},
			{ kind: 'alterColumnGenericOptions', column: 'x', options: [change('add', 'd', string('3'))] },
		],
	);
	assertSameAst(["ALTER FOREIGN TABLE t OPTIONS (ADD a '1')", "ALTER FOREIGN TABLE t OPTIONS (a '1')"]);
});

test('partition actions', () => {
	assert.deepStrictEqual(
		statementData("ALTER TABLE IF EXISTS t ATTACH PARTITION s.p FOR VALUES IN ('a')"),
		alterTable(
			[{
				kind: 'attachPartition',
				partition: ['s', 'p'],
				bound: { kind: 'listPartitionBound', values: [string('a')] },
			}],
			{ hasIfExists: true },
		),
	);
	assert.deepStrictEqual(actions('DETACH PARTITION p'), [{ kind: 'detachPartition', partition: ['p'], mode: null }]);
	assert.deepStrictEqual(actions('DETACH PARTITION p CONCURRENTLY'), [{
		kind: 'detachPartition',
		partition: ['p'],
		mode: 'concurrently',
	}]);
	assert.deepStrictEqual(actions('DETACH PARTITION p FINALIZE'), [{
		kind: 'detachPartition',
		partition: ['p'],
		mode: 'finalize',
	}]);
	assert.deepStrictEqual(
		statementData('ALTER INDEX i ATTACH PARTITION s.j'),
		alterTable([{ kind: 'attachPartition', partition: ['s', 'j'], bound: null }], { objectType: 'index', name: ['i'] }),
	);
});
