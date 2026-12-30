// Writes the keywords of the parser, the texts of the list in
// src/Parsers/CommonParsers.h at the pinned tag, into
// tests/clickhouse/conformance/keywords.json, and compares them with the
// table system.keywords of the server.
//
// Usage: node tests/clickhouse/conformance/keywords.ts [download directory]
// The download is the one of port.ts.

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { download, readKeywords } from './port.ts';
import { startServer } from './servers.ts';

const checkout = download(resolve(process.argv[2] ?? join(homedir(), '.cache', 'open-grammar-clickhouse-tests')));
const keywords = readKeywords(checkout);
const running = await startServer();
try {
	const result = await running.query('SELECT keyword FROM system.keywords ORDER BY keyword FORMAT JSONColumns');
	assert.equal(result.status, 200, result.text);
	const fromServer: string[] = JSON.parse(result.text).keyword;
	const missing = fromServer.filter((keyword) => !keywords.includes(keyword));
	const extra = keywords.filter((keyword) => !fromServer.includes(keyword));
	console.log(`${keywords.length} keywords in CommonParsers.h, ${fromServer.length} in system.keywords`);
	console.log(`Only in system.keywords: ${missing.join(', ') || 'none'}`);
	console.log(`Only in CommonParsers.h: ${extra.join(', ') || 'none'}`);
} finally {
	running.stop();
}
writeFileSync(
	join(import.meta.dirname, 'keywords.json'),
	'[\n' + keywords.map((keyword) => JSON.stringify(keyword)).join(',\n') + '\n]\n',
);
