// The judges of SQL Server text: ScriptDOM in the program of judge/, and a real
// SQL Server. Both run in containers. The server is on a Docker network
// without a route to the outside, and no port is published.

import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

export const scriptDom = {
	package: 'Microsoft.SqlServer.TransactSql.ScriptDom',
	version: '180.154.0',
	// The commit that the package names in its nuspec. It is not in the public repository.
	packageCommit: 'bbfdd03c3aea61c40d339aaffe2553cec7db4b63',
	// The newest public commit, whose test scripts and grammar the tools read.
	sourceCommit: '3ea69b6fc1ed76b63eca6df868f3d1347b92e9fb',
	dotnetImage:
		'mcr.microsoft.com/dotnet/sdk:10.0@sha256:1c547a334138af68cb39bc40ac7cb312d805818994691ac7bd4548340947a0fa',
};

export const sqlServer = {
	version: '17.0.5075.4',
	release: 'SQL Server 2025 CU11 GDR',
	image:
		'mcr.microsoft.com/mssql/server:2025-CU11-GDR1-ubuntu-24.04@sha256:8b39805405ae65bd6342cc9e848ee8fe33f7af819b85899654610c368ebfb901',
	// The 2025 parser of ScriptDOM, which the server is compared with.
	parser: '170',
};

/** The parsers of the judge: the versions of SQL Server 2016 to the next one, and the two newest for Azure SQL. */
export const parsers = ['130', '140', '150', '160', '170', '180', '170 azure', '180 azure'] as const;
export type Parser = (typeof parsers)[number];
/** The parser whose answer the corpus stores in full: SQL Server 2025, the newest release. */
export const baseParser: Parser = '170';

export interface ParseError {
	readonly number: number;
	readonly message: string;
	readonly offset: number;
	readonly line: number;
	readonly column: number;
}
export interface Statement {
	readonly type: string;
	readonly start: number;
	readonly end: number;
}
export interface Batch {
	readonly start: number;
	readonly end: number;
	readonly statements: readonly Statement[];
}
export type Tree = {
	readonly type: string;
	readonly start: number;
	readonly end: number;
	readonly [property: string]: unknown;
};
export function isTree(value: unknown): value is Tree {
	return typeof value === 'object' && value !== null && !Array.isArray(value) && 'type' in value
		&& typeof value.type === 'string';
}
export type Answer = { accepted: true; batches: Batch[]; tree?: Tree } | { accepted: false; errors: ParseError[] };
export interface ServerError {
	readonly number: number;
	readonly class: number;
	readonly state: number;
	readonly line: number;
	readonly message: string;
}
export type ServerAnswer = { accepted: true } | { accepted: false; errors: ServerError[] } | { skipped: string };

export interface Judge {
	parse(
		sql: string,
		options?: { quotedIdentifier?: boolean; parsers?: readonly Parser[]; tree?: boolean },
	): Promise<Partial<Record<Parser, Answer>>>;
	expression(
		sql: string,
		options: { kind: 'scalar' | 'boolean'; parser?: Parser },
	): Promise<{ accepted: true; tree: Tree } | { accepted: false; errors: ParseError[] }>;
	/** The offsets of each GO token, as the lexer of the newest parser finds them. */
	goTokens(sql: string, quotedIdentifier?: boolean): Promise<Array<[number, number]>>;
	catalog(): Promise<
		{ version: string; informationalVersion: string; enums: Record<string, string[]>; statements: string[] }
	>;
	server(sql: string, options: { quotedIdentifier?: boolean; mode: 'parseonly' | 'noexec' }): Promise<ServerAnswer>;
	query(sql: string): Promise<Array<Array<string | null>>>;
}

function docker(...args: string[]): string {
	return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

const judgeDirectory = join(import.meta.dirname, 'judge');
const network = 'sql-oracle-mssql-net';
const serverName = 'sql-oracle-mssql-2025';
// The server is reachable only from the internal network of the judge, so a fixed password is enough.
const password = 'Oracle-Judge-2025';

// Builds the image of the judge. Its tag is the hash of the files of judge/, so a change gives a new image.
function judgeImage(): string {
	const hash = createHash('sha256');
	for (const name of ['Dockerfile', 'Judge.csproj', 'packages.lock.json', 'Program.cs']) {
		hash.update(readFileSync(join(judgeDirectory, name)));
	}
	const image = `sql-oracle-mssql-judge:${hash.digest('hex').slice(0, 16)}`;
	if (docker('images', '--quiet', image) === '') {
		execFileSync('docker', ['build', '--quiet', '--tag', image, judgeDirectory], {
			stdio: ['ignore', 'ignore', 'inherit'],
		});
	}
	return image;
}

function startServer(): { stop(): void } {
	if (docker('network', 'ls', '--quiet', '--filter', `name=^${network}$`) === '') {
		docker('network', 'create', '--internal', network);
	}
	const isRunning = docker('ps', '--quiet', '--filter', `name=^${serverName}$`) !== '';
	if (!isRunning) {
		docker('rm', '-f', serverName);
		// The license terms of the Developer edition permit the use to develop and test programs, outside of production.
		docker(
			'run',
			'--detach',
			'--name',
			serverName,
			'--platform',
			'linux/amd64',
			'--network',
			network,
			'--memory',
			'3g',
			'--env',
			'ACCEPT_EULA=Y',
			'--env',
			'MSSQL_PID=EnterpriseDeveloper',
			'--env',
			`MSSQL_SA_PASSWORD=${password}`,
			sqlServer.image,
		);
	}
	return {
		stop: () => {
			if (!isRunning) docker('rm', '-f', serverName);
		},
	};
}

/**
 * Runs `work` with a judge. With `server`, it also starts SQL Server, or uses a
 * running container with the same name, and removes only a container that it started.
 */
export async function withJudge<T>(work: (judge: Judge) => Promise<T>, options: { server?: boolean } = {}): Promise<T> {
	const image = judgeImage();
	const started = options.server ? startServer() : null;
	const name = `sql-oracle-mssql-judge-${process.pid}`;
	const networkArgs = options.server
		? [
			'--network',
			network,
			'--env',
			`MSSQL_CONNECTION=Server=${serverName};User ID=sa;Password=${password};TrustServerCertificate=True;Connect Timeout=60`,
		]
		: ['--network', 'none'];
	const child = spawn('docker', ['run', '--rm', '--interactive', '--name', name, ...networkArgs, image], {
		stdio: ['pipe', 'pipe', 'inherit'],
	});
	const waiting: Array<{ resolve(line: string): void; reject(error: Error): void }> = [];
	const lines = createInterface({ input: child.stdout });
	lines.on('line', (line) => waiting.shift()?.resolve(line));
	child.on('exit', () => {
		for (const next of waiting.splice(0)) next.reject(new Error('The judge stopped.'));
	});
	const ask = async <T>(request: Record<string, unknown>): Promise<T> => {
		const line = await new Promise<string>((resolve, reject) => {
			waiting.push({ resolve, reject });
			child.stdin.write(JSON.stringify(request) + '\n');
		});
		const answer: T & { failure?: unknown } = JSON.parse(line);
		if (typeof answer.failure === 'string') throw new Error(answer.failure);
		return answer;
	};
	const judge: Judge = {
		parse: async (sql, parseOptions = {}) =>
			(await ask<{ answers: Partial<Record<Parser, Answer>> }>({
				command: 'parse',
				sql,
				quotedIdentifier: parseOptions.quotedIdentifier ?? true,
				parsers: parseOptions.parsers ?? parsers,
				tree: parseOptions.tree ?? false,
			})).answers,
		expression: (sql, expressionOptions) =>
			ask({ command: 'expression', sql, kind: expressionOptions.kind, parser: expressionOptions.parser ?? baseParser }),
		goTokens: async (sql, quotedIdentifier = true) =>
			(await ask<{ go: Array<[number, number]> }>({ command: 'batches', sql, quotedIdentifier })).go,
		catalog: () => ask({ command: 'catalog' }),
		server: (sql, serverOptions) =>
			ask({
				command: 'server',
				sql,
				quotedIdentifier: serverOptions.quotedIdentifier ?? true,
				mode: serverOptions.mode,
			}),
		query: async (sql) => (await ask<{ rows: Array<Array<string | null>> }>({ command: 'query', sql })).rows,
	};
	try {
		if (options.server) await waitForServer(judge);
		return await work(judge);
	} finally {
		child.stdin.end();
		await new Promise((resolve) => child.once('close', resolve));
		started?.stop();
	}
}

async function waitForServer(judge: Judge) {
	const deadline = Date.now() + 180_000;
	for (;;) {
		try {
			const [[version, edition]] = await judge.query(
				"SELECT CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(100)), CAST(SERVERPROPERTY('Edition') AS nvarchar(100))",
			);
			if (version !== sqlServer.version) {
				throw new Error(`The image runs SQL Server ${version}, not ${sqlServer.version}.`);
			}
			if (!edition?.startsWith('Enterprise Developer')) {
				throw new Error(`The server runs the edition ${edition}, not a Developer edition.`);
			}
			return;
		} catch (error) {
			if (error instanceof Error && error.message.startsWith('The ')) throw error;
			if (Date.now() > deadline) throw new Error(`SQL Server did not start in ${serverName}: ${String(error)}`);
			await new Promise((resolve) => setTimeout(resolve, 2000));
		}
	}
}
