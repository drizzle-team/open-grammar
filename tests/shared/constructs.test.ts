// The constructs that the dialects share: each statement runs through every dialect that parses it, and at least through the
// dialects that it names. The format must give the layout of Postgres, and the fields of the shared nodes must be equal
// (ADR 0006), apart from the `sharedNodeDifferences` of the kit of a dialect. The fields of a dialect, which can have the
// same name in two dialects, are not compared.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { dialects } from '../../dialects/index.ts';
import * as expressions from '../../shared/ast/expressions.ts';
import type { FieldSchema, NodeSchema } from '../../shared/ast/node-schema.ts';
import * as queries from '../../shared/ast/queries.ts';
import * as tables from '../../shared/ast/tables.ts';
import * as utility from '../../shared/ast/utility.ts';
import type { AstKit, DialectKit } from '../kit/dialect.ts';

/** The kits of the dialects with an AST. A kit without an editor has the format too. */
type ConstructKit = AstKit<object> & Pick<DialectKit<object>, 'format'>;

const kits: Readonly<Record<string, ConstructKit>> = Object.fromEntries(
	await Promise.all(
		dialects.flatMap((dialect) => (dialect.kit === null ? [] : [dialect.kit])).map(async (path) =>
			[
				path.split('/')[1],
				((await import(new URL(`../../${path}`, import.meta.url).href)) as { kit: ConstructKit }).kit,
			] as const
		),
	),
);
const reference = 'postgres';
const schemas = await Promise.all(
	Object.keys(kits).map(async (name) => ({
		name,
		...((await import(new URL(`../../dialects/${name}/src/ast/schema.ts`, import.meta.url).href)) as {
			schema: NodeSchema;
		}).schema,
	})),
);

interface Construct {
	readonly sql: string;
	/** The dialects that must have the construct. The format of a dialect gives the layout of Postgres also where Postgres does not have the construct and keeps its text. */
	readonly dialects: readonly string[];
}

const sqliteFamily = ['postgres', 'sqlite', 'libsql'];
const all = ['postgres', 'sqlite', 'libsql', 'mysql'];

const constructs: readonly Construct[] = [
	{
		sql:
			'select first_column, second_column, case when a = 1 then 2 else 3 end from t where first_column = 1 and second_column = 2',
		dialects: all,
	},
	{
		sql:
			'with a as (select 1), b as (select column_one, column_two from some_table where column_one is not null) select * from a, b where exists (select 1 from b)',
		dialects: all,
	},
	{
		sql: 'insert into t(a,b) values(1,2) on conflict(a) do update set b=excluded.b returning *',
		dialects: sqliteFamily,
	},
	{ sql: 'insert into t(a,b) values(1,2),(3,4)', dialects: all },
	{ sql: 'insert into t (a) select b from u where c > 1', dialects: all },
	{ sql: 'update t set a=1 from u where t.id=u.id', dialects: sqliteFamily },
	{ sql: 'update t set a=1, b=2 where id=3', dialects: all },
	{ sql: 'delete from t where x in (select y from z)', dialects: all },
	{
		sql:
			'create table t(id int primary key,price numeric(10,2) default 0, unique (id), foreign key (id) references p (id) on delete cascade)',
		dialects: all,
	},
	{ sql: 'create table t2 as select a, b from t where c > 1', dialects: all },
	{ sql: 'select -1, - -1, a - -1, +b, count(*), f(a, b), t.*, x in (1, 2), x not in (select 1)', dialects: all },
	{
		sql:
			'select sum(x) filter (where y) over (partition by z order by w), count(*) over w from t window w as (order by a)',
		dialects: sqliteFamily,
	},
	{
		sql: 'select sum(x) over (partition by z order by w), count(*) over w from t window w as (order by a)',
		dialects: all,
	},
	{
		sql:
			'select row_number() over (partition by some_long_column order by other_long_column rows between unbounded preceding and current row) from t',
		dialects: all,
	},
	{ sql: 'select a from t union all select b from u except select c from v order by 1', dialects: all },
	{
		sql:
			'select * from a join b on a.id = b.id left join c using (id) cross join d where a.x = 1 group by a.y having count(*) > 1 order by 1 desc limit 5 offset 10',
		dialects: all,
	},
	{ sql: "select case x when 1 then 'one' when 2 then 'two' else 'many' end as name from t", dialects: all },
	{ sql: 'select (select max(b) from u where u.a = t.a) as m from t for update', dialects: ['postgres', 'mysql'] },
	{ sql: 'create view v as select a, b from t', dialects: all },
	{ sql: 'create index i on t (a, b) where a > 0', dialects: sqliteFamily },
	{ sql: 'create index i on t (a, b)', dialects: all },
	{ sql: 'alter table t add column c int, drop column d', dialects: ['postgres', 'mysql'] },
	{ sql: 'explain select a from t where x = 1', dialects: all },
	{ sql: 'grant select, insert on t to u', dialects: ['postgres', 'mysql'] },
	{ sql: 'call p(1, 2)', dialects: ['postgres', 'mysql'] },
	{ sql: "prepare s from 'select 1'", dialects: ['mysql'] },
	{ sql: 'select a, -- first\n/* b */ b\n-- own\n, c from t -- tail\nwhere x; -- end\n-- last', dialects: all },
];

/** The shared fields of each node kind. The object of the kind `select` is `sharedSelect`, and a node without parts of the dialect, such as `savepoint`, has the name of its kind. */
const sharedNodes = new Map(
	Object.entries({ ...expressions, ...queries, ...tables, ...utility })
		.filter(([, value]) => !Array.isArray(value))
		.map(([name, fields]) =>
			[
				name.replace(/^shared(.)/, (_, first: string) => first.toLowerCase()),
				fields as Readonly<Record<string, FieldSchema>>,
			] as const
		)
		.filter(([kind]) => schemas.some(({ nodes }) => Object.hasOwn(nodes, kind))),
);
const shared = new Map([...sharedNodes].map(([kind, fields]) => [kind, new Set(Object.keys(fields))]));

/** The differences of the shared fields between two ASTs. Two nodes of other kinds than the shared ones are not compared. */
function differences(left: unknown, right: unknown, path: string, into: string[]): void {
	if (Array.isArray(left) && Array.isArray(right)) {
		if (left.length !== right.length) into.push(`${path}: ${left.length} items and ${right.length} items`);
		else left.forEach((item, index) => differences(item, right[index], `${path}[${index}]`, into));
		return;
	}
	if (
		left !== null && right !== null && typeof left === 'object' && typeof right === 'object' && !Array.isArray(left)
		&& !Array.isArray(right)
	) {
		const leftNode = left as Record<string, unknown>;
		const rightNode = right as Record<string, unknown>;
		if (leftNode.kind !== rightNode.kind) {
			if (shared.has(String(leftNode.kind)) || shared.has(String(rightNode.kind))) {
				into.push(`${path}: ${String(leftNode.kind)} and ${String(rightNode.kind)}`);
			}
			return;
		}
		for (const field of shared.get(String(leftNode.kind)) ?? []) {
			differences(leftNode[field], rightNode[field], `${path}.${field}`, into);
		}
		return;
	}
	if (JSON.stringify(left) !== JSON.stringify(right)) {
		into.push(`${path}: ${JSON.stringify(left)} and ${JSON.stringify(right)}`);
	}
}

/** The dialects that the construct names, and every other dialect that parses it. */
function dialectsOf(construct: Construct): string[] {
	return Object.keys(kits).filter((name) =>
		construct.dialects.includes(name) || kits[name].parse(construct.sql, {}).errors.length === 0
	);
}

function astsOf(kit: ConstructKit, sql: string): unknown[] {
	const document = kit.createDocument(sql, {});
	assert.deepEqual(document.errors, [], `${kit.name}: ${sql}`);
	return document.statements.filter((statement) => statement.end > statement.start).map((statement) =>
		document.ast(statement)
	);
}

test('the shared nodes have the fields of their objects', () => {
	assert.deepEqual([...(shared.get('select') ?? [])].sort(), [
		'from',
		'groupBy',
		'having',
		'limit',
		'offset',
		'orderBy',
		'targets',
		'where',
		'windows',
		'with',
	]);
	assert.ok(shared.size > 50, `${shared.size} shared node kinds`);
});

/** The fields of a dialect that differ from the shared field, each with the reason. */
const changedSharedFields: Readonly<Record<string, string>> = {
	'clickhouse insert.query': 'The rows of VALUES are no select statement in ClickHouse.',
	'mysql columnDefinition.type': 'A column of MySQL always has a type.',
};

test('a node of a dialect keeps the fields of its shared node, apart from the listed ones', () => {
	const changed = schemas.flatMap(({ name, nodes }) =>
		[...sharedNodes]
			.filter(([kind]) => Object.hasOwn(nodes, kind))
			.flatMap(([kind, fields]) =>
				Object.keys(fields).filter((field) => !isDeepStrictEqual(nodes[kind][field], fields[field])).map((field) =>
					`${name} ${kind}.${field}`
				)
			)
	);
	assert.deepEqual(changed.sort(), Object.keys(changedSharedFields));
});

test('each dialect that has a shared construct formats it with the layout of Postgres, apart from the format differences of its kit', () => {
	const found: string[] = [];
	const used = new Set<string>();
	for (const construct of constructs) {
		for (const name of dialectsOf(construct)) {
			const isSame = [80, 30].every((lineWidth) =>
				kits[name].format(construct.sql, { lineWidth }) === kits[reference].format(construct.sql, { lineWidth })
			);
			if (kits[name].formatDifferences?.[construct.sql] === undefined) {
				if (!isSame) found.push(`${name}: ${construct.sql}`);
			} else if (!isSame) used.add(`${name}: ${construct.sql}`);
		}
	}
	assert.deepEqual(found, []);
	const listed = Object.values(kits).flatMap((kit) =>
		Object.keys(kit.formatDifferences ?? {}).map((sql) => `${kit.name}: ${sql}`)
	);
	assert.deepEqual(
		listed.filter((item) => !used.has(item)),
		[],
		'These format differences of the kits are gone. Remove them from formatDifferences.',
	);
});

test('each dialect that has a shared construct builds the shared nodes of Postgres, apart from the differences of its kit', () => {
	const found: string[] = [];
	const used = new Set<string>();
	for (const construct of constructs.filter((item) => item.dialects.includes(reference))) {
		const expected = astsOf(kits[reference], construct.sql);
		for (const name of dialectsOf(construct).filter((dialect) => dialect !== reference)) {
			const into: string[] = [];
			differences(expected, astsOf(kits[name], construct.sql), name, into);
			if (kits[name].sharedNodeDifferences?.[construct.sql] === undefined) {
				found.push(...into.map((line) => `${line} in ${construct.sql}`));
			} else if (into.length > 0) used.add(`${name}: ${construct.sql}`);
		}
	}
	assert.deepEqual(found, []);
	const listed = Object.values(kits).flatMap((kit) =>
		Object.keys(kit.sharedNodeDifferences ?? {}).map((sql) => `${kit.name}: ${sql}`)
	);
	assert.deepEqual(
		listed.filter((item) => !used.has(item)),
		[],
		'These differences of the kits are gone. Remove them from sharedNodeDifferences.',
	);
});

test('the constructs name only dialects of the list', () => {
	assert.deepEqual(
		constructs.flatMap((construct) => construct.dialects.filter((name) => kits[name] === undefined)),
		[],
	);
});
