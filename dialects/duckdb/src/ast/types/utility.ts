import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { ObjectName } from '../../../../../shared/ast/utility.ts';
import type { ReleaseSavepoint, RollbackToSavepoint, Savepoint, SharedBeginTransaction, SharedCommitTransaction, SharedExplain, SharedRollbackTransaction } from '../../../../../shared/ast/utility.ts';
import type { Expression, FunctionArgument, FunctionCall, Type } from './expressions.ts';
import type { DuckdbNodes } from './nodes.ts';
import type { Delete, Insert, Merge, SelectStatement, Truncate, Update } from './queries.ts';
import type { Comment, TableStatement, UtilityOption } from './tables.ts';

export type { ReleaseSavepoint, RollbackToSavepoint, Savepoint };

/**
 * `COPY table [(columns)] FROM | TO file [options]` and `COPY (query) TO file [options]`. The old options without
 * parentheses are the options of the list: `CSV` is `format csv`, `HEADER` has no value, and `PARTITION BY a, b` is
 * `partition_by` with a row. A file name without quotes, such as `out.csv`, is a string.
 */
export interface Copy extends NodeBase {
	readonly kind: 'copy';
	readonly relation: ObjectName | null;
	readonly query: SelectStatement | null;
	readonly columns: readonly string[];
	/** True for COPY FROM and false for COPY TO. */
	readonly isFrom: boolean;
	/** The file, or null for STDIN and STDOUT. */
	readonly file: Expression | null;
	/** True for `PROGRAM`, which only the legacy parser reads. */
	readonly isProgram: boolean;
	readonly options: readonly UtilityOption[];
}

/** `COPY FROM DATABASE a TO b [(SCHEMA) | (DATA)]`. */
export interface CopyDatabase extends NodeBase {
	readonly kind: 'copyDatabase';
	readonly source: string;
	readonly target: string;
	/** Null for both the schema and the data. */
	readonly only: 'schema' | 'data' | null;
}

/** `EXPORT DATABASE [name TO] 'directory' [options]`. */
export interface ExportDatabase extends NodeBase {
	readonly kind: 'exportDatabase';
	readonly database: string | null;
	readonly path: string;
	readonly options: readonly UtilityOption[];
}

/** `IMPORT DATABASE 'directory'`. */
export interface ImportDatabase extends NodeBase {
	readonly kind: 'importDatabase';
	readonly path: string;
}

/** `ATTACH [DATABASE] [OR REPLACE] [IF NOT EXISTS] path [AS alias] [(options)]`. The path is a string, a call or an expression. */
export interface Attach extends NodeBase {
	readonly kind: 'attach';
	readonly path: Expression;
	readonly alias: string | null;
	readonly hasOrReplace: boolean;
	readonly hasIfNotExists: boolean;
	readonly options: readonly UtilityOption[];
}

export interface Detach extends NodeBase {
	readonly kind: 'detach';
	readonly name: string;
	readonly hasIfExists: boolean;
}

/** `USE name`. */
export interface Use extends NodeBase {
	readonly kind: 'use';
	readonly name: QualifiedName;
}

/** `LOAD name [FROM source] [AS alias]`. */
export interface LoadExtension extends NodeBase {
	readonly kind: 'loadExtension';
	readonly name: string;
	readonly source: string | null;
	readonly alias: string | null;
}

/** `[FORCE] INSTALL [AND LOAD] name [FROM source] [VERSION v]`. */
export interface InstallExtension extends NodeBase {
	readonly kind: 'installExtension';
	readonly name: string;
	readonly source: string | null;
	readonly version: string | null;
	readonly isForce: boolean;
	/** True for `INSTALL AND LOAD`. */
	readonly isAndLoad: boolean;
}

/** `UPDATE EXTENSIONS [(names)]`. */
export interface UpdateExtensions extends NodeBase {
	readonly kind: 'updateExtensions';
	readonly names: readonly string[];
}

/** `CREATE [OR REPLACE] EXTENSION REPOSITORY [IF NOT EXISTS] name [WITH PREFIX 'p' [USING PUBLIC KEYS 'k', ...]]`. */
export interface CreateExtensionRepository extends NodeBase {
	readonly kind: 'createExtensionRepository';
	/** The text of a dotted name, or the name. */
	readonly name: string;
	readonly hasOrReplace: boolean;
	readonly hasIfNotExists: boolean;
	readonly prefix: string | null;
	readonly keys: readonly string[];
}

/** `PRAGMA name`, `PRAGMA name = value` and `PRAGMA name(arguments)`. */
export interface Pragma extends NodeBase {
	readonly kind: 'pragma';
	readonly name: string;
	readonly arguments: readonly FunctionArgument[];
	/** True for `PRAGMA name = value`, which sets a setting as SET does. */
	readonly isAssignment: boolean;
}

/** `CALL f(arguments)`. */
export interface Call extends NodeBase {
	readonly kind: 'call';
	readonly function: FunctionCall;
}

export type SettingScope = 'local' | 'session' | 'global' | 'variable';

/**
 * `SET [scope] name = value`, `SET name TO value` and the special forms: `SET TIME ZONE x` sets `timezone` and `SET SCHEMA x`
 * sets `schema`. A missing scope is null. `SET VARIABLE` sets a variable of the session.
 */
export interface SetVariable extends NodeBase {
	readonly kind: 'setVariable';
	readonly scope: SettingScope | null;
	readonly name: string;
	readonly values: readonly Expression[];
	/** True for `SET name FROM CURRENT`, which only the legacy parser reads. */
	readonly isFromCurrent: boolean;
}

/** `RESET [scope] name` and `RESET ALL`, which has the name `all`. `TIME ZONE` is `timezone`. */
export interface ResetVariable extends NodeBase {
	readonly kind: 'resetVariable';
	readonly scope: SettingScope | null;
	readonly name: string;
}

/** `[FORCE] CHECKPOINT [database]`. */
export interface Checkpoint extends NodeBase {
	readonly kind: 'checkpoint';
	readonly isForce: boolean;
	readonly database: string | null;
}

/** `VACUUM` and `ANALYZE`. The words `FULL`, `FREEZE`, `VERBOSE` and `ANALYZE` are options of the list. `ANALYSE` is `analyze`. */
export interface Vacuum extends NodeBase {
	readonly kind: 'vacuum';
	readonly command: 'vacuum' | 'analyze';
	readonly options: readonly string[];
	readonly table: QualifiedName | null;
	readonly columns: readonly string[];
}

/** `BEGIN`, `START TRANSACTION` with `READ ONLY` or `READ WRITE`. `WORK` and `TRANSACTION` add nothing. */
export interface BeginTransaction extends SharedBeginTransaction {
	/** `READ ONLY` is true and `READ WRITE` is false. */
	readonly isReadOnly: boolean | null;
}

/** `COMMIT` and `END`. */
export interface CommitTransaction extends SharedCommitTransaction {}

/** `ROLLBACK` and `ABORT`. */
export interface RollbackTransaction extends SharedRollbackTransaction {}

/** `PREPARE name [(types)] AS statement`. */
export interface Prepare extends NodeBase {
	readonly kind: 'prepare';
	readonly name: string;
	readonly parameterTypes: readonly Type[];
	readonly statement: PreparedStatement;
}

export type PreparedStatement = SelectStatement | Insert | Update | Delete | Copy;

/** `EXECUTE name [(parameters)]`. A parameter can have a name: `name := value`. */
export interface Execute extends NodeBase {
	readonly kind: 'execute';
	readonly name: string;
	readonly parameters: readonly FunctionArgument[];
}

/** `DEALLOCATE [PREPARE] name` and `DEALLOCATE ALL`, which has the name null. */
export interface Deallocate extends NodeBase {
	readonly kind: 'deallocate';
	readonly name: string | null;
}

/**
 * `EXPLAIN [ANALYZE] statement` and `EXPLAIN (options) statement`. The words are the options of the list: `EXPLAIN ANALYZE`
 * is `EXPLAIN (ANALYZE)`, `VERBOSE` is the option `verbose`, and `ANALYSE` is `analyze`.
 */
export interface Explain extends SharedExplain<DuckdbNodes> {
	readonly options: readonly UtilityOption[];
}

/** `NEW TEMPORARY EXTERNAL RESOURCE type` and `EXTERNAL RESOURCE name`. */
export interface ExternalResource extends NodeBase {
	readonly kind: 'externalResource';
	/** True for `NEW TEMPORARY EXTERNAL RESOURCE`, which creates the resource. Its name is then the type. */
	readonly isNew: boolean;
	readonly name: string;
}

/** `CREATE EXTERNAL RESOURCE type [AS alias] [(options)]`. */
export interface CreateExternalResource extends NodeBase {
	readonly kind: 'createExternalResource';
	readonly resourceType: string;
	readonly alias: string | null;
	readonly options: readonly UtilityOption[];
}

/** `REGISTER EXTERNAL RESOURCE type [AS alias] FROM expression`. */
export interface RegisterExternalResource extends NodeBase {
	readonly kind: 'registerExternalResource';
	readonly resourceType: string;
	readonly alias: string | null;
	readonly source: Expression;
}

/** `DESTROY EXTERNAL RESOURCE name`. */
export interface DestroyExternalResource extends NodeBase {
	readonly kind: 'destroyExternalResource';
	readonly name: string;
}

/** `ATTACH TO resource [(options)] AS name [(options)]`: the first options create the resource, the second attach it. */
export interface AttachExternalResource extends NodeBase {
	readonly kind: 'attachExternalResource';
	readonly resource: ExternalResource;
	readonly alias: string;
	readonly createOptions: readonly UtilityOption[];
	readonly options: readonly UtilityOption[];
}

/** `CONNECT TO resource [(options)]`, `CONNECT 'target' [(options)]`, `CONNECT name` and `CONNECT`. */
export interface Connect extends NodeBase {
	readonly kind: 'connect';
	readonly resource: ExternalResource | null;
	/** The string or the name after CONNECT, or null. */
	readonly target: string | null;
	readonly createOptions: readonly UtilityOption[];
	readonly options: readonly UtilityOption[];
}

export interface Disconnect extends NodeBase {
	readonly kind: 'disconnect';
}

export type UtilityStatement =
	| Copy
	| CopyDatabase
	| ExportDatabase
	| ImportDatabase
	| Attach
	| Detach
	| Use
	| LoadExtension
	| InstallExtension
	| UpdateExtensions
	| CreateExtensionRepository
	| Pragma
	| Call
	| SetVariable
	| ResetVariable
	| Checkpoint
	| Vacuum
	| BeginTransaction
	| CommitTransaction
	| RollbackTransaction
	| Prepare
	| Execute
	| Deallocate
	| Explain
	| CreateExternalResource
	| RegisterExternalResource
	| DestroyExternalResource
	| AttachExternalResource
	| Connect
	| Disconnect
	| Truncate;

/** The statements that EXPLAIN can hold. */
export type ExplainableStatement =
	| SelectStatement
	| Insert
	| Update
	| Delete
	| Merge
	| Exclude<TableStatement, Comment>
	| Copy
	| CopyDatabase
	| LoadExtension
	| InstallExtension
	| UpdateExtensions
	| Pragma
	| Call
	| SetVariable
	| ResetVariable
	| Checkpoint
	| Vacuum
	| BeginTransaction
	| CommitTransaction
	| RollbackTransaction
	| Prepare
	| Execute
	| Deallocate
	| Truncate;
