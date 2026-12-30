// The MySQL servers that decide what is valid, one official image per
// supported version, and the containers that run them. The MariaDB tools
// start their servers here too.

import mysql from 'mysql2/promise';
import { execFileSync } from 'node:child_process';

export interface Server {
	readonly version: string;
	readonly image: string;
}

export const servers: readonly Server[] = [
	{ version: '8.0.46', image: 'mysql:8.0.46@sha256:7dcddc01f13bab2f15cde676d44d01f61fc9f99fe7785e86196dfc07d358ae2b' },
	{ version: '8.4.13', image: 'mysql:8.4.13@sha256:2eefa37102820b382a2655dd5f0d3c237dc9e7101881cf8606f0552b134676ac' },
	{ version: '9.7.4', image: 'mysql:9.7.4@sha256:2649e23cc0ddb47550b1d4159662390e43a2326a190ae40365479ef94bded9c0' },
];

// The container is reachable only from this machine and keeps its data in
// memory, so a fixed root password is enough.
const rootPassword = 'sql-oracle';

export interface RunningServer {
	readonly server: Server;
	readonly port: number;
	connect(user?: string, password?: string, database?: string): Promise<mysql.Connection>;
	stop(): void;
}

function docker(...args: string[]): string {
	return execFileSync('docker', args, { encoding: 'utf8' }).trim();
}

// The image name before the tag is the product, such as mysql or mariadb.
function containerName(server: Server): string {
	return `sql-oracle-${server.image.slice(0, server.image.indexOf(':'))}-${server.version}`;
}

// Starts the container of the version, or reuses one that is already
// running. Only a container that this call started is removed by stop().
export async function startServer(server: Server): Promise<RunningServer> {
	const name = containerName(server);
	const isRunning = docker('ps', '--filter', `name=^${name}$`, '--format', '{{.Names}}') === name;
	if (!isRunning) {
		docker('rm', '-f', name);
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
			`MYSQL_ROOT_PASSWORD=${rootPassword}`,
			server.image,
		);
	}
	const port = Number(docker('port', name, '3306/tcp').split('\n')[0].split(':').pop());
	const connect = (user = 'root', password = rootPassword, database?: string) =>
		mysql.createConnection({
			host: '127.0.0.1',
			port,
			user,
			password,
			database,
			charset: 'utf8mb4',
			multipleStatements: false,
			flags: ['-LOCAL_FILES'],
			// The server listens on the loopback interface only.
			allowPublicKeyRetrieval: true,
		});
	const deadline = Date.now() + 180_000;
	for (;;) {
		try {
			const connection = await connect();
			const [rows] = await connection.query<mysql.RowDataPacket[]>('SELECT VERSION() AS version');
			await connection.end();
			// MariaDB adds a suffix, such as 11.4.14-MariaDB-ubu2404.
			if (rows[0].version.split('-')[0] !== server.version) {
				throw new Error(`The image ${server.image} runs the version ${rows[0].version}, not ${server.version}.`);
			}
			break;
		} catch (error) {
			if (error instanceof Error && error.message.startsWith('The image')) throw error;
			// The image runs a temporary server without networking during its
			// first start, so the connection fails until the real server is up.
			if (Date.now() > deadline) {
				throw new Error(`The server ${server.version} did not start in ${name}.`, { cause: error });
			}
			await new Promise((resolve) => setTimeout(resolve, 1000));
		}
	}
	return {
		server,
		port,
		connect,
		stop: () => {
			if (!isRunning) docker('rm', '-f', name);
		},
	};
}
