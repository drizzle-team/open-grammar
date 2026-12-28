export type { ReleaseSavepoint, RollbackToSavepoint, Savepoint } from '../../../../../shared/ast/utility.ts';
import type { KindsOf, NodeOf, settingScope } from '../schema.ts';
import type { DuckdbNodes } from './nodes.ts';

/**
 * `COPY table [(columns)] FROM | TO file [options]` and `COPY (query) TO file [options]`. The old options without
 * parentheses are the options of the list: `CSV` is `format csv`, `HEADER` has no value, and `PARTITION BY a, b` is
 * `partition_by` with a row. A file name without quotes, such as `out.csv`, is a string.
 */
export interface Copy extends NodeOf<'copy'> {}

/** `COPY FROM DATABASE a TO b [(SCHEMA) | (DATA)]`. */
export interface CopyDatabase extends NodeOf<'copyDatabase'> {}

/** `EXPORT DATABASE [name TO] 'directory' [options]`. */
export interface ExportDatabase extends NodeOf<'exportDatabase'> {}

/** `IMPORT DATABASE 'directory'`. */
export interface ImportDatabase extends NodeOf<'importDatabase'> {}

/** `ATTACH [DATABASE] [OR REPLACE] [IF NOT EXISTS] path [AS alias] [(options)]`. The path is a string, a call or an expression. */
export interface Attach extends NodeOf<'attach'> {}

export interface Detach extends NodeOf<'detach'> {}

/** `USE name`. */
export interface Use extends NodeOf<'use'> {}

/** `LOAD name [FROM source] [AS alias]`. */
export interface LoadExtension extends NodeOf<'loadExtension'> {}

/** `[FORCE] INSTALL [AND LOAD] name [FROM source] [VERSION v]`. */
export interface InstallExtension extends NodeOf<'installExtension'> {}

/** `UPDATE EXTENSIONS [(names)]`. */
export interface UpdateExtensions extends NodeOf<'updateExtensions'> {}

/** `CREATE [OR REPLACE] EXTENSION REPOSITORY [IF NOT EXISTS] name [WITH PREFIX 'p' [USING PUBLIC KEYS 'k', ...]]`. */
export interface CreateExtensionRepository extends NodeOf<'createExtensionRepository'> {}

/** `PRAGMA name`, `PRAGMA name = value` and `PRAGMA name(arguments)`. */
export interface Pragma extends NodeOf<'pragma'> {}

/** `CALL f(arguments)`. */
export interface Call extends NodeOf<'call'> {}

export type SettingScope = (typeof settingScope)[number];

/**
 * `SET [scope] name = value`, `SET name TO value` and the special forms: `SET TIME ZONE x` sets `timezone` and `SET SCHEMA x`
 * sets `schema`. A missing scope is null. `SET VARIABLE` sets a variable of the session.
 */
export interface SetVariable extends NodeOf<'setVariable'> {}

/** `RESET [scope] name` and `RESET ALL`, which has the name `all`. `TIME ZONE` is `timezone`. */
export interface ResetVariable extends NodeOf<'resetVariable'> {}

/** `[FORCE] CHECKPOINT [database]`. */
export interface Checkpoint extends NodeOf<'checkpoint'> {}

/** `VACUUM` and `ANALYZE`. The words `FULL`, `FREEZE`, `VERBOSE` and `ANALYZE` are options of the list. `ANALYSE` is `analyze`. */
export interface Vacuum extends NodeOf<'vacuum'> {}

/** `BEGIN`, `START TRANSACTION` with `READ ONLY` or `READ WRITE`. `WORK` and `TRANSACTION` add nothing. */
export interface BeginTransaction extends NodeOf<'beginTransaction'> {}

/** `COMMIT` and `END`. */
export interface CommitTransaction extends NodeOf<'commitTransaction'> {}

/** `ROLLBACK` and `ABORT`. */
export interface RollbackTransaction extends NodeOf<'rollbackTransaction'> {}

/** `PREPARE name [(types)] AS statement`. */
export interface Prepare extends NodeOf<'prepare'> {}

export type PreparedStatement = DuckdbNodes[KindsOf<'preparedStatement'>];

/** `EXECUTE name [(parameters)]`. A parameter can have a name: `name := value`. */
export interface Execute extends NodeOf<'execute'> {}

/** `DEALLOCATE [PREPARE] name` and `DEALLOCATE ALL`, which has the name null. */
export interface Deallocate extends NodeOf<'deallocate'> {}

/**
 * `EXPLAIN [ANALYZE] statement` and `EXPLAIN (options) statement`. The words are the options of the list: `EXPLAIN ANALYZE`
 * is `EXPLAIN (ANALYZE)`, `VERBOSE` is the option `verbose`, and `ANALYSE` is `analyze`.
 */
export interface Explain extends NodeOf<'explain'> {}

/** `NEW TEMPORARY EXTERNAL RESOURCE type` and `EXTERNAL RESOURCE name`. */
export interface ExternalResource extends NodeOf<'externalResource'> {}

/** `CREATE EXTERNAL RESOURCE type [AS alias] [(options)]`. */
export interface CreateExternalResource extends NodeOf<'createExternalResource'> {}

/** `REGISTER EXTERNAL RESOURCE type [AS alias] FROM expression`. */
export interface RegisterExternalResource extends NodeOf<'registerExternalResource'> {}

/** `DESTROY EXTERNAL RESOURCE name`. */
export interface DestroyExternalResource extends NodeOf<'destroyExternalResource'> {}

/** `ATTACH TO resource [(options)] AS name [(options)]`: the first options create the resource, the second attach it. */
export interface AttachExternalResource extends NodeOf<'attachExternalResource'> {}

/** `CONNECT TO resource [(options)]`, `CONNECT 'target' [(options)]`, `CONNECT name` and `CONNECT`. */
export interface Connect extends NodeOf<'connect'> {}

export interface Disconnect extends NodeOf<'disconnect'> {}

export type UtilityStatement = DuckdbNodes[KindsOf<'utilityStatement'>];

/** The statements that EXPLAIN can hold. */
export type ExplainableStatement = DuckdbNodes[KindsOf<'explainableStatement'>];
