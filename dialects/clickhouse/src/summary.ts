import type { AstNode as AnyDialectNode, Statement as AnyDialectStatement } from '../../../shared/ast/dialects.ts';
import * as shared from '../../../shared/ast/walk.ts';
import type { DialectEffect, SummaryWords } from '../../../shared/summary.ts';
import { childFields } from './ast/schema.ts';
import type { FunctionCall } from './ast/types/expressions.ts';
import type { AstNode } from './ast/types/nodes.ts';
import type { Statement } from './ast/types/statement.ts';
import { caseInsensitiveFunctions, caseSensitiveFunctions, tableFunctions } from './completion/data.ts';

// The rules of this file come from runs on the pinned server with the settings readonly = 1 and readonly = 2
// (dialects/clickhouse/tools/summary.ts). Under readonly = 2 the server refuses no statement that the summary calls a read,
// and it runs EXPLAIN without ANALYZE of every statement, which runs nothing. It also runs KILL and BACKUP, which change
// the server or write a backup, and SET and USE, which change the session. A query that calls an unknown function can call
// a function that the server defines, and an executable one runs a program. A table function that reads another server
// or a store of files sends requests there, and `executable` runs a program, also under readonly = 2. The functions AI*
// send the text to a provider of language models. Some known functions change a state that readonly does not guard:
// generateSerialID changes a counter in Keeper, a function of a dictionary can load the dictionary from another system or
// a program, hasColumnInTable can connect to another server, and logTrace writes to the log of the server. The summary
// gives such a call as a write, so that a caller that runs only reads makes no requests to other systems.

/** The queries and the other statements that only read, apart from the parts of a query that write. */
const readKinds: ReadonlySet<string> = new Set([
	'select',
	'setOperation',
	'show',
	'describe',
	'existsObject',
	'checkTable',
	'checkGrant',
	'explainTransaction',
]);

/** The statements that give rows, besides the queries. */
const rowKinds: ReadonlySet<string> = new Set([...readKinds, 'explain', 'kill', 'optimize', 'backup']);

const sensitiveNames: ReadonlySet<string> = new Set(caseSensitiveFunctions);
const insensitiveNames: ReadonlySet<string> = new Set(caseInsensitiveFunctions.map((name) => name.toLowerCase()));

/** The known functions that change a state or reach another system, in lower case. */
const effectFunctions: ReadonlySet<string> = new Set(
	[
		'AIClassify',
		'AIEmbed',
		'AIExtract',
		'AIFilter',
		'AIGenerate',
		'AIRedact',
		'AISimilarity',
		'AITranslate',
		'generateSerialID',
		'hasColumnInTable',
		'logTrace',
		'dictHas',
		'dictIsIn',
	].map((name) => name.toLowerCase()),
);

function hasEffect(name: string): boolean {
	const lower = name.toLowerCase();
	return effectFunctions.has(lower) || lower.startsWith('dictget');
}

/** The table functions that read from another system or run a program. The other table functions read the server. */
const requestTableFunctions: ReadonlySet<string> = new Set([
	'arrowFlight',
	'arrowflight',
	'azureBlobStorage',
	'azureBlobStorageCluster',
	'bigquery',
	'cluster',
	'clusterAllReplicas',
	'cosn',
	'deltaLake',
	'deltaLakeAzure',
	'deltaLakeAzureCluster',
	'deltaLakeCluster',
	'deltaLakeS3',
	'deltaLakeS3Cluster',
	'elasticsearch',
	'executable',
	'fileCluster',
	'gcs',
	'hdfs',
	'hdfsCluster',
	'hive',
	'hudi',
	'hudiCluster',
	'iceberg',
	'icebergAzure',
	'icebergAzureCluster',
	'icebergCluster',
	'icebergHDFS',
	'icebergHDFSCluster',
	'icebergLocalCluster',
	'icebergS3',
	'icebergS3Cluster',
	'jdbc',
	'mongodb',
	'mysql',
	'odbc',
	'oss',
	'paimon',
	'paimonAzure',
	'paimonAzureCluster',
	'paimonCluster',
	'paimonHDFS',
	'paimonHDFSCluster',
	'paimonS3',
	'paimonS3Cluster',
	'postgresql',
	'prometheusQuery',
	'prometheusQueryRange',
	'redis',
	'remote',
	'remoteSecure',
	's3',
	's3Cluster',
	'url',
	'urlCluster',
	'ytsaurus',
]);
const knownTableFunctions: ReadonlySet<string> = new Set(tableFunctions);

/** True for a known function of the server, by the case rule of its name. */
function isKnownFunction(name: string): boolean {
	return sensitiveNames.has(name) || insensitiveNames.has(name.toLowerCase());
}

/** The command of a call that writes or sends a request, or null for a call that only reads. */
function callCommand(call: FunctionCall, isTableFunction: boolean): string | null {
	if (call.name.length !== 1) return 'FUNCTION';
	const name = call.name[0];
	if (isTableFunction) {
		return !knownTableFunctions.has(name) || requestTableFunctions.has(name)
			? 'TABLE FUNCTION'
			: null;
	}
	if (!isKnownFunction(name) || hasEffect(name)) return 'FUNCTION';
	return null;
}

type Write = DialectEffect['writes'][number];

/** The calls of a query that write or send requests. */
function partWrites(node: AstNode): Write[] {
	const writes: Write[] = [];
	const tableCalls = new Set<AnyDialectNode>();
	shared.walk(childFields, node, {
		enter(item) {
			const current = item as AstNode;
			if (current.kind === 'functionSource') tableCalls.add(current.function);
			if (current.kind !== 'functionCall') return;
			const command = callCommand(current, tableCalls.has(current));
			if (command !== null) writes.push({ node: current, command });
		},
	});
	return writes;
}

/** The words of a camelCase kind, such as `CREATE DICTIONARY` for `createDictionary`. */
function wordsOfKind(kind: string): string {
	return kind.replace(/([A-Z])/g, ' $1').toUpperCase();
}

const accessWords: Readonly<Record<string, string>> = {
	user: 'USER',
	role: 'ROLE',
	quota: 'QUOTA',
	rowPolicy: 'ROW POLICY',
	settingsProfile: 'SETTINGS PROFILE',
	maskingPolicy: 'MASKING POLICY',
};
const namedObjectWords: Readonly<Record<string, string>> = {
	namedCollection: 'NAMED COLLECTION',
	workload: 'WORKLOAD',
	resource: 'RESOURCE',
	handler: 'HANDLER',
};

/** The command of a statement of the ClickHouse AST. */
export function commandOf(statement: Statement): string {
	switch (statement.kind) {
		case 'select':
		case 'setOperation':
			return 'SELECT';
		case 'queryOutput':
			return commandOf(statement.statement);
		case 'insert':
		case 'insertIntoFunction':
			return 'INSERT';
		case 'createTable':
		case 'createTableAs':
			return `${statement.mode === 'attach' ? 'ATTACH' : statement.mode === 'replace' ? 'REPLACE' : 'CREATE'} TABLE`;
		case 'createView':
			return `${statement.mode === 'attach' ? 'ATTACH' : 'CREATE'} ${
				statement.isMaterialized ? 'MATERIALIZED VIEW' : 'VIEW'
			}`;
		case 'createDatabase':
		case 'createDictionary':
			return `${statement.mode === 'attach' ? 'ATTACH' : 'CREATE'} ${
				statement.kind === 'createDatabase' ? 'DATABASE' : 'DICTIONARY'
			}`;
		case 'createSqlFunction':
		case 'createWasmFunction':
			return 'CREATE FUNCTION';
		case 'createAccess':
		case 'alterAccess':
		case 'dropAccess':
		case 'moveAccess':
			return `${statement.kind.slice(0, -'Access'.length).toUpperCase()} ${accessWords[statement.objectType]}`;
		case 'createNamedObject':
		case 'alterNamedObject':
		case 'dropNamedObject':
			return `${statement.kind.slice(0, -'NamedObject'.length).toUpperCase()} ${
				namedObjectWords[statement.objectType]
			}`;
		case 'drop':
		case 'detach':
			return `${statement.kind.toUpperCase()} ${statement.objectType.toUpperCase()}`;
		case 'dropIndex':
			return `DROP ${statement.objectType.toUpperCase()}`;
		case 'truncate':
			return 'TRUNCATE';
		case 'explain':
		case 'explainTransaction':
			return 'EXPLAIN';
		case 'existsObject':
			return 'EXISTS';
		case 'checkTable':
			return 'CHECK TABLE';
		case 'checkGrant':
			return 'CHECK GRANT';
		case 'optimize':
			return 'OPTIMIZE TABLE';
		case 'system':
			return `SYSTEM ${statement.command}`;
		case 'backup':
			return statement.operation.toUpperCase();
		case 'setSettings':
		case 'setTimeZone':
			return 'SET';
		case 'setRole':
			return 'SET ROLE';
		case 'setDefaultRole':
			return 'SET DEFAULT ROLE';
		case 'setTransactionSnapshot':
			return 'SET TRANSACTION SNAPSHOT';
		case 'beginTransaction':
			return 'BEGIN TRANSACTION';
		case 'commitTransaction':
			return 'COMMIT';
		case 'rollbackTransaction':
			return 'ROLLBACK';
		case 'executeAs':
			return 'EXECUTE AS';
		case 'parallel':
			return 'PARALLEL WITH';
	}
	return wordsOfKind(statement.kind).trim();
}

/** The writes of a statement and whether it gives rows. */
function statementEffect(node: Statement): { writes: Write[]; returnsRows: boolean } {
	switch (node.kind) {
		case 'queryOutput': {
			const inner = statementEffect(node.statement);
			const writes = node.outfile === null
				? inner.writes
				: [...inner.writes, { node: node.outfile, command: 'INTO OUTFILE' }];
			return { writes, returnsRows: inner.returnsRows && node.outfile === null };
		}
		case 'parallel': {
			const parts = node.statements.map((statement) => statementEffect(statement));
			return { writes: parts.flatMap((part) => part.writes), returnsRows: parts.some((part) => part.returnsRows) };
		}
		case 'explain':
			// EXPLAIN ANALYZE runs the statement. EXPLAIN of another kind runs nothing, but it can read the structure of a table
			// function, which sends a request.
			if (node.explainType === 'analyze') return { writes: statementEffect(node.statement).writes, returnsRows: true };
			return { writes: partWrites(node.statement), returnsRows: true };
		case 'executeAs':
			if (node.statement !== null) return statementEffect(node.statement);
			break;
	}
	if (readKinds.has(node.kind)) return { writes: partWrites(node), returnsRows: rowKinds.has(node.kind) };
	return { writes: [{ node, command: commandOf(node) }], returnsRows: rowKinds.has(node.kind) };
}

/** The effect of a ClickHouse statement. Every statement that the list of reads does not hold is a write. */
function effectOf(statement: AnyDialectStatement): DialectEffect {
	// The summary of ClickHouse reads only the trees that the ClickHouse builders made, which hold ClickHouse nodes only.
	const { writes, returnsRows } = statementEffect(statement as Statement);
	return { writes: writes.sort((left, right) => left.node.start - right.node.start), returnsRows };
}

/** The words of the ClickHouse commands for a statement with an error, which has no AST, and the effect of each statement. */
export const summaryWords: SummaryWords = {
	objectWords: new Set([
		'TABLE',
		'TABLES',
		'VIEW',
		'DATABASE',
		'DICTIONARY',
		'DICTIONARIES',
		'FUNCTION',
		'INDEX',
		'PROJECTION',
		'USER',
		'ROLE',
		'QUOTA',
		'POLICY',
		'PROFILE',
		'COLLECTION',
		'WORKLOAD',
		'RESOURCE',
		'HANDLER',
	]),
	modifiers: new Set([
		'OR',
		'REPLACE',
		'TEMPORARY',
		'MATERIALIZED',
		'IF',
		'NOT',
		'EXISTS',
		'UNIQUE',
		'HYPOTHETICAL',
		'ROW',
		'SETTINGS',
		'MASKING',
		'NAMED',
	]),
	aliases: { WITH: 'SELECT', FROM: 'SELECT', DESC: 'DESCRIBE', START: 'BEGIN TRANSACTION', BEGIN: 'BEGIN TRANSACTION' },
	effectOf,
};

/** The nodes that write, by the same rules as the summary. A tree that the ClickHouse builders made holds ClickHouse nodes only. */
export function writesOf(statement: Statement): AstNode[];
export function writesOf(statement: AnyDialectStatement): AnyDialectNode[];
export function writesOf(statement: AnyDialectStatement): AnyDialectNode[] {
	return effectOf(statement).writes.map(({ node }) => node);
}
