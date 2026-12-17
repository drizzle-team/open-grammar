// Builds the SQLite conformance corpus and its oracle, and compares the parser with the oracle.
//
// node tools/corpus/sqlite.ts <directory with test/*.test of SQLite 3.53.3>   writes the corpus and the oracle
// node tools/corpus/sqlite.ts --report                                       prints the differences
//
// The statements are the literal bodies of `execsql {...}`, `catchsql {...}`, `db eval {...}`, `do_execsql_test name {...}`
// and `do_catchsql_test name {...}` of SQLite's own test files, split by the splitter of the dialect, without duplicates.
// node:sqlite prepares each statement in a database per test file, in which the CREATE statements of that file before it
// ran, so fewer statements stop at a name error. A statement that creates an object which the database already has is
// prepared again in an empty database. Preparing runs no statement.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, tokenize } from '../../src/sqlite/index.ts';
import { splitStatements } from '../../src/sqlite/split.ts';

export interface SqliteCorpusEntry {
	readonly file: string;
	/** The line of the first character of the statement in the test file, from 1. */
	readonly line: number;
	readonly sql: string;
	/** The answer of `prepare` of node:sqlite: true for an accept, or the error message. */
	readonly answer: true | string;
}

/** A difference between the parser and SQLite that is known, with its reason. */
export interface KnownDifference {
	readonly sql: string;
	readonly sqlite: string;
	readonly ours: string;
	readonly reason: string;
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const sqliteCorpusDir = join(root, 'test', 'conformance-sqlite');
export const sqliteCorpusPath = join(sqliteCorpusDir, 'corpus.json');
export const differencesPath = join(sqliteCorpusDir, 'differences.json');
export const sqliteVersion = '3.53.3';

/** The messages of SQLite for text that no token or no rule accepts. */
const syntaxMessage = /^(near ".*": syntax error|incomplete input|unrecognized token: ".*")$/s;

/** The messages of the grammar checks of the dialect. */
const checkMessage =
	/^(unknown table option: |(ORDER BY|LIMIT) clause should come after .* not before$|unknown join type: |syntax error after column name |the (INDEXED BY|NOT INDEXED) clause is not allowed on UPDATE or DELETE statements within triggers$|qualified table names are not allowed on INSERT, UPDATE, and DELETE statements within triggers$|a JOIN clause is required before (ON|USING)$|duplicate column name: |table ".*" has more than one primary key$)/s;

/**
 * True when SQLite raised the message in the parser: the parser must report the same message. ALTER TABLE ADD COLUMN reports
 * a duplicate column after a look at the columns of the table, which is a name lookup.
 */
export function isParserMessage(message: string, sql: string): boolean {
	if (message.startsWith('duplicate column name: ') && /^\s*alter\b/i.test(sql)) return false;
	return syntaxMessage.test(message) || checkMessage.test(message);
}

/** Our verdict on a statement: the empty text for an accept, else the message of the first error. */
export function ourMessage(sql: string): string {
	return parse(sql).errors[0]?.message ?? '';
}

/**
 * The statements where the parser and SQLite differ:
 * - SQLite accepts and we reject;
 * - SQLite rejects in the parser and we accept, or we give another message, or another token for `near "X"`;
 * - SQLite stops at another error and we reject, because SQLite did not read the rest.
 */
export function findDifferences(entries: readonly SqliteCorpusEntry[]): KnownDifference[] {
	const differences: KnownDifference[] = [];
	for (const entry of entries) {
		const error = parse(entry.sql).errors[0];
		const ours = error?.message ?? '';
		const sqlite = entry.answer === true ? '' : entry.answer;
		let isSame: boolean;
		if (entry.answer === true) {
			isSame = ours === '';
		} else if (isParserMessage(sqlite, entry.sql)) {
			const near = /^near "(.*)": syntax error$/s.exec(sqlite);
			isSame = ours === sqlite && (near === null || error === undefined || entry.sql.slice(error.start, error.end) === near[1]);
		} else {
			isSame = ours === '';
		}
		if (!isSame) differences.push({ sql: entry.sql, sqlite, ours, reason: '' });
	}
	return differences;
}

/**
 * The corpus file holds the statements by test file, each as `[line, sql, answer]`, so that the file stays small.
 * The test files and their statements are in the order of the build.
 */
export function readCorpus(path = sqliteCorpusPath): SqliteCorpusEntry[] {
	const files = JSON.parse(readFileSync(path, 'utf8')) as Record<string, [number, string, true | string][]>;
	return Object.entries(files).flatMap(([file, statements]) => statements.map(([line, sql, answer]) => ({ file, line, sql, answer })));
}

/** The literal bodies of the SQL commands of a Tcl test script, by the brace rules of Tcl, with the line of each body. */
export function extractBodies(script: string): { body: string; line: number }[] {
	const bodies: { body: string; line: number }[] = [];
	for (const match of script.matchAll(/(?:\b(?:execsql|catchsql|db\s+eval)|\bdo_(?:exec|catch)sql_test\s+\S+)\s+\{/g)) {
		let depth = 1;
		let index = match.index + match[0].length;
		const start = index;
		while (index < script.length && depth > 0) {
			const character = script[index];
			if (character === '\\') index++;
			else if (character === '{') depth++;
			else if (character === '}') depth--;
			index++;
		}
		if (depth === 0) bodies.push({ body: script.slice(start, index - 1), line: script.slice(0, start).split('\n').length });
	}
	return bodies;
}

/** The statements of a body, without their `;` and without the trivia around them. */
export function splitBody(body: string): { sql: string; offset: number }[] {
	const { tokens } = tokenize(body);
	return splitStatements(tokens)
		.filter((range) => range.end > range.start)
		.map((range) => ({ sql: body.slice(tokens[range.start].start, tokens[range.end - 1].end), offset: tokens[range.start].start }));
}


async function build(directory: string): Promise<void> {
	const { DatabaseSync } = await import('node:sqlite');
	const probe = new DatabaseSync(':memory:');
	const version = (probe.prepare('select sqlite_version() as version').get() as { version: string }).version;
	probe.close();
	if (version !== sqliteVersion) throw new Error(`node:sqlite has SQLite ${version}, but the grammar is SQLite ${sqliteVersion}. Use a Node version with SQLite ${sqliteVersion}.`);
	type Database = InstanceType<typeof DatabaseSync>;
	const prepare = (database: Database, sql: string): true | string => {
		let statement;
		try {
			statement = database.prepare(sql);
		} catch (error) {
			return (error as Error).message;
		}
		if (tokenize(sql.slice(statement.sourceSQL.length)).tokens.some((token) => !token.isTrivia)) {
			throw new Error(`SQLite ends the statement before the splitter does: ${JSON.stringify(sql.slice(0, 200))}`);
		}
		return true;
	};
	const files = readdirSync(directory).filter((name) => name.endsWith('.test')).sort();
	const seen = new Set<string>();
	const corpus: Record<string, [number, string, true | string][]> = {};
	let count = 0;
	for (const file of files) {
		const script = readFileSync(join(directory, file), 'utf8');
		const database = new DatabaseSync(':memory:');
		for (const { body, line } of extractBodies(script)) {
			for (const { sql, offset } of splitBody(body)) {
				if (!seen.has(sql)) {
					seen.add(sql);
					let answer = prepare(database, sql);
					if (answer !== true && /already exists/.test(answer)) {
						const empty = new DatabaseSync(':memory:');
						answer = prepare(empty, sql);
						empty.close();
					}
					(corpus[file] ??= []).push([line + body.slice(0, offset).split('\n').length - 1, sql, answer]);
					count++;
				}
				if (/^\s*create\s+(?!.*\bas\s+select\b)/is.test(sql)) {
					try {
						database.exec(sql);
					} catch {
						// A statement that fails gives no object.
					}
				}
			}
		}
		database.close();
	}
	const text = Object.entries(corpus).map(([file, statements]) => `${JSON.stringify(file)}: [\n${statements.map((statement) => JSON.stringify(statement)).join(',\n')}\n]`);
	writeFileSync(sqliteCorpusPath, `{\n${text.join(',\n')}\n}\n`);
	console.log(`${files.length} test files, ${count} distinct statements.`);
}

function report(): void {
	const entries = readCorpus();
	const differences = findDifferences(entries);
	console.log(`${entries.length} statements, ${differences.length} differences.`);
	for (const item of differences) console.log(JSON.stringify(item));
}

if (import.meta.main) {
	const argument = process.argv[2];
	if (argument === '--report') report();
	else if (argument !== undefined) await build(argument);
	else console.error('node tools/corpus/sqlite.ts <directory with test/*.test> | --report');
}
