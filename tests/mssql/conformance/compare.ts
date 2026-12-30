// Compares the answers of the parser with the answers of the judges.
//
// Usage: node tests/mssql/conformance/compare.ts [corpus.json corpus-oracle.json [differences.json [server-oracle.json]]]
// The default is the full set that port.ts writes to ~/.cache/open-grammar-mssql-tests, with the answers of ScriptDOM. The
// answers of the server are optional; server-oracle.ts writes them for the full set, with null for a text not asked.
// The tool prints the differences by the leading words of the text and writes them to the given file.

import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type MssqlOptions, parse, type ParseResult } from '../../../dialects/mssql/src/index.ts';

export interface Entry {
	readonly source: string;
	readonly file: string;
	readonly line: number;
	readonly sql: string;
}

interface Statement {
	readonly type: string;
	readonly start: number;
	readonly end: number;
}
interface Batch {
	readonly start: number;
	readonly end: number;
	readonly statements: readonly Statement[];
}
interface ScriptDomError {
	readonly number: number;
	readonly message: string;
	readonly offset: number;
	readonly line: number;
	readonly column: number;
}
export type ScriptDomAnswer = { readonly accepted: true; readonly batches: readonly Batch[] } | {
	readonly accepted: false;
	readonly errors: readonly ScriptDomError[];
};
export interface OracleEntry {
	readonly answer: ScriptDomAnswer;
	readonly quotedIdentifierOff?: ScriptDomAnswer;
}
/** `true`, the errors as `[number, line]`, or `"skipped"`. */
export type ServerVerdict = true | readonly (readonly [number, number])[] | 'skipped';
export interface ServerEntry {
	readonly parseonly: ServerVerdict;
	readonly noexec: ServerVerdict;
	readonly parseonlyOff?: ServerVerdict;
}

/**
 * The errors of the server that depend on names or on the state of the server, and not on the text: an undeclared
 * variable (137, 1087), an unknown built-in function (195), a database that does not exist (911), an unknown collation
 * (448), BREAK or CONTINUE outside of a loop (135, 136), and Full-Text Search that is not installed (7609).
 */
const stateErrors: ReadonlySet<number> = new Set([135, 136, 137, 195, 448, 911, 1087, 7609]);

/**
 * What the deciding judge says about a text. The server decides the syntax of SQL Server, and ScriptDOM the syntax of
 * Azure SQL, which the server rejects. So where ScriptDOM accepts a text and the server rejects it with a syntax
 * error, both answers count: the acceptance of ScriptDOM, and the error of the server with its number and line.
 */
export interface Verdict {
	readonly isAccepted: boolean;
	/** The error of the server that also counts, for a text that ScriptDOM accepts. */
	readonly serverError?: readonly [number, number];
	/** The offset of the first error of ScriptDOM, for a rejected text. */
	readonly offset?: number;
	/** The line of the first error of the server, for a text that only the server rejects. */
	readonly line?: number;
	/** The statements of ScriptDOM, for a text that ScriptDOM accepts. */
	readonly batches?: readonly Batch[];
}

export function verdictOf(scriptDom: ScriptDomAnswer, server: ServerVerdict | undefined): Verdict {
	const batches = scriptDom.accepted ? scriptDom.batches : undefined;
	if (server === undefined || server === 'skipped') {
		return scriptDom.accepted
			? { isAccepted: true, batches }
			: { isAccepted: false, offset: scriptDom.errors[0].offset };
	}
	if (server === true) return { isAccepted: true, batches };
	const first = server[0];
	if (stateErrors.has(first[0])) {
		return scriptDom.accepted
			? { isAccepted: true, batches }
			: { isAccepted: false, offset: scriptDom.errors[0].offset };
	}
	if (scriptDom.accepted) return { isAccepted: true, serverError: first, batches };
	return { isAccepted: false, offset: scriptDom.errors[0].offset, line: first[1] };
}

export type DifferenceKind =
	| 'accepted by the judge only'
	| 'accepted by the parser only'
	| 'other error position'
	| 'other statement ranges';

export interface Difference {
	readonly sql: string;
	readonly quotedIdentifier?: false;
	readonly kind: DifferenceKind;
	/** The offset of the error of the parser, or the ranges of the parser and of the judge. */
	readonly parser?: number | string;
	readonly judge?: number | string;
}

/** The line of an offset, from 1. */
function lineOf(sql: string, offset: number): number {
	let line = 1;
	for (let index = 0; index < offset && index < sql.length; index++) if (sql.charCodeAt(index) === 10) line++;
	return line;
}

/** The batches and statements of the parser as text, `[start,end) ...` for each batch, with the `;` after a statement. */
function rangesOf(result: ParseResult): string {
	const batches: string[][] = [[]];
	let last: { start: number; end: number } | undefined;
	for (const statement of result.statements) {
		const kind = statement.cst.children[0]?.type === 'node' ? statement.cst.children[0].kind : '';
		if (
			kind === 'batch_statement' && statement.cst.children[0].type === 'node'
			&& statement.cst.children[0].children[0]?.type === 'node'
			&& statement.cst.children[0].children[0].kind === 'go_command'
		) {
			batches.push([]);
			last = undefined;
			continue;
		}
		const end = statement.terminator?.end ?? statement.end;
		if (statement.start === statement.end) {
			if (last !== undefined && statement.terminator !== undefined) {
				last.end = statement.terminator.end;
				batches[batches.length - 1][batches[batches.length - 1].length - 1] = `${last.start}-${last.end}`;
			}
			continue;
		}
		last = { start: statement.start, end };
		batches[batches.length - 1].push(`${last.start}-${last.end}`);
	}
	return batches
		.filter((batch) => batch.length > 0)
		.map((batch) => batch.join(' '))
		.join(' | ');
}

function judgeRanges(batches: readonly Batch[]): string {
	return batches
		.filter((batch) => batch.statements.length > 0)
		.map((batch) => batch.statements.map((statement) => `${statement.start}-${statement.end}`).join(' '))
		.join(' | ');
}

export function compareText(sql: string, verdict: Verdict, options: MssqlOptions): Difference | null {
	const result = parse(sql, options);
	const setting = options.quotedIdentifier === false ? { quotedIdentifier: false as const } : {};
	const error = result.errors[0];
	if (verdict.isAccepted && error === undefined) {
		if (verdict.batches === undefined) return null;
		const ours = rangesOf(result);
		const theirs = judgeRanges(verdict.batches ?? []);
		return ours === theirs ? null : { sql, ...setting, kind: 'other statement ranges', parser: ours, judge: theirs };
	}
	if (verdict.isAccepted) {
		const serverError = verdict.serverError;
		if (
			serverError !== undefined && error.code === String(serverError[0]) && lineOf(sql, error.start) === serverError[1]
		) return null;
		return { sql, ...setting, kind: 'accepted by the judge only', parser: error.start };
	}
	if (error === undefined) return { sql, ...setting, kind: 'accepted by the parser only', judge: verdict.offset };
	if (verdict.offset !== undefined && verdict.offset !== error.start) {
		return { sql, ...setting, kind: 'other error position', parser: error.start, judge: verdict.offset };
	}
	return null;
}

/** The differences of one text: with quoted identifiers on, and off where the answer of the judge depends on the setting. */
export function compareEntry(entry: Entry, oracle: OracleEntry, server?: ServerEntry): Difference[] {
	const differences: Difference[] = [];
	const on = compareText(entry.sql, verdictOf(oracle.answer, server?.parseonly), {});
	if (on !== null) differences.push(on);
	if (oracle.quotedIdentifierOff !== undefined) {
		const off = compareText(entry.sql, verdictOf(oracle.quotedIdentifierOff, server?.parseonlyOff), {
			quotedIdentifier: false,
		});
		if (off !== null) differences.push(off);
	}
	return differences;
}

export function readJson<T>(path: string): T {
	return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function leadingWords(sql: string): string {
	const text = sql.replace(/^(\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)*/, '');
	const match = /^[A-Za-z_@]+(\s+[A-Za-z_]+)?/.exec(text);
	return match === null ? text.slice(0, 1) : match[0].toUpperCase().replace(/\s+/g, ' ');
}

async function main() {
	const directory = join(homedir(), '.cache', 'open-grammar-mssql-tests');
	const [
		corpusPath = join(directory, 'corpus-full.json'),
		oraclePath = join(directory, 'corpus-full-oracle.json'),
		outputPath,
		serverPath,
	] = process.argv.slice(2);
	const entries = readJson<Entry[]>(corpusPath);
	const answers = readJson<OracleEntry[]>(oraclePath);
	const servers = serverPath === undefined ? undefined : readJson<ServerEntry[]>(serverPath);
	const started = performance.now();
	const differences: Difference[] = [];
	for (let index = 0; index < entries.length; index++) {
		differences.push(...compareEntry(entries[index], answers[index], servers?.[index] ?? undefined));
	}
	const seconds = (performance.now() - started) / 1000;
	const accepted = answers.filter((answer) => answer.answer.accepted).length;
	const groups = new Map<string, Difference[]>();
	for (const difference of differences) {
		const key = `${difference.kind}: ${leadingWords(difference.sql)}`;
		groups.set(key, [...(groups.get(key) ?? []), difference]);
	}
	for (
		const [key, items] of [...groups].sort((left, right) => right[1].length - left[1].length).slice(
			0,
			Number(process.env.GROUPS ?? 60),
		)
	) {
		console.log(`${items.length}\t${key}`);
		for (const item of items.slice(0, 2)) {
			console.log(
				`\t\t${item.sql.slice(0, 200).replace(/\s+/g, ' ')}${item.parser !== undefined ? ` @${item.parser}` : ''}${
					item.judge !== undefined ? ` judge @${item.judge}` : ''
				}`,
			);
		}
	}
	const byKind = new Map<string, number>();
	for (const difference of differences) byKind.set(difference.kind, (byKind.get(difference.kind) ?? 0) + 1);
	console.log(
		`${entries.length} texts, ${accepted} accepted by ScriptDOM, ${seconds.toFixed(1)} s.`,
		Object.fromEntries(byKind),
	);
	if (outputPath !== undefined) writeFileSync(outputPath, JSON.stringify(differences, null, '\t'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
