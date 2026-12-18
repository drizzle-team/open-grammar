import type { SharedExplain } from '../../../../../shared/ast/utility.ts';
import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { Expression, FunctionCall } from './expressions.ts';
import type { ClickhouseNodes } from './nodes.ts';
import type { FromItem, SelectStatement, Setting } from './queries.ts';
import type { NamePattern, WordClause } from './definitions.ts';
import type { Partition } from './tables.ts';

/** `EXPLAIN [kind] [settings] statement`. Without a kind, EXPLAIN is EXPLAIN PLAN. EXPLAIN ANALYZE runs the statement. */
export interface Explain extends SharedExplain<ClickhouseNodes> {
	readonly explainType: 'ast' | 'syntax' | 'queryTree' | 'pipeline' | 'plan' | 'estimate' | 'analyze' | 'whatIf';
	readonly settings: readonly Setting[];
}

/** `EXPLAIN CURRENT TRANSACTION`, the state of the transaction of the session. */
export interface ExplainTransaction extends NodeBase {
	readonly kind: 'explainTransaction';
}

/** `DESCRIBE [TEMPORARY] [TABLE] t`, where `t` is a table, a table function or a query. DESC is DESCRIBE. */
export interface Describe extends NodeBase {
	readonly kind: 'describe';
	readonly isTemporary: boolean;
	readonly table: FromItem | null;
	readonly query: SelectStatement | null;
	readonly settings: readonly Setting[];
}

/** `EXISTS [TEMPORARY] [TABLE | DATABASE | DICTIONARY | VIEW] name`, a row with 1 when the object exists. */
export interface ExistsObject extends NodeBase {
	readonly kind: 'existsObject';
	readonly objectType: 'table' | 'database' | 'dictionary' | 'view';
	readonly isTemporary: boolean;
	readonly name: QualifiedName;
}

/** `CHECK TABLE name [PARTITION p | PART 'name']` and `CHECK ALL TABLES`. */
export interface CheckTable extends NodeBase {
	readonly kind: 'checkTable';
	/** Null for CHECK ALL TABLES. */
	readonly name: QualifiedName | null;
	readonly partition: Partition | null;
	readonly part: string | null;
}

/** `OPTIMIZE TABLE name [ON CLUSTER c] [PARTITION p] [FINAL] [FORCE] [DEDUPLICATE [BY ...]] [CLEANUP] [DRY RUN [PARTS ...]]`. */
export interface Optimize extends NodeBase {
	readonly kind: 'optimize';
	readonly name: QualifiedName;
	readonly cluster: string | null;
	readonly partition: Partition | null;
	readonly isFinal: boolean;
	readonly isForce: boolean;
	readonly deduplicate: Deduplicate | null;
	readonly isCleanup: boolean;
	/** The parts of DRY RUN [PARTS 'a', ...], or null without DRY RUN. */
	readonly dryRunParts: readonly string[] | null;
}

/** `DEDUPLICATE [BY columns]`. */
export interface Deduplicate extends NodeBase {
	readonly kind: 'deduplicate';
	readonly columns: readonly Expression[];
}

/** `KILL QUERY | MUTATION | TRANSACTION [ON CLUSTER c] WHERE expr [SYNC | ASYNC | TEST]`. */
export interface Kill extends NodeBase {
	readonly kind: 'kill';
	readonly target: 'query' | 'mutation' | 'transaction';
	readonly cluster: string | null;
	readonly where: Expression;
	/** TEST lists what KILL would stop and stops nothing. Null is ASYNC. */
	readonly mode: 'sync' | 'async' | 'test' | null;
}

/**
 * `SHOW` with a form, such as `SHOW TABLES FROM db LIKE 'p'`, `SHOW CREATE TABLE t` or `SHOW GRANTS FOR u`. The form is the
 * words of the phrase in upper case: FIELDS is COLUMNS, INDEX, INDICES and KEYS are INDEXES, and IN is FROM. The words
 * after the parts below are clauses.
 */
export interface Show extends NodeBase {
	readonly kind: 'show';
	readonly form: string;
	readonly isFull: boolean;
	readonly isExtended: boolean;
	readonly isTemporary: boolean;
	/** The object of SHOW CREATE, of the columns and indexes of a table, of a cluster and of a setting. */
	readonly target: QualifiedName | null;
	/** The database of FROM or IN. */
	readonly from: string | null;
	readonly like: NamePattern | null;
	readonly where: Expression | null;
	readonly limit: Expression | null;
	readonly clauses: readonly WordClause[];
}

/**
 * `SYSTEM command ...`, a command to the server, such as `SYSTEM STOP MERGES t` or `SYSTEM FLUSH LOGS`. The command is the
 * words of its phrase in upper case. DROP before a cache is CLEAR. The words after the phrase are clauses, the first with
 * the empty name.
 */
export interface SystemCommand extends NodeBase {
	readonly kind: 'system';
	readonly command: string;
	readonly cluster: string | null;
	readonly clauses: readonly WordClause[];
}

/** `BACKUP elements TO destination` and `RESTORE elements FROM destination`, with ON CLUSTER, ASYNC and SETTINGS. */
export interface Backup extends NodeBase {
	readonly kind: 'backup';
	readonly operation: 'backup' | 'restore';
	readonly elements: readonly BackupElement[];
	readonly cluster: string | null;
	/** The place of the backup, such as `Disk('backups', '1.zip')` or `S3(...)`. */
	readonly destination: FunctionCall | null;
	readonly isAsync: boolean;
}

/** `TABLE t [AS u] [PARTITIONS ...]`, `DATABASE d [EXCEPT TABLES ...]`, `DICTIONARY`, `TEMPORARY TABLE`, `VIEW` or `ALL`. */
export interface BackupElement extends NodeBase {
	readonly kind: 'backupElement';
	readonly objectType: 'table' | 'temporaryTable' | 'view' | 'dictionary' | 'database' | 'all';
	readonly name: QualifiedName | null;
	readonly alias: QualifiedName | null;
	readonly clauses: readonly WordClause[];
}

export type AdministrationStatement = Explain | ExplainTransaction | Describe | ExistsObject | CheckTable | Optimize | Kill | Show | SystemCommand | Backup;

export type AdministrationNode = AdministrationStatement | Deduplicate | BackupElement;
