// Measures the document instance and the pure functions on texts of corpus statements.
//
// node --expose-gc tools/measure-document.ts [--baseline <dir>] [--dialect sqlite|libsql|mysql]
//
// With --dialect sqlite or libsql, it measures the document of that dialect on the statements of the SQLite corpus that SQLite accepts, without
// the pure functions, which SQLite does not have. With --dialect mysql, it measures the document of MySQL on the ported statements
// that MySQL 9.7.4 accepts with the default sql_mode, also without the pure functions. With --baseline, the pure functions come from another copy of the repository in which
// `src/postgres/index.ts` exports `parse` and `highlightTokens`, and `src/postgres/completion/index.ts`
// exports `suggest`, for example a `git archive` export of an older commit.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { ParseResult } from '../shared/parser/types.ts';
import { createDocument as createPostgresDocument } from '../dialects/postgres/src/document.ts';
import type { SqlDocument as SharedSqlDocument } from '../shared/document/sql-document.ts';
import { createDocument as createMysqlDocument } from '../dialects/mysql/src/document.ts';
import { createDocument as createSqliteDocument } from '../dialects/sqlite/src/document.ts';
import { createDocument as createLibsqlDocument } from '../dialects/libsql/src/document.ts';

const repositoryDir = resolve(fileURLToPath(import.meta.url), '..', '..');
const dialectName = process.argv.includes('--dialect') ? process.argv[process.argv.indexOf('--dialect') + 1] : 'postgres';
const isSqlite = dialectName === 'sqlite' || dialectName === 'libsql';
const isMysql = dialectName === 'mysql';
/** True for a dialect without the pure functions of Postgres. */
const isDocumentOnly = isSqlite || isMysql;
type SqlDocument = Pick<SharedSqlDocument, 'source' | 'statements' | 'update' | 'suggest' | 'highlight' | 'ast'>;
const createDocument: (source: string) => SqlDocument = dialectName === 'libsql' ? createLibsqlDocument : isSqlite ? createSqliteDocument : isMysql ? createMysqlDocument : createPostgresDocument;
const mysqlStatements = (): string[] => {
	const directory = join(repositoryDir, 'tests', 'mysql', 'conformance');
	const ported = JSON.parse(readFileSync(join(directory, 'ported.json'), 'utf8')) as { sql: string; sqlMode?: string }[];
	const answers = JSON.parse(readFileSync(join(directory, 'ported-oracle.json'), 'utf8')) as Record<string, { accepted: boolean }>[];
	return ported.filter((entry, index) => entry.sqlMode === undefined && answers[index]['9.7.4']?.accepted === true).map((entry) => entry.sql);
};
const statements = isMysql
	? mysqlStatements()
	: isSqlite
	? Object.values(JSON.parse(readFileSync(join(repositoryDir, 'tests', 'sqlite', 'conformance', 'corpus.json'), 'utf8')) as Record<string, [number, string, true | string][]>)
			.flat()
			.filter(([, , answer]) => answer === true)
			.map(([, sql]) => sql)
	: (JSON.parse(readFileSync(join(repositoryDir, 'tests', 'postgres', 'conformance', 'corpus.json'), 'utf8')) as { sql: string }[]).map((item) => item.sql);

function textOf(count: number, first = 0): string {
	return `${statements.slice(first, first + count).join(';\n')};\n`;
}

const argumentList = process.argv.slice(2);
const coldIndex = argumentList.indexOf('--cold');
if (coldIndex >= 0) {
	// One createDocument in a fresh process: the time includes the compilation of the code.
	const source = textOf(Number(argumentList[coldIndex + 1]));
	const start = performance.now();
	createDocument(source);
	console.log((performance.now() - start).toFixed(2));
	process.exit(0);
}

interface PureFunctions {
	parse(source: string): ParseResult;
	highlightTokens(result: ParseResult): unknown;
	suggest(source: string, offset: number): unknown;
}

async function loadPure(): Promise<PureFunctions> {
	const baselineIndex = argumentList.indexOf('--baseline');
	if (baselineIndex >= 0) {
		const root = resolve(argumentList[baselineIndex + 1]);
		const postgres = (await import(pathToFileURL(join(root, 'src', 'postgres', 'index.ts')).href)) as PureFunctions;
		const completion = (await import(pathToFileURL(join(root, 'src', 'postgres', 'completion', 'index.ts')).href)) as PureFunctions;
		return { parse: postgres.parse, highlightTokens: postgres.highlightTokens, suggest: completion.suggest };
	}
	const { parse } = await import('../dialects/postgres/src/dialect.ts');
	const { highlightTokens } = await import('../dialects/postgres/src/highlight.ts');
	const { createDocument } = await import('../dialects/postgres/src/document.ts');
	return { parse, highlightTokens, suggest: (source, offset) => createDocument(source).suggest(offset) };
}

const repeats = 7;

function median(values: number[]): number {
	const sorted = [...values].sort((left, right) => left - right);
	return sorted[Math.floor(sorted.length / 2)];
}

function timed(action: () => unknown): number {
	const start = performance.now();
	action();
	return performance.now() - start;
}

/** The characters of the one-character edits. Each repeat inserts another one, so that no result of an earlier repeat fits. */
const insertions = [' ', '\t', '\n', ' ', '\t', '\n', ' '];

interface Edit {
	readonly name: string;
	readonly source: (run: number) => string;
	/** The index of the changed statement in the edited text. */
	readonly statement: number;
}

/** The end of the first word of a statement. */
function wordEnd(document: SqlDocument, index: number): number {
	const statement = document.statements[index];
	const word = /^\S+/.exec(document.source.slice(statement.start, statement.end));
	return statement.start + (word === null ? 0 : word[0].length);
}

function editsOf(document: SqlDocument, count: number): Edit[] {
	const source = document.source;
	const middle = Math.floor(count / 2);
	const middlePoint = wordEnd(document, middle);
	const firstPoint = wordEnd(document, 0);
	const pastePoint = document.statements[middle].terminator?.end ?? source.length;
	return [
		{ name: 'one character in the middle', source: (run) => `${source.slice(0, middlePoint)}${insertions[run]}${source.slice(middlePoint)}`, statement: middle },
		{ name: 'one character in the first statement', source: (run) => `${source.slice(0, firstPoint)}${insertions[run]}${source.slice(firstPoint)}`, statement: 0 },
		{ name: 'paste of 50 statements', source: (run) => `${source.slice(0, pastePoint)}\n${textOf(50, count + run * 50)}${source.slice(pastePoint)}`, statement: middle + 1 },
	];
}

/**
 * The two offsets of the suggestions, read from the edited text: the end of the first word of the changed statement,
 * and an empty position after the first word of the statement after it.
 */
function offsetsOf(source: string, statement: number): [number, number] {
	const document = createDocument(source);
	return [wordEnd(document, statement), wordEnd(document, statement + 1) + 1];
}

function format(value: number): string {
	return value < 10 ? value.toFixed(2) : value.toFixed(1);
}

const pure = await loadPure();
const gc = (globalThis as { gc?: () => void }).gc;

for (const count of [300, 5000]) {
	const source = textOf(count);
	console.log(`\n${count} statements, ${source.length} characters`);
	const cold = execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--cold', String(count), ...(isDocumentOnly ? ['--dialect', dialectName] : [])], { encoding: 'utf8' }).trim();
	console.log(`createDocument, cold process: ${cold} ms`);
	const createTimes: number[] = [];
	const firstSuggestTimes: number[] = [];
	for (let run = 0; run < repeats; run++) {
		let document: SqlDocument | undefined;
		createTimes.push(timed(() => (document = createDocument(source))));
		firstSuggestTimes.push(timed(() => document?.suggest(source.length)));
	}
	console.log(`createDocument, warm process: ${format(median(createTimes))} ms`);
	console.log(`suggest on a new instance, which reads the knowledge of all statements: ${format(median(firstSuggestTimes))} ms`);

	const reference = createDocument(source);
	for (const edit of editsOf(reference, count)) {
		const rows: Record<string, number[]> = { update: [], 'suggest, first call': [], 'suggest, second call': [], highlight: [] };
		const pureRows: Record<string, number[]> = { parse: [], highlightTokens: [], 'suggest, first call': [], 'suggest, second call': [] };
		for (let run = 0; run < repeats; run++) {
			// An editor has asked for suggestions and highlighting before the edit, so the caches are filled.
			const edited = edit.source(run);
			const offsets = offsetsOf(edited, edit.statement);
			const document = createDocument(source);
			document.suggest(source.length);
			document.highlight();
			rows.update.push(timed(() => document.update(edited)));
			rows['suggest, first call'].push(timed(() => document.suggest(offsets[0])));
			rows['suggest, second call'].push(timed(() => document.suggest(offsets[1])));
			rows.highlight.push(timed(() => document.highlight()));

			if (isDocumentOnly) continue;
			let result: ParseResult | undefined;
			pureRows.parse.push(timed(() => (result = pure.parse(edited))));
			pureRows.highlightTokens.push(timed(() => pure.highlightTokens(result as ParseResult)));
			pureRows['suggest, first call'].push(timed(() => pure.suggest(edited, offsets[0])));
			pureRows['suggest, second call'].push(timed(() => pure.suggest(edited, offsets[1])));
		}
		const line = (values: Record<string, number[]>): string =>
			Object.entries(values)
				.map(([name, times]) => `${name} ${format(median(times))}`)
				.join(', ');
		console.log(`${edit.name}: instance: ${line(rows)} ms`);
		if (!isDocumentOnly) console.log(`${edit.name}: pure: ${line(pureRows)} ms`);
	}
}

if (gc !== undefined) {
	const source = textOf(5000);
	gc();
	const before = process.memoryUsage().heapUsed;
	const document = createDocument(source);
	gc();
	const afterCreate = process.memoryUsage().heapUsed;
	document.suggest(source.length);
	document.highlight();
	for (const statement of document.statements) {
		try {
			document.ast(statement);
		} catch {
			// A statement without an AST adds nothing.
		}
	}
	gc();
	const afterAll = process.memoryUsage().heapUsed;
	const megabytes = (bytes: number): string => (bytes / 1024 / 1024).toFixed(1);
	console.log(`\nRetained heap for 5000 statements: ${megabytes(afterCreate - before)} MB after createDocument, ${megabytes(afterAll - before)} MB with the knowledge, the highlighting and all ASTs`);
	console.log(`The source text is ${megabytes(source.length * 2)} MB as UTF-16. Statements: ${document.statements.length}.`);
} else {
	console.log('\nRun with --expose-gc for the memory numbers.');
}
