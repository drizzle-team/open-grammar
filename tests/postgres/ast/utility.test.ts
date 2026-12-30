import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CreateTableAsExecute, SetStatement, SetValue } from '../../../dialects/postgres/src/ast/index.ts';
import { assertSameAst, ast, call, integer, select, statementData, string, target, type } from './helpers.ts';

const setValue = (name: string[], values: unknown[]) => ({ kind: 'setValue', name, values });
const set = (setting: unknown, isLocal = false) => ({ kind: 'set', isLocal, setting });
const selectOne = select({ targets: [target(integer(1))] });

test('SET with a list of values of every kind', () => {
	assert.deepStrictEqual(
		statementData("SET LOCAL a.b TO 1, -2.5, 'x', on, word"),
		set(
			setValue(['a', 'b'], [
				integer(1),
				{ kind: 'numericLiteral', value: '-2.5' },
				string('x'),
				string('on'),
				string('word'),
			]),
			true,
		),
	);
	assert.deepStrictEqual(statementData('SET x = NULL'), set(setValue(['x'], [{ kind: 'nullLiteral' }])));
	assert.deepStrictEqual(statementData('SET x TO DEFAULT'), set({ kind: 'setDefault', name: ['x'] }));
	assert.deepStrictEqual(statementData('SET x FROM CURRENT'), set({ kind: 'setFromCurrent', name: ['x'] }));
});

test('the special SET forms use the name of their parameter', () => {
	assert.deepStrictEqual(statementData("SET TIME ZONE 'UTC'"), set(setValue(['timezone'], [string('UTC')])));
	assert.deepStrictEqual(statementData('SET TIME ZONE -8'), set(setValue(['timezone'], [integer(-8)])));
	assert.deepStrictEqual(
		statementData("SET TIME ZONE INTERVAL '-08:00' HOUR TO MINUTE"),
		set(
			setValue(['timezone'], [{
				kind: 'cast',
				expression: string('-08:00'),
				type: type(['interval'], { intervalFields: 'hourToMinute' }),
			}]),
		),
	);
	assert.deepStrictEqual(statementData("SET SCHEMA 'public'"), set(setValue(['search_path'], [string('public')])));
	assert.deepStrictEqual(statementData("SET NAMES 'utf8'"), set(setValue(['client_encoding'], [string('utf8')])));
	assert.deepStrictEqual(statementData('SET ROLE admin'), set(setValue(['role'], [string('admin')])));
	assert.deepStrictEqual(
		statementData("SET SESSION AUTHORIZATION 'u'"),
		set(setValue(['session_authorization'], [string('u')])),
	);
	assert.deepStrictEqual(statementData('SET XML OPTION CONTENT'), set(setValue(['xmloption'], [string('CONTENT')])));
	assert.deepStrictEqual(
		statementData("SET TRANSACTION SNAPSHOT '0001'"),
		set({ kind: 'setTransactionSnapshot', snapshot: '0001' }),
	);
});

test('spellings of one setting give one AST', () => {
	assertSameAst(['SET x = 1', 'SET x TO 1', 'SET SESSION x = 1', 'set X to 1']);
	assertSameAst(["SET x = 'on'", 'SET x = on', 'SET x = "on"']);
	assertSameAst(["SET TIME ZONE 'UTC'", "SET timezone = 'UTC'", 'SET TIME ZONE "UTC"']);
	assertSameAst(['SET TIME ZONE DEFAULT', 'SET TIME ZONE LOCAL', 'SET timezone TO DEFAULT']);
	assertSameAst(['SET NAMES', 'SET NAMES DEFAULT', 'SET client_encoding = DEFAULT']);
	assertSameAst(['SET ROLE admin', "SET role = 'admin'"]);
	assertSameAst(["SET SCHEMA 'x'", "SET search_path = 'x'"]);
	assertSameAst(['SET SESSION AUTHORIZATION DEFAULT', 'SET session_authorization TO DEFAULT']);
});

test('the last one of a repeated transaction mode counts, as in Postgres', () => {
	const { isolationLevel, isReadOnly, isDeferrable } = statementData(
		'BEGIN ISOLATION LEVEL SERIALIZABLE ISOLATION LEVEL READ COMMITTED READ ONLY READ WRITE DEFERRABLE NOT DEFERRABLE',
	) as Record<string, unknown>;
	assert.deepEqual({ isolationLevel, isReadOnly, isDeferrable }, {
		isolationLevel: 'readCommitted',
		isReadOnly: false,
		isDeferrable: false,
	});
});

test('SET TRANSACTION and SESSION CHARACTERISTICS have the modes as fields', () => {
	assert.deepStrictEqual(
		statementData('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ WRITE NOT DEFERRABLE'),
		set({
			kind: 'setTransaction',
			isSessionDefault: false,
			isolationLevel: 'repeatableRead',
			isReadOnly: false,
			isDeferrable: false,
		}),
	);
	assert.deepStrictEqual(
		statementData('SET SESSION CHARACTERISTICS AS TRANSACTION ISOLATION LEVEL READ UNCOMMITTED'),
		set({
			kind: 'setTransaction',
			isSessionDefault: true,
			isolationLevel: 'readUncommitted',
			isReadOnly: null,
			isDeferrable: null,
		}),
	);
	assertSameAst(['SET TRANSACTION READ ONLY, DEFERRABLE', 'SET TRANSACTION DEFERRABLE, READ ONLY']);
});

test('RESET, SHOW and ALTER SYSTEM', () => {
	assert.deepStrictEqual(statementData('RESET ALL'), { kind: 'reset', setting: { kind: 'resetAllSettings' } });
	assert.deepStrictEqual(statementData('RESET a.b'), {
		kind: 'reset',
		setting: { kind: 'resetSetting', name: ['a', 'b'] },
	});
	assertSameAst(['RESET TIME ZONE', 'RESET timezone']);
	assertSameAst(['RESET TRANSACTION ISOLATION LEVEL', 'RESET transaction_isolation']);
	assertSameAst(['RESET SESSION AUTHORIZATION', 'RESET session_authorization']);
	assert.deepStrictEqual(statementData('SHOW a.b'), { kind: 'show', name: ['a', 'b'] });
	assertSameAst(['SHOW TIME ZONE', 'SHOW timezone']);
	assertSameAst(['SHOW TRANSACTION ISOLATION LEVEL', 'SHOW transaction_isolation']);
	assertSameAst(['SHOW SESSION AUTHORIZATION', 'SHOW session_authorization']);
	assertSameAst(['SHOW ALL', 'SHOW "all"']);
	assert.deepStrictEqual(statementData("ALTER SYSTEM SET work_mem = '4MB'"), {
		kind: 'alterSystem',
		setting: setValue(['work_mem'], [string('4MB')]),
	});
	assert.deepStrictEqual(statementData('ALTER SYSTEM RESET ALL'), {
		kind: 'alterSystem',
		setting: { kind: 'resetAllSettings' },
	});
});

test('SET CONSTRAINTS', () => {
	assert.deepStrictEqual(statementData('SET CONSTRAINTS ALL DEFERRED'), {
		kind: 'setConstraints',
		constraints: [],
		isDeferred: true,
	});
	assert.deepStrictEqual(statementData('SET CONSTRAINTS s.c, d IMMEDIATE'), {
		kind: 'setConstraints',
		constraints: [['s', 'c'], ['d']],
		isDeferred: false,
	});
});

test('transaction statements', () => {
	assert.deepStrictEqual(statementData('BEGIN ISOLATION LEVEL SERIALIZABLE, READ ONLY DEFERRABLE'), {
		kind: 'beginTransaction',
		isolationLevel: 'serializable',
		isReadOnly: true,
		isDeferrable: true,
	});
	assert.deepStrictEqual(statementData('BEGIN READ ONLY, READ ONLY, READ WRITE'), {
		kind: 'beginTransaction',
		isolationLevel: null,
		isReadOnly: false,
		isDeferrable: null,
	});
	assert.deepStrictEqual(statementData('COMMIT AND CHAIN'), { kind: 'commitTransaction', isChained: true });
	assert.deepStrictEqual(statementData('ROLLBACK'), { kind: 'rollbackTransaction', isChained: false });
	assert.deepStrictEqual(statementData('SAVEPOINT s'), { kind: 'savepoint', name: 's' });
	assert.deepStrictEqual(statementData('RELEASE SAVEPOINT s'), { kind: 'releaseSavepoint', name: 's' });
	assert.deepStrictEqual(statementData('ROLLBACK TO SAVEPOINT s'), { kind: 'rollbackToSavepoint', name: 's' });
	assert.deepStrictEqual(statementData("PREPARE TRANSACTION 'g'"), { kind: 'prepareTransaction', transactionId: 'g' });
	assert.deepStrictEqual(statementData("COMMIT PREPARED 'g'"), { kind: 'commitPrepared', transactionId: 'g' });
	assert.deepStrictEqual(statementData("ROLLBACK PREPARED 'g'"), { kind: 'rollbackPrepared', transactionId: 'g' });
});

test('spellings of one transaction statement give one AST', () => {
	assertSameAst([
		'BEGIN READ ONLY',
		'BEGIN WORK READ ONLY',
		'BEGIN TRANSACTION READ ONLY',
		'START TRANSACTION READ ONLY',
	]);
	assertSameAst(['COMMIT', 'COMMIT WORK', 'END', 'END TRANSACTION', 'COMMIT AND NO CHAIN']);
	assertSameAst(['ROLLBACK AND CHAIN', 'ABORT AND CHAIN', 'ROLLBACK WORK AND CHAIN']);
	assertSameAst(['RELEASE SAVEPOINT s', 'RELEASE s']);
	assertSameAst(['ROLLBACK TO SAVEPOINT s', 'ROLLBACK TO s', 'ROLLBACK WORK TO s']);
	assertSameAst(['BEGIN ISOLATION LEVEL SERIALIZABLE, READ ONLY', 'BEGIN ISOLATION LEVEL SERIALIZABLE READ ONLY']);
});

test('DECLARE CURSOR with options', () => {
	assert.deepStrictEqual(statementData('DECLARE c BINARY NO SCROLL INSENSITIVE CURSOR WITH HOLD FOR SELECT 1'), {
		kind: 'declareCursor',
		name: 'c',
		options: ['binary', 'noScroll', 'insensitive'],
		isHold: true,
		query: selectOne,
	});
	assertSameAst(['DECLARE c SCROLL CURSOR FOR SELECT 1', 'DECLARE c SCROLL CURSOR WITHOUT HOLD FOR SELECT 1']);
	assertSameAst(['DECLARE c SCROLL BINARY CURSOR FOR SELECT 1', 'DECLARE c BINARY SCROLL SCROLL CURSOR FOR SELECT 1']);
	assert.deepStrictEqual(
		(statementData('DECLARE c NO SCROLL ASENSITIVE SCROLL CURSOR FOR SELECT 1') as { options: unknown }).options,
		['scroll', 'noScroll', 'asensitive'],
	);
});

test('FETCH and MOVE directions', () => {
	const fetch = (direction: string, count: number | null, isMove = false) => ({
		kind: 'fetch',
		isMove,
		direction,
		count,
		cursorName: 'c',
	});
	assert.deepStrictEqual(statementData('FETCH c'), fetch('forward', 1));
	assert.deepStrictEqual(statementData('MOVE BACKWARD ALL IN c'), fetch('backward', null, true));
	assert.deepStrictEqual(statementData('FETCH RELATIVE -2 FROM c'), fetch('relative', -2));
	assert.deepStrictEqual(statementData('FETCH ABSOLUTE 3 c'), fetch('absolute', 3));
	assertSameAst([
		'FETCH c',
		'FETCH FROM c',
		'FETCH NEXT c',
		'FETCH FORWARD IN c',
		'FETCH 1 c',
		'FETCH FORWARD 1 FROM c',
	]);
	assertSameAst(['FETCH PRIOR c', 'FETCH BACKWARD c', 'FETCH BACKWARD 1 c']);
	assertSameAst(['FETCH FIRST c', 'FETCH ABSOLUTE 1 c']);
	assertSameAst(['FETCH LAST c', 'FETCH ABSOLUTE -1 c']);
	assertSameAst(['FETCH ALL c', 'FETCH FORWARD ALL c']);
});

test('CLOSE', () => {
	assert.deepStrictEqual(statementData('CLOSE c'), { kind: 'closeCursor', name: 'c' });
	assert.deepStrictEqual(statementData('CLOSE ALL'), { kind: 'closeCursor', name: null });
});

test('PREPARE, EXECUTE and DEALLOCATE', () => {
	assert.deepStrictEqual(statementData('PREPARE p (int, text) AS SELECT 1'), {
		kind: 'prepare',
		name: 'p',
		parameterTypes: [type(['int4']), type(['text'])],
		statement: selectOne,
	});
	assert.deepStrictEqual(statementData("EXECUTE p (1, 'a')"), {
		kind: 'execute',
		name: 'p',
		parameters: [integer(1), string('a')],
	});
	assert.deepStrictEqual(statementData('DEALLOCATE p'), { kind: 'deallocate', name: 'p' });
	assertSameAst(['DEALLOCATE p', 'DEALLOCATE PREPARE p']);
	assertSameAst(['DEALLOCATE ALL', 'DEALLOCATE PREPARE ALL']);
	assert.deepStrictEqual(statementData('DEALLOCATE ALL'), { kind: 'deallocate', name: null });
});

test('CREATE TABLE AS EXECUTE', () => {
	assert.deepStrictEqual(
		statementData(
			'CREATE TEMP TABLE IF NOT EXISTS s.t (a) USING heap WITH (fillfactor = 70) ON COMMIT DROP TABLESPACE ts AS EXECUTE p (1) WITH NO DATA',
		),
		{
			kind: 'createTableAsExecute',
			name: ['s', 't'],
			persistence: 'temporary',
			hasIfNotExists: true,
			columns: ['a'],
			accessMethod: 'heap',
			options: [{ kind: 'definitionElement', namespace: null, name: 'fillfactor', value: integer(70) }],
			onCommit: 'drop',
			tablespace: 'ts',
			execute: { kind: 'execute', name: 'p', parameters: [integer(1)] },
			hasData: false,
		},
	);
	const sql = 'CREATE TABLE t AS EXECUTE p (1)';
	const execute = (ast(sql) as CreateTableAsExecute).execute;
	assert.equal(sql.slice(execute.start, execute.end), 'EXECUTE p (1)');
});

test('DO keeps the body as a string', () => {
	assert.deepStrictEqual(statementData('DO LANGUAGE plpgsql $$ BEGIN NULL; END $$'), {
		kind: 'do',
		bodies: [' BEGIN NULL; END '],
		languages: ['plpgsql'],
	});
	assert.deepStrictEqual(statementData("DO 'select 1'"), { kind: 'do', bodies: ['select 1'], languages: [] });
	assertSameAst(["DO 'x' LANGUAGE sql", "DO LANGUAGE 'sql' 'x'"]);
});

test('DO keeps a repeated body and language, which the raw parser accepts', () => {
	assert.deepStrictEqual(statementData("DO 'a' LANGUAGE sql 'b' LANGUAGE plpgsql"), {
		kind: 'do',
		bodies: ['a', 'b'],
		languages: ['sql', 'plpgsql'],
	});
	assert.deepStrictEqual(statementData('DO LANGUAGE sql'), { kind: 'do', bodies: [], languages: ['sql'] });
});

test('CALL, LISTEN, UNLISTEN, NOTIFY, LOAD and WAIT', () => {
	assert.deepStrictEqual(statementData('CALL s.p(1, a => 2)'), {
		kind: 'call',
		function: call(['s', 'p'], [integer(1), { kind: 'namedArgument', name: 'a', value: integer(2) }]),
	});
	assert.deepStrictEqual(statementData('LISTEN ch'), { kind: 'listen', channel: 'ch' });
	assert.deepStrictEqual(statementData('UNLISTEN ch'), { kind: 'unlisten', channel: 'ch' });
	assert.deepStrictEqual(statementData('UNLISTEN *'), { kind: 'unlisten', channel: null });
	assert.deepStrictEqual(statementData("NOTIFY ch, 'hi'"), { kind: 'notify', channel: 'ch', payload: 'hi' });
	assert.deepStrictEqual(statementData('NOTIFY ch'), { kind: 'notify', channel: 'ch', payload: null });
	assert.deepStrictEqual(statementData("LOAD 'lib'"), { kind: 'load', fileName: 'lib' });
	assert.deepStrictEqual(statementData("WAIT FOR LSN '0/1' WITH (TIMEOUT '1s', NO_THROW)"), {
		kind: 'waitForLsn',
		lsn: '0/1',
		options: [
			{ kind: 'utilityOption', name: 'timeout', value: string('1s') },
			{ kind: 'utilityOption', name: 'no_throw', value: null },
		],
	});
});

test('a setting statement and its setting have the offsets of their CST nodes', () => {
	const sql = 'SET LOCAL x = 1';
	const statement = ast(sql) as SetStatement;
	assert.equal(statement.start, 0);
	assert.equal(statement.end, sql.length);
	assert.equal(statement.setting.start, 'SET LOCAL '.length);
	assert.equal((statement.setting as SetValue).values[0].start, sql.length - 1);
});
