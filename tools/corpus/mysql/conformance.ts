// Compares the MySQL parser with the answers of the servers. The conformance test uses it on the data of
// test/conformance/mysql/, and a local run uses it on the answers of mysql-test.
//
// Usage: node tools/corpus/mysql/conformance.ts [answers.json]
// Without an argument it prints the differences of the repository data. With the answers file that
// tools/corpus/mysql/mysql-test.ts writes, it prints the counts and the differences of that run.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, tokenize, type ParseError } from '../../../src/mysql/index.ts';
import type { Answer } from './oracle.ts';
import { servers } from './servers.ts';

export const dataDir = join(import.meta.dirname, '..', '..', '..', 'test', 'conformance', 'mysql');
export const differencesPath = join(dataDir, 'differences.json');

export interface Entry {
	readonly sql: string;
	readonly sqlMode?: string;
	readonly answers: Readonly<Record<string, Answer>>;
}

export interface KnownDifference {
	readonly sql: string;
	readonly sqlMode?: string;
	readonly server: string;
	readonly ours: string;
	readonly reason: string;
}

/** The statement kinds that the MySQL grammar covers now. Other statements are skipped and counted. */
export const coveredKinds: ReadonlySet<string> = new Set(['SELECT', 'WITH', 'VALUES', 'TABLE', 'INSERT', 'REPLACE', 'UPDATE', 'DELETE']);

/**
 * Errors that depend on the server and not on the text: an unknown system variable (1193), storage engine (1286) or
 * collation (1273) depends on the build and the plugins, an unknown database (1049) on the databases that exist, and a
 * stored function (1584), a table of information_schema (1109) or of the data dictionary (3554) and a privilege (1044)
 * on the names that the server resolves.
 */
export const serverDependentCodes: ReadonlySet<number> = new Set([1044, 1049, 1193, 1273, 1286, 1584, 3554]);

function dependsOnServer(answer: Answer): boolean {
	if (answer.accepted) return false;
	return serverDependentCodes.has(answer.code) || (answer.code === 1109 && answer.message.endsWith('in information_schema'));
}

const versions = servers.map((server) => server.version);

function readJson<T>(name: string): T {
	return JSON.parse(readFileSync(join(dataDir, name), 'utf8')) as T;
}

/** The ported statements and the statements of our own, with their answers. */
export function readEntries(): Entry[] {
	const entries: Entry[] = [];
	for (const [statementsFile, answersFile] of [
		['ported.json', 'ported-oracle.json'],
		['extra.sql.json', 'extra-oracle.json'],
	]) {
		const statements = readJson<Array<{ sql: string; sqlMode?: string }>>(statementsFile);
		const answers = readJson<Array<Record<string, Answer>>>(answersFile);
		statements.forEach((statement, index) => entries.push({ sql: statement.sql, ...(statement.sqlMode === undefined ? {} : { sqlMode: statement.sqlMode }), answers: answers[index] }));
	}
	return entries;
}

/** The kind of a statement: its first keyword after opening parentheses, as the lexer reads it, or `-` for none. */
export function kindOf(sql: string, sqlMode?: string): string {
	for (const token of tokenize(sql, { sqlMode }).tokens) {
		if (token.isTrivia || token.kind === '(') continue;
		return token.tokenClass === 'keyword' ? token.kind : '-';
	}
	return '-';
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
function serverAnswer(entry: Entry): Answer {
	const answers = versions.map((version) => entry.answers[version]);
	const accepted = answers.find((answer) => answer.accepted || dependsOnServer(answer) || isParameterError(answer, entry.sql));
	return accepted === undefined ? answers[answers.length - 1] : { accepted: true };
}

function describeError(error: ParseError): string {
	return error.kind === 'check' ? `check: ${error.message}` : `${error.kind} at ${error.start}`;
}

/** The first error of the text for one version, or null. The servers read one statement, so a second one is an error at its start. */
function ourError(entry: Entry, version: string): ParseError | null {
	const result = parse(entry.sql, { sqlMode: entry.sqlMode, version });
	const statements = result.statements.filter((statement) => statement.start !== statement.end);
	if (statements.length === 0) return null;
	if (statements[0].errors.length > 0) return statements[0].errors[0];
	if (statements.length > 1) return { kind: 'syntax', message: 'more than one statement', start: statements[1].start, end: statements[1].end, statement: 1 };
	return null;
}

/** Our answer. A text with a version comment is parsed for each version, and it is accepted when one version accepts it. */
function ourAnswer(entry: Entry): ParseError | null {
	if (!entry.sql.includes('/*!')) return ourError(entry, versions[versions.length - 1]);
	let last: ParseError | null = null;
	for (const version of versions) {
		last = ourError(entry, version);
		if (last === null) return null;
	}
	return last;
}

/** Null when the parser agrees with the servers, or a difference without a reason. */
export function compare(entry: Entry): Omit<KnownDifference, 'reason'> | null {
	const server = serverAnswer(entry);
	const ours = ourAnswer(entry);
	const same =
		server.accepted
			? ours === null
			: ours !== null &&
				(server.code === 1064
					? ours.kind !== 'check' && (server.position === null || server.position === ours.start || server.position === entry.sql.replace(/[\s;]+$/, '').length && ours.start >= server.position)
					: ours.kind === 'check');
	if (same) return null;
	return { sql: entry.sql, ...(entry.sqlMode === undefined ? {} : { sqlMode: entry.sqlMode }), server: describeAnswer(server), ours: ours === null ? 'accepted' : describeError(ours) };
}

export interface Comparison {
	readonly differences: Omit<KnownDifference, 'reason'>[];
	readonly compared: number;
	readonly skipped: ReadonlyMap<string, number>;
}

export function compareAll(entries: readonly Entry[]): Comparison {
	const differences: Omit<KnownDifference, 'reason'>[] = [];
	const skipped = new Map<string, number>();
	let compared = 0;
	for (const entry of entries) {
		const kind = kindOf(entry.sql, entry.sqlMode);
		if (!coveredKinds.has(kind)) {
			skipped.set(kind, (skipped.get(kind) ?? 0) + 1);
			continue;
		}
		compared++;
		const difference = compare(entry);
		if (difference !== null) differences.push(difference);
	}
	return { differences, compared, skipped };
}

export function differenceKey(item: Omit<KnownDifference, 'reason'>): string {
	return JSON.stringify([item.sql, item.sqlMode ?? null, item.server, item.ours]);
}

function main(): void {
	const path = process.argv[2];
	const entries: Entry[] = path === undefined ? readEntries() : (JSON.parse(readFileSync(resolve(path), 'utf8')) as Entry[]);
	const { differences, compared, skipped } = compareAll(entries);
	const known = path === undefined ? new Set((JSON.parse(readFileSync(differencesPath, 'utf8')) as KnownDifference[]).map(differenceKey)) : new Set<string>();
	const fresh = differences.filter((item) => !known.has(differenceKey(item)));
	for (const item of fresh) console.log(JSON.stringify(item));
	const skippedCount = [...skipped.values()].reduce((sum, count) => sum + count, 0);
	console.log(`${compared} statements compared, ${differences.length} differ, ${fresh.length} of them not in the known differences. ${skippedCount} skipped by kind.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
