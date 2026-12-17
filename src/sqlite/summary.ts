import type { AstNode as AnyDialectNode, Statement as AnyDialectStatement } from '../shared/ast/dialects.ts';
import * as shared from '../shared/utils/ast.ts';
import type { DialectEffect, SummaryWords } from '../shared/summary.ts';
import type { AstNode } from './ast/types/nodes.ts';
import type { Statement } from './ast/types/statement.ts';
import type { Pragma } from './ast/types/utility.ts';

// The pragma data comes from `PRAGMA pragma_list` and from running each form in node:sqlite of SQLite 3.53.3.

/** The pragmas that SQLite knows. SQLite ignores a PRAGMA of another name, but the summary counts it as a write. */
export const knownPragmas: ReadonlySet<string> = new Set([
	'analysis_limit', 'application_id', 'auto_vacuum', 'automatic_index', 'busy_timeout', 'cache_size', 'cache_spill', 'case_sensitive_like', 'cell_size_check',
	'checkpoint_fullfsync', 'collation_list', 'compile_options', 'count_changes', 'data_version', 'database_list', 'default_cache_size', 'defer_foreign_keys',
	'empty_result_callbacks', 'encoding', 'foreign_key_check', 'foreign_key_list', 'foreign_keys', 'freelist_count', 'full_column_names', 'fullfsync', 'function_list',
	'hard_heap_limit', 'ignore_check_constraints', 'incremental_vacuum', 'index_info', 'index_list', 'index_xinfo', 'integrity_check', 'journal_mode',
	'journal_size_limit', 'legacy_alter_table', 'lock_proxy_file', 'locking_mode', 'max_page_count', 'mmap_size', 'module_list', 'optimize', 'page_count', 'page_size',
	'pragma_list', 'query_only', 'quick_check', 'read_uncommitted', 'recursive_triggers', 'reverse_unordered_selects', 'schema_version', 'secure_delete',
	'short_column_names', 'shrink_memory', 'soft_heap_limit', 'synchronous', 'table_info', 'table_list', 'table_xinfo', 'temp_store', 'temp_store_directory', 'threads',
	'trusted_schema', 'user_version', 'wal_autocheckpoint', 'wal_checkpoint', 'writable_schema',
]);

/** The pragmas that do something without a value. Every other known pragma without a value only reads its setting. */
const actionPragmas: ReadonlySet<string> = new Set(['incremental_vacuum', 'optimize', 'shrink_memory', 'wal_checkpoint']);

/** The pragmas whose value is the object to read, such as `table_info(t)`. With a value, every other pragma sets it or acts. */
export const readsWithValue: ReadonlySet<string> = new Set(['foreign_key_check', 'foreign_key_list', 'index_info', 'index_list', 'index_xinfo', 'integrity_check', 'quick_check', 'table_info', 'table_list', 'table_xinfo']);

/** The known pragmas that give no rows without a value. */
const noRowsWithoutValue: ReadonlySet<string> = new Set(['case_sensitive_like', 'incremental_vacuum', 'shrink_memory']);

/** The pragmas that give rows with a value. */
const rowsWithValue: ReadonlySet<string> = new Set([
	...readsWithValue,
	'analysis_limit', 'busy_timeout', 'collation_list', 'compile_options', 'data_version', 'database_list', 'freelist_count', 'function_list', 'hard_heap_limit',
	'journal_mode', 'journal_size_limit', 'locking_mode', 'max_page_count', 'mmap_size', 'module_list', 'optimize', 'page_count', 'pragma_list', 'secure_delete',
	'soft_heap_limit', 'threads', 'wal_autocheckpoint', 'wal_checkpoint',
]);

/** SQLite compares names without regard to the case of ASCII letters. */
function foldName(name: string): string {
	return name.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
}

function pragmaEffect(pragma: Pragma): { readonly isRead: boolean; readonly returnsRows: boolean } {
	const name = foldName(pragma.name[pragma.name.length - 1]);
	if (!knownPragmas.has(name)) return { isRead: false, returnsRows: false };
	if (pragma.value === null) return { isRead: !actionPragmas.has(name), returnsRows: !noRowsWithoutValue.has(name) };
	return { isRead: readsWithValue.has(name), returnsRows: rowsWithValue.has(name) };
}

/** The statements that can read a table in FROM or in `x IN table` and run. */
const runningKinds: ReadonlySet<string> = new Set(['select', 'values', 'setOperation', 'insert', 'update', 'delete']);

/** The table `pragma_optimize` runs `PRAGMA optimize`, which can write the statistics of the database. */
function isOptimizeTable(node: AnyDialectNode): boolean {
	let name: readonly string[] | null = null;
	if (node.kind === 'relation') name = node.name;
	else if (node.kind === 'functionSource' && node.function.kind === 'functionCall') name = node.function.name;
	else if (node.kind === 'inTable') name = node.table;
	return name !== null && foldName(name[name.length - 1]) === 'pragma_optimize';
}

/**
 * The effect of a PRAGMA by its name and form, of EXPLAIN of a PRAGMA, which takes effect when SQLite prepares it,
 * and of a statement that reads the table `pragma_optimize`. A PRAGMA or table that the lists do not know counts as a write.
 */
function effectOf(statement: AnyDialectStatement): DialectEffect | null {
	if (statement.kind === 'pragma') {
		const { isRead, returnsRows } = pragmaEffect(statement);
		return { writes: isRead ? [] : [{ node: statement, command: null }], returnsRows };
	}
	if (statement.kind === 'explain') {
		const explained = statement.statement;
		return explained.kind === 'pragma' && !pragmaEffect(explained).isRead ? { writes: [{ node: explained, command: null }], returnsRows: true } : null;
	}
	if (!runningKinds.has(statement.kind)) return null;
	const optimizeTables: AnyDialectNode[] = [];
	shared.walk(statement, {
		enter(node) {
			if (isOptimizeTable(node)) optimizeTables.push(node);
		},
	});
	if (optimizeTables.length === 0) return null;
	const writes = [...shared.writesOf(statement).map((node) => ({ node, command: null })), ...optimizeTables.map((node) => ({ node, command: 'PRAGMA' }))];
	return { writes: writes.sort((left, right) => left.node.start - right.node.start), returnsRows: null };
}

/** The words of the SQLite commands, and the effects that the kinds of the nodes do not tell. */
export const summaryWords: SummaryWords = {
	objectWords: new Set(['INDEX', 'TABLE', 'TRIGGER', 'VIEW']),
	modifiers: new Set(['TEMP', 'TEMPORARY', 'UNIQUE']),
	aliases: { VALUES: 'SELECT', END: 'COMMIT', REPLACE: 'INSERT' },
	effectOf,
};

/** The nodes that write, by the same rules as the summary. A tree that the SQLite builders made holds SQLite nodes only. */
export function writesOf(statement: Statement): AstNode[];
export function writesOf(statement: AnyDialectStatement): AnyDialectNode[];
export function writesOf(statement: AnyDialectStatement): AnyDialectNode[] {
	const effect = effectOf(statement);
	return effect === null ? shared.writesOf(statement) : effect.writes.map(({ node }) => node);
}
