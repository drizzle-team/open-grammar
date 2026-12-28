export type { ReleaseSavepoint, RollbackToSavepoint, Savepoint } from '../../../../../shared/ast/utility.ts';
import type { KindsOf, NodeOf } from '../schema.ts';
import type { MysqlNodes } from './nodes.ts';

/**
 * `START TRANSACTION [characteristics]` and `BEGIN [WORK]`, which is START TRANSACTION. `isReadOnly` is null
 * without an access mode.
 */
export interface BeginTransaction extends NodeOf<'beginTransaction'> {}

/** `COMMIT [WORK] [AND [NO] CHAIN] [[NO] RELEASE]`. */
export interface CommitTransaction extends NodeOf<'commitTransaction'> {}

/** `ROLLBACK [WORK] [AND [NO] CHAIN] [[NO] RELEASE]`. */
export interface RollbackTransaction extends NodeOf<'rollbackTransaction'> {}

/** A table of LOCK TABLES with its lock. `READ LOCAL` is `readLocal`, and `LOW_PRIORITY WRITE` of 8.0 is `lowPriorityWrite`. */
export interface TableLock extends NodeOf<'tableLock'> {}

/** `LOCK {TABLE | TABLES} table lock, ...`. TABLE is TABLES. */
export interface LockTables extends NodeOf<'lockTables'> {}

/** `LOCK INSTANCE FOR BACKUP`. */
export interface LockInstance extends NodeOf<'lockInstance'> {}

/** `UNLOCK {TABLE | TABLES}` and `UNLOCK INSTANCE`. TABLE is TABLES. */
export interface Unlock extends NodeOf<'unlock'> {}

/** The id of an XA transaction: the global transaction id, the branch qualifier and the format id. */
export interface Xid extends NodeOf<'xid'> {}

/**
 * The XA statements. `XA BEGIN` is `XA START`. The option is JOIN or RESUME of START, SUSPEND [FOR MIGRATE] of END, ONE
 * PHASE of COMMIT, and CONVERT XID of RECOVER.
 */
export interface XaStatement extends NodeOf<'xa'> {}

/** `PREPARE name FROM text`. The text is a string, a user variable, or `?` in a statement that is itself prepared. */
export interface Prepare extends NodeOf<'prepare'> {}

/** `EXECUTE name [USING */
export interface Execute extends NodeOf<'execute'> {}

/** `{DEALLOCATE | DROP} PREPARE name`. DROP is DEALLOCATE. */
export interface Deallocate extends NodeOf<'deallocate'> {}

/**
 * The value of an assignment of SET. A word, such as `OFF`, is a column reference with the word in the spelling of the source,
 * as a name stands there. A reserved word, such as `ON`, `ALL` or `BINARY`, is in upper case. DEFAULT is `default`.
 */
export type SetValue = MysqlNodes[KindsOf<'setValue'>];

/**
 * `variable = value` of SET. `:=` is `=`. The variable is a system variable with its scope (LOCAL is `session`, and the
 * scopes PERSIST and PERSIST_ONLY only stand here), a user variable, or, in a program body, a local variable or a
 * parameter: a name without `@@` that a declaration or a parameter of the body holds. In the body of a trigger, `NEW.a` and
 * `OLD.a` are column references of the row.
 */
export interface VariableSetting extends NodeOf<'variableSetting'> {}

/**
 * A system variable as the target of SET. The scope is the written one, and null without one: SET then sets the session
 * value. `SET GLOBAL x`, `SET
 */
export interface SettingVariable extends NodeOf<'settingVariable'> {}

/** `NAMES {charset [COLLATE collation] | DEFAULT}` of SET. DEFAULT is a null character set. */
export interface SetNames extends NodeOf<'setNames'> {}

/** `CHARACTER SET {charset | DEFAULT}` of SET. CHARSET and CHAR SET are CHARACTER SET. DEFAULT is a null character set. */
export interface SetCharacterSet extends NodeOf<'setCharacterSet'> {}

export type SetAssignment = MysqlNodes[KindsOf<'setAssignment'>];

/** `SET assignment, ...`. */
export interface SetVariables extends NodeOf<'setVariables'> {}

/**
 * `SET [GLOBAL | SESSION | LOCAL | PERSIST | PERSIST_ONLY] TRANSACTION characteristics`. Without a scope, the
 * characteristics apply to the next transaction only. LOCAL is `session`.
 */
export interface SetTransaction extends NodeOf<'setTransaction'> {}

/**
 * `SET PASSWORD [FOR account] = 'password'` and `SET PASSWORD [FOR account] TO RANDOM`, with `REPLACE 'current'` and
 * `RETAIN CURRENT PASSWORD`.
 */
export interface SetPassword extends NodeOf<'setPassword'> {}

/** `CALL name [(arguments)]`. `CALL p` is `CALL p()`. */
export interface Call extends NodeOf<'call'> {}

/** `DO expression [[AS] alias], ...`. The servers take an alias there and ignore it. */
export interface DoExpressions extends NodeOf<'doExpressions'> {}

/** `HANDLER table OPEN [[AS] alias]`. */
export interface HandlerOpen extends NodeOf<'handlerOpen'> {}

/**
 * `HANDLER table READ position [WHERE condition] [LIMIT ...]`. The position is FIRST or NEXT of the table, FIRST, NEXT,
 * PREV or LAST of an index, or a comparison of the index with values.
 */
export interface HandlerRead extends NodeOf<'handlerRead'> {}

/** `HANDLER table CLOSE`. */
export interface HandlerClose extends NodeOf<'handlerClose'> {}

/** `IGNORE n {LINES | ROWS}` of LOAD. */
export interface IgnoreLines extends NodeOf<'ignoreLines'> {}

/** A setting of a bulk load of HeatWave, such as `PARALLEL = 4`. The name is in lower case. */
export interface BulkLoadSetting extends NodeOf<'bulkLoadSetting'> {}

/**
 * `LOAD {DATA | XML} [LOW_PRIORITY | CONCURRENT] [LOCAL] INFILE 'file' [REPLACE | IGNORE] INTO TABLE table ...`, and the
 * bulk load of HeatWave from a URL, a URI or S3. `COLUMNS` is `FIELDS`, and CHARSET is CHARACTER SET.
 */
export interface LoadData extends NodeOf<'loadData'> {}

/** `IMPORT TABLE FROM 'file', ...`. */
export interface ImportTable extends NodeOf<'importTable'> {}

/** `USE database`. */
export interface Use extends NodeOf<'use'> {}

/** `HELP 'topic'`. A name as the topic is its text. */
export interface Help extends NodeOf<'help'> {}

/** `BINLOG 'event'`. */
export interface Binlog extends NodeOf<'binlog'> {}

/** `CLONE LOCAL DATA DIRECTORY [=] 'directory'`. */
export interface CloneLocal extends NodeOf<'cloneLocal'> {}

/** `CLONE INSTANCE FROM account:port IDENTIFIED BY 'password' [DATA DIRECTORY [=] 'directory'] [REQUIRE [NO] SSL]`. */
export interface CloneInstance extends NodeOf<'cloneInstance'> {}

export type SessionStatement = MysqlNodes[KindsOf<'sessionStatement'>];
