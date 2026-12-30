import type { AstNode as AnyDialectNode, Statement as AnyDialectStatement } from '../../../shared/ast/dialects.ts';
import * as shared from '../../../shared/ast/walk.ts';
import type { ParsedStatement } from '../../../shared/parser/types.ts';
import { type DialectEffect, type StatementSummary, summarize, type SummaryWords } from '../../../shared/summary.ts';
import { childFields } from './ast/schema.ts';
import type { FunctionCall } from './ast/types/expressions.ts';
import type { AstNode } from './ast/types/nodes.ts';
import type { Statement } from './ast/types/statement.ts';
import { builtInFunctions } from './completion/data.ts';

// The rules of this file come from running statements in DuckDB 2.0.1 with access_mode read_only, in a READ ONLY
// transaction, and with enable_external_access false (dialects/duckdb/tools/summary.ts). A read-only database still lets
// a statement write a file, checkpoint, change a setting or create a temporary object, so the summary decides by the
// statement and not by what such a database refuses. The text does not show what a view or a macro of the database does,
// and a macro can have the name of a built-in function, so a query of such a view or a call of such a macro can still
// read a file or call nextval. Only enable_external_access false and a read-only database stop that.

/** The command of a read of a file, a URL or another database: it leaves the database, so it is an entry of the writes. */
export const externalReadCommand = 'EXTERNAL READ';

/** The queries, which read unless a part of them writes. */
const queryKinds: ReadonlySet<string> = new Set(['select', 'values', 'setOperation']);

/** The parts of a query that write. The INSERT, UPDATE, DELETE, MERGE and COPY of a WITH query run also when no query reads them. */
const partCommands: Readonly<Record<string, string | null>> = {
	insert: null,
	update: null,
	delete: null,
	merge: null,
	copy: 'COPY',
	into: 'CREATE TABLE',
	lockingClause: null,
};

/** The built-in functions that change the database or the session when they run. */
const writingFunctions: ReadonlySet<string> = new Set([
	'nextval',
	'setval',
	'checkpoint',
	'force_checkpoint',
	'add_grammar_extension',
	'remove_grammar_extension',
	'create_external_resource',
	'register_external_resource',
	'register_external_resource_type',
	'deregister_external_resource',
	'destroy_external_resource',
	'enable_logging',
	'disable_logging',
	'enable_profiling',
	'disable_profiling',
	'truncate_duckdb_logs',
	'json_execute_serialized_sql',
	'query',
	'query_table',
]);

/**
 * The built-in functions that read a file, a URL, another database or the files of the secrets. DuckDB refuses them with
 * enable_external_access false.
 */
const externalFunctions: ReadonlySet<string> = new Set([
	'arrow_scan',
	'arrow_scan_dumb',
	'duckdb_extension_repositories',
	'duckdb_extensions',
	'duckdb_logs',
	'duckdb_logs_parsed',
	'duckdb_secrets',
	'glob',
	'parquet_bloom_probe',
	'parquet_file_metadata',
	'parquet_full_metadata',
	'parquet_kv_metadata',
	'parquet_metadata',
	'parquet_page_index',
	'parquet_scan',
	'parquet_schema',
	'read_blob',
	'read_csv',
	'read_csv_auto',
	'read_duckdb',
	'read_json',
	'read_json_auto',
	'read_json_objects',
	'read_json_objects_auto',
	'read_ndjson',
	'read_ndjson_auto',
	'read_ndjson_objects',
	'read_parquet',
	'read_single_csv_file',
	'read_single_json_file',
	'read_single_parquet_file',
	'read_text',
	'sniff_csv',
	'which_secret',
]);

/** The pragmas that only read: they give a listing of the database or of the build. */
const readingPragmas: ReadonlySet<string> = new Set([
	'collations',
	'database_list',
	'database_size',
	'functions',
	'metadata_info',
	'platform',
	'show',
	'show_databases',
	'show_tables',
	'show_tables_expanded',
	'storage_info',
	'table_info',
	'user_agent',
	'version',
]);

/** The pragmas that read the extension directory, which DuckDB refuses with enable_external_access false. */
const externalPragmas: ReadonlySet<string> = new Set(['extension_versions']);

let functionNames: ReadonlySet<string> | undefined;

function builtInFunctionNames(): ReadonlySet<string> {
	functionNames ??= new Set(builtInFunctions.map(([name]) => name));
	return functionNames;
}

/** The function of a call, in lower case. A name with a schema or a catalog names a macro or a function of the catalog. */
function functionName(call: FunctionCall): string | null {
	if (call.name.length === 1) return call.name[0].toLowerCase();
	return call.name.length === 2 && /^(main|system|pg_catalog)$/i.test(call.name[0]) ? call.name[1].toLowerCase() : null;
}

/**
 * The effect of a call: an external read, a write, or null for a call of a built-in function that only computes. A
 * function that DuckDB does not have built in, such as a macro, can read a file or call nextval, so it counts as a write.
 */
function callEffect(call: FunctionCall): string | null {
	const name = functionName(call);
	if (name === null) return 'FUNCTION';
	if (externalFunctions.has(name)) return externalReadCommand;
	if (writingFunctions.has(name) || !builtInFunctionNames().has(name)) return 'FUNCTION';
	return null;
}

/** The last parts of a file name that make DuckDB read a name in FROM as a file, also when a dot splits the name into parts. */
const fileExtensions: ReadonlySet<string> = new Set([
	'csv',
	'tsv',
	'tbl',
	'txt',
	'parquet',
	'json',
	'jsonl',
	'ndjson',
	'gz',
	'zst',
	'xlsx',
	'arrow',
	'avro',
	'blob',
	'duckdb',
	'db',
	'sqlite',
]);

/**
 * True for a name in FROM that DuckDB can read as a file when no table has it: a part with a dot, a slash, a backslash or
 * a colon, such as `'data.csv'` or `"s3://bucket/x.parquet"`, or a last part that is a file extension, as in `data.csv`
 * without quotes. The text cannot tell a table with such a name from a file, so the name counts as a file.
 */
function isFileName(name: readonly string[]): boolean {
	return name.some((part) => /[./\\:]/.test(part))
		|| (name.length > 1 && fileExtensions.has(name[name.length - 1].toLowerCase()));
}

/** True for a view of the catalog of DuckDB over a function that reads files, such as `duckdb_logs`. */
function isExternalView(name: readonly string[]): boolean {
	const last = name[name.length - 1].toLowerCase();
	return (name.length === 1 || /^(main|system|pg_catalog)$/i.test(name[name.length - 2]))
		&& externalFunctions.has(last);
}

type Write = DialectEffect['writes'][number];

/** The parts of a statement that write or leave the database. Without `isRun`, only the external reads count, as for EXPLAIN, which binds the query and runs nothing. */
function partWrites(statement: AnyDialectNode, isRun: boolean): Write[] {
	const writes: Write[] = [];
	shared.walk(childFields, statement, {
		enter(node) {
			if (node === statement) return;
			// The trees of the DuckDB builders hold DuckDB nodes only.
			const duckdbNode = node as AstNode;
			if (duckdbNode.kind === 'functionCall') {
				const command = callEffect(duckdbNode);
				if (command !== null && (isRun || command === externalReadCommand)) writes.push({ node, command });
			} else if (
				(duckdbNode.kind === 'relation' || duckdbNode.kind === 'showSource') && duckdbNode.name !== null
				&& (isFileName(duckdbNode.name) || isExternalView(duckdbNode.name))
			) {
				writes.push({ node, command: externalReadCommand });
			} else if (isRun && Object.hasOwn(partCommands, duckdbNode.kind)) {
				writes.push({ node, command: partCommands[duckdbNode.kind] });
				return 'skip';
			}
			return undefined;
		},
	});
	return writes;
}

/** True when EXPLAIN runs its statement: an `analyze` option that is not switched off. */
function isAnalyze(statement: Extract<Statement, { readonly kind: 'explain' }>): boolean {
	return statement.options.some(({ name, value }) => {
		if (name !== 'analyze') return false;
		if (value?.kind === 'stringLiteral') return !/^(false|off|0)$/i.test(value.value);
		if (value?.kind === 'booleanLiteral') return value.value;
		return !(value?.kind === 'integerLiteral' && value.value === 0);
	});
}

function sorted(writes: Write[]): Write[] {
	return writes.sort((left, right) => left.node.start - right.node.start);
}

/** The words of a camelCase name, such as `CREATE EXTERNAL RESOURCE` for `createExternalResource`. */
function wordsOfKind(kind: string): string {
	return kind.replace(/([A-Z])/g, ' $1').toUpperCase();
}

/** The command of a statement of the DuckDB AST. */
export function commandOf(statement: Statement): string {
	switch (statement.kind) {
		case 'select':
		case 'values':
		case 'setOperation':
			return queryCommand(statement) ?? 'SELECT';
		case 'createTableAs':
		case 'createTableAsExecute':
			return 'CREATE TABLE';
		case 'drop':
			return `DROP ${wordsOfKind(statement.objectType)}`;
		case 'alterTable':
			return `ALTER ${statement.objectType.toUpperCase()}`;
		case 'loadExtension':
			return 'LOAD';
		case 'installExtension':
			return 'INSTALL';
		case 'setVariable':
			return 'SET';
		case 'resetVariable':
			return 'RESET';
		case 'vacuum':
			return statement.command.toUpperCase();
		case 'beginTransaction':
			return 'BEGIN';
		case 'commitTransaction':
			return 'COMMIT';
		case 'rollbackTransaction':
			return 'ROLLBACK';
		case 'attachExternalResource':
			return 'ATTACH';
		case 'copyDatabase':
			return 'COPY DATABASE';
	}
	return wordsOfKind(statement.kind);
}

/** The writes of a statement that is no query, with the external reads of its parts. */
function statementWrites(node: Statement): Write[] {
	return sorted([
		{ node, command: commandOf(node) },
		...partWrites(node, true).filter((write) => write.command === externalReadCommand),
	]);
}

/** The effect of a DuckDB statement. Every statement that is no read of the lists counts as a write. */
function effectOf(statement: AnyDialectStatement): DialectEffect {
	// The summary of DuckDB reads only the trees that the DuckDB builders made, which hold DuckDB nodes only.
	const node = statement as Statement;
	switch (node.kind) {
		case 'select':
		case 'values':
		case 'setOperation': {
			const isInto = node.kind === 'select' && node.into !== null;
			return { writes: sorted(partWrites(node, true)), returnsRows: !isInto };
		}
		case 'explain': {
			const explained = node.statement;
			const isRun = isAnalyze(node);
			if (queryKinds.has(explained.kind)) return { writes: sorted(partWrites(explained, isRun)), returnsRows: true };
			// A read-only database refuses EXPLAIN of a change, although EXPLAIN without ANALYZE runs nothing.
			return {
				writes: sorted([{ node: explained, command: commandOf(explained) }, ...partWrites(explained, isRun)]),
				returnsRows: true,
			};
		}
		case 'pragma': {
			const name = node.name.toLowerCase();
			if (!node.isAssignment && externalPragmas.has(name)) {
				return { writes: [{ node, command: externalReadCommand }], returnsRows: true };
			}
			const isRead = !node.isAssignment && readingPragmas.has(name);
			return { writes: isRead ? [] : [{ node, command: 'PRAGMA' }], returnsRows: isRead };
		}
		case 'call': {
			const name = functionName(node.function);
			const isRead = name !== null && callEffect(node.function) !== 'FUNCTION'
				&& builtInFunctions.some(([builtIn, type]) => builtIn === name && type === 'table');
			const parts = partWrites(node, true).filter((write) =>
				write.node !== node.function || write.command === externalReadCommand
			);
			return { writes: sorted(isRead ? parts : [{ node, command: 'CALL' }, ...parts]), returnsRows: true };
		}
		case 'insert':
		case 'update':
		case 'delete':
		case 'merge':
			return {
				writes: sorted([{ node, command: commandOf(node) }, ...partWrites(node, true)]),
				returnsRows: node.returning !== null,
			};
		case 'execute':
			return { writes: [{ node, command: 'EXECUTE' }], returnsRows: true };
		default:
			return { writes: statementWrites(node), returnsRows: false };
	}
}

/** The command of a select that DuckDB reads from SHOW, DESCRIBE, SUMMARIZE, PIVOT or UNPIVOT, or null for another statement. */
function queryCommand(statement: Statement): string | null {
	if (
		statement.kind !== 'select' || statement.from.length !== 1 || statement.targets.length !== 1
		|| statement.targets[0].end !== statement.targets[0].start
	) return null;
	const item = statement.from[0];
	if (item.kind === 'showSource') return item.command.toUpperCase();
	if (item.kind === 'pivot' || item.kind === 'unpivot') {
		return item.start === statement.start
			? item.kind.toUpperCase()
			: null;
	}
	return null;
}

/** The words of the DuckDB commands for a statement with an error, which has no AST, and the effect of each statement. */
export const summaryWords: SummaryWords = {
	objectWords: new Set([
		'TABLE',
		'VIEW',
		'INDEX',
		'SEQUENCE',
		'SCHEMA',
		'MACRO',
		'FUNCTION',
		'TYPE',
		'SECRET',
		'TRIGGER',
		'DATABASE',
		'REPOSITORY',
		'RESOURCE',
	]),
	modifiers: new Set([
		'OR',
		'REPLACE',
		'TEMP',
		'TEMPORARY',
		'PERSISTENT',
		'UNIQUE',
		'SECURE',
		'RECURSIVE',
		'LOCAL',
		'GLOBAL',
		'UNLOGGED',
	]),
	aliases: {
		VALUES: 'SELECT',
		TABLE: 'SELECT',
		WITH: 'SELECT',
		FROM: 'SELECT',
		DESC: 'DESCRIBE',
		ABORT: 'ROLLBACK',
		END: 'COMMIT',
		PIVOT_WIDER: 'PIVOT',
		PIVOT_LONGER: 'UNPIVOT',
	},
	effectOf,
};

/** The nodes that write, by the same rules as the summary. A tree that the DuckDB builders made holds DuckDB nodes only. */
export function writesOf(statement: Statement): AstNode[];
export function writesOf(statement: AnyDialectStatement): AnyDialectNode[];
export function writesOf(statement: AnyDialectStatement): AnyDialectNode[] {
	return effectOf(statement).writes.map(({ node }) => node);
}

/**
 * The summary of a DuckDB statement. `ast` is absent for a statement with an error, which has the writes undefined. SHOW,
 * DESCRIBE, SUMMARIZE and the PIVOT statements have their own command, although DuckDB reads them as a select.
 */
export function summarizeDuckdb(
	source: string,
	statement: ParsedStatement,
	ast: Statement | undefined,
): StatementSummary {
	const summary = summarize(summaryWords, source, statement, ast);
	return ast === undefined ? summary : { ...summary, command: commandOf(ast) };
}
