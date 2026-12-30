// Writes the names that the server knows into
// tests/clickhouse/conformance/catalog.json: the functions with their case
// sensitivity and whether they aggregate, the combinators of the aggregate
// functions, the data types with their case sensitivity, the table
// functions, the table engines, the settings, the formats with their
// direction, the codecs, and the virtual columns of the engines and of the
// system tables. It stores
// names only.
//
// Usage: node tests/clickhouse/conformance/catalog.ts

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type RunningServer, server, startServer } from './servers.ts';

async function rows(running: RunningServer, query: string): Promise<Array<Record<string, string | number>>> {
	const result = await running.query(`${query} FORMAT JSONEachRow`);
	assert.equal(result.status, 200, result.text);
	return result.text
		.split('\n')
		.filter((line) => line.length > 0)
		.map((line) => JSON.parse(line));
}

const byName = <T extends { name: string }>(
	left: T,
	right: T,
) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0);

async function names(running: RunningServer, table: string): Promise<string[]> {
	return (await rows(running, `SELECT name FROM system.${table}`)).map((row) => String(row.name)).sort();
}

// One table of each engine family in a scratch database, whose virtual
// columns DESCRIBE lists. No engine here connects anywhere when it is created.
const virtualColumnEngines = [
	'MergeTree ORDER BY a',
	'Memory',
	"Merge(currentDatabase(), '^t')",
	'Distributed(default, currentDatabase(), t)',
	'File(CSV)',
	"URL('http://127.0.0.1:1/x', CSV)",
	"Kafka('127.0.0.1:1', 'x', 'g', 'CSV')",
];

async function virtualColumns(running: RunningServer): Promise<string[]> {
	const database = 'sql_oracle_catalog';
	const run = async (sql: string) => {
		const result = await running.query(sql);
		assert.equal(result.status, 200, result.text);
	};
	await run(`CREATE DATABASE ${database}`);
	const names = new Set<string>();
	try {
		for (const [index, engine] of virtualColumnEngines.entries()) {
			await run(
				`CREATE TABLE ${database}.t${index === 0 ? '' : index} (a Int32) ENGINE = ${
					engine.replaceAll('currentDatabase()', database)
				}`,
			);
			for (
				const row of await rows(
					running,
					`DESCRIBE TABLE ${database}.t${index === 0 ? '' : index} SETTINGS describe_include_virtual_columns = 1`,
				)
			) if (row.is_virtual === 1) names.add(String(row.name));
		}
	} finally {
		await run(`DROP DATABASE ${database}`);
	}
	// The tables of the database system have virtual columns of their own, such as `_state` of system.parts.
	for (const table of await rows(running, "SELECT name FROM system.tables WHERE database = 'system'")) {
		for (
			const row of await rows(
				running,
				`DESCRIBE TABLE system.\`${String(table.name)}\` SETTINGS describe_include_virtual_columns = 1`,
			)
		) if (row.is_virtual === 1) names.add(String(row.name));
	}
	return [...names].sort();
}

async function caseSensitivity(running: RunningServer, table: string) {
	return (await rows(running, `SELECT name, case_insensitive FROM system.${table}`)).map((row) => ({
		name: String(row.name),
		caseInsensitive: row.case_insensitive === 1,
	})).sort(byName);
}

const running = await startServer();
try {
	const catalog = {
		version: server.version,
		functions: (await rows(running, 'SELECT name, case_insensitive, is_aggregate FROM system.functions')).map((
			row,
		) => ({ name: String(row.name), caseInsensitive: row.case_insensitive === 1, isAggregate: row.is_aggregate === 1 }))
			.sort(byName),
		combinators: await names(running, 'aggregate_function_combinators'),
		tableFunctions: await names(running, 'table_functions'),
		engines: await names(running, 'table_engines'),
		dataTypes: await caseSensitivity(running, 'data_type_families'),
		settings: await names(running, 'settings'),
		formats: (await rows(running, 'SELECT name, is_input, is_output FROM system.formats')).map((row) => ({
			name: String(row.name),
			isInput: row.is_input === 1,
			isOutput: row.is_output === 1,
		})).sort(byName),
		codecs: await names(running, 'codecs'),
		virtualColumns: await virtualColumns(running),
	};
	writeFileSync(join(import.meta.dirname, 'catalog.json'), JSON.stringify(catalog, null, '\t') + '\n');
	for (const [key, value] of Object.entries(catalog)) if (Array.isArray(value)) console.log(`${key}: ${value.length}`);
} finally {
	running.stop();
}
