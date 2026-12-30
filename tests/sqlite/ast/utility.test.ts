import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSameAst, ast, binary, column, relation, statementData, string } from './helpers.ts';

test('transactions and savepoints', () => {
	assert.deepEqual(statementData('begin'), { kind: 'beginTransaction', mode: 'deferred' });
	assert.deepEqual(statementData('begin immediate transaction'), { kind: 'beginTransaction', mode: 'immediate' });
	assert.deepEqual(statementData('begin exclusive'), { kind: 'beginTransaction', mode: 'exclusive' });
	assertSameAst(['begin', 'begin deferred', 'begin transaction', 'begin deferred transaction name']);
	assertSameAst(['commit', 'end', 'commit transaction', 'end transaction t']);
	assert.deepEqual(statementData('commit'), { kind: 'commitTransaction' });
	assert.deepEqual(statementData('rollback transaction t'), { kind: 'rollbackTransaction' });
	assert.deepEqual(statementData('savepoint "Sp"'), { kind: 'savepoint', name: 'Sp' });
	assertSameAst(['release sp', 'release savepoint sp']);
	assert.deepEqual(statementData('release sp'), { kind: 'releaseSavepoint', name: 'sp' });
	assertSameAst(['rollback to sp', 'rollback transaction to savepoint sp']);
	assert.deepEqual(statementData('rollback to sp'), { kind: 'rollbackToSavepoint', name: 'sp' });
});

test('DROP names one object', () => {
	assert.deepEqual(statementData('drop table if exists main.T'), {
		kind: 'drop',
		objectType: 'table',
		objects: [{ kind: 'objectName', name: ['main', 'T'] }],
		hasIfExists: true,
	});
	assert.deepEqual(statementData('drop view v'), {
		kind: 'drop',
		objectType: 'view',
		objects: [{ kind: 'objectName', name: ['v'] }],
		hasIfExists: false,
	});
	assert.deepEqual(statementData('drop index i'), {
		kind: 'drop',
		objectType: 'index',
		objects: [{ kind: 'objectName', name: ['i'] }],
		hasIfExists: false,
	});
	assert.deepEqual(statementData('drop trigger "R"'), {
		kind: 'drop',
		objectType: 'trigger',
		objects: [{ kind: 'objectName', name: ['R'] }],
		hasIfExists: false,
	});
});

test('PRAGMA keeps the value as SQLite gives it to the pragma', () => {
	assert.deepEqual(statementData('pragma main.user_version'), {
		kind: 'pragma',
		name: ['main', 'user_version'],
		value: null,
	});
	assertSameAst(['pragma user_version = 5', 'pragma user_version(5)', 'pragma user_version = +5']);
	assert.deepEqual(statementData('pragma user_version = 5'), { kind: 'pragma', name: ['user_version'], value: '5' });
	assertSameAst(['pragma cache_size = -10', 'pragma cache_size(-10)']);
	assert.deepEqual(statementData('pragma cache_size = -10'), { kind: 'pragma', name: ['cache_size'], value: '-10' });
	assertSameAst(["pragma table_info('T')", 'pragma table_info("T")', 'pragma table_info = T']);
	assert.deepEqual(statementData('pragma table_info(T)'), { kind: 'pragma', name: ['table_info'], value: 'T' });
	assert.deepEqual(statementData('pragma foreign_keys = on'), { kind: 'pragma', name: ['foreign_keys'], value: 'on' });
	assert.deepEqual(statementData('pragma secure_delete = default'), {
		kind: 'pragma',
		name: ['secure_delete'],
		value: 'default',
	});
	assert.deepEqual(statementData('pragma journal_mode = delete'), {
		kind: 'pragma',
		name: ['journal_mode'],
		value: 'delete',
	});
	assert.deepEqual(statementData('pragma optimize(0x10002)'), { kind: 'pragma', name: ['optimize'], value: '0x10002' });
});

test('ATTACH and DETACH read a name as a string', () => {
	assert.deepEqual(statementData("attach database 'f.db' as aux key 'k'"), {
		kind: 'attach',
		file: string('f.db'),
		schema: string('aux'),
		key: string('k'),
	});
	assertSameAst([
		"attach 'f.db' as aux",
		"attach 'f.db' as 'aux'",
		'attach \'f.db\' as "aux"',
		"attach database 'f.db' as [aux]",
	]);
	// Only a whole name is a string: `f` in `f || '.db'` stays a column.
	assert.deepEqual(statementData("attach f || '.db' as s"), {
		kind: 'attach',
		file: binary('||', column('f'), string('.db')),
		schema: string('s'),
		key: null,
	});
	assertSameAst(['detach aux', "detach database 'aux'"]);
	assert.deepEqual(statementData('detach aux'), { kind: 'detach', schema: string('aux') });
});

test('VACUUM, REINDEX and ANALYZE', () => {
	assert.deepEqual(statementData('vacuum'), { kind: 'vacuum', schema: null, into: null });
	assert.deepEqual(statementData("vacuum aux into 'copy.db'"), {
		kind: 'vacuum',
		schema: 'aux',
		into: string('copy.db'),
	});
	assert.deepEqual(statementData('reindex'), { kind: 'reindex', name: null });
	assert.deepEqual(statementData('reindex s.i'), { kind: 'reindex', name: ['s', 'i'] });
	assert.deepEqual(statementData('analyze'), { kind: 'analyze', name: null });
	assert.deepEqual(statementData('analyze t'), { kind: 'analyze', name: ['t'] });
});

test('EXPLAIN holds the statement', () => {
	assert.deepEqual(statementData('explain delete from t'), {
		kind: 'explain',
		isQueryPlan: false,
		statement: { kind: 'delete', with: null, table: relation(['t']), where: null, returning: null },
	});
	assert.deepEqual(statementData('explain query plan pragma x'), {
		kind: 'explain',
		isQueryPlan: true,
		statement: { kind: 'pragma', name: ['x'], value: null },
	});
	const sql = 'explain  select 1';
	const node = ast(sql);
	assert.ok(node.kind === 'explain');
	assert.deepEqual([node.start, node.end, node.statement.start], [0, sql.length, 9]);
});
