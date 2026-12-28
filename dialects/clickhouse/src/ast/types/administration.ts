import type { KindsOf, NodeOf } from '../schema.ts';
import type { ClickhouseNodes } from './nodes.ts';

/** `EXPLAIN [kind] [settings] statement`. Without a kind, EXPLAIN is EXPLAIN PLAN. EXPLAIN ANALYZE runs the statement. */
export interface Explain extends NodeOf<'explain'> {}

/** `EXPLAIN CURRENT TRANSACTION`, the state of the transaction of the session. */
export interface ExplainTransaction extends NodeOf<'explainTransaction'> {}

/** `DESCRIBE [TEMPORARY] [TABLE] t`, where `t` is a table, a table function or a query. DESC is DESCRIBE. */
export interface Describe extends NodeOf<'describe'> {}

/** `EXISTS [TEMPORARY] [TABLE | DATABASE | DICTIONARY | VIEW] name`, a row with 1 when the object exists. */
export interface ExistsObject extends NodeOf<'existsObject'> {}

/** `CHECK TABLE name [PARTITION p | PART 'name']` and `CHECK ALL TABLES`. */
export interface CheckTable extends NodeOf<'checkTable'> {}

/** `OPTIMIZE TABLE name [ON CLUSTER c] [PARTITION p] [FINAL] [FORCE] [DEDUPLICATE [BY ...]] [CLEANUP] [DRY RUN [PARTS ...]]`. */
export interface Optimize extends NodeOf<'optimize'> {}

/** `DEDUPLICATE [BY columns]`. */
export interface Deduplicate extends NodeOf<'deduplicate'> {}

/** `KILL QUERY | MUTATION | TRANSACTION [ON CLUSTER c] WHERE expr [SYNC | ASYNC | TEST]`. */
export interface Kill extends NodeOf<'kill'> {}

/**
 * `SHOW` with a form, such as `SHOW TABLES FROM db LIKE 'p'`, `SHOW CREATE TABLE t` or `SHOW GRANTS FOR u`. The form is the
 * words of the phrase in upper case: FIELDS is COLUMNS, INDEX, INDICES and KEYS are INDEXES, and IN is FROM. The words
 * after the parts below are clauses.
 */
export interface Show extends NodeOf<'show'> {}

/**
 * `SYSTEM command ...`, a command to the server, such as `SYSTEM STOP MERGES t` or `SYSTEM FLUSH LOGS`. The command is the
 * words of its phrase in upper case. DROP before a cache is CLEAR. The words after the phrase are clauses, the first with
 * the empty name.
 */
export interface SystemCommand extends NodeOf<'system'> {}

/** `BACKUP elements TO destination` and `RESTORE elements FROM destination`, with ON CLUSTER, ASYNC and SETTINGS. */
export interface Backup extends NodeOf<'backup'> {}

/** `TABLE t [AS u] [PARTITIONS ...]`, `DATABASE d [EXCEPT TABLES ...]`, `DICTIONARY`, `TEMPORARY TABLE`, `VIEW` or `ALL`. */
export interface BackupElement extends NodeOf<'backupElement'> {}

export type AdministrationStatement = ClickhouseNodes[KindsOf<'administrationStatement'>];

export type AdministrationNode = ClickhouseNodes[KindsOf<'administrationNode'>];
