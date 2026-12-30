import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Insert } from '../../../dialects/sqlite/src/index.ts';
import {
	alias,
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

const assignmentTarget = (name: string) => ({ kind: 'assignmentTarget', name });
const returning = (...targets: unknown[]) => ({ kind: 'returning', targets });

function insert(fields: Record<string, unknown>) {
	return {
		kind: 'insert',
		with: null,
		table: { kind: 'insertTarget', name: ['t'] },
		alias: null,
		columns: [],
		query: null,
		returning: null,
		conflictAction: null,
		upserts: [],
		...fields,
	};
}

const values = (...rows: unknown[][]) => ({ kind: 'values', rows, with: null });

test('INSERT with columns, an alias, a query and RETURNING', () => {
	assert.deepStrictEqual(
		statementData('insert into Main.T as X (a, "B") values (1, \'x\') returning a, *'),
		insert({
			table: { kind: 'insertTarget', name: ['Main', 'T'] },
			alias: 'X',
			columns: [assignmentTarget('a'), assignmentTarget('B')],
			query: values([integer(1), string('x')]),
			returning: returning(target(column('a')), target({ kind: 'allColumns', qualifier: [] })),
		}),
	);
	assert.deepStrictEqual(
		statementData('insert into t default values returning a'),
		insert({ returning: returning(target(column('a'))) }),
	);
	assert.deepStrictEqual(
		statementData('insert into t select 1'),
		insert({ query: select({ targets: [target(integer(1))] }) }),
	);
	const sql = 'insert into main.t as x values (1)';
	const statement = ast(sql) as Insert;
	assert.deepEqual([statement.table.start, statement.table.end], [sql.indexOf('main'), sql.indexOf(' as')]);
});

test('the conflict action of INSERT, and REPLACE is INSERT OR REPLACE', () => {
	for (const action of ['rollback', 'abort', 'fail', 'ignore', 'replace']) {
		assert.equal(
			(statementData(`insert or ${action} into t values (1)`) as { conflictAction: string }).conflictAction,
			action,
		);
	}
	assertSameAst(['replace into t values (1)', 'insert or replace into t values (1)']);
	assert.equal((statementData('insert into t values (1)') as { conflictAction: unknown }).conflictAction, null);
});

test('several ON CONFLICT clauses keep their order, targets and actions', () => {
	const element = (name: string, fields: Record<string, unknown> = {}) => ({
		kind: 'indexElement',
		column: name,
		expression: null,
		collation: null,
		direction: null,
		nulls: null,
		...fields,
	});
	assert.deepStrictEqual(
		statementData(
			'insert into t values (1) on conflict (a collate nocase desc, lower(b)) where c do nothing on conflict (d) do update set e = excluded.e where f on conflict do update set g = 1 returning a',
		),
		insert({
			query: values([integer(1)]),
			upserts: [
				{
					kind: 'onConflict',
					target: {
						kind: 'conflictTarget',
						elements: [element('a', { collation: ['nocase'], direction: 'desc' }), {
							...element('b'),
							column: null,
							expression: {
								kind: 'functionCall',
								name: ['lower'],
								arguments: [column('b')],
								hasStar: false,
								isDistinct: false,
								orderBy: [],
								filter: null,
								over: null,
							},
						}],
						where: column('c'),
					},
					action: 'nothing',
					assignments: [],
					where: null,
				},
				{
					kind: 'onConflict',
					target: { kind: 'conflictTarget', elements: [element('d')], where: null },
					action: 'update',
					assignments: [{ kind: 'assignment', target: assignmentTarget('e'), value: column('excluded', 'e') }],
					where: column('f'),
				},
				{
					kind: 'onConflict',
					target: null,
					action: 'update',
					assignments: [{ kind: 'assignment', target: assignmentTarget('g'), value: integer(1) }],
					where: null,
				},
			],
			returning: returning(target(column('a'))),
		}),
	);
	const nothing = statementData('insert into t values (1) on conflict do nothing returning *') as {
		upserts: unknown[];
		returning: unknown;
	};
	assert.deepStrictEqual(nothing.upserts, [{
		kind: 'onConflict',
		target: null,
		action: 'nothing',
		assignments: [],
		where: null,
	}]);
	assert.deepStrictEqual(nothing.returning, returning(target({ kind: 'allColumns', qualifier: [] })));
	assert.deepStrictEqual(
		(statementData('insert into t values (1) on conflict (a) do nothing returning a') as { returning: unknown })
			.returning,
		returning(target(column('a'))),
	);
	const sql = 'insert into t values (1) on conflict (a) do nothing on conflict do nothing';
	const statement = ast(sql) as Insert;
	assert.deepEqual(
		statement.upserts.map((clause) => sql.slice(clause.start, clause.end)),
		['on conflict (a) do nothing', 'on conflict do nothing'],
	);
});

test('UPDATE with a conflict action, an alias, an index clause, SET, FROM, WHERE and RETURNING', () => {
	assert.deepStrictEqual(
		statementData(
			'with c as (select 1) update or ignore main.t as x indexed by i set a = 1, (b, c) = (select 1, 2) from u where a > 0 returning b',
		),
		{
			kind: 'update',
			with: {
				kind: 'with',
				isRecursive: false,
				queries: [{
					kind: 'commonTableExpression',
					name: 'c',
					columns: [],
					materialized: null,
					query: select({ targets: [target(integer(1))] }),
				}],
			},
			table: relation(['main', 't'], { alias: alias('x'), indexedBy: 'i' }),
			assignments: [
				{ kind: 'assignment', target: assignmentTarget('a'), value: integer(1) },
				{
					kind: 'multipleAssignment',
					targets: [assignmentTarget('b'), assignmentTarget('c')],
					value: { kind: 'scalarSubquery', query: select({ targets: [target(integer(1)), target(integer(2))] }) },
				},
			],
			from: [relation(['u'])],
			where: binary('>', column('a'), integer(0)),
			returning: returning(target(column('b'))),
			conflictAction: 'ignore',
		},
	);
	assert.deepStrictEqual(
		(statementData('update t not indexed set a = 1') as { table: unknown }).table,
		relation(['t'], { canUseIndex: false }),
	);
	assert.deepStrictEqual((statementData('update t set (a) = (1)') as { assignments: unknown[] }).assignments, [{
		kind: 'multipleAssignment',
		targets: [assignmentTarget('a')],
		value: integer(1),
	}]);
});

test('DELETE with an index clause, WHERE and RETURNING', () => {
	assert.deepStrictEqual(statementData('delete from t as x not indexed where a returning a'), {
		kind: 'delete',
		with: null,
		table: relation(['t'], { alias: alias('x'), canUseIndex: false }),
		where: column('a'),
		returning: returning(target(column('a'))),
	});
	assert.deepStrictEqual(statementData('delete from t'), {
		kind: 'delete',
		with: null,
		table: relation(['t']),
		where: null,
		returning: null,
	});
	assert.deepStrictEqual(
		(statementData('delete from t returning 1') as { returning: unknown }).returning,
		returning(target(integer(1))),
	);
});
