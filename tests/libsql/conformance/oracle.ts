// Writes the answers of libSQL into tests/libsql/conformance/oracle.json, and prints where the libSQL dialect differs from them.
//
// node tests/libsql/conformance/oracle.ts <directory>
//
// The directory holds the npm package `libsql` in node_modules (`npm install --prefix <directory> libsql`). The package runs
// libSQL in the process, and it is no dependency of this repository. Its libSQL is a release on SQLite 3.45.1, so the file
// holds only statements whose syntax that release and the dialect share. Each answer is true when `prepare` passes the parser
// of libSQL, or the message of the parser. An error after the parse, such as `no such table` or a missing WebAssembly runtime
// for CREATE FUNCTION, counts as true, because the parser accepted the statement.

import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { parse } from '../../../dialects/libsql/src/index.ts';
import { isParserMessage } from '../../sqlite/conformance/oracle.ts';

export const answersPath = new URL('./oracle.json', import.meta.url);

/** A statement with the answer of libSQL. */
export type LibsqlAnswer = readonly [sql: string, answer: true | string];

export function readAnswers(): LibsqlAnswer[] {
	return JSON.parse(readFileSync(answersPath, 'utf8')) as LibsqlAnswer[];
}

/** The answers where the first error of the dialect, or its absence, differs from libSQL. */
export function findDifferences(
	answers: readonly LibsqlAnswer[],
): { readonly sql: string; readonly libsql: true | string; readonly ours: true | string }[] {
	return answers
		.map(([sql, libsql]) => ({ sql, libsql, ours: parse(sql).errors[0]?.message ?? (true as const) }))
		.filter((item) => item.ours !== item.libsql);
}

interface PreparingDatabase {
	prepare(sql: string): unknown;
}

if (import.meta.main) {
	const dir = process.argv[2];
	if (dir === undefined) throw new Error('Give the directory in which `npm install libsql` ran.');
	const Database = createRequire(join(dir, 'package.json'))('libsql') as new(path: string) => PreparingDatabase;
	const answers = readAnswers().map(([sql]): LibsqlAnswer => {
		try {
			new Database(':memory:').prepare(sql);
			return [sql, true];
		} catch (error) {
			const message = (error as Error).message;
			return [sql, isParserMessage(message, sql) ? message : true];
		}
	});
	writeFileSync(answersPath, `[\n${answers.map((answer) => `\t${JSON.stringify(answer)}`).join(',\n')}\n]\n`);
	const differences = findDifferences(answers);
	console.log(`${answers.length} statements, ${differences.length} differ from libSQL.`);
	for (const item of differences) console.log(JSON.stringify(item));
}
