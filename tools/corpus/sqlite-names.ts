// Compares the name problems of the SQLite dialect with SQLite on the statements of the conformance corpus.
//
// node tools/corpus/sqlite-names.ts            prints the counts and every difference
// node tools/corpus/sqlite-names.ts --write    writes the false problems to test/conformance-sqlite/name-differences.json,
//                                              with the reasons of the entries that the file already has
//
// The statements of each test file run in their own in-memory database of node:sqlite, in the order of the corpus, with
// double-quoted strings on, as in the default build of SQLite. Each statement is prepared in the database as it is at that
// point, the schema description is read from the same database, and the statement gets the name problems of a document
// with that description. After that, a CREATE statement runs, so that the later statements see its object.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createDocument, type SchemaDescription, type SchemaRelation } from '../../src/sqlite/index.ts';
import { readCorpus, sqliteCorpusDir, sqliteVersion, type SqliteCorpusEntry } from './sqlite.ts';

export const nameDifferencesPath = join(sqliteCorpusDir, 'name-differences.json');

/** A statement where the name problems and SQLite differ, with its reason. */
export interface NameDifference {
	readonly sql: string;
	/** The message of SQLite, or the empty text when SQLite prepares the statement. */
	readonly sqlite: string;
	/** The messages of our name problems, joined by `; `. */
	readonly ours: string;
	readonly reason: string;
}

export interface NameComparison {
	/** The statements that SQLite prepares. */
	readonly prepared: number;
	/** The statements that SQLite rejects for a name. */
	readonly rejectedForName: number;
	/** Name problems on a statement that SQLite prepares. */
	readonly falseProblems: readonly NameDifference[];
	/** Statements that SQLite rejects for a name, where we give no problem. */
	readonly misses: readonly NameDifference[];
}

/** The messages of SQLite for a name that the name problems cover. */
const nameMessage = /^(no such (table|column): |ambiguous column name: |table \S+ has no column named )/;

const createStatement = /^\s*create\s+(?!.*\bas\s+select\b)/is;

type Database = InstanceType<typeof DatabaseSync>;

function quoted(name: string): string {
	return `"${name.replaceAll('"', '""')}"`;
}

/**
 * The schema description of a database, from `PRAGMA table_list` and `PRAGMA table_xinfo`, with the spelling of the schema.
 * The hidden columns of virtual tables are in it, because a statement can name them. `PRAGMA database_list` leaves out
 * `temp` until it holds an object, so `temp` is added. The description has no search path, so the default of the dialect applies.
 */
export function describeDatabase(database: Database): SchemaDescription {
	const schemas = new Map<string, SchemaRelation[]>([['temp', []]]);
	for (const row of database.prepare('pragma database_list').all() as { name: string }[]) schemas.set(row.name, []);
	for (const row of database.prepare('pragma table_list').all() as { schema: string; name: string; type: string; wr: number }[]) {
		let columns: { name: string }[] | undefined;
		try {
			columns = (database.prepare(`pragma ${quoted(row.schema)}.table_xinfo(${quoted(row.name)})`).all() as { name: string }[]).map((column) => ({ name: column.name }));
		} catch {
			// A view whose query fails, for example one that is defined in a circle, has no known columns.
		}
		const relation: SchemaRelation = { name: row.name, kind: row.type === 'view' ? 'view' : 'table', columns: columns ?? [], ...(columns === undefined ? { isPartial: true } : {}), ...(row.wr === 1 ? { hasSystemColumns: false } : {}) };
		schemas.get(row.schema)?.push(relation);
	}
	return { schemas: [...schemas].map(([name, relations]) => ({ name, relations })) };
}

function prepare(database: Database, sql: string): string {
	try {
		database.prepare(sql);
		return '';
	} catch (error) {
		return (error as Error).message;
	}
}

export function compareNames(entries: readonly SqliteCorpusEntry[]): NameComparison {
	const probe = new DatabaseSync(':memory:');
	const version = (probe.prepare('select sqlite_version() as version').get() as { version: string }).version;
	probe.close();
	if (version !== sqliteVersion) throw new Error(`node:sqlite has SQLite ${version}, but the grammar is SQLite ${sqliteVersion}. Use a Node version with SQLite ${sqliteVersion}.`);
	const falseProblems: NameDifference[] = [];
	const misses: NameDifference[] = [];
	let prepared = 0;
	let rejectedForName = 0;
	const byFile = new Map<string, SqliteCorpusEntry[]>();
	for (const entry of entries) {
		const list = byFile.get(entry.file);
		if (list === undefined) byFile.set(entry.file, [entry]);
		else list.push(entry);
	}
	for (const list of byFile.values()) {
		const database = new DatabaseSync(':memory:', { enableDoubleQuotedStringLiterals: true });
		let schema: SchemaDescription | undefined;
		for (const entry of list) {
			const sqlite = prepare(database, entry.sql);
			const isName = nameMessage.test(sqlite);
			if (sqlite === '' || isName) {
				schema ??= describeDatabase(database);
				const ours = createDocument(entry.sql, { schema }).nameProblems().map((problem) => problem.message).join('; ');
				if (sqlite === '') {
					prepared++;
					if (ours !== '') falseProblems.push({ sql: entry.sql, sqlite, ours, reason: '' });
				} else {
					rejectedForName++;
					if (ours === '') misses.push({ sql: entry.sql, sqlite, ours, reason: '' });
				}
			}
			if (createStatement.test(entry.sql)) {
				try {
					database.exec(entry.sql);
					schema = undefined;
				} catch {
					// A statement that fails gives no object.
				}
			}
		}
		database.close();
	}
	return { prepared, rejectedForName, falseProblems, misses };
}

function readKnown(): NameDifference[] {
	try {
		return JSON.parse(readFileSync(nameDifferencesPath, 'utf8')) as NameDifference[];
	} catch {
		return [];
	}
}

export function differenceKey(item: NameDifference): string {
	return JSON.stringify([item.sql, item.sqlite, item.ours]);
}

if (import.meta.main) {
	const result = compareNames(readCorpus());
	const percent = (count: number, total: number): string => `${count} of ${total} (${((count / total) * 100).toFixed(2)}%)`;
	console.log(`False problems: ${percent(result.falseProblems.length, result.prepared)} statements that SQLite prepares.`);
	console.log(`Misses: ${percent(result.misses.length, result.rejectedForName)} statements that SQLite rejects for a name.`);
	if (process.argv[2] === '--write') {
		const reasons = new Map(readKnown().map((item) => [differenceKey(item), item.reason]));
		const items = result.falseProblems.map((item) => ({ ...item, reason: reasons.get(differenceKey(item)) ?? '' }));
		writeFileSync(nameDifferencesPath, `[\n${items.map((item) => `\t${JSON.stringify(item)}`).join(',\n')}\n]\n`);
	} else {
		for (const item of result.falseProblems) console.log(`false problem: ${JSON.stringify(item)}`);
		for (const item of result.misses) console.log(`miss: ${JSON.stringify(item)}`);
	}
}
