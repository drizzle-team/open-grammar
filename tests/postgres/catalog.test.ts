import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { catalogFile, importCatalog, readCatalogSources } from '../../dialects/postgres/import/catalog.ts';
import {
	castText,
	functionText,
	operatorText,
	rangeText,
	typeText,
} from '../../dialects/postgres/src/generated/catalog.ts';
import { repositoryDir } from '../../generator/writer.ts';

let db: PGlite;

before(async () => {
	db = await PGlite.create();
});

after(() => db.close());

async function linesOf(query: string): Promise<string[]> {
	return (await db.query<{ line: string }>(query)).rows.map((row) => row.line).sort();
}

test('the generated catalog is the import of the upstream files', () => {
	assert.equal(readFileSync(join(repositoryDir, catalogFile), 'utf8'), importCatalog(readCatalogSources()));
});

test('the types, ranges and casts are those of Postgres', async () => {
	// A new database also has the row types of its tables and the types of information_schema.
	const own = `typnamespace = 'pg_catalog'::regnamespace and typrelid = 0`;
	const types = typeText.split('\n').flatMap((line) => {
		const [name, , , , array] = line.split(' ');
		return array === 'a' ? [name, `_${name}`] : [name];
	});
	const rowTypes = new Set(await linesOf(`select typname::text as line from pg_type where typrelid <> 0`));
	assert.deepEqual(
		types.filter((name) => !rowTypes.has(name) && !rowTypes.has(name.slice(1))).sort(),
		(await linesOf(`select typname::text as line from pg_type where ${own}`)).filter((name) =>
			!rowTypes.has(name.slice(1))
		),
	);
	assert.deepEqual(
		rangeText.split('\n').sort(),
		await linesOf(
			`select concat_ws(' ', r.typname, s.typname, m.typname) as line from pg_range
			join pg_type r on r.oid = rngtypid join pg_type s on s.oid = rngsubtype join pg_type m on m.oid = rngmultitypid`,
		),
	);
	assert.deepEqual(
		castText.split('\n').sort(),
		await linesOf(
			`select concat_ws(' ', s.typname, t.typname, castcontext, castmethod) as line from pg_cast
			join pg_type s on s.oid = castsource join pg_type t on t.oid = casttarget`,
		),
	);
});

/** `name TAB form` for each form of the generated text. */
function formsOf(text: string): string[] {
	return text.split('\n').flatMap((line) => {
		const [name, forms] = line.split('\t');
		return forms.split(';').map((form) => `${name}\t${form}`);
	});
}

test('the operators and functions are those of Postgres', async () => {
	assert.deepEqual(
		formsOf(operatorText).sort(),
		await linesOf(
			`select oprname || E'\\t' || concat_ws(' ', coalesce(l.typname, '-'), r.typname, t.typname) as line from pg_operator
			left join pg_type l on l.oid = oprleft join pg_type r on r.oid = oprright join pg_type t on t.oid = oprresult
			where oprnamespace = 'pg_catalog'::regnamespace`,
		),
	);
	// The names of the arguments can hold commas and spaces, so only the first four words are compared here.
	const own = new Set(formsOf(functionText).map((line) => line.split(' ').slice(0, 4).join(' ')));
	const expected = new Set(
		await linesOf(
			`select distinct proname || E'\\t' || concat_ws(' ',
				(case when prokind = 'a' and aggkind <> 'n' then aggkind else prokind end)::text
					|| case when proretset then 's' else '-' end || case when provariadic <> 0 then 'v' else '-' end
					|| case when proisstrict then 't' else '-' end,
				pronargdefaults, r.typname,
				coalesce(nullif(array_to_string(array(
					select t.typname from unnest(proargtypes::oid[]) with ordinality u(o, i) join pg_type t on t.oid = o order by i
				), ','), ''), '-')) as line
			from pg_proc join pg_type r on r.oid = prorettype left join pg_aggregate on aggfnoid = pg_proc.oid
			where pronamespace = 'pg_catalog'::regnamespace and pg_proc.oid < 12000
				and not (proargtypes::oid[] || prorettype) && array['internal', 'trigger', 'event_trigger']::regtype[]::oid[]`,
		),
	);
	assert.deepEqual([...own].filter((line) => !expected.has(line)), []);
	assert.deepEqual([...expected].filter((line) => !own.has(line)), []);
	assert.ok(formsOf(functionText).every((line) => line.split(' ').length <= 6), 'a name with a space');
});
