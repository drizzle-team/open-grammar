// Writes the names that the MySQL completion offers into dialects/mysql/src/completion/data.ts, from the servers of
// tests/mysql/conformance/servers.ts.
//
// node dialects/mysql/tools/completion-data.ts
//
// - The functions are the topics of the help tables (mysql.help_topic) in the categories of functions, kept when the server
//   takes a call of it: PREPARE of `SELECT name()`, `name(1)` or `name(1, 2)` succeeds or
//   fails with another error than 1064 (syntax) and 1305 (no such function). The internal functions of the data dictionary,
//   the loadable functions and the functions of MySQL Enterprise are left out, because a call of them fails. The file keeps
//   no category: the help tables put the JSON functions under "MBR Functions" in all three versions, and the vector functions
//   of 9.7.4 under "Window Functions".
// - The engines of SHOW ENGINES that the server supports, the character sets of SHOW CHARACTER SET and the collations of
//   SHOW COLLATION.
// - The system variables of performance_schema.global_variables and session_variables. The session list holds the global
//   variables too, so the scope comes from `SELECT @@global.name` and `SELECT @@session.name`: the server rejects the
//   scope that a variable does not have (error 1238).
// - The privileges of SHOW PRIVILEGES, the static and the dynamic ones, in upper case.

import type mysql from 'mysql2/promise';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { servers, startServer } from '../../../tests/mysql/conformance/servers.ts';

const repositoryDir = resolve(fileURLToPath(import.meta.url), '..', '..', '..', '..');
const leftOutCategories = new Set(['Internal Functions', 'Loadable Functions', 'Enterprise Encryption Functions']);

interface ServerNames {
	readonly functions: Map<string, string>;
	readonly engines: string[];
	readonly characterSets: string[];
	readonly collations: string[];
	readonly variables: Map<string, 'global' | 'session' | 'both'>;
	readonly privileges: string[];
}

async function rowsOf(connection: mysql.Connection, sql: string): Promise<Record<string, unknown>[]> {
	const [rows] = await connection.query(sql);
	return rows as Record<string, unknown>[];
}

async function isCallable(connection: mysql.Connection, name: string): Promise<boolean> {
	for (const call of [`${name}()`, `${name}(1)`, `${name}(1, 2)`]) {
		try {
			await connection.query(`PREPARE sql_data_probe FROM ${connection.escape(`SELECT ${call}`)}`);
			return true;
		} catch (error) {
			const code = (error as { errno?: number }).errno;
			if (code !== 1064 && code !== 1305) return true;
		}
	}
	return false;
}

async function namesOf(version: string): Promise<ServerNames> {
	const server = servers.find((candidate) => candidate.version === version) as (typeof servers)[number];
	const running = await startServer(server);
	const connection = await running.connect();
	try {
		await connection.query('CREATE DATABASE IF NOT EXISTS sql_data_probe');
		await connection.query('USE sql_data_probe');
		const topics = await rowsOf(
			connection,
			"select t.name as name, c.name as category from mysql.help_topic t join mysql.help_category c on c.help_category_id = t.help_category_id where c.name like '%Function%' or c.name like '%Constructor%' or c.name in ('Comparison Operators', 'GTID', 'MBR') order by t.name",
		);
		const functions = new Map<string, string>();
		for (const topic of topics) {
			const category = String(topic.category);
			const match = /^([A-Z_][A-Z0-9_]*)(?: FUNCTION)?$/.exec(String(topic.name));
			if (match === null || leftOutCategories.has(category) || functions.has(match[1])) continue;
			if (await isCallable(connection, match[1])) functions.set(match[1], category);
		}
		const engines = (await rowsOf(connection, 'SHOW ENGINES')).filter((row) => row.Support !== 'NO').map((row) =>
			String(row.Engine)
		);
		const characterSets = (await rowsOf(connection, 'SHOW CHARACTER SET')).map((row) => String(row.Charset));
		const collations = (await rowsOf(connection, 'SHOW COLLATION')).map((row) => String(row.Collation));
		const names = (await rowsOf(
			connection,
			'select variable_name as name from performance_schema.global_variables union select variable_name from performance_schema.session_variables',
		)).map((row) => String(row.name).toLowerCase());
		const variables = new Map<string, 'global' | 'session' | 'both'>();
		const hasScope = async (scope: string, name: string): Promise<boolean> => {
			try {
				await connection.query(`SELECT @@${scope}.${name}`);
				return true;
			} catch (error) {
				if ((error as { errno?: number }).errno === 1238) return false;
				throw error;
			}
		};
		for (const name of [...new Set(names)].sort()) {
			const [isGlobal, isSession] = [await hasScope('global', name), await hasScope('session', name)];
			variables.set(name, isGlobal && isSession ? 'both' : isGlobal ? 'global' : 'session');
		}
		const privileges = (await rowsOf(connection, 'SHOW PRIVILEGES')).map((row) => String(row.Privilege).toUpperCase());
		await connection.query('DROP DATABASE sql_data_probe');
		return { functions, engines, characterSets, collations, variables, privileges };
	} finally {
		await connection.end();
		running.stop();
	}
}

const versions = servers.map((server) => server.version);
const found: ServerNames[] = [];
for (const version of versions) found.push(await namesOf(version));

/** The versions that have an entry, as a bit for each version in the order of `versions`. */
const maskOf = (has: (names: ServerNames) => boolean): number =>
	found.reduce((mask, names, index) => (has(names) ? mask | (1 << index) : mask), 0);
const sorted = (lists: (names: ServerNames) => Iterable<string>): string[] =>
	[...new Set(found.flatMap((names) => [...lists(names)]))].sort();

const functionNames = sorted((names) => names.functions.keys());
const functionEntries = functionNames.map((name) => `\t['${name}', ${maskOf((names) => names.functions.has(name))}],`);
const variableEntries = sorted((names) => names.variables.keys()).map((name) => {
	const scope = found.map((names) => names.variables.get(name)).filter((value) => value !== undefined).at(-1) as string;
	return `\t['${name}', '${scope}', ${maskOf((names) => names.variables.has(name))}],`;
});
const list = (names: readonly string[]): string => {
	const lines: string[] = [];
	let line = '';
	for (const name of names) {
		const item = `'${name}', `;
		if (line.length + item.length > 140) {
			lines.push(line.trimEnd());
			line = '';
		}
		line += item;
	}
	lines.push(line.trimEnd());
	return lines.map((text) => `\t${text}`).join('\n');
};

writeFileSync(
	join(repositoryDir, 'dialects', 'mysql', 'src', 'completion', 'data.ts'),
	`// This file is written by \`node dialects/mysql/tools/completion-data.ts\` from the servers ${
		versions.join(', ')
	}. Do not edit it.

/** The supported versions, in the order of the bits of the version masks below. */
export const dataVersions: readonly string[] = ${JSON.stringify(versions).replaceAll(',', ', ')};

/** The built-in functions of the help tables: the name and the mask of the versions that have it. */
export const serverFunctions: readonly (readonly [name: string, versions: number])[] = [
${functionEntries.join('\n')}
];

/** The storage engines that a server supports, in any version. */
export const engines: readonly string[] = [
${list(sorted((names) => names.engines))}
];

/** The character sets, in any version. */
export const characterSets: readonly string[] = [
${list(sorted((names) => names.characterSets))}
];

/** The collations, in any version. */
export const collations: readonly string[] = [
${list(sorted((names) => names.collations))}
];

/** The privileges of SHOW PRIVILEGES, in any version. */
export const privileges: readonly string[] = [
${list(sorted((names) => names.privileges))}
];

/** The system variables: the name, the scopes that have it and the mask of the versions that have it. */
export const systemVariables: readonly (readonly [name: string, scope: 'global' | 'session' | 'both', versions: number])[] = [
${variableEntries.join('\n')}
];
`,
);
