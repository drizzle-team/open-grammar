// Checks the statement summary of ClickHouse on the pinned server of tests/clickhouse/conformance/servers.ts.
//
// node dialects/clickhouse/tools/summary.ts
//
// - Two users have all the privileges of the default user, one with readonly = 1 and one with readonly = 2, and limits of
//   time, rows and memory, so that a query of the corpus ends soon.
// - Each table function of the server runs without arguments as the user with readonly = 1. The server refuses some with
//   "Cannot execute query in readonly mode" before it reads the arguments: these read files or other systems.
// - Each statement of the stored corpus and of extra.json that the summary calls a read runs as both users. A read that the
//   server refuses as a write with readonly = 2 is an error of the summary. With readonly = 1 the server also refuses the
//   table functions that need a temporary table, such as file, format and viewExplain, which read and change nothing: a read
//   that it refuses must read such a table function. The writes run as the user with readonly = 2 as a control: a
//   write that fails before the check of readonly, such as on a missing table, proves nothing, and the tool counts these.
//   KILL and BACKUP are not run, because the server runs them also with readonly.
// - A query with SETTINGS cannot raise readonly.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Answer, type Entry, optionsOf } from '../../../tests/clickhouse/conformance/compare.ts';
import { type RunningServer, startServer } from '../../../tests/clickhouse/conformance/servers.ts';
import { createDocument } from '../src/document.ts';

const repositoryDir = resolve(fileURLToPath(import.meta.url), '..', '..', '..', '..');
const conformance = join(repositoryDir, 'tests/clickhouse/conformance');
const limits =
	"max_execution_time = 5, max_rows_to_read = 100000000, max_memory_usage = 2000000000, max_result_rows = 10000, max_result_bytes = 1000000, result_overflow_mode = 'break'";
const readonlyRefusal = 'Cannot execute query in readonly mode';

function readJson<T>(name: string): T {
	return JSON.parse(readFileSync(join(conformance, name), 'utf8')) as T;
}

async function run(running: RunningServer, sql: string): Promise<string> {
	const result = await running.query(sql);
	assert.equal(result.status, 200, `${sql}: ${result.text}`);
	return result.text;
}

/** The code and the message of an answer, or `ok`. */
function outcomeOf(text: string, status: number): string {
	if (status === 200) return 'ok';
	const match = /^Code: (\d+)\. DB::Exception: (.*?)(?: \(version|$)/s.exec(text.trim());
	return match === null ? text.trim().slice(0, 120) : `${match[1]} ${match[2].replace(/\s+/g, ' ').slice(0, 120)}`;
}

/** Runs the statements with the users, four at a time, and gives the outcome of each. A broken connection is an outcome too. */
async function runAll(running: RunningServer, statements: readonly { sql: string; user: string }[]): Promise<string[]> {
	const outcomes: string[] = new Array(statements.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: 4 }, async () => {
			while (next < statements.length) {
				const index = next++;
				const { sql, user } = statements[index];
				try {
					const result = await running.query(sql, { user });
					outcomes[index] = outcomeOf(result.text, result.status);
				} catch (error) {
					outcomes[index] = `connection ${(error as Error).message}`;
				}
			}
		}),
	);
	return outcomes;
}

const running = await startServer();
try {
	for (const [user, readonly] of [['sql_oracle_readonly_1', 1], ['sql_oracle_readonly_2', 2]] as const) {
		await run(
			running,
			`CREATE USER OR REPLACE ${user} IDENTIFIED WITH no_password SETTINGS readonly = ${readonly}, ${limits}`,
		);
		await run(running, `GRANT CURRENT GRANTS ON *.* TO ${user}`);
	}
	const catalog = readJson<{ tableFunctions: string[] }>('catalog.json');
	const probes = await runAll(
		running,
		catalog.tableFunctions.map((name) => ({ sql: `SELECT * FROM ${name}()`, user: 'sql_oracle_readonly_1' })),
	);
	const refusedFunctions = catalog.tableFunctions.filter((_, index) => probes[index].includes(readonlyRefusal));
	console.log(`table functions that readonly = 1 refuses (${refusedFunctions.length}): ${refusedFunctions.join(', ')}`);
	for (const user of ['sql_oracle_readonly_1', 'sql_oracle_readonly_2']) {
		const [outcome] = await runAll(running, [{ sql: 'SELECT 1 SETTINGS readonly = 0', user }]);
		assert.match(outcome, /^164 /, `A query raised readonly for ${user}: ${outcome}`);
	}

	const entries = [...readJson<Entry[]>('corpus.json'), ...readJson<Entry[]>('extra.json')];
	const answers = [...readJson<Answer[]>('corpus-oracle.json'), ...readJson<Answer[]>('extra-oracle.json')];
	const reads: { sql: string; user: string; hasTableFunction: boolean }[] = [];
	const writes: { sql: string; user: string; command: string }[] = [];
	for (const [index, entry] of entries.entries()) {
		if (!answers[index].accepted) continue;
		const document = createDocument(entry.sql, optionsOf(entry.settings));
		if (document.errors.length > 0) continue;
		const statements = document.statements.filter((statement) => statement.cst.children.length > 0);
		if (statements.length !== 1) continue;
		const summary = document.summary(statements[0]);
		const text = entry.sql.slice(statements[0].start, statements[0].end);
		if (summary.writes === undefined) continue;
		if (summary.writes.length === 0) {
			const hasTableFunction = /"kind":"functionSource"/.test(JSON.stringify(document.ast(statements[0])));
			// The parse settings of a statement are settings of the query, which readonly = 1 does not allow.
			if (entry.settings === undefined) reads.push({ sql: text, user: 'sql_oracle_readonly_1', hasTableFunction });
			reads.push({ sql: text, user: 'sql_oracle_readonly_2', hasTableFunction });
		} else if (summary.command !== 'KILL' && summary.command !== 'BACKUP' && summary.command !== 'RESTORE') {
			writes.push({ sql: text, user: 'sql_oracle_readonly_2', command: summary.command });
		}
	}
	const readOutcomes = await runAll(running, reads);
	const refusedReads = reads.filter((_, index) => readOutcomes[index].includes(readonlyRefusal));
	console.log(
		`reads: ${reads.length} runs, ${
			readOutcomes.filter((outcome) => outcome === 'ok').length
		} ok, ${refusedReads.length} refused as writes`,
	);
	for (const read of refusedReads) {
		console.log(
			`  REFUSED (${read.user}${read.hasTableFunction ? ', table function' : ''}): ${
				read.sql.replace(/\s+/g, ' ').slice(0, 200)
			}`,
		);
	}
	const writeOutcomes = await runAll(running, writes);
	const byCommand = new Map<string, { refused: number; other: number; ok: number }>();
	for (const [index, write] of writes.entries()) {
		const counts = byCommand.get(write.command) ?? { refused: 0, other: 0, ok: 0 };
		const outcome = writeOutcomes[index];
		if (outcome.includes(readonlyRefusal) || outcome.includes('in readonly mode')) counts.refused++;
		else if (outcome === 'ok') counts.ok++;
		else counts.other++;
		byCommand.set(write.command, counts);
	}
	console.log(
		`writes: ${writes.length} runs with readonly = 2 (command: refused as writes / other errors first / ran)`,
	);
	for (
		const [command, counts] of [...byCommand].sort((left, right) =>
			right[1].refused + right[1].other + right[1].ok - (left[1].refused + left[1].other + left[1].ok)
		)
	) {
		console.log(`  ${command}: ${counts.refused} / ${counts.other} / ${counts.ok}`);
	}
	const broken = reads.filter((_, index) => readOutcomes[index].startsWith('connection'));
	for (const read of broken) console.log(`  CONNECTION (${read.user}): ${read.sql.replace(/\s+/g, ' ').slice(0, 200)}`);
	assert.equal((await running.query('SELECT 1')).status, 200, 'The server stopped during the run.');
	const errors = refusedReads.filter((read) => read.user === 'sql_oracle_readonly_2' || !read.hasTableFunction);
	assert.deepEqual(errors, [], 'The server refuses statements that the summary calls reads.');
} finally {
	running.stop();
}
