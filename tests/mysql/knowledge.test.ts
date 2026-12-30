import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type SchemaDescription } from '../../dialects/mysql/src/index.ts';

const schema: SchemaDescription = {
	searchPath: ['shop'],
	schemas: [{ name: 'shop', relations: [{ name: 't', kind: 'table', columns: [{ name: 'a' }, { name: 'b' }] }] }],
};

function problems(text: string): string[] {
	return createDocument(text, { schema }).nameProblems().map((problem) => problem.message);
}

/** The relations that the text defines, with their kind and columns. */
function definitions(text: string): [string, string | undefined, string[]][] {
	return createDocument(text)
		.knowledge.relations.filter((relation) => relation.origin === 'definition')
		.map((relation) => [relation.name, relation.kind, relation.columns.map((column) => column.name)]);
}

test('ALTER TABLE adds, changes and renames the columns of a table of the text, and a column that it adds is known', () => {
	assert.deepEqual(
		definitions(
			'create table n (id int, body text); alter table n add (title text, index (title)), change body content text, modify id bigint, rename column id to key_id',
		),
		[['n', 'table', ['key_id', 'content', 'title']]],
	);
	assert.deepEqual(problems('alter table t add column c int; select a, c from t'), []);
	assert.deepEqual(problems('alter table t change b d int; select d from t'), []);
	assert.deepEqual(problems('alter table t add column c int; select x from t'), ["Unknown column 'x' in 'field list'"]);
});

test('CREATE VIEW and ALTER VIEW define a view with the columns of the query, and its name problems are checked', () => {
	assert.deepEqual(definitions('create view v (x, y) as select 1, 2'), [['v', 'view', ['x', 'y']]]);
	assert.deepEqual(definitions('create view v as select 1 as x; alter view v as select 2 as z'), [['v', 'view', [
		'z',
	]]]);
	assert.deepEqual(problems('create view v as select a from t; select a, x from v'), [
		"Unknown column 'x' in 'field list'",
	]);
	assert.deepEqual(problems('create view v as select missing from t'), ["Unknown column 'missing' in 'field list'"]);
});

test('RENAME TABLE and DROP change the relations of the text, and a database of the text is a schema', () => {
	assert.deepEqual(definitions('create table n (id int); rename table n to m'), [['m', 'table', ['id']]]);
	assert.deepEqual(definitions('create table n (id int); drop table n'), []);
	assert.deepEqual(problems('rename table t to u; select a from u'), []);
	assert.deepEqual(
		createDocument('create database d2').knowledge.schemas.map((item) => item.name),
		['d2'],
	);
	assert.deepEqual(
		createDocument('create database d2; drop schema d2').knowledge.schemas.map((item) => item.name),
		[],
	);
});

test('a procedure and a function of the text are known, and their parameters, variables, cursors, labels and the rows of a trigger give no name problem', () => {
	assert.deepEqual(
		createDocument(
			'create procedure p() select 1; create function f(x int) returns int return x; create function g returns string soname "g.so"',
		).knowledge.functions.map((item) => item.name),
		['p', 'f', 'g'],
	);
	const bodies = [
		'create procedure p(x int, out r int) begin declare y int default x; declare c cursor for select a from t; declare continue handler for not found set y = 0; l: loop fetch c into y; if y > x then leave l; end if; end loop l; select x, y into r, y from t where a = x limit 1; end',
		'create function f(x int) returns int begin declare n int; select count(*) into n from t where a = x; return n; end',
		'create trigger g before update on t for each row begin set new.a = old.b + 1; if new.b is null then set new.b = old.a; end if; end',
		'create event e on schedule every 1 day do begin declare d int; set d = 1; delete from t where a = d; end',
	];
	for (const body of bodies) assert.deepEqual(problems(body), [], body);
	assert.deepEqual(problems(`${bodies[0]}; select x from t`), ["Unknown column 'x' in 'field list'"]);
});
