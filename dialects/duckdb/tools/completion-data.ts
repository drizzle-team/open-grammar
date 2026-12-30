// Writes the built-in functions of DuckDB into dialects/duckdb/src/completion/data.ts, from duckdb_functions() of the
// DuckDB of the development dependency @duckdb/node-api, with the extensions that this build loads by itself.
//
// node dialects/duckdb/tools/completion-data.ts

import { DuckDBInstance } from '@duckdb/node-api';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryDir = resolve(fileURLToPath(import.meta.url), '..', '..', '..', '..');
const instance = await DuckDBInstance.create(':memory:', {
	autoinstall_known_extensions: 'false',
	autoload_known_extensions: 'false',
});
const connection = await instance.connect();
const version = String((await connection.runAndReadAll('SELECT version()')).getRows()[0][0]);
const extensions =
	(await connection.runAndReadAll('SELECT extension_name FROM duckdb_extensions() WHERE loaded ORDER BY 1')).getRows()
		.map((row) => String(row[0]));
const rows = (await connection.runAndReadAll(
	"SELECT DISTINCT lower(function_name), function_type FROM duckdb_functions() WHERE function_name NOT LIKE '\\_\\_%' ESCAPE '\\' ORDER BY 1, 2",
)).getRows();
const lines = rows.map(([name, type]) => `\t[${JSON.stringify(name)}, ${JSON.stringify(type)}],`);
const text =
	`// This file is written by \`node dialects/duckdb/tools/completion-data.ts\` from DuckDB ${version} with the extensions ${
		extensions.join(', ')
	}. Do not edit it.

/** The kind of a function: \`table\` and \`table_macro\` stand in FROM, \`pragma\` after PRAGMA, and the others in expressions. */
export type FunctionType = 'scalar' | 'aggregate' | 'window' | 'macro' | 'table' | 'table_macro' | 'pragma';

/** The built-in functions in lower case, each with its kind. A name with several kinds has an entry for each. */
export const builtInFunctions: readonly (readonly [name: string, type: FunctionType])[] = [
${lines.join('\n')}
];
`;
writeFileSync(join(repositoryDir, 'dialects', 'duckdb', 'src', 'completion', 'data.ts'), text);
console.log(`${rows.length} functions of DuckDB ${version}.`);
