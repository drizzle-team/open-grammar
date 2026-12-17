// Writes the built-in functions and the table functions of the SQLite of node:sqlite into src/sqlite/completion/functions.ts.
//
// node tools/sqlite-functions.ts
//
// The functions come from `pragma function_list`, without the operators `->` and `->>`. The table functions are the modules of
// `pragma module_list`, the JSON table functions and a `pragma_` function for each pragma of `pragma pragma_list`, each kept only
// when SQLite prepares `SELECT * FROM <name>` with it, so that it works without CREATE VIRTUAL TABLE.

import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const repositoryDir = resolve(fileURLToPath(import.meta.url), '..', '..');
const database = new DatabaseSync(':memory:');
const namesOf = (sql: string): string[] => (database.prepare(sql).all() as { name: string }[]).map((row) => row.name);

const version = (database.prepare('select sqlite_version() as version').get() as { version: string }).version;
const functions = [...new Set(namesOf('select name from pragma_function_list order by name'))].filter((name) => /^[a-z_][a-z0-9_]*$/.test(name));
const candidates = [...namesOf('select name from pragma_module_list'), 'json_each', 'json_tree', 'jsonb_each', 'jsonb_tree', ...namesOf('select name from pragma_pragma_list').map((name) => `pragma_${name}`)];
const tableFunctions = [...new Set(candidates)].sort().filter((name) => {
	try {
		database.prepare(`select * from ${name}`);
		return true;
	} catch {
		return false;
	}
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
	join(repositoryDir, 'src', 'sqlite', 'completion', 'functions.ts'),
	`// This file is written by \`node tools/sqlite-functions.ts\` from node:sqlite with SQLite ${version}. Do not edit it.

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
console.log(`${functions.length} functions and ${tableFunctions.length} table functions of SQLite ${version}`);
