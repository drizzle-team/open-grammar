// Asks real MySQL servers whether they accept each statement of a corpus
// file, without running the statement. See tests/mysql/conformance/README.md
// for the method and the reasons.
//
// Usage: node tests/mysql/conformance/oracle.ts input.json output.json
// The input is a JSON list of objects with a "sql" field and an optional
// "sqlMode" field. The output has one object per statement with one answer
// per server version.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import type mysql from 'mysql2/promise';
import { servers, startServer, type RunningServer } from './servers.ts';

export type Answer = { accepted: true } | { accepted: false; code: number; message: string; position: number | null };

export interface Statement {
	readonly sql: string;
	readonly sqlMode?: string;
}

// The default sql_mode of 8.0, 8.4 and 9.7. None of its flags changes the
// grammar. A statement without a "sqlMode" field is checked with it.
export const defaultSqlMode = 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';

const parseError = 1064;
const unsupportedInPreparedStatement = 1295;
// Errors that the parser raises in an action after it read the part of the
// statement that the action needs. Each code here except 1065, the error
// for an empty text, was proven on the ported suites: the statement with an
// invalid tail gave the same error, or the procedure body gave it. The list
// decides only the few statements where neither control applies.
export const parserCodes = new Set([
	1054, 1064, 1065, 1066, 1067, 1101, 1105, 1109, 1115, 1128, 1193, 1221, 1225, 1235, 1248, 1253, 1273, 1286, 1302, 1310,
	1319, 1327, 1363, 1413, 1415, 1426, 1427, 1480, 1492, 1504, 1525, 1564, 1582, 1653, 1657, 1791, 1800, 1801, 3566, 3709, 3770,
	3953, 3980,
]);
// Privilege errors that the parser raises, for example when SHOW
// PROCESSLIST checks the PROCESS privilege. They depend on the user, so the
// statement is checked again as root.
const privilegeCodes = new Set([1044, 1142, 1143, 1227, 1370]);
const invalidTail = '\n) sql_oracle_invalid_tail';
const wrapperDatabase = 'sql_oracle_missing';
const wrapperPrefix = `CREATE PROCEDURE ${wrapperDatabase}.p() `;
const parserUser = 'sql_oracle_parser';
const parserPassword = 'sql-oracle-parser';
const parserDatabase = 'sql_oracle_empty';
// A near text is cut at 80 bytes, and a cut never leaves more than 3 bytes
// of a character behind.
const shortestCutNearText = 77;

interface Outcome {
	readonly code: number | null;
	readonly message: string;
}

function isServerError(error: unknown): error is { errno: number; sqlMessage: string } {
	return typeof error === 'object' && error !== null && typeof (error as { errno?: unknown }).errno === 'number' && typeof (error as { sqlMessage?: unknown }).sqlMessage === 'string';
}

// Returns the UTF-16 offset that the "near '...' at line N" text of a parse
// error allows, or null if the text allows more than one offset.
export function nearPosition(sql: string, message: string): number | null {
	const match = /near '([\s\S]*)' at line (\d+)$/.exec(message);
	if (!match) return null;
	// The server drops white space at the start, and white space and
	// semicolons at the end, before it parses. Its line numbers count from
	// the first character that it keeps.
	const sqlBytes = Buffer.from(sql.replace(/[\s;]+$/, ''), 'utf8');
	const firstKept = Buffer.byteLength(/^\s*/.exec(sql)![0], 'utf8');
	let near = Buffer.from(match[1], 'utf8');
	const replacement = Buffer.from('�', 'utf8');
	while (near.length >= 3 && near.subarray(near.length - 3).equals(replacement)) near = near.subarray(0, near.length - 3);
	const line = Number(match[2]);
	const toOffset = (byteOffset: number) => sqlBytes.subarray(0, byteOffset).toString('utf8').length;
	if (near.length < shortestCutNearText) {
		const start = sqlBytes.length - near.length;
		return start >= 0 && sqlBytes.subarray(start).equals(near) ? toOffset(start) : null;
	}
	const candidates: number[] = [];
	let lineOfIndex = 1;
	for (let index = firstKept; index <= sqlBytes.length - near.length; index++) {
		if (index > firstKept && sqlBytes[index - 1] === 0x0a) lineOfIndex++;
		if (lineOfIndex === line && sqlBytes.subarray(index, index + near.length).equals(near)) candidates.push(index);
	}
	return candidates.length === 1 ? toOffset(candidates[0]) : null;
}

// The wrapper names a database that does not exist and on which the scratch
// user has no rights. Either error comes after the whole wrapper was parsed.
function isWrapperParsed(outcome: Outcome): boolean {
	return (outcome.code === 1044 || outcome.code === 1049) && outcome.message.includes(`'${wrapperDatabase}'`);
}

function rejected(sql: string, outcome: Outcome): Answer {
	return { accepted: false, code: outcome.code!, message: outcome.message, position: nearPosition(sql, outcome.message) };
}

export class ParseOracle {
	private sqlMode = '';
	// Counts of the cases that the README reports.
	readonly counts: Map<string, number>;

	private readonly connection: mysql.Connection;
	private readonly root: ParseOracle | null;

	private constructor(connection: mysql.Connection, root: ParseOracle | null, counts: Map<string, number>) {
		this.connection = connection;
		this.root = root;
		this.counts = counts;
	}

	static async open(running: RunningServer): Promise<ParseOracle> {
		const counts = new Map<string, number>();
		const root = new ParseOracle(await running.connect(undefined, undefined, parserDatabase), null, counts);
		await root.setSqlMode(defaultSqlMode);
		const oracle = new ParseOracle(await running.connect(parserUser, parserPassword, parserDatabase), root, counts);
		await oracle.setSqlMode(defaultSqlMode);
		return oracle;
	}

	// Creates the scratch user and its empty default database. The user may
	// read that database and nothing else.
	static async prepareServer(running: RunningServer) {
		const root = await running.connect();
		await root.query(`CREATE DATABASE IF NOT EXISTS ${parserDatabase}`);
		await root.query(`CREATE USER IF NOT EXISTS ${parserUser}@'%' IDENTIFIED BY '${parserPassword}'`);
		await root.query(`GRANT SELECT ON ${parserDatabase}.* TO ${parserUser}@'%'`);
		await root.end();
	}

	private count(key: string) {
		this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
	}

	private async setSqlMode(sqlMode: string) {
		if (sqlMode === this.sqlMode) return;
		assert.match(sqlMode, /^[A-Z_,]*$/, `The sql_mode ${sqlMode} has a character that is not a letter, "_" or ",".`);
		await this.connection.query(`SET SESSION sql_mode = '${sqlMode}'`);
		this.sqlMode = sqlMode;
	}

	private async run(sql: string): Promise<Outcome> {
		try {
			const [result] = await this.connection.query<mysql.ResultSetHeader>({ sql, timeout: 10_000 });
			return { code: null, message: result.info ?? '' };
		} catch (error) {
			if (!isServerError(error)) throw error;
			return { code: error.errno, message: error.sqlMessage };
		}
	}

	// PREPARE parses the text as a statement at the top level and resolves
	// its names, but it never runs it. The text goes through a hex literal,
	// so that no sql_mode changes how it is quoted.
	private async prepare(sql: string): Promise<Outcome> {
		const hex = Buffer.from(sql, 'utf8').toString('hex');
		await this.connection.query(`SET @sql_oracle_text = CONVERT(X'${hex}' USING utf8mb4)`);
		const outcome = await this.run('PREPARE sql_oracle_statement FROM @sql_oracle_text');
		// For some statements that the scratch user may not run, such as
		// SET GLOBAL, the server answers OK after the parse but keeps no
		// prepared statement.
		if (outcome.message === 'Statement prepared') await this.connection.query('DEALLOCATE PREPARE sql_oracle_statement');
		return outcome;
	}

	// PREPARE allows "?" placeholders, and a statement at the top level does
	// not. The wrapper parses the text outside of PREPARE.
	private async placeholderError(sql: string): Promise<Answer | null> {
		if (!sql.includes('?')) return null;
		const wrapped = await this.run(wrapperPrefix + sql);
		const position = wrapped.code === parseError ? nearPosition(sql, wrapped.message) : null;
		if (position === null || sql[position] !== '?') return null;
		this.count('rejected for a placeholder');
		return rejected(sql, wrapped);
	}

	async check(statement: Statement): Promise<Answer> {
		const answer = await this.checkAsUser(statement);
		if (answer.accepted || !this.root || !privilegeCodes.has(answer.code)) return answer;
		this.count(`checked again as root after ${answer.code}`);
		return this.root.checkAsUser(statement);
	}

	private async checkAsUser(statement: Statement): Promise<Answer> {
		const { sql } = statement;
		await this.setSqlMode(statement.sqlMode ?? defaultSqlMode);
		const prepared = await this.prepare(sql);
		if (prepared.code === parseError) {
			this.count('rejected by the parser');
			return rejected(sql, prepared);
		}
		if (prepared.code === null || prepared.code === unsupportedInPreparedStatement) {
			const withInvalidTail = await this.prepare(sql + invalidTail);
			if (withInvalidTail.code !== parseError) this.count(`accepted, but the invalid tail gave ${withInvalidTail.code}`);
			const placeholder = await this.placeholderError(sql);
			if (placeholder) return placeholder;
			this.count(prepared.code !== null ? 'accepted, PREPARE does not support it' : prepared.message === 'Statement prepared' ? 'accepted by PREPARE' : 'accepted, PREPARE kept no statement');
			return { accepted: true };
		}
		const withInvalidTail = await this.prepare(sql + invalidTail);
		if (withInvalidTail.code === prepared.code) {
			this.count(`rejected, ${prepared.code} also with an invalid tail`);
			return rejected(sql, prepared);
		}
		const placeholder = await this.placeholderError(sql);
		if (placeholder) return placeholder;
		const wrapped = await this.run(wrapperPrefix + sql);
		if (isWrapperParsed(wrapped)) {
			this.count(`accepted, ${prepared.code} after the parse`);
			return { accepted: true };
		}
		if (wrapped.code === prepared.code) {
			this.count(`rejected, ${prepared.code} also in a procedure body`);
			return rejected(sql, prepared);
		}
		const isParserCode = parserCodes.has(prepared.code);
		this.count(`${isParserCode ? 'rejected' : 'accepted'} by the list, ${prepared.code} with procedure body ${wrapped.code}`);
		return isParserCode ? rejected(sql, prepared) : { accepted: true };
	}

	async close() {
		await this.connection.end();
		await this.root?.close();
	}
}

// Statements whose answer is known. Each method of the oracle decides at
// least one of them.
const knownAnswers: Array<[Statement, Answer]> = [
	[{ sql: 'SELECT 1' }, { accepted: true }],
	[{ sql: 'SELECT 1;' }, { accepted: true }],
	[{ sql: 'SELECT * FROM table_that_does_not_exist' }, { accepted: true }],
	[{ sql: 'BEGIN' }, { accepted: true }],
	[{ sql: 'SET GLOBAL max_connections = 10' }, { accepted: true }],
	[{ sql: 'SHUTDOWN' }, { accepted: true }],
	[{ sql: 'DROP DATABASE sql_oracle_empty' }, { accepted: true }],
	[{ sql: 'CREATE PROCEDURE p() BEGIN SELECT 1; END' }, { accepted: true }],
	[{ sql: 'LOCK TABLES t READ' }, { accepted: true }],
	[{ sql: 'CREATE TABLE "t" (a int)', sqlMode: 'ANSI_QUOTES' }, { accepted: true }],
	[{ sql: "SELECT 'a?'" }, { accepted: true }],
	[{ sql: 'SELECT * FROM mysql.user' }, { accepted: true }],
	[{ sql: 'SELEC 1' }, { accepted: false, code: 1064, message: syntaxMessage('SELEC 1', 1), position: 0 }],
	[{ sql: 'SELECT 1 FROM' }, { accepted: false, code: 1064, message: syntaxMessage('', 1), position: 13 }],
	[{ sql: 'SELECT 1\nFROM t\nWHERE x y' }, { accepted: false, code: 1064, message: syntaxMessage('y', 3), position: 24 }],
	[{ sql: 'IF 1 THEN SELECT 1; END IF' }, { accepted: false, code: 1064, message: syntaxMessage('IF 1 THEN SELECT 1; END IF', 1), position: 0 }],
	[{ sql: 'CREATE PROCEDURE p() BEGIN SELEC 1; END' }, { accepted: false, code: 1064, message: syntaxMessage('1; END', 1), position: 33 }],
	[{ sql: 'LOCK TABLES t REED' }, { accepted: false, code: 1064, message: syntaxMessage('', 1), position: 18 }],
	[{ sql: 'CREATE TABLE "t" (a int)' }, { accepted: false, code: 1064, message: syntaxMessage('"t" (a int)', 1), position: 13 }],
	[{ sql: '\n SELECT 1 FROM t // x\n;' }, { accepted: false, code: 1064, message: syntaxMessage('// x', 1), position: 18 }],
	[{ sql: '/* only a comment */' }, { accepted: true }],
	[{ sql: '' }, { accepted: false, code: 1065, message: 'Query was empty', position: null }],
	[{ sql: 'SELECT ?' }, { accepted: false, code: 1064, message: syntaxMessage('?', 1), position: 7 }],
	[{ sql: 'SELECT ? FROM t' }, { accepted: false, code: 1064, message: syntaxMessage('? FROM t', 1), position: 7 }],
	[{ sql: 'SELECT abs(1, 2)' }, { accepted: false, code: 1582, message: "Incorrect parameter count in the call to native function 'abs'", position: null }],
	[{ sql: 'SELECT 1 COLLATE no_such_collation' }, { accepted: false, code: 1273, message: "Unknown collation: 'no_such_collation'", position: null }],
	[{ sql: 'SET no_such_variable = 1' }, { accepted: false, code: 1193, message: "Unknown system variable 'no_such_variable'", position: null }],
];

function syntaxMessage(near: string, line: number): string {
	return `You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near '${near}' at line ${line}`;
}

async function checkKnownAnswers(oracle: ParseOracle) {
	for (const [statement, answer] of knownAnswers) assert.deepEqual(await oracle.check(statement), answer, statement.sql);
}

// The state of the server that no statement may change.
async function snapshot(running: RunningServer): Promise<string> {
	const root = await running.connect();
	const queries = [
		"SELECT VARIABLE_NAME, VARIABLE_VALUE FROM performance_schema.global_variables WHERE VARIABLE_NAME NOT IN ('gtid_executed', 'gtid_purged') ORDER BY 1",
		'SELECT SCHEMA_NAME FROM information_schema.SCHEMATA ORDER BY 1',
		'SELECT user, host, authentication_string, account_locked FROM mysql.user ORDER BY 1, 2',
		'SELECT * FROM mysql.db ORDER BY 1, 2, 3',
		'SELECT ROUTINE_SCHEMA, ROUTINE_NAME FROM information_schema.ROUTINES ORDER BY 1, 2',
		'SELECT EVENT_SCHEMA, EVENT_NAME FROM information_schema.EVENTS ORDER BY 1, 2',
		'SELECT TABLE_SCHEMA, TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA NOT IN (\'mysql\', \'sys\', \'performance_schema\', \'information_schema\') ORDER BY 1, 2',
		"SHOW GLOBAL STATUS LIKE 'Prepared_stmt_count'",
	];
	const parts: unknown[] = [];
	for (const query of queries) parts.push((await root.query(query))[0]);
	await root.end();
	return JSON.stringify(parts);
}

export interface Report {
	readonly version: string;
	readonly counts: Map<string, number>;
}

// Checks every statement on every server version, one server at a time.
// The connections work in parallel, and each keeps its own sql_mode.
export async function checkAll(statements: readonly Statement[], connectionCount = 4): Promise<{ answers: Array<Record<string, Answer>>; reports: Report[] }> {
	const answers: Array<Record<string, Answer>> = statements.map(() => ({}));
	const reports: Report[] = [];
	for (const server of servers) {
		const running = await startServer(server);
		try {
			await ParseOracle.prepareServer(running);
			const before = await snapshot(running);
			const oracles = await Promise.all(Array.from({ length: connectionCount }, () => ParseOracle.open(running)));
			await checkKnownAnswers(oracles[0]);
			oracles[0].counts.clear();
			let next = 0;
			await Promise.all(
				oracles.map(async (oracle) => {
					while (next < statements.length) {
						const index = next++;
						answers[index][server.version] = await oracle.check(statements[index]);
					}
				}),
			);
			const counts = new Map<string, number>();
			for (const oracle of oracles) for (const [key, value] of oracle.counts) counts.set(key, (counts.get(key) ?? 0) + value);
			await checkKnownAnswers(oracles[0]);
			for (const oracle of oracles) await oracle.close();
			assert.equal(await snapshot(running), before, `A statement changed the state of MySQL ${server.version}.`);
			reports.push({ version: server.version, counts });
		} finally {
			running.stop();
		}
	}
	return { answers, reports };
}

export function printReports(answers: Array<Record<string, Answer>>, reports: readonly Report[]) {
	for (const report of reports) {
		const accepted = answers.filter((byVersion) => byVersion[report.version].accepted).length;
		console.log(`MySQL ${report.version}: ${accepted} accepted, ${answers.length - accepted} rejected`);
		for (const [key, value] of [...report.counts].sort((left, right) => right[1] - left[1])) console.log(`  ${value}  ${key}`);
	}
	const differing = answers.filter((byVersion) => new Set(Object.values(byVersion).map((answer) => answer.accepted)).size > 1).length;
	console.log(`Statements that some versions accept and others reject: ${differing}`);
}

async function main() {
	const [inputPath, outputPath] = process.argv.slice(2).map((path) => resolve(path));
	if (!inputPath || !outputPath) throw new Error('Usage: node tests/mysql/conformance/oracle.ts input.json output.json');
	const statements: Statement[] = JSON.parse(readFileSync(inputPath, 'utf8'));
	const { answers, reports } = await checkAll(statements);
	writeFileSync(outputPath, '[\n' + answers.map((answer) => JSON.stringify(answer)).join(',\n') + '\n]\n');
	printReports(answers, reports);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
