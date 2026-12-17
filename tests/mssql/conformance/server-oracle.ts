// Asks the real SQL Server about each text of corpus.json and writes
// server-oracle.json, in the same order. The server parses each batch under
// SET PARSEONLY ON and compiles it under SET NOEXEC ON, and it runs nothing.
//
// Usage: node tests/mssql/conformance/server-oracle.ts

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeJsonLines, type Entry, type OracleEntry } from './port.ts';
import { withJudge, type Judge, type ServerAnswer } from './servers.ts';

/** `true` for an accepted text, the errors as `[number, line]` otherwise, or `"skipped"`. */
export type ServerVerdict = true | Array<[number, number]> | 'skipped';
export interface ServerOracleEntry {
	parseonly: ServerVerdict;
	noexec: ServerVerdict;
	/** The answer under PARSEONLY without quoted identifiers, for a text whose ScriptDOM answer depends on the setting. */
	parseonlyOff?: ServerVerdict;
}

const verdictOf = (answer: ServerAnswer): ServerVerdict => ('skipped' in answer ? 'skipped' : answer.accepted ? true : answer.errors.map((error) => [error.number, error.line]));

// The state that no text may change: the databases, the logins and the objects of master.
async function snapshot(judge: Judge): Promise<string> {
	const rows = await judge.query(
		"SELECT 'database', name FROM sys.databases UNION ALL SELECT 'login', name FROM sys.server_principals UNION ALL SELECT 'object', name FROM master.sys.objects WHERE is_ms_shipped = 0 ORDER BY 1, 2",
	);
	return JSON.stringify(rows);
}

const entries: Entry[] = JSON.parse(readFileSync(join(import.meta.dirname, 'corpus.json'), 'utf8'));
const oracle: OracleEntry[] = JSON.parse(readFileSync(join(import.meta.dirname, 'corpus-oracle.json'), 'utf8'));
const answers: ServerOracleEntry[] = [];
await withJudge(
	async (judge) => {
		const before = await snapshot(judge);
		for (const [index, entry] of entries.entries()) {
			const answer: ServerOracleEntry = {
				parseonly: verdictOf(await judge.server(entry.sql, { mode: 'parseonly' })),
				noexec: verdictOf(await judge.server(entry.sql, { mode: 'noexec' })),
			};
			if (oracle[index].quotedIdentifierOff) answer.parseonlyOff = verdictOf(await judge.server(entry.sql, { mode: 'parseonly', quotedIdentifier: false }));
			answers.push(answer);
			if (index % 500 === 0) console.log(`${index} of ${entries.length}`);
		}
		assert.equal(await snapshot(judge), before, 'A text changed the server.');
	},
	{ server: true },
);
writeJsonLines(join(import.meta.dirname, 'server-oracle.json'), answers);

const agree = answers.filter((answer, index) => answer.parseonly !== 'skipped' && (answer.parseonly === true) === oracle[index].answer.accepted).length;
const skipped = answers.filter((answer) => answer.parseonly === 'skipped').length;
console.log(`${entries.length} texts, ${skipped} skipped, ${agree} with the same verdict under PARSEONLY as ScriptDOM 170.`);
