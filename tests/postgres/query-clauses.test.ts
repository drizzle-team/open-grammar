import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { isSameClause, parseClause, type SameClauseOptions } from '../../dialects/postgres/src/query/index.ts';

test('parseClause parses one expression or one type name and nothing else', () => {
	assert.equal(parseClause('a_expr', "lower(email) <> 'x'").ast?.kind, 'binaryExpression');
	assert.deepEqual(parseClause('Typename', 'timestamp (3) with time zone').ast?.name, ['timestamptz']);
	assert.equal(parseClause('a_expr', 'a +').errors[0].message, 'syntax error at end of input');
	assert.equal(parseClause('a_expr', '1; select 2').errors[0].message, 'syntax error at or near ";"');
	assert.equal(parseClause('a_expr', 'select 1').ast, null);
	assert.equal(parseClause('Typename', 'a + 1').ast, null);
	assert.equal(parseClause('a_expr', '').ast, null);
});

const columnTypes = { a: 'integer', b: 'integer', c: 'boolean', email: 'varchar(255)', Email: 'varchar', status: 'text', name: 'text', d: 'date', v: 'varchar(20)', list: 'integer[]', id: 'bigint' };

/** Conditions of a check as a schema has them. */
const checks = [
	'a > 0 and b < 5',
	'(a > 0 and b < 5) and c',
	"email <> 'test@gmail.com'",
	'lower("Email") = \'x\'',
	"status in ('a', 'b')",
	'a not in (1, 2)',
	'a between 1 and 5',
	'a not between 1 and 5',
	"name like 'x%'",
	"name not ilike 'x%'",
	'a != 1',
	'cast(a as bigint) > id',
	'A + B > 0',
	'a::pg_catalog.int8 > id',
	'c is not true or d is null',
	"case when a > 0 then status = 'x' else c end",
	'coalesce(a, b, 0) >= 0 and char_length(name) < 10',
];

/** Column defaults as a schema has them, by column. */
const defaults: readonly (readonly [keyof typeof columnTypes, string])[] = [
	['d', 'now()'],
	['status', "'x'"],
	['v', "'x'"],
	['d', "'2026-01-01'"],
	['list', "'{}'"],
	['list', 'array[1, 2]'],
	['a', '1 + 2'],
	['id', "nextval('s'::regclass)"],
	['c', 'TRUE'],
	['name', "upper('a') || 'b'"],
];

test('isSameClause sees through the form in which Postgres stores a check and a default', async () => {
	const database = new PGlite();
	const columns = Object.entries(columnTypes).map(([name, type]) => `"${name}" ${type}`);
	await database.exec(`create sequence s; create table t (${columns.join(', ')})`);
	for (const check of checks) {
		await database.exec(`alter table t add constraint k check (${check})`);
		const stored = (await database.query<{ text: string }>("select pg_get_expr(conbin, conrelid) as text from pg_constraint where conname = 'k'")).rows[0].text;
		assert.equal(isSameClause('a_expr', check, stored, { columnTypes }), true, `${check} and ${stored}`);
		await database.exec('alter table t drop constraint k');
	}
	for (const [column, value] of defaults) {
		await database.exec(`alter table t alter column "${column}" set default ${value}`);
		const stored = (await database.query<{ text: string }>('select pg_get_expr(adbin, adrelid) as text from pg_attrdef')).rows[0].text;
		assert.equal(isSameClause('a_expr', value, stored, { type: columnTypes[column] }), true, `${value} and ${stored}`);
		await database.exec(`alter table t alter column "${column}" drop default`);
	}
	await database.close();
});

const differentPairs: readonly (readonly [string, string, SameClauseOptions?])[] = [
	['a > 0', '(a >= 0)'],
	['a and b', '(a OR b)'],
	['"Email"', 'email'],
	["'1'::integer", "'1'"],
	['id::text', 'id', { columnTypes: { id: 'integer' } }],
	['id::text', 'id'],
	["'x'::text", "'y'::text"],
	['a + b', '(b + a)'],
	['now()', 'CURRENT_TIMESTAMP'],
];

test('isSameClause keeps expressions with another meaning apart', () => {
	for (const [left, right, options] of differentPairs) assert.equal(isSameClause('a_expr', left, right, options), false, `${left} and ${right}`);
});

test('isSameClause compares type names by their canonical name', () => {
	assert.equal(isSameClause('Typename', 'int', 'integer'), true);
	assert.equal(isSameClause('Typename', 'decimal(10, 2)', 'numeric(10,2)'), true);
	assert.equal(isSameClause('Typename', 'timestamptz(3)', 'timestamp(3) with time zone'), true);
	assert.equal(isSameClause('Typename', 'character varying(20)[]', 'varchar(20)[]'), true);
	assert.equal(isSameClause('Typename', 'varchar(20)', 'varchar(21)'), false);
	assert.equal(isSameClause('Typename', 'int', 'bigint'), false);
});

test('isSameClause compares texts that do not parse as texts', () => {
	assert.equal(isSameClause('a_expr', 'a +', ' a + '), true);
	assert.equal(isSameClause('a_expr', 'a +', 'a'), false);
});
