import type { PGlite } from '@electric-sql/pglite';
import type {
	TypedColumn,
	TypeDefinition,
	TypedFunction,
	TypedNamespace,
	TypedOperator,
	TypedRelation,
	TypedSchema,
} from '../../dialects/postgres/src/types/index.ts';

/** The first object number that is not part of a new database. */
const firstUserOid = 16384;

const relationKinds: Readonly<Record<string, TypedRelation['kind']>> = {
	r: 'table',
	p: 'table',
	v: 'view',
	m: 'materialized view',
	f: 'foreign table',
	S: 'sequence',
};

const functionKinds: Readonly<Record<string, NonNullable<TypedFunction['kind']>>> = {
	f: 'function',
	a: 'aggregate',
	w: 'window',
	p: 'procedure',
};

interface MutableNamespace extends TypedNamespace {
	readonly relations: TypedRelation[];
	readonly functions: TypedFunction[];
	readonly operators: TypedOperator[];
	readonly typeDefinitions: TypeDefinition[];
	readonly types: string[];
}

async function relationsOf(db: PGlite, condition: string): Promise<{ schema: string; relation: TypedRelation }[]> {
	const relations = await db.query<{ oid: number; schema: string; name: string; kind: string }>(
		`select c.oid::int4 as oid, n.nspname as schema, c.relname as name, c.relkind as kind
		from pg_class c join pg_namespace n on n.oid = c.relnamespace
		where ${condition} and n.nspname not like 'pg\\_toast%' and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')`,
	);
	const columns = await db.query<TypedColumn & { relation: number }>(
		`select a.attrelid::int4 as relation, a.attname as name, format_type(a.atttypid, null) as type,
			a.attnotnull as "isNotNull", a.atthasdef or a.attidentity <> '' or t.typdefault is not null as "hasDefault",
			a.attidentity = 'a' or a.attgenerated <> '' as "isGenerated",
			coalesce(a.attnum = any(k.conkey), false) as "isPrimaryKey"
		from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_type t on t.oid = a.atttypid
			left join pg_constraint k on k.conrelid = c.oid and k.contype = 'p' and not k.condeferrable
		where ${condition} and c.relkind in ('r', 'p', 'v', 'm', 'f') and a.attnum > 0 and not a.attisdropped
		order by a.attrelid, a.attnum`,
	);
	const byRelation = new Map<number, TypedColumn[]>();
	for (const { relation, ...column } of columns.rows) {
		const list = byRelation.get(relation) ?? [];
		list.push(column);
		byRelation.set(relation, list);
	}
	return relations.rows.map(({ oid, schema, name, kind }) => ({
		schema,
		relation: { name, kind: relationKinds[kind], columns: byRelation.get(oid) ?? [] },
	}));
}

const systemRelations = new WeakMap<PGlite, Awaited<ReturnType<typeof relationsOf>>>();

/** Reads the description of a database from its catalog. */
export async function describeDatabase(db: PGlite): Promise<TypedSchema> {
	let system = systemRelations.get(db);
	if (system === undefined) {
		system = await relationsOf(db, `c.oid < ${firstUserOid}`);
		systemRelations.set(db, system);
	}
	const own = await relationsOf(db, `c.oid >= ${firstUserOid}`);
	const names = await db.query<{ name: string }>('select nspname as name from pg_namespace');
	const path = await db.query<{ schemas: string[] }>('select current_schemas(true) as schemas');
	const schemas = new Map(names.rows.map(({ name }): [string, MutableNamespace] => [
		name,
		{ name, relations: [], functions: [], operators: [], typeDefinitions: [], types: [] },
	]));
	for (const { schema, relation } of [...system, ...own]) schemas.get(schema)?.relations.push(relation);

	const types = await db.query<
		{
			schema: string;
			name: string;
			kind: string;
			base: string;
			isNotNull: boolean;
			labels: string[];
			fields: string[][];
		}
	>(
		`select n.nspname as schema, t.typname as name, t.typtype as kind, format_type(t.typbasetype, null) as base,
			t.typnotnull as "isNotNull",
			array(select enumlabel::text from pg_enum where enumtypid = t.oid order by enumsortorder) as labels,
			(select json_agg(json_build_array(attname, format_type(atttypid, null)) order by attnum)
				from pg_attribute where attrelid = t.typrelid and attnum > 0 and not attisdropped) as fields
		from pg_type t join pg_namespace n on n.oid = t.typnamespace left join pg_class c on c.oid = t.typrelid
		where (t.oid >= ${firstUserOid} or n.nspname = 'information_schema') and (c.oid is null or c.relkind = 'c')
			and (t.typcategory <> 'A' or t.typtype = 'd')`,
	);
	for (const { schema, name, kind, base, isNotNull, labels, fields } of types.rows) {
		const namespace = schemas.get(schema);
		if (kind === 'e') namespace?.typeDefinitions.push({ kind: 'enum', name, labels });
		else if (kind === 'd') namespace?.typeDefinitions.push({ kind: 'domain', name, type: base, isNotNull });
		else if (kind === 'c') {
			namespace?.typeDefinitions.push({
				kind: 'composite',
				name,
				fields: (fields ?? []).map(([field, type]) => ({ name: field, type })),
			});
		} else namespace?.types.push(name);
	}

	const functions = await db.query<
		{
			schema: string;
			name: string;
			kind: string;
			returns: string;
			returnsSet: boolean;
			isVariadic: boolean;
			defaults: number;
			inputs: string[];
			all: string[] | null;
			modes: string[] | null;
			names: string[] | null;
		}
	>(
		`select n.nspname as schema, p.proname as name, p.prokind as kind, format_type(p.prorettype, null) as returns,
			p.proretset as "returnsSet", p.provariadic <> 0 as "isVariadic", p.pronargdefaults as defaults,
			array(select format_type(o, null) from unnest(p.proargtypes::oid[]) with ordinality u(o, i) order by i) as inputs,
			case when p.proallargtypes is not null then
				array(select format_type(o, null) from unnest(p.proallargtypes) with ordinality u(o, i) order by i) end as all,
			p.proargmodes::text[] as modes, p.proargnames as names
		from pg_proc p join pg_namespace n on n.oid = p.pronamespace
		where p.oid >= ${firstUserOid} or n.nspname = 'information_schema'`,
	);
	for (const row of functions.rows) {
		const modes = row.modes ?? row.inputs.map(() => 'i');
		const all = row.all ?? row.inputs;
		const places = modes.map((_, index) => index);
		const inputs = places.filter((index) => ['i', 'b', 'v'].includes(modes[index]));
		const outputs = places.filter((index) => ['o', 'b', 't'].includes(modes[index]));
		schemas.get(row.schema)?.functions.push({
			name: row.name,
			kind: functionKinds[row.kind],
			returns: row.returns,
			returnsSet: row.returnsSet,
			arguments: inputs.map((index, position) => ({
				name: row.names?.[index] ?? '',
				type: all[index],
				hasDefault: position >= inputs.length - row.defaults,
				isVariadic: row.isVariadic && position === inputs.length - 1,
			})),
			columns: outputs.map((index) => ({ name: row.names?.[index] ?? '', type: all[index] })),
		});
	}

	const operators = await db.query<{ schema: string; name: string; left: string; right: string; returns: string }>(
		`select n.nspname as schema, o.oprname as name, case when o.oprleft <> 0 then format_type(o.oprleft, null) end as left,
			format_type(o.oprright, null) as right, format_type(o.oprresult, null) as returns
		from pg_operator o join pg_namespace n on n.oid = o.oprnamespace where o.oid >= ${firstUserOid}`,
	);
	for (const { schema, left, ...operator } of operators.rows) {
		schemas.get(schema)?.operators.push(left === null ? operator : { ...operator, left });
	}
	return { schemas: [...schemas.values()], searchPath: path.rows[0].schemas };
}

/** The types of a database by their numbers, as `schema.name`. */
export async function readTypeNames(db: PGlite): Promise<Map<number, string>> {
	const types = await db.query<{ oid: number; name: string }>(
		`select t.oid::int4 as oid, n.nspname || '.' || t.typname as name from pg_type t join pg_namespace n on n.oid = t.typnamespace`,
	);
	return new Map(types.rows.map(({ oid, name }) => [oid, name]));
}
