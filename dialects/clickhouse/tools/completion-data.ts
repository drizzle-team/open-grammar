// Writes the names of the server into dialects/clickhouse/src/completion/data.ts, from tests/clickhouse/conformance/catalog.json,
// which `node tests/clickhouse/conformance/catalog.ts` reads from the pinned server: the functions of system.functions with
// their case sensitivity, and the table functions of system.table_functions.
//
// node dialects/clickhouse/tools/completion-data.ts

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryDir = resolve(fileURLToPath(import.meta.url), '..', '..', '..', '..');

interface Catalog {
	readonly version: string;
	readonly functions: readonly { readonly name: string; readonly caseInsensitive: boolean }[];
	readonly tableFunctions: readonly string[];
}

const catalog = JSON.parse(readFileSync(join(repositoryDir, 'tests/clickhouse/conformance/catalog.json'), 'utf8')) as Catalog;

/** The names as a list of string literals, with about 120 characters on a line. */
function lines(names: readonly string[]): string {
	const result: string[] = [];
	let line = '';
	for (const name of names) {
		const item = `${JSON.stringify(name).replaceAll('"', "'")},`;
		if (line.length + item.length > 120) {
			result.push(line.trimEnd());
			line = '';
		}
		line += `${item} `;
	}
	if (line !== '') result.push(line.trimEnd());
	return result.map((text) => `\t${text}`).join('\n');
}

const sensitive = catalog.functions.filter((item) => !item.caseInsensitive).map((item) => item.name);
const insensitive = catalog.functions.filter((item) => item.caseInsensitive).map((item) => item.name);
const text = `// This file is written by \`node dialects/clickhouse/tools/completion-data.ts\` from the catalog of ClickHouse ${catalog.version}. Do not edit it.

/** The functions of system.functions whose name compares with its case. */
export const caseSensitiveFunctions: readonly string[] = [
${lines(sensitive)}
];

/** The functions of system.functions whose name compares without regard to case. */
export const caseInsensitiveFunctions: readonly string[] = [
${lines(insensitive)}
];

/** The table functions of system.table_functions. Their names compare with their case. */
export const tableFunctions: readonly string[] = [
${lines(catalog.tableFunctions)}
];
`;
writeFileSync(join(repositoryDir, 'dialects/clickhouse/src/completion/data.ts'), text);
console.log(`${sensitive.length + insensitive.length} functions, ${catalog.tableFunctions.length} table functions`);
