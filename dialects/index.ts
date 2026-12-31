// The list of the dialects, for the tests, the tools, `bun run generate` and the demo. It holds paths and text only, so it
// loads no code of a dialect. No code of the package imports it: package.json and the union of the AST nodes in
// shared/ast/dialects.ts name the dialects by hand, and tests/package/dialects.test.ts compares them with this list.

/** An entry point of the package. */
export interface EntryPoint {
	/** The path in the exports of package.json, such as `./sqlite`. */
	readonly packagePath: string;
	/** The source file, relative to the repository. */
	readonly file: string;
}

/** A grammar definition and the directory that `bun run generate` writes its tables into, both relative to the repository. */
export interface GrammarOutput {
	readonly definition: string;
	readonly output: string;
	/** True when `bun run generate` also writes the types of the CST nodes. */
	readonly hasCstTypes?: boolean;
}

export interface DialectEntry {
	/** The name of the directories `dialects/<name>/` and `tests/<name>/`. */
	readonly name: string;
	/** The name in texts, such as `SQLite`. */
	readonly title: string;
	/** The dialect whose code this dialect imports, or null. */
	readonly base: string | null;
	/**
	 * The entry points. The first is the main one, which exports `createDocument`, `format`, `parse`, `tokenize`, `utils` and
	 * `<name>Dialect`, and `<name>EditorDialect` when `hasEditor` is true. A dialect without a kit exports only `parse`,
	 * `tokenize` and `<name>Dialect`.
	 */
	readonly entryPoints: readonly EntryPoint[];
	readonly grammars: readonly GrammarOutput[];
	/** A query of about 30 lines in the SQL of the dialect, for the measurements and for the demo. */
	readonly example: string;
	/**
	 * The module of the test kit, relative to the repository. It exports `kit` of tests/kit/dialect.ts. Null for a
	 * dialect that has the parse only, without a document, an AST and an editor dialect: its main entry point exports `parse`,
	 * `tokenize` and `<name>Dialect`.
	 */
	readonly kit: string | null;
	/**
	 * True for a dialect whose document has the completion, the highlighting and the name problems, and whose main entry point
	 * exports `<name>EditorDialect`. Its kit is then a `DialectKit`. Without them the kit is an `AstKit` with the format, and the
	 * tests and tools of the editor and the demo skip the dialect.
	 */
	readonly hasEditor: boolean;
	/** True for a dialect that the npm package holds. The exports of package.json name the entry points of these dialects only. */
	readonly isPublished: boolean;
}

const postgresExample = `with recent_orders as (
	select o.id, o.customer_id, o.total, o.created_at
	from orders o
	where o.created_at > now() - interval '30 days'
		and o.status in ('paid', 'shipped')
),
customer_totals as (
	select c.id, c.name, sum(r.total) as total, count(*) as order_count
	from customers c
	join recent_orders r on r.customer_id = c.id
	group by c.id, c.name
)
select
	t.id,
	t.name,
	t.total::numeric(12, 2) as total,
	t.order_count,
	rank() over (order by t.total desc) as position,
	coalesce(p.label, 'none') as label,
	case when t.total > 1000 then 'large' else 'small' end as size,
	jsonb_build_object('id', t.id, 'name', t.name) as data
from customer_totals t
left join lateral (
	select l.label from labels l where l.customer_id = t.id order by l.created_at desc limit 1
) p on true
where t.order_count >= 2
	and exists (select 1 from customer_flags f where f.customer_id = t.id and not f.is_blocked)
order by t.total desc, t.name
limit 100`;

const sqliteExample = postgresExample
	.replace("now() - interval '30 days'", "datetime('now', '-30 days')")
	.replace('t.total::numeric(12, 2)', 'cast(t.total as numeric(12, 2))')
	.replace('jsonb_build_object', 'json_object')
	.replace('left join lateral (', 'left join (')
	.replace(
		'select l.label from labels l where l.customer_id = t.id order by l.created_at desc limit 1',
		'select l.customer_id, l.label from labels l order by l.created_at desc',
	)
	.replace(') p on true', ') p on p.customer_id = t.id');

const clickhouseExample = postgresExample
	.replace("now() - interval '30 days'", 'now() - interval 30 day')
	.replace('t.total::numeric(12, 2)', 't.total::Decimal(12, 2)')
	.replace('jsonb_build_object', 'map')
	.replace('left join lateral (', 'left join (')
	.replace(
		'select l.label from labels l where l.customer_id = t.id order by l.created_at desc limit 1',
		'select l.customer_id, l.label from labels l order by l.created_at desc',
	)
	.replace(') p on true', ') p on p.customer_id = t.id');

const mysqlExample = postgresExample
	.replace("now() - interval '30 days'", 'now() - interval 30 day')
	.replace('t.total::numeric(12, 2)', 'cast(t.total as decimal(12, 2))')
	.replace('jsonb_build_object', 'json_object');

const mariadbExample = mysqlExample
	.replace('left join lateral (', 'left join (')
	.replace(
		'select l.label from labels l where l.customer_id = t.id order by l.created_at desc limit 1',
		'select l.customer_id, l.label from labels l order by l.created_at desc',
	)
	.replace(') p on true', ') p on p.customer_id = t.id');

const singlestoreExample = mysqlExample.replace('cast(t.total as decimal(12, 2))', 't.total :> decimal(12, 2)');

const mssqlExample = postgresExample
	.replace("now() - interval '30 days'", 'dateadd(day, -30, sysdatetime())')
	.replace('t.total::numeric(12, 2)', 'cast(t.total as numeric(12, 2))')
	.replace("jsonb_build_object('id', t.id, 'name', t.name)", "json_object('id': t.id, 'name': t.name)")
	.replace('left join lateral (', 'outer apply (')
	.replace(
		'select l.label from labels l where l.customer_id = t.id order by l.created_at desc limit 1',
		'select top (1) l.label from labels l where l.customer_id = t.id order by l.created_at desc',
	)
	.replace(') p on true', ') p')
	.replace('and not f.is_blocked', 'and f.is_blocked = 0')
	.replace('\nselect\n', '\nselect top (100)\n')
	.replace('order by t.total desc, t.name\nlimit 100', 'order by t.total desc, t.name');

export const dialects: readonly DialectEntry[] = [
	{
		name: 'postgres',
		title: 'Postgres',
		base: null,
		entryPoints: [
			{ packagePath: './postgres', file: 'dialects/postgres/src/index.ts' },
			{ packagePath: './postgres/query', file: 'dialects/postgres/src/query/index.ts' },
			{ packagePath: './postgres/types', file: 'dialects/postgres/src/types/index.ts' },
		],
		grammars: [
			{
				definition: 'dialects/postgres/grammar/index.ts',
				output: 'dialects/postgres/src/generated',
				hasCstTypes: true,
			},
			{ definition: 'dialects/postgres/grammar/query.ts', output: 'dialects/postgres/src/query/generated' },
		],
		example: postgresExample,
		kit: 'tests/postgres/kit.ts',
		hasEditor: true,
		isPublished: true,
	},
	{
		name: 'sqlite',
		title: 'SQLite',
		base: null,
		entryPoints: [{ packagePath: './sqlite', file: 'dialects/sqlite/src/index.ts' }],
		grammars: [{
			definition: 'dialects/sqlite/grammar/index.ts',
			output: 'dialects/sqlite/src/generated',
			hasCstTypes: true,
		}],
		example: sqliteExample,
		kit: 'tests/sqlite/kit.ts',
		hasEditor: true,
		isPublished: true,
	},
	{
		name: 'libsql',
		title: 'libSQL',
		base: 'sqlite',
		entryPoints: [{ packagePath: './libsql', file: 'dialects/libsql/src/index.ts' }],
		grammars: [{
			definition: 'dialects/libsql/grammar/index.ts',
			output: 'dialects/libsql/src/generated',
			hasCstTypes: true,
		}],
		example: sqliteExample,
		kit: 'tests/libsql/kit.ts',
		hasEditor: true,
		isPublished: true,
	},
	{
		name: 'mysql',
		title: 'MySQL',
		base: null,
		entryPoints: [{ packagePath: './mysql', file: 'dialects/mysql/src/index.ts' }],
		grammars: [{
			definition: 'dialects/mysql/grammar/index.ts',
			output: 'dialects/mysql/src/generated',
			hasCstTypes: true,
		}],
		example: mysqlExample,
		kit: 'tests/mysql/kit.ts',
		hasEditor: true,
		isPublished: false,
	},
	{
		name: 'mariadb',
		title: 'MariaDB',
		base: 'mysql',
		entryPoints: [{ packagePath: './mariadb', file: 'dialects/mariadb/src/index.ts' }],
		grammars: [{
			definition: 'dialects/mariadb/grammar/index.ts',
			output: 'dialects/mariadb/src/generated',
			hasCstTypes: true,
		}],
		example: mariadbExample,
		kit: null,
		hasEditor: false,
		isPublished: false,
	},
	{
		name: 'singlestore',
		title: 'SingleStore',
		base: 'mysql',
		entryPoints: [{ packagePath: './singlestore', file: 'dialects/singlestore/src/index.ts' }],
		grammars: [{
			definition: 'dialects/singlestore/grammar/index.ts',
			output: 'dialects/singlestore/src/generated',
			hasCstTypes: true,
		}],
		example: singlestoreExample,
		kit: null,
		hasEditor: false,
		isPublished: false,
	},
	{
		name: 'clickhouse',
		title: 'ClickHouse',
		base: null,
		entryPoints: [{ packagePath: './clickhouse', file: 'dialects/clickhouse/src/index.ts' }],
		grammars: [{
			definition: 'dialects/clickhouse/grammar/index.ts',
			output: 'dialects/clickhouse/src/generated',
			hasCstTypes: true,
		}],
		example: clickhouseExample,
		kit: 'tests/clickhouse/kit.ts',
		hasEditor: true,
		isPublished: false,
	},
	{
		name: 'duckdb',
		title: 'DuckDB',
		base: null,
		entryPoints: [{ packagePath: './duckdb', file: 'dialects/duckdb/src/index.ts' }],
		grammars: [{
			definition: 'dialects/duckdb/grammar/index.ts',
			output: 'dialects/duckdb/src/generated',
			hasCstTypes: true,
		}],
		example: postgresExample,
		kit: 'tests/duckdb/kit.ts',
		hasEditor: false,
		isPublished: false,
	},
	{
		name: 'mssql',
		title: 'SQL Server',
		base: null,
		entryPoints: [{ packagePath: './mssql', file: 'dialects/mssql/src/index.ts' }],
		grammars: [{
			definition: 'dialects/mssql/grammar/index.ts',
			output: 'dialects/mssql/src/generated',
			hasCstTypes: true,
		}],
		example: mssqlExample,
		kit: null,
		hasEditor: false,
		isPublished: false,
	},
];
