// Writes the keywords of each MariaDB server version into tests/mariadb/conformance/keywords.json. The words come from
// INFORMATION_SCHEMA.KEYWORDS, which has no column that tells whether a word is reserved. So the tool asks PREPARE of
// each version whether the word can be a column name, an alias after AS and an alias without AS, with the default
// sql_mode of the manual. PREPARE parses the text and runs nothing.
//
// Usage: node tests/mariadb/conformance/keywords.ts

import type mysql from 'mysql2/promise';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from '../../mysql/conformance/servers.ts';
import { defaultSqlMode } from './oracle.ts';
import { servers } from './servers.ts';

/** The answers of one version for a word: true where the word stands as a name. */
export interface KeywordUses {
	readonly column: boolean;
	readonly alias: boolean;
	readonly bareAlias: boolean;
}

const probes: Readonly<Record<keyof KeywordUses, (word: string) => string>> = {
	column: (word) => `CREATE TABLE sql_oracle_keyword (${word} INT)`,
	alias: (word) => `SELECT 1 AS ${word}`,
	bareAlias: (word) => `SELECT 1 ${word}`,
};

async function isParsed(connection: mysql.Connection, sql: string): Promise<boolean> {
	try {
		await connection.query(`PREPARE sql_oracle_statement FROM '${sql}'`);
		await connection.query('DEALLOCATE PREPARE sql_oracle_statement');
		return true;
	} catch (error) {
		if ((error as { errno?: number }).errno === 1064) return false;
		throw error;
	}
}

async function main() {
	const usesByWord = new Map<string, Record<string, KeywordUses>>();
	for (const server of servers) {
		const running = await startServer(server);
		try {
			const root = await running.connect();
			await root.query('CREATE DATABASE IF NOT EXISTS sql_oracle_keywords');
			await root.query('USE sql_oracle_keywords');
			await root.query(`SET SESSION sql_mode = '${defaultSqlMode}'`);
			const [rows] = await root.query<mysql.RowDataPacket[]>('SELECT WORD FROM INFORMATION_SCHEMA.KEYWORDS');
			for (const { WORD: word } of rows as { WORD: string }[]) {
				if (!/^[A-Z_][A-Z_0-9]*$/.test(word)) continue;
				const uses: Record<string, boolean> = {};
				for (const [use, probe] of Object.entries(probes)) uses[use] = await isParsed(root, probe(word));
				usesByWord.set(word, { ...usesByWord.get(word), [server.version]: uses as unknown as KeywordUses });
			}
			await root.query('DROP DATABASE sql_oracle_keywords');
			await root.end();
		} finally {
			running.stop();
		}
	}
	const keywords = [...usesByWord].sort(([left], [right]) => (left < right ? -1 : 1)).map(([word, uses]) => ({
		word,
		uses,
	}));
	writeFileSync(
		join(import.meta.dirname, 'keywords.json'),
		'[\n' + keywords.map((keyword) => JSON.stringify(keyword)).join(',\n') + '\n]\n',
	);
	for (const server of servers) {
		const known = keywords.filter((keyword) => server.version in keyword.uses);
		console.log(
			`MariaDB ${server.version}: ${known.length} keywords, ${
				known.filter((keyword) => !keyword.uses[server.version].column).length
			} not a column name`,
		);
	}
}

await main();
