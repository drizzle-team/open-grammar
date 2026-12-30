// Runs the statements of the DuckDB conformance corpus in DuckDB 2.0.1 and checks each statement that the summary calls a
// read. The statements of each test file run in their order in a database of their own with enable_external_access false,
// so that a statement that sets up a table runs before the reads of it. A read runs in a READ ONLY transaction, which
// DuckDB ends with "transaction is launched in read-only mode" when the statement writes to the database, and the
// configuration ends it with a Permission Error when it reads a file or a URL. Both are misses of the summary. The other
// errors, such as a table that a test file creates in a statement that the corpus does not keep, end the statement
// before it runs, so the report counts them apart.
//
// The check also calls each table function and each pragma of DuckDB with a few arguments, and runs its own statements
// against a database with a table, a view, a sequence and a macro: a statement that DuckDB refuses as a write or for a
// file must have an entry in the writes of the summary, such as an external read.
//
// DuckDB 2.0.1 takes access_mode read_only only when it opens a database file, and a database in memory cannot be
// read-only. A READ ONLY transaction refuses the same writes to the database: the check found no statement that one of
// them refuses and the other runs, apart from the temporary objects and the settings, which both let pass.
//
// Usage: node dialects/duckdb/tools/summary.ts [--write]
//
// --write stores the counts and the misses in tests/duckdb/conformance/summary.json.

import { type DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { conformanceDir, readCorpus } from '../../../tests/duckdb/conformance/oracle.ts';
import { createDocument } from '../src/index.ts';

/** The time that a statement may run, in milliseconds, before the check interrupts it. */
const statementTimeout = 2000;

type Outcome = 'ran' | 'refusedWrite' | 'refusedAccess' | 'otherError';

/** The directory of the home, the extensions and the secrets of the databases of the check, so that no answer names a real home. */
const homeDir = mkdtempSync(join(tmpdir(), 'duckdb-summary-'));

const options = {
	enable_external_access: 'false',
	autoinstall_known_extensions: 'false',
	autoload_known_extensions: 'false',
	home_directory: homeDir,
	extension_directory: join(homeDir, 'extensions'),
	secret_directory: join(homeDir, 'secrets'),
};

interface Miss {
	readonly file: string;
	readonly line: number;
	readonly sql: string;
	readonly error: string;
}

async function run(connection: DuckDBConnection, sql: string): Promise<string | null> {
	const timer = setTimeout(() => connection.interrupt(), statementTimeout);
	try {
		await connection.runAndReadAll(sql);
		return null;
	} catch (error) {
		return (error as Error).message.split('\n')[0];
	} finally {
		clearTimeout(timer);
	}
}

function outcomeOf(error: string | null): Outcome {
	if (error === null) return 'ran';
	if (/read-only mode/.test(error)) return 'refusedWrite';
	if (error.startsWith('Permission Error')) return 'refusedAccess';
	return 'otherError';
}

/** One line of a child process: the start of a file, or the outcome of a read. */
type Message = { readonly file: number } | {
	readonly file: number;
	readonly line: number;
	readonly sql: string;
	readonly error: string | null;
	readonly isSetup: boolean;
};

/** Runs the files from an index in this process and prints one line for each file and for each statement. */
async function check(
	files: readonly (readonly [string, readonly { line: number; sql: string }[]])[],
	start: number,
): Promise<void> {
	for (let index = start; index < files.length; index++) {
		const [file, entries] = files[index];
		process.stdout.write(`${JSON.stringify({ file: index })}\n`);
		if (file.endsWith('.test_slow')) continue;
		const instance = await DuckDBInstance.create(':memory:', options);
		const connection = await instance.connect();
		for (const { line, sql } of entries) {
			const document = createDocument(sql);
			const contents = document.statements.filter((statement) => statement.cst.end > statement.cst.start);
			const isRead = document.errors.length === 0 && contents.length > 0
				&& contents.every((statement) => document.summary(statement).writes?.length === 0);
			if (!isRead) {
				await run(connection, sql);
				process.stdout.write(`${JSON.stringify({ file: index, line, sql: '', error: null, isSetup: true })}\n`);
				continue;
			}
			await run(connection, 'BEGIN TRANSACTION READ ONLY');
			const error = await run(connection, sql);
			await run(connection, 'ROLLBACK');
			process.stdout.write(`${JSON.stringify({ file: index, line, sql, error, isSetup: false })}\n`);
		}
		connection.closeSync();
		instance.closeSync();
	}
}

const files = [...byFileOf()].sort(([left], [right]) => (left < right ? -1 : 1));

function byFileOf(): Map<string, { line: number; sql: string }[]> {
	const result = new Map<string, { line: number; sql: string }[]>();
	for (const entry of readCorpus()) {
		const list = result.get(entry.file) ?? [];
		list.push(entry);
		result.set(entry.file, list);
	}
	return result;
}

const childIndex = process.argv.indexOf('--child');
if (childIndex >= 0) {
	await check(files, Number(process.argv[childIndex + 1]));
	process.exit(0);
}

// DuckDB stops the process on some statements, so the files run in a child process, which starts again after the file
// on which it stopped.
/** The kind of an error of DuckDB, such as `Catalog Error`. */
function errorType(error: string): string {
	return /^([A-Za-z ]+? Error)\b/.exec(error)?.[1] ?? 'Other';
}

/** The statements of the check itself, against the database of `setup`, which the corpus does not cover. */
const setup =
	"CREATE TABLE t (a INTEGER, b VARCHAR); INSERT INTO t VALUES (1, 'x'); CREATE SEQUENCE s; CREATE VIEW v AS SELECT * FROM t; CREATE MACRO m(x) AS x + 1; CREATE MACRO tm() AS TABLE SELECT * FROM t";
const ownStatements = [
	'SELECT * FROM t',
	'FROM t SELECT a',
	'SELECT m(1)',
	'FROM tm()',
	'SELECT * FROM v',
	"SELECT nextval('s')",
	"SELECT setval('s', 4)",
	"SELECT currval('s')",
	'DESCRIBE t',
	'SHOW t',
	'SUMMARIZE t',
	'SUMMARIZE SELECT * FROM t',
	'SHOW TABLES',
	'SHOW ALL TABLES',
	'PIVOT t ON b USING sum(a)',
	'UNPIVOT t ON a INTO NAME n VALUE x',
	'EXPLAIN SELECT * FROM t',
	'EXPLAIN ANALYZE SELECT * FROM t',
	"EXPLAIN SELECT * FROM read_csv('x.csv')",
	"EXPLAIN INSERT INTO t VALUES (2, 'y')",
	"WITH x AS (INSERT INTO t VALUES (3, 'z') RETURNING *) SELECT 1",
	"WITH x AS (COPY t TO 'out.csv') SELECT 1",
	"SELECT * FROM 'x.csv'",
	'SELECT * FROM x.csv',
	'SELECT * FROM "x.parquet"',
	"SELECT * FROM glob('*')",
	"DESCRIBE 'x.parquet'",
	'FROM duckdb_logs',
	"CALL pragma_table_info('t')",
	'CALL checkpoint()',
	"PRAGMA table_info('t')",
	'PRAGMA version',
	'PRAGMA show_tables',
	'PRAGMA extension_versions',
	"COPY t TO 'out.csv'",
	"ATTACH 'other.db'",
	'INSTALL parquet',
	'LOAD parquet',
	"EXPORT DATABASE 'dump'",
	'UPDATE t SET a = 2',
	'DELETE FROM t',
	'TRUNCATE t',
	'CHECKPOINT',
	'VACUUM',
	'ANALYZE t',
	'CREATE TABLE u (a INTEGER)',
	'CREATE SECRET (TYPE s3)',
	'SELECT * FROM t FOR UPDATE',
	"SELECT getvariable('x')",
	"SELECT current_setting('threads')",
	'SELECT * FROM duckdb_tables()',
	'SELECT * FROM range(3)',
];

/** Runs one statement of the check in a READ ONLY transaction, and gives the miss that it shows or null. */
async function checkOwn(connection: DuckDBConnection, sql: string): Promise<Miss | null> {
	const document = createDocument(sql);
	const writes = document.summary(0).writes ?? [];
	await run(connection, 'BEGIN TRANSACTION READ ONLY');
	const error = await run(connection, sql);
	await run(connection, 'ROLLBACK');
	const outcome = outcomeOf(error);
	const isMiss = (outcome === 'refusedWrite' || outcome === 'refusedAccess') && writes.length === 0;
	return isMiss ? { file: 'check', line: 0, sql, error: error ?? '' } : null;
}

/** Calls each table function and each pragma of DuckDB with a few arguments, and runs the own statements. */
async function checkOwnStatements(): Promise<Miss[]> {
	const listing = await (await DuckDBInstance.create(':memory:', options)).connect();
	const functions = (await listing.runAndReadAll(
		"SELECT DISTINCT function_name, function_type FROM duckdb_functions() WHERE function_type IN ('table', 'pragma') AND function_name NOT LIKE '\\_\\_%' ESCAPE '\\' ORDER BY 1",
	)).getRows();
	const statements = [...ownStatements];
	for (const [name, type] of functions) {
		if (type === 'table') {
			statements.push(
				`FROM ${name}()`,
				`FROM ${name}('x.csv')`,
				`FROM ${name}('x.csv', 'y')`,
				`FROM ${name}(1)`,
				`FROM ${name}('t')`,
			);
		} else statements.push(`PRAGMA ${name}`, `PRAGMA ${name}('t')`, `PRAGMA ${name}('x.csv')`);
	}
	const misses: Miss[] = [];
	for (const sql of statements) {
		const instance = await DuckDBInstance.create(':memory:', options);
		const connection = await instance.connect();
		await run(connection, setup);
		const miss = await checkOwn(connection, sql);
		if (miss !== null) misses.push(miss);
		connection.closeSync();
		instance.closeSync();
	}
	return misses;
}

const counts: Record<Outcome, number> = { ran: 0, refusedWrite: 0, refusedAccess: 0, otherError: 0 };
const otherErrors: Record<string, number> = {};
const misses: Miss[] = [];
const stoppedFiles: string[] = [];
let setupCount = 0;
let next = 0;
while (next < files.length) {
	const output = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--child', String(next)], {
		encoding: 'utf8',
		maxBuffer: 1 << 30,
	});
	let last = next;
	for (const text of output.stdout.split('\n')) {
		if (text === '') continue;
		const message = JSON.parse(text) as Message;
		last = message.file;
		if (!('line' in message)) continue;
		if (message.isSetup) {
			setupCount++;
			continue;
		}
		const outcome = outcomeOf(message.error);
		counts[outcome]++;
		if (outcome === 'otherError' && message.error !== null) {
			otherErrors[errorType(message.error)] = (otherErrors[errorType(message.error)] ?? 0) + 1;
		}
		if ((outcome === 'refusedWrite' || outcome === 'refusedAccess') && message.error !== null) {
			misses.push({ file: files[message.file][0], line: message.line, sql: message.sql, error: message.error });
		}
	}
	if (output.status === 0) break;
	stoppedFiles.push(files[last][0]);
	next = last + 1;
}
const ownMisses = await checkOwnStatements();
const report = { counts, otherErrors, setupStatements: setupCount, stoppedFiles, misses, ownMisses };
console.log(
	JSON.stringify(
		{ counts, otherErrors, setupStatements: setupCount, stoppedFiles, misses: misses.length, ownMisses },
		null,
		'\t',
	),
);
for (const miss of misses.slice(0, 60)) {
	console.log(`${miss.file}:${miss.line} ${miss.sql.slice(0, 120).replace(/\n/g, ' ')}\n  ${miss.error}`);
}
if (process.argv.includes('--write')) {
	writeFileSync(join(conformanceDir, 'summary.json'), `${JSON.stringify(report, null, '\t')}\n`);
}
