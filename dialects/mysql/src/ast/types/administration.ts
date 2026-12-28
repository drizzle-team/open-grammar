import type { KindsOf, NodeOf, showObject } from '../schema.ts';
import type { MysqlNodes } from './nodes.ts';

/**
 * The listings of SHOW. SCHEMAS is `databases`, CHARSET is `characterSet`, FIELDS is `columns`, INDEX and KEYS are
 * `indexes`, MASTER LOGS is `binaryLogs`, SLAVE STATUS is `replicaStatus`, SLAVE HOSTS
 * is `replicas`, and FUNCTION CODE and PROCEDURE CODE are `functionCode` and `procedureCode`.
 */
export type ShowObject = (typeof showObject)[number];

/**
 * `SHOW [modifiers] listing [FROM database] [LIKE 'pattern' | WHERE condition]`. LOCAL is `session`, and STORAGE before
 * ENGINES adds nothing. `SHOW COLUMNS FROM t FROM db` is `SHOW COLUMNS FROM db.t`, and IN is FROM.
 */
export interface Show extends NodeOf<'show'> {}

/** `SHOW CREATE {DATABASE | TABLE | VIEW | ...} name` and `SHOW CREATE USER account`. SCHEMA is DATABASE. */
export interface ShowCreate extends NodeOf<'showCreate'> {}

/** `SHOW {BINLOG | RELAYLOG} EVENTS [IN 'file'] [FROM position] [LIMIT ...] [FOR CHANNEL c]`. */
export interface ShowLogEvents extends NodeOf<'showLogEvents'> {}

/** `SHOW ENGINE {name | ALL} {STATUS | MUTEX | LOGS}`. ALL is a null engine. */
export interface ShowEngine extends NodeOf<'showEngine'> {}

/** `SHOW {ERRORS | WARNINGS} [LIMIT ...]` and `SHOW COUNT(*) {ERRORS | WARNINGS}`. */
export interface ShowDiagnostics extends NodeOf<'showDiagnostics'> {}

/** `SHOW GRANTS [FOR account [USING roles]]`. */
export interface ShowGrants extends NodeOf<'showGrants'> {}

/** `SHOW PROFILE [types] [FOR QUERY n] [LIMIT ...]`. A type is in camelCase, such as `blockIo`. */
export interface ShowProfile extends NodeOf<'showProfile'> {}

/** `EXPLAIN [ANALYZE] [FORMAT = name] [INTO */
export interface Explain extends NodeOf<'explain'> {}

/** `EXPLAIN [FORMAT = name] FOR CONNECTION id`: the plan of the statement that another connection runs. */
export interface ExplainConnection extends NodeOf<'explainConnection'> {}

/**
 * `{DESCRIBE | DESC | EXPLAIN} table [column | 'pattern']`, which shows the columns of the table. The column is the name,
 * or the pattern with `%` and `_` of a string.
 */
export interface Describe extends NodeOf<'describe'> {}

/** Two databases in parentheses, as in `REPLICATE_REWRITE_DB = ((a, b))`. */
export interface DatabasePair extends NodeOf<'databasePair'> {}

/** A list in parentheses of a replication option: server ids, databases, tables, patterns or pairs of databases. */
export interface ReplicationList extends NodeOf<'replicationList'> {}

/**
 * `name = value` of the replication statements. The name is in upper case as written, such as `SOURCE_HOST`. A word is an
 * `optionWord`, and `user@host` an account name. A name in a list, such as `db.t`, is an `objectName`.
 * `SQL_AFTER_MTS_GAPS` of UNTIL is an option without a value.
 */
export interface ReplicationOption extends NodeOf<'replicationOption'> {}

/** `CHANGE REPLICATION SOURCE TO options [FOR CHANNEL c]`, `CHANGE MASTER TO ...`, which is the same, and `CHANGE REPLICATION FILTER ...`. */
export interface ChangeReplication extends NodeOf<'changeReplication'> {}

/** `START REPLICA [threads] [UNTIL options] [connection options] [FOR CHANNEL c]`. SLAVE is REPLICA. */
export interface StartReplica extends NodeOf<'startReplica'> {}

/** `STOP REPLICA [threads] [FOR CHANNEL c]`. SLAVE is REPLICA. */
export interface StopReplica extends NodeOf<'stopReplica'> {}

/** `START GROUP_REPLICATION [options]` and `STOP GROUP_REPLICATION`. */
export interface GroupReplication extends NodeOf<'groupReplication'> {}

/** `PURGE BINARY LOGS {TO 'file' | BEFORE time}`. MASTER LOGS is BINARY LOGS. */
export interface PurgeBinaryLogs extends NodeOf<'purgeBinaryLogs'> {}

/** A target of RESET: `REPLICA [ALL] [FOR CHANNEL c]` (SLAVE is REPLICA), `MASTER [TO n]` and `BINARY LOGS AND GTIDS [TO n]`. */
export interface ResetTarget extends NodeOf<'resetTarget'> {}

/** `RESET target, ...`. */
export interface ResetReplication extends NodeOf<'resetReplication'> {}

/** `RESET PERSIST [[IF EXISTS] variable]`. */
export interface ResetPersist extends NodeOf<'resetPersist'> {}

/** `KILL [CONNECTION | QUERY] id`. KILL without a word is CONNECTION. */
export interface Kill extends NodeOf<'kill'> {}

/**
 * An option of FLUSH in camelCase, such as `binaryLogs`, `engineLogs`, `errorLogs`, `generalLogs`, `slowLogs`, `relayLogs`,
 * `logs`, `hosts`, `privileges`, `optimizerCosts`, `status` and `userResources`.
 */
export interface FlushOption extends NodeOf<'flushOption'> {}

/** `FLUSH [NO_WRITE_TO_BINLOG | LOCAL] option, ...`. LOCAL is NO_WRITE_TO_BINLOG. */
export interface Flush extends NodeOf<'flush'> {}

/** `FLUSH [LOCAL] {TABLE | TABLES} [tables] [WITH READ LOCK | FOR EXPORT]`. TABLE is TABLES. */
export interface FlushTables extends NodeOf<'flushTables'> {}

/** A table of CACHE INDEX and LOAD INDEX INTO CACHE with its partitions and indexes. KEY is INDEX. */
export interface KeyCacheTable extends NodeOf<'keyCacheTable'> {}

/** `CACHE INDEX tables IN {cache | DEFAULT}`. DEFAULT is a null cache. */
export interface CacheIndex extends NodeOf<'cacheIndex'> {}

/** `LOAD INDEX INTO CACHE tables`. */
export interface LoadIndex extends NodeOf<'loadIndex'> {}

/** SHUTDOWN and RESTART. */
export interface ServerCommand extends NodeOf<'serverCommand'> {}

/**
 * `ANALYZE TABLE ... {UPDATE HISTOGRAM ON columns [WITH n BUCKETS] [{MANUAL | AUTO} UPDATE] | UPDATE HISTOGRAM ON columns
 * USING DATA 'json' | DROP HISTOGRAM ON columns}`.
 */
export interface Histogram extends NodeOf<'histogram'> {}

/**
 * `{ANALYZE | CHECK | CHECKSUM | OPTIMIZE | REPAIR} [NO_WRITE_TO_BINLOG | LOCAL] {TABLE | TABLES} tables [options]`. An
 * option is in camelCase, such as `quick`, `extended`, `forUpgrade` and `useFrm`.
 */
export interface Maintenance extends NodeOf<'maintenance'> {}

/**
 * `INSTALL PLUGIN name SONAME 'library'` and `INSTALL COMPONENT 'urn', ... [SET variable = value, ...]`. The name of a
 * component is its URN.
 */
export interface Install extends NodeOf<'install'> {}

/** `UNINSTALL PLUGIN name` and `UNINSTALL COMPONENT 'urn', ...`. */
export interface Uninstall extends NodeOf<'uninstall'> {}

/**
 * `ALTER INSTANCE {ENABLE | DISABLE} component feature`, `ROTATE component MASTER KEY`, `RELOAD TLS [FOR CHANNEL c] [NO
 * ROLLBACK ON ERROR]` and `RELOAD KEYRING`. The component and the feature keep the spelling of the source, such as `INNODB`
 * and `REDO_LOG`.
 */
export interface AlterInstance extends NodeOf<'alterInstance'> {}

export type AdministrationStatement = MysqlNodes[KindsOf<'administrationStatement'>];
