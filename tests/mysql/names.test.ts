import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type DocumentOptions, type SchemaDescription, utils } from '../../dialects/mysql/src/index.ts';

// The expected messages are the answers of MySQL 9.7.4 to PREPARE with the same tables, in a database `p` with
// lower_case_table_names = 0.
const schema: SchemaDescription = {
	schemas: [
		{
			name: 'p',
			relations: [
				{ name: 't', kind: 'table', columns: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] },
				{ name: 'u', kind: 'table', columns: [{ name: 'a' }, { name: 'd' }] },
				{ name: 'T', kind: 'table', columns: [{ name: 'z' }] },
				{ name: 'n1', kind: 'table', columns: [{ name: 'k' }, { name: 'x' }] },
				{ name: 'n2', kind: 'table', columns: [{ name: 'k' }, { name: 'y' }] },
			],
		},
		{ name: 'q', relations: [{ name: 't', kind: 'table', columns: [{ name: 'a' }, { name: 'e' }] }] },
	],
	searchPath: ['p'],
};

const caseSensitive: DocumentOptions = { schema, lowerCaseTableNames: 0 };

function messagesOf(sql: string, options: DocumentOptions = caseSensitive): string[] {
	return createDocument(sql, options)
		.nameProblems()
		.map((problem) => problem.message);
}

test('an unknown column gives the message of the server with the clause', () => {
	assert.deepEqual(messagesOf('select x from t'), ["Unknown column 'x' in 'field list'"]);
	assert.deepEqual(messagesOf('select t.x from t'), ["Unknown column 't.x' in 'field list'"]);
	assert.deepEqual(messagesOf('select a from t where x = 1'), ["Unknown column 'x' in 'where clause'"]);
	assert.deepEqual(messagesOf('select a from t group by x'), ["Unknown column 'x' in 'group statement'"]);
	assert.deepEqual(messagesOf('select a from t having x > 1'), ["Unknown column 'x' in 'having clause'"]);
	assert.deepEqual(messagesOf('select a from t order by x'), ["Unknown column 'x' in 'order clause'"]);
	assert.deepEqual(messagesOf('select * from t, u join n1 on t.a = n1.k'), ["Unknown column 't.a' in 'on clause'"]);
	assert.deepEqual(messagesOf('select a, sum(b) over (order by x) from t'), [
		"Unknown column 'x' in 'window order by'",
	]);
	assert.deepEqual(messagesOf('select a, sum(b) over w from t window w as (partition by x)'), [
		"Unknown column 'x' in 'window partition by'",
	]);
	assert.deepEqual(messagesOf("select * from t, json_table(x, '$' columns (v int path '$')) as j"), [
		"Unknown column 'x' in 'a table function argument'",
	]);
	assert.deepEqual(messagesOf('select x in (select 1) from t where a > all (select 1) and (a, x) in (select 1, 2)'), [
		"Unknown column 'x' in 'IN/ALL/ANY subquery'",
		"Unknown column 'x' in 'IN/ALL/ANY subquery'",
	]);
	assert.deepEqual(messagesOf('select 1 from t where (select 1) in (select x)'), [
		"Unknown column 'x' in 'field list'",
	]);
	const [problem] = createDocument('select x from t', caseSensitive).nameProblems();
	assert.equal(problem.code, '42S22');
	assert.deepEqual([problem.start, problem.end], [7, 8]);
});

test('column names ignore case, and table, alias, CTE and database names follow lower_case_table_names', () => {
	assert.deepEqual(messagesOf('select A, T.Z from t, T'), []);
	assert.deepEqual(messagesOf('select T.a from t'), ["Unknown column 'T.a' in 'field list'"]);
	assert.deepEqual(messagesOf('select t.a from t as T'), ["Unknown column 't.a' in 'field list'"]);
	assert.deepEqual(messagesOf('with C1 as (select 1 as v) select * from c1'), ["Table 'p.c1' doesn't exist"]);
	assert.deepEqual(messagesOf('select q.t.e from Q.t'), []);
	assert.deepEqual(messagesOf('select a, sum(b) over W from t window w as (order by a)'), []);
	// The default takes table names without their case, so a server with another value gets no false problem.
	assert.deepEqual(messagesOf('select T.a from t as t', { schema }), []);
	assert.deepEqual(messagesOf('with C1 as (select 1 as v) select * from c1', { schema }), []);
});

test('a missing table names the database, and a database that the description does not hold proves nothing', () => {
	assert.deepEqual(messagesOf('select * from nosuch'), ["Table 'p.nosuch' doesn't exist"]);
	assert.deepEqual(messagesOf('select * from q.nosuch'), ["Table 'q.nosuch' doesn't exist"]);
	assert.deepEqual(messagesOf('select * from q.t join u using (a)'), []);
	assert.deepEqual(messagesOf('select q.t.e, p.t.b from q.t, t'), []);
	assert.deepEqual(
		messagesOf(
			'select * from nosuchdb.t, information_schema.tables, mysql.user, performance_schema.threads, sys.version',
		),
		[],
	);
	assert.deepEqual(messagesOf('select 1 from dual'), []);
	// information_schema compares its names without case, also with lower_case_table_names 0.
	const withCatalog: SchemaDescription = {
		...schema,
		schemas: [...schema.schemas, {
			name: 'information_schema',
			relations: [{ name: 'TABLES', kind: 'view', columns: [{ name: 'TABLE_NAME' }] }],
		}],
	};
	assert.deepEqual(
		messagesOf('select v.Table_Name from information_schema.tables as v', {
			schema: withCatalog,
			lowerCaseTableNames: 0,
		}),
		[],
	);
	assert.deepEqual(messagesOf('select * from information_schema.nosuch', { schema: withCatalog }), [
		"Table 'information_schema.nosuch' doesn't exist",
	]);
	const [problem] = createDocument('select * from nosuch', caseSensitive).nameProblems();
	assert.deepEqual([problem.code, problem.start, problem.end], ['42S02', 14, 20]);
	// Without a current database, an unqualified name is never missing.
	assert.deepEqual(messagesOf('select * from nosuch', { schema: { schemas: schema.schemas } }), []);
	assert.deepEqual(messagesOf('select x from t', { schema: { schemas: [schema.schemas[0]] } }), [
		"Unknown column 'x' in 'field list'",
	]);
});

test('an ambiguous column gives the message of the server', () => {
	assert.deepEqual(messagesOf('select a from t, u'), ["Column 'a' in field list is ambiguous"]);
	assert.deepEqual(messagesOf('select a from t join u on 1 where a = 1'), [
		"Column 'a' in field list is ambiguous",
		"Column 'a' in where clause is ambiguous",
	]);
	assert.deepEqual(messagesOf('select t.a from t, q.t'), ["Column 't.a' in field list is ambiguous"]);
	assert.deepEqual(messagesOf('select a, b as a from t order by a'), ["Column 'a' in order clause is ambiguous"]);
	assert.deepEqual(messagesOf('select a as s, b as s from t group by s'), [
		"Column 's' in group statement is ambiguous",
	]);
	assert.deepEqual(messagesOf('select t.a, u.a from t, u order by a'), ["Column 'a' in order clause is ambiguous"]);
	assert.deepEqual(messagesOf('select a, a from t order by a'), []);
	assert.deepEqual(messagesOf('select 1 as a from t, u order by a + 1'), ["Column 'a' in order clause is ambiguous"]);
	const [problem] = createDocument('select a from t, u', caseSensitive).nameProblems();
	assert.equal(problem.code, '23000');
});

test('the aliases of the select list count in GROUP BY, HAVING and ORDER BY, and not in WHERE', () => {
	assert.deepEqual(messagesOf('select a + 1 as s from t where s = 1'), ["Unknown column 's' in 'where clause'"]);
	assert.deepEqual(messagesOf('select a + 1 as s, s + 1 from t'), ["Unknown column 's' in 'field list'"]);
	assert.deepEqual(messagesOf('select a + 1 as s from t where (select s) > 0'), ["Unknown column 's' in 'field list'"]);
	assert.deepEqual(messagesOf('select a + 1 as s from t group by s + 1 having s > 1 order by s + 1'), []);
	assert.deepEqual(messagesOf('select a + 1 as s, (select s) from t order by (select s)'), []);
	assert.deepEqual(messagesOf('select 1 as a from t, u group by a having a + 1 > 0 order by a'), []);
	assert.deepEqual(messagesOf('select a as s, sum(b) over (order by s) from t'), [
		"Unknown column 's' in 'window order by'",
	]);
	assert.deepEqual(messagesOf('select a from t union select d from u order by a'), []);
	assert.deepEqual(messagesOf('select a from t union select d from u order by d'), [
		"Unknown column 'd' in 'order clause'",
	]);
});

test('ON sees the tables of its join, a derived table sees no table of its FROM list, and LATERAL and JSON_TABLE see the earlier ones', () => {
	assert.deepEqual(messagesOf('select * from t join u join n1 on t.a = n1.k'), []);
	assert.deepEqual(messagesOf('select * from t join (u join n1 on t.a = n1.k) on 1'), [
		"Unknown column 't.a' in 'on clause'",
	]);
	assert.deepEqual(messagesOf('select * from t, (select t.a from u) as d'), ["Unknown column 't.a' in 'field list'"]);
	assert.deepEqual(messagesOf('select * from t, lateral (select t.a from u) as d'), []);
	assert.deepEqual(
		messagesOf("select * from t, json_table(t.b, '$' columns (v int path '$')) as j where v = 1 and j.v = 1"),
		[],
	);
	assert.deepEqual(messagesOf("select * from t, json_table(b, '$' columns (v int path '$')) as j where j.w = 1"), [
		"Unknown column 'j.w' in 'where clause'",
	]);
	assert.deepEqual(messagesOf('select a, t.a, u.a from t join u using (a)'), []);
	assert.deepEqual(messagesOf('select x, k, n1.k, n2.k from n1 natural join n2'), []);
	assert.deepEqual(messagesOf('select * from t where exists (select * from u where u.d = t.a and t.zz = 1)'), [
		"Unknown column 't.zz' in 'where clause'",
	]);
	assert.deepEqual(messagesOf('select t.* from u'), ["Unknown table 't'"]);
});

test('a CTE sees the CTEs before it, also with RECURSIVE, and itself only with RECURSIVE', () => {
	assert.deepEqual(messagesOf('with c1 as (select 1 as v), c2 as (select v from c1) select * from c2'), []);
	assert.deepEqual(messagesOf('with c2 as (select v from c1), c1 as (select 1 as v) select * from c2'), [
		"Table 'p.c1' doesn't exist",
	]);
	assert.deepEqual(messagesOf('with recursive c2 as (select v from c1), c1 as (select 1 as v) select * from c2'), [
		"Table 'p.c1' doesn't exist",
	]);
	assert.deepEqual(
		messagesOf('with recursive c1 (n) as (select 1 union all select n + 1 from c1 where n < 3) select * from c1'),
		[],
	);
	assert.deepEqual(messagesOf('with c as (select a from t) select * from c where b = 1'), [
		"Unknown column 'b' in 'where clause'",
	]);
	assert.deepEqual(messagesOf('with c as (select x from t) select 1'), []);
});

test('the rows and the SET items of INSERT see the columns of the target, and its SELECT does not', () => {
	assert.deepEqual(messagesOf('insert into t (a, b) values (1, a), (2, b)'), []);
	assert.deepEqual(messagesOf('insert into t (a, b) values (1, x)'), ["Unknown column 'x' in 'field list'"]);
	assert.deepEqual(messagesOf('insert into t set a = 1, b = a + 1'), []);
	assert.deepEqual(messagesOf('insert into t set a = 1, b = x'), ["Unknown column 'x' in 'field list'"]);
	assert.deepEqual(messagesOf('insert into t set x = 1'), ["Unknown column 'x' in 'field list'"]);
	assert.deepEqual(messagesOf('insert into t (x) values (1)'), ["Unknown column 'x' in 'field list'"]);
	assert.deepEqual(messagesOf('insert into t (a) select b from u'), ["Unknown column 'b' in 'field list'"]);
	assert.deepEqual(messagesOf('insert into nosuch (a) values (1)'), ["Table 'p.nosuch' doesn't exist"]);
});

test('ON DUPLICATE KEY UPDATE sees the target, VALUES() of a target column, the row alias, and the FROM items of a plain select', () => {
	assert.deepEqual(messagesOf('insert into t (a) values (1) on duplicate key update b = values(c)'), []);
	assert.deepEqual(messagesOf('insert into t (a) values (1) on duplicate key update b = values(x)'), [
		"Unknown column 'x' in 'field list'",
	]);
	assert.deepEqual(messagesOf('insert into t (a) values (1) on duplicate key update x = 1'), [
		"Unknown column 'x' in 'field list'",
	]);
	assert.deepEqual(
		messagesOf('insert into t (a, b) values (1, 2) as new on duplicate key update c = new.a + new.b + values(a)'),
		[],
	);
	assert.deepEqual(messagesOf('insert into t (a, b) values (1, 2) as new on duplicate key update c = new.c'), [
		"Unknown column 'new.c' in 'field list'",
	]);
	assert.deepEqual(
		messagesOf('insert into t (a, b) values (1, 2) as new (m, n) on duplicate key update c = m + n + a'),
		[],
	);
	assert.deepEqual(messagesOf('insert into t (a, b) values (1, 2) as new (m, n) on duplicate key update c = new.a'), [
		"Unknown column 'new.a' in 'field list'",
	]);
	assert.deepEqual(messagesOf('insert into t (a, b) values (1, 2) as new on duplicate key update c = a'), [
		"Column 'a' in field list is ambiguous",
	]);
	assert.deepEqual(messagesOf('insert into t set a = 1 as new (m) on duplicate key update b = m'), []);
	assert.deepEqual(
		messagesOf('insert into t (a) select d from u join n1 on 1 on duplicate key update b = d + u.d + k'),
		[],
	);
	assert.deepEqual(messagesOf('insert into t (a) select u.a from u on duplicate key update b = a'), [
		"Column 'a' in field list is ambiguous",
	]);
	assert.deepEqual(messagesOf('insert into t (a) select d from u group by d on duplicate key update b = d'), [
		"Unknown column 'd' in 'field list'",
	]);
	assert.deepEqual(messagesOf('insert into t (a) select d as z from u on duplicate key update b = z'), [
		"Unknown column 'z' in 'field list'",
	]);
});

test('each SET item of UPDATE finds the table of its column, and the target can be an alias', () => {
	assert.deepEqual(messagesOf('update t as v set v.a = 1 where v.b = 1'), []);
	assert.deepEqual(messagesOf('update t as v set t.a = 1'), ["Unknown column 't.a' in 'field list'"]);
	assert.deepEqual(messagesOf('update t, u set t.b = 1, d = 2, c = d'), []);
	assert.deepEqual(messagesOf('update t, u set a = 1'), ["Column 'a' in field list is ambiguous"]);
	assert.deepEqual(messagesOf('update t, u set x = 1'), ["Unknown column 'x' in 'field list'"]);
	assert.deepEqual(messagesOf('update t, u set t.d = 1'), ["Unknown column 't.d' in 'field list'"]);
	assert.deepEqual(messagesOf('update t, u set z.a = 1'), ["Unknown column 'z.a' in 'field list'"]);
	assert.deepEqual(messagesOf('update t join u using (a) set a = 1'), []);
	assert.deepEqual(messagesOf('update t set a = 1 where x = 1'), ["Unknown column 'x' in 'where clause'"]);
	assert.deepEqual(messagesOf('update t set a = x'), ["Unknown column 'x' in 'field list'"]);
	assert.deepEqual(messagesOf('update t set a = 1 order by x'), ["Unknown column 'x' in 'order clause'"]);
	assert.deepEqual(messagesOf('update t set a = (select max(d) from u where u.a = t.a) order by b limit 1'), []);
	assert.deepEqual(messagesOf('with c as (select 1 as v) update t join c set t.a = c.v'), []);
});

test('DELETE sees its tables by their aliases', () => {
	assert.deepEqual(messagesOf('delete from t as v where v.a = 1'), []);
	assert.deepEqual(messagesOf('delete from t as v where t.a = 1'), ["Unknown column 't.a' in 'where clause'"]);
	assert.deepEqual(messagesOf('delete from t order by x'), ["Unknown column 'x' in 'order clause'"]);
	assert.deepEqual(messagesOf('delete v from t as v join u on v.a = u.a'), []);
	assert.deepEqual(messagesOf('delete from t, u using t join u where x = 1'), ["Unknown column 'x' in 'where clause'"]);
});

test('variables, string arguments and ANSI_QUOTES', () => {
	assert.deepEqual(
		messagesOf('select @a, @@sql_mode, date_add(a, interval 1 day), get_format(date, \'EUR\'), "x" from t'),
		[],
	);
	assert.deepEqual(messagesOf('select "x" from t', { ...caseSensitive, sqlMode: 'ANSI_QUOTES' }), [
		"Unknown column 'x' in 'field list'",
	]);
	assert.deepEqual(messagesOf('select a from t limit 1'), []);
});

test('the tables that the text creates count, and a statement that the document cannot read stops the proof', () => {
	assert.deepEqual(messagesOf('create table n (m int); select m, x from n'), ["Unknown column 'x' in 'field list'"]);
	assert.deepEqual(messagesOf('create table n (m int) select a from t; select m, a, x from n'), [
		"Unknown column 'x' in 'field list'",
	]);
	assert.deepEqual(messagesOf('create table n like t; select a, x from n'), ["Unknown column 'x' in 'field list'"]);
	assert.deepEqual(messagesOf('create table n (m int); select m from p.n'), []);
	assert.deepEqual(messagesOf('create table n (m int); select x from t'), ["Unknown column 'x' in 'field list'"]);
	assert.deepEqual(messagesOf('create table n (m int); select * from t, nosuch'), ["Table 'p.nosuch' doesn't exist"]);
	assert.deepEqual(messagesOf('alter table t add x int; select x from t'), []);
	assert.deepEqual(messagesOf('create view v as select a from t; select * from v'), []);
	assert.deepEqual(messagesOf('use q; select e from t'), []);
	assert.deepEqual(messagesOf('call f(); select * from nosuch'), []);
	assert.deepEqual(messagesOf('create table n (m int); select x from n', {}), ["Unknown column 'x' in 'field list'"]);
});

test('the bodies of stored programs and triggers give no problems, because their variables and parameters look like columns', () => {
	assert.deepEqual(messagesOf('create procedure p(x int) begin select x, y from t; end'), []);
	assert.deepEqual(messagesOf('create trigger g before insert on t for each row set new.a = old.b + v'), []);
	assert.deepEqual(messagesOf('insert into t (a) select a from t on duplicate key update b = t.b'), [
		"Column 't.b' in field list is ambiguous",
	]);
});

test('the problems follow the text after an update, and give the statement index', () => {
	const document = createDocument('select a from t', caseSensitive);
	assert.deepEqual(document.nameProblems(), []);
	document.update('select 1;\nselect x from t');
	const [problem] = document.nameProblems();
	assert.deepEqual([problem.statement, problem.start, problem.end, problem.kind], [1, 17, 18, 'unknownColumn']);
});

test('utils.names resolves the SET items of an UPDATE of several tables and lists what the statement writes', () => {
	const ast = createDocument('update t as v join u on v.a = u.a set v.b = d where u.d > 0').ast(0);
	const analysis = utils.names.analyze(ast, { schema });
	const targets = utils.ast.findAll(ast, 'assignmentTarget').map((target) => analysis.resolve(target));
	assert.deepEqual(
		targets.map((result) => (result.kind === 'column' ? `${result.relation.alias}.${result.column}` : result.kind)),
		['v.b'],
	);
	assert.deepEqual(
		analysis.relations().map((usage) => `${usage.schema}.${usage.name} ${usage.status} ${usage.access.join(',')}`),
		['p.t found write', 'p.u found read'],
	);
	const deleted = createDocument('delete v from t as v join u on v.a = u.a').ast(0);
	assert.deepEqual(
		utils.names.analyze(deleted, { schema }).relations().map((usage) => `${usage.name} ${usage.access.join(',')}`),
		['t write', 'u read'],
	);
	const single = createDocument('delete from t where a in (select a from u)').ast(0);
	assert.deepEqual(
		utils.names.analyze(single, { schema }).relations().map((usage) => `${usage.name} ${usage.access.join(',')}`),
		['t write', 'u read'],
	);
	assert.equal(utils.names.findRelation(['T'], schema).status, 'found');
	assert.equal(utils.names.findRelation(['X'], schema, 0).status, 'missing');
});

test('the columns of VALUES are column_0, column_1 and so on', () => {
	assert.deepEqual(messagesOf('values row(1, 2) order by column_1'), []);
	assert.deepEqual(messagesOf('select * from (values row(1, 2)) as d where column_1 = 2'), []);
	assert.deepEqual(messagesOf('select * from (values row(1, 2)) as d where column2 = 2'), [
		"Unknown column 'column2' in 'where clause'",
	]);
});

// The expected messages are the answers of MySQL 9.7.4, which ran each statement in a database with the same tables.
test('the statements that name a table outside a query check it, as the server runs them', () => {
	const missing = "Table 'p.nosuch' doesn't exist";
	for (
		const sql of [
			"load data infile 'f' into table nosuch",
			'handler nosuch open',
			'show columns from nosuch',
			'show index from nosuch',
			'show create table nosuch',
			'lock tables t read, nosuch write',
			'describe nosuch',
			'alter table nosuch add c int',
			'create index i on nosuch (a)',
			'create table c like nosuch',
			'grant select on nosuch to u',
			'create trigger tr before insert on nosuch for each row set @x = 1',
			'rename table nosuch to z',
			'truncate table nosuch',
			'drop index i on nosuch',
			'flush tables nosuch with read lock',
			// The server reports these in a row of the result.
			'optimize table t, nosuch',
			'analyze table nosuch',
			'cache index nosuch in default',
		]
	) {
		assert.deepEqual(messagesOf(sql), [missing], sql);
	}
	assert.deepEqual(messagesOf('drop table nosuch'), ["Unknown table 'p.nosuch'"]);
	assert.deepEqual(messagesOf('create table c (x int, foreign key (x) references nosuch (a))'), [
		"Failed to open the referenced table 'nosuch'",
	]);
});

test('the statements that name a column outside a query check it, with the message of each statement', () => {
	assert.deepEqual(messagesOf("load data infile 'f' into table t (a, @v, nosuch)"), [
		"Unknown column 'nosuch' in 'field list'",
	]);
	assert.deepEqual(messagesOf('alter table t drop column nosuch'), [
		"Can't DROP 'nosuch'; check that column/key exists",
	]);
	assert.deepEqual(messagesOf('alter table t rename column nosuch to z'), ["Unknown column 'nosuch' in 't'"]);
	assert.deepEqual(messagesOf('alter table t change nosuch z int'), ["Unknown column 'nosuch' in 't'"]);
	assert.deepEqual(messagesOf('alter table t modify nosuch int'), ["Unknown column 'nosuch' in 't'"]);
	assert.deepEqual(messagesOf('alter table t alter column nosuch set default 1'), ["Unknown column 'nosuch' in 't'"]);
	assert.deepEqual(messagesOf('alter table t add index (a), add index (nosuch)'), [
		"Key column 'nosuch' doesn't exist in table",
	]);
	assert.deepEqual(messagesOf('create index i on t (nosuch)'), ["Key column 'nosuch' doesn't exist in table"]);
	assert.deepEqual(messagesOf('create index i on t ((nosuch + 1))'), ["Unknown column 'nosuch' in 'functional index'"]);
	assert.deepEqual(messagesOf('grant select (a, nosuch) on t to u'), ["Unknown column 'nosuch' in 't'"]);
	assert.deepEqual(messagesOf('set @x = (select nosuch from t)'), ["Unknown column 'nosuch' in 'field list'"]);
	assert.deepEqual(messagesOf('do (select nosuch from t)'), ["Unknown column 'nosuch' in 'field list'"]);
	assert.deepEqual(messagesOf('alter view v as select nosuch from t'), ["Unknown column 'nosuch' in 'field list'"]);
	const [problem] = createDocument('alter table t drop column nosuch', caseSensitive).nameProblems();
	assert.deepEqual([problem.start, problem.end], [26, 32]);
});

test('IF EXISTS, a table of the text, a grant of CREATE and the objects that the description lacks give no problem', () => {
	for (
		const sql of [
			'drop table if exists nosuch',
			'create table nosuch (a int); alter table nosuch drop column a',
			'alter table t add column z int, add index (z)',
			'grant create on nosuch to u',
			'grant all on p.nosuch to u',
			'revoke select on nosuch from u',
			'checksum table nosuch',
			'flush tables nosuch',
			"show columns from t like 'nosuch'",
			'drop index nosuch on t',
			'create table c (x int, foreign key (x) references nosuch (a)) engine = myisam',
			'create temporary table tt (a int); select a from tt',
			'call p()',
			'handler nosuch read first',
			'select nosuch from information_schema.tables',
		]
	) {
		assert.deepEqual(messagesOf(sql), [], sql);
	}
});

test('the keys of CREATE TABLE, AFTER, EXCHANGE PARTITION, SET of LOAD DATA and the rows of a trigger name columns', () => {
	assert.deepEqual(messagesOf('create table c (x int, primary key (nosuch))'), [
		"Key column 'nosuch' doesn't exist in table",
	]);
	assert.deepEqual(messagesOf('create table c (x int, foreign key (nosuch) references t (a))'), [
		"Key column 'nosuch' doesn't exist in table",
	]);
	assert.deepEqual(messagesOf('create table c (x int, key (x), unique (x))'), []);
	assert.deepEqual(messagesOf('alter table t add column z int after nosuch'), ["Unknown column 'nosuch' in 't'"]);
	assert.deepEqual(messagesOf('alter table t add foreign key (nosuch) references t (a)'), [
		"Key column 'nosuch' doesn't exist in table",
	]);
	assert.deepEqual(messagesOf('alter table t add index (b, (nosuch + 1))'), [
		"Unknown column 'nosuch' in 'functional index'",
	]);
	assert.deepEqual(messagesOf('alter table t exchange partition p with table nosuch'), [
		"Table 'p.nosuch' doesn't exist",
	]);
	assert.deepEqual(messagesOf("load data infile 'f' into table t set nosuch = 1"), [
		"Unknown column 'nosuch' in 'field list'",
	]);
	assert.deepEqual(
		messagesOf(
			'create trigger tr before update on t for each row begin if new.nosuch > 0 then set @y = OLD.nosuch; end if; end',
		),
		["Unknown column 'nosuch' in 'NEW'", "Unknown column 'nosuch' in 'OLD'"],
	);
	assert.deepEqual(
		messagesOf(
			'create trigger tr before insert on t for each row begin if old.nosuch > 0 then set @y = new.a; end if; end',
		),
		[],
	);
});
