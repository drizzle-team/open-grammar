import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Insert } from '../../../dialects/postgres/src/ast/index.ts';
import { alias, ast, binary, call, column, integer, relation, select, statementData, tail, target } from './helpers.ts';

const a = column('a');
const assignmentTarget = (name: string, indirection: unknown[] = []) => ({
	kind: 'assignmentTarget',
	name,
	indirection,
});
const assignment = (name: string, value: unknown) => ({ kind: 'assignment', target: assignmentTarget(name), value });
const returning = (targets: unknown[], aliases: unknown[] = []) => ({ kind: 'returning', aliases, targets });

test('INSERT with columns, OVERRIDING, VALUES and RETURNING', () => {
	assert.deepStrictEqual(
		statementData(
			'INSERT INTO s.t AS x (a, b.f) OVERRIDING USER VALUE VALUES (1, DEFAULT) RETURNING WITH (OLD AS o, NEW AS n) a',
		),
		{
			kind: 'insert',
			with: null,
			table: { kind: 'insertTarget', name: ['s', 't'] },
			alias: 'x',
			columns: [assignmentTarget('a'), assignmentTarget('b', [{ kind: 'fieldSelection', name: 'f' }])],
			overriding: 'user',
			query: { kind: 'values', rows: [[integer(1), { kind: 'default' }]], ...tail },
			onConflict: null,
			returning: returning([target(a)], [
				{ kind: 'returningAlias', row: 'old', name: 'o' },
				{ kind: 'returningAlias', row: 'new', name: 'n' },
			]),
		},
	);
});

test('the INSERT target has the range of the written table name', () => {
	const sql = 'INSERT INTO s . t AS x VALUES (1)';
	const { table } = ast(sql) as Insert;
	assert.equal(sql.slice(table.start, table.end), 's . t');
});

test('INSERT with DEFAULT VALUES and with a query', () => {
	const statement = statementData('WITH q AS (SELECT 1) INSERT INTO t DEFAULT VALUES') as {
		query: unknown;
		with: { queries: unknown[] };
	};
	assert.equal(statement.query, null);
	assert.equal(statement.with.queries.length, 1);
	assert.deepStrictEqual(
		(statementData('INSERT INTO t SELECT 1') as { query: unknown }).query,
		select({ targets: [target(integer(1))] }),
	);
});

test('ON CONFLICT targets and actions', () => {
	const onConflict = (sql: string): unknown =>
		(statementData(`INSERT INTO t VALUES (1) ${sql}`) as { onConflict: unknown }).onConflict;
	const element = (fields: Record<string, unknown>) => ({
		kind: 'indexElement',
		column: null,
		expression: null,
		collation: null,
		operatorClass: null,
		operatorClassOptions: [],
		direction: null,
		nulls: null,
		...fields,
	});
	assert.deepStrictEqual(
		onConflict('ON CONFLICT (a, (a), lower(b) COLLATE "C" text_pattern_ops DESC NULLS LAST) WHERE a > 0 DO NOTHING'),
		{
			kind: 'onConflict',
			target: {
				kind: 'conflictTarget',
				elements: [
					element({ column: 'a' }),
					element({ column: 'a' }),
					element({
						expression: call(['lower'], [column('b')]),
						collation: ['C'],
						operatorClass: ['text_pattern_ops'],
						direction: 'desc',
						nulls: 'last',
					}),
				],
				where: binary('>', a, integer(0)),
			},
			action: 'nothing',
			assignments: [],
			lockingStrength: null,
			where: null,
		},
	);
	assert.deepStrictEqual(onConflict('ON CONFLICT ON CONSTRAINT c DO UPDATE SET a = excluded.a WHERE t.a < 5'), {
		kind: 'onConflict',
		target: { kind: 'conflictConstraint', name: 'c' },
		action: 'update',
		assignments: [assignment('a', column('excluded', 'a'))],
		lockingStrength: null,
		where: binary('<', column('t', 'a'), integer(5)),
	});
	assert.deepStrictEqual(onConflict('ON CONFLICT (a) DO SELECT FOR UPDATE'), {
		kind: 'onConflict',
		target: { kind: 'conflictTarget', elements: [element({ column: 'a' })], where: null },
		action: 'select',
		assignments: [],
		lockingStrength: 'update',
		where: null,
	});
	assert.deepStrictEqual(
		(onConflict('ON CONFLICT (a opclass (k = 1)) DO NOTHING') as { target: { elements: unknown[] } }).target
			.elements[0],
		element({
			column: 'a',
			operatorClass: ['opclass'],
			operatorClassOptions: [{ kind: 'definitionElement', namespace: null, name: 'k', value: integer(1) }],
		}),
	);
});

test('option values of every kind', () => {
	const options = (text: string): unknown =>
		(statementData(`INSERT INTO t VALUES (1) ON CONFLICT (a opclass (${text})) DO NOTHING`) as {
			onConflict: { target: { elements: { operatorClassOptions: unknown }[] } };
		}).onConflict.target.elements[0].operatorClassOptions;
	const option = (name: string, value: unknown, namespace: string | null = null) => ({
		kind: 'definitionElement',
		namespace,
		name,
		value,
	});
	const columnType = {
		kind: 'typeName',
		name: ['s', 'c'],
		modifiers: [],
		arrayBounds: [],
		isSetOf: false,
		intervalFields: null,
		isColumnTypeReference: true,
	};
	assert.deepStrictEqual(options("k = s.c%TYPE, j = none, m = >, z = select, n = -1.5, q = 'x', w = abc, toast.f, e"), [
		option('k', columnType),
		option('j', { kind: 'keywordArgument', keyword: 'none' }),
		option('m', { kind: 'operatorArgument', operator: ['>'] }),
		option('z', { kind: 'keywordArgument', keyword: 'select' }),
		option('n', { kind: 'numericLiteral', value: '-1.5' }),
		option('q', { kind: 'stringLiteral', value: 'x' }),
		option('w', {
			kind: 'typeName',
			name: ['abc'],
			modifiers: [],
			arrayBounds: [],
			isSetOf: false,
			intervalFields: null,
			isColumnTypeReference: false,
		}),
		option('f', null, 'toast'),
		option('e', null),
	]);
});

test('UPDATE with multiple assignment, FROM and WHERE CURRENT OF', () => {
	assert.deepStrictEqual(
		statementData('UPDATE ONLY t AS x SET a[1] = 2, (b, c) = (SELECT 1, 2) FROM u WHERE CURRENT OF cur RETURNING *'),
		{
			kind: 'update',
			with: null,
			table: relation(['t'], { isOnly: true, alias: alias('x') }),
			assignments: [
				{
					kind: 'assignment',
					target: assignmentTarget('a', [{ kind: 'subscript', index: integer(1) }]),
					value: integer(2),
				},
				{
					kind: 'multipleAssignment',
					targets: [assignmentTarget('b'), assignmentTarget('c')],
					value: { kind: 'scalarSubquery', query: select({ targets: [target(integer(1)), target(integer(2))] }) },
				},
			],
			from: [relation(['u'])],
			where: { kind: 'currentOf', cursorName: 'cur' },
			returning: returning([target({ kind: 'allColumns', qualifier: [] })]),
		},
	);
});

test('DELETE with USING and WHERE', () => {
	assert.deepStrictEqual(statementData('DELETE FROM t USING u WHERE t.id = u.id'), {
		kind: 'delete',
		with: null,
		table: relation(['t']),
		using: [relation(['u'])],
		where: binary('=', column('t', 'id'), column('u', 'id')),
		returning: null,
	});
});

test('MERGE with every action', () => {
	const sql =
		'MERGE INTO t USING s ON t.id = s.id WHEN MATCHED AND t.a > 0 THEN UPDATE SET a = s.a WHEN MATCHED THEN DELETE WHEN NOT MATCHED BY SOURCE THEN DO NOTHING WHEN NOT MATCHED THEN INSERT (id) OVERRIDING SYSTEM VALUE VALUES (s.id) WHEN NOT MATCHED BY TARGET THEN INSERT DEFAULT VALUES RETURNING merge_action()';
	const when = (match: string, action: unknown, condition: unknown = null) => ({
		kind: 'mergeWhenClause',
		match,
		condition,
		action,
	});
	assert.deepStrictEqual(statementData(sql), {
		kind: 'merge',
		with: null,
		target: relation(['t']),
		source: relation(['s']),
		condition: binary('=', column('t', 'id'), column('s', 'id')),
		whenClauses: [
			when(
				'matched',
				{ kind: 'mergeUpdate', assignments: [assignment('a', column('s', 'a'))] },
				binary('>', column('t', 'a'), integer(0)),
			),
			when('matched', { kind: 'mergeDelete' }),
			when('notMatchedBySource', { kind: 'mergeDoNothing' }),
			when('notMatchedByTarget', {
				kind: 'mergeInsert',
				columns: [assignmentTarget('id')],
				overriding: 'system',
				values: [column('s', 'id')],
			}),
			when('notMatchedByTarget', { kind: 'mergeInsert', columns: [], overriding: null, values: null }),
		],
		returning: returning([target({ kind: 'mergeAction' })]),
	});
});
