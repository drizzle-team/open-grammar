import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { ObjectName, SharedExplain } from '../../../../../shared/ast/utility.ts';
import type { Expression, IntegerLiteral, NullLiteral, NumericLiteral, StringLiteral, UserVariable } from './expressions.ts';
import type { MysqlNodes } from './nodes.ts';
import type { AccountName } from './security.ts';
import type { VariableSetting } from './sessions.ts';
import type { OptionWord } from './tables.ts';

/**
 * The listings of SHOW. SCHEMAS is `databases`, CHARSET is `characterSet`, FIELDS is `columns`, INDEX and KEYS are
 * `indexes`, MASTER LOGS is `binaryLogs`, SLAVE STATUS is `replicaStatus`, SLAVE HOSTS
 * is `replicas`, and FUNCTION CODE and PROCEDURE CODE are `functionCode` and `procedureCode`.
 */
export type ShowObject =
	| 'status'
	| 'variables'
	| 'tables'
	| 'tableStatus'
	| 'openTables'
	| 'databases'
	| 'characterSet'
	| 'collation'
	| 'events'
	| 'triggers'
	| 'functionStatus'
	| 'procedureStatus'
	| 'libraryStatus'
	| 'plugins'
	| 'privileges'
	| 'processlist'
	| 'engines'
	| 'profiles'
	| 'columns'
	| 'indexes'
	| 'binaryLogs'
	| 'binaryLogStatus'
	| 'masterStatus'
	| 'replicaStatus'
	| 'replicas'
	| 'functionCode'
	| 'procedureCode';

/**
 * `SHOW [modifiers] listing [FROM database] [LIKE 'pattern' | WHERE condition]`. LOCAL is `session`, and STORAGE before
 * ENGINES adds nothing. `SHOW COLUMNS FROM t FROM db` is `SHOW COLUMNS FROM db.t`, and IN is FROM.
 */
export interface Show extends NodeBase {
	readonly kind: 'show';
	readonly object: ShowObject;
	readonly scope: 'global' | 'session' | null;
	readonly isFull: boolean;
	readonly isExtended: boolean;
	/** The table of COLUMNS and INDEXES, or the routine of CODE, or null. */
	readonly name: QualifiedName | null;
	/** The database of `FROM database`, or null. */
	readonly database: string | null;
	readonly like: StringLiteral | null;
	readonly where: Expression | null;
	/** The channel of REPLICA STATUS, or null. */
	readonly channel: string | null;
}

/** `SHOW CREATE {DATABASE | TABLE | VIEW | ...} name` and `SHOW CREATE USER account`. SCHEMA is DATABASE. */
export interface ShowCreate extends NodeBase {
	readonly kind: 'showCreate';
	readonly objectType: 'database' | 'table' | 'view' | 'event' | 'function' | 'procedure' | 'trigger' | 'library' | 'maskingPolicy' | 'user';
	readonly hasIfNotExists: boolean;
	/** Null for a user. */
	readonly name: QualifiedName | null;
	/** The account of SHOW CREATE USER, or null. */
	readonly account: AccountName | null;
}

/** `SHOW {BINLOG | RELAYLOG} EVENTS [IN 'file'] [FROM position] [LIMIT ...] [FOR CHANNEL c]`. */
export interface ShowLogEvents extends NodeBase {
	readonly kind: 'showLogEvents';
	readonly log: 'binary' | 'relay';
	readonly file: StringLiteral | null;
	readonly position: number | null;
	readonly limit: Expression | null;
	readonly offset: Expression | null;
	readonly channel: string | null;
}

/** `SHOW ENGINE {name | ALL} {STATUS | MUTEX | LOGS}`. ALL is a null engine. */
export interface ShowEngine extends NodeBase {
	readonly kind: 'showEngine';
	readonly engine: string | null;
	readonly information: 'status' | 'mutex' | 'logs';
}

/** `SHOW {ERRORS | WARNINGS} [LIMIT ...]` and `SHOW COUNT(*) {ERRORS | WARNINGS}`. */
export interface ShowDiagnostics extends NodeBase {
	readonly kind: 'showDiagnostics';
	readonly diagnostics: 'errors' | 'warnings';
	readonly isCount: boolean;
	readonly limit: Expression | null;
	readonly offset: Expression | null;
}

/** `SHOW GRANTS [FOR account [USING roles]]`. */
export interface ShowGrants extends NodeBase {
	readonly kind: 'showGrants';
	readonly account: AccountName | null;
	readonly roles: readonly AccountName[];
}

/** `SHOW PROFILE [types] [FOR QUERY n] [LIMIT ...]`. A type is in camelCase, such as `blockIo`. */
export interface ShowProfile extends NodeBase {
	readonly kind: 'showProfile';
	readonly types: readonly string[];
	readonly queryId: number | null;
	readonly limit: Expression | null;
	readonly offset: Expression | null;
}

/** The options of EXPLAIN of a statement and of EXPLAIN FOR CONNECTION. DESCRIBE and DESC are EXPLAIN. */
interface ExplainOptions {
	/** The format of `FORMAT = name` in the spelling of the source, or null. */
	readonly format: string | null;
	/** The database of `FOR {SCHEMA | DATABASE} name` of 9.x, or null. */
	readonly schema: string | null;
}

/** `EXPLAIN [ANALYZE] [FORMAT = name] [INTO @variable] [FOR SCHEMA name] statement`. ANALYZE runs the statement. */
export interface Explain extends SharedExplain<MysqlNodes>, ExplainOptions {
	readonly isAnalyze: boolean;
	/** The user variable of `INTO @variable` of 9.x, which gets the plan as JSON, or null. */
	readonly into: UserVariable | null;
}

/** `EXPLAIN [FORMAT = name] FOR CONNECTION id`: the plan of the statement that another connection runs. */
export interface ExplainConnection extends NodeBase, ExplainOptions {
	readonly kind: 'explainConnection';
	readonly connectionId: number;
}

/**
 * `{DESCRIBE | DESC | EXPLAIN} table [column | 'pattern']`, which shows the columns of the table. The column is the name,
 * or the pattern with `%` and `_` of a string.
 */
export interface Describe extends NodeBase {
	readonly kind: 'describe';
	readonly table: QualifiedName;
	readonly column: string | null;
}

/** Two databases in parentheses, as in `REPLICATE_REWRITE_DB = ((a, b))`. */
export interface DatabasePair extends NodeBase {
	readonly kind: 'databasePair';
	readonly from: string;
	readonly to: string;
}

/** A list in parentheses of a replication option: server ids, databases, tables, patterns or pairs of databases. */
export interface ReplicationList extends NodeBase {
	readonly kind: 'replicationList';
	readonly items: readonly (IntegerLiteral | StringLiteral | ObjectName | DatabasePair)[];
}

/**
 * `name = value` of the replication statements. The name is in upper case as written, such as `SOURCE_HOST`. A word is an
 * `optionWord`, and `user@host` an account name. A name in a list, such as `db.t`, is an `objectName`.
 * `SQL_AFTER_MTS_GAPS` of UNTIL is an option without a value.
 */
export interface ReplicationOption extends NodeBase {
	readonly kind: 'replicationOption';
	readonly name: string;
	readonly value: StringLiteral | IntegerLiteral | NumericLiteral | NullLiteral | OptionWord | AccountName | ReplicationList | null;
}

/** `CHANGE REPLICATION SOURCE TO options [FOR CHANNEL c]`, `CHANGE MASTER TO ...`, which is the same, and `CHANGE REPLICATION FILTER ...`. */
export interface ChangeReplication extends NodeBase {
	readonly kind: 'changeReplication';
	readonly target: 'source' | 'filter';
	readonly options: readonly ReplicationOption[];
	readonly channel: string | null;
}

/** `START REPLICA [threads] [UNTIL options] [connection options] [FOR CHANNEL c]`. SLAVE is REPLICA. */
export interface StartReplica extends NodeBase {
	readonly kind: 'startReplica';
	readonly threads: readonly ('ioThread' | 'sqlThread')[];
	readonly until: readonly ReplicationOption[];
	readonly connectionOptions: readonly ReplicationOption[];
	readonly channel: string | null;
}

/** `STOP REPLICA [threads] [FOR CHANNEL c]`. SLAVE is REPLICA. */
export interface StopReplica extends NodeBase {
	readonly kind: 'stopReplica';
	readonly threads: readonly ('ioThread' | 'sqlThread')[];
	readonly channel: string | null;
}

/** `START GROUP_REPLICATION [options]` and `STOP GROUP_REPLICATION`. */
export interface GroupReplication extends NodeBase {
	readonly kind: 'groupReplication';
	readonly action: 'start' | 'stop';
	readonly options: readonly ReplicationOption[];
}

/** `PURGE BINARY LOGS {TO 'file' | BEFORE time}`. MASTER LOGS is BINARY LOGS. */
export interface PurgeBinaryLogs extends NodeBase {
	readonly kind: 'purgeBinaryLogs';
	readonly to: StringLiteral | null;
	readonly before: Expression | null;
}

/** A target of RESET: `REPLICA [ALL] [FOR CHANNEL c]` (SLAVE is REPLICA), `MASTER [TO n]` and `BINARY LOGS AND GTIDS [TO n]`. */
export interface ResetTarget extends NodeBase {
	readonly kind: 'resetTarget';
	readonly target: 'replica' | 'master' | 'binaryLogsAndGtids';
	readonly isAll: boolean;
	readonly channel: string | null;
	/** The number of the first binary log file after the reset, or null. */
	readonly binaryLogIndex: number | null;
}

/** `RESET target, ...`. */
export interface ResetReplication extends NodeBase {
	readonly kind: 'resetReplication';
	readonly targets: readonly ResetTarget[];
}

/** `RESET PERSIST [[IF EXISTS] variable]`. */
export interface ResetPersist extends NodeBase {
	readonly kind: 'resetPersist';
	readonly hasIfExists: boolean;
	/** The name, with the name of its component first when it has one, or null for all variables. */
	readonly variable: readonly string[] | null;
}

/** `KILL [CONNECTION | QUERY] id`. KILL without a word is CONNECTION. */
export interface Kill extends NodeBase {
	readonly kind: 'kill';
	readonly target: 'connection' | 'query';
	readonly id: Expression;
}

/**
 * An option of FLUSH in camelCase, such as `binaryLogs`, `engineLogs`, `errorLogs`, `generalLogs`, `slowLogs`, `relayLogs`,
 * `logs`, `hosts`, `privileges`, `optimizerCosts`, `status` and `userResources`.
 */
export interface FlushOption extends NodeBase {
	readonly kind: 'flushOption';
	readonly option: string;
	/** The channel of RELAY LOGS, or null. */
	readonly channel: string | null;
}

/** `FLUSH [NO_WRITE_TO_BINLOG | LOCAL] option, ...`. LOCAL is NO_WRITE_TO_BINLOG. */
export interface Flush extends NodeBase {
	readonly kind: 'flush';
	/** True for NO_WRITE_TO_BINLOG and LOCAL: the statement is not written to the binary log. */
	readonly isLocal: boolean;
	readonly options: readonly FlushOption[];
}

/** `FLUSH [LOCAL] {TABLE | TABLES} [tables] [WITH READ LOCK | FOR EXPORT]`. TABLE is TABLES. */
export interface FlushTables extends NodeBase {
	readonly kind: 'flushTables';
	readonly isLocal: boolean;
	readonly tables: readonly QualifiedName[];
	readonly mode: 'withReadLock' | 'forExport' | null;
}

/** A table of CACHE INDEX and LOAD INDEX INTO CACHE with its partitions and indexes. KEY is INDEX. */
export interface KeyCacheTable extends NodeBase {
	readonly kind: 'keyCacheTable';
	readonly table: QualifiedName;
	readonly partitions: readonly string[];
	/** True for `PARTITION (ALL)`. */
	readonly isAllPartitions: boolean;
	/** The indexes of `INDEX (...)`, or an empty list. `PRIMARY` is the primary key. */
	readonly indexes: readonly string[];
	/** False without an INDEX clause, which takes every index. */
	readonly hasIndexList: boolean;
	/** True for IGNORE LEAVES of LOAD INDEX INTO CACHE. */
	readonly isIgnoringLeaves: boolean;
}

/** `CACHE INDEX tables IN {cache | DEFAULT}`. DEFAULT is a null cache. */
export interface CacheIndex extends NodeBase {
	readonly kind: 'cacheIndex';
	readonly tables: readonly KeyCacheTable[];
	readonly keyCache: string | null;
}

/** `LOAD INDEX INTO CACHE tables`. */
export interface LoadIndex extends NodeBase {
	readonly kind: 'loadIndex';
	readonly tables: readonly KeyCacheTable[];
}

/** SHUTDOWN and RESTART. */
export interface ServerCommand extends NodeBase {
	readonly kind: 'serverCommand';
	readonly command: 'shutdown' | 'restart';
}

/**
 * `ANALYZE TABLE ... {UPDATE HISTOGRAM ON columns [WITH n BUCKETS] [{MANUAL | AUTO} UPDATE] | UPDATE HISTOGRAM ON columns
 * USING DATA 'json' | DROP HISTOGRAM ON columns}`.
 */
export interface Histogram extends NodeBase {
	readonly kind: 'histogram';
	readonly action: 'update' | 'drop';
	readonly columns: readonly string[];
	readonly buckets: number | null;
	readonly updateMode: 'manual' | 'auto' | null;
	readonly data: StringLiteral | null;
}

/**
 * `{ANALYZE | CHECK | CHECKSUM | OPTIMIZE | REPAIR} [NO_WRITE_TO_BINLOG | LOCAL] {TABLE | TABLES} tables [options]`. An
 * option is in camelCase, such as `quick`, `extended`, `forUpgrade` and `useFrm`.
 */
export interface Maintenance extends NodeBase {
	readonly kind: 'maintenance';
	readonly operation: 'analyze' | 'check' | 'checksum' | 'optimize' | 'repair';
	readonly isLocal: boolean;
	readonly tables: readonly QualifiedName[];
	readonly options: readonly string[];
	readonly histogram: Histogram | null;
}

/**
 * `INSTALL PLUGIN name SONAME 'library'` and `INSTALL COMPONENT 'urn', ... [SET variable = value, ...]`. The name of a
 * component is its URN.
 */
export interface Install extends NodeBase {
	readonly kind: 'install';
	readonly objectType: 'plugin' | 'component';
	readonly names: readonly string[];
	/** The library of a plugin, or null. */
	readonly library: StringLiteral | null;
	readonly settings: readonly VariableSetting[];
}

/** `UNINSTALL PLUGIN name` and `UNINSTALL COMPONENT 'urn', ...`. */
export interface Uninstall extends NodeBase {
	readonly kind: 'uninstall';
	readonly objectType: 'plugin' | 'component';
	readonly names: readonly string[];
}

/**
 * `ALTER INSTANCE {ENABLE | DISABLE} component feature`, `ROTATE component MASTER KEY`, `RELOAD TLS [FOR CHANNEL c] [NO
 * ROLLBACK ON ERROR]` and `RELOAD KEYRING`. The component and the feature keep the spelling of the source, such as `INNODB`
 * and `REDO_LOG`.
 */
export interface AlterInstance extends NodeBase {
	readonly kind: 'alterInstance';
	readonly action: 'enable' | 'disable' | 'rotateMasterKey' | 'reloadTls' | 'reloadKeyring';
	readonly component: string | null;
	readonly feature: string | null;
	readonly channel: string | null;
	/** False for NO ROLLBACK ON ERROR. */
	readonly hasRollbackOnError: boolean;
}

export type AdministrationStatement =
	| Show
	| ShowCreate
	| ShowLogEvents
	| ShowEngine
	| ShowDiagnostics
	| ShowGrants
	| ShowProfile
	| Explain
	| ExplainConnection
	| Describe
	| ChangeReplication
	| StartReplica
	| StopReplica
	| GroupReplication
	| PurgeBinaryLogs
	| ResetReplication
	| ResetPersist
	| Kill
	| Flush
	| FlushTables
	| CacheIndex
	| LoadIndex
	| ServerCommand
	| Maintenance
	| Install
	| Uninstall
	| AlterInstance;
