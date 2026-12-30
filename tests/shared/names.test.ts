import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAst } from '../../dialects/postgres/src/ast/index.ts';
import type { Statement } from '../../dialects/postgres/src/ast/types/statement.ts';
import { parse } from '../../dialects/postgres/src/dialect.ts';
import { type AstNode, utils } from '../../dialects/postgres/src/index.ts';
import type { SchemaDescription } from '../../shared/names/index.ts';

const { analyze } = utils.names;
const { findAll } = utils.ast;

function astOf(sql: string): Statement {
	const result = parse(sql);
	assert.deepEqual(result.errors, [], sql);
	return buildAst(sql, result.statements[0]);
}

const schema: SchemaDescription = {
	schemas: [
		{
			name: 'public',
			relations: [
				{ name: 't', kind: 'table', columns: [{ name: 'id' }, { name: 'a' }, { name: 'b' }, { name: 'c' }] },
				{ name: 'u', kind: 'table', columns: [{ name: 'id' }, { name: 'a' }, { name: 'd' }, { name: 't_id' }] },
				{ name: 'tv', kind: 'view', columns: [{ name: 'id' }, { name: 'a' }] },
			],
			functions: [],
		},
		{
			name: 'other',
			relations: [{ name: 't', kind: 'table', columns: [{ name: 'id' }, { name: 'e' }] }],
			functions: [],
		},
	],
};

/** The resolution kinds of the column references, as `name=kind`, in source order. */
function columnKinds(sql: string, options: { schema?: SchemaDescription } = { schema }): string[] {
	const ast = astOf(sql);
	const analysis = analyze(ast, options);
	return findAll(ast, 'columnReference').map((node) => `${node.name.join('.')}=${analysis.resolve(node).kind}`);
}

/** The status of each relation in FROM, as `name:status`. */
function relationStatuses(sql: string, description: SchemaDescription): string[] {
	const ast = astOf(sql);
	const analysis = analyze(ast, { schema: description });
	return findAll(ast, 'relation').map((node) => {
		const result = analysis.resolve(node);
		return `${node.name.join('.')}:${result.kind === 'relation' ? result.status : result.kind}`;
	});
}

test('without a schema, a name that depends on the columns of a table is unknown', () => {
	assert.deepEqual(columnKinds('select a, t.a, s.x, s.y from t, (select 1 as x) s', {}), [
		'a=unknown',
		't.a=unknown',
		's.x=column',
		's.y=unknown',
	]);
	assert.deepEqual(columnKinds('select a from t join u on true', {}), ['a=unknown']);
});

test('a partial relation, a partial schema and a partial description prove only what they list', () => {
	const partial: SchemaDescription = {
		schemas: [
			{
				...schema.schemas[0],
				relations: schema.schemas[0].relations.map((
					relation,
				) => (relation.name === 't' ? { ...relation, isPartial: true } : relation)),
			},
			{ ...schema.schemas[1], isPartial: true },
		],
	};
	assert.deepEqual(columnKinds('select a, nope, t.nope from t', { schema: partial }), [
		'a=unknown',
		'nope=unknown',
		't.nope=unknown',
	]);
	assert.deepEqual(columnKinds('select nope from u', { schema: partial }), ['nope=unresolved']);
	assert.deepEqual(relationStatuses('select * from other.t, other.nope, nope', partial), [
		'other.t:found',
		'other.nope:unknown',
		'nope:missing',
	]);
	assert.deepEqual(relationStatuses('select * from nope', { ...partial, searchPath: ['public', 'other'] }), [
		'nope:unknown',
	]);
	const unordered: SchemaDescription = {
		schemas: [{
			...schema.schemas[0],
			relations: [{ name: 't', kind: 'table', columns: [{ name: 'id' }, { name: 'a' }], isColumnOrderKnown: false }],
		}],
	};
	assert.deepEqual(columnKinds('select x, a from t as r(x)', { schema: unordered }), ['x=unknown', 'a=unknown']);
	assert.deepEqual(columnKinds('select a, nope from t', { schema: unordered }), ['a=column', 'nope=unresolved']);
});

test('with a search path that is not known, a relation name of two schemas is unknown', () => {
	const uncertain: SchemaDescription = { ...schema, isSearchPathKnown: false };
	assert.deepEqual(relationStatuses('select * from t, u, other.t, nope', uncertain), [
		't:unknown',
		'u:found',
		'other.t:found',
		'nope:missing',
	]);
	assert.deepEqual(relationStatuses('select * from nope', { ...uncertain, isPartial: true }), ['nope:unknown']);
	assert.deepEqual(columnKinds('select nope from t', { schema: uncertain }), ['nope=unknown']);
});

test('scopeOf gives the relations of a level and its parents, and referencesTo finds the uses', () => {
	const sql =
		'with c as (select id from t) select x.id, c.id from u as x join c on c.id = x.id where exists (select 1 from tv where tv.a = x.a)';
	const ast = astOf(sql);
	const analysis = analyze(ast, { schema });
	const inner = findAll(ast, 'columnReference').find((node) => node.name.join('.') === 'tv.a') as AstNode;
	const scope = analysis.scopeOf(inner);
	assert.deepEqual(
		scope?.relations.map((relation) => `${relation.kind}:${relation.referenceName}`),
		['table:tv'],
	);
	assert.deepEqual(
		scope?.parent?.relations.map((relation) =>
			`${relation.kind}:${relation.referenceName}:${relation.columns.join(',')}`
		),
		['table:x:id,a,d,t_id', 'cte:c:id'],
	);
	assert.equal(scope?.parent?.commonTableExpressions[0].name, 'c');
	const alias = scope?.parent?.relations[0];
	assert.ok(alias !== undefined);
	assert.deepEqual(
		analysis.referencesTo(alias).map((node) => sql.slice(node.start, node.end)),
		['x.id', 'x.id', 'x.a'],
	);
	const cte = findAll(ast, 'commonTableExpression')[0];
	assert.deepEqual(
		analysis.referencesTo(cte).map((node) => sql.slice(node.start, node.end)),
		['c'],
	);
	assert.deepEqual(
		analysis.referencesTo({ name: 't' }).map((node) => sql.slice(node.start, node.end)),
		['t'],
	);
	assert.deepEqual(
		analysis.relations().map((usage) => `${usage.schema}.${usage.name}:${usage.access.join()}`),
		['public.t:read', 'public.u:read', 'public.tv:read'],
	);
});

test('analyze handles a chain of 10,000 UNION items and of 10,000 operators', () => {
	const union = astOf(Array.from({ length: 10000 }, (_, index) => `select a${index % 3} from t`).join(' union '));
	const analysis = analyze(union, { schema });
	const references = findAll(union, 'columnReference');
	assert.equal(references.length, 10000);
	assert.equal(analysis.resolve(references[9999]).kind, 'unresolved');
	assert.equal(analysis.scopeOf(references[9999])?.parent?.node.kind, 'setOperation');
	assert.equal(analysis.scopeOf(references[0])?.parent?.node.kind, 'setOperation');
	const chain = astOf(
		`select ${
			Array.from({ length: 10000 }, (_, index) => (index % 2 === 0 ? 'a::text' : 'b')).join(' || ')
		} as x from t order by x`,
	);
	const chainAnalysis = analyze(chain, { schema });
	const kinds = new Set(findAll(chain, 'columnReference').map((node) => chainAnalysis.resolve(node).kind));
	assert.deepEqual([...kinds], ['column', 'output']);
	assert.equal(chainAnalysis.relations().length, 1);
});
