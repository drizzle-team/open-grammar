// Compares the type analysis with Postgres on the regression scripts of Postgres.
//
// Each script runs in a fresh PGlite after the statements of test_setup.sql that the corpus holds, one statement after the
// other. For each query and each write, Postgres describes the statement and the analysis reads it with the schema of the
// database right before it. The rows of the statement show NULL in the columns that the analysis says are never NULL.
//
// Usage: bun dialects/postgres/tools/types.ts [regular expression for the file names]
// Each script runs in its own process, because a crash of PGlite ends the process.

import { PGlite } from '@electric-sql/pglite';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import corpus from '../../../tests/postgres/conformance/corpus.json' with { type: 'json' };
import { describeDatabase, readTypeNames } from '../../../tests/postgres/database-schema.ts';
import { AstBuildError, createDocument } from '../src/index.ts';
import { analyzeTypes, type PostgresType, type TypeAnalysis } from '../src/types/index.ts';

interface Entry {
	readonly file: string;
	readonly line: number;
	readonly sql: string;
}

const byFile = new Map<string, Entry[]>();
for (const entry of corpus as Entry[]) {
	const list = byFile.get(entry.file) ?? [];
	list.push(entry);
	byFile.set(entry.file, list);
}
const setup = byFile.get('test_setup') ?? [];
byFile.delete('test_setup');

// Statements that wait, end the session, or need files and libraries that PGlite does not have. COPY waits in PGlite.
const skipped = /pg_sleep|pg_terminate_backend|pg_cancel_backend|lo_import|lo_export|^\s*copy\b|\\\\/i;

const analyzed = new Set(['select', 'values', 'setOperation', 'insert', 'update', 'delete', 'merge']);

const counts = {
	accepted: 0,
	rejected: 0,
	columns: 0,
	unknownColumns: 0,
	parameters: 0,
	unknownParameters: 0,
	neverNullColumns: 0,
	sameError: 0,
};
const lists = {
	falseAlarm: [] as string[],
	wrongColumn: [] as string[],
	wrongParameter: [] as string[],
	wrongNull: [] as string[],
	differentError: [] as string[],
	missedError: [] as string[],
	crash: [] as string[],
};
type Totals = { counts: typeof counts; lists: typeof lists };

async function start(): Promise<PGlite> {
	const db = await PGlite.create();
	for (const entry of setup) {
		if (skipped.test(entry.sql)) continue;
		try {
			await db.exec(entry.sql);
		} catch {
			// test_setup also loads files and libraries that PGlite does not have.
		}
	}
	return db;
}

/** The AST of one statement, or null for a text without one. The analysis of Postgres refuses some statements that have no AST. */
function astOf(sql: string) {
	const document = createDocument(sql);
	if (document.errors.length > 0 || document.statements.length !== 1) return null;
	try {
		return document.ast(0);
	} catch (error) {
		if (error instanceof AstBuildError) return null;
		throw error;
	}
}

function fullName(type: PostgresType | null): string | null {
	return type === null ? null : `${type.schema}.${type.name}`;
}

/** The description of a result gives the type under a domain. */
function sentName(type: PostgresType | null): string | null {
	let current = type;
	while (current !== null && current.baseType !== null) current = current.baseType;
	return fullName(current);
}

type DatabaseError = { readonly code?: string; readonly message: string; readonly position?: string };

async function runFile(file: string): Promise<void> {
	let db = await start();
	let schema = await describeDatabase(db);
	let typeNames = await readTypeNames(db);
	let isStale = false;
	for (const entry of byFile.get(file) ?? []) {
		const { sql } = entry;
		if (skipped.test(sql)) continue;
		const place = (text: string): string => `${file}:${entry.line}: ${text}: ${sql.slice(0, 300).replace(/\s+/g, ' ')}`;
		const ast = astOf(sql);
		let analysis: TypeAnalysis | null = null;
		if (ast !== null && analyzed.has(ast.kind)) {
			try {
				if (isStale) {
					schema = await describeDatabase(db);
					typeNames = await readTypeNames(db);
					isStale = false;
				}
				let error: DatabaseError | null = null;
				let described: Awaited<ReturnType<PGlite['describeQuery']>> | null = null;
				try {
					described = await db.describeQuery(sql);
				} catch (caught) {
					error = caught as DatabaseError;
				}
				if (error?.code !== '25P02') {
					try {
						analysis = analyzeTypes(ast, { schema });
					} catch (caught) {
						lists.crash.push(place((caught as Error).stack?.split('\n').slice(0, 3).join(' ') ?? 'error'));
					}
				}
				const problems = (analysis?.problems ?? []).filter((problem) => problem.code !== '23502');
				if (analysis !== null && described !== null) {
					counts.accepted++;
					for (const { code, message } of problems) lists.falseAlarm.push(place(`${code} ${message}`));
					described.queryParams.forEach(({ dataTypeID }, index) => {
						const own = analysis?.parameters.find((parameter) => parameter.number === index + 1);
						counts.parameters++;
						const name = fullName(own?.type ?? null);
						if (name === null) counts.unknownParameters++;
						else if (name !== typeNames.get(dataTypeID)) {
							lists.wrongParameter.push(place(`$${index + 1} is ${typeNames.get(dataTypeID)}, we ${name}`));
						}
					});
					const { isComplete } = analysis;
					// SELECT INTO sends no rows.
					const columns = ast.kind === 'select' && ast.into !== null ? [] : analysis.columns;
					counts.columns += described.resultFields.length;
					if (!isComplete) counts.unknownColumns += described.resultFields.length;
					else if (columns.length !== described.resultFields.length) {
						lists.wrongColumn.push(place(`${described.resultFields.length} columns, we ${columns.length}`));
					} else {
						described.resultFields.forEach((field, index) => {
							const name = sentName(columns[index].type);
							if (name === null) counts.unknownColumns++;
							const expected = typeNames.get(field.dataTypeID);
							if ((name !== null && name !== expected) || columns[index].name !== field.name) {
								lists.wrongColumn.push(place(`${field.name} ${expected}, we ${columns[index].name} ${name}`));
							}
						});
					}
				} else if (analysis !== null && error !== null) {
					counts.rejected++;
					const start = error.position === undefined ? null : Number(error.position) - 1;
					const { code, message } = error;
					const near = problems.find((problem) => problem.start === start) ?? problems[0];
					const isSame = problems.some((problem) =>
						problem.message === message && problem.code === code && (start === null || problem.start === start)
					);
					if (isSame) counts.sameError++;
					else if (near !== undefined) {
						lists.differentError.push(
							place(`${error.code} ${error.message} at ${start}, we ${near.code} ${near.message} at ${near.start}`),
						);
					} else lists.missedError.push(place(`${error.code} ${error.message}`));
				}
			} catch {
				// The catalog cannot be read in a failed transaction.
			}
		}
		let error: DatabaseError | null = null;
		try {
			const results = await db.exec(sql, { rowMode: 'array' });
			const rows = (results.at(-1)?.rows ?? []) as unknown[][];
			if (analysis !== null && analysis.isComplete && results.length === 1) {
				for (const problem of analysis.problems) {
					if (problem.code === '23502' && results[0].affectedRows !== 0) {
						lists.falseAlarm.push(place(`${problem.code} ${problem.message}`));
					}
				}
				analysis.columns.forEach((column, index) => {
					// PGlite gives the JSON value `null` as null too.
					if (column.isNullable || ['json', 'jsonb'].includes(column.type?.name ?? '')) return;
					counts.neverNullColumns++;
					if (rows.some((row) => row[index] === null)) lists.wrongNull.push(place(`${column.name} is NULL`));
				});
			}
		} catch (caught) {
			error = caught as DatabaseError;
		}
		// A query can change the catalog through a function, but the scripts do this rarely.
		if (ast === null || ast.kind !== 'select' || ast.into !== null || /\b(?:set_config|_\w+\()/i.test(sql)) {
			isStale = true;
		}
		if (error !== null && (error.code === '57P01' || error.code === '08006' || /terminat|crash/i.test(error.message))) {
			await db.close().catch(() => undefined);
			db = await start();
			isStale = true;
		}
	}
	await db.close().catch(() => undefined);
}

if (process.argv[2] === '--file') {
	await runFile(process.argv[3]);
	console.log(JSON.stringify({ counts, lists } satisfies Totals));
	process.exit(0);
}

const filter = new RegExp(process.argv[2] ?? '');
const files = [...byFile.keys()].filter((file) => filter.test(file));
const stopped: string[] = [];
let next = 0;
async function worker(): Promise<void> {
	while (next < files.length) {
		const file = files[next++];
		const output = await new Promise<string | null>((resolve) => {
			execFile(process.execPath, [fileURLToPath(import.meta.url), '--file', file], {
				maxBuffer: 1 << 28,
				timeout: 60_000,
			}, (error, stdout) => resolve(error === null ? stdout : null));
		});
		if (output === null) {
			stopped.push(file);
			continue;
		}
		const part = JSON.parse(output.slice(output.lastIndexOf('{"counts"'))) as Totals;
		for (const key of Object.keys(counts) as (keyof typeof counts)[]) counts[key] += part.counts[key];
		for (const key of Object.keys(lists) as (keyof typeof lists)[]) lists[key].push(...part.lists[key]);
	}
}
await Promise.all(Array.from({ length: 6 }, worker));
for (const [name, list] of Object.entries(lists)) for (const line of list) console.log(`${name}: ${line}`);
console.log(`Files: ${files.length}. Crashed or stopped after a minute:${stopped.join(', ') || 'none'}.`);
console.log(JSON.stringify(counts));
console.log(Object.entries(lists).map(([name, list]) => `${name} ${list.length}`).join(', '));
