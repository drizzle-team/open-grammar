// Asks a SingleStore server whether it accepts each statement of statements.json, page by page, without running the
// statement. See tests/singlestore/conformance/README.md: nobody has run this tool yet, so its method is unchecked.
//
// Usage: node tests/singlestore/conformance/oracle.ts output.json
// The connection comes from the environment: SINGLESTORE_HOST (default 127.0.0.1), SINGLESTORE_PORT (default 3306),
// SINGLESTORE_USER (default root) and SINGLESTORE_PASSWORD. Nothing of it is written to a file.

import mysql from 'mysql2/promise';
import { readFileSync, writeFileSync } from 'node:fs';
import { tokenize } from '../../../dialects/singlestore/src/index.ts';

export type Answer =
	| { readonly accepted: true }
	| { readonly accepted: false; readonly code: number; readonly message: string }
	/** The method cannot decide the statement: the server gave an error that is no syntax error, or a body cannot hold it. */
	| { readonly accepted: null; readonly code: number | null; readonly message: string };

export interface PageStatements {
	readonly page: string;
	readonly statements: readonly string[];
}

/** The way to ask the server for a parse that runs nothing. The self-test chooses the first one that works. */
type Method = 'prepare' | 'procedure';

const syntaxErrorCode = 1064;
const procedureName = 'sql_oracle_probe';

/** Statements that every SingleStore version of the docs accepts and rejects, for the self-test of a method. */
const selfTest: readonly { readonly sql: string; readonly isAccepted: boolean }[] = [
	{ sql: 'SELECT 1', isAccepted: true },
	{ sql: 'SELECT CONCAT(1, 2) AS a', isAccepted: true },
	{ sql: 'SELECT FROM WHERE', isAccepted: false },
	{ sql: 'SELECT 1 +', isAccepted: false },
];

function isServerError(error: unknown): error is { errno: number; sqlMessage: string } {
	return typeof error === 'object' && error !== null && typeof (error as { errno?: unknown }).errno === 'number'
		&& typeof (error as { sqlMessage?: unknown }).sqlMessage === 'string';
}

function environment(name: string, fallback?: string): string {
	const value = process.env[name] ?? fallback;
	if (value === undefined) {
		throw new Error(
			`The variable ${name} is not set. Set it to the ${
				name.slice('SINGLESTORE_'.length).toLowerCase()
			} of the SingleStore server, then run the tool again.`,
		);
	}
	return value;
}

/**
 * The answer for one statement. `prepare` sends the statement with COM_STMT_PREPARE, which parses it and runs nothing.
 * `procedure` puts the statement into the body of a temporary procedure, which the server parses when it creates the
 * procedure, and does not call it.
 */
async function ask(connection: mysql.Connection, method: Method, sql: string): Promise<Answer> {
	if (method === 'procedure' && isProgram(sql)) {
		return {
			accepted: null,
			code: null,
			message: 'A body cannot hold this statement, so a temporary procedure cannot decide it.',
		};
	}
	try {
		if (method === 'prepare') {
			const statement = await connection.prepare(sql);
			statement.close();
		} else {
			await connection.query(`CREATE OR REPLACE TEMPORARY PROCEDURE ${procedureName}() AS BEGIN ${sql}; END`);
		}
		return { accepted: true };
	} catch (error) {
		if (!isServerError(error)) throw error;
		return { accepted: error.errno === syntaxErrorCode ? false : null, code: error.errno, message: error.sqlMessage };
	}
}

/** A routine or an anonymous block, which the body of a procedure cannot hold. */
function isProgram(sql: string): boolean {
	const kinds = tokenize(sql).tokens.filter((token) => !token.isTrivia).map((token) => token.kind);
	if (kinds[0] === 'DO') return true;
	return ['CREATE', 'ALTER', 'DROP'].includes(kinds[0])
		&& kinds.slice(1, 6).some((kind) => kind === 'PROCEDURE' || kind === 'FUNCTION' || kind === 'AGGREGATE');
}

async function chooseMethod(connection: mysql.Connection): Promise<Method> {
	for (const method of ['prepare', 'procedure'] as const) {
		const answers = await Promise.all(selfTest.map(async (item) => (await ask(connection, method, item.sql)).accepted));
		if (answers.every((accepted, index) => accepted === selfTest[index].isAccepted)) return method;
	}
	throw new Error(
		'Neither PREPARE nor a temporary procedure gives the expected answers of the self-test. Find another way to parse without running, then change this tool.',
	);
}

async function main(): Promise<void> {
	const output = process.argv[2];
	if (output === undefined) {
		throw new Error('Give the path of the output file: node tests/singlestore/conformance/oracle.ts output.json');
	}
	const pages = JSON.parse(readFileSync(new URL('statements.json', import.meta.url), 'utf8')) as PageStatements[];
	const connection = await mysql.createConnection({
		host: environment('SINGLESTORE_HOST', '127.0.0.1'),
		port: Number(environment('SINGLESTORE_PORT', '3306')),
		user: environment('SINGLESTORE_USER', 'root'),
		password: environment('SINGLESTORE_PASSWORD'),
	});
	try {
		const [rows] = await connection.query('SELECT @@memsql_version AS version, @@warn_level AS warnLevel');
		const { version, warnLevel } = (rows as { version: string; warnLevel: string }[])[0];
		const method = await chooseMethod(connection);
		const results = [];
		for (const { page, statements } of pages) {
			const answers = [];
			for (const sql of statements) answers.push({ sql, answer: await ask(connection, method, sql) });
			results.push({ page, answers });
		}
		writeFileSync(output, `${JSON.stringify({ version, warnLevel, method, pages: results }, null, '\t')}\n`);
		const undecided = results.flatMap((item) => item.answers).filter((item) => item.answer.accepted === null).length;
		console.log(
			`SingleStore ${version}, warn_level ${warnLevel}, method ${method}: wrote ${results.length} pages to ${output}, ${undecided} statements undecided.`,
		);
	} finally {
		await connection.end();
	}
}

if (import.meta.main) await main();
