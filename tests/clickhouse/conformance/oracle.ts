// Asks the parser of a real ClickHouse server whether it accepts each
// statement of a corpus file, without running the statement. See
// tests/clickhouse/conformance/README.md for the method and the reasons.
//
// Usage: node tests/clickhouse/conformance/oracle.ts input.json output.json
// The input is a JSON list of objects with a "sql" field and an optional
// "settings" field. The output has one answer per statement.

import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type RunningServer, startServer } from './servers.ts';

export type Answer = { accepted: true } | { accepted: false; code: number; message: string; position: number | null };

export interface Statement {
	readonly sql: string;
	// The settings that the parser reads, as `parseSettings` gives them.
	readonly settings?: Readonly<Record<string, string>>;
}

// The answer of the parser together with its tree. The tree is null when the
// parse succeeded but the server has no JSON form for the tree: for an INSERT
// with inline data, and for a few kinds of nodes.
export type Parse = { accepted: true; tree: Tree | null; hasInlineData: boolean } | (Answer & { accepted: false });

export interface Tree {
	readonly type: string;
	readonly [field: string]: unknown;
}

// The settings that the parser reads, with their defaults on the server.
// max_query_size is a limit of the server and no rule of the syntax, so the
// judge parses every text with a limit that no statement reaches. The limits
// of depth and backtracks stay, and a statement can only raise them.
export const parseSettingDefaults: Readonly<Record<string, string>> = {
	allow_settings_after_format_in_insert: '0',
	implicit_select: '0',
	max_parser_depth: '1000',
	max_parser_backtracks: '1000000',
};
const resourceLimits = ['max_parser_depth', 'max_parser_backtracks'];

// Returns the settings that differ from the defaults, without the lower
// limits.
export function parseSettings(settings: Readonly<Record<string, string>>): Record<string, string> | undefined {
	const changed = Object.entries(settings).filter(([name, value]) =>
		name in parseSettingDefaults && value !== parseSettingDefaults[name]
		&& !(resourceLimits.includes(name) && value !== '0' && Number(value) < Number(parseSettingDefaults[name]))
	);
	return changed.length ? Object.fromEntries(changed) : undefined;
}

const syntaxError = 62;
const badArguments = 36;
const notImplemented = 48;
const parserUser = 'sql_oracle_parser';
const invalidTail = '\n) sql_oracle_invalid_tail';

// Converts the 1-based byte offset of a message to a UTF-16 offset from 0.
function utf16Offset(sql: string, bytePosition: number): number | null {
	const bytes = Buffer.from(sql, 'utf8');
	if (bytePosition < 1 || bytePosition - 1 > bytes.length) return null;
	return bytes.subarray(0, bytePosition - 1).toString('utf8').length;
}

export class ParseJudge {
	// Counts of the cases that the README reports.
	readonly counts = new Map<string, number>();
	private readonly running: RunningServer;

	private constructor(running: RunningServer) {
		this.running = running;
	}

	// The user may change settings and read nothing, and it can write
	// nothing. The statement reaches the server only as the argument of
	// parseQueryToJSON.
	static async open(running: RunningServer): Promise<ParseJudge> {
		const created = await running.query(
			`CREATE USER IF NOT EXISTS ${parserUser} IDENTIFIED WITH no_password SETTINGS readonly = 2`,
		);
		assert.equal(created.status, 200, created.text);
		return new ParseJudge(running);
	}

	private count(key: string) {
		this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
	}

	async parse(sql: string, settings: Readonly<Record<string, string>> = {}): Promise<Parse> {
		const result = await this.running.query('SELECT parseQueryToJSON(text) FROM statement FORMAT RawBLOB', {
			user: parserUser,
			settings: { max_query_size: '1000000000', ...settings },
			external: sql,
		});
		if (result.status === 200) return { accepted: true, tree: JSON.parse(result.text), hasInlineData: false };
		const match = /^Code: (\d+)\. DB::Exception: ([\s\S]*?): while executing 'FUNCTION parseQueryToJSON/.exec(
			result.text,
		);
		if (!match) throw new Error(`The server gave an unexpected answer: ${result.text}`);
		const code = Number(match[1]);
		const message = match[2];
		if (
			(code === badArguments && message.includes('parseQueryToJSON'))
			|| (code === notImplemented && message.startsWith('JSON serialization is not supported'))
		) return { accepted: true, tree: null, hasInlineData: message.startsWith('INSERT with inline data') };
		const position = /failed at position (\d+)/.exec(message);
		return { accepted: false, code, message, position: position ? utf16Offset(sql, Number(position[1])) : null };
	}

	async check(statement: Statement): Promise<Answer> {
		const parse = await this.parse(statement.sql, statement.settings);
		if (!parse.accepted) {
			this.count(`rejected with ${parse.code}`);
			return parse;
		}
		if (parse.tree === null && !parse.hasInlineData) {
			// Without inline data, the parse must still read the whole text:
			// an invalid tail is a syntax error.
			const control = await this.parse(statement.sql + invalidTail, statement.settings);
			assert.ok(
				!control.accepted && control.code === syntaxError,
				`The server gave no tree for a statement whose invalid tail it accepts: ${statement.sql}`,
			);
			this.count('accepted, the server has no JSON form for the tree');
		} else {
			this.count(parse.hasInlineData ? 'accepted, INSERT with inline data' : 'accepted');
		}
		return { accepted: true };
	}
}

// Statements whose answer is known, as true for accepted or as the code and
// the position of the error. Each kind of answer of the judge comes at least
// once, and each setting changes one of the answers.
const knownAnswers: Array<[Statement, true | { code: number; position: number | null }]> = [
	[{ sql: 'SELECT 1' }, true],
	[{ sql: 'SELECT {name:String}' }, true],
	[{ sql: 'INSERT INTO t VALUES (1)' }, true],
	[{ sql: 'INSERT INTO t FORMAT CSV 1,2' }, true],
	[{ sql: 'DROP DATABASE default' }, true],
	[{ sql: 'CREATE TABLE t (a UInt8) ENGINE = MergeTree ORDER BY a' }, true],
	[{ sql: 'SELEC 1' }, { code: 62, position: 0 }],
	[{ sql: "SELECT 'é' FRM t" }, { code: 62, position: 15 }],
	[{ sql: "SELECT 'a" }, { code: 62, position: 7 }],
	[{ sql: 'SELECT 1; SELECT 2' }, { code: 62, position: 8 }],
	[{ sql: '1 + 2' }, { code: 62, position: 0 }],
	[{ sql: '1 + 2', settings: { implicit_select: '1' } }, true],
	[{ sql: 'INSERT INTO t SETTINGS a = 1 FORMAT CSV SETTINGS b = 2 x' }, true],
	[{
		sql: 'INSERT INTO t SETTINGS a = 1 FORMAT CSV SETTINGS b = 2 x',
		settings: { allow_settings_after_format_in_insert: '1' },
	}, { code: 62, position: null }],
];

async function checkKnownAnswers(judge: ParseJudge) {
	for (const [statement, expected] of knownAnswers) {
		const answer = await judge.check(statement);
		assert.deepEqual(
			answer.accepted ? true : { code: answer.code, position: answer.position },
			expected,
			statement.sql,
		);
	}
}

// The state of the server that no statement may change.
async function snapshot(running: RunningServer): Promise<string> {
	const queries = [
		'SELECT name FROM system.databases ORDER BY name',
		"SELECT database, name FROM system.tables WHERE database NOT IN ('system', 'INFORMATION_SCHEMA', 'information_schema') ORDER BY ALL",
		'SELECT name FROM system.users ORDER BY name',
		'SELECT name FROM system.roles ORDER BY name',
		"SELECT name FROM system.functions WHERE origin != 'System' ORDER BY name",
	];
	const parts: string[] = [];
	for (const query of queries) {
		const result = await running.query(query);
		assert.equal(result.status, 200, result.text);
		parts.push(result.text);
	}
	return parts.join('\n');
}

export interface Run {
	readonly running: RunningServer;
	readonly judge: ParseJudge;
}

// Starts the server, checks the known answers and the state of the server
// before and after `work`, and stops the server.
export async function withJudge<T>(work: (run: Run) => Promise<T>): Promise<T> {
	const running = await startServer();
	try {
		const judge = await ParseJudge.open(running);
		const before = await snapshot(running);
		await checkKnownAnswers(judge);
		judge.counts.clear();
		const result = await work({ running, judge });
		const counts = new Map(judge.counts);
		await checkKnownAnswers(judge);
		judge.counts.clear();
		for (const [key, value] of counts) judge.counts.set(key, value);
		assert.equal(await snapshot(running), before, 'A statement changed the state of the server.');
		return result;
	} finally {
		running.stop();
	}
}

// Checks the statements in parallel and keeps their order.
export async function checkAll(judge: ParseJudge, statements: readonly Statement[], parallel = 16): Promise<Answer[]> {
	const answers: Answer[] = new Array(statements.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: parallel }, async () => {
			while (next < statements.length) {
				const index = next++;
				answers[index] = await judge.check(statements[index]);
			}
		}),
	);
	return answers;
}

export function printCounts(answers: readonly Answer[], judge: ParseJudge) {
	const accepted = answers.filter((answer) => answer.accepted).length;
	console.log(`${accepted} accepted, ${answers.length - accepted} rejected`);
	for (const [key, value] of [...judge.counts].sort((left, right) => right[1] - left[1])) {
		console.log(`  ${value}  ${key}`);
	}
}

export function writeJsonLines(path: string, items: readonly unknown[]) {
	writeFileSync(path, '[\n' + items.map((item) => JSON.stringify(item)).join(',\n') + '\n]\n');
}

async function main() {
	const [inputPath, outputPath] = process.argv.slice(2).map((path) => resolve(path));
	if (!inputPath || !outputPath) {
		throw new Error('Usage: node tests/clickhouse/conformance/oracle.ts input.json output.json');
	}
	const statements: Statement[] = JSON.parse(readFileSync(inputPath, 'utf8'));
	await withJudge(async ({ judge }) => {
		const answers = await checkAll(judge, statements);
		writeJsonLines(outputPath, answers);
		printCounts(answers, judge);
	});
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
