import { PGlite } from '@electric-sql/pglite';
import type { SchemaDescription, SchemaNamespace, SchemaRelation } from './library.ts';

const SAMPLE_SCHEMA = `
create type order_status as enum ('pending', 'paid', 'shipped', 'canceled');

create table categories (
	id serial primary key,
	name text not null,
	parent_id integer references categories (id)
);

create table products (
	id serial primary key,
	category_id integer not null references categories (id),
	name text not null,
	price numeric(10, 2) not null,
	created_at timestamptz not null default now()
);

create table users (
	id serial primary key,
	email text not null unique,
	name text not null,
	created_at timestamptz not null default now()
);

create table orders (
	id serial primary key,
	user_id integer not null references users (id),
	status order_status not null default 'pending',
	created_at timestamptz not null default now()
);

create table order_items (
	order_id integer not null references orders (id),
	product_id integer not null references products (id),
	quantity integer not null,
	value numeric(10, 2) not null,
	primary key (order_id, product_id)
);

create table reviews (
	id serial primary key,
	product_id integer not null references products (id),
	user_id integer not null references users (id),
	rating smallint not null check (rating between 1 and 5),
	body text
);

create view order_totals as
	select o.id as order_id, o.user_id, sum(i.quantity * i.value) as total
	from orders o join order_items i on i.order_id = o.id
	group by o.id, o.user_id;

create function order_count(customer integer) returns bigint
	language sql stable
	as $$ select count(*) from orders where user_id = customer $$;

create schema audit;

create table audit.events (
	id bigserial primary key,
	table_name text not null,
	action text not null,
	happened_at timestamptz not null default now()
);

insert into categories (name, parent_id) values ('Books', null), ('Games', null), ('Board games', 2);
insert into products (category_id, name, price) values
	(1, 'SQL basics', 24.50), (1, 'Query plans', 39.00), (3, 'Chess set', 18.00), (3, 'Go board', 55.00);
insert into users (email, name) values
	('ada@example.com', 'Ada'), ('linus@example.com', 'Linus'), ('grace@example.com', 'Grace');
insert into orders (user_id, status) values (1, 'paid'), (2, 'pending'), (1, 'shipped'), (3, 'paid');
insert into order_items (order_id, product_id, quantity, value) values
	(1, 1, 1, 24.50), (1, 3, 2, 18.00), (2, 2, 1, 39.00), (3, 4, 1, 55.00), (4, 1, 3, 24.50);
insert into reviews (product_id, user_id, rating, body) values
	(1, 1, 5, 'Clear and short.'), (3, 2, 4, null), (4, 3, 5, 'Good wood.');
`;

// The built-in functions and types of `pg_catalog` that the completion offers with the schema.
const COMMON_FUNCTIONS = [
	'abs', 'array_agg', 'avg', 'concat', 'count', 'date_trunc', 'jsonb_build_object', 'length', 'lower',
	'max', 'min', 'now', 'round', 'string_agg', 'sum', 'to_char', 'upper',
];
const COMMON_TYPES = [
	'bool', 'bytea', 'date', 'float8', 'int2', 'int4', 'int8', 'interval', 'json', 'jsonb', 'numeric',
	'text', 'timestamp', 'timestamptz', 'uuid', 'varchar',
];

export async function startDatabase(): Promise<{ db: PGlite; version: string }> {
	const db = await PGlite.create();
	await db.exec(SAMPLE_SCHEMA);
	const { rows } = await db.query<{ version: string }>('select version()');
	return { db, version: rows[0].version };
}

const relationKinds: Record<string, SchemaRelation['kind']> = {
	r: 'table',
	p: 'table',
	v: 'view',
	m: 'materialized view',
	f: 'foreign table',
	S: 'sequence',
};

const userSchemaFilter = `n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg\\_%'`;

/** Reads the schemas, relations, columns, functions and types of the database from its catalog. */
export async function readSchema(db: PGlite): Promise<SchemaDescription> {
	const namespaces = await db.query<{ name: string }>(
		`select n.nspname as name from pg_namespace n where ${userSchemaFilter} order by 1`,
	);
	const relations = await db.query<{ schema: string; name: string; kind: string }>(
		`select n.nspname as schema, c.relname as name, c.relkind as kind
		from pg_class c join pg_namespace n on n.oid = c.relnamespace
		where ${userSchemaFilter} and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
		order by 1, 2`,
	);
	const columns = await db.query<{ schema: string; relation: string; name: string; type: string }>(
		`select n.nspname as schema, c.relname as relation, a.attname as name, format_type(a.atttypid, a.atttypmod) as type
		from pg_attribute a
		join pg_class c on c.oid = a.attrelid
		join pg_namespace n on n.oid = c.relnamespace
		where ${userSchemaFilter} and c.relkind in ('r', 'p', 'v', 'm', 'f') and a.attnum > 0 and not a.attisdropped
		order by 1, 2, a.attnum`,
	);
	const functions = await db.query<{ schema: string; name: string; signature: string }>(
		`select distinct on (n.nspname, p.proname) n.nspname as schema, p.proname as name,
			'(' || pg_get_function_identity_arguments(p.oid) || ') returns ' || pg_get_function_result(p.oid) as signature
		from pg_proc p join pg_namespace n on n.oid = p.pronamespace
		where (${userSchemaFilter}) or (n.nspname = 'pg_catalog' and p.proname = any($1))
		order by n.nspname, p.proname, p.pronargs`,
		[COMMON_FUNCTIONS],
	);
	const types = await db.query<{ schema: string; name: string }>(
		`select n.nspname as schema, t.typname as name
		from pg_type t join pg_namespace n on n.oid = t.typnamespace
		where ((${userSchemaFilter}) and t.typtype in ('e', 'd', 'r'))
			or (n.nspname = 'pg_catalog' and t.typname = any($1))
		order by 1, 2`,
		[COMMON_TYPES],
	);
	const searchPath = await db.query<{ schemas: string[] }>('select current_schemas(true) as schemas');

	const byName = new Map<string, { relations: SchemaRelation[]; functions: { name: string; signature: string }[]; types: string[] }>();
	const namespaceOf = (name: string) => {
		let namespace = byName.get(name);
		if (!namespace) {
			namespace = { relations: [], functions: [], types: [] };
			byName.set(name, namespace);
		}
		return namespace;
	};
	for (const row of namespaces.rows) namespaceOf(row.name);
	const relationByKey = new Map<string, { name: string; kind: SchemaRelation['kind']; columns: { name: string; type: string }[] }>();
	for (const row of relations.rows) {
		const relation = { name: row.name, kind: relationKinds[row.kind], columns: [] as { name: string; type: string }[] };
		relationByKey.set(`${row.schema}.${row.name}`, relation);
		namespaceOf(row.schema).relations.push(relation);
	}
	for (const row of columns.rows) relationByKey.get(`${row.schema}.${row.relation}`)?.columns.push({ name: row.name, type: row.type });
	for (const row of functions.rows) namespaceOf(row.schema).functions.push({ name: row.name, signature: row.signature });
	for (const row of types.rows) namespaceOf(row.schema).types.push(row.name);

	const schemas: SchemaNamespace[] = [...byName].map(([name, namespace]) => ({ name, ...namespace }));
	return { schemas, searchPath: searchPath.rows[0].schemas };
}
