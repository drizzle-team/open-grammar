// The type checks of this file run in `npm run typecheck`. Each `@ts-expect-error` line must fail to compile.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument as createPostgresDocument, utils, type NameProblem as PostgresNameProblem, type Statement as PostgresStatement } from '../src/postgres/index.ts';
import { createDocument as createLibsqlDocument, type Statement as LibsqlStatement } from '../src/sqlite/libsql/index.ts';
import { createDocument as createSqliteDocument, utils as sqliteUtils, type NameProblem as SqliteNameProblem, type Statement as SqliteStatement } from '../src/sqlite/index.ts';

test('the AST of each entry point has the nodes of its dialect only', () => {
	const postgres = createPostgresDocument('select a from t for update').ast(0);
	const sqlite = createSqliteDocument('select distinct a from t').ast(0);
	// @ts-expect-error A Postgres statement is no SQLite statement.
	const postgresAsSqlite: SqliteStatement = postgres;
	// @ts-expect-error A SQLite statement is no Postgres statement.
	const sqliteAsPostgres: PostgresStatement = sqlite;
	assert.notEqual(postgresAsSqlite, sqliteAsPostgres);
	assert.equal(postgres.kind === 'select' && postgres.locking.length, 1);
	assert.equal(sqlite.kind === 'select' && sqlite.isDistinct, true);
});

test('the walker and the name analysis of ./postgres give Postgres nodes without a check of the dialect', () => {
	const statement = createPostgresDocument('select a from t for update').ast(0);
	const locking: number[] = [];
	utils.ast.walk(statement, {
		select(node, path) {
			locking.push(node.locking.length);
			assert.equal(path.parent, null);
		},
	});
	assert.deepEqual(locking, [1]);
	const select = utils.ast.find(statement, 'select');
	assert.equal(select?.locking.length, 1);
	const scope = utils.names.analyze(statement).scopeOf(statement);
	assert.equal(scope?.node.kind === 'select' && scope.node.locking.length, 1);
});

test('the walker of ./sqlite gives SQLite nodes without a check of the dialect', () => {
	const statement = createSqliteDocument('select distinct a from t not indexed').ast(0);
	const flags: boolean[] = [];
	sqliteUtils.ast.walk(statement, {
		select(node) {
			flags.push(node.isDistinct);
		},
		relation(node) {
			flags.push(node.canUseIndex);
		},
	});
	assert.deepEqual(flags, [true, false]);
	assert.equal(sqliteUtils.ast.find(statement, 'relation')?.canUseIndex, false);
	assert.deepEqual(sqliteUtils.ast.writesOf(statement), []);
});

test('the AST of ./sqlite/libsql has the libSQL nodes, which are no SQLite nodes', () => {
	const libsql = createLibsqlDocument('create table t (a) random rowid').ast(0);
	const sqlite = createSqliteDocument('create table t (a)').ast(0);
	// @ts-expect-error A libSQL statement is no SQLite statement.
	const libsqlAsSqlite: SqliteStatement = libsql;
	// @ts-expect-error A SQLite CREATE TABLE has no hasRandomRowid.
	const sqliteAsLibsql: LibsqlStatement = sqlite;
	assert.notEqual(libsqlAsSqlite, sqliteAsLibsql);
	assert.equal(libsql.kind === 'createTable' && libsql.hasRandomRowid, true);
});

test('a name problem of ./postgres always has its SQLSTATE, and one of ./sqlite has no code', () => {
	const [problem] = createPostgresDocument('select missing from (select 1 as a) s').nameProblems();
	const postgresProblem: PostgresNameProblem = problem;
	const code: string = postgresProblem.code;
	assert.equal(code, '42703');
	const [sqliteProblem] = createSqliteDocument('select missing from (select 1 as a) s').nameProblems();
	const sqliteCode: SqliteNameProblem['code'] = sqliteProblem.code;
	assert.equal(sqliteCode, undefined);
});
