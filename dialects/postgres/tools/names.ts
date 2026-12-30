// Measures the false alarms of the name problems against the regression scripts of Postgres.
//
// Each script runs in a fresh PGlite after the statements of test_setup.sql that the corpus holds.
// The statements run one by one, in order. Two checks use the result:
// - Live: each statement alone, with the schema of the database right before it.
// - Text: the whole script in one document, with the schema of the database before the script.
//   This is what an editor sees: the text defines tables that the database does not have yet.
// A problem of a statement that Postgres runs without an error is a false alarm.
//
// Usage: node dialects/postgres/tools/names.ts [file name filter]
//        node dialects/postgres/tools/names.ts --measure
// Each script runs in its own process, because a crash of PGlite ends the process.
// The second form measures the time of nameProblems on the first 300 and 5,000 corpus statements.

import { PGlite } from '@electric-sql/pglite';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import corpus from '../../../tests/postgres/conformance/corpus.json' with { type: 'json' };
import { createDocument, type NameProblem, type SchemaDescription, type SchemaRelation } from '../src/index.ts';

interface Entry {
	readonly file: string;
	readonly line: number;
	readonly sql: string;
}

const entries = corpus as Entry[];
const filter = process.argv[2];
const byFile = new Map<string, Entry[]>();
for (const entry of entries) {
	const list = byFile.get(entry.file) ?? [];
	list.push(entry);
	byFile.set(entry.file, list);
}
const setup = byFile.get('test_setup') ?? [];
byFile.delete('test_setup');

// Statements that wait, end the session, or need files and libraries that PGlite does not have.
const skipped =
	/pg_sleep|pg_terminate_backend|pg_cancel_backend|lo_import|lo_export|\bcopy\b[\s\S]*\bfrom\s+stdin|\\\\/i;

const relationKinds: Record<string, SchemaRelation['kind']> = {
	r: 'table',
	p: 'table',
	v: 'view',
	m: 'materialized view',
	f: 'foreign table',
	S: 'sequence',
};

async function describe(db: PGlite): Promise<SchemaDescription> {
	const filter = `n.nspname not like 'pg\\_toast%'`;
	const relations = await db.query<{ schema: string; name: string; kind: string }>(
		`select n.nspname as schema, c.relname as name, c.relkind as kind from pg_class c join pg_namespace n on n.oid = c.relnamespace where ${filter} and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')`,
	);
	const columns = await db.query<{ schema: string; relation: string; name: string }>(
		`select n.nspname as schema, c.relname as relation, a.attname as name from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace where ${filter} and c.relkind in ('r', 'p', 'v', 'm', 'f') and a.attnum > 0 and not a.attisdropped order by 1, 2, a.attnum`,
	);
	const functions = await db.query<{ schema: string; name: string }>(
		`select distinct n.nspname as schema, p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace`,
	);
	const namespaces = await db.query<{ name: string }>(`select n.nspname as name from pg_namespace n where ${filter}`);
	const searchPath = await db.query<{ schemas: string[] }>('select current_schemas(true) as schemas');
	const schemas = new Map(
		namespaces.rows.map((
			row,
		) => [row.name, { name: row.name, relations: [] as SchemaRelation[], functions: [] as { name: string }[] }]),
	);
	const byKey = new Map<string, { name: string; kind: SchemaRelation['kind']; columns: { name: string }[] }>();
	for (const row of relations.rows) {
		const relation = { name: row.name, kind: relationKinds[row.kind], columns: [] as { name: string }[] };
		byKey.set(`${row.schema}.${row.name}`, relation);
		schemas.get(row.schema)?.relations.push(relation);
	}
	for (const row of columns.rows) byKey.get(`${row.schema}.${row.relation}`)?.columns.push({ name: row.name });
	for (const row of functions.rows) schemas.get(row.schema)?.functions.push({ name: row.name });
	return { schemas: [...schemas.values()], searchPath: searchPath.rows[0].schemas };
}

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

function median(values: number[]): number {
	return [...values].sort((left, right) => left - right)[Math.floor(values.length / 2)];
}

function timed(action: () => unknown): number {
	const start = performance.now();
	action();
	return performance.now() - start;
}

if (filter === '--measure') {
	const db = await start();
	const schema = await describe(db);
	await db.close();
	const statements = entries.map((entry) => entry.sql);
	for (const count of [300, 5000]) {
		const text = `${statements.slice(0, count).join(';\n')};\n`;
		const results: Record<string, number[]> = { cold: [], warm: [], query: [], definition: [], schema: [] };
		for (let run = 0; run < 5; run++) {
			const document = createDocument(text, { schema });
			results.cold.push(timed(() => document.nameProblems()));
			const warm = createDocument(text, { schema });
			void warm.knowledge;
			results.warm.push(timed(() => warm.nameProblems()));
			// A space after the first word of a query in the middle.
			const middle = document.statements.slice(count / 2).find((statement) =>
				/^select\b/i.test(text.slice(statement.start, statement.end))
			) ?? document.statements[count / 2];
			const point = middle.start + 6;
			document.update(`${text.slice(0, point)}${' '.repeat(run + 1)}${text.slice(point)}`);
			results.query.push(timed(() =>
				document.nameProblems()
			));
			const end = document.statements[count / 2].terminator?.end ?? document.source.length;
			document.update(
				`${document.source.slice(0, end)}\ncreate table measure_${run} (a int);${document.source.slice(end)}`,
			);
			results.definition.push(timed(() => document.nameProblems()));
			document.setSchema({ ...schema });
			results.schema.push(timed(() => document.nameProblems()));
		}
		const problems = createDocument(text, { schema }).nameProblems().length;
		const line = (name: string, values: number[]) =>
			console.log(`${count} statements, ${name}: ${median(values).toFixed(1)} ms`);
		console.log(`${count} statements: ${problems} problems`);
		line('first call, with the ASTs still to build', results.cold);
		line('first call, after the ASTs of the knowledge', results.warm);
		line('after one character in a query', results.query);
		line('after a pasted CREATE TABLE, which changes the definitions', results.definition);
		line('after setSchema', results.schema);
	}
	process.exit(0);
}

interface Totals {
	files: number;
	statements: number;
	accepted: number;
	rejectedByName: number;
	liveMisses: number;
	liveProblems: number;
	liveFalseAlarms: string[];
	liveMatched: number;
	liveDifferent: string[];
	textProblems: number;
	textFalseAlarms: string[];
	textStatementsChecked: number;
}

const totals: Totals = {
	files: 0,
	statements: 0,
	accepted: 0,
	rejectedByName: 0,
	liveMisses: 0,
	liveProblems: 0,
	liveFalseAlarms: [],
	liveMatched: 0,
	liveDifferent: [],
	textProblems: 0,
	textFalseAlarms: [],
	textStatementsChecked: 0,
};

function describeProblem(problem: NameProblem): string {
	return `${problem.code} ${problem.message}`;
}

const childFile = process.argv[2] === '--file' ? process.argv[3] : undefined;

if (childFile === undefined) {
	const files = [...byFile.keys()].filter((file) => filter === undefined || file.includes(filter));
	const crashed: string[] = [];
	let next = 0;
	const worker = async (): Promise<void> => {
		while (next < files.length) {
			const file = files[next++];
			const output = await new Promise<string | null>((resolve) => {
				execFile(process.execPath, [fileURLToPath(import.meta.url), '--file', file], {
					maxBuffer: 1 << 28,
					timeout: 300_000,
				}, (error, stdout) => resolve(error === null ? stdout : null));
			});
			if (output === null) {
				crashed.push(file);
				continue;
			}
			const part = JSON.parse(output) as Totals;
			for (const key of Object.keys(totals) as (keyof Totals)[]) {
				const value = part[key];
				if (Array.isArray(value)) (totals[key] as string[]).push(...value);
				else (totals[key] as number) += value as number;
			}
			process.stderr.write(
				`${file}: live false alarms ${totals.liveFalseAlarms.length}, text false alarms ${totals.textFalseAlarms.length}\n`,
			);
		}
	};
	await Promise.all(Array.from({ length: 6 }, worker));
	const rate = (count: number, total: number): string =>
		`${count} of ${total} (${total === 0 ? 0 : ((100 * count) / total).toFixed(3)}%)`;
	console.log(
		`Files: ${totals.files}. Crashed or stopped after 5 minutes: ${crashed.length} (${
			crashed.join(', ')
		}). Statements run: ${totals.statements}. Accepted: ${totals.accepted}. Rejected for a name: ${totals.rejectedByName}, with no problem: ${totals.liveMisses}.`,
	);
	console.log(
		`Live: ${totals.liveProblems} problems. False alarms: ${
			rate(totals.liveFalseAlarms.length, totals.accepted)
		} accepted statements. Same message as Postgres: ${totals.liveMatched}. Different message: ${totals.liveDifferent.length}.`,
	);
	console.log(
		`Text: ${totals.textProblems} problems. False alarms: ${
			rate(totals.textFalseAlarms.length, totals.textStatementsChecked)
		} accepted statements.`,
	);
	for (const line of totals.liveFalseAlarms) console.log(`live false alarm: ${line}`);
	for (const line of totals.liveDifferent) console.log(`live different: ${line}`);
	for (const line of totals.textFalseAlarms) console.log(`text false alarm: ${line}`);
	process.exit(0);
}

for (const [file, list] of byFile) {
	if (file !== childFile) continue;
	totals.files++;
	let db = await start();
	const initialSchema = await describe(db);
	let schema = initialSchema;
	let isSchemaStale = false;
	const outcomes: ('accepted' | 'rejected' | 'skipped')[] = [];
	for (const entry of list) {
		if (skipped.test(entry.sql)) {
			outcomes.push('skipped');
			continue;
		}
		totals.statements++;
		let problems = createDocument(entry.sql, { schema }).nameProblems();
		if (problems.length > 0 && isSchemaStale) {
			try {
				schema = await describe(db);
				isSchemaStale = false;
				problems = createDocument(entry.sql, { schema }).nameProblems();
			} catch {
				// The catalog cannot be read, for example in a failed transaction, so the problems of the statement are not compared.
				problems = [];
			}
		}
		totals.liveProblems += problems.length;
		let error: { code?: string; message: string; position?: string } | null = null;
		try {
			await db.exec(entry.sql);
		} catch (caught) {
			error = caught as { code?: string; message: string; position?: string };
		}
		// SELECT INTO and functions can change the catalog too.
		isSchemaStale = true;
		if (error === null) {
			totals.accepted++;
			outcomes.push('accepted');
			for (const problem of problems) {
				totals.liveFalseAlarms.push(`${file}:${entry.line}: ${describeProblem(problem)}: ${entry.sql.slice(0, 160)}`);
			}
			continue;
		}
		outcomes.push('rejected');
		if (['42703', '42702', '42P01', '42P09'].includes(error.code ?? '')) {
			totals.rejectedByName++;
			if (problems.length === 0) totals.liveMisses++;
			const position = error.position === undefined ? null : Number(error.position) - 1;
			const same = problems.find((
				problem,
			) => (position === null ? problem.message === error.message : problem.start === position));
			if (same !== undefined) {
				if (same.message === error.message) totals.liveMatched++;
				else totals.liveDifferent.push(`${file}:${entry.line}: Postgres ${error.message}, we ${same.message}`);
			}
		}
		if (error.code === '57P01' || error.code === '08006' || /terminat|crash/i.test(error.message)) {
			await db.close().catch(() => undefined);
			db = await start();
			isSchemaStale = true;
		}
	}
	await db.close().catch(() => undefined);
	// The whole script as one text, with the schema before the script.
	let text = '';
	const starts: number[] = [];
	for (const entry of list) {
		starts.push(text.length);
		text += `${entry.sql};\n`;
	}
	const problems = createDocument(text, { schema: initialSchema }).nameProblems();
	totals.textProblems += problems.length;
	for (const problem of problems) {
		let index = starts.length - 1;
		while (index > 0 && starts[index] > problem.start) index--;
		if (outcomes[index] === 'accepted') {
			totals.textFalseAlarms.push(
				`${file}:${list[index].line}: ${describeProblem(problem)}: ${list[index].sql.slice(0, 160)}`,
			);
		}
	}
	totals.textStatementsChecked += outcomes.filter((outcome) => outcome === 'accepted').length;
}

console.log(JSON.stringify(totals));
