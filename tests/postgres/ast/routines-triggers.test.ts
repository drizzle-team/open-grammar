import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSameAst, binary, column, integer, relation, select, statementData, tail, target } from './helpers.ts';

function trigger(fields: Record<string, unknown>) {
	return {
		kind: 'createTrigger',
		hasOrReplace: false,
		isConstraint: false,
		name: 't',
		timing: 'before',
		events: ['insert'],
		updateColumns: [],
		table: ['x'],
		transitions: [],
		isForEachRow: false,
		when: null,
		function: ['f'],
		arguments: [],
		referencedTable: null,
		deferral: 'notDeferrable',
		...fields,
	};
}

test('CREATE TRIGGER with every clause', () => {
	assert.deepStrictEqual(
		statementData(
			"CREATE OR REPLACE TRIGGER t AFTER UPDATE OF a, b OR INSERT ON s.x REFERENCING NEW TABLE AS n OLD ROW o FOR EACH ROW WHEN (a > 0) EXECUTE FUNCTION s.f(1, 0x10, 'x', 1.5, Abc)",
		),
		trigger({
			hasOrReplace: true,
			timing: 'after',
			events: ['insert', 'update'],
			updateColumns: ['a', 'b'],
			table: ['s', 'x'],
			transitions: [
				{ kind: 'triggerTransition', row: 'new', isTable: true, name: 'n' },
				{ kind: 'triggerTransition', row: 'old', isTable: false, name: 'o' },
			],
			isForEachRow: true,
			when: binary('>', column('a'), integer(0)),
			function: ['s', 'f'],
			arguments: ['1', '16', 'x', '1.5', 'abc'],
		}),
	);
	assert.deepStrictEqual(
		statementData('CREATE TRIGGER t INSTEAD OF DELETE OR TRUNCATE ON x FOR EACH STATEMENT EXECUTE PROCEDURE f()'),
		trigger({ timing: 'insteadOf', events: ['delete', 'truncate'] }),
	);
});

test('one form for the spellings of a trigger', () => {
	assertSameAst([
		'CREATE TRIGGER t BEFORE INSERT ON x EXECUTE FUNCTION f()',
		'CREATE TRIGGER t BEFORE INSERT ON x EXECUTE PROCEDURE f()',
	]);
	assertSameAst([
		'CREATE TRIGGER t BEFORE INSERT ON x FOR ROW EXECUTE FUNCTION f()',
		'CREATE TRIGGER t BEFORE INSERT ON x FOR EACH ROW EXECUTE FUNCTION f()',
	]);
	assertSameAst([
		'CREATE TRIGGER t BEFORE INSERT ON x EXECUTE FUNCTION f()',
		'CREATE TRIGGER t BEFORE INSERT ON x FOR EACH STATEMENT EXECUTE FUNCTION f()',
	]);
	assertSameAst([
		'CREATE TRIGGER t BEFORE INSERT OR DELETE ON x EXECUTE FUNCTION f()',
		'CREATE TRIGGER t BEFORE DELETE OR INSERT ON x EXECUTE FUNCTION f()',
	]);
	assert.deepStrictEqual(
		statementData('CREATE TRIGGER t BEFORE UPDATE ON x EXECUTE FUNCTION f()'),
		trigger({ events: ['update'] }),
	);
	assertSameAst([
		'CREATE TRIGGER t BEFORE INSERT ON x EXECUTE FUNCTION f(1)',
		"CREATE TRIGGER t BEFORE INSERT ON x EXECUTE FUNCTION f('1')",
	]);
	assertSameAst([
		'CREATE TRIGGER t BEFORE INSERT ON x REFERENCING NEW TABLE AS n EXECUTE FUNCTION f()',
		'CREATE TRIGGER t BEFORE INSERT ON x REFERENCING NEW TABLE n EXECUTE FUNCTION f()',
	]);
});

test('CREATE CONSTRAINT TRIGGER with FROM and deferral', () => {
	assert.deepStrictEqual(
		statementData(
			'CREATE CONSTRAINT TRIGGER t AFTER INSERT ON x FROM s.y DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION f()',
		),
		trigger({
			isConstraint: true,
			timing: 'after',
			isForEachRow: true,
			referencedTable: ['s', 'y'],
			deferral: 'initiallyDeferred',
		}),
	);
	const deferral = (sql: string): unknown =>
		(statementData(`CREATE CONSTRAINT TRIGGER t AFTER INSERT ON x ${sql} FOR EACH ROW EXECUTE FUNCTION f()`) as {
			deferral: unknown;
		}).deferral;
	assert.equal(deferral('DEFERRABLE'), 'deferrable');
	assert.equal(deferral(''), 'notDeferrable');
	assertSameAst(['INITIALLY DEFERRED', 'DEFERRABLE INITIALLY DEFERRED'], deferral);
	assertSameAst(['', 'NOT DEFERRABLE INITIALLY IMMEDIATE ENFORCED'], deferral);
});

test('CREATE EVENT TRIGGER and ALTER EVENT TRIGGER', () => {
	assert.deepStrictEqual(
		statementData(
			"CREATE EVENT TRIGGER e ON ddl_command_start WHEN tag IN ('CREATE TABLE', 'DROP TABLE') AND x IN ('y') EXECUTE PROCEDURE s.f()",
		),
		{
			kind: 'createEventTrigger',
			name: 'e',
			event: 'ddl_command_start',
			conditions: [
				{ kind: 'eventTriggerCondition', variable: 'tag', values: ['CREATE TABLE', 'DROP TABLE'] },
				{ kind: 'eventTriggerCondition', variable: 'x', values: ['y'] },
			],
			function: ['s', 'f'],
		},
	);
	assertSameAst([
		'CREATE EVENT TRIGGER e ON sql_drop EXECUTE FUNCTION f()',
		'CREATE EVENT TRIGGER e ON sql_drop EXECUTE PROCEDURE f()',
	]);
	const firing = (sql: string): unknown =>
		(statementData(`ALTER EVENT TRIGGER e ${sql}`) as { firing: unknown }).firing;
	assert.deepStrictEqual(statementData('ALTER EVENT TRIGGER e DISABLE'), {
		kind: 'alterEventTrigger',
		name: 'e',
		firing: 'disabled',
	});
	assert.deepStrictEqual(['ENABLE', 'ENABLE REPLICA', 'ENABLE ALWAYS'].map(firing), ['origin', 'replica', 'always']);
});

test('CREATE RULE with one action, several actions and NOTHING', () => {
	assert.deepStrictEqual(
		statementData('CREATE OR REPLACE RULE r AS ON SELECT TO s.t WHERE a > 0 DO INSTEAD SELECT 1'),
		{
			kind: 'createRule',
			hasOrReplace: true,
			name: 'r',
			event: 'select',
			table: ['s', 't'],
			where: binary('>', column('a'), integer(0)),
			isInstead: true,
			actions: [select({ targets: [target(integer(1))] })],
		},
	);
	const rule = statementData('CREATE RULE r AS ON DELETE TO t DO (DELETE FROM y; ; INSERT INTO z DEFAULT VALUES)') as {
		event: string;
		isInstead: boolean;
		actions: unknown[];
	};
	assert.equal(rule.event, 'delete');
	assert.equal(rule.isInstead, false);
	assert.deepStrictEqual(rule.actions, [
		{ kind: 'delete', with: null, table: relation(['y']), using: [], where: null, returning: null },
		{
			kind: 'insert',
			with: null,
			table: { kind: 'insertTarget', name: ['z'] },
			alias: null,
			columns: [],
			overriding: null,
			query: null,
			onConflict: null,
			returning: null,
		},
	]);
	assert.equal(
		(statementData('CREATE RULE r AS ON UPDATE TO t DO UPDATE y SET a = 1') as { event: string }).event,
		'update',
	);
	assert.equal((statementData('CREATE RULE r AS ON INSERT TO t DO NOTHING') as { event: string }).event, 'insert');
	assertSameAst([
		'CREATE RULE r AS ON INSERT TO t DO NOTHING',
		'CREATE RULE r AS ON INSERT TO t DO ALSO NOTHING',
		'CREATE RULE r AS ON INSERT TO t DO ()',
	]);
	assert.deepStrictEqual(
		(statementData('CREATE RULE r AS ON INSERT TO t DO (VALUES (1))') as { actions: unknown[] }).actions,
		[{ kind: 'values', rows: [[integer(1)]], ...tail }],
	);
	assert.deepStrictEqual(
		(statementData("CREATE RULE r AS ON INSERT TO t DO ALSO NOTIFY c, 'p'") as { actions: unknown[] }).actions,
		[{ kind: 'notify', channel: 'c', payload: 'p' }],
	);
});
