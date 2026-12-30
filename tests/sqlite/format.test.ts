import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { format as formatLibsql } from '../../dialects/libsql/src/index.ts';
import { createDocument, format, type FormatOptions, parse } from '../../dialects/sqlite/src/index.ts';
import { acceptedTexts } from '../kit/dialect.ts';
import {
	assertCommentsKept,
	assertFormatKeepsCorpus,
	assertLongStatementsFormat,
	longFormatCases,
	standardComments,
} from '../kit/format.ts';
import { type Database, openDatabase } from './conformance/database.ts';
import { isSameSqliteAst, kit } from './kit.ts';

/** Checks the result, and that a second run changes nothing. */
function formatsTo(source: string, expected: string, options?: FormatOptions): void {
	const lines = expected.replace(/^\n/, '').replace(/\n\t*$/, '').replace(/^\t\t/gm, '');
	assert.equal(format(source, options), lines);
	assert.equal(format(lines, options), lines);
}

test('sqlite format: each clause and each join starts a line', () => {
	formatsTo(
		"select u.name,o.status from users u join orders o on o.user_id=u.id left join items i using(order_id) where o.status='paid' and total>20 group by 1 order by u.name desc limit 5",
		`
		select u.name, o.status
		from users u
		join orders o on o.user_id = u.id
		left join items i using (order_id)
		where o.status = 'paid' and total > 20
		group by 1
		order by u.name desc
		limit 5
		`,
	);
});

test('sqlite format: CREATE TABLE has one column or constraint per line', () => {
	formatsTo(
		"create table if not exists t(id integer primary key autoincrement, name text not null default 'x' collate nocase, price real default -1, unique(name, price) on conflict replace, check(price>0) foreign key(parent) references p(id) on delete cascade) strict, without rowid",
		`
		create table if not exists t (
		  id integer primary key autoincrement,
		  name text not null default 'x' collate nocase,
		  price real default -1,
		  unique (name, price) on conflict replace,
		  check (price > 0)
		  foreign key (parent) references p (id) on delete cascade
		) strict, without rowid
		`,
	);
});

test('sqlite format: the statements of a trigger body are indented', () => {
	formatsTo(
		"create trigger if not exists tr after update of a, b on t for each row when new.a > 1 begin update u set x=new.a where id=old.id; insert into log(v) values(new.a) on conflict(v) do nothing; select raise(abort, 'no'); end",
		`
		create trigger if not exists tr
		  after update of a, b on t
		  for each row
		  when new.a > 1
		begin
		  update u
		  set x = new.a
		  where id = old.id;
		  insert into log (v)
		  values (new.a)
		  on conflict (v) do nothing;
		  select raise(abort, 'no');
		end
		`,
	);
});

test('sqlite format: CTEs, CASE and window definitions', () => {
	formatsTo(
		"with recursive c(x) as (select 1 union all select x+1 from c where x<10) select x, case x when 1 then 'one' else 'many' end as name, row_number() over (partition by x order by x rows between unbounded preceding and current row) from c natural join e window w as (partition by x order by y)",
		`
		with recursive c (x) as (
		  select 1
		  union all
		  select x + 1
		  from c
		  where x < 10
		)
		select
		  x,
		  case x when 1 then 'one' else 'many' end as name,
		  row_number() over (
		    partition by x
		    order by x
		    rows between unbounded preceding and current row
		  )
		from c
		natural join e
		window w as (partition by x order by y)
		`,
		{ lineWidth: 60 },
	);
});

test('sqlite format: upsert clauses, RETURNING and the other writes', () => {
	formatsTo(
		'insert or replace into t(a,b) values(1,2),(3,4) on conflict(a) where a>0 do update set b=excluded.b where b<>1 on conflict do nothing returning *',
		`
		insert or replace into t (a, b)
		values (1, 2), (3, 4)
		on conflict (a) where a > 0 do update set b = excluded.b
		where b <> 1
		on conflict do nothing
		returning *
		`,
	);
	formatsTo(
		'update or ignore t indexed by i set a=1, (b,c)=(2,3) from u where t.id=u.id returning a, b as bee; delete from t not indexed where x in (select y from z) returning *; replace into t default values',
		`
		update or ignore t indexed by i
		set a = 1, (b, c) = (2, 3)
		from u
		where t.id = u.id
		returning a, b as bee;

		delete from t not indexed
		where x in (select y from z)
		returning *;

		replace into t default values
		`,
	);
});

test('sqlite format: PRAGMA, VALUES lists and statements without clauses', () => {
	formatsTo(
		"pragma main.table_info(t); pragma journal_mode=wal; values(1,2),(3,4); create virtual table v using fts5(a, b); explain query plan select * from t; attach database 'x.db' as y",
		`
		pragma main.table_info(t);
		pragma journal_mode = wal;
		values (1, 2), (3, 4);
		create virtual table v using fts5(a, b);

		explain query plan
		select *
		from t;

		attach database 'x.db' as y
		`,
	);
	assert.equal(
		format('create virtual table v using fts5(from,  to,key=Value)', { keywordCase: 'upper' }),
		'CREATE VIRTUAL TABLE v USING fts5(from,  to,key=Value)',
	);
	formatsTo(
		'values (1, 2), (3, 4), (5, 6)',
		`
		values
		  (1, 2),
		  (3, 4),
		  (5, 6)
		`,
		{ lineWidth: 20 },
	);
});

test('sqlite format: the keyword case leaves names alone, also keywords that are names', () => {
	assert.equal(
		format('select key, replace(x, 1), Upper(y) from T where x is not null', { keywordCase: 'upper' }),
		'SELECT key, replace(x, 1), Upper(y)\nFROM T\nWHERE x IS NOT NULL',
	);
	assert.equal(
		format('create table t(a Text, left int, indexed default indexed)', { keywordCase: 'upper' }),
		'CREATE TABLE t (\n  a Text,\n  left int,\n  indexed DEFAULT indexed\n)',
	);
	assert.equal(
		format('select filter, over, window from a left outer join b natural left join c', { keywordCase: 'upper' }),
		'SELECT filter, over, window\nFROM a\nLEFT OUTER JOIN b\nNATURAL LEFT JOIN c',
	);
	assert.equal(format('SELECT Name FROM T', { keywordCase: 'lower' }), 'select Name\nfrom T');
});

test('sqlite format: the keyword case changes the words that read as keywords, and LIMIT with a comma stays on one line', () => {
	assert.equal(
		format('create table t (a int generated always as (1) stored, b as (2) virtual) strict, without rowid', {
			keywordCase: 'upper',
		}),
		'CREATE TABLE t (\n  a int GENERATED ALWAYS AS (1) STORED,\n  b AS (2) VIRTUAL\n) STRICT, WITHOUT ROWID',
	);
	assert.equal(
		format('SELECT TRUE, False, rowid FROM t', { keywordCase: 'lower' }),
		'select true, false, rowid\nfrom t',
	);
	assert.equal(format('select a from t limit 5, 10'), 'select a\nfrom t\nlimit 5, 10');
});

test('sqlite format: a result expression without an alias keeps its text where it names a column of a view or a table', () => {
	formatsTo(
		'create view v as select a+1, cast(a as text), b, t.c, x+1 as y, * from t',
		`
		CREATE VIEW v AS
		SELECT a+1, cast(a as text), b, t.c, x + 1 AS y, *
		FROM t
		`,
		{ keywordCase: 'upper' },
	);
	formatsTo(
		'create table c as select a+1 from (select a*2 a from t)',
		'create table c as\nselect a+1\nfrom (select a * 2 a from t)',
	);
	formatsTo('select a+1, cast(a as text) from t', 'SELECT a + 1, CAST(a AS text)\nFROM t', { keywordCase: 'upper' });
});

test('sqlite format: a result expression without an alias keeps its text where a quoted name of the statement names its column', () => {
	formatsTo('SELECT d."a+1" FROM (SELECT a+1 FROM t) d', 'SELECT d."a+1"\nFROM (SELECT a+1 FROM t) d');
	formatsTo('SELECT d.[a+1] FROM (SELECT a+1 FROM t) d', 'SELECT d.[a+1]\nFROM (SELECT a+1 FROM t) d');
	formatsTo('WITH c AS (SELECT a+1 FROM t) SELECT `a+1` FROM c', 'WITH c AS (SELECT a+1 FROM t)\nSELECT `a+1`\nFROM c');
	formatsTo('SELECT a+1, b+1 FROM t ORDER BY "a+1"', 'SELECT a+1, b + 1\nFROM t\nORDER BY "a+1"');
	assert.equal(formatLibsql('SELECT a+1 FROM t ORDER BY [a+1]'), 'SELECT a+1\nFROM t\nORDER BY [a+1]');
});

test('sqlite format: a statement with an error keeps its text, and a text that is an expression is formatted as one', () => {
	assert.equal(
		format('select  1;\nselect  from where  x;\nselect  2 from t'),
		'select 1;\nselect  from where  x;\n\nselect 2\nfrom t',
	);
	assert.equal(format(''), '');
	assert.equal(format("((a=1)  AND(b = 'x  y'))"), "((a = 1) AND (b = 'x  y'))");
	assert.equal(
		format('first_column = 1 and second_column = 2', { lineWidth: 24 }),
		'first_column = 1\nand second_column = 2',
	);
	assert.equal(format('a  = from'), 'a  = from');
});

test('sqlite format: very deep expressions and very long lists keep their text or are formatted, without an error', () => {
	assertLongStatementsFormat(kit, {}, [
		...longFormatCases,
		{ sql: `select ${Array.from({ length: 10000 }, () => 'a').join('||')}`, lineCount: 10001 },
		{ sql: `values ${Array.from({ length: 10000 }, () => '(1)').join(', ')}`, lineCount: 10001 },
		{ sql: `select * from ${Array.from({ length: 3000 }, (_, index) => `t${index}`).join(' join ')}`, lineCount: 3001 },
		{ sql: `create trigger t after insert on x begin ${'delete from y; '.repeat(5000)}end`, lineCount: 5003 },
	]);
});

test('sqlite format: every accepted corpus statement keeps its tokens, a second run changes nothing, the result parses and has the same AST', () => {
	assertFormatKeepsCorpus(kit, acceptedTexts(kit), { isSameAst: isSameSqliteAst });
});

test('sqlite format: comments between the tokens of corpus statements are never lost', () => {
	assertCommentsKept(kit, acceptedTexts(kit), { comments: standardComments, minimumChecked: 3000 });
});

test('sqlite format: the views and the tables of a query in the corpus keep the column names that SQLite gives them', (context) => {
	const corpus = JSON.parse(readFileSync(new URL('conformance/corpus.json', import.meta.url), 'utf8')) as Record<
		string,
		[number, string, true | string][]
	>;
	const quoted = (name: string): string => `"${name.replaceAll('"', '""')}"`;
	/** The column names of the view or table that the statement creates, or the error of SQLite after `error: `. The database stays as it was. */
	function createdColumns(database: Database, sql: string, schema: string, name: string): string {
		database.exec('savepoint created');
		// The corpus keeps each text once, so the object can already exist from another statement.
		for (const kind of ['view', 'table']) {
			try {
				database.exec(`drop ${kind} if exists ${quoted(schema)}.${quoted(name)}`);
			} catch {
				// The object has the other kind.
			}
		}
		let columns: string;
		try {
			database.exec(sql);
			// SQLite adds a number to a name that is already in the list, and from the fourth copy on the number is random.
			columns = (database.rows(`pragma ${quoted(schema)}.table_xinfo(${quoted(name)})`) as { name: string }[]).map((
				column,
			) => column.name.replace(/:\d+$/, '')).join(', ');
		} catch (error) {
			columns = `error: ${(error as Error).message}`;
		}
		database.exec('rollback to created');
		database.exec('release created');
		return columns;
	}
	const changed: string[] = [];
	let compared = 0;
	let brokenFiles = 0;
	for (const entries of Object.values(corpus)) {
		const database = openDatabase(':memory:', { hasDoubleQuotedStrings: true });
		let isOpen = true;
		for (const [, sql, answer] of entries) {
			if (answer !== true || parse(sql).errors.length > 0) continue;
			const statement = createDocument(sql).ast(0);
			if (statement.kind === 'createTableAs' || (statement.kind === 'createView' && statement.columns.length === 0)) {
				const schema = statement.name.length === 2 ? statement.name[0] : statement.isTemporary ? 'temp' : 'main';
				try {
					const original = createdColumns(database, sql, schema, statement.name[statement.name.length - 1]);
					for (const options of [{}, { keywordCase: 'upper' }, { keywordCase: 'lower', lineWidth: 20 }] as const) {
						const formatted = createdColumns(
							database,
							format(sql, options),
							schema,
							statement.name[statement.name.length - 1],
						);
						if (formatted !== original) {
							changed.push(`${sql.slice(0, 200)}\n  ${original.slice(0, 200)}\n  ${formatted.slice(0, 200)}`);
						}
					}
					if (!original.startsWith('error: ')) compared++;
				} catch {
					// Some test files damage the schema on purpose, and then a savepoint fails. The rest of such a file is not compared.
					brokenFiles++;
					database.close();
					isOpen = false;
					break;
				}
			}
			if (/^\s*create\b/i.test(sql)) {
				try {
					database.exec(sql);
				} catch {
					// The statement needs an object that the corpus does not create.
				}
			}
		}
		if (isOpen) database.close();
	}
	context.diagnostic(
		`${compared} statements create their view or table, ${brokenFiles} files stopped at a damaged schema`,
	);
	assert.ok(compared > 250, `only ${compared} statements create their view or table`);
	assert.deepEqual(changed.slice(0, 20), []);
});
