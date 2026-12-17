// Writes the built-in functions and the table functions of the SQLite of tools/sqlite-database.ts into
// src/sqlite/completion/functions.ts.
//
// node tools/sqlite-functions.ts
//
// The functions come from `pragma function_list`, without the operators `->` and `->>`, and without `unknown`, which only
// the option SQLITE_ENABLE_UNKNOWN_SQL_FUNCTION of the package adds. The table functions are the modules of
// `pragma module_list`, the JSON table functions and a `pragma_` function for each pragma of `pragma pragma_list`, each kept only
// when SQLite prepares `SELECT * FROM <name>` with it, so that it works without CREATE VIRTUAL TABLE.

import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './sqlite-database.ts';

const repositoryDir = resolve(fileURLToPath(import.meta.url), '..', '..');
const database = openDatabase();
const namesOf = (sql: string): string[] => (database.rows(sql) as { name: string }[]).map((row) => row.name);

/** The default build of SQLite has these, and the package is built without them. */
const omittedFunctions = ['load_extension'];
const omittedTableFunctions = ['pragma_default_cache_size', 'pragma_encoding'];

const version = database.value('select sqlite_version()');
const functions = [...new Set([...namesOf('select name from pragma_function_list'), ...omittedFunctions])].sort().filter((name) => /^[a-z_][a-z0-9_]*$/.test(name) && name !== 'unknown');
const candidates = [...namesOf('select name from pragma_module_list'), 'json_each', 'json_tree', 'jsonb_each', 'jsonb_tree', ...namesOf('select name from pragma_pragma_list').map((name) => `pragma_${name}`)];
const tableFunctions = [...new Set([...candidates.filter((name) => database.prepare(`select * from ${name}`).message === null), ...omittedTableFunctions])].sort();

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
	join(repositoryDir, 'src', 'sqlite', 'completion', 'functions.ts'),
	`// This file is written by \`node tools/sqlite-functions.ts\` from @sqlite.org/sqlite-wasm with SQLite ${String(version)}. Do not edit it.

/** The functions of \`pragma function_list\`: the scalar, aggregate and window functions. */
export const builtInFunctions: readonly string[] = [
${list(functions)}
];

/** The table functions that a query can call in FROM without CREATE VIRTUAL TABLE. */
export const tableFunctions: readonly string[] = [
${list(tableFunctions)}
];
`,
);
console.log(`${functions.length} functions and ${tableFunctions.length} table functions of SQLite ${String(version)}`);
