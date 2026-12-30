import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createDocument } from '../../dialects/sqlite/src/index.ts';
import { actionCodes, openDatabase } from './conformance/database.ts';
import { missingModuleMessage } from './conformance/oracle.ts';

function summaryOf(source: string): [string, readonly string[] | undefined, boolean] {
	const { command, writes, returnsRows } = createDocument(source).summary(0);
	return [command, writes?.map((write) => write.command), returnsRows];
}

test('the summary of a query, a change and RETURNING', () => {
	assert.deepEqual(summaryOf('values (1) union select a from t'), ['SELECT', [], true]);
	assert.deepEqual(summaryOf('with c as (select 1) insert into t select * from c'), ['INSERT', ['INSERT'], false]);
	assert.deepEqual(summaryOf('replace into t values (1)'), ['INSERT', ['INSERT'], false]);
	assert.deepEqual(summaryOf('update t set a = 1 returning a'), ['UPDATE', ['UPDATE'], true]);
	assert.deepEqual(summaryOf('delete from t'), ['DELETE', ['DELETE'], false]);
});

test('a statement with an error has no writes, so it does not look like a read', () => {
	assert.deepEqual(summaryOf('delete from'), ['DELETE', undefined, false]);
	assert.deepEqual(summaryOf('selec 1'), ['', undefined, false]);
	// SQLite rejects this generated column, so the statement has no AST.
	assert.deepEqual(summaryOf('create table t (a as (1) wat)'), ['CREATE TABLE', undefined, false]);
});

test('every statement that is not a query writes, also BEGIN and SAVEPOINT, and the command names it', () => {
	for (
		const [source, command] of [
			['begin immediate', 'BEGIN'],
			['end transaction', 'COMMIT'],
			['rollback to savepoint s', 'ROLLBACK'],
			['savepoint s', 'SAVEPOINT'],
			['release s', 'RELEASE'],
		]
	) {
		assert.deepEqual(summaryOf(source), [command, [command], false], source);
	}
});

test('the new statements of SQLite write, and their command names them', () => {
	for (
		const [source, command] of [
			['create temp view v as select 1', 'CREATE VIEW'],
			['create unique index i on t (a)', 'CREATE INDEX'],
			['create virtual table v using fts5(a)', 'CREATE VIRTUAL TABLE'],
			['create temp trigger r after insert on t begin select 1; end', 'CREATE TRIGGER'],
			['alter table t add b', 'ALTER TABLE'],
			['drop trigger if exists r', 'DROP TRIGGER'],
			["attach 'f.db' as s", 'ATTACH'],
			['detach s', 'DETACH'],
			["vacuum into 'copy.db'", 'VACUUM'],
			['reindex', 'REINDEX'],
			['analyze t', 'ANALYZE'],
		]
	) {
		assert.deepEqual(summaryOf(source), [command, [command], false], source);
	}
});

test('a PRAGMA that sets a value or has an effect writes, and one that only reads does not', () => {
	for (
		const source of [
			'pragma user_version = 1',
			'pragma main.journal_mode(wal)',
			'pragma optimize',
			'pragma wal_checkpoint',
			'pragma wal_checkpoint(full)',
			'pragma incremental_vacuum',
			'pragma shrink_memory',
			'pragma foreign_keys = off',
			'pragma compile_options(1)',
			'pragma unknown_name',
		]
	) {
		assert.deepEqual(summaryOf(source).slice(0, 2), ['PRAGMA', ['PRAGMA']], source);
	}
	for (
		const source of [
			'pragma table_info(t)',
			'pragma main.TABLE_XINFO = t',
			"pragma index_list('t')",
			'pragma integrity_check(5)',
			'pragma user_version',
			'pragma journal_mode',
			'pragma foreign_key_check',
			'pragma "table_list"',
		]
	) {
		assert.deepEqual(summaryOf(source).slice(0, 2), ['PRAGMA', []], source);
	}
});

test('a PRAGMA returns rows when SQLite gives them', () => {
	assert.equal(summaryOf('pragma table_info(t)')[2], true);
	assert.equal(summaryOf('pragma user_version')[2], true);
	assert.equal(summaryOf('pragma user_version = 1')[2], false);
	assert.equal(summaryOf('pragma journal_mode = wal')[2], true);
	assert.equal(summaryOf('pragma wal_checkpoint')[2], true);
	assert.equal(summaryOf('pragma case_sensitive_like = 1')[2], false);
	assert.equal(summaryOf('pragma shrink_memory')[2], false);
});

test('EXPLAIN does not run the statement, but a PRAGMA that writes takes effect when SQLite prepares it', () => {
	assert.deepEqual(summaryOf('explain delete from t'), ['EXPLAIN', [], true]);
	assert.deepEqual(summaryOf('explain query plan create table t (a)'), ['EXPLAIN', [], true]);
	assert.deepEqual(summaryOf('explain pragma table_info(t)'), ['EXPLAIN', [], true]);
	assert.deepEqual(summaryOf('explain query plan pragma cache_size = 5'), ['EXPLAIN', ['PRAGMA'], true]);
});

test('a query that reads the table pragma_optimize writes, because SQLite runs the optimization', () => {
	assert.deepEqual(summaryOf('select * from pragma_optimize'), ['SELECT', ['PRAGMA'], true]);
	assert.deepEqual(summaryOf('select * from main.Pragma_Optimize(0x10002)'), ['SELECT', ['PRAGMA'], true]);
	assert.deepEqual(summaryOf('select 1 where 1 in pragma_optimize'), ['SELECT', ['PRAGMA'], true]);
	assert.deepEqual(summaryOf('insert into t select * from pragma_optimize'), ['INSERT', ['INSERT', 'PRAGMA'], false]);
	assert.deepEqual(summaryOf('select * from pragma_table_info(t)'), ['SELECT', [], true]);
});

/** The actions of the authorizer of SQLite that only read. PRAGMA is here, because the authorizer does not tell a read from a write. */
const readActions: ReadonlySet<number> = new Set([
	actionCodes.SQLITE_READ,
	actionCodes.SQLITE_SELECT,
	actionCodes.SQLITE_FUNCTION,
	actionCodes.SQLITE_RECURSIVE,
	actionCodes.SQLITE_PRAGMA,
]);

test('no corpus statement that SQLite prepares with a write action has a summary without writes', (context) => {
	const corpus = JSON.parse(readFileSync(new URL('./conformance/corpus.json', import.meta.url), 'utf8')) as Record<
		string,
		[number, string, unknown][]
	>;
	const missed: string[] = [];
	let prepared = 0;
	let needModules = 0;
	for (const entries of Object.values(corpus)) {
		for (const [, sql] of entries) {
			const document = createDocument(sql);
			if (document.errors.length > 0) continue;
			for (const statement of document.statements) {
				// The authorizer sees the statement inside EXPLAIN, which SQLite does not run.
				if (statement.cst.children.length === 0 || /^\s*explain\b/i.test(sql.slice(statement.start))) continue;
				const database = openDatabase();
				const actions: number[] = [];
				database.watchActions((action) => actions.push(action));
				const { message } = database.prepare(sql.slice(statement.start, statement.end));
				database.close();
				if (message !== null && missingModuleMessage.test(message)) needModules++;
				if (message !== null) continue;
				prepared++;
				if (actions.some((action) => !readActions.has(action)) && document.summary(statement).writes?.length === 0) {
					missed.push(sql);
				}
			}
		}
	}
	assert.deepEqual(missed, []);
	assert.ok(prepared > 7000, `${prepared} statements prepared`);
	context.diagnostic(
		`${needModules} statements need FTS3, FTS4 or Geopoly, which the package lacks, and are not compared.`,
	);
});
