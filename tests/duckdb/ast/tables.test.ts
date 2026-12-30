import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AstBuildError, type CreateTable } from '../../../dialects/duckdb/src/index.ts';
import { assertSameAst, ast, binary, column, integer, statementData } from './helpers.ts';

const comparison = (operator: string, value: number) => binary(operator, column('a'), integer(value));

function columnDefinition(name: string, fields: Record<string, unknown> = {}) {
	return {
		kind: 'columnDefinition',
		name,
		type: { kind: 'typeName', name: ['INTEGER'], modifiers: [] },
		collation: null,
		compression: null,
		default: null,
		generated: null,
		identity: null,
		notNull: null,
		explicitNull: null,
		checks: [],
		primaryKey: null,
		unique: null,
		references: [],
		...fields,
	};
}

test('each clause of a column has its field, and the items of a table are split by their kind', () => {
	const table = statementData(
		'create table t (a int not null constraint u unique check (a > 0) check (a < 9) references p references q (b) on delete cascade using compression zstd default 1, constraint c check (a > 1), like u including all, b int primary key, c int as (1) stored collate x)',
	) as Record<string, unknown>;
	const reference = {
		kind: 'columnForeignKey',
		name: null,
		table: ['p'],
		columns: [],
		match: 'simple',
		onUpdate: 'noAction',
		onDelete: 'noAction',
		attributes: [],
	};
	assert.deepEqual(table.columns, [
		columnDefinition('a', {
			notNull: { kind: 'columnNotNull', name: null },
			unique: { kind: 'columnUnique', name: 'u', options: [], attributes: [] },
			checks: [
				{ kind: 'columnCheck', name: null, expression: comparison('>', 0), isInheritable: true },
				{ kind: 'columnCheck', name: null, expression: comparison('<', 9), isInheritable: true },
			],
			references: [reference, { ...reference, table: ['q'], columns: ['b'], onDelete: 'cascade' }],
			compression: 'zstd',
			default: { kind: 'columnDefault', name: null, expression: integer(1) },
		}),
		columnDefinition('b', { primaryKey: { kind: 'columnPrimaryKey', name: null, options: [], attributes: [] } }),
		columnDefinition('c', {
			generated: { kind: 'columnGenerated', name: null, expression: integer(1), storage: 'stored' },
			collation: ['x'],
		}),
	]);
	assert.deepEqual(table.constraints, [{
		kind: 'checkConstraint',
		name: 'c',
		expression: comparison('>', 1),
		attributes: [],
	}]);
	assert.deepEqual(table.likes, [{
		kind: 'tableLike',
		table: ['u'],
		options: [{ kind: 'tableLikeOption', isIncluded: true, option: 'all' }],
	}]);
});

test('the last USING COMPRESSION of a column counts, as in DuckDB', () => {
	const table = ast('create table t (a int using compression zstd using compression rle)') as CreateTable;
	assert.equal(table.columns[0].compression, 'rle');
});

test('a repeated clause of a column', () => {
	assertSameAst([
		'create table t (a int not null null unique)',
		'create table t (a int not null null not null null unique unique)',
	]);
	for (const clauses of ['int default 1 default 2', 'int primary key primary key', 'text collate x collate y']) {
		assert.throws(() => ast(`create table t (a ${clauses})`), AstBuildError, clauses);
	}
});
