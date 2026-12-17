import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CreateTable } from '../../../dialects/sqlite/src/index.ts';
import { assertSameAst, ast, binary, column, data, integer, relation, select, statementData, string, target } from './helpers.ts';

const textOf = (sql: string, node: { start: number; end: number }) => sql.slice(node.start, node.end);

const numeric = (value: string) => ({ kind: 'numericLiteral', value });
const type = (name: string, modifiers: unknown[] = []) => ({ kind: 'typeName', name, modifiers });

function columnDefinition(name: string, fields: Record<string, unknown> = {}) {
	return { kind: 'columnDefinition', name, type: null, collation: null, constraints: [], ...fields };
}

function elementsOf(sql: string): unknown[] {
	return (statementData(sql) as { elements: unknown[] }).elements;
}

function constraintsOf(definition: string): unknown[] {
	return (elementsOf(`create table t (a ${definition})`)[0] as { constraints: unknown[] }).constraints;
}

test('CREATE TABLE with its head and options', () => {
	assert.deepStrictEqual(statementData('create temp table if not exists Main."T" (a, B text) strict, without rowid'), {
		kind: 'createTable',
		name: ['Main', 'T'],
		hasIfNotExists: true,
		isTemporary: true,
		elements: [columnDefinition('a'), columnDefinition('B', { type: type('text') })],
		hasRowid: false,
		isStrict: true,
	});
	assertSameAst(['create temp table t (a)', 'create temporary table t (a)']);
	const plain = statementData("create table 't' (a)") as { name: unknown; isTemporary: boolean; hasRowid: boolean; isStrict: boolean };
	assert.deepEqual([plain.name, plain.isTemporary, plain.hasRowid, plain.isStrict], [['t'], false, true, false]);
	assert.deepStrictEqual(statementData('create table t as select 1'), { kind: 'createTableAs', name: ['t'], hasIfNotExists: false, isTemporary: false, query: select({ targets: [target(integer(1))] }) });
	assert.deepStrictEqual(statementData('create temp table if not exists t as select 1'), { kind: 'createTableAs', name: ['t'], hasIfNotExists: true, isTemporary: true, query: select({ targets: [target(integer(1))] }) });
});

test('a type is free text, and a column can have no type', () => {
	const types = elementsOf("create table t (a, b Unsigned Big INT, c 'my type'(10), d decimal(+10, -2), e float(1.5), f \"x\" 'y')").map((element) => (element as { type: unknown }).type);
	assert.deepStrictEqual(types, [null, type('Unsigned Big INT'), type('my type', [integer(10)]), type('decimal', [integer(10), integer(-2)]), type('float', [numeric('1.5')]), type('x y')]);
});

test('column constraints with conflict actions, names and their ranges', () => {
	assert.deepStrictEqual(constraintsOf('constraint "N" not null on conflict replace null primary key desc on conflict ignore autoincrement unique on conflict fail check (a > 0)'), [
		{ kind: 'columnNotNull', name: 'N', conflictAction: 'replace' },
		{ kind: 'columnNull', name: null, conflictAction: null },
		{ kind: 'columnPrimaryKey', name: null, direction: 'desc', conflictAction: 'ignore', isAutoincrement: true },
		{ kind: 'columnUnique', name: null, conflictAction: 'fail' },
		{ kind: 'columnCheck', name: null, expression: binary('>', column('a'), integer(0)) },
	]);
	assert.deepStrictEqual(constraintsOf('primary key asc on conflict rollback'), [{ kind: 'columnPrimaryKey', name: null, direction: 'asc', conflictAction: 'rollback', isAutoincrement: false }]);
	assert.deepStrictEqual(constraintsOf('constraint n null on conflict ignore'), [{ kind: 'columnNull', name: 'n', conflictAction: 'ignore' }]);
	assert.deepStrictEqual(constraintsOf('primary key on conflict abort'), [{ kind: 'columnPrimaryKey', name: null, direction: null, conflictAction: 'abort', isAutoincrement: false }]);
	const sql = 'create table t (a constraint c unique)';
	const created = ast(sql) as CreateTable;
	const unique = created.elements[0].kind === 'columnDefinition' ? created.elements[0].constraints[0] : undefined;
	assert.deepEqual([unique?.start, unique?.end], [sql.indexOf('constraint'), sql.indexOf(')')]);
});

test('DEFAULT forms: a word is a string, true and false are booleans, and a sign folds into a number', () => {
	const defaults = (definition: string) => constraintsOf(definition).map((constraint) => (constraint as { expression: unknown }).expression);
	assert.deepStrictEqual(defaults("default 1 default -1 default +1.5 default 'x' default (1 + 2) default abc default \"Q\" default true default FALSE default indexed default x'ab' default -'x' default current_time"), [
		integer(1),
		integer(-1),
		numeric('1.5'),
		string('x'),
		binary('+', integer(1), integer(2)),
		string('abc'),
		string('Q'),
		{ kind: 'booleanLiteral', value: true },
		{ kind: 'booleanLiteral', value: false },
		string('indexed'),
		{ kind: 'blobLiteral', value: 'ab' },
		{ kind: 'unaryExpression', operator: ['-'], operand: string('x') },
		{ kind: 'sqlValueFunction', function: 'currentTime' },
	]);
	const sql = 'create table t (a default -5)';
	const created = ast(sql) as CreateTable;
	const first = created.elements[0];
	const value = first.kind === 'columnDefinition' && first.constraints[0].kind === 'columnDefault' ? first.constraints[0].expression : undefined;
	assert.deepEqual([value?.start, value?.end], [sql.indexOf('-'), sql.indexOf('5') + 1]);
});

test('COLLATE is the collation of the column, and the last one wins', () => {
	assert.deepStrictEqual(elementsOf("create table t (a text collate nocase not null collate 'rtrim')"), [columnDefinition('a', { type: type('text'), collation: ['rtrim'], constraints: [{ kind: 'columnNotNull', name: null, conflictAction: null }] })]);
});

test('REFERENCES with columns and actions; MATCH and ON INSERT add nothing; a deferral clause is its own item', () => {
	assert.deepStrictEqual(constraintsOf('references P (x, y) match simple on insert cascade on delete set null on update set default on delete cascade deferrable initially deferred'), [
		{ kind: 'columnForeignKey', name: null, table: ['P'], columns: ['x', 'y'], onUpdate: 'setDefault', onDelete: 'cascade' },
		{ kind: 'columnDeferral', isDeferred: true },
	]);
	assertSameAst(['create table t (a references p)', 'create table t (a references p match full on insert restrict)']);
	assert.deepStrictEqual(constraintsOf('references p on update restrict on delete no action not deferrable initially deferred'), [
		{ kind: 'columnForeignKey', name: null, table: ['p'], columns: [], onUpdate: 'restrict', onDelete: 'noAction' },
		{ kind: 'columnDeferral', isDeferred: false },
	]);
	assert.deepStrictEqual(constraintsOf('deferrable initially immediate'), [{ kind: 'columnDeferral', isDeferred: false }]);
});

test('generated columns: STORED, VIRTUAL and the default VIRTUAL', () => {
	assert.deepStrictEqual(constraintsOf('generated always as (b) stored'), [{ kind: 'columnGenerated', name: null, expression: column('b'), storage: 'stored' }]);
	assert.deepStrictEqual(constraintsOf('as (b) VIRTUAL'), [{ kind: 'columnGenerated', name: null, expression: column('b'), storage: 'virtual' }]);
	assert.deepStrictEqual(constraintsOf('constraint g as (b) stored'), [{ kind: 'columnGenerated', name: 'g', expression: column('b'), storage: 'stored' }]);
	assertSameAst(['create table t (a as (b))', 'create table t (a generated always as (b) virtual)']);
});

test('a CONSTRAINT name names the constraint after it, also after COLLATE, and the second of two names wins', () => {
	assert.deepStrictEqual(constraintsOf('constraint x constraint y collate nocase check (1)'), [{ kind: 'columnCheck', name: 'y', expression: integer(1) }]);
	assert.deepStrictEqual(constraintsOf('not null constraint z'), [{ kind: 'columnNotNull', name: null, conflictAction: null }]);
});

test('table constraints with sorted columns, names, conflict actions and deferral', () => {
	const element = (name: string, fields: Record<string, unknown> = {}) => ({ kind: 'indexElement', column: name, expression: null, collation: null, direction: null, nulls: null, ...fields });
	assert.deepStrictEqual(
		elementsOf('create table t (a, b, constraint pk primary key (a collate nocase desc, b) on conflict replace, unique (b) constraint c check (a) on conflict ignore, constraint fk foreign key (a, b) references p (x, y) on delete cascade deferrable initially deferred, constraint orphan, foreign key (a) references q)').slice(2),
		[
			{ kind: 'primaryKeyConstraint', name: 'pk', columns: [element('a', { collation: ['nocase'], direction: 'desc' }), element('b')], isAutoincrement: false, conflictAction: 'replace' },
			{ kind: 'uniqueConstraint', name: null, columns: [element('b')], conflictAction: null },
			{ kind: 'checkConstraint', name: 'c', expression: column('a') },
			{ kind: 'foreignKeyConstraint', name: 'fk', columns: ['a', 'b'], referencedTable: ['p'], referencedColumns: ['x', 'y'], onUpdate: 'noAction', onDelete: 'cascade', isDeferred: true },
			{ kind: 'foreignKeyConstraint', name: null, columns: ['a'], referencedTable: ['q'], referencedColumns: [], onUpdate: 'noAction', onDelete: 'noAction', isDeferred: false },
		],
	);
	assert.deepStrictEqual(elementsOf('create table t (a integer, primary key (a autoincrement))').slice(1), [
		{ kind: 'primaryKeyConstraint', name: null, columns: [element('a')], isAutoincrement: true, conflictAction: null },
	]);
});

test('a string in the key of PRIMARY KEY and UNIQUE is a column name, as SQLite reads it, and an ON CONFLICT target keeps the string', () => {
	const element = (name: string, fields: Record<string, unknown> = {}) => ({ kind: 'indexElement', column: name, expression: null, collation: null, direction: null, nulls: null, ...fields });
	assert.deepStrictEqual(elementsOf("create table t (a, b, primary key ('a'), unique ('b' collate nocase desc))").slice(2), [
		{ kind: 'primaryKeyConstraint', name: null, columns: [element('a')], isAutoincrement: false, conflictAction: null },
		{ kind: 'uniqueConstraint', name: null, columns: [element('b', { collation: ['nocase'], direction: 'desc' })], conflictAction: null },
	]);
	const insert = statementData("insert into t values (1) on conflict ('a') do nothing") as { upserts: { target: { elements: unknown[] } }[] };
	assert.deepStrictEqual(insert.upserts[0].target.elements, [{ ...element('a'), column: null, expression: string('a') }]);
});

test('CREATE VIEW', () => {
	assert.deepEqual(statementData('create temp view if not exists s.v (a, "B") as select 1'), {
		kind: 'createView',
		isTemporary: true,
		hasIfNotExists: true,
		name: ['s', 'v'],
		columns: ['a', 'B'],
		query: select({ targets: [target(integer(1))] }),
	});
	assert.deepEqual(statementData('create view v as values (1)'), { kind: 'createView', isTemporary: false, hasIfNotExists: false, name: ['v'], columns: [], query: { kind: 'values', with: null, rows: [[integer(1)]] } });
});

test('CREATE INDEX: the table takes the schema of the index, and a string is a column', () => {
	assert.deepEqual(statementData("create unique index if not exists s.i on t (a desc, 'b' collate nocase, a + 1) where a > 0"), {
		kind: 'createIndex',
		isUnique: true,
		hasIfNotExists: true,
		name: ['s', 'i'],
		table: ['s', 't'],
		elements: [
			{ kind: 'indexElement', column: 'a', expression: null, collation: null, direction: 'desc', nulls: null },
			{ kind: 'indexElement', column: 'b', expression: null, collation: ['nocase'], direction: null, nulls: null },
			{ kind: 'indexElement', column: null, expression: binary('+', column('a'), integer(1)), collation: null, direction: null, nulls: null },
		],
		where: binary('>', column('a'), integer(0)),
	});
	assert.deepEqual(statementData('create index i on t (a)'), {
		kind: 'createIndex',
		isUnique: false,
		hasIfNotExists: false,
		name: ['i'],
		table: ['t'],
		elements: [{ kind: 'indexElement', column: 'a', expression: null, collation: null, direction: null, nulls: null }],
		where: null,
	});
});

test('CREATE VIRTUAL TABLE keeps the text of each argument and skips an empty one', () => {
	assert.deepEqual(statementData("create virtual table if not exists s.v using fts5(a b, tokenize = 'porter (x, y)', , (c, d))"), {
		kind: 'createVirtualTable',
		name: ['s', 'v'],
		hasIfNotExists: true,
		module: 'fts5',
		arguments: ['a b', "tokenize = 'porter (x, y)'", '(c, d)'],
	});
	assertSameAst(['create virtual table v using m', 'create virtual table v using m()', 'create virtual table v using m( , )']);
	assert.deepEqual(statementData('create virtual table v using m'), { kind: 'createVirtualTable', name: ['v'], hasIfNotExists: false, module: 'm', arguments: [] });
});

test('ALTER TABLE has one action, with the shapes of Postgres', () => {
	const alter = (action: unknown, name = ['t']) => ({ kind: 'alterTable', name, actions: [action] });
	assert.deepEqual(statementData('alter table s.t rename to "U"'), alter({ kind: 'renameTable', newName: 'U' }, ['s', 't']));
	assert.deepEqual(
		statementData('alter table t add column b text not null default 1'),
		alter({
			kind: 'addColumn',
			column: columnDefinition('b', {
				type: type('text'),
				constraints: [
					{ kind: 'columnNotNull', name: null, conflictAction: null },
					{ kind: 'columnDefault', name: null, expression: integer(1) },
				],
			}),
		}),
	);
	assertSameAst(['alter table t add b', 'alter table t add column b']);
	assert.deepEqual(statementData('alter table t add b'), alter({ kind: 'addColumn', column: columnDefinition('b') }));
	assertSameAst(['alter table t drop b', 'alter table t drop column b']);
	assert.deepEqual(statementData('alter table t drop b'), alter({ kind: 'dropColumn', column: 'b' }));
	assertSameAst(['alter table t rename b to c', 'alter table t rename column b to c']);
	assert.deepEqual(statementData('alter table t rename b to c'), alter({ kind: 'renameColumn', column: 'b', newName: 'c' }));
	assert.deepEqual(statementData('alter table t drop constraint c'), alter({ kind: 'dropConstraint', name: 'c' }));
	assertSameAst(['alter table t alter b drop not null', 'alter table t alter column b drop not null']);
	assert.deepEqual(statementData('alter table t alter b drop not null'), alter({ kind: 'dropNotNull', column: 'b' }));
	assert.deepEqual(statementData('alter table t alter b set not null on conflict ignore'), alter({ kind: 'setNotNull', column: 'b', conflictAction: 'ignore' }));
	assert.deepEqual(statementData('alter table t alter b set not null'), alter({ kind: 'setNotNull', column: 'b', conflictAction: null }));
	assertSameAst(['alter table t add constraint c check (b > 0)', 'alter table t add constraint c check (b > 0) on conflict fail']);
	assert.deepEqual(statementData('alter table t add constraint c check (b > 0)'), alter({ kind: 'addConstraint', constraint: { kind: 'checkConstraint', name: 'c', expression: binary('>', column('b'), integer(0)) } }));
	assert.deepEqual(statementData('alter table t add check (b)'), alter({ kind: 'addConstraint', constraint: { kind: 'checkConstraint', name: null, expression: column('b') } }));
});

test('CREATE TRIGGER holds the statements of its body', () => {
	const trigger = ast(
		'create temp trigger if not exists s.r after update of a, b on t for each row when new.a > 0 begin ' +
			'update or ignore u set x = new.a where y = 1; insert into u (x) select 1 on conflict do nothing; delete from u where x = old.a; select raise(ignore); end',
	);
	assert.deepEqual(data({ ...trigger, steps: [] }), {
		kind: 'createTrigger',
		isTemporary: true,
		hasIfNotExists: true,
		name: ['s', 'r'],
		timing: 'after',
		event: 'update',
		updateColumns: ['a', 'b'],
		table: ['t'],
		when: binary('>', column('new', 'a'), integer(0)),
		steps: [],
	});
	assert.ok(trigger.kind === 'createTrigger');
	assert.deepEqual(
		trigger.steps.map((step) => step.kind),
		['update', 'insert', 'delete', 'select'],
	);
	assert.deepEqual(data(trigger.steps[2]), { kind: 'delete', with: null, table: relation(['u']), where: binary('=', column('x'), column('old', 'a')), returning: null });
	assertSameAst(['create trigger r insert on t begin select 1; end', 'create trigger r before insert on t for each row begin select 1; end']);
	const plain = ast('create trigger r instead of delete on v begin select 1; end');
	assert.ok(plain.kind === 'createTrigger');
	assert.deepEqual([plain.timing, plain.event, plain.isTemporary, plain.name], ['insteadOf', 'delete', false, ['r']]);
	assert.equal(textOf('create trigger r instead of delete on v begin select 1; end', plain.steps[0]), 'select 1');
});

test('a trigger step keeps RETURNING, which SQLite accepts when the trigger exists and IF NOT EXISTS skips the statement', () => {
	const trigger = ast('create trigger if not exists r after insert on t begin insert into t values (1) returning a; end');
	assert.ok(trigger.kind === 'createTrigger' && trigger.steps[0].kind === 'insert');
	assert.deepEqual(data(trigger.steps[0].returning), { kind: 'returning', targets: [target(column('a'))] });
});
