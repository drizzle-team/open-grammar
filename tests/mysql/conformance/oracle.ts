// Asks real MySQL servers whether they accept each statement of a corpus
// file, without running the statement. See tests/mysql/conformance/README.md
// for the method and the reasons. The MariaDB oracle uses the same method
// with its own target (tests/mariadb/conformance/oracle.ts).
//
// Usage: node tests/mysql/conformance/oracle.ts input.json output.json
// The input is a JSON list of objects with a "sql" field and an optional
// "sqlMode" field. The output has one object per statement with one answer
// per server version.

import type mysql from 'mysql2/promise';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type RunningServer, type Server, servers, startServer } from './servers.ts';

export type Answer = { accepted: true } | { accepted: false; code: number; message: string; position: number | null };

export interface Statement {
	readonly sql: string;
	readonly sqlMode?: string;
}

// The default sql_mode of 8.0, 8.4 and 9.7. None of its flags changes the
// grammar. A statement without a "sqlMode" field is checked with it.
export const defaultSqlMode =
	'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';

const parseError = 1064;
const unsupportedInPreparedStatement = 1295;
// Errors that the parser raises in an action after it read the part of the
// statement that the action needs. Each code here except 1065, the error
// for an empty text, was proven on the ported suites: the statement with an
// invalid tail gave the same error, or the procedure body gave it. The list
// decides only the few statements where neither control applies.
const mysqlParserCodes = new Set([
	1054,
	1064,
	1065,
	1066,
	1067,
	1101,
	1105,
	1109,
	1115,
	1128,
	1193,
	1221,
	1225,
	1235,
	1248,
	1253,
	1273,
	1286,
	1302,
	1310,
	1319,
	1327,
	1363,
	1413,
	1415,
	1426,
	1427,
	1480,
	1492,
	1504,
	1525,
	1564,
	1582,
	1653,
	1657,
	1791,
	1800,
	1801,
	3566,
	3709,
	3770,
	3953,
	3980,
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
	return typeof error === 'object' && error !== null && typeof (error as { errno?: unknown }).errno === 'number'
		&& typeof (error as { sqlMessage?: unknown }).sqlMessage === 'string';
}

// Returns the UTF-16 offset that the "near '...' at line N" text of a parse
// error allows, or null if the text allows more than one offset. MariaDB
// ends a cut text with "...", which is the cut marker.
export function nearPosition(sql: string, message: string, cutMarker = ''): number | null {
	const match = /near '([\s\S]*)' at line (\d+)$/.exec(message);
	if (!match) return null;
	if (cutMarker !== '' && match[1].endsWith(cutMarker)) {
		const shown = sql.replace(/[\s;]+$/, '');
		if (!shown.endsWith(match[1])) {
			return cutNearPosition(sql, Buffer.from(match[1].slice(0, -cutMarker.length), 'utf8'), Number(match[2]));
		}
	}
	// The server drops white space at the start, and white space and
	// semicolons at the end, before it parses. Its line numbers count from
	// the first character that it keeps.
	const sqlBytes = Buffer.from(sql.replace(/[\s;]+$/, ''), 'utf8');
	let near = Buffer.from(match[1], 'utf8');
	const replacement = Buffer.from('�', 'utf8');
	while (near.length >= 3 && near.subarray(near.length - 3).equals(replacement)) {
		near = near.subarray(0, near.length - 3);
	}
	const line = Number(match[2]);
	if (near.length < shortestCutNearText) {
		const start = sqlBytes.length - near.length;
		return start >= 0 && sqlBytes.subarray(start).equals(near) ? byteToOffset(sqlBytes, start) : null;
	}
	return cutNearPosition(sql, near, line);
}

function byteToOffset(sqlBytes: Buffer, byteOffset: number): number {
	return sqlBytes.subarray(0, byteOffset).toString('utf8').length;
}

// The offset of a near text that the server cut: the text must start once on its line.
function cutNearPosition(sql: string, near: Buffer, line: number): number | null {
	const sqlBytes = Buffer.from(sql.replace(/[\s;]+$/, ''), 'utf8');
	const firstKept = Buffer.byteLength(/^\s*/.exec(sql)![0], 'utf8');
	const candidates: number[] = [];
	let lineOfIndex = 1;
	for (let index = firstKept; index <= sqlBytes.length - near.length; index++) {
		if (index > firstKept && sqlBytes[index - 1] === 0x0a) lineOfIndex++;
		if (lineOfIndex === line && sqlBytes.subarray(index, index + near.length).equals(near)) candidates.push(index);
	}
	return candidates.length === 1 ? byteToOffset(sqlBytes, candidates[0]) : null;
}

// The wrapper names a database that does not exist and on which the scratch
// user has no rights. Either error comes after the whole wrapper was parsed.
function isWrapperParsed(outcome: Outcome): boolean {
	return (outcome.code === 1044 || outcome.code === 1049) && outcome.message.includes(`'${wrapperDatabase}'`);
}

/** The servers of one product and what the oracle needs to know about them. */
export interface OracleTarget {
	/** The product in texts, such as MySQL. */
	readonly title: string;
	readonly servers: readonly Server[];
	/** The sql_mode of a statement without a "sqlMode" field. */
	readonly defaultSqlMode: string;
	/**
	 * Errors that the parser raises in an action. The list decides only the statements where neither control
	 * applies.
	 */
	readonly parserCodes: ReadonlySet<number>;
	/** The end of a near text that the server cut, or an empty text when the server marks no cut. */
	readonly cutMarker: string;
	/** Statements whose answer is known. Each method of the oracle decides at least one of them. */
	readonly knownAnswers: ReadonlyArray<readonly [Statement, Answer]>;
	/** The queries whose rows show the state of the server that no statement may change. */
	readonly stateQueries: readonly string[];
}

function rejected(sql: string, outcome: Outcome, target: OracleTarget): Answer {
	return {
		accepted: false,
		code: outcome.code!,
		message: outcome.message,
		position: nearPosition(sql, outcome.message, target.cutMarker),
	};
}

export class ParseOracle {
	private sqlMode = '';
	// Counts of the cases that the README reports.
	readonly counts: Map<string, number>;

	private readonly connection: mysql.Connection;
	private readonly root: ParseOracle | null;
	private readonly target: OracleTarget;

	private constructor(
		connection: mysql.Connection,
		root: ParseOracle | null,
		counts: Map<string, number>,
		target: OracleTarget,
	) {
		this.connection = connection;
		this.root = root;
		this.counts = counts;
		this.target = target;
	}

	static async open(running: RunningServer, target: OracleTarget = mysqlTarget): Promise<ParseOracle> {
		const counts = new Map<string, number>();
		const root = new ParseOracle(await running.connect(undefined, undefined, parserDatabase), null, counts, target);
		await root.setSqlMode(target.defaultSqlMode);
		const oracle = new ParseOracle(
			await running.connect(parserUser, parserPassword, parserDatabase),
			root,
			counts,
			target,
		);
		await oracle.setSqlMode(target.defaultSqlMode);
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
		if (outcome.message === 'Statement prepared') {
			await this.connection.query('DEALLOCATE PREPARE sql_oracle_statement');
		}
		return outcome;
	}

	// PREPARE allows "?" placeholders, and a statement at the top level does
	// not. The wrapper parses the text outside of PREPARE.
	private async placeholderError(sql: string): Promise<Answer | null> {
		if (!sql.includes('?')) return null;
		const wrapped = await this.run(wrapperPrefix + sql);
		const position = wrapped.code === parseError ? nearPosition(sql, wrapped.message, this.target.cutMarker) : null;
		if (position === null || sql[position] !== '?') return null;
		this.count('rejected for a placeholder');
		return rejected(sql, wrapped, this.target);
	}

	async check(statement: Statement): Promise<Answer> {
		const answer = await this.checkAsUser(statement);
		if (answer.accepted || !this.root || !privilegeCodes.has(answer.code)) return answer;
		this.count(`checked again as root after ${answer.code}`);
		return this.root.checkAsUser(statement);
	}

	private async checkAsUser(statement: Statement): Promise<Answer> {
		const { sql } = statement;
		await this.setSqlMode(statement.sqlMode ?? this.target.defaultSqlMode);
		const prepared = await this.prepare(sql);
		if (prepared.code === parseError) {
			this.count('rejected by the parser');
			return rejected(sql, prepared, this.target);
		}
		if (prepared.code === null || prepared.code === unsupportedInPreparedStatement) {
			const withInvalidTail = await this.prepare(sql + invalidTail);
			if (withInvalidTail.code !== parseError) {
				this.count(`accepted, but the invalid tail gave ${withInvalidTail.code}`);
			}
			const placeholder = await this.placeholderError(sql);
			if (placeholder) return placeholder;
			this.count(
				prepared.code !== null
					? 'accepted, PREPARE does not support it'
					: prepared.message === 'Statement prepared'
					? 'accepted by PREPARE'
					: 'accepted, PREPARE kept no statement',
			);
			return { accepted: true };
		}
		const withInvalidTail = await this.prepare(sql + invalidTail);
		if (withInvalidTail.code === prepared.code) {
			this.count(`rejected, ${prepared.code} also with an invalid tail`);
			return rejected(sql, prepared, this.target);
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
			return rejected(sql, prepared, this.target);
		}
		const isParserCode = this.target.parserCodes.has(prepared.code);
		this.count(
			`${isParserCode ? 'rejected' : 'accepted'} by the list, ${prepared.code} with procedure body ${wrapped.code}`,
		);
		return isParserCode ? rejected(sql, prepared, this.target) : { accepted: true };
	}

	async close() {
		await this.connection.end();
		await this.root?.close();
	}
}

const mysqlKnownAnswers: Array<[Statement, Answer]> = [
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
	...syntaxAnswers('MySQL'),
	[{ sql: 'SELECT 1\nFROM t\nWHERE x y' }, {
		accepted: false,
		code: 1064,
		message: syntaxMessage('MySQL', 'y', 3),
		position: 24,
	}],
	[{ sql: 'IF 1 THEN SELECT 1; END IF' }, {
		accepted: false,
		code: 1064,
		message: syntaxMessage('MySQL', 'IF 1 THEN SELECT 1; END IF', 1),
		position: 0,
	}],
	[{ sql: '\n SELECT 1 FROM t // x\n;' }, {
		accepted: false,
		code: 1064,
		message: syntaxMessage('MySQL', '// x', 1),
		position: 18,
	}],
	[{ sql: '/* only a comment */' }, { accepted: true }],
	[{ sql: '' }, { accepted: false, code: 1065, message: 'Query was empty', position: null }],
	[{ sql: 'SELECT abs(1, 2)' }, {
		accepted: false,
		code: 1582,
		message: "Incorrect parameter count in the call to native function 'abs'",
		position: null,
	}],
	[{ sql: 'SELECT 1 COLLATE no_such_collation' }, {
		accepted: false,
		code: 1273,
		message: "Unknown collation: 'no_such_collation'",
		position: null,
	}],
	[{ sql: 'SET no_such_variable = 1' }, {
		accepted: false,
		code: 1193,
		message: "Unknown system variable 'no_such_variable'",
		position: null,
	}],
];

function syntaxMessage(title: string, near: string, line: number): string {
	return `You have an error in your SQL syntax; check the manual that corresponds to your ${title} server version for the right syntax to use near '${near}' at line ${line}`;
}

/** The syntax errors whose answer is the same on MySQL and MariaDB, apart from the name of the product. */
export function syntaxAnswers(title: string): Array<[Statement, Answer]> {
	const answer = (near: string, line: number, position: number): Answer => ({
		accepted: false,
		code: 1064,
		message: syntaxMessage(title, near, line),
		position,
	});
	return [
		[{ sql: 'SELEC 1' }, answer('SELEC 1', 1, 0)],
		[{ sql: 'SELECT 1 FROM' }, answer('', 1, 13)],
		[{ sql: 'CREATE PROCEDURE p() BEGIN SELEC 1; END' }, answer('1; END', 1, 33)],
		[{ sql: 'LOCK TABLES t REED' }, answer('', 1, 18)],
		[{ sql: 'CREATE TABLE "t" (a int)' }, answer('"t" (a int)', 1, 13)],
		[{ sql: 'SELECT ?' }, answer('?', 1, 7)],
		[{ sql: 'SELECT ? FROM t' }, answer('? FROM t', 1, 7)],
	];
}

async function checkKnownAnswers(oracle: ParseOracle, target: OracleTarget) {
	for (const [statement, answer] of target.knownAnswers) {
		assert.deepEqual(await oracle.check(statement), answer, statement.sql);
	}
}

export const mysqlTarget: OracleTarget = {
	title: 'MySQL',
	servers,
	defaultSqlMode,
	parserCodes: mysqlParserCodes,
	cutMarker: '',
	knownAnswers: mysqlKnownAnswers,
	stateQueries: [
		"SELECT VARIABLE_NAME, VARIABLE_VALUE FROM performance_schema.global_variables WHERE VARIABLE_NAME NOT IN ('gtid_executed', 'gtid_purged') ORDER BY 1",
		'SELECT SCHEMA_NAME FROM information_schema.SCHEMATA ORDER BY 1',
		'SELECT user, host, authentication_string, account_locked FROM mysql.user ORDER BY 1, 2',
		'SELECT * FROM mysql.db ORDER BY 1, 2, 3',
		'SELECT ROUTINE_SCHEMA, ROUTINE_NAME FROM information_schema.ROUTINES ORDER BY 1, 2',
		'SELECT EVENT_SCHEMA, EVENT_NAME FROM information_schema.EVENTS ORDER BY 1, 2',
		"SELECT TABLE_SCHEMA, TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA NOT IN ('mysql', 'sys', 'performance_schema', 'information_schema') ORDER BY 1, 2",
		"SHOW GLOBAL STATUS LIKE 'Prepared_stmt_count'",
	],
};

// The state of the server that no statement may change.
async function snapshot(running: RunningServer, target: OracleTarget): Promise<string> {
	const root = await running.connect();
	const parts: unknown[] = [];
	for (const query of target.stateQueries) parts.push((await root.query(query))[0]);
	await root.end();
	return JSON.stringify(parts);
}

export interface Report {
	readonly version: string;
	readonly counts: Map<string, number>;
}

// Checks every statement on every server version, one server at a time.
// The connections work in parallel, and each keeps its own sql_mode.
export async function checkAll(
	statements: readonly Statement[],
	target: OracleTarget = mysqlTarget,
	connectionCount = 4,
): Promise<{ answers: Array<Record<string, Answer>>; reports: Report[] }> {
	const answers: Array<Record<string, Answer>> = statements.map(() => ({}));
	const reports: Report[] = [];
	for (const server of target.servers) {
		const running = await startServer(server);
		try {
			await ParseOracle.prepareServer(running);
			const before = await snapshot(running, target);
			const oracles = await Promise.all(
				Array.from({ length: connectionCount }, () => ParseOracle.open(running, target)),
			);
			await checkKnownAnswers(oracles[0], target);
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
			for (const oracle of oracles) {
				for (const [key, value] of oracle.counts) counts.set(key, (counts.get(key) ?? 0) + value);
			}
			await checkKnownAnswers(oracles[0], target);
			for (const oracle of oracles) await oracle.close();
			assert.equal(
				await snapshot(running, target),
				before,
				`A statement changed the state of ${target.title} ${server.version}.`,
			);
			reports.push({ version: server.version, counts });
		} finally {
			running.stop();
		}
	}
	return { answers, reports };
}

export function printReports(answers: Array<Record<string, Answer>>, reports: readonly Report[], title = 'MySQL') {
	for (const report of reports) {
		const accepted = answers.filter((byVersion) => byVersion[report.version].accepted).length;
		console.log(`${title} ${report.version}: ${accepted} accepted, ${answers.length - accepted} rejected`);
		for (const [key, value] of [...report.counts].sort((left, right) => right[1] - left[1])) {
			console.log(`  ${value}  ${key}`);
		}
	}
	const differing =
		answers.filter((byVersion) => new Set(Object.values(byVersion).map((answer) => answer.accepted)).size > 1).length;
	console.log(`Statements that some versions accept and others reject: ${differing}`);
}

/** Checks the statements of the input file of the command line and writes the answers to its output file. */
export async function main(target: OracleTarget, usage: string) {
	const [inputPath, outputPath] = process.argv.slice(2).map((path) => resolve(path));
	if (!inputPath || !outputPath) throw new Error(usage);
	const statements: Statement[] = JSON.parse(readFileSync(inputPath, 'utf8'));
	const { answers, reports } = await checkAll(statements, target);
	writeFileSync(outputPath, '[\n' + answers.map((answer) => JSON.stringify(answer)).join(',\n') + '\n]\n');
	printReports(answers, reports, target.title);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await main(mysqlTarget, 'Usage: node tests/mysql/conformance/oracle.ts input.json output.json');
}
