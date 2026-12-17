// Writes the names that the server knows into
// tests/clickhouse/conformance/catalog.json: the functions and the data types
// with their case sensitivity, the table functions, the table engines, the
// settings and the formats. It stores names only.
//
// Usage: node tests/clickhouse/conformance/catalog.ts

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { server, startServer, type RunningServer } from './servers.ts';

async function rows(running: RunningServer, query: string): Promise<Array<Record<string, string | number>>> {
	const result = await running.query(`${query} FORMAT JSONEachRow`);
	assert.equal(result.status, 200, result.text);
	return result.text
		.split('\n')
		.filter((line) => line.length > 0)
		.map((line) => JSON.parse(line));
}

const byName = <T extends { name: string }>(left: T, right: T) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0);

async function names(running: RunningServer, table: string): Promise<string[]> {
	return (await rows(running, `SELECT name FROM system.${table}`)).map((row) => String(row.name)).sort();
}

async function caseSensitivity(running: RunningServer, table: string) {
	return (await rows(running, `SELECT name, case_insensitive FROM system.${table}`)).map((row) => ({ name: String(row.name), caseInsensitive: row.case_insensitive === 1 })).sort(byName);
}

const running = await startServer();
try {
	const catalog = {
		version: server.version,
		functions: await caseSensitivity(running, 'functions'),
		tableFunctions: await names(running, 'table_functions'),
		engines: await names(running, 'table_engines'),
		dataTypes: await caseSensitivity(running, 'data_type_families'),
		settings: await names(running, 'settings'),
		formats: await names(running, 'formats'),
	};
	writeFileSync(join(import.meta.dirname, 'catalog.json'), JSON.stringify(catalog, null, '\t') + '\n');
	for (const [key, value] of Object.entries(catalog)) if (Array.isArray(value)) console.log(`${key}: ${value.length}`);
} finally {
	running.stop();
}
