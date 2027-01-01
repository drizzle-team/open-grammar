import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
	neverNullFunctions,
	partialForms,
	partialOperators,
	strictComparisons,
	totalForms,
	totalFunctions,
} from '../../dialects/postgres/src/types/nullability.ts';

/** Values of each type that are not NULL, with the odd ones first: empty, zero, negative and infinite. */
const samples: Readonly<Record<string, readonly string[]>> = {
	'"char"': ["''", "'a'"],
	bigint: ['0', '-3', '7'],
	bit: ["B'0'", "B'101'"],
	'bit varying': ["B''", "B'101'"],
	boolean: ['false', 'true'],
	box: ["'(0,0),(0,0)'", "'(1,2),(3,4)'"],
	bytea: ["''", "'\\x0102'"],
	character: ["''", "'ab'"],
	cidr: ["'0.0.0.0/0'", "'10.1.0.0/16'", "'::/0'"],
	circle: ["'<(0,0),0>'", "'<(1,2),3>'"],
	date: ["'infinity'", "'2024-02-29'"],
	'double precision': ['0', '-1.5', "'NaN'", "'Infinity'"],
	inet: ["'0.0.0.0'", "'10.1.2.3/8'", "'::1'"],
	int2vector: ["''", "'1 2'"],
	int4multirange: ["'{}'", "'{[1,5),[7,9)}'", "'{(,)}'"],
	int4range: ["'empty'", "'[1,5)'", "'(,)'"],
	integer: ['0', '-3', '2'],
	interval: ["'0'", "'1 month -3 days 2 hours'"],
	json: ["'null'", "'{}'", "'[]'", '\'{"a": null, "b": [1]}\'', "'[null, 1]'", "'1'"],
	jsonb: ["'null'", "'{}'", "'[]'", '\'{"a": null, "b": [1]}\'', "'[null, 1]'", "'1'"],
	jsonpath: ["'$'", "'$.a'"],
	line: ["'{1,2,3}'", "'{0,1,0}'"],
	lseg: ["'[(0,0),(0,0)]'", "'[(1,2),(3,4)]'"],
	macaddr: ["'08:00:2b:01:02:03'"],
	macaddr8: ["'08:00:2b:01:02:03:04:05'"],
	money: ['0::int::money', '12::int::money'],
	name: ["''", "'ab'"],
	numeric: ['0', '-1.5', "'NaN'", "'Infinity'"],
	numrange: ["'empty'", "'[1,5)'", "'(,)'"],
	oid: ['0', '25'],
	oidvector: ["''", "'1 2'"],
	path: ["'[(0,0)]'", "'((1,2),(3,4))'"],
	pg_lsn: ["'0/0'", "'1/2'"],
	point: ["'(0,0)'", "'(1,2)'"],
	polygon: ["'((0,0))'", "'((0,0),(1,0),(1,1))'"],
	real: ['0', '-1.5', "'NaN'", "'Infinity'"],
	regconfig: ["'simple'"],
	regclass: ["'pg_class'"],
	smallint: ['0', '-3', '2'],
	text: ["''", "'a'", "'day'", "'ab c'", "'UTC'", "'2'"],
	tid: ["'(0,1)'"],
	'time with time zone': ["'00:00+00'", "'12:30+02'"],
	'time without time zone': ["'00:00'", "'12:30'"],
	'timestamp with time zone': ["'infinity'", "'2024-02-29 12:30+00'"],
	'timestamp without time zone': ["'infinity'", "'2024-02-29 12:30'"],
	tsmultirange: ["'{}'"],
	tsquery: ["''", "'a & !b'"],
	tsrange: ["'empty'", "'(,)'"],
	tsvector: ["''", "'a:1 b:2'"],
	uuid: ["'00000000-0000-0000-0000-000000000000'"],
	xid: ["'1'"],
	'integer[]': ["'{}'", "'{1,2}'", "'{{1,2},{3,4}}'"],
	'text[]': ["'{}'", "'{a,b}'"],
	'"char"[]': ["'{a}'"],
	'numeric[]': ["'{}'", "'{1,2}'"],
	'double precision[]': ["'{1,2}'"],
	'bigint[]': ["'{}'", "'{1,2}'"],
	record: ['row(1, null)', 'row(1, 2)'],
};

/** A real type in place of a polymorphic one. */
const realTypes: Readonly<Record<string, string>> = {
	'"any"': 'integer',
	anyarray: 'integer[]',
	anycompatible: 'integer',
	anycompatiblearray: 'integer[]',
	anycompatiblemultirange: 'int4multirange',
	anycompatiblenonarray: 'integer',
	anycompatiblerange: 'int4range',
	anyelement: 'integer',
	anymultirange: 'int4multirange',
	anynonarray: 'integer',
	anyrange: 'int4range',
};

/** The most calls of one form. */
const callLimit = 24;

let db: PGlite;

before(async () => {
	db = await PGlite.create();
	// Gives true when an expression is NULL, and false when it has a value or an error.
	await db.exec(`create function gives_null(expression text) returns boolean language plpgsql as $$
		declare result boolean;
		begin
			execute format('select bool_or(x is not distinct from null) from (select %s limit 100) t (x)', expression) into result;
			return coalesce(result, false);
		exception when others then return false;
		end $$`);
});

after(() => db.close());

/** The lists of arguments for the types: each value of each type with the values of the other types. */
function argumentsOf(types: readonly string[]): string[][] | null {
	const lists = types.map((type) => {
		const real = realTypes[type] ?? type;
		return samples[real]?.map((value) => `${value}::${real}`);
	});
	if (lists.some((list) => list === undefined)) return null;
	let calls: string[][] = [[]];
	for (const list of lists as string[][]) calls = calls.flatMap((call) => list.map((value) => [...call, value]));
	// The calls are spread over all combinations when there are too many.
	const step = Math.max(1, calls.length / callLimit);
	return Array.from({ length: Math.min(calls.length, callLimit) }, (_, index) => calls[Math.floor(index * step)]);
}

async function nullsOf(expressions: readonly string[]): Promise<string[]> {
	const result = await db.query<{ expression: string }>(
		'select expression from unnest($1::text[]) expression where gives_null(expression)',
		[expressions],
	);
	return result.rows.map((row) => row.expression);
}

test('the functions of the lists of the NULL rules exist and give a value for values', async () => {
	const forms = await db.query<{ name: string; types: string[]; variadic: boolean; form: string }>(
		`select proname as name, provariadic <> 0 as variadic,
			array(select format_type(o, null) from unnest(proargtypes::oid[]) with ordinality u(o, i) order by i) as types,
			concat_ws(' ', proname, array_to_string(array(
				select typname from unnest(proargtypes::oid[]) with ordinality u(o, i) join pg_type t on t.oid = o order by i
			), ' ')) as form
		from pg_proc where pronamespace = 'pg_catalog'::regnamespace and prokind = 'f'`,
	);
	const names = new Set(forms.rows.map((form) => form.name));
	const windowNames = ['count', 'cume_dist', 'dense_rank', 'ntile', 'percent_rank', 'rank', 'row_number'];
	assert.deepEqual([...totalFunctions].filter((name) => !names.has(name)), []);
	assert.deepEqual([...neverNullFunctions].filter((name) => !names.has(name) && !windowNames.includes(name)), []);
	const expressions: string[] = [];
	const uncovered = new Set(totalFunctions);
	assert.deepEqual([...totalForms].filter((form) => !forms.rows.some((row) => row.form === form)), []);
	for (const { name, types, variadic, form } of forms.rows) {
		if (neverNullFunctions.has(name)) {
			expressions.push(`pg_catalog.${name}(${types.map((type) => `null::${realTypes[type] ?? type}`).join(', ')})`);
		} else if (!totalFunctions.has(name) && !totalForms.has(form)) continue;
		const calls = argumentsOf(variadic ? types.slice(0, -1) : types);
		if (calls === null) continue;
		uncovered.delete(name);
		for (const call of calls) {
			// The lists say that they leave out these two cases.
			if (['date_part', 'extract', 'to_char'].includes(name) && call.some((value) => /infinity/i.test(value))) continue;
			if (['to_char', 'to_number'].includes(name) && call[1].startsWith("''")) continue;
			expressions.push(`pg_catalog.${name}(${[...call, ...(variadic ? ["'a'"] : [])].join(', ')})`);
		}
	}
	assert.deepEqual([...uncovered], [], 'functions without sample values for any form');
	assert.deepEqual(await nullsOf(expressions), []);
});

test('the operators give a value for values, except those of the list', async () => {
	const forms = await db.query<{ name: string; left: string | null; right: string }>(
		`select distinct oprname as name, case when oprleft <> 0 then format_type(oprleft, null) end as left,
			format_type(oprright, null) as right from pg_operator where oprnamespace = 'pg_catalog'::regnamespace`,
	);
	const expressions = forms.rows.filter((form) =>
		!partialOperators.has(form.name) && !partialForms.has(`${form.name} ${form.left} ${form.right}`)
	).flatMap(({ name, left, right }) =>
		(argumentsOf(left === null ? [right] : [left, right]) ?? []).map((call) =>
			call.length === 1 ? `${name} ${call[0]}` : `${call[0]} ${name} ${call[1]}`
		)
	);
	assert.ok(expressions.length > 3000, String(expressions.length));
	assert.deepEqual(await nullsOf(expressions), []);
	assert.deepEqual(
		[...partialOperators, ...strictComparisons].filter((name) => !forms.rows.some((form) => form.name === name)),
		[],
	);
});
