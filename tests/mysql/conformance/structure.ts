// Shows how each MySQL server version groups the operators of an
// expression and the joins of a FROM clause. The server stores a view with
// every operator and every join in parentheses, so the text of SHOW CREATE
// VIEW shows the grouping.
//
// Usage: node tests/mysql/conformance/structure.ts [cases.json]
// The default is tests/mysql/conformance/structure.json. Each case is
// { expression, sqlMode? } over the varchar columns a, b, c and d of the
// table t, or { from } over the tables a, b, c and d, which have the columns
// id, ax, bx, cx or dx, and the tables n1 (k, x), n2 (k, y) and n3 (x, y, z).
// tests/mysql/conformance/joins.json holds the cases of joins. The tool writes
// the printed text of each version into the "printed" field.

import type mysql from 'mysql2/promise';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultSqlMode } from './oracle.ts';
import { type Server, servers, startServer } from './servers.ts';

interface StructureCase {
	readonly expression?: string;
	readonly from?: string;
	readonly sqlMode?: string;
	printed?: Record<string, string>;
}

const database = 'sql_oracle_structure';

/** Writes the printed text of each server into the cases of the file. The MariaDB tool gives its own servers and mode. */
export async function writeStructure(
	path: string,
	targetServers: readonly Server[] = servers,
	sqlMode = defaultSqlMode,
) {
	const cases: StructureCase[] = JSON.parse(readFileSync(path, 'utf8'));
	for (const server of targetServers) {
		const running = await startServer(server);
		try {
			const root = await running.connect();
			await root.query(`CREATE DATABASE ${database}`);
			await root.query(`USE ${database}`);
			await root.query('CREATE TABLE t (a varchar(20), b varchar(20), c varchar(20), d varchar(20))');
			for (const name of ['a', 'b', 'c', 'd']) await root.query(`CREATE TABLE ${name} (id int, ${name}x int)`);
			await root.query('CREATE TABLE n1 (k int, x int)');
			await root.query('CREATE TABLE n2 (k int, y int)');
			await root.query('CREATE TABLE n3 (x int, y int, z int)');
			for (const structureCase of cases) {
				await root.query(`SET SESSION sql_mode = '${structureCase.sqlMode ?? sqlMode}'`);
				const query = structureCase.from === undefined
					? `SELECT ${structureCase.expression} AS e FROM t`
					: `SELECT 1 AS e FROM ${structureCase.from}`;
				await root.query(`CREATE OR REPLACE VIEW v AS ${query}`);
				const [rows] = await root.query<mysql.RowDataPacket[]>('SHOW CREATE VIEW v');
				const definition: string = rows[0]['Create View'];
				const printed =
					(structureCase.from === undefined ? /AS select (.*) AS `e` from `t`$/ : /AS select 1 AS `e` from (.*)$/).exec(
						definition,
					)?.[1];
				if (printed === undefined) throw new Error(`The view definition has an unexpected form: ${definition}`);
				structureCase.printed = {
					...structureCase.printed,
					[server.version]: structureCase.from === undefined ? printed.replaceAll('`t`.', '') : printed,
				};
			}
			await root.query(`DROP DATABASE ${database}`);
			await root.end();
		} finally {
			running.stop();
		}
	}
	writeFileSync(path, '[\n' + cases.map((structureCase) => JSON.stringify(structureCase)).join(',\n') + '\n]\n');
	for (const structureCase of cases) {
		const texts = new Set(Object.values(structureCase.printed!));
		const mode = structureCase.sqlMode ? ` [${structureCase.sqlMode}]` : '';
		console.log(`${structureCase.expression ?? structureCase.from}${mode}  =>  ${[...texts].join('  |  ')}`);
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await writeStructure(resolve(process.argv[2] ?? join(import.meta.dirname, 'structure.json')));
}
