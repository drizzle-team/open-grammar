export type {
	ObjectName,
	ReleaseSavepoint,
	RollbackToSavepoint,
	Savepoint,
} from '../../../../../shared/ast/utility.ts';
import type { KindsOf, NodeOf } from '../schema.ts';
import type { SqliteNodes } from './nodes.ts';

/** `BEGIN [DEFERRED | IMMEDIATE | EXCLUSIVE] [TRANSACTION [name]]`. No mode is `deferred`, and SQLite ignores the name. */
export interface BeginTransaction extends NodeOf<'beginTransaction'> {}

/** `COMMIT` and `END` with `[TRANSACTION [name]]`. */
export interface CommitTransaction extends NodeOf<'commitTransaction'> {}

/** `ROLLBACK [TRANSACTION [name]]`. */
export interface RollbackTransaction extends NodeOf<'rollbackTransaction'> {}

/** `DROP TABLE | VIEW | INDEX | TRIGGER [IF EXISTS] name`. The list has one object. */
export interface Drop extends NodeOf<'drop'> {}

/** `EXPLAIN statement` and `EXPLAIN QUERY PLAN statement`. SQLite does not run the statement. */
export interface Explain extends NodeOf<'explain'> {}

export type ExplainableStatement = SqliteNodes[KindsOf<'explainableStatement'>];

/**
 * `PRAGMA [schema.]name [= value | (value)]`. The two forms of the value are one form. The value is the text that SQLite
 * gives the pragma: a name or a string without its quotes, a number as written, and `-` before a negative number.
 */
export interface Pragma extends NodeOf<'pragma'> {}

/**
 * `ATTACH [DATABASE] file AS schema [KEY key]`. SQLite reads a name in these places as a string,
 * so `AS s` and `AS 's'` are the string `s`.
 */
export interface Attach extends NodeOf<'attach'> {}

/** `DETACH [DATABASE] schema`. A name is a string, as in ATTACH. */
export interface Detach extends NodeOf<'detach'> {}

/** `VACUUM [schema] [INTO file]`. */
export interface Vacuum extends NodeOf<'vacuum'> {}

/** `REINDEX [[schema.]name]`. The name is a collation, a table or an index. */
export interface Reindex extends NodeOf<'reindex'> {}

/** `ANALYZE [[schema.]name]`. The name is a schema, a table or an index. */
export interface Analyze extends NodeOf<'analyze'> {}

export type UtilityStatement = SqliteNodes[KindsOf<'utilityStatement'>];
