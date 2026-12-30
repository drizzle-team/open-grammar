// The type checks of this file run in `npm run typecheck`. Each `@ts-expect-error` line must fail to compile.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import {
	createDocument as createClickhouseDocument,
	type Statement as ClickhouseStatement,
	utils as clickhouseUtils,
} from '../../dialects/clickhouse/src/index.ts';
import type * as Clickhouse from '../../dialects/clickhouse/src/index.ts';
import {
	createDocument as createDuckdbDocument,
	type Statement as DuckdbStatement,
	utils as duckdbUtils,
} from '../../dialects/duckdb/src/index.ts';
import type * as Duckdb from '../../dialects/duckdb/src/index.ts';
import { dialects } from '../../dialects/index.ts';
import {
	createDocument as createLibsqlDocument,
	type Statement as LibsqlStatement,
} from '../../dialects/libsql/src/index.ts';
import {
	createDocument as createMysqlDocument,
	type Statement as MysqlStatement,
	utils as mysqlUtils,
} from '../../dialects/mysql/src/index.ts';
import type * as Mysql from '../../dialects/mysql/src/index.ts';
import {
	createDocument as createPostgresDocument,
	type NameProblem as PostgresNameProblem,
	type Statement as PostgresStatement,
	utils,
} from '../../dialects/postgres/src/index.ts';
import type * as Postgres from '../../dialects/postgres/src/index.ts';
import {
	createDocument as createSqliteDocument,
	type NameProblem as SqliteNameProblem,
	type Statement as SqliteStatement,
	utils as sqliteUtils,
} from '../../dialects/sqlite/src/index.ts';
import type * as Sqlite from '../../dialects/sqlite/src/index.ts';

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

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;

test('Postgres and SQLite keep the fields that MySQL lacks, with their exact types', () => {
	const fields: [
		Equal<Postgres.Insert['with'], Postgres.WithClause | null>,
		Equal<Postgres.Insert['alias'], string | null>,
		Equal<Postgres.Insert['returning'], Postgres.ReturningClause | null>,
		Equal<Postgres.Update['table'], Postgres.Relation>,
		Equal<Postgres.Update['from'], readonly Postgres.FromItem[]>,
		Equal<Postgres.Update['returning'], Postgres.ReturningClause | null>,
		Equal<Postgres.Delete['table'], Postgres.Relation>,
		Equal<Postgres.Delete['returning'], Postgres.ReturningClause | null>,
		Equal<Postgres.CommonTableExpression['materialized'], 'materialized' | 'notMaterialized' | null>,
		Equal<Postgres.FunctionCall['filter'], Postgres.Expression | null>,
		Equal<Postgres.SortItem['nulls'], 'first' | 'last' | null>,
		Equal<Postgres.IndexElement['collation'], readonly string[] | null>,
		Equal<Postgres.ColumnNull['name'], string | null>,
		Equal<Postgres.ColumnForeignKey['columns'], readonly string[]>,
		Equal<Sqlite.Insert['with'], Sqlite.WithClause | null>,
		Equal<Sqlite.Insert['alias'], string | null>,
		Equal<Sqlite.Insert['returning'], Sqlite.ReturningClause | null>,
		Equal<Sqlite.Update['table'], Sqlite.Relation>,
		Equal<Sqlite.Update['from'], readonly Sqlite.FromItem[]>,
		Equal<Sqlite.Delete['table'], Sqlite.Relation>,
		Equal<Sqlite.CommonTableExpression['materialized'], 'materialized' | 'notMaterialized' | null>,
		Equal<Sqlite.FunctionCall['filter'], Sqlite.Expression | null>,
		Equal<Sqlite.SortItem['nulls'], 'first' | 'last' | null>,
		Equal<Sqlite.IndexElement['collation'], readonly string[] | null>,
		Equal<Sqlite.ColumnNotNull['name'], string | null>,
		Equal<Sqlite.ColumnForeignKey['columns'], readonly string[]>,
		Equal<Postgres.ColumnNotNull['name'], string | null>,
		Equal<Postgres.ColumnUnique['name'], string | null>,
		Equal<Postgres.ColumnPrimaryKey['name'], string | null>,
		Equal<Postgres.ColumnDefault['name'], string | null>,
		Equal<Postgres.ColumnGenerated['name'], string | null>,
		Equal<Postgres.ColumnForeignKey['name'], string | null>,
		Equal<Postgres.Join['joinType'], 'inner' | 'left' | 'right' | 'full' | 'cross'>,
		Equal<Postgres.WindowFrame['unit'], 'range' | 'rows' | 'groups'>,
		Equal<Postgres.CreateIndex['hasIfNotExists'], boolean>,
		Equal<Postgres.CreateIndex['where'], Postgres.Expression | null>,
		Equal<Postgres.CreateTrigger['timing'], 'before' | 'after' | 'insteadOf'>,
		Equal<Postgres.CreateTrigger['updateColumns'], readonly string[]>,
		Equal<Postgres.CreateTrigger['when'], Postgres.Expression | null>,
		Equal<Sqlite.ColumnUnique['name'], string | null>,
		Equal<Sqlite.ColumnPrimaryKey['name'], string | null>,
		Equal<Sqlite.ColumnDefault['name'], string | null>,
		Equal<Sqlite.ColumnGenerated['name'], string | null>,
		Equal<Sqlite.ColumnForeignKey['name'], string | null>,
		Equal<Sqlite.Join['joinType'], 'inner' | 'left' | 'right' | 'full' | 'cross'>,
		Equal<Sqlite.WindowFrame['unit'], 'range' | 'rows' | 'groups'>,
		Equal<Sqlite.CreateIndex['hasIfNotExists'], boolean>,
		Equal<Sqlite.CreateIndex['where'], Sqlite.Expression | null>,
		Equal<Sqlite.CreateTrigger['timing'], 'before' | 'after' | 'insteadOf'>,
		Equal<Sqlite.CreateTrigger['updateColumns'], readonly string[]>,
		Equal<Sqlite.CreateTrigger['when'], Sqlite.Expression | null>,
		Equal<Sqlite.Update['returning'], Sqlite.ReturningClause | null>,
		Equal<Sqlite.Delete['returning'], Sqlite.ReturningClause | null>,
	] = [
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
		true,
	];
	assert.equal(fields.length, 53);
	const insert = createSqliteDocument(
		'with q as materialized (select 1) insert into t as x select * from q returning a',
	).ast(0);
	assert.deepEqual(
		insert.kind === 'insert' && [insert.with?.queries[0].materialized, insert.alias, insert.returning?.targets.length],
		['materialized', 'x', 1],
	);
});

test('the AST of ./mysql has the MySQL nodes only, and its types have no field that MySQL cannot express', () => {
	const mysql = createMysqlDocument('select straight_join a from t for update').ast(0);
	const postgres = createPostgresDocument('select a from t').ast(0);
	const sqlite = createSqliteDocument('select a from t').ast(0);
	// @ts-expect-error A Postgres statement is no MySQL statement.
	const postgresAsMysql: MysqlStatement = postgres;
	// @ts-expect-error A SQLite statement is no MySQL statement.
	const sqliteAsMysql: MysqlStatement = sqlite;
	// @ts-expect-error A MySQL statement is no SQLite statement.
	const mysqlAsSqlite: SqliteStatement = mysql;
	assert.notEqual(postgresAsMysql, sqliteAsMysql);
	assert.ok(mysqlAsSqlite !== null);
	assert.deepEqual(mysql.kind === 'select' && [mysql.modifiers, mysql.locking.length], [['straightJoin'], 1]);
	const fields: string[] = [];
	mysqlUtils.ast.walk(mysql, {
		relation(node) {
			fields.push(...node.partitions);
		},
	});
	assert.deepEqual(fields, []);
	type Missing = [
		// @ts-expect-error MySQL has no RETURNING.
		Mysql.Insert['returning'],
		// @ts-expect-error MySQL has no alias of the table of INSERT.
		Mysql.Insert['alias'],
		// @ts-expect-error MySQL has no WITH before INSERT.
		Mysql.Insert['with'],
		// @ts-expect-error UPDATE has no offset after LIMIT.
		Mysql.Update['offset'],
		// @ts-expect-error DELETE has no offset after LIMIT.
		Mysql.Delete['offset'],
		// @ts-expect-error An UPDATE has the list of its tables.
		Mysql.Update['table'],
		// @ts-expect-error A DELETE has its tables in from.
		Mysql.Delete['table'],
		// @ts-expect-error MySQL has no MATERIALIZED on a common table expression.
		Mysql.CommonTableExpression['materialized'],
		// @ts-expect-error MySQL has no FILTER.
		Mysql.FunctionCall['filter'],
		// @ts-expect-error MySQL has no NULLS FIRST.
		Mysql.SortItem['nulls'],
		// @ts-expect-error The attributes of a column have no name, but CHECK.
		Mysql.ColumnNotNull['name'],
		// @ts-expect-error MySQL has no COLLATE in the key of an index.
		Mysql.IndexElement['collation'],
	];
	const groups: Mysql.WindowFrame['unit'][] = ['rows', 'range'];
	// @ts-expect-error MySQL has no GROUPS frame.
	groups.push('groups');
	// @ts-expect-error `<=>` is a binary expression, because MySQL has no IS DISTINCT FROM.
	const distinct: Mysql.Expression['kind'] = 'distinctFrom';
	// @ts-expect-error MySQL has no FULL JOIN.
	const full: Mysql.Join['joinType'] = 'full';
	assert.ok(full !== undefined && distinct !== undefined);
});

test('the AST of ./duckdb has the DuckDB nodes only, and its types have no field that DuckDB cannot express', () => {
	const duckdb = createDuckdbDocument('FROM t SELECT a QUALIFY a > 1').ast(0);
	const postgres = createPostgresDocument('select a from t').ast(0);
	// @ts-expect-error A DuckDB statement is no Postgres statement.
	const duckdbAsPostgres: PostgresStatement = duckdb;
	// @ts-expect-error A Postgres statement is no DuckDB statement.
	const postgresAsDuckdb: DuckdbStatement = postgres;
	assert.notEqual(duckdbAsPostgres, postgresAsDuckdb);
	assert.equal(duckdb.kind === 'select' && duckdb.qualify?.kind, 'binaryExpression');
	const qualified: string[] = [];
	duckdbUtils.ast.walk(duckdb, {
		select(node) {
			qualified.push(node.qualify === null ? 'none' : node.qualify.kind);
		},
	});
	assert.deepEqual(qualified, ['binaryExpression']);
	assert.deepEqual(duckdbUtils.ast.writesOf(duckdb), []);
	type Missing = [
		// @ts-expect-error DuckDB has no ONLY that changes a relation.
		Duckdb.Relation['isOnly'],
		// @ts-expect-error DuckDB has no index hints.
		Duckdb.Relation['indexHints'],
		// @ts-expect-error A DuckDB join has no alias of USING.
		Duckdb.Join['usingAlias'],
		// @ts-expect-error DuckDB has no SQLite conflict action on INSERT.
		Duckdb.Insert['conflictAction'],
	];
	const types: Duckdb.Join['joinType'][] = ['positional'];
	// @ts-expect-error ASOF is a flag of the join, and no join type.
	types.push('asof');
	assert.ok(types.length > 0);
});

test('the AST of ./clickhouse has the ClickHouse nodes only, and its types have no field that ClickHouse cannot express', () => {
	const clickhouse = createClickhouseDocument('SELECT a FROM t PREWHERE a > 1').ast(0);
	const duckdb = createDuckdbDocument('SELECT a FROM t').ast(0);
	// @ts-expect-error A ClickHouse statement is no DuckDB statement.
	const clickhouseAsDuckdb: DuckdbStatement = clickhouse;
	// @ts-expect-error A DuckDB statement is no ClickHouse statement.
	const duckdbAsClickhouse: ClickhouseStatement = duckdb;
	assert.notEqual(clickhouseAsDuckdb, duckdbAsClickhouse);
	assert.equal(clickhouse.kind === 'select' && clickhouse.prewhere?.kind, 'binaryExpression');
	const prewheres: string[] = [];
	clickhouseUtils.ast.walk(clickhouse, {
		select(node, path) {
			prewheres.push(node.prewhere === null ? 'none' : node.prewhere.kind);
			assert.equal(path.closest('select'), null);
		},
	});
	assert.deepEqual(prewheres, ['binaryExpression']);
	assert.equal(clickhouseUtils.ast.find(clickhouse, 'select')?.prewhere?.kind, 'binaryExpression');
	assert.deepEqual(clickhouseUtils.ast.writesOf(clickhouse), []);
	type Missing = [
		// @ts-expect-error ClickHouse has no ORDER BY inside the arguments of a call.
		Clickhouse.FunctionCall['orderBy'],
		// @ts-expect-error ClickHouse has no EXCLUDE in a window frame.
		Clickhouse.WindowFrame['exclusion'],
		// @ts-expect-error ClickHouse has no WITH before VALUES.
		Clickhouse.Values['with'],
		// @ts-expect-error ClickHouse has no RETURNING.
		Clickhouse.Insert['returning'],
	];
	const types: Clickhouse.Join['joinType'][] = ['paste'];
	// @ts-expect-error ANY is a strictness of the join, and no join type.
	types.push('any');
	assert.ok(types.length > 0);
});

test('the main entry point of each dialect of the list exports the same names, and its AST of the example query is a select', async () => {
	const repositoryDir = join(import.meta.dirname, '..', '..');
	for (const dialect of dialects) {
		const library = (await import(pathToFileURL(join(repositoryDir, dialect.entryPoints[0].file)).href)) as Record<
			string,
			unknown
		>;
		if (dialect.kit === null) {
			const parseNames = ['parse', 'tokenize', `${dialect.name}Dialect`];
			assert.deepEqual(parseNames.filter((name) => library[name] === undefined), [], dialect.name);
			assert.deepEqual(
				(library.parse as (source: string) => { errors: readonly unknown[] })(dialect.example).errors,
				[],
				dialect.name,
			);
			continue;
		}
		const names = [
			'createDocument',
			'format',
			'parse',
			'tokenize',
			'utils',
			`${dialect.name}Dialect`,
			...(dialect.hasEditor ? [`${dialect.name}EditorDialect`] : []),
			'AstBuildError',
			'AstNotImplementedError',
		];
		assert.deepEqual(
			names.filter((name) => library[name] === undefined),
			[],
			dialect.name,
		);
		const createDocument = library.createDocument as (
			source: string,
		) => { ast(index: number): { kind: string }; errors: readonly unknown[] };
		const document = createDocument(dialect.example);
		assert.deepEqual(document.errors, [], dialect.name);
		assert.equal(document.ast(0).kind, 'select', dialect.name);
	}
});
