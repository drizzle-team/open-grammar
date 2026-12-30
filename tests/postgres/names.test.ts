import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { buildAst } from '../../dialects/postgres/src/ast/index.ts';
import type { Statement } from '../../dialects/postgres/src/ast/types/statement.ts';
import { parse } from '../../dialects/postgres/src/dialect.ts';
import { type AstNode, createDocument, type NameProblem, utils } from '../../dialects/postgres/src/index.ts';
import { expression as expressionDefinition } from '../../dialects/postgres/src/query/ast.ts';
import { parseAst } from '../../dialects/postgres/src/query/parse.ts';
import type { SchemaDescription } from '../../shared/names/index.ts';
import { createRandom } from '../kit/random.ts';

const { analyze } = utils.names;
const { findAll, walk } = utils.ast;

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

test('a column resolves to the relation that holds it, with the rest of the path', () => {
	const ast = astOf('select (t.c).f, x.a, d from t, u as x');
	const analysis = analyze(ast, { schema });
	const [first, second, third] = findAll(ast, 'columnReference').map((node) => analysis.resolve(node));
	assert.equal(
		first.kind === 'column' && `${first.relation.referenceName}.${first.column}:${first.fields.join('.')}`,
		't.c:f',
	);
	assert.equal(
		second.kind === 'column' && `${second.relation.name}:${second.relation.alias}:${second.column}`,
		'u:x:a',
	);
	assert.equal(third.kind === 'column' && third.relation.referenceName, 'x');
});

test('an unqualified name in two relations is ambiguous, and a missing name is unresolved', () => {
	assert.deepEqual(columnKinds('select a, b, nope from t join u on true'), [
		'a=ambiguous',
		'b=column',
		'nope=unresolved',
	]);
	assert.deepEqual(columnKinds('select t.nope, x.a from t'), ['t.nope=unresolved', 'x.a=unresolved']);
});

test('CTEs: earlier CTEs are visible, WITH RECURSIVE sees all, and a CTE hides a table of the same name', () => {
	const ast = astOf('with t as (select 1 as q), s as (select q from t) select * from t, public.t');
	const analysis = analyze(ast, { schema });
	const [inner, outer, qualified] = findAll(ast, 'relation').map((node) => analysis.resolve(node));
	assert.equal(inner.kind, 'cte');
	assert.equal(outer.kind, 'cte');
	assert.equal(qualified.kind === 'relation' && qualified.status, 'found');
	const later = astOf('with s as (select * from r), r as (select 1) select * from s');
	assert.equal(analyze(later, { schema }).resolve(findAll(later, 'relation')[0]).kind, 'relation');
	const recursive = astOf('with recursive s as (select * from r), r as (select 1) select * from s');
	assert.equal(analyze(recursive, { schema }).resolve(findAll(recursive, 'relation')[0]).kind, 'cte');
	assert.deepEqual(
		columnKinds('with recursive r (n) as (select 1 union all select n + 1 from r) select n, r.n from r'),
		['n=column', 'n=column', 'r.n=column'],
	);
});

test('a data-modifying CTE gives the RETURNING columns and writes its table', () => {
	const ast = astOf('with moved as (delete from t where a < 0 returning id, b) select id, b, a from moved');
	const analysis = analyze(ast, { schema });
	assert.deepEqual(
		findAll(ast, 'columnReference').map((node) => analysis.resolve(node).kind),
		['column', 'column', 'column', 'column', 'column', 'unresolved'],
	);
	assert.deepEqual(
		analysis.relations().map((usage) => [usage.schema, usage.name, usage.access]),
		[['public', 't', ['write']]],
	);
});

test('ORDER BY prefers an output name, and GROUP BY prefers an input column', () => {
	const ast = astOf('select b as a, c as d from t group by a, d order by a, d');
	const analysis = analyze(ast, { schema });
	const kinds = findAll(ast, 'columnReference').map((node) => {
		const result = analysis.resolve(node);
		return result.kind === 'column' ? `column:${result.column}` : result.kind;
	});
	assert.deepEqual(kinds, ['column:b', 'column:c', 'column:a', 'output', 'output', 'output']);
	assert.deepEqual(columnKinds('select a, b as a from t order by a'), ['a=column', 'b=column', 'a=ambiguous']);
	assert.deepEqual(columnKinds('select a from t union select a from u order by a, b'), [
		'a=column',
		'a=column',
		'a=output',
		'b=unresolved',
	]);
});

test('LATERAL, functions in FROM, and the items to the left', () => {
	assert.deepEqual(columnKinds('select * from t, (select t.a) s'), ['t.a=unresolved']);
	assert.deepEqual(columnKinds('select * from t, lateral (select t.a) s'), ['t.a=column']);
	assert.deepEqual(columnKinds('select * from t right join lateral (select t.a) s on true'), ['t.a=unresolved']);
	assert.deepEqual(columnKinds('select * from t, generate_series(1, t.a) g'), ['t.a=column']);
	assert.deepEqual(columnKinds('select * from t, u join tv on t.a = tv.a'), ['t.a=unresolved', 'tv.a=column']);
});

test('JOIN USING merges a column, and a join alias hides the joined tables', () => {
	const ast = astOf('select id, x.a from (t join u using (id)) as x');
	const analysis = analyze(ast, { schema });
	const [id, a] = findAll(ast, 'columnReference').map((node) => analysis.resolve(node));
	assert.equal(
		id.kind === 'column' && `${id.relation.name}:${id.mergedWith.map((relation) => relation.name).join()}`,
		't:u',
	);
	assert.equal(a.kind, 'ambiguous');
	assert.deepEqual(columnKinds('select t.a from (t join u using (id)) as x'), ['t.a=unresolved']);
	assert.deepEqual(columnKinds('select j.id, j.a from t join u using (id) as j'), ['j.id=column', 'j.a=unresolved']);
});

test('RETURNING sees OLD and NEW, ON CONFLICT sees excluded, and the targets of the DML statements', () => {
	assert.deepEqual(
		columnKinds(
			'insert into t as x (id) values (1) on conflict (id) do update set a = excluded.a returning old.a, new.b, x.c, t.c',
		),
		[
			'excluded.a=column',
			'old.a=column',
			'new.b=column',
			'x.c=column',
			't.c=unresolved',
		],
	);
	assert.deepEqual(columnKinds('insert into t (id) select t.a from u'), ['t.a=unresolved']);
	assert.deepEqual(columnKinds('update t set a = u.a from u where u.id = t.id returning u.d'), [
		'u.a=column',
		'u.id=column',
		't.id=column',
		'u.d=column',
	]);
	assert.deepEqual(columnKinds('update t set a = s.x from (select t.b as x) s'), ['s.x=column', 't.b=unresolved']);
	assert.deepEqual(columnKinds('delete from t using u where u.id = t.id'), ['u.id=column', 't.id=column']);
	assert.deepEqual(
		columnKinds(
			'merge into t using u on t.id = u.id when matched then update set a = u.a when not matched then insert (id) values (t.a) when not matched by source then delete',
		),
		[
			't.id=column',
			'u.id=column',
			'u.a=column',
			't.a=unresolved',
		],
	);
	const ast = astOf('insert into t (id, nope) values (1, 2)');
	const analysis = analyze(ast, { schema });
	assert.deepEqual(
		findAll(ast, 'assignmentTarget').map((node) => analysis.resolve(node).kind),
		['column', 'unresolved'],
	);
});

test('whole rows, system columns, column alias lists, VALUES and window names', () => {
	assert.deepEqual(columnKinds('select t, ctid, t.xmin from t'), ['t=wholeRow', 'ctid=column', 't.xmin=column']);
	assert.deepEqual(columnKinds('select ctid from tv'), ['ctid=unresolved']);
	assert.deepEqual(columnKinds('select ctid from t join u on true'), ['ctid=unresolved']);
	assert.deepEqual(columnKinds('select x1, a, id from t as x(x1)'), ['x1=column', 'a=column', 'id=unresolved']);
	assert.deepEqual(columnKinds('select column1, column2, column3 from (values (1, 2)) v'), [
		'column1=column',
		'column2=column',
		'column3=unresolved',
	]);
	assert.deepEqual(columnKinds('select x, y from (select a, a from t) s (x)'), [
		'x=column',
		'y=unresolved',
		'a=column',
		'a=column',
	]);
	const ast = astOf('select sum(a) over w, sum(a) over (w3) from t window w as (order by a), w2 as (w)');
	const analysis = analyze(ast, { schema });
	assert.deepEqual(
		[
			...findAll(ast, 'windowReference'),
			...findAll(ast, 'windowSpecification').filter((node) => node.referenceName !== null),
		].map((node) => analysis.resolve(node).kind),
		['window', 'unresolved', 'window'],
	);
});

test('SELECT * of a CTE or a subquery expands to the inner columns, and set operations take the names of the left side', () => {
	assert.deepEqual(columnKinds('with c as (select * from t) select c.b, c.d from c'), ['c.b=column', 'c.d=unresolved']);
	assert.deepEqual(columnKinds('select s.d, s.b from (select * from t join u using (id)) s'), [
		's.d=column',
		's.b=column',
	]);
	assert.deepEqual(columnKinds('select x, a from (select a as x from t union select d from u) s'), [
		'x=column',
		'a=unresolved',
		'a=column',
		'd=column',
	]);
});

test('a missing column after a relation name is unknown when the schema has no function list, because t.f can call f(t)', () => {
	assert.deepEqual(columnKinds('select t.nope, t.count from t'), ['t.nope=unresolved', 't.count=unknown']);
	const withoutFunctions: SchemaDescription = {
		schemas: schema.schemas.map(({ functions, ...namespace }) => namespace),
	};
	assert.deepEqual(columnKinds('select t.nope, nope from t', { schema: withoutFunctions }), [
		't.nope=unknown',
		'nope=unresolved',
	]);
});

test('the search path, pg_catalog and schema-qualified names', () => {
	const ast = astOf('select * from t, pg_class, pg_nope, other.t as o, nope, information_schema.tables, nope.x');
	const analysis = analyze(ast, { schema });
	assert.deepEqual(
		findAll(ast, 'relation').map((node) => {
			const result = analysis.resolve(node);
			return result.kind === 'relation' ? `${result.schema}.${result.name}:${result.status}` : result.kind;
		}),
		[
			'public.t:found',
			'null.pg_class:unknown',
			'null.pg_nope:unknown',
			'other.t:found',
			'null.nope:missing',
			'information_schema.tables:unknown',
			'nope.x:unknown',
		],
	);
	const otherFirst = analyze(astOf('select * from t'), { schema: { ...schema, searchPath: ['other', 'public'] } });
	assert.equal(otherFirst.relations()[0].schema, 'other');
	assert.deepEqual(columnKinds('select public.t.a, other.t.e, t.e from t, other.t'), [
		'public.t.a=column',
		'other.t.e=column',
		't.e=ambiguous',
	]);
});

/** The status of each relation in FROM, as `name:status`. */
function relationStatuses(sql: string, description: SchemaDescription): string[] {
	const ast = astOf(sql);
	const analysis = analyze(ast, { schema: description });
	return findAll(ast, 'relation').map((node) => {
		const result = analysis.resolve(node);
		return `${node.name.join('.')}:${result.kind === 'relation' ? result.status : result.kind}`;
	});
}

function outputNameOf(source: string): string | null | undefined {
	const expression = parseAst(source, expressionDefinition).ast;
	assert.ok(expression, source);
	return utils.names.outputColumnName(expression);
}

/**
 * The column names that Postgres 17 returned for `select <expression> from t`, with null for `?column?`.
 * The table is `t(a integer, b text, at timestamp, l integer[])`.
 */
const serverOutputNames: readonly (readonly [expression: string, name: string | null])[] = [
	['a', 'a'],
	['t.a', 'a'],
	['a::text', 'a'],
	['(a)::numeric(5,2)', 'a'],
	['cast(a as bigint)', 'a'],
	['count(*)', 'count'],
	['pg_catalog.lower(b)', 'lower'],
	['1', null],
	["'x'", null],
	['true', null],
	["'x'::text", 'text'],
	['1::integer', 'int4'],
	["'1'::double precision", 'float8'],
	["interval '1 day'", 'interval'],
	['(a + 1)::text', 'text'],
	['a + 1', null],
	['-a', null],
	['not (a > 0)', null],
	['a is null', null],
	['a between 1 and 2', null],
	["b::json -> 'k'", null],
	['case when a > 0 then b end', 'case'],
	['case when a > 0 then 1 else a end', 'a'],
	['(case when a > 0 then 1 end)::text', 'text'],
	['coalesce(a, 1)', 'coalesce'],
	['coalesce(a, 1)::text', 'coalesce'],
	['greatest(a, 1)', 'greatest'],
	['least(a, 1)', 'least'],
	['nullif(a, 1)', 'nullif'],
	['exists (select 1)', 'exists'],
	['array[a]', 'array'],
	['array(select 1)', 'array'],
	['row(a, b)', 'row'],
	['current_date', 'current_date'],
	['current_timestamp', 'current_timestamp'],
	['localtime', 'localtime'],
	['localtimestamp', 'localtimestamp'],
	['current_user', 'current_user'],
	['b collate "C"', 'b'],
	["at at time zone 'UTC'", 'timezone'],
	['extract(year from at)', 'extract'],
	['trim(b)', 'btrim'],
	["trim(leading 'x' from b)", 'ltrim'],
	['substring(b from 1 for 2)', 'substring'],
	["position('a' in b)", 'position'],
	["overlay(b placing 'x' from 1)", 'overlay'],
	['xmlelement(name x)', 'xmlelement'],
	["json_object('a': 1)", 'json_object'],
	['grouping(a)', 'grouping'],
	['l[1]', 'l'],
	['(t).a', 'a'],
	['treat(a as integer)', 'int4'],
	['(select a from t limit 1)', 'a'],
	['(select a from t limit 1)::text', 'a'],
	['(select 1 as q)', 'q'],
	['(select 1)', null],
	['(select 1)::text', null],
	['(values (1))', 'column1'],
	['(select a from t union select 2 limit 1)', 'a'],
	['(select * from (select 1 as k) s)', 'k'],
	['(with c as (select 1 as k) select * from c)', 'k'],
];

test('an expression gives the output column name of Postgres', () => {
	for (const [expression, name] of serverOutputNames) assert.equal(outputNameOf(expression), name, expression);
});

test('the output column name is undefined when it depends on the columns of a table', () => {
	for (
		const expression of [
			'(select * from one)',
			'(select * from one)::text',
			'case when a > 0 then 1 else (select * from one) end',
			'(table one)',
			't.*',
			'(t).*',
		]
	) {
		assert.equal(outputNameOf(expression), undefined, expression);
	}
});

test('a subquery with * over an unknown table gives a column with an unknown name', () => {
	for (
		const subquery of [
			'(select * from auth.one)',
			'(select * from auth.one)::text',
			'(case when true then 1 else (select * from auth.one) end)',
		]
	) {
		assert.deepEqual(columnKinds(`select s.z from (select ${subquery}) s`), ['s.z=unknown'], subquery);
	}
});

test('a schema that the description does not hold, and a name with a database, are unknown', () => {
	assert.deepEqual(relationStatuses('select * from auth.users, otherdb.public.t, public.nope', schema), [
		'auth.users:unknown',
		'otherdb.public.t:unknown',
		'public.nope:missing',
	]);
	assert.deepEqual(columnKinds('select nick, auth.users.nick from auth.users'), [
		'nick=unknown',
		'auth.users.nick=unknown',
	]);
	assert.deepEqual(columnKinds('select nick, otherdb.public.t.nick, otherdb.public.t.a from otherdb.public.t'), [
		'nick=unknown',
		'otherdb.public.t.nick=unknown',
		'otherdb.public.t.a=unknown',
	]);
	assert.equal(utils.names.findRelation(['otherdb', 'public', 't'], schema).relation, null);
});

test('analyze works on statements of other kinds, and on the queries inside them', () => {
	const view = astOf('create view v as select a, nope from t');
	assert.deepEqual(
		findAll(view, 'columnReference').map((node) => analyze(view, { schema }).resolve(node).kind),
		['column', 'unresolved'],
	);
	const recursive = astOf('create recursive view r (n) as select 1 union all select n + 1 from r where n < 5');
	const analysis = analyze(recursive, { schema });
	assert.equal(analysis.resolve(findAll(recursive, 'relation')[0]).kind, 'cte');
	assert.deepEqual(analysis.relations(), []);
	const explain = astOf('explain select a from t');
	assert.equal(analyze(explain, { schema }).resolve(findAll(explain, 'columnReference')[0]).kind, 'column');
	// A function body can see its parameters, so a name that no relation has is unknown.
	const routine = astOf('create function f(x int) returns int language sql begin atomic select x from t; end');
	assert.equal(analyze(routine, { schema }).resolve(findAll(routine, 'columnReference')[0]).kind, 'unknown');
	const index = astOf('create index on t (lower(b))');
	assert.equal(analyze(index, { schema }).resolve(findAll(index, 'columnReference')[0]).kind, 'unknown');
	assert.equal(analyze(index, { schema }).scopeOf(findAll(index, 'columnReference')[0]), null);
});

// The oracle: the same statements and schema in Postgres. Each group follows one rule of the name lookup of Postgres.
const oracleSchema = `
create table t (id int primary key, a int, b text, c int);
create table u (id int primary key, a int, d text, t_id int);
create table w (id int, e int, f int, t_id int);
create table old (id int, z int);
create table items (id int, t_id int, qty int);
create schema other;
create table other.t (id int, e int);
create table other.x (id int, g int);
create type pair as (x int, y int);
create table p (id int, pr pair);
create view tv as select id, a from t;
create materialized view mv as select id, b from t;
create function tf(t) returns int language sql as 'select 1';
`;

const handWritten = [
	// Plain column lookup: one relation, two relations, qualified names, missing names.
	'select a, b, c from t',
	'select id from t, u',
	'select t.id, u.id from t, u',
	'select d, t_id from t, u',
	'select nope from t',
	'select t.nope from t',
	'select x.a from t',
	'select u.a from t',
	'select a from t t1, t t2',
	'select t1.a, t2.a from t t1, t t2',
	'select t.a from t t1',
	'select public.t.a from t',
	'select public.t.a from t x',
	'select other.t.e, public.t.a from t, other.t',
	'select t.a from t, other.t',
	'select e from t, other.t',
	'select other.t.a from other.t',
	'select nope.t.a from t',
	// Whole-row references and function-style calls on a row.
	'select t from t',
	'select t, u from t, u',
	'select t.tf from t',
	'select t.row_to_json, t.count from t',
	'select t.lower from t',
	'select x from t x',
	// System columns.
	'select ctid, xmin, xmax, cmin, cmax, tableoid from t',
	'select ctid from t, u',
	'select t.ctid, u.xmin from t, u',
	'select ctid from tv',
	'select ctid from mv',
	'select ctid from t join u on true',
	'select ctid from (select 1) s',
	'select oid from t',
	// Column alias lists.
	'select a1, b from t x(a1)',
	'select x.a1, x.id from t x(a1)',
	'select q from (select 1 as a, 2 as b) s(q)',
	'select a from (select 1 as a, 2 as b) s(q)',
	'select b from (select 1 as a, 2 as b) s(q)',
	// Subqueries in FROM, VALUES and output names.
	'select s.x, s.y from (select a as x, b as y from t) s',
	'select s.a from (select a as x from t) s',
	'select x from (select 1 as x, 2 as x) s',
	'select column1, column2 from (values (1, 2)) v',
	'select column3 from (values (1, 2)) v',
	'select q, column2 from (values (1, 2)) v(q)',
	'select s.count, s.coalesce, s.b from (select count(*), coalesce(a, 1), b::int from t) s',
	'select s."?column?" from (select 1) s',
	'select s.case, s.a from (select case when true then 1 end, case when true then 1 else a end from t) s',
	'select s.int4, s.text from (select 1::int, cast(1 as text)) s',
	'select s.current_user, s.now from (select current_user, now()::timestamptz) s',
	'select s.x from (select (p.pr).x from p) s',
	'select s.pr from (select (p.pr).* from p) s',
	// SELECT * of CTEs and subqueries.
	'select s.b, s.d from (select * from t join u on true) s',
	'select s.a from (select * from t join u on true) s',
	'select s.a from (select * from t join u using (a)) s',
	'with c as (select * from t) select c.b, c.c from c',
	'with c as (select * from t) select c.d from c',
	'with c as (select t.* from t, u) select c.d from c',
	'with c as (select u.*, t.a as ta from t, u) select c.d, c.ta from c',
	// CTE visibility.
	'with c as (select a from t) select a from c',
	'with c (x) as (select a from t) select x from c',
	'with c (x) as (select a from t) select a from c',
	'with c as (select 1 as q), d as (select q from c) select q from d',
	'with d as (select q from c), c as (select 1 as q) select q from d',
	'with recursive d as (select q from c), c as (select 1 as q) select q from d',
	'with recursive r (n) as (select 1 union all select n + 1 from r where n < 3) select n from r',
	'with r (n) as (select 1 union all select n + 1 from r where n < 3) select n from r',
	'with recursive r as (select 1 as n union all select n + 1 from r where n < 3) search depth first by n set ord select n, ord from r',
	'with recursive r as (select 1 as n union all select n + 1 from r where n < 3) cycle n set is_cycle using path select is_cycle, path from r',
	'with t as (select 1 as q) select q from t',
	'with t as (select 1 as q) select a from t',
	'with t as (select 1 as q) select a from public.t',
	'with c as (select 1 as q) select * from (select q from c) s',
	'select * from (with c as (select 1 as q) select q from c) s, c',
	// Data-modifying CTEs.
	'with moved as (delete from t where a < 0 returning *) select b from moved',
	'with moved as (delete from t returning id) select b from moved',
	'with added as (insert into t (id) values (1) returning id, a) select a from added',
	'with changed as (update t set a = 1 from u returning *) select d, b from changed',
	'with changed as (update t set a = 1 returning *) select d from changed',
	'with c as (select 1 as id) insert into c values (1)',
	'with c as (select 1 as id) update c set id = 2',
	'with c as (select 1 as id) insert into t (id) select id from c',
	'with c as (select 1 as id) update t set a = c.id from c',
	// Nested and correlated subqueries.
	'select * from t where exists (select 1 from u where u.a = t.a)',
	'select (select t.a from u limit 1) from t',
	'select (select a from u limit 1) from t',
	'select (select b from u limit 1) from t',
	'select * from t where a in (select a from u where u.d = t.b)',
	'select * from t where exists (select 1 from u where exists (select 1 from w where w.e = t.a and w.f = u.a))',
	'select * from t where exists (select 1 from u where nope = 1)',
	'select (select x.a) from t x',
	'select * from t, (select (select t.a)) s',
	// LATERAL and functions in FROM.
	'select * from t, (select t.a) s',
	'select * from t, (select a) s',
	'select * from t, lateral (select t.a) s',
	'select * from t cross join lateral (select a) s',
	'select * from t left join lateral (select t.a) s on true',
	'select * from t right join lateral (select t.a) s on true',
	'select * from t full join lateral (select t.a) s on true',
	'select * from t, generate_series(1, t.a) g',
	'select * from generate_series(1, t.a) g, t',
	'select * from t, lateral (select u.a from u) s, lateral (select s.a) z',
	'select * from (select 1 as x) a, lateral (select a.x) b',
	// FROM items to the left only, and the namespace of ON.
	'select * from t, u join w on t.a = w.e',
	'select * from t join u on t.id = u.id join w on w.e = t.a',
	'select * from t join (u join w on t.a = w.e) on true',
	'select * from t join (u join w on u.a = w.e) on t.a = u.a',
	'select * from t join u on u.nope = t.id',
	// JOIN USING, NATURAL JOIN and join aliases.
	'select a from t join u using (a)',
	'select id, a from t join u using (id)',
	'select t.a, u.a from t join u using (a)',
	'select id from t natural join u',
	'select a, b, d from t natural join u',
	'select x.a from (t join u using (id)) x',
	'select x.b, x.d from (t join u using (id)) x',
	'select t.a from (t join u using (id)) x',
	'select j.a from t join u using (a) as j',
	'select j.b from t join u using (a) as j',
	'select id from t join u using (id) join w using (id)',
	'select id from t full join u using (id)',
	'select j.p, j.q from (t join u using (id)) as j (p, q)',
	'select nope from t join u using (nope)',
	// Output names in ORDER BY and GROUP BY.
	'select b as a from t order by a',
	'select b as x from t order by x',
	'select b as x from t order by x + 1',
	'select a, b as a from t order by a',
	'select a, a from t order by a',
	'select t.a, a from t order by a',
	'select b::text as zz from t group by zz',
	'select c as a from t group by a',
	'select count(*) as n from t group by a order by n',
	'select a from t group by rollup (a)',
	'select b as x from t group by rollup (x)',
	'select distinct on (x) b as x from t order by x',
	'select a from t union select a from u order by a',
	'select a from t union select a from u order by b',
	'select a from t union select a from u order by t.a',
	'values (1, 2) order by column2',
	'values (1, 2) order by column3',
	// Window names.
	'select sum(a) over w from t window w as (order by a)',
	'select sum(a) over w2 from t window w as (order by a)',
	'select sum(a) over (w rows unbounded preceding) from t window w as (order by a)',
	'select 1 from t window w1 as (partition by a), w2 as (w1 order by b)',
	'select 1 from t window w2 as (w1 order by b), w1 as (partition by a)',
	// INSERT, ON CONFLICT and RETURNING.
	'insert into t (id, a) values (1, 2)',
	'insert into t (id, nope) values (1, 2)',
	'insert into t values (a)',
	'insert into t (id) select t.a from u',
	'insert into t (id) select a from u where id = 1',
	'insert into t as x (id) values (1) returning x.a',
	'insert into t as x (id) values (1) returning t.a',
	'insert into t (id) values (1) on conflict (id) do update set a = excluded.a + t.a',
	'insert into t (id) values (1) on conflict (id) do update set a = excluded.nope',
	'insert into t (id) values (1) on conflict (id) do update set a = a + 1',
	'insert into t (id) values (1) returning old.a, new.a',
	'insert into t (id) values (1) returning with (old as o, new as n) o.a, n.b',
	'insert into t (id) values (1) returning with (old as o) old.a',
	'insert into old (id) values (1) returning old.z',
	'insert into t (id) values (1) returning old.ctid, new.tableoid',
	'update tv set a = 1 returning old.ctid',
	'insert into t (id) values (1) on conflict (id) do update set a = 1 where excluded.ctid is not null',
	'insert into nope (id) values (1)',
	// UPDATE ... FROM and DELETE ... USING.
	'update t set a = u.a from u where u.id = t.id',
	'update t set a = s.x from (select t.b as x) s',
	'update t set a = s.x from lateral (select t.a as x) s',
	'update t set nope = 1',
	'update t set a = nope',
	'update t x set a = x.c where t.id = 1',
	'update t set a = 1 from old returning old.z',
	'update t set a = 1 returning old.a, new.a',
	'delete from t using u where t.id = u.id returning u.d',
	'delete from t using (select t.a) s',
	'delete from t where nope = 1',
	// MERGE.
	'merge into t using u on t.id = u.id when matched then update set a = u.a',
	'merge into t using u on t.id = u.id when not matched then insert (id) values (u.id)',
	'merge into t using u on t.id = u.id when not matched then insert (id) values (t.a)',
	'merge into t using u on t.id = u.id when not matched by source then update set a = u.a',
	'merge into t using u on t.id = u.id when not matched by source then update set a = t.c',
	'merge into t using (select t.a) s on true when matched then delete',
	'merge into t using (select id from u) s on s.id = t.id when matched then update set c = s.id returning t.a, s.id',
	'with c as (select 1 as id) merge into t using c on c.id = t.id when matched then delete',
	// Relations.
	'select * from nope',
	'select * from other.nope',
	'select * from other.x',
	'select * from x',
	'select * from pg_class',
	'select * from pg_catalog.pg_class',
	'select * from information_schema.tables',
	// Views.
	'create view v as select a, b from t',
	'create view v as select nope from t',
	'create view v as select s.x from (select a as x from t) s join u on true',
	'create recursive view r (n) as select 1 union all select n + 1 from r where n < 5',
	'create materialized view m as select t.a, u.d from t join u on u.t_id = t.id',
	'create table c as select a, nope from t',
];

interface OracleFailure {
	readonly sql: string;
	readonly problem: string;
}

interface OracleCounts {
	accepted: number;
	rejectedByName: number;
	rejectedOther: Map<string, number>;
	references: number;
	unknownGaps: number;
	/** References that are unknown in accepted statements, because of a known gap. */
	acceptedUnknownGaps: number;
	positionNotFound: number;
	failures: OracleFailure[];
}

/** The node kinds that name something. */
const referenceKinds: ReadonlySet<string> = new Set([
	'columnReference',
	'allColumns',
	'assignmentTarget',
	'relation',
	'insert',
	'windowReference',
	'windowSpecification',
]);

type Expected = 'unresolved' | 'ambiguous' | 'missing';

/** The kind that `analyze` must give to the reference at the error position, or undefined for an error that is no name error. */
function expectedOf(code: string, message: string): Expected | undefined {
	if (code === '42703') return 'unresolved';
	if (code === '42702' || code === '42P09') return 'ambiguous';
	if (code === '42704' && message.startsWith('window ')) return 'unresolved';
	if (code === '42P01' || code === '42P10') {
		if (message.startsWith('relation ')) return 'missing';
		if (message.includes('FROM-clause entry')) return 'unresolved';
	}
	return undefined;
}

/** The result kind of a reference: `missing` for a relation that the schema does not have. */
function kindOf(analysis: ReturnType<typeof analyze>, node: AstNode): string {
	if (node.kind === 'relation' || node.kind === 'insert') {
		const result = analysis.resolve(node);
		return result.kind === 'relation'
			? (result.status === 'missing' ? 'missing' : result.status === 'unknown' ? 'unknown' : 'found')
			: 'cte';
	}
	if (node.kind === 'windowSpecification' && node.referenceName === null) return 'none';
	return analysis.resolve(node as Parameters<typeof analysis.resolve>[0]).kind;
}

/** True when the statement has a construct whose columns the schema description cannot give, so that `unknown` is the right answer. */
function hasKnownGap(ast: AstNode): boolean {
	let hasGap = false;
	walk(ast, {
		enter(node) {
			if (
				node.kind === 'functionSource' || node.kind === 'rowsFrom' || node.kind === 'allFieldsSelection'
				|| (node.kind === 'relation' && node.name[node.name.length - 1].startsWith('pg_'))
				|| (node.kind === 'relation' && node.name[0] === 'information_schema')
			) hasGap = true;
		},
	});
	return hasGap;
}

/** True for `t.f` where `f` can be a function on the row of `t`, which the schema cannot rule out. */
function isFunctionStyle(node: AstNode, description: SchemaDescription): boolean {
	if (node.kind !== 'columnReference' || node.name.length < 2) return false;
	const name = node.name[node.name.length - 1];
	return ['row_to_json', 'count', 'to_json'].includes(name)
		|| description.schemas.some((namespace) => namespace.functions?.some((item) => item.name === name));
}

const preparePrefix = 'prepare oracle_statement as ';

async function compareWithOracle(
	db: PGlite,
	description: SchemaDescription,
	statements: readonly string[],
	counts: OracleCounts,
): Promise<void> {
	for (const sql of statements) {
		const isDefinition = /^create /i.test(sql);
		let error: { code: string; message: string; position: number | null } | null = null;
		try {
			if (isDefinition) {
				await db.exec(`begin; ${sql}; rollback;`);
			} else {
				await db.query(preparePrefix + sql);
				await db.exec('deallocate oracle_statement');
			}
		} catch (caught) {
			const failure = caught as { code: string; message: string; position?: string };
			const prefixLength = isDefinition ? 'begin; '.length : preparePrefix.length;
			error = {
				code: failure.code,
				message: failure.message,
				position: failure.position === undefined ? null : Number(failure.position) - 1 - prefixLength,
			};
			if (isDefinition) await db.exec('rollback');
		}
		const ast = astOf(sql);
		const analysis = analyze(ast, { schema: description });
		const references: AstNode[] = [];
		walk(ast, {
			enter(node) {
				if (referenceKinds.has(node.kind)) references.push(node);
			},
		});
		counts.references += references.length;
		const isGapAllowed = hasKnownGap(ast);
		if (error === null) {
			counts.accepted++;
			for (const node of references) {
				const kind = kindOf(analysis, node);
				if (kind === 'unresolved' || kind === 'ambiguous' || kind === 'missing') {
					counts.failures.push({ sql, problem: `Postgres accepts, but ${sql.slice(node.start, node.end)} is ${kind}` });
				}
				if (kind !== 'unknown') continue;
				if (isGapAllowed || isFunctionStyle(node, description)) counts.acceptedUnknownGaps++;
				else {counts.failures.push({
						sql,
						problem: `Postgres accepts, and ${sql.slice(node.start, node.end)} is unknown`,
					});}
			}
			continue;
		}
		const expected = expectedOf(error.code, error.message);
		if (expected === undefined || error.position === null) {
			// A name error without a position is an error of a JOIN ... USING list, whose names are strings in the AST.
			const key = expected === undefined ? error.code : `${error.code} of USING`;
			counts.rejectedOther.set(key, (counts.rejectedOther.get(key) ?? 0) + 1);
			continue;
		}
		counts.rejectedByName++;
		const offset = error.position;
		const node = references.filter((item) =>
			item.start <= offset && offset < item.end
		).sort((left, right) => right.start - left.start || left.end - right.end)[0];
		if (node === undefined) {
			counts.positionNotFound++;
			continue;
		}
		const kind = kindOf(analysis, node);
		if (kind === expected) {
			continue;
		}
		if (kind === 'unknown' && isGapAllowed) {
			counts.unknownGaps++;
			continue;
		}
		counts.failures.push({
			sql,
			problem: `Postgres: ${error.message}; analyze gives ${kind} for ${sql.slice(node.start, node.end)}`,
		});
	}
}

/** The schema description of the user schemas, read from the catalog. */
async function describeSchema(db: PGlite): Promise<SchemaDescription> {
	const kinds: Record<string, 'table' | 'view' | 'materialized view' | 'foreign table' | 'sequence'> = {
		r: 'table',
		p: 'table',
		v: 'view',
		m: 'materialized view',
		f: 'foreign table',
		S: 'sequence',
	};
	const columns = await db.query<{ schema: string; relation: string; kind: string; column: string | null }>(`
		select n.nspname as schema, c.relname as relation, c.relkind as kind, a.attname as column
		from pg_class c join pg_namespace n on n.oid = c.relnamespace
		left join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
		where n.nspname in ('public', 'other') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
		order by 1, 2, a.attnum`);
	const functions = await db.query<{ schema: string; name: string }>(
		`select n.nspname as schema, p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'other')`,
	);
	const schemas = ['public', 'other'].map((name) => {
		const relations = new Map<string, { name: string; kind: (typeof kinds)[string]; columns: { name: string }[] }>();
		for (const row of columns.rows.filter((item) => item.schema === name)) {
			const relation = relations.get(row.relation) ?? { name: row.relation, kind: kinds[row.kind], columns: [] };
			if (row.column !== null) relation.columns.push({ name: row.column });
			relations.set(row.relation, relation);
		}
		return {
			name,
			relations: [...relations.values()],
			functions: functions.rows.filter((item) => item.schema === name).map((item) => ({ name: item.name })),
		};
	});
	return { schemas };
}

const generatorTables: Record<string, readonly string[]> = {
	t: ['id', 'a', 'c'],
	u: ['id', 'a', 't_id'],
	w: ['id', 'e', 'f', 't_id'],
	items: ['id', 't_id', 'qty'],
	'other.t': ['id', 'e'],
	tv: ['id', 'a'],
	old: ['id', 'z'],
};
const extraNames = ['nope', 'ctid', 'xmin', 'b', 'd', 'g', 'z', 'q'];

/** Statements over the oracle schema with valid and invalid names. The columns that the generator compares are all integers. */
function generateStatements(count: number, seed: number): string[] {
	const random = createRandom(seed);
	const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
	const statements: string[] = [];
	for (let number = 0; number < count; number++) {
		interface Source {
			readonly text: string;
			readonly name: string;
			readonly columns: readonly string[];
		}
		const sources: Source[] = [];
		const ctes: string[] = [];
		let withClause = '';
		if (random() < 0.25) {
			const table = pick(Object.keys(generatorTables));
			const columns = generatorTables[table].slice(0, 1 + Math.floor(random() * generatorTables[table].length));
			withClause = `with c as (select ${columns.join(', ')} from ${table}) `;
			ctes.push('c');
			generatorTables.c = columns;
		}
		const sourceCount = 1 + Math.floor(random() * 3);
		let from = '';
		for (let index = 0; index < sourceCount; index++) {
			const table = pick([...Object.keys(generatorTables).filter((name) => name !== 'c'), ...ctes]);
			const name = random() < 0.5 ? `s${index}` : table.replace('other.', '');
			const alias = name === table.replace('other.', '') ? (table.includes('.') ? '' : '') : ` ${name}`;
			let text = `${table}${alias}`;
			let columns = generatorTables[table];
			if (random() < 0.2) {
				const inner = columns.slice(0, 1 + Math.floor(random() * columns.length));
				const isLateral = index > 0 && random() < 0.5;
				const outer = sources.length > 0 ? sources[sources.length - 1] : undefined;
				const correlation = outer !== undefined && random() < 0.5
					? ` where ${outer.name}.${pick([...outer.columns, 'nope'])} is not null`
					: '';
				text = `${isLateral ? 'lateral ' : ''}(select ${inner.join(', ')} from ${table}${correlation}) as s${index}`;
				columns = inner;
				sources.push({ text, name: `s${index}`, columns });
			} else {
				sources.push({ text, name, columns });
			}
			if (index === 0) {
				from = text;
			} else {
				const joinKind = pick(['comma', 'join', 'left', 'using', 'natural', 'cross']);
				const previous = sources[index - 1];
				const current = sources[index];
				if (joinKind === 'comma') from += `, ${text}`;
				else if (joinKind === 'cross') from += ` cross join ${text}`;
				else if (joinKind === 'natural') from += ` natural join ${text}`;
				else if (joinKind === 'using') from += ` join ${text} using (${pick(['id', 't_id', 'a', 'nope'])})`;
				else {from += ` ${joinKind === 'left' ? 'left join' : 'join'} ${text} on ${current.name}.${
						pick(current.columns)
					} = ${pick(sources.slice(0, index)).name}.${pick([...previous.columns, 'nope'])}`;}
			}
		}
		const reference = (): string => {
			const roll = random();
			const source = pick(sources);
			if (roll < 0.45) return `${source.name}.${pick(source.columns)}`;
			if (roll < 0.75) return pick(source.columns);
			if (roll < 0.85) return pick(extraNames);
			if (roll < 0.92) return `${pick(['t', 'u', 'x', 'c', 's9'])}.${pick(['id', 'a', 'e'])}`;
			return `${source.name}.${pick(extraNames)}`;
		};
		const targets = Array.from(
			{ length: 1 + Math.floor(random() * 3) },
			() => (random() < 0.3 ? `${reference()} as o${Math.floor(random() * 3)}` : reference()),
		);
		if (random() < 0.1) targets.push(random() < 0.5 ? '*' : `${pick(sources).name}.*`);
		let sql = `${withClause}select ${targets.join(', ')} from ${from}`;
		const conditions: string[] = [];
		if (random() < 0.5) conditions.push(`${reference()} is not null`);
		if (random() < 0.2) {
			conditions.push(`exists (select 1 from ${pick(['t', 'u', 'w'])} z where z.id = ${reference()})`);
		}
		if (conditions.length > 0) sql += ` where ${conditions.join(' and ')}`;
		if (random() < 0.3) sql += ` order by ${pick(['o0', 'o1', reference()])}`;
		statements.push(sql);
		delete generatorTables.c;
	}
	return statements;
}

let db: PGlite;
let description: SchemaDescription;

before(async () => {
	db = await PGlite.create();
	await db.exec(oracleSchema);
	description = await describeSchema(db);
});

after(async () => {
	await db.close();
});

function newCounts(): OracleCounts {
	return {
		accepted: 0,
		rejectedByName: 0,
		rejectedOther: new Map(),
		references: 0,
		unknownGaps: 0,
		acceptedUnknownGaps: 0,
		positionNotFound: 0,
		failures: [],
	};
}

function summary(counts: OracleCounts, total: number): string {
	const other = [...counts.rejectedOther].map(([code, count]) => `${code} ${count}`).join(', ');
	return `${total} statements: ${counts.accepted} accepted, ${counts.rejectedByName} rejected for a name, ${
		[...counts.rejectedOther.values()].reduce((sum, count) => sum + count, 0)
	} rejected otherwise (${other}); ${counts.references} references; ${
		counts.unknownGaps + counts.acceptedUnknownGaps
	} unknown in known gaps; ${counts.positionNotFound} error positions without a reference; ${counts.failures.length} failures`;
}

test('the hand-written statements agree with Postgres', async () => {
	assert.ok(handWritten.length >= 120, `${handWritten.length} statements`);
	const counts = newCounts();
	await compareWithOracle(db, description, handWritten, counts);
	console.log(`Hand-written: ${summary(counts, handWritten.length)}`);
	assert.deepEqual(counts.failures, []);
	assert.equal(counts.positionNotFound, 0);
});

test('a seeded generated set agrees with Postgres', async () => {
	const count = Number(process.env.NAMES_ORACLE_COUNT ?? 1500);
	const statements = generateStatements(count, 7);
	const counts = newCounts();
	await compareWithOracle(db, description, statements, counts);
	console.log(`Generated: ${summary(counts, count)}`);
	assert.deepEqual(counts.failures.slice(0, 20), []);
	assert.ok(counts.accepted > count / 10 && counts.rejectedByName > count / 10, summary(counts, count));
});

/** The relations that Postgres records as dependencies of a view. */
async function viewDependencies(query: string): Promise<string[] | null> {
	try {
		await db.exec(`begin; create view oracle_view as ${query};`);
	} catch {
		await db.exec('rollback');
		return null;
	}
	const result = await db.query<{ name: string }>(`
		select distinct n.nspname || '.' || c.relname as name
		from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class c on c.oid = d.refobjid join pg_namespace n on n.oid = c.relnamespace
		where d.classid = 'pg_rewrite'::regclass and d.refclassid = 'pg_class'::regclass and r.ev_class = 'oracle_view'::regclass and d.refobjid <> 'oracle_view'::regclass
			and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
		order by 1`);
	await db.exec('rollback');
	return result.rows.map((row) => row.name);
}

test('the relations of accepted views agree with pg_depend', async () => {
	const queries = [
		...handWritten.filter((sql) => /^(select|with)/.test(sql) && !/(insert|update|delete|merge) /.test(sql)),
		...generateStatements(400, 11),
	];
	let compared = 0;
	const differences: string[] = [];
	for (const query of queries) {
		const dependencies = await viewDependencies(query);
		if (dependencies === null) continue;
		compared++;
		const ours = analyze(astOf(`create view oracle_view as ${query}`), { schema: description })
			.relations()
			.filter((usage) => usage.status === 'found')
			.map((usage) => `${usage.schema}.${usage.name}`)
			.sort();
		const theirs = dependencies.filter((name) =>
			!name.startsWith('pg_catalog.') && !name.startsWith('information_schema.')
		);
		if (ours.join() !== theirs.join()) differences.push(`${query}: ${ours.join()} / ${theirs.join()}`);
	}
	console.log(`Views: ${compared} accepted views compared with pg_depend, ${differences.length} differences`);
	assert.ok(compared >= 100, `${compared} views`);
	assert.deepEqual(differences, []);
});

// The name problems of a document against Postgres. Postgres reports one error per statement, so only that one can be compared.

const problemStatements = [
	...handWritten,
	'select emial from t',
	'select t.idd from t',
	'select idd from t, u',
	'select x.id from t',
	'select t.id from t t1',
	'select id from t, u',
	'select s.x from (select 1 as x, 2 as x) s',
	'select a from t join u using (id) join w using (id)',
	'select * from userz',
	'select * from other.tt',
	'select ida from t order by a',
	'insert into t (idd) values (1)',
	'update t set aa = 1',
	'insert into tt values (1)',
	'select * from t where exists (select 1 from u where u.ad = t.a)',
	'select * from t join u on u.idd = t.id',
	'select * from t, lateral (select t.idd) s',
	'select b as x, c as x from t order by x',
	'select * from t t1, t t2 where t.id = 1',
	'select t.* from t t1',
	'merge into t using u on t.id = u.id when matched then update set aa = u.a',
	'with c as (select 1 as q) select qq from c',
	'delete from tt',
	'select count(*) from items group by t_idd',
];

interface ProblemCounts {
	accepted: number;
	rejectedByName: number;
	matched: number;
	missed: number;
	unverified: number;
	hintsEqual: number;
	hintsDifferent: string[];
	failures: string[];
}

async function compareProblems(statements: readonly string[]): Promise<ProblemCounts> {
	const counts: ProblemCounts = {
		accepted: 0,
		rejectedByName: 0,
		matched: 0,
		missed: 0,
		unverified: 0,
		hintsEqual: 0,
		hintsDifferent: [],
		failures: [],
	};
	for (const sql of statements) {
		const isDefinition = /^create /i.test(sql);
		let error: { code: string; message: string; hint?: string; position: number | null } | null = null;
		try {
			if (isDefinition) await db.exec(`begin; ${sql}; rollback;`);
			else {
				await db.query(preparePrefix + sql);
				await db.exec('deallocate oracle_statement');
			}
		} catch (caught) {
			const failure = caught as { code: string; message: string; hint?: string; position?: string };
			const prefixLength = isDefinition ? 'begin; '.length : preparePrefix.length;
			error = {
				code: failure.code,
				message: failure.message,
				hint: failure.hint,
				position: failure.position === undefined ? null : Number(failure.position) - 1 - prefixLength,
			};
			if (isDefinition) await db.exec('rollback');
		}
		const problems: readonly NameProblem[] = createDocument(sql, { schema: description }).nameProblems();
		if (error === null) {
			counts.accepted++;
			for (const problem of problems) counts.failures.push(`Postgres accepts ${sql}, but: ${problem.message}`);
			continue;
		}
		const isNameError = ['42703', '42702', '42P01', '42P09'].includes(error.code);
		if (!isNameError) {
			counts.unverified += problems.length;
			continue;
		}
		counts.rejectedByName++;
		const same = problems.find((problem) =>
			problem.start === error.position || (error.position === null && problem.message === error.message)
		);
		if (same === undefined) {
			if (process.env.SHOW_MISSED) console.log(`missed: ${sql} | ${error.message}`);
			counts.missed++;
			counts.unverified += problems.length;
			continue;
		}
		counts.unverified += problems.length - 1;
		if (same.message !== error.message || same.code !== error.code) {
			counts.failures.push(`${sql}: Postgres says ${error.code} ${error.message}, we say ${same.code} ${same.message}`);
			continue;
		}
		counts.matched++;
		if (same.kind === 'unknownRelation' && same.message.startsWith('relation ')) continue;
		if ((same.hint ?? null) === (error.hint ?? null)) counts.hintsEqual++;
		else counts.hintsDifferent.push(`${sql}: Postgres ${error.hint ?? 'none'}, we ${same.hint ?? 'none'}`);
	}
	return counts;
}

function problemSummary(counts: ProblemCounts, total: number): string {
	return `${total} statements: ${counts.accepted} accepted with 0 problems expected, ${counts.rejectedByName} rejected for a name, ${counts.matched} of them with the same message, code and position, ${counts.missed} missed; ${counts.unverified} problems that Postgres does not reach; hints: ${counts.hintsEqual} equal, ${counts.hintsDifferent.length} different; ${counts.failures.length} failures`;
}

test('the name problems of the hand-written statements agree with Postgres', async () => {
	const counts = await compareProblems(problemStatements);
	console.log(`Problems, hand-written: ${problemSummary(counts, problemStatements.length)}`);
	if (counts.hintsDifferent.length > 0) console.log(counts.hintsDifferent.join('\n'));
	assert.deepEqual(counts.failures, []);
});

test('the name problems of a seeded generated set agree with Postgres', async () => {
	const count = Number(process.env.NAMES_ORACLE_COUNT ?? 1500);
	const statements = generateStatements(count, 13);
	const counts = await compareProblems(statements);
	console.log(`Problems, generated: ${problemSummary(counts, count)}`);
	if (counts.hintsDifferent.length > 0) console.log(counts.hintsDifferent.slice(0, 20).join('\n'));
	assert.deepEqual(counts.failures.slice(0, 20), []);
});

/** Statements outside queries that name relations and columns, each run in a transaction that rolls back. */
const definitionStatements = [
	'alter table nosuch add column z int',
	'alter table if exists nosuch add column z int',
	'alter table t drop column nosuch',
	'alter table t drop column if exists nosuch',
	'alter table t alter column nosuch type bigint',
	'alter table t alter column nosuch set default 1',
	'alter table t alter column a set default 1',
	'alter table t add column z int, alter column z set default 1',
	'alter table t rename column nosuch to z',
	'alter table t rename column a to z',
	'alter view nosuch rename to z',
	'alter view tv rename column nosuch to z',
	'alter materialized view nosuch rename to z',
	'alter table t add constraint k foreign key (a) references nosuch',
	'alter table t add constraint k foreign key (a) references u (nosuch)',
	'alter table t add constraint k foreign key (a) references u (id)',
	'alter table t inherit nosuch',
	'alter table t add column z int references nosuch',
	'comment on table nosuch is $$x$$',
	'comment on column t.nosuch is $$x$$',
	'comment on column nosuch.a is $$x$$',
	'comment on column t.a is $$x$$',
	'comment on view nosuch is $$x$$',
	'grant select on nosuch to public',
	'grant select on table t, nosuch to public',
	'grant select (nosuch) on t to public',
	'grant update (a, nosuch) on t to public',
	'grant select (a) on t to public',
	'revoke select on nosuch from public',
	'grant select on all tables in schema public to public',
	'create index on nosuch (a)',
	'create index on t (nosuch)',
	'create index on t ((nosuch + 1))',
	'create index on t (a) where nosuch > 0',
	'create unique index on t (a) include (nosuch)',
	'create index on t (a, (b || c::text)) where id > 0',
	'create trigger tr after insert on nosuch for each row execute function nosuchf()',
	'create table c (x int references nosuch)',
	'create table c (x int references t (nosuch))',
	'create table c (x int references t (id))',
	'create table c (x int, foreign key (x) references nosuch)',
	'create table c (x int, foreign key (x) references u (nosuch))',
	'create table c (like nosuch)',
	'create type pr as (x int); create table c (like pr)',
	'create index on t ((t))',
	'grant select (ctid, a) on t to public',
	'comment on column pair.x is $$x$$',
	'create table c (like t)',
	'create table c () inherits (nosuch)',
	'create table c () inherits (t)',
	'create table c (x int references c (x) primary key)',
	'create policy p on nosuch using (true)',
	'create policy p on t using (nosuch > 0)',
	'create policy p on t using (a > 0)',
	'create policy p on t using (a > (select max(d) from u where u.id = t.id))',
	'create policy p on t using (ctid is not null)',
	'create rule r as on insert to nosuch do nothing',
	'create statistics s on a, b from nosuch',
	'create statistics s on a, nosuch from t',
	'create statistics s on a, b from t',
	'reindex table nosuch',
	'cluster nosuch',
	'create sequence s owned by nosuch.a',
	'create sequence s owned by t.nosuch',
	'create sequence s owned by t.a',
	'analyze t (nosuch)',
	'analyze t (a)',
	'vacuum (analyze) t (nosuch)',
	'copy t (nosuch) to stdout',
	'copy t (a) to stdout',
	'drop table if exists nosuch',
	'create table nosuch2 (z int); alter table nosuch2 drop column z',
	'create temporary table tt (z int); alter table tt drop column z',
];

test('the name problems of the statements outside queries agree with Postgres', async () => {
	// LIKE and COMMENT ON COLUMN take a composite type too, so their relation is missing only when the description lists the types.
	const types = await db.query<{ schema: string; name: string }>(
		`select n.nspname as schema, t.typname as name from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname in ('public', 'other')`,
	);
	const withTypes: SchemaDescription = {
		...description,
		schemas: description.schemas.map((namespace) => ({
			...namespace,
			types: types.rows.filter((row) => row.schema === namespace.name).map((row) => row.name),
		})),
	};
	const failures: string[] = [];
	let matched = 0;
	for (const sql of definitionStatements) {
		let error: { code: string; message: string } | null = null;
		try {
			await db.exec(`begin; ${sql}; rollback;`);
		} catch (caught) {
			error = caught as { code: string; message: string };
			await db.exec('rollback');
		}
		const messages = createDocument(sql, { schema: withTypes })
			.nameProblems()
			.map((problem) => problem.message);
		if (error === null) {
			if (messages.length > 0) failures.push(`Postgres accepts ${sql}, but: ${messages.join('; ')}`);
		} else if (['42703', '42P01'].includes(error.code)) {
			if (messages.includes(error.message)) matched++;
			else failures.push(`${sql}: Postgres says ${error.message}, we say ${messages.join('; ') || 'nothing'}`);
		}
	}
	assert.deepEqual(failures, []);
	assert.ok(matched >= 40, `${matched} matched`);
	// The description holds no indexes, ALTER TABLE can rename an index, and the text can create the relation in another schema of the search path.
	for (
		const sql of [
			'alter index nosuch rename to z',
			'alter table nosuch rename to z',
			'comment on index nosuch is $$x$$',
			'reindex index nosuch',
			'alter table nosuch set schema other',
		]
	) {
		assert.deepEqual(createDocument(sql, { schema: description }).nameProblems(), [], sql);
	}
});
