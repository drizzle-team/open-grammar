import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type {
	ObjectName,
	ReleaseSavepoint,
	RollbackToSavepoint,
	Savepoint,
	SharedBeginTransaction,
	SharedCommitTransaction,
	SharedDrop,
	SharedExplain,
	SharedRollbackTransaction,
} from '../../../../../shared/ast/utility.ts';
import type { Expression } from './expressions.ts';
import type { SqliteNodes } from './nodes.ts';
import type { Statement } from './statement.ts';

export type { ObjectName, ReleaseSavepoint, RollbackToSavepoint, Savepoint };

/** `BEGIN [DEFERRED | IMMEDIATE | EXCLUSIVE] [TRANSACTION [name]]`. No mode is `deferred`, and SQLite ignores the name. */
export interface BeginTransaction extends SharedBeginTransaction {
	readonly mode: 'deferred' | 'immediate' | 'exclusive';
}

/** `COMMIT` and `END` with `[TRANSACTION [name]]`. */
export interface CommitTransaction extends SharedCommitTransaction {}

/** `ROLLBACK [TRANSACTION [name]]`. */
export interface RollbackTransaction extends SharedRollbackTransaction {}

/** `DROP TABLE | VIEW | INDEX | TRIGGER [IF EXISTS] name`. The list has one object. */
export interface Drop extends SharedDrop {
	readonly objectType: 'table' | 'view' | 'index' | 'trigger';
	readonly objects: readonly ObjectName[];
}

/** `EXPLAIN statement` and `EXPLAIN QUERY PLAN statement`. SQLite does not run the statement. */
export interface Explain extends SharedExplain<SqliteNodes> {
	readonly isQueryPlan: boolean;
}

export type ExplainableStatement = Exclude<Statement, Explain>;

/**
 * `PRAGMA [schema.]name [= value | (value)]`. The two forms of the value are one form. The value is the text that SQLite
 * gives the pragma: a name or a string without its quotes, a number as written, and `-` before a negative number.
 */
export interface Pragma extends NodeBase {
	readonly kind: 'pragma';
	readonly name: QualifiedName;
	readonly value: string | null;
}

/**
 * `ATTACH [DATABASE] file AS schema [KEY key]`. SQLite reads a name in these places as a string,
 * so `AS s` and `AS 's'` are the string `s`.
 */
export interface Attach extends NodeBase {
	readonly kind: 'attach';
	readonly file: Expression;
	readonly schema: Expression;
	readonly key: Expression | null;
}

/** `DETACH [DATABASE] schema`. A name is a string, as in ATTACH. */
export interface Detach extends NodeBase {
	readonly kind: 'detach';
	readonly schema: Expression;
}

/** `VACUUM [schema] [INTO file]`. */
export interface Vacuum extends NodeBase {
	readonly kind: 'vacuum';
	readonly schema: string | null;
	readonly into: Expression | null;
}

/** `REINDEX [[schema.]name]`. The name is a collation, a table or an index. */
export interface Reindex extends NodeBase {
	readonly kind: 'reindex';
	readonly name: QualifiedName | null;
}

/** `ANALYZE [[schema.]name]`. The name is a schema, a table or an index. */
export interface Analyze extends NodeBase {
	readonly kind: 'analyze';
	readonly name: QualifiedName | null;
}

export type UtilityStatement =
	| BeginTransaction
	| CommitTransaction
	| RollbackTransaction
	| Savepoint
	| ReleaseSavepoint
	| RollbackToSavepoint
	| Drop
	| Explain
	| Pragma
	| Attach
	| Detach
	| Vacuum
	| Reindex
	| Analyze;
