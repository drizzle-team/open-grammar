// Compares the MySQL parser with the answers of the servers. The conformance test uses it on the data of
// tests/mysql/conformance/, and a local run uses it on the answers of mysql-test.
//
// Usage: node tests/mysql/conformance/conformance.ts [answers.json]
// Without an argument it prints the differences of the repository data. With the answers file that
// tests/mysql/conformance/mysql-test.ts writes, it prints the counts and the differences of that run.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	type CstElement,
	type LexResult,
	parse,
	type ParseError,
	type ParseResult,
	tokenize,
} from '../../../dialects/mysql/src/index.ts';
import type { Answer } from './oracle.ts';
import { servers } from './servers.ts';

export const dataDir = import.meta.dirname;
export const differencesPath = join(dataDir, 'differences.json');

export interface Entry {
	readonly sql: string;
	readonly sqlMode?: string;
	/** The delimiter of the mysql client that ended the statement in its file, when it was not `;`. */
	readonly delimiter?: string;
	readonly answers: Readonly<Record<string, Answer>>;
}

export interface KnownDifference {
	readonly sql: string;
	readonly sqlMode?: string;
	readonly server: string;
	readonly ours: string;
	readonly reason: string;
}

/**
 * The statement kinds that the MySQL grammar covers now. Other statements are skipped and counted. A kind is the first
 * keyword, and for CREATE, ALTER, DROP and RENAME also the word of the object, as `kindOf` gives it. `-` is a text that
 * does not start with a keyword. ADMIN, BACKUP, QUERY, RECOVER, RESTORE, RESUME, STREAM, ALTER POLICY and CREATE, ALTER
 * and DROP without a word of an object start statements of other databases, and COUNT starts commands of mysqltest.
 */
export const coveredKinds: ReadonlySet<string> = new Set([
	'SELECT',
	'WITH',
	'VALUES',
	'TABLE',
	'INSERT',
	'REPLACE',
	'UPDATE',
	'DELETE',
	'CREATE TABLE',
	'ALTER TABLE',
	'DROP TABLE',
	'DROP TABLES',
	'RENAME TABLE',
	'RENAME TABLES',
	'TRUNCATE',
	'CREATE DATABASE',
	'CREATE SCHEMA',
	'ALTER DATABASE',
	'ALTER SCHEMA',
	'DROP DATABASE',
	'DROP SCHEMA',
	'CREATE INDEX',
	'DROP INDEX',
	'CREATE VIEW',
	'ALTER VIEW',
	'DROP VIEW',
	'CREATE TABLESPACE',
	'ALTER TABLESPACE',
	'DROP TABLESPACE',
	'CREATE LOGFILE',
	'ALTER LOGFILE',
	'DROP LOGFILE',
	'CREATE SERVER',
	'ALTER SERVER',
	'DROP SERVER',
	'CREATE REFERENCE',
	'DROP REFERENCE',
	'CREATE RESOURCE',
	'ALTER RESOURCE',
	'DROP RESOURCE',
	'CREATE PROCEDURE',
	'CREATE FUNCTION',
	'CREATE TRIGGER',
	'CREATE EVENT',
	'CREATE LIBRARY',
	'CREATE USER',
	'CREATE ROLE',
	'CREATE POLICY',
	'ALTER PROCEDURE',
	'ALTER FUNCTION',
	'ALTER EVENT',
	'ALTER LIBRARY',
	'ALTER USER',
	'ALTER INSTANCE',
	'DROP PROCEDURE',
	'DROP FUNCTION',
	'DROP TRIGGER',
	'DROP EVENT',
	'DROP LIBRARY',
	'DROP USER',
	'DROP ROLE',
	'DROP POLICY',
	'DROP PREPARE',
	'RENAME USER',
	'SET',
	'SHOW',
	'EXPLAIN',
	'DESCRIBE',
	'DESC',
	'GRANT',
	'REVOKE',
	'CALL',
	'PREPARE',
	'EXECUTE',
	'DEALLOCATE',
	'DO',
	'XA',
	'CHANGE',
	'USE',
	'LOCK',
	'UNLOCK',
	'LOAD',
	'INSTALL',
	'UNINSTALL',
	'RESET',
	'CHECK',
	'CHECKSUM',
	'START',
	'STOP',
	'FLUSH',
	'HANDLER',
	'ROLLBACK',
	'SAVEPOINT',
	'RELEASE',
	'REPAIR',
	'OPTIMIZE',
	'ANALYZE',
	'GET',
	'BINLOG',
	'KILL',
	'HELP',
	'PURGE',
	'COMMIT',
	'CACHE',
	'BEGIN',
	'IMPORT',
	'SHUTDOWN',
	'RESTART',
	'SIGNAL',
	'RESIGNAL',
	'CLONE',
	'-',
	'ADMIN',
	'BACKUP',
	'QUERY',
	'RECOVER',
	'RESTORE',
	'RESUME',
	'STREAM',
	'COUNT',
	'CREATE',
	'ALTER',
	'DROP',
	'ALTER POLICY',
]);

/**
 * The words that name the object of CREATE, ALTER, DROP and RENAME. The kind of such a statement is its first keyword
 * and the first of these words, so `CREATE OR REPLACE VIEW` is `CREATE VIEW` and `CREATE SPATIAL REFERENCE SYSTEM` is
 * `CREATE REFERENCE`.
 */
const objectWords: ReadonlySet<string> = new Set([
	'TABLE',
	'TABLES',
	'DATABASE',
	'SCHEMA',
	'INDEX',
	'VIEW',
	'TABLESPACE',
	'LOGFILE',
	'SERVER',
	'REFERENCE',
	'RESOURCE',
	'PROCEDURE',
	'FUNCTION',
	'TRIGGER',
	'EVENT',
	'USER',
	'ROLE',
	'LIBRARY',
	'POLICY',
	'INSTANCE',
	'PREPARE',
]);
const objectStatements: ReadonlySet<string> = new Set(['CREATE', 'ALTER', 'DROP', 'RENAME']);

/**
 * Errors that depend on the server and not on the text: an unknown system variable (1193), storage engine (1286),
 * collation (1273) or full-text parser (1128) depends on the build and the plugins, an unknown database (1049) on the
 * databases that exist, and a stored function (1584), a table of information_schema (1109) or of the data dictionary
 * (3554) and a privilege (1044) on the names that the server resolves.
 */
export const serverDependentCodes: ReadonlySet<number> = new Set([1044, 1049, 1128, 1193, 1273, 1286, 1584, 3554]);

function dependsOnServer(answer: Answer, dialect: ConformanceDialect): boolean {
	if (answer.accepted) return false;
	return dialect.serverDependentCodes.has(answer.code)
		|| (answer.code === 1109 && answer.message.endsWith('in information_schema'));
}

/** What the comparison needs of a dialect and its servers. The MariaDB conformance test gives its own. */
export interface ConformanceDialect {
	/** The server versions, from the oldest to the newest. */
	readonly versions: readonly string[];
	parse(sql: string, options: { readonly sqlMode?: string; readonly version?: string }): ParseResult;
	tokenize(sql: string, options: { readonly sqlMode?: string }): LexResult;
	/** The errors that depend on the server and not on the text, which count as accepted. */
	readonly serverDependentCodes: ReadonlySet<number>;
	/** The statement kinds that the comparison covers, or null for all kinds. */
	readonly coveredKinds: ReadonlySet<string> | null;
	/** True for a text that the versions read in different ways, such as a text with a version comment. */
	isVersionDependent(sql: string): boolean;
}

export const mysqlConformance: ConformanceDialect = {
	versions: servers.map((server) => server.version),
	parse,
	tokenize,
	serverDependentCodes,
	coveredKinds,
	isVersionDependent: (sql) => sql.includes('/*!') || sql.includes('$'),
};

function readJson<T>(name: string): T {
	return JSON.parse(readFileSync(resolve(dataDir, name), 'utf8')) as T;
}

/** The statement files of the repository, each with the file of its answers, relative to this directory. */
export const corpusFiles: ReadonlyArray<readonly [string, string]> = [
	['ported.json', 'ported-oracle.json'],
	['extra.sql.json', 'extra-oracle.json'],
	['definition.sql.json', 'definition-oracle.json'],
	['programs.sql.json', 'programs-oracle.json'],
];

/** The statements of the files, each a pair of the statements and their answers, with their answers. */
export function readEntries(files: ReadonlyArray<readonly [string, string]> = corpusFiles): Entry[] {
	const entries: Entry[] = [];
	for (const [statementsFile, answersFile] of files) {
		const statements = readJson<Array<{ sql: string; sqlMode?: string }>>(statementsFile);
		const answers = readJson<Array<Record<string, Answer>>>(answersFile);
		statements.forEach((statement, index) =>
			entries.push({
				sql: statement.sql,
				...(statement.sqlMode === undefined ? {} : { sqlMode: statement.sqlMode }),
				answers: answers[index],
			})
		);
	}
	return entries;
}

/**
 * The kind of a statement: its first keyword after opening parentheses, as the lexer reads it, or `-` for none. For
 * CREATE, ALTER, DROP and RENAME it is followed by the word of the object. The account after DEFINER is skipped,
 * because it can be the word USER.
 */
export function kindOf(sql: string, sqlMode?: string, dialect: ConformanceDialect = mysqlConformance): string {
	const tokens = dialect.tokenize(sql, { sqlMode }).tokens.filter((token) => !token.isTrivia);
	const start = tokens.findIndex((token) => token.kind !== '(');
	if (start < 0 || tokens[start].tokenClass !== 'keyword') return '-';
	const first = tokens[start].kind;
	if (!objectStatements.has(first)) return first;
	for (let index = start + 1; index < tokens.length; index++) {
		const kind = tokens[index].kind;
		if (kind === 'DEFINER' && tokens[index + 1]?.kind === '=') {
			index += 2;
			if (tokens[index + 1]?.kind === 'USER_VARIABLE') index += 1;
			else if (tokens[index + 1]?.kind === 'AT_SIGN') index += 2;
			else if (tokens[index + 1]?.kind === '(') index += 2;
			continue;
		}
		if (objectWords.has(kind)) return `${first} ${kind}`;
	}
	return first;
}

function describeAnswer(answer: Answer): string {
	if (answer.accepted) return 'accepted';
	return answer.code === 1064 && answer.position !== null ? `1064 at ${answer.position}` : String(answer.code);
}

/**
 * The oracle answers a text with `?` as the top level does, where `?` is a syntax error. The parser takes `?` as a
 * parameter of a prepared statement, so a syntax error at a `?` counts as accepted.
 */
function isParameterError(answer: Answer, sql: string): boolean {
	return !answer.accepted && answer.code === 1064 && answer.position !== null && sql[answer.position] === '?';
}

/** The answer of the servers: accepted when one version accepts, else the answer of the newest version. */
function serverAnswer(entry: Entry, dialect: ConformanceDialect): Answer {
	const answers = dialect.versions.map((version) => entry.answers[version]);
	const accepted = answers.find((answer) =>
		answer.accepted || dependsOnServer(answer, dialect) || isParameterError(answer, entry.sql)
	);
	return accepted === undefined ? answers[answers.length - 1] : { accepted: true };
}

function describeError(error: ParseError): string {
	return error.kind === 'check' ? `check: ${error.message}` : `${error.kind} at ${error.start}`;
}

/** The first error of the text for one version, or null. The servers read one statement, so a second one is an error at its start. */
function ourError(entry: Entry, version: string, dialect: ConformanceDialect): ParseError | null {
	const result = dialect.parse(entry.sql, { sqlMode: entry.sqlMode, version });
	const statements = result.statements.filter((statement) => statement.start !== statement.end);
	if (statements.length === 0) return null;
	if (statements[0].errors.length > 0) return statements[0].errors[0];
	if (statements.length > 1) {
		return {
			kind: 'syntax',
			message: 'more than one statement',
			start: statements[1].start,
			end: statements[1].end,
			statement: 1,
		};
	}
	return null;
}

/**
 * Our answer. A text with a version comment or a `$` is parsed for each version, because the versions read them in
 * different ways, and it is accepted when one version accepts it.
 */
function ourAnswer(entry: Entry, dialect: ConformanceDialect): ParseError | null {
	const { versions } = dialect;
	if (!dialect.isVersionDependent(entry.sql)) return ourError(entry, versions[versions.length - 1], dialect);
	let last: ParseError | null = null;
	for (const version of versions) {
		last = ourError(entry, version, dialect);
		if (last === null) return null;
	}
	return last;
}

/** Null when the parser agrees with the servers, or a difference without a reason. */
export function compare(
	entry: Entry,
	dialect: ConformanceDialect = mysqlConformance,
): Omit<KnownDifference, 'reason'> | null {
	const server = serverAnswer(entry, dialect);
	const ours = ourAnswer(entry, dialect);
	const same = server.accepted
		? ours === null
		: ours !== null
			&& (server.code === 1064
				? ours.kind !== 'check'
					&& (server.position === null || server.position === ours.start
						|| server.position === entry.sql.replace(/[\s;]+$/, '').length && ours.start >= server.position)
				: ours.kind === 'check');
	if (same) return null;
	return {
		sql: entry.sql,
		...(entry.sqlMode === undefined ? {} : { sqlMode: entry.sqlMode }),
		server: describeAnswer(server),
		ours: ours === null ? 'accepted' : describeError(ours),
	};
}

export interface Comparison {
	readonly differences: Omit<KnownDifference, 'reason'>[];
	readonly compared: number;
	readonly skipped: ReadonlyMap<string, number>;
}

export function compareAll(entries: readonly Entry[], dialect: ConformanceDialect = mysqlConformance): Comparison {
	const differences: Omit<KnownDifference, 'reason'>[] = [];
	const skipped = new Map<string, number>();
	let compared = 0;
	for (const entry of entries) {
		if (dialect.coveredKinds !== null) {
			const kind = kindOf(entry.sql, entry.sqlMode, dialect);
			if (!dialect.coveredKinds.has(kind)) {
				skipped.set(kind, (skipped.get(kind) ?? 0) + 1);
				continue;
			}
		}
		compared++;
		const difference = compare(entry, dialect);
		if (difference !== null) differences.push(difference);
	}
	return { differences, compared, skipped };
}

export function differenceKey(item: Omit<KnownDifference, 'reason'>): string {
	return JSON.stringify([item.sql, item.sqlMode ?? null, item.server, item.ours]);
}

/**
 * The statements that the servers accept under another delimiter that the splitter does not keep as one statement:
 * alone, and between DELIMITER lines with that delimiter after it. A statement does not include a comment around it.
 */
export function splitDifferences(entries: readonly Entry[], dialect: ConformanceDialect = mysqlConformance): string[] {
	const count = (source: string) =>
		dialect.parse(source, {}).statements.filter((statement) => statement.start !== statement.end).length;
	const differences: string[] = [];
	for (const entry of entries) {
		if (entry.delimiter === undefined || !dialect.versions.some((version) => entry.answers[version].accepted)) continue;
		const sql = entry.sql.replace(/[\s;]+$/, '');
		if (count(sql) !== 1 || count(`DELIMITER ${entry.delimiter}\n${sql} ${entry.delimiter}\nDELIMITER ;\n`) !== 1) {
			differences.push(entry.sql);
		}
	}
	return differences;
}

/**
 * Prints the differences that are not known and the counts. Without a path it compares the repository data, as `entries`
 * gives it, with the known differences of `knownPath`, and with a path the answers of a mysql-test run.
 */
export function printComparison(
	path: string | undefined,
	entries: () => Entry[],
	knownPath: string,
	dialect: ConformanceDialect = mysqlConformance,
): void {
	const all: Entry[] = path === undefined ? entries() : (JSON.parse(readFileSync(resolve(path), 'utf8')) as Entry[]);
	const { differences, compared, skipped } = compareAll(all, dialect);
	const known = path === undefined
		? new Set((JSON.parse(readFileSync(knownPath, 'utf8')) as KnownDifference[]).map(differenceKey))
		: new Set<string>();
	const fresh = differences.filter((item) => !known.has(differenceKey(item)));
	for (const item of fresh) console.log(JSON.stringify(item));
	const skippedCount = [...skipped.values()].reduce((sum, count) => sum + count, 0);
	console.log(
		`${compared} statements compared, ${differences.length} differ, ${fresh.length} of them not in the known differences. ${skippedCount} skipped by kind.`,
	);
	const delimited = all.filter((entry) => entry.delimiter !== undefined);
	if (delimited.length === 0) return;
	const splits = splitDifferences(delimited, dialect);
	for (const sql of splits) console.log(JSON.stringify({ split: sql }));
	console.log(
		`${delimited.length} statements under another delimiter, ${splits.length} of the accepted ones not kept as one statement.`,
	);
}

export interface StructureCase {
	readonly expression: string;
	readonly sqlMode?: string;
	readonly printed: Readonly<Record<string, string>>;
}

/** The expression of `SELECT <expression>` as nested brackets of its parts, without parentheses and without nodes of one child. */
function groupingOf(source: string, element: CstElement): string {
	if (element.type === 'token') return source.slice(element.start, element.end).toLowerCase();
	const [first, inner, last] = element.children;
	if (
		element.children.length === 3 && first.type === 'token' && first.kind === '(' && last.type === 'token'
		&& last.kind === ')'
	) return groupingOf(source, inner);
	if (element.children.length === 1) return groupingOf(source, element.children[0]);
	return `[${element.children.map((child) => groupingOf(source, child)).join(' ')}]`;
}

function findNode(element: CstElement, kind: string): CstElement | undefined {
	if (element.type === 'token') return undefined;
	if (element.kind === kind) return element;
	for (const child of element.children) {
		const found = findNode(child, kind);
		if (found !== undefined) return found;
	}
	return undefined;
}

/**
 * Each pair of expressions that differ only in parentheses has the same grouping in the parser exactly when the servers
 * print the same view for both.
 */
export function assertGroupingsMatch(
	cases: readonly StructureCase[],
	parse: (source: string, options: { readonly sqlMode?: string }) => ParseResult,
): void {
	const groups = new Map<
		string,
		{ readonly printed: string; readonly grouping: string; readonly expression: string }[]
	>();
	for (const structureCase of cases) {
		const printed = new Set(Object.values(structureCase.printed));
		assert.equal(printed.size, 1, `The versions print ${structureCase.expression} in different ways.`);
		const source = `SELECT ${structureCase.expression}`;
		const result = parse(source, { sqlMode: structureCase.sqlMode });
		assert.deepEqual(result.errors, [], structureCase.expression);
		const item = findNode(result.statements[0].cst, 'target_el')!;
		const key = `${structureCase.sqlMode ?? ''} ${structureCase.expression.replace(/[()\s]/g, '')}`;
		const group = groups.get(key) ?? [];
		group.push({ printed: [...printed][0], grouping: groupingOf(source, item), expression: structureCase.expression });
		groups.set(key, group);
	}
	let pairs = 0;
	for (const group of groups.values()) {
		for (const left of group) {
			for (const right of group) {
				if (left === right) continue;
				pairs++;
				assert.equal(
					left.grouping === right.grouping,
					left.printed === right.printed,
					`${left.expression} and ${right.expression}: ${left.grouping} and ${right.grouping}`,
				);
			}
		}
	}
	assert.ok(pairs > 100);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) printComparison(process.argv[2], readEntries, differencesPath);
