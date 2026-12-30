import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAst } from '../../dialects/postgres/src/ast/index.ts';
import { parse as parsePostgres } from '../../dialects/postgres/src/dialect.ts';
import { parse } from '../../dialects/postgres/src/query/index.ts';
import { createRandom } from '../kit/random.ts';
import { compareQuerySubset } from './conformance/query-subset.ts';
import { type CorpusEntry, corpusPath, readJson } from './conformance/report.ts';

/** The view definitions that drizzle-kit reads: queries, and whole CREATE VIEW and CREATE MATERIALIZED VIEW statements. */
const viewDefinitions = [
	'select a, b from t',
	'select t.a, u.b from t join u on u.id = t.id',
	'select * from t left join u using (id) right join v on true full join w on w.x = t.x',
	'select * from t cross join u natural join v',
	'select t.*, s.a from public.t as t inner join s on s.id = t.id',
	'with x as (select 1 as a) select a from x',
	'with recursive r (n) as (select 1 union all select n + 1 from r where n < 10) select n from r',
	'with moved as (delete from t where a < 0 returning *) select count(*) from moved',
	'with added as (insert into t (a) values (1) returning id) select id from added',
	'with changed as (update t set a = a + 1 where b returning a) select a from changed',
	'with merged as (merge into t using u on t.id = u.id when matched then delete returning t.id) select * from merged',
	'with m as materialized (select 1), n as not materialized (select 2) select * from m, n',
	'select a, row_number() over (partition by b order by c desc) from t',
	'select sum(a) over w, avg(a) over (w rows between unbounded preceding and current row) from t window w as (order by b)',
	'select a from t union select a from u',
	'select a from t intersect all select a from u except select a from v',
	'(select 1) union (select 2) order by 1',
	"values (1, 'a'), (2, 'b')",
	'table t',
	'select * from t, lateral (select * from u where u.id = t.id) as s',
	'select * from t cross join lateral generate_series(1, t.n) as g (i)',
	"select json_build_object('a', 1), jsonb_agg(x order by y) from t",
	"select json_object('a': 1 returning jsonb), json_array(1, 2), json_query(j, '$.a' with wrapper) from t",
	"select j -> 'a' ->> 'b', j #> '{a,b}', j @> '{\"a\": 1}' from t",
	"select * from json_table(j, '$[*]' columns (a int path '$.a', b text path '$.b')) as jt",
	'select a::int, cast(b as text), c::numeric(10, 2), d::timestamp with time zone, e::varchar(20)[] from t',
	'select (select max(a) from u) as m, exists (select 1 from v), a in (select b from w) from t',
	'select * from (select a from t) as s (x) where x > 0',
	'select distinct on (a) a, b from t order by a, b desc nulls last',
	'select a, count(*) from t group by a having count(*) > 1',
	'select a, b, c from t group by rollup (a, b), cube (c), grouping sets ((a), ())',
	'select a from t order by a limit 10 offset 5',
	'select a from t order by a fetch first 3 rows with ties',
	"select case when a > 0 then 'positive' when a < 0 then 'negative' else 'zero' end from t",
	'select coalesce(a, b), nullif(a, 0), greatest(a, b), least(a, b) from t',
	"select a from t where b between 1 and 10 and c like 'x%' and d is not null and e is distinct from f",
	'select array[1, 2, 3], a[1], b[1:2] from t',
	"select interval '1 day', date '2026-01-01', now() - interval '1 hour', current_timestamp",
	"select string_agg(a, ',' order by a) filter (where a is not null) from t",
	'select percentile_cont(0.5) within group (order by a) from t',
	"select extract(year from d), substring(s from 1 for 3), position('a' in s), trim(both 'x' from s) from t",
	'select a from t where a = any (array[1, 2]) and b = all (select c from u)',
	'select a collate "C", $1::int from only t tablesample system (10)',
	'select * from t for update skip locked',
	'create view v as select a from t',
	'create or replace view v (x, y) as select a, b from t',
	'create temporary view v as select 1',
	'create recursive view r (n) as select 1 union all select n + 1 from r where n < 5',
	'create view v with (security_barrier = true, check_option = local) as select a from t',
	'create view v as select a from t where a > 0 with cascaded check option',
	'create view s.v as with x as (select 1) select * from x with local check option',
	'create materialized view m as select a from t',
	'create materialized view if not exists m (x) using heap with (fillfactor = 70) tablespace ts as select a from t with no data',
	'create unlogged materialized view m as select 1 with data',
];

test('parse gives the CST, the AST and the errors of one statement, also with a semicolon after it', () => {
	const source = '; create view v as select 2; -- end';
	const { cst, ast, errors } = parse(source);
	assert.equal(cst.kind, 'parse_toplevel');
	assert.equal(ast?.kind, 'createView');
	assert.deepEqual([ast.start, ast.end], [2, 27]);
	assert.deepEqual(errors, []);
});

test('a text without a statement has no error and no AST', () => {
	for (const source of ['', ' -- comment', ';', ' ; ; ']) {
		const { cst, ast, errors } = parse(source);
		assert.deepEqual([cst.kind, ast, errors], ['parse_toplevel', null, []], source);
	}
});

test('a second statement is an error, and a syntax error in one of the statements comes before it', () => {
	const { cst, ast, errors } = parse('select 1;; create view v as select 2; select 3');
	assert.deepEqual([cst.start, cst.end, ast], [0, 46, null]);
	assert.deepEqual(errors, [{
		kind: 'check',
		message: 'the text has more than one statement',
		start: 11,
		end: 36,
		statement: 2,
	}]);
	const invalid = parse('select 1; select from where');
	assert.deepEqual([invalid.cst.kind, invalid.ast], ['error', null]);
	assert.deepEqual(invalid.errors, [{
		kind: 'syntax',
		message: 'syntax error at or near "where"',
		code: '42601',
		start: 22,
		end: 27,
		statement: 1,
	}]);
});

test('a statement with a syntax error has one error, no AST and an error root', () => {
	const { cst, ast, errors } = parse('select a from t where');
	assert.deepEqual([cst.kind, ast], ['error', null]);
	assert.deepEqual(errors, [{
		kind: 'syntax',
		message: 'syntax error at end of input',
		code: '42601',
		start: 21,
		end: 21,
		statement: 0,
	}]);
});

test('the view definitions parse and give the AST of the full parser', () => {
	assert.ok(viewDefinitions.length >= 40);
	const kinds = new Set<string>();
	for (const sql of viewDefinitions) {
		const { ast, errors } = parse(sql);
		assert.deepEqual(errors, [], sql);
		assert.ok(ast !== null, sql);
		kinds.add(ast.kind);
		assert.deepEqual(ast, buildAst(sql, parsePostgres(sql).statements[0]), sql);
	}
	assert.deepEqual([...kinds].sort(), ['createMaterializedView', 'createView', 'select', 'setOperation', 'values']);
});

test('a statement of another kind is a syntax error at its first keyword', () => {
	const statements = [
		'insert into t values (1)',
		'update t set a = 1',
		'delete from t',
		'merge into t using u on true when matched then delete',
		'explain select 1',
		'alter view v rename to w',
		'drop view v',
		'begin',
		'set search_path = a',
		'grant select on t to r',
		'copy t from stdin',
		'truncate t',
		'refresh materialized view m',
	];
	for (const sql of statements) {
		const word = sql.split(' ')[0];
		assert.deepEqual(parse(sql).errors, [{
			kind: 'syntax',
			message: `syntax error at or near "${word}"`,
			code: '42601',
			start: 0,
			end: word.length,
			statement: 0,
		}], sql);
	}
});

test('a CREATE or WITH statement of another kind is a syntax error at the first token that no view or query allows', () => {
	const statements: [sql: string, word: string][] = [
		['create table t (a int)', 'table'],
		['create temporary table t (a int)', 'table'],
		['create or replace function f() returns int language sql return 1', 'function'],
		['create table t as select 1', 'table'],
		['with x as (select 1) insert into t select * from x', 'insert'],
		['with x as (select 1) delete from t', 'delete'],
	];
	for (const [sql, word] of statements) {
		const start = sql.indexOf(` ${word}`) + 1;
		assert.deepEqual(parse(sql).errors, [{
			kind: 'syntax',
			message: `syntax error at or near "${word}"`,
			code: '42601',
			start,
			end: start + word.length,
			statement: 0,
		}], sql);
	}
});

test('an error inside a query has the message and the position of the full parser', () => {
	const statements = [
		'select a from where',
		'select a from t where',
		'select 1 limit 1, 2',
		'(select 1 order by 1) order by 2',
		'select (a, b, c) overlaps (d, e)',
		"select 'abc",
		'select a::int[ from t',
		'create view v as select from from t',
		'create recursive view v (a) as select 1 with check option',
		'create materialized view m as select 1 with no',
		'select 1; select a.*.b from t; select 2',
		'select * from t, lateral',
	];
	for (const sql of statements) {
		const { errors } = parse(sql);
		assert.equal(errors.length, 1, sql);
		assert.deepEqual(errors, parsePostgres(sql).errors, sql);
	}
});

test('on a sample of the corpus, the query entry point agrees with the full parser', () => {
	const entries = readJson<CorpusEntry[]>(corpusPath);
	const random = createRandom(19);
	const sample = Array.from({ length: 3000 }, () => entries[Math.floor(random() * entries.length)].sql);
	const comparison = compareQuerySubset(sample);
	assert.deepEqual(comparison.differences, []);
	assert.ok(
		comparison.acceptedWithEqualAst > 500,
		`${comparison.acceptedWithEqualAst} statements of the subset kinds are accepted.`,
	);
	assert.ok(
		comparison.rejectedAtFirstToken > 500,
		`${comparison.rejectedAtFirstToken} statements of other kinds are rejected at the first token.`,
	);
	assert.deepEqual(
		[...comparison.rejectedLater.keys()].filter((keyword) => keyword !== 'CREATE' && keyword !== 'WITH'),
		[],
		'Only a CREATE or WITH statement of another kind can fail after its first token.',
	);
});
