// The constructs that the dialects share: each statement runs through every dialect that has it. The format must give
// the layout of Postgres, and the fields of the shared nodes must be equal (ADR 0006). The fields of a dialect, which
// can have the same name in two dialects, are not compared.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';
import type { DialectKit } from '../kit/dialect.ts';
import { kit as libsql } from '../libsql/kit.ts';
import { kit as mysql } from '../mysql/kit.ts';
import { kit as postgres } from '../postgres/kit.ts';
import { kit as sqlite } from '../sqlite/kit.ts';

const kits: Readonly<Record<string, DialectKit<object>>> = { postgres, sqlite, libsql, mysql };
const reference = 'postgres';

interface Construct {
	readonly sql: string;
	/** The dialects that have the construct. The format of a dialect gives the layout of Postgres also where Postgres does not have the construct and keeps its text. */
	readonly dialects: readonly string[];
	/** The dialects whose shared nodes differ from those of Postgres, with the reason. */
	readonly astDifferences?: Readonly<Record<string, string>>;
}

const sqliteFamily = ['postgres', 'sqlite', 'libsql'];
const all = ['postgres', 'sqlite', 'libsql', 'mysql'];
const postgresFoldsMinus = 'Postgres folds a minus before a number into the number, as Postgres does, so `- -1` is the number 1.';

const constructs: readonly Construct[] = [
	{ sql: 'select first_column, second_column, case when a = 1 then 2 else 3 end from t where first_column = 1 and second_column = 2', dialects: all },
	{
		sql: 'with a as (select 1), b as (select column_one, column_two from some_table where column_one is not null) select * from a, b where exists (select 1 from b)',
		dialects: all,
		astDifferences: { sqlite: 'SQLite reads a comma in FROM as a join.', libsql: 'SQLite reads a comma in FROM as a join.' },
	},
	{ sql: 'insert into t(a,b) values(1,2) on conflict(a) do update set b=excluded.b returning *', dialects: sqliteFamily },
	{ sql: 'insert into t(a,b) values(1,2),(3,4)', dialects: all },
	{ sql: 'insert into t (a) select b from u where c > 1', dialects: all },
	{ sql: 'update t set a=1 from u where t.id=u.id', dialects: sqliteFamily },
	{ sql: 'update t set a=1, b=2 where id=3', dialects: all },
	{ sql: 'delete from t where x in (select y from z)', dialects: all },
	{ sql: 'create table t(id int primary key,price numeric(10,2) default 0, unique (id), foreign key (id) references p (id) on delete cascade)', dialects: all },
	{ sql: 'create table t2 as select a, b from t where c > 1', dialects: all },
	{
		sql: 'select -1, - -1, a - -1, +b, count(*), f(a, b), t.*, x in (1, 2), x not in (select 1)',
		dialects: all,
		astDifferences: { sqlite: postgresFoldsMinus, libsql: postgresFoldsMinus, mysql: postgresFoldsMinus },
	},
	{ sql: 'select sum(x) filter (where y) over (partition by z order by w), count(*) over w from t window w as (order by a)', dialects: sqliteFamily },
	{ sql: 'select sum(x) over (partition by z order by w), count(*) over w from t window w as (order by a)', dialects: all },
	{ sql: 'select row_number() over (partition by some_long_column order by other_long_column rows between unbounded preceding and current row) from t', dialects: all },
	{ sql: 'select a from t union all select b from u except select c from v order by 1', dialects: all },
	{ sql: 'select * from a join b on a.id = b.id left join c using (id) cross join d where a.x = 1 group by a.y having count(*) > 1 order by 1 desc limit 5 offset 10', dialects: all },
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

/** The fields of each shared node kind, read from the interfaces of `shared/ast/`, with the fields of the interfaces that they extend. */
function sharedFields(): Map<string, Set<string>> {
	const interfaces = new Map<string, { readonly kind: string | null; readonly fields: string[]; readonly bases: string[] }>();
	for (const name of ['expressions', 'queries', 'tables', 'utility']) {
		const file = new URL(`../../shared/ast/${name}.ts`, import.meta.url);
		const source = ts.createSourceFile(name, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
		for (const statement of source.statements) {
			if (!ts.isInterfaceDeclaration(statement)) continue;
			let kind: string | null = null;
			const fields: string[] = [];
			for (const member of statement.members) {
				if (!ts.isPropertySignature(member) || !ts.isIdentifier(member.name)) continue;
				if (member.name.text === 'kind' && member.type !== undefined && ts.isLiteralTypeNode(member.type) && ts.isStringLiteral(member.type.literal)) kind = member.type.literal.text;
				else fields.push(member.name.text);
			}
			const bases = (statement.heritageClauses ?? []).flatMap((clause) => clause.types.map((type) => type.expression.getText(source)));
			interfaces.set(statement.name.text, { kind, fields, bases });
		}
	}
	const fieldsOf = (name: string): string[] => {
		const item = interfaces.get(name);
		return item === undefined ? [] : [...item.fields, ...item.bases.flatMap(fieldsOf)];
	};
	const result = new Map<string, Set<string>>();
	for (const [name, item] of interfaces) if (item.kind !== null) result.set(item.kind, new Set(fieldsOf(name)));
	return result;
}

const shared = sharedFields();

/** The differences of the shared fields between two ASTs. Two nodes of other kinds than the shared ones are not compared. */
function differences(left: unknown, right: unknown, path: string, into: string[]): void {
	if (Array.isArray(left) && Array.isArray(right)) {
		if (left.length !== right.length) into.push(`${path}: ${left.length} items and ${right.length} items`);
		else left.forEach((item, index) => differences(item, right[index], `${path}[${index}]`, into));
		return;
	}
	if (left !== null && right !== null && typeof left === 'object' && typeof right === 'object' && !Array.isArray(left) && !Array.isArray(right)) {
		const leftNode = left as Record<string, unknown>;
		const rightNode = right as Record<string, unknown>;
		if (leftNode.kind !== rightNode.kind) {
			if (shared.has(String(leftNode.kind)) || shared.has(String(rightNode.kind))) into.push(`${path}: ${String(leftNode.kind)} and ${String(rightNode.kind)}`);
			return;
		}
		for (const field of shared.get(String(leftNode.kind)) ?? []) differences(leftNode[field], rightNode[field], `${path}.${field}`, into);
		return;
	}
	if (JSON.stringify(left) !== JSON.stringify(right)) into.push(`${path}: ${JSON.stringify(left)} and ${JSON.stringify(right)}`);
}

function astsOf(kit: DialectKit<object>, sql: string): unknown[] {
	const document = kit.createDocument(sql, {});
	assert.deepEqual(document.errors, [], `${kit.name}: ${sql}`);
	return document.statements.filter((statement) => statement.end > statement.start).map((statement) => document.ast(statement));
}

test('the shared nodes have the fields of their interfaces', () => {
	assert.deepEqual([...(shared.get('select') ?? [])].sort(), ['from', 'groupBy', 'having', 'limit', 'offset', 'orderBy', 'targets', 'where', 'windows', 'with']);
	assert.ok(shared.size > 50, `${shared.size} shared node kinds`);
});

test('each dialect that has a shared construct formats it with the layout of Postgres', () => {
	for (const construct of constructs) {
		for (const name of construct.dialects) {
			for (const lineWidth of [80, 30]) assert.equal(kits[name].format(construct.sql, { lineWidth }), kits[reference].format(construct.sql, { lineWidth }), `${name}: ${construct.sql}`);
		}
	}
});

test('each dialect that has a shared construct builds the shared nodes of Postgres, apart from the listed differences', () => {
	const found: string[] = [];
	const listed: string[] = [];
	for (const construct of constructs.filter((item) => item.dialects.includes(reference))) {
		const expected = astsOf(kits[reference], construct.sql);
		for (const name of construct.dialects.filter((dialect) => dialect !== reference)) {
			const into: string[] = [];
			differences(expected, astsOf(kits[name], construct.sql), name, into);
			if (construct.astDifferences?.[name] !== undefined) listed.push(...(into.length === 0 ? [`${name}: ${construct.sql}`] : []));
			else found.push(...into.map((line) => `${line} in ${construct.sql}`));
		}
	}
	assert.deepEqual(found, []);
	assert.deepEqual(listed, [], 'These listed differences are gone. Remove them from the list.');
});

test('a dialect that does not list a construct rejects it', () => {
	const accepted = constructs.flatMap((construct) =>
		Object.keys(kits)
			.filter((name) => !construct.dialects.includes(name) && kits[name].parse(construct.sql, {}).errors.length === 0)
			.map((name) => `${name}: ${construct.sql}`),
	);
	assert.deepEqual(accepted, []);
});
