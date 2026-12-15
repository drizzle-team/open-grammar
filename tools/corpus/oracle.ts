// Asks the raw parser of Postgres 19.0 (inside PGlite) whether it accepts
// each statement of a corpus file, without running the statement.
//
// The server parses the whole simple-query string before it runs the first
// statement. The oracle sends "SELECT 1/0; " followed by the statement in one
// simple-query message. A division_by_zero error means that the whole string
// passed the raw parser. Any other error comes from the raw parser, so the
// statement never runs and cannot change the session.
//
// Usage: node tools/corpus/oracle.ts [input.json] [output.json]
// The input is a JSON list of objects with a "sql" field. The defaults are
// test/conformance/corpus.json and test/conformance/oracle.json.

import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

export type OracleResult =
	| { accepted: true }
	| {
			accepted: false;
			message: string;
			code: string | null;
			position: number | null;
			detail?: string;
			hint?: string;
	  };

const prefix = 'SELECT 1/0; ';
const prefixLength = [...prefix].length;
const divisionByZero = '22012';
// These codes mean that the session broke, not that the parser rejected the
// statement.
const brokenSessionCodes = new Set(['25P02', '57P01', '08006']);
const batchSize = 500;

type DatabaseErrorLike = {
	message: string;
	code?: string;
	position?: string;
	detail?: string;
	hint?: string;
};

function isDatabaseError(error: unknown): error is DatabaseErrorLike {
	return typeof error === 'object' && error !== null && typeof (error as DatabaseErrorLike).code === 'string';
}

// The server reports a position in characters from 1 into the whole query
// string. The result is a UTF-16 offset from 0 into the statement.
export function toStatementOffset(sql: string, serverPosition: string | undefined): number | null {
	if (serverPosition === undefined) return null;
	const characterIndex = Number(serverPosition) - 1 - prefixLength;
	if (!Number.isInteger(characterIndex) || characterIndex < 0) return null;
	let offset = 0;
	let count = 0;
	for (const character of sql) {
		if (count === characterIndex) return offset;
		offset += character.length;
		count++;
	}
	return offset;
}

export class Oracle {
	db: PGlite | null = null;

	async start() {
		this.db = await PGlite.create();
	}

	async restart() {
		try {
			await this.db?.close();
		} catch {
			// The old instance is already unusable.
		}
		await this.start();
	}

	async isHealthy(): Promise<boolean> {
		try {
			const result = await this.db!.query<{ value: number }>('SELECT 1 AS value');
			return result.rows[0]?.value === 1;
		} catch {
			return false;
		}
	}

	async check(sql: string): Promise<OracleResult> {
		for (let attempt = 0; ; attempt++) {
			let error: unknown;
			try {
				await this.db!.exec(prefix + sql);
				error = new Error('The prefix statement did not fail.');
			} catch (caught) {
				error = caught;
			}
			const isBroken = !isDatabaseError(error) || brokenSessionCodes.has(error.code!);
			if (isBroken && attempt === 0) {
				await this.restart();
				continue;
			}
			if (isDatabaseError(error) && error.code === divisionByZero) return { accepted: true };
			const result: OracleResult = {
				accepted: false,
				message: error instanceof Error || isDatabaseError(error) ? error.message : String(error),
				code: isDatabaseError(error) ? error.code! : null,
				position: isDatabaseError(error) ? toStatementOffset(sql, error.position) : null,
			};
			if (isDatabaseError(error) && error.detail) result.detail = error.detail;
			if (isDatabaseError(error) && error.hint) result.hint = error.hint;
			return result;
		}
	}
}

async function selfCheck(oracle: Oracle) {
	const showSearchPath = async () =>
		(await oracle.db!.query<{ search_path: string }>('SHOW search_path')).rows[0].search_path;
	const initialSearchPath = await showSearchPath();
	const accepted = [
		'SELECT 1',
		'SELECT * FROM table_that_does_not_exist',
		'BEGIN',
		'SET search_path = nowhere',
		'CREATE FUNCTION f() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT 1; END',
	];
	for (const sql of accepted) assert.deepEqual(await oracle.check(sql), { accepted: true }, sql);

	const rejected: Array<[string, string, string, number]> = [
		['SELEC 1', '42601', 'syntax error at or near "SELEC"', 0],
		["SELECT 'abc", '42601', 'unterminated quoted string at or near "\'abc"', 7],
		['(SELECT 1 LIMIT 1) LIMIT 2', '42601', 'multiple LIMIT clauses not allowed', 19],
		['CREATE ASSERTION a CHECK (true)', '0A000', 'CREATE ASSERTION is not yet implemented', 0],
		["SELECT '\u{1F600}' x y", '42601', 'syntax error at or near "y"', 14],
	];
	for (const [sql, code, message, position] of rejected) {
		const result = await oracle.check(sql);
		assert.deepEqual(result, { accepted: false, code, message, position }, sql);
	}

	// The rejected statements must not have run, so the session keeps its
	// settings.
	assert.equal(await showSearchPath(), initialSearchPath);
	assert.ok(await oracle.isHealthy());
}

function formatSize(bytes: number): string {
	return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function writeJsonList(path: string, items: unknown[]) {
	writeFileSync(path, '[\n' + items.map((item) => JSON.stringify(item)).join(',\n') + '\n]\n');
}

async function main() {
	const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
	const inputPath = resolve(process.argv[2] ?? join(root, 'test', 'conformance', 'corpus.json'));
	const outputPath = resolve(process.argv[3] ?? join(root, 'test', 'conformance', 'oracle.json'));
	const statements: Array<{ sql: string }> = JSON.parse(readFileSync(inputPath, 'utf8'));

	const oracle = new Oracle();
	await oracle.start();
	await selfCheck(oracle);

	const results: OracleResult[] = [];
	let restartCount = 0;
	for (let start = 0; start < statements.length; start += batchSize) {
		const batch = statements.slice(start, start + batchSize);
		let batchResults: OracleResult[] = [];
		for (let attempt = 0; attempt < 2; attempt++) {
			batchResults = [];
			for (const statement of batch) batchResults.push(await oracle.check(statement.sql));
			if (await oracle.isHealthy()) break;
			restartCount++;
			await oracle.restart();
		}
		results.push(...batchResults);
	}
	writeJsonList(outputPath, results);

	const byCode = new Map<string, number>();
	const byMessage = new Map<string, number>();
	let acceptedCount = 0;
	for (const result of results) {
		if (result.accepted) {
			acceptedCount++;
			continue;
		}
		const code = result.code ?? 'none';
		byCode.set(code, (byCode.get(code) ?? 0) + 1);
		const message = result.message.replace(/"(?:[^"]|"")*"/g, '"<token>"');
		byMessage.set(message, (byMessage.get(message) ?? 0) + 1);
	}
	const sortByCount = (map: Map<string, number>) => [...map].sort((left, right) => right[1] - left[1]);

	console.log(`Statements: ${results.length}`);
	console.log(`Accepted: ${acceptedCount}`);
	console.log(`Rejected: ${results.length - acceptedCount}`);
	for (const [code, count] of sortByCount(byCode)) console.log(`  ${code}: ${count}`);
	console.log('Most common rejection messages:');
	for (const [message, count] of sortByCount(byMessage).slice(0, 30)) console.log(`  ${count}  ${message}`);
	console.log(`Restarts after a failed health check: ${restartCount}`);

	const inputSize = statSync(inputPath).size;
	const outputSize = statSync(outputPath).size;
	console.log(`${inputPath}: ${formatSize(inputSize)}`);
	console.log(`${outputPath}: ${formatSize(outputSize)}`);
	if (inputSize + outputSize > 8 * 1024 * 1024) console.log('The two files together are over 8 MB.');

	await oracle.db!.close();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
