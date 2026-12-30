import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument } from '../../dialects/postgres/src/document.ts';
import type { SchemaDescription } from '../../shared/names/index.ts';

// The name problems of the shared code, through the Postgres document.

const schema: SchemaDescription = {
	schemas: [
		{
			name: 'public',
			relations: [
				{ name: 'users', kind: 'table', columns: [{ name: 'id', type: 'integer' }, { name: 'email', type: 'text' }] },
				{
					name: 'onek',
					kind: 'table',
					columns: [{ name: 'unique1', type: 'integer' }, { name: 'stringu1', type: 'name' }],
				},
			],
			functions: [{ name: 'user_count', signature: '() returns bigint' }],
		},
	],
};

function problemsOf(text: string, documentSchema: SchemaDescription | null = schema): string[] {
	return createDocument(text, { schema: documentSchema ?? undefined })
		.nameProblems()
		.map((problem) => `${problem.statement}:${text.slice(problem.start, problem.end)}: ${problem.message}`);
}

test('name problems: nameProblems gives the messages of Postgres and keeps them out of errors', () => {
	const document = createDocument('select emial from users; select * from userz', { schema });
	assert.deepEqual(document.errors, []);
	const [column, relation] = document.nameProblems();
	assert.deepEqual(
		{
			kind: column.kind,
			code: column.code,
			message: column.message,
			hint: column.hint,
			statement: column.statement,
			start: column.start,
			end: column.end,
		},
		{
			kind: 'unknownColumn',
			code: '42703',
			message: 'column "emial" does not exist',
			hint: 'Perhaps you meant to reference the column "users.email".',
			statement: 0,
			start: 7,
			end: 12,
		},
	);
	assert.deepEqual(column.replacements, [{ start: 7, end: 12, text: 'email', label: 'users.email' }]);
	assert.equal(relation.message, 'relation "userz" does not exist');
	assert.equal(relation.code, '42P01');
});

test('name problems: an unknown INSERT target is the written table name, without its alias', () => {
	const text = 'insert into public.userz as u (email) values (1)';
	const [problem] = createDocument(text, { schema }).nameProblems();
	assert.equal(text.slice(problem.start, problem.end), 'public.userz');
	assert.equal(problem.message, 'relation "public.userz" does not exist');
	assert.deepEqual(problem.replacements, [{ start: 19, end: 24, text: 'users', label: 'users' }]);
});

test('name problems: a relation that the text defines, changes or renames counts with all its columns in every statement', () => {
	assert.deepEqual(
		problemsOf(
			'select b, c from t; create table t (a int); alter table t add column b int; alter table t rename column a to c; alter table t drop column b; select a, b, c, d from t',
		),
		['5:d: column "d" does not exist'],
	);
	assert.deepEqual(
		problemsOf('select x from t2; create table t (x int); alter table t rename to t2; drop table t2; select y from t'),
		['4:y: column "y" does not exist'],
	);
	assert.deepEqual(problemsOf('alter table users add column phone text; select phone, mobile from users'), [
		'1:mobile: column "mobile" does not exist',
	]);
	assert.deepEqual(
		problemsOf(
			'create table t (like users); create view v as select * from users; select phone from t; select phone from v',
		),
		['2:phone: column "phone" does not exist', '3:phone: column "phone" does not exist'],
	);
});

test('name problems: without a schema, only what the text proves is a problem', () => {
	assert.deepEqual(
		problemsOf(
			'select nope from users; select x.id from users; with c as (select 1 as q) select r from c; create table t (a int); select b from t',
			null,
		),
		[
			'1:x.id: missing FROM-clause entry for table "x"',
			'2:r: column "r" does not exist',
			'4:b: column "b" does not exist',
		],
	);
});

test('name problems: incomplete definitions, a search path change, hidden definitions and broken statements give no problem', () => {
	assert.deepEqual(problemsOf('create table t as select * from generate_series(1, 2) g; select a from t'), []);
	assert.deepEqual(problemsOf('create table t (a int, b; select c from t'), []);
	assert.deepEqual(problemsOf('set search_path = other; select nope from users; select * from userz'), []);
	assert.deepEqual(problemsOf('create extension x; select * from userz; select nope from users'), [
		'2:nope: column "nope" does not exist',
	]);
	assert.deepEqual(problemsOf('select emial from users where'), []);
	assert.deepEqual(problemsOf('create table t (a int); select * from users', { schemas: [] }), []);
	assert.deepEqual(
		problemsOf('select * from pg_class; select * from information_schema.tables; select ctid from users'),
		[],
	);
	assert.deepEqual(
		problemsOf('create function f() returns int language sql begin atomic select nope from users; end'),
		[],
	);
	assert.deepEqual(problemsOf('create schema s create table t (a int check (b > 0))'), []);
});

test('name problems: DROP without IF EXISTS, TRUNCATE and COPY name relations', () => {
	assert.deepEqual(
		problemsOf(
			'drop table nope; drop table if exists nope; drop view users; truncate userz; copy userz from stdin; drop table nope.x',
		),
		[
			'0:nope: table "nope" does not exist',
			'3:userz: relation "userz" does not exist',
			'4:userz: relation "userz" does not exist',
		],
	);
});

test('name problems: a schema that the description does not hold gives no problem in any statement', () => {
	const statements = [
		'select * from auth.users',
		'select nick, auth.users.nick from auth.users',
		'insert into auth.users (nick) values (1)',
		'update auth.users set nick = 1',
		'delete from auth.users where nick = 1',
		'truncate auth.users',
		'copy auth.users from stdin',
		'lock auth.users',
		'vacuum auth.users',
		'analyze auth.users',
		'refresh materialized view auth.recent',
		'drop table auth.users',
		'drop view auth.recent',
	];
	assert.deepEqual(problemsOf(statements.join(';\n')), []);
	// A schema that the text creates holds what the text proves, and nothing more is proven missing.
	assert.deepEqual(
		problemsOf(
			'create schema auth; create table auth.users (id int); select nick from auth.users; select * from auth.roles; drop table auth.roles',
		),
		['2:nick: column "nick" does not exist'],
	);
});

test('name problems: a name with a database gives no problem', () => {
	assert.deepEqual(
		problemsOf(
			'select nick from otherdb.public.users; select otherdb.public.users.nick from otherdb.public.users; select * from otherdb.public.nope; truncate otherdb.public.nope',
		),
		[],
	);
});

test('name problems: a partial relation, a partial schema and a search path that is not known prove only what is certain', () => {
	const withUsers = (
		users: Partial<SchemaDescription['schemas'][number]['relations'][number]>,
		extra: Partial<SchemaDescription> = {},
		namespace: Partial<SchemaDescription['schemas'][number]> = {},
	): SchemaDescription => ({
		...extra,
		schemas: [{
			...schema.schemas[0],
			...namespace,
			relations: schema.schemas[0].relations.map((
				relation,
			) => (relation.name === 'users' ? { ...relation, ...users } : relation)),
		}, ...(extra.schemas ?? [])],
	});
	// The columns of a partial relation are not loaded, so no column of it is missing, and no hint names another relation.
	assert.deepEqual(
		problemsOf('select nope, users.nope from users; select emial from users, onek', withUsers({ isPartial: true })),
		[],
	);
	assert.deepEqual(problemsOf('select o.stringu2 from users u, onek o', withUsers({ isPartial: true })), [
		'0:o.stringu2: column o.stringu2 does not exist',
	]);
	assert.equal(
		createDocument('select o.stringu2 from users u, onek o', { schema: withUsers({ isPartial: true }) })
			.nameProblems()[0].hint,
		undefined,
	);
	// A partial schema can hold the relation.
	assert.deepEqual(
		problemsOf(
			'select * from userz; drop table userz; truncate public.userz; select emial from users',
			withUsers({}, {}, { isPartial: true }),
		),
		['3:emial: column "emial" does not exist'],
	);
	// A search path that is not known: a name of two schemas is not certain, and a name of one schema is.
	const twoSchemas = withUsers({}, {
		isSearchPathKnown: false,
		schemas: [{
			name: 'auth',
			relations: [{ name: 'users', kind: 'table', columns: [{ name: 'id' }, { name: 'nick' }] }],
		}],
	});
	assert.deepEqual(
		problemsOf(
			'select emial from users; select stringu2 from onek; select nick from auth.users; select * from userz',
			twoSchemas,
		),
		[
			'1:stringu2: column "stringu2" does not exist',
			'3:userz: relation "userz" does not exist',
		],
	);
	assert.deepEqual(problemsOf('select * from userz', { ...twoSchemas, isPartial: true }), []);
});
