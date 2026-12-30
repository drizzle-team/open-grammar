import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { keywords } from '../../dialects/mssql/src/generated/keywords.ts';
import { parse } from '../../dialects/mssql/src/index.ts';

const errors = (sql: string, options = {}) => parse(sql, options).errors.map((error) => `${error.code} ${error.start}`);

test('the reserved words are the keyword tokens of ScriptDOM and the 10 more words that both judges reject as names', () => {
	const data = JSON.parse(readFileSync(new URL('conformance/keywords.json', import.meta.url), 'utf8')) as {
		scriptDomTokens: string[];
		names: { word: string; table: { server: boolean } }[];
	};
	const rejected = data.names.filter((name) => !name.table.server).map((name) => name.word);
	const reserved = keywords.filter((keyword) => keyword.category === 'reserved').map((keyword) =>
		keyword.name.toUpperCase()
	);
	assert.deepEqual(reserved.sort(), [...new Set([...data.scriptDomTokens, ...rejected])].sort());
});

test('an unreserved keyword is a name where the parser cannot shift it', () => {
	assert.deepEqual(errors('SELECT type, role, name FROM sequence WHERE throw = 1'), []);
	assert.deepEqual(errors('CREATE TABLE login (period int, connection int, user_name int)'), []);
	assert.deepEqual(errors('SELECT 1 THROW'), []);
	assert.deepEqual(errors('SELECT 1 AS select'), ['156 12', '102 18']);
});

test('the server needs a semicolon before THROW and the CTEs after a statement, and after MERGE', () => {
	assert.deepEqual(errors("SELECT 1\nTHROW 50000, 'x', 1"), ['102 15']);
	assert.deepEqual(errors("UPDATE t SET a = 1\nTHROW 50000, 'x', 1"), ['102 19']);
	assert.deepEqual(errors("SELECT 1;\nTHROW 50000, 'x', 1"), []);
	assert.deepEqual(errors('SELECT 1 WITH c AS (SELECT 1 AS a) SELECT a FROM c'), ['319 9']);
	assert.deepEqual(errors('DECLARE @a int WITH c AS (SELECT 1 AS a) SELECT a FROM c'), []);
	assert.deepEqual(errors('BEGIN IF @@TRANCOUNT > 0 ROLLBACK; THROW END'), []);
	assert.deepEqual(errors('MERGE t USING s ON t.a = s.a WHEN MATCHED THEN DELETE'), ['10713 47']);
	assert.deepEqual(errors('MERGE t USING s ON t.a = s.a WHEN MATCHED THEN DELETE;'), []);
});

test('a module must stand alone at the start of its batch, and a call without EXECUTE only at the start', () => {
	assert.deepEqual(errors('SELECT 1 CREATE PROCEDURE p AS SELECT 1'), ['111 9']);
	assert.deepEqual(errors('CREATE VIEW v AS SELECT 1 AS a SELECT 2'), ['156 31']);
	assert.deepEqual(errors('CREATE VIEW v AS SELECT 1 AS a\nGO\nSELECT 2'), []);
	assert.deepEqual(errors('sp_who 1 SELECT 1'), []);
	assert.deepEqual(errors('SELECT 1 sp_who'), []);
	assert.deepEqual(errors('SELECT 1 sp_who 1'), ['102 16']);
	assert.deepEqual(errors('SELECT 1\nGO\nsp_who 1'), []);
});

test('the operators of the server: << and >> on the level of +, comparisons only in conditions', () => {
	assert.deepEqual(
		errors("SELECT a << b * c, a || b, - ~a, x AT TIME ZONE 'UTC', geography::Point(1, 2, 4326).STAsText()"),
		[],
	);
	assert.deepEqual(errors('SELECT 1 WHERE a = b = c'), ['102 21']);
	assert.deepEqual(errors('SELECT a = 1'), []);
	assert.deepEqual(errors('SELECT 1 WHERE a ! = b AND a < > b AND a !< b'), []);
});

test('SET QUOTED_IDENTIFIER changes the reading of double quotes for the statements after it', () => {
	assert.deepEqual(errors('SELECT "a" FROM t'), []);
	assert.deepEqual(errors('SET QUOTED_IDENTIFIER OFF SELECT "a" FROM t'), []);
	assert.deepEqual(errors('SET QUOTED_IDENTIFIER OFF CREATE TABLE "t" (a int)'), ['102 39']);
	assert.deepEqual(errors('CREATE TABLE "t" (a int)', { quotedIdentifier: false }), ['102 13']);
});

test('a syntax error at the end of the input stands at the end', () => {
	assert.deepEqual(errors('SELECT 1 WHERE a + 1'), ['102 20']);
});

test('the checks of the server for hints, SET options, ORDER BY in a subquery and OUTPUT after a constant', () => {
	assert.deepEqual(errors('SELECT * FROM t WITH (NOLOCK, NOLOCKS)'), ['321 30']);
	assert.deepEqual(errors('SELECT * FROM t OPTION (RECOMPILE, MAXDOPP 1)'), ['102 35']);
	assert.deepEqual(errors('SET NOCOUNT, NOTHING ON'), ['102 13']);
	assert.deepEqual(errors('SELECT * FROM (SELECT a FROM t ORDER BY a) x'), ['1033 15']);
	assert.deepEqual(errors('SELECT * FROM (SELECT TOP 1 a FROM t ORDER BY a) x'), []);
	assert.deepEqual(errors('EXEC p 1 OUTPUT'), ['179 9']);
	assert.deepEqual(errors('EXEC p @a OUTPUT'), []);
});

test('every table hint, query hint and SET statement of the catalog parses', () => {
	const catalog = JSON.parse(readFileSync(new URL('conformance/catalog.json', import.meta.url), 'utf8')) as {
		tableHints: string[];
		queryHints: string[];
		setStatements: string[];
	};
	const hintText: Readonly<Record<string, string>> = {
		INDEX: 'INDEX(1)',
		SPATIAL_WINDOW_MAX_CELLS: 'SPATIAL_WINDOW_MAX_CELLS = 512',
	};
	for (const hint of catalog.tableHints) {
		assert.deepEqual(errors(`SELECT * FROM t WITH (${hintText[hint] ?? hint})`), [], hint);
	}
	for (const hint of catalog.queryHints) {
		const sql = `SELECT 1 OPTION (${hint} 1)`;
		assert.deepEqual(errors(sql).filter((error) => error === `102 ${sql.indexOf(hint)}`), [], hint);
	}
	const setText: Readonly<Record<string, string>> = {
		DATEFIRST: 'DATEFIRST 1',
		DATEFORMAT: 'DATEFORMAT dmy',
		DEADLOCK_PRIORITY: 'DEADLOCK_PRIORITY LOW',
		FIPS_FLAGGER: "FIPS_FLAGGER 'ENTRY'",
		IDENTITY_INSERT: 'IDENTITY_INSERT t ON',
		LANGUAGE: 'LANGUAGE us_english',
		LOCK_TIMEOUT: 'LOCK_TIMEOUT 10',
		OFFSETS: 'OFFSETS SELECT ON',
		QUERY_GOVERNOR_COST_LIMIT: 'QUERY_GOVERNOR_COST_LIMIT 10',
		ROWCOUNT: 'ROWCOUNT 10',
		TEXTSIZE: 'TEXTSIZE 10',
		'TRANSACTION ISOLATION LEVEL': 'TRANSACTION ISOLATION LEVEL READ COMMITTED',
	};
	for (const name of catalog.setStatements) assert.deepEqual(errors(`SET ${setText[name] ?? `${name} ON`}`), [], name);
});

test('the clauses of a statement without rules of their own take the words and values of the data', () => {
	assert.deepEqual(
		errors("CREATE EXTERNAL DATA SOURCE s WITH (TYPE = HADOOP, LOCATION = 'x', CREDENTIAL = c, PUSHDOWN = ON)"),
		[],
	);
	assert.deepEqual(errors("CREATE EXTERNAL DATA SOURCE s WIT (TYPE = HADOOP, LOCATION = 'x')"), ['102 30']);
	assert.deepEqual(errors("CREATE EXTERNAL DATA SOURCE s WITH (TYPE = HADOOP, LOCTION = 'x')"), ['102 51']);
	assert.deepEqual(errors("CREATE EXTERNAL DATA SOURCE s WITH (TYPE = HADOOP LOCATION = 'x')"), ['102 50']);
	assert.deepEqual(errors("CREATE EXTERNAL DATA SOURCE s WITH (TYPE = 'RDBMS')"), ['102 43']);
	assert.deepEqual(errors("CREATE EXTERNAL DATA SOURCE s WITH (TYPE HADOOP, LOCATION 'x')"), ['102 36']);
	assert.deepEqual(errors('CREATE EXTERNAL DATA SOURCE s WITH (TYPE = HADOOP, DATABASE_NAME = d)'), ['102 51']);
	assert.deepEqual(errors('CREATE EXTERNAL DATA SOURCE s'), ['102 29']);
});

test('the options in brackets after WITH and the commands of ALTER TABLE take the options of the data', () => {
	assert.deepEqual(
		errors(
			'ALTER TABLE t REBUILD WITH (ONLINE = ON (WAIT_AT_LOW_PRIORITY (MAX_DURATION = 5 MINUTES, ABORT_AFTER_WAIT = SELF)), MAXDOP = 2)',
		),
		[],
	);
	assert.deepEqual(
		errors(
			'ALTER TABLE t REBUILD WITH (ONLINE = ON (WAIT_AT_LOW_PRIORITY (MAX_DURATION = 5, ABORT_AFTER_WAIT = OTHER)))',
		),
		['102 100'],
	);
	assert.deepEqual(
		errors('ALTER TABLE t SET (REMOTE_DATA_ARCHIVE = ON (MIGRATION_STATE = OUTBOUND, FILTER_PREDICATE = dbo.f(c)))'),
		[],
	);
	assert.deepEqual(errors('ALTER TABLE t ALTER COLUMN c varchar(20) WITH (SORT_IN_TEMPDB = ON)'), ['102 47']);
	assert.deepEqual(errors("BULK INSERT t FROM 'f' WITH (FIRSTROW = 2, FIRSTROW = 3)"), ['4130 43']);
	assert.deepEqual(errors('CREATE EXTERNAL RESOURCE POOL p WITH (MAX_CPU_PERCENT = 20, MAX_CPU_PERCENT = 30)'), [
		'1039 60',
	]);
	assert.deepEqual(errors('CREATE RESOURCE POOL p WITH (MAX_CPU_PERCENT = 101)'), ['1080 29']);
	assert.deepEqual(errors('CREATE INDEX i ON t (a) WITH (FILLFACTOR = 1000)'), ['129 30']);
});

test('a constraint takes no subquery in CHECK and DEFAULT', () => {
	assert.deepEqual(errors('ALTER TABLE t ADD CONSTRAINT c CHECK (a IN (SELECT a FROM s))'), ['1046 44']);
	assert.deepEqual(errors('CREATE TABLE t (a int DEFAULT (SELECT 1))'), ['1046 31']);
	assert.deepEqual(errors('CREATE TABLE t (a int DEFAULT 1 CHECK (a > 0))'), []);
});

test('a template parameter after the first word of a statement has its error at that word, as ScriptDOM reads two tokens there', () => {
	assert.deepEqual(
		parse('USE <database_name, sysname, master>').errors.map((error) =>
			`${error.code} ${error.start} ${error.message}`
		),
		["102 0 Incorrect syntax near '<'."],
	);
	assert.deepEqual(errors('SELECT 1\nDROP <name, sysname, t>'), ['102 9']);
	assert.deepEqual(errors('CREATE DATABASE <name, sysname, d>'), ['102 16']);
	assert.deepEqual(errors('CREATE TYPE <name, sysname, t> FROM int'), ['102 7']);
	assert.deepEqual(errors('CREATE MESSAGE TYPE <name, sysname, m>'), ['102 20']);
});
