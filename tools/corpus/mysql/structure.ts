// Shows how each MySQL server version groups the operators of an
// expression. The server stores a view with every operator in parentheses,
// so the text of SHOW CREATE VIEW shows the grouping.
//
// Usage: node tools/corpus/mysql/structure.ts [cases.json]
// The default is test/conformance/mysql/structure.json. Each case is
// { expression, sqlMode? } over the varchar columns a, b, c and d. The tool
// writes the printed text of each version into the "printed" field.

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type mysql from 'mysql2/promise';
import { defaultSqlMode } from './oracle.ts';
import { servers, startServer } from './servers.ts';

interface StructureCase {
	readonly expression: string;
	readonly sqlMode?: string;
	printed?: Record<string, string>;
}

const database = 'sql_oracle_structure';

async function main() {
	const path = resolve(process.argv[2] ?? join(import.meta.dirname, '..', '..', '..', 'test', 'conformance', 'mysql', 'structure.json'));
	const cases: StructureCase[] = JSON.parse(readFileSync(path, 'utf8'));
	for (const server of servers) {
		const running = await startServer(server);
		try {
			const root = await running.connect();
			await root.query(`CREATE DATABASE ${database}`);
			await root.query(`USE ${database}`);
			await root.query('CREATE TABLE t (a varchar(20), b varchar(20), c varchar(20), d varchar(20))');
			for (const structureCase of cases) {
				await root.query(`SET SESSION sql_mode = '${structureCase.sqlMode ?? defaultSqlMode}'`);
				await root.query(`CREATE OR REPLACE VIEW v AS SELECT ${structureCase.expression} AS e FROM t`);
				const [rows] = await root.query<mysql.RowDataPacket[]>('SHOW CREATE VIEW v');
				const definition: string = rows[0]['Create View'];
				const printed = /AS select (.*) AS `e` from `t`$/.exec(definition)?.[1];
				if (printed === undefined) throw new Error(`The view definition has an unexpected form: ${definition}`);
				structureCase.printed = { ...structureCase.printed, [server.version]: printed.replaceAll('`t`.', '') };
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
		console.log(`${structureCase.expression}${mode}  =>  ${[...texts].join('  |  ')}`);
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
