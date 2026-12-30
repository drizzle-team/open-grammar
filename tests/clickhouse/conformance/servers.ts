// The ClickHouse server whose parser decides what is valid, and the
// container that runs it.

import { execFileSync } from 'node:child_process';

export interface Server {
	readonly version: string;
	readonly tag: string;
	readonly commit: string;
	readonly image: string;
}

export const server: Server = {
	version: '26.11.23.9',
	tag: 'v26.11.23.9-stable',
	commit: 'b183bc947209c5000b1ba2eaf967efdfe523dbdd',
	image:
		'clickhouse/clickhouse-server:26.11.23.9@sha256:2a9c32a8ec9f899200b2a7def69829d895274f26bf2651e6c1a6e8970fcda3e7',
};

export interface QueryResult {
	readonly status: number;
	readonly text: string;
}

export interface RunningServer {
	readonly port: number;
	// Sends one query. A value of `external` becomes the table `statement`
	// with the column `text`, read as raw bytes, so that no escape and no
	// URL limit changes the text.
	query(
		sql: string,
		options?: { user?: string; settings?: Readonly<Record<string, string>>; external?: string },
	): Promise<QueryResult>;
	stop(): void;
}

function docker(...args: string[]): string {
	return execFileSync('docker', args, { encoding: 'utf8' }).trim();
}

const containerName = `sql-oracle-clickhouse-${server.version}`;

// The data directory is in memory. A run asks about hundreds of thousands
// of statements, and the system log tables would fill that memory, so the
// server keeps none of them and logs only warnings.
const systemLogs = [
	'asynchronous_metric_log',
	'background_schedule_pool_log',
	'blob_storage_log',
	'error_log',
	'latency_log',
	'metric_log',
	'opentelemetry_span_log',
	'part_log',
	'processors_profile_log',
	'query_log',
	'query_metric_log',
	'query_thread_log',
	'query_views_log',
	'session_log',
	'text_log',
	'trace_log',
	'zookeeper_log',
];
const quietConfig = `<clickhouse><logger><level>warning</level></logger>${
	systemLogs.map((name) => `<${name} remove="1"/>`).join('')
}</clickhouse>`;

// Starts the container, or reuses one that is already running. Only a
// container that this call started is removed by stop().
export async function startServer(): Promise<RunningServer> {
	const isRunning = docker('ps', '--filter', `name=^${containerName}$`, '--format', '{{.Names}}') === containerName;
	if (!isRunning) {
		docker('rm', '-f', containerName);
		// The server listens on the loopback interface only, so the user
		// "default" without a password is enough.
		docker(
			'run',
			'--detach',
			'--name',
			containerName,
			'--publish',
			'127.0.0.1::8123',
			'--tmpfs',
			'/var/lib/clickhouse',
			'--env',
			'CLICKHOUSE_SKIP_USER_SETUP=1',
			'--ulimit',
			'nofile=262144:262144',
			'--entrypoint',
			'sh',
			server.image,
			'-c',
			`printf '%s' '${quietConfig}' > /etc/clickhouse-server/config.d/sql-oracle.xml && exec /entrypoint.sh`,
		);
	}
	const port = Number(docker('port', containerName, '8123/tcp').split('\n')[0].split(':').pop());
	const query: RunningServer['query'] = async (sql, options = {}) => {
		const url = new URL(`http://127.0.0.1:${port}/`);
		url.searchParams.set('user', options.user ?? 'default');
		for (const [name, value] of Object.entries(options.settings ?? {})) url.searchParams.set(name, value);
		let body: string | FormData = sql;
		if (options.external !== undefined) {
			url.searchParams.set('query', sql);
			url.searchParams.set('statement_format', 'RawBLOB');
			url.searchParams.set('statement_structure', 'text String');
			body = new FormData();
			body.append('statement', new Blob([Buffer.from(options.external, 'utf8')]), 'statement');
		}
		const response = await fetch(url, { method: 'POST', body });
		return { status: response.status, text: await response.text() };
	};
	const deadline = Date.now() + 120_000;
	for (;;) {
		try {
			const result = await query('SELECT version()');
			if (result.status === 200) {
				if (result.text.trim() !== server.version) {
					throw new Error(`The image ${server.image} runs ClickHouse ${result.text.trim()}, not ${server.version}.`);
				}
				break;
			}
		} catch (error) {
			if (error instanceof Error && error.message.startsWith('The image')) throw error;
		}
		if (Date.now() > deadline) throw new Error(`ClickHouse ${server.version} did not start in ${containerName}.`);
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	return {
		port,
		query,
		stop: () => {
			if (!isRunning) docker('rm', '-f', containerName);
		},
	};
}
