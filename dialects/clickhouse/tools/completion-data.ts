// Writes the names of the server into dialects/clickhouse/src/completion/data.ts, from tests/clickhouse/conformance/catalog.json,
// which `node tests/clickhouse/conformance/catalog.ts` reads from the pinned server: the functions with their case
// sensitivity, the aggregate functions and their combinators, the table functions, the engines, the data types, the
// formats, the settings, the codecs and the virtual columns.
//
// node dialects/clickhouse/tools/completion-data.ts

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryDir = resolve(fileURLToPath(import.meta.url), '..', '..', '..', '..');

interface Catalog {
	readonly version: string;
	readonly functions: readonly {
		readonly name: string;
		readonly caseInsensitive: boolean;
		readonly isAggregate: boolean;
	}[];
	readonly combinators: readonly string[];
	readonly tableFunctions: readonly string[];
	readonly engines: readonly string[];
	readonly dataTypes: readonly { readonly name: string; readonly caseInsensitive: boolean }[];
	readonly settings: readonly string[];
	readonly formats: readonly { readonly name: string; readonly isInput: boolean; readonly isOutput: boolean }[];
	readonly codecs: readonly string[];
	readonly virtualColumns: readonly string[];
}

const catalog = JSON.parse(
	readFileSync(join(repositoryDir, 'tests/clickhouse/conformance/catalog.json'), 'utf8'),
) as Catalog;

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
const list = (comment: string, name: string, names: readonly string[]): string =>
	`/** ${comment} */\nexport const ${name}: readonly string[] = [\n${lines(names)}\n];\n`;
const text =
	`// This file is written by \`node dialects/clickhouse/tools/completion-data.ts\` from the catalog of ClickHouse ${catalog.version}. Do not edit it.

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

${
		list(
			'The aggregate functions of system.functions.',
			'aggregateFunctions',
			catalog.functions.filter((item) => item.isAggregate).map((item) => item.name),
		)
	}
${
		list(
			'The combinators of system.aggregate_function_combinators, which follow the name of an aggregate function, as sumIf.',
			'combinators',
			catalog.combinators,
		)
	}
${list('The engines of system.table_engines.', 'engines', catalog.engines)}
${
		list(
			'The data types of system.data_type_families whose name compares with its case.',
			'caseSensitiveTypes',
			catalog.dataTypes.filter((item) => !item.caseInsensitive).map((item) => item.name),
		)
	}
${
		list(
			'The data types of system.data_type_families whose name compares without regard to case.',
			'caseInsensitiveTypes',
			catalog.dataTypes.filter((item) => item.caseInsensitive).map((item) => item.name),
		)
	}
${
		list(
			'The formats of system.formats that read the data of INSERT.',
			'inputFormats',
			catalog.formats.filter((item) => item.isInput).map((item) => item.name),
		)
	}
${
		list(
			'The formats of system.formats that write the result of a query.',
			'outputFormats',
			catalog.formats.filter((item) => item.isOutput).map((item) => item.name),
		)
	}
${list('The settings of system.settings.', 'settings', catalog.settings)}
${list('The codecs of system.codecs.', 'codecs', catalog.codecs)}
${
		list(
			'The virtual columns of the engines, which a table has without a definition.',
			'virtualColumns',
			catalog.virtualColumns,
		)
	}`;
writeFileSync(join(repositoryDir, 'dialects/clickhouse/src/completion/data.ts'), text);
console.log(
	`${
		sensitive.length + insensitive.length
	} functions, ${catalog.tableFunctions.length} table functions, ${catalog.settings.length} settings`,
);
