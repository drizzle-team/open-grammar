// Runs each statement of the MySQL conformance data that the summary calls a read on a real server with super_read_only,
// and counts the answers by error code. The server refuses a write with error 1290, so a read with that error is a write
// that the summary misses. The other errors, such as a table that does not exist, end the statement before it runs.
//
// Usage: node dialects/mysql/tools/summary.ts [version]   (the default is 9.7.4)
//
// The check starts a container of its own, because super_read_only would change the answers of the shared oracle, and
// removes it at the end.

import mysql from 'mysql2/promise';
import { execFileSync } from 'node:child_process';
import { readEntries } from '../../../tests/mysql/conformance/conformance.ts';
import { defaultSqlMode } from '../../../tests/mysql/conformance/oracle.ts';
import { servers } from '../../../tests/mysql/conformance/servers.ts';
import { createDocument } from '../src/index.ts';

const version = process.argv[2] ?? '9.7.4';
const server = servers.find((item) => item.version === version);
if (server === undefined) {
	throw new Error(`The version ${version} is not one of ${servers.map((item) => item.version).join(', ')}.`);
}

// The container is reachable only from this machine and keeps its data in memory, so a fixed root password is enough.
const name = `sql-summary-check-${version}`;
const password = 'summary-check';
const docker = (...args: string[]): string => execFileSync('docker', args, { encoding: 'utf8' }).trim();
docker(
	'run',
	'--detach',
	'--name',
	name,
	'--publish',
	'127.0.0.1::3306',
	'--tmpfs',
	'/var/lib/mysql',
	'--env',
	`MYSQL_ROOT_PASSWORD=${password}`,
	server.image,
);
try {
	const port = Number(docker('port', name, '3306/tcp').split('\n')[0].split(':').pop());
	const connect = (database?: string) =>
		mysql.createConnection({
			host: '127.0.0.1',
			port,
			user: 'root',
			password,
			database,
			flags: ['-LOCAL_FILES'],
			allowPublicKeyRetrieval: true,
		});
	const deadline = Date.now() + 180_000;
	let root: mysql.Connection | undefined;
	while (root === undefined) {
		try {
			root = await connect();
			await root.query('SELECT 1');
		} catch (error) {
			root = undefined;
			// The image runs a temporary server without networking during its first start.
			if (Date.now() > deadline) throw new Error(`MySQL ${version} did not start in ${name}.`, { cause: error });
			await new Promise((resolve) => setTimeout(resolve, 2000));
		}
	}
	// Tables with common names and columns, so that more reads run to their end.
	const database = 'summary_check';
	await root.query(`CREATE DATABASE ${database}`);
	for (
		const table of [
			't',
			't1',
			't2',
			't3',
			'a',
			'b',
			'c',
			'u',
			'v',
			'x',
			'y',
			'tbl',
			'items',
			'users',
			'orders',
			'customers',
			'test',
			'foo',
			'bar',
		]
	) {
		await root.query(
			`CREATE TABLE ${database}.\`${table}\` (id INT PRIMARY KEY, a INT, b INT, c INT, d INT, x INT, y INT, name VARCHAR(20), KEY i (a))`,
		);
	}
	await root.query('SET GLOBAL super_read_only = ON');
	await root.end();
	let connection = await connect(database);
	const counts = new Map<string, number>();
	const refused: string[] = [];
	let reads = 0;
	for (const entry of readEntries()) {
		const sqlMode = entry.sqlMode ?? defaultSqlMode;
		const document = createDocument(entry.sql, { sqlMode, version });
		if (document.errors.length > 0) continue;
		for (const statement of document.statements) {
			if (statement.cst.children.length === 0 || document.summary(statement).writes?.length !== 0) continue;
			reads++;
			const text = entry.sql.slice(statement.start, statement.end);
			try {
				await connection.query(`SET SESSION sql_mode = '${sqlMode}', SESSION max_execution_time = 2000`);
				await connection.query({ sql: text, timeout: 5000 });
				counts.set('ran', (counts.get('ran') ?? 0) + 1);
			} catch (error) {
				const { errno, fatal } = error as { errno?: number; fatal?: boolean };
				const key = errno === undefined ? 'lost connection' : String(errno);
				counts.set(key, (counts.get(key) ?? 0) + 1);
				if (errno === 1290) refused.push(text);
				if (fatal === true || errno === undefined) connection = await connect(database);
			}
		}
	}
	await connection.end();
	console.log(`MySQL ${version}: ${reads} reads, ${counts.get('ran') ?? 0} ran, ${refused.length} refused as a write`);
	console.log(`answers: ${JSON.stringify(Object.fromEntries([...counts].sort((left, right) => right[1] - left[1])))}`);
	for (const text of refused) console.log(`  refused: ${text}`);
	process.exitCode = refused.length === 0 ? 0 : 1;
} finally {
	docker('rm', '-f', name);
}
