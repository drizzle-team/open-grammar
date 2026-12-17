// Writes the keywords of each MySQL server version with their reserved flag
// from INFORMATION_SCHEMA.KEYWORDS into test/conformance/mysql/keywords.json.
//
// Usage: node tools/corpus/mysql/keywords.ts

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type mysql from 'mysql2/promise';
import { servers, startServer } from './servers.ts';

const reservedByWord = new Map<string, Record<string, boolean>>();
for (const server of servers) {
	const running = await startServer(server);
	try {
		const root = await running.connect();
		const [rows] = await root.query<mysql.RowDataPacket[]>('SELECT WORD, RESERVED FROM INFORMATION_SCHEMA.KEYWORDS');
		await root.end();
		for (const row of rows) reservedByWord.set(row.WORD, { ...reservedByWord.get(row.WORD), [server.version]: row.RESERVED === 1 });
	} finally {
		running.stop();
	}
}
const keywords = [...reservedByWord].sort(([left], [right]) => (left < right ? -1 : 1)).map(([word, reserved]) => ({ word, reserved }));
writeFileSync(join(import.meta.dirname, '..', '..', '..', 'test', 'conformance', 'mysql', 'keywords.json'), '[\n' + keywords.map((keyword) => JSON.stringify(keyword)).join(',\n') + '\n]\n');
for (const server of servers) console.log(`MySQL ${server.version}: ${keywords.filter((keyword) => server.version in keyword.reserved).length} keywords, ${keywords.filter((keyword) => keyword.reserved[server.version]).length} reserved`);
