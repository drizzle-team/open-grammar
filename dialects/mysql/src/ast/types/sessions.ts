import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type {
	ReleaseSavepoint,
	RollbackToSavepoint,
	Savepoint,
	SharedBeginTransaction,
	SharedCommitTransaction,
	SharedRollbackTransaction,
} from '../../../../../shared/ast/utility.ts';
import type {
	BitValueLiteral,
	ColumnReference,
	DefaultValue,
	Expression,
	HexadecimalLiteral,
	IntegerLiteral,
	LocalVariable,
	Parameter,
	StringLiteral,
	UserVariable,
} from './expressions.ts';
import type { Alias, ExportOption, SetItem, Target } from './queries.ts';
import type { AccountName } from './security.ts';

export type { ReleaseSavepoint, RollbackToSavepoint, Savepoint };

/**
 * `START TRANSACTION [characteristics]` and `BEGIN [WORK]`, which is START TRANSACTION. `isReadOnly` is null
 * without an access mode.
 */
export interface BeginTransaction extends SharedBeginTransaction {
	readonly hasConsistentSnapshot: boolean;
	/** `READ ONLY` is true and `READ WRITE` is false. */
	readonly isReadOnly: boolean | null;
}

/** The end of a transaction. A missing clause is null, because the variable completion_type decides it. WORK adds nothing. */
interface TransactionCompletion {
	/** `AND CHAIN` is true and `AND NO CHAIN` is false. */
	readonly isChained: boolean | null;
	/** `RELEASE` is true and `NO RELEASE` is false. */
	readonly hasRelease: boolean | null;
}

/** `COMMIT [WORK] [AND [NO] CHAIN] [[NO] RELEASE]`. */
export interface CommitTransaction extends SharedCommitTransaction, TransactionCompletion {}

/** `ROLLBACK [WORK] [AND [NO] CHAIN] [[NO] RELEASE]`. */
export interface RollbackTransaction extends SharedRollbackTransaction, TransactionCompletion {}

/** A table of LOCK TABLES with its lock. `READ LOCAL` is `readLocal`, and `LOW_PRIORITY WRITE` of 8.0 is `lowPriorityWrite`. */
export interface TableLock extends NodeBase {
	readonly kind: 'tableLock';
	readonly table: QualifiedName;
	readonly alias: Alias | null;
	readonly lock: 'read' | 'readLocal' | 'write' | 'lowPriorityWrite';
}

/** `LOCK {TABLE | TABLES} table lock, ...`. TABLE is TABLES. */
export interface LockTables extends NodeBase {
	readonly kind: 'lockTables';
	readonly tables: readonly TableLock[];
}

/** `LOCK INSTANCE FOR BACKUP`. */
export interface LockInstance extends NodeBase {
	readonly kind: 'lockInstance';
}

/** `UNLOCK {TABLE | TABLES}` and `UNLOCK INSTANCE`. TABLE is TABLES. */
export interface Unlock extends NodeBase {
	readonly kind: 'unlock';
	readonly target: 'tables' | 'instance';
}

/** The id of an XA transaction: the global transaction id, the branch qualifier and the format id. */
export interface Xid extends NodeBase {
	readonly kind: 'xid';
	readonly globalId: StringLiteral | HexadecimalLiteral | BitValueLiteral;
	readonly branch: StringLiteral | HexadecimalLiteral | BitValueLiteral | null;
	readonly formatId: IntegerLiteral | HexadecimalLiteral | null;
}

/**
 * The XA statements. `XA BEGIN` is `XA START`. The option is JOIN or RESUME of START, SUSPEND [FOR MIGRATE] of END, ONE
 * PHASE of COMMIT, and CONVERT XID of RECOVER.
 */
export interface XaStatement extends NodeBase {
	readonly kind: 'xa';
	readonly action: 'start' | 'end' | 'prepare' | 'commit' | 'rollback' | 'recover';
	/** Null for RECOVER. */
	readonly xid: Xid | null;
	readonly option: 'join' | 'resume' | 'suspend' | 'suspendForMigrate' | 'onePhase' | 'convertXid' | null;
}

/** `PREPARE name FROM text`. The text is a string, a user variable, or `?` in a statement that is itself prepared. */
export interface Prepare extends NodeBase {
	readonly kind: 'prepare';
	readonly name: string;
	readonly text: StringLiteral | UserVariable | Parameter;
}

/** `EXECUTE name [USING @a, ...]`. */
export interface Execute extends NodeBase {
	readonly kind: 'execute';
	readonly name: string;
	readonly parameters: readonly UserVariable[];
}

/** `{DEALLOCATE | DROP} PREPARE name`. DROP is DEALLOCATE. */
export interface Deallocate extends NodeBase {
	readonly kind: 'deallocate';
	readonly name: string;
}

/**
 * The value of an assignment of SET. A word, such as `OFF`, is a column reference with the word in the spelling of the source,
 * as a name stands there. A reserved word, such as `ON`, `ALL` or `BINARY`, is in upper case. DEFAULT is `default`.
 */
export type SetValue = Expression | DefaultValue;

/**
 * `variable = value` of SET. `:=` is `=`. The variable is a system variable with its scope (LOCAL is `session`, and the
 * scopes PERSIST and PERSIST_ONLY only stand here), a user variable, or, in a program body, a local variable or a
 * parameter: a name without `@@` that a declaration or a parameter of the body holds. In the body of a trigger, `NEW.a` and
 * `OLD.a` are column references of the row.
 */
export interface VariableSetting extends NodeBase {
	readonly kind: 'variableSetting';
	readonly variable: SettingVariable | UserVariable | LocalVariable | ColumnReference;
	readonly value: SetValue;
}

/**
 * A system variable as the target of SET. The scope is the written one, and null without one: SET then sets the session
 * value. `SET GLOBAL x`, `SET @@global.x` and `SET @@GLOBAL.x` are one form.
 */
export interface SettingVariable extends NodeBase {
	readonly kind: 'settingVariable';
	readonly scope: 'global' | 'session' | 'persist' | 'persistOnly' | null;
	/** The name, with the name of its component first when it has one. */
	readonly name: readonly string[];
}

/** `NAMES {charset [COLLATE collation] | DEFAULT}` of SET. DEFAULT is a null character set. */
export interface SetNames extends NodeBase {
	readonly kind: 'setNames';
	readonly characterSet: string | null;
	readonly collation: string | null;
}

/** `CHARACTER SET {charset | DEFAULT}` of SET. CHARSET and CHAR SET are CHARACTER SET. DEFAULT is a null character set. */
export interface SetCharacterSet extends NodeBase {
	readonly kind: 'setCharacterSet';
	readonly characterSet: string | null;
}

export type SetAssignment = VariableSetting | SetNames | SetCharacterSet;

/** `SET assignment, ...`. */
export interface SetVariables extends NodeBase {
	readonly kind: 'setVariables';
	readonly assignments: readonly SetAssignment[];
}

/**
 * `SET [GLOBAL | SESSION | LOCAL | PERSIST | PERSIST_ONLY] TRANSACTION characteristics`. Without a scope, the
 * characteristics apply to the next transaction only. LOCAL is `session`.
 */
export interface SetTransaction extends NodeBase {
	readonly kind: 'setTransaction';
	readonly scope: 'global' | 'session' | 'persist' | 'persistOnly' | null;
	readonly isolationLevel: 'repeatableRead' | 'readCommitted' | 'readUncommitted' | 'serializable' | null;
	/** `READ ONLY` is true and `READ WRITE` is false. */
	readonly isReadOnly: boolean | null;
}

/**
 * `SET PASSWORD [FOR account] = 'password'` and `SET PASSWORD [FOR account] TO RANDOM`, with `REPLACE 'current'` and
 * `RETAIN CURRENT PASSWORD`.
 */
export interface SetPassword extends NodeBase {
	readonly kind: 'setPassword';
	readonly account: AccountName | null;
	/** Null for TO RANDOM. */
	readonly password: StringLiteral | null;
	readonly isRandom: boolean;
	readonly currentPassword: StringLiteral | null;
	readonly isRetainingCurrent: boolean;
}

/** `CALL name [(arguments)]`. `CALL p` is `CALL p()`. */
export interface Call extends NodeBase {
	readonly kind: 'call';
	readonly name: QualifiedName;
	readonly arguments: readonly Expression[];
}

/** `DO expression [[AS] alias], ...`. The servers take an alias there and ignore it. */
export interface DoExpressions extends NodeBase {
	readonly kind: 'doExpressions';
	readonly expressions: readonly Target[];
}

/** `HANDLER table OPEN [[AS] alias]`. */
export interface HandlerOpen extends NodeBase {
	readonly kind: 'handlerOpen';
	readonly table: QualifiedName;
	readonly alias: Alias | null;
}

/**
 * `HANDLER table READ position [WHERE condition] [LIMIT ...]`. The position is FIRST or NEXT of the table, FIRST, NEXT,
 * PREV or LAST of an index, or a comparison of the index with values.
 */
export interface HandlerRead extends NodeBase {
	readonly kind: 'handlerRead';
	readonly table: QualifiedName;
	/** The index, or null for the order of the table. */
	readonly index: string | null;
	readonly position: 'first' | 'next' | 'prev' | 'last' | '=' | '<=' | '>=' | '<' | '>';
	/** The values of a comparison. */
	readonly values: readonly Expression[];
	readonly where: Expression | null;
	readonly limit: Expression | null;
	readonly offset: Expression | null;
}

/** `HANDLER table CLOSE`. */
export interface HandlerClose extends NodeBase {
	readonly kind: 'handlerClose';
	readonly table: QualifiedName;
}

/** `IGNORE n {LINES | ROWS}` of LOAD. */
export interface IgnoreLines extends NodeBase {
	readonly kind: 'ignoreLines';
	readonly count: number;
	readonly unit: 'lines' | 'rows';
}

/** A setting of a bulk load of HeatWave, such as `PARALLEL = 4`. The name is in lower case. */
export interface BulkLoadSetting extends NodeBase {
	readonly kind: 'bulkLoadSetting';
	readonly name: 'parallel' | 'memory' | 'algorithm' | 'compression';
	readonly value: Expression;
}

/**
 * `LOAD {DATA | XML} [LOW_PRIORITY | CONCURRENT] [LOCAL] INFILE 'file' [REPLACE | IGNORE] INTO TABLE table ...`, and the
 * bulk load of HeatWave from a URL, a URI or S3. `COLUMNS` is `FIELDS`, and CHARSET is CHARACTER SET.
 */
export interface LoadData extends NodeBase {
	readonly kind: 'loadData';
	readonly format: 'data' | 'xml';
	readonly priority: 'lowPriority' | 'concurrent' | null;
	readonly isLocal: boolean;
	/** INFILE for a file, or URL, URI and S3 of a bulk load. */
	readonly sourceType: 'infile' | 'url' | 'uri' | 's3';
	/** The file, or the call of JSON_OBJECT of a bulk load. */
	readonly source: StringLiteral | Expression;
	/** The count of files of a bulk load, or null. */
	readonly fileCount: number | null;
	/** True for `IN PRIMARY KEY ORDER` of a bulk load. */
	readonly isInPrimaryKeyOrder: boolean;
	readonly duplicates: 'replace' | 'ignore' | null;
	readonly table: QualifiedName;
	readonly partitions: readonly string[];
	readonly characterSet: string | null;
	/** The tag of `ROWS IDENTIFIED BY '<tag>'` of LOAD XML, or null. */
	readonly rowTag: StringLiteral | null;
	/** The options of FIELDS and LINES in the written order. */
	readonly options: readonly ExportOption[];
	readonly ignoreLines: IgnoreLines | null;
	/** The columns and user variables of the column list. */
	readonly columns: readonly (ColumnReference | UserVariable)[];
	readonly assignments: readonly SetItem[];
	readonly settings: readonly BulkLoadSetting[];
}

/** `IMPORT TABLE FROM 'file', ...`. */
export interface ImportTable extends NodeBase {
	readonly kind: 'importTable';
	readonly files: readonly StringLiteral[];
}

/** `USE database`. */
export interface Use extends NodeBase {
	readonly kind: 'use';
	readonly database: string;
}

/** `HELP 'topic'`. A name as the topic is its text. */
export interface Help extends NodeBase {
	readonly kind: 'help';
	readonly topic: string;
}

/** `BINLOG 'event'`. */
export interface Binlog extends NodeBase {
	readonly kind: 'binlog';
	readonly event: StringLiteral;
}

/** `CLONE LOCAL DATA DIRECTORY [=] 'directory'`. */
export interface CloneLocal extends NodeBase {
	readonly kind: 'cloneLocal';
	readonly directory: StringLiteral;
}

/** `CLONE INSTANCE FROM account:port IDENTIFIED BY 'password' [DATA DIRECTORY [=] 'directory'] [REQUIRE [NO] SSL]`. */
export interface CloneInstance extends NodeBase {
	readonly kind: 'cloneInstance';
	readonly account: AccountName;
	readonly port: number;
	readonly password: StringLiteral;
	readonly directory: StringLiteral | null;
	/** True for REQUIRE SSL, false for REQUIRE NO SSL, null when not written. */
	readonly isSslRequired: boolean | null;
}

export type SessionStatement =
	| BeginTransaction
	| CommitTransaction
	| RollbackTransaction
	| Savepoint
	| ReleaseSavepoint
	| RollbackToSavepoint
	| LockTables
	| LockInstance
	| Unlock
	| XaStatement
	| Prepare
	| Execute
	| Deallocate
	| SetVariables
	| SetTransaction
	| SetPassword
	| Call
	| DoExpressions
	| HandlerOpen
	| HandlerRead
	| HandlerClose
	| LoadData
	| ImportTable
	| Use
	| Help
	| Binlog
	| CloneLocal
	| CloneInstance;

