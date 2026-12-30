export type { ObjectName } from '../../../../../shared/ast/utility.ts';
import type { dropObjectType, KindsOf, NodeOf } from '../schema.ts';
import type { MysqlNodes } from './nodes.ts';

/** `CREATE {DATABASE | SCHEMA} [IF NOT EXISTS] name [options]`. SCHEMA is DATABASE. */
export interface CreateDatabase extends NodeOf<'createDatabase'> {}

/** `ALTER {DATABASE | SCHEMA} [name] options`. Without a name, the statement changes the default database. */
export interface AlterDatabase extends NodeOf<'alterDatabase'> {}

/** `CREATE [OR REPLACE] [modifiers] VIEW [IF NOT EXISTS] name [(columns)] AS query [WITH CHECK OPTION]`. */
export interface CreateView extends NodeOf<'createView'> {}

/** `ALTER [modifiers] VIEW name [(columns)] AS query [WITH CHECK OPTION]`. */
export interface AlterView extends NodeOf<'alterView'> {}

/** The objects of DROP that have a name. TABLES is TABLE and SCHEMA is DATABASE. */
export type DropObjectType = (typeof dropObjectType)[number];

/**
 * `DROP [TEMPORARY] TABLE`, VIEW, DATABASE, TABLESPACE, LOGFILE GROUP, RESOURCE GROUP, SERVER, the programs and MASKING
 * POLICY. The servers ignore RESTRICT and CASCADE, so they add nothing. A name of a server can be a string.
 */
export interface Drop extends NodeOf<'drop'> {}

/** `DROP INDEX name ON table [ALGORITHM = ...] [LOCK = ...]`. */
export interface DropIndex extends NodeOf<'dropIndex'> {}

/** `old TO new` of RENAME TABLE. */
export interface TableRename extends NodeOf<'tableRename'> {}

/** `RENAME {TABLE | TABLES} old TO new, ...`. */
export interface RenameTables extends NodeOf<'renameTables'> {}

/** `TRUNCATE [TABLE] name`. */
export interface Truncate extends NodeOf<'truncate'> {}

/**
 * An option of a tablespace or a log file group, in the written order. Besides the options `name [=] value`, `USE LOGFILE
 * GROUP g` is `useLogfileGroup` with the word, `RENAME TO name` is `renameTo`, `SET ACTIVE` and `SET INACTIVE` are `set`
 * with the word, and NO_WAIT is `noWait` without a value.
 */
export type TablespaceOption = MysqlNodes['definitionOption'];

/** `CREATE [UNDO] TABLESPACE name [ADD DATAFILE 'file'] [options]`. */
export interface CreateTablespace extends NodeOf<'createTablespace'> {}

/**
 * `ALTER TABLESPACE name {ADD | DROP} DATAFILE 'file' [options]`, `ALTER TABLESPACE name options` and `ALTER UNDO
 * TABLESPACE name SET {ACTIVE | INACTIVE} [options]`.
 */
export interface AlterTablespace extends NodeOf<'alterTablespace'> {}

/** `{CREATE | ALTER} LOGFILE GROUP name ADD UNDOFILE 'file' [options]`. */
export interface LogfileGroup extends NodeOf<'logfileGroup'> {}

/** `name value` in `OPTIONS (...)` of CREATE SERVER and ALTER SERVER. */
export interface ServerOption extends NodeOf<'serverOption'> {}

/** `CREATE SERVER name FOREIGN DATA WRAPPER wrapper OPTIONS (...)`. A name can be a string. */
export interface CreateServer extends NodeOf<'createServer'> {}

/** `ALTER SERVER name OPTIONS (...)`. */
export interface AlterServer extends NodeOf<'alterServer'> {}

/** An attribute of CREATE SPATIAL REFERENCE SYSTEM, in the written order. */
export interface SpatialReferenceAttribute extends NodeOf<'spatialReferenceAttribute'> {}

/** `CREATE [OR REPLACE] SPATIAL REFERENCE SYSTEM [IF NOT EXISTS] srid attributes`. */
export interface CreateSpatialReferenceSystem extends NodeOf<'createSpatialReferenceSystem'> {}

/** `DROP SPATIAL REFERENCE SYSTEM [IF EXISTS] srid`. */
export interface DropSpatialReferenceSystem extends NodeOf<'dropSpatialReferenceSystem'> {}

/** A CPU or a range of CPUs of `VCPU = 0-3, 5`. */
export interface CpuRange extends NodeOf<'cpuRange'> {}

/** `CREATE RESOURCE GROUP name TYPE = {SYSTEM | USER} [VCPU = ...] [THREAD_PRIORITY = n] [ENABLE | DISABLE]`. */
export interface CreateResourceGroup extends NodeOf<'createResourceGroup'> {}

/** `ALTER RESOURCE GROUP name [VCPU = ...] [THREAD_PRIORITY = n] [ENABLE | DISABLE] [FORCE]`. */
export interface AlterResourceGroup extends NodeOf<'alterResourceGroup'> {}

export type DefinitionStatement = MysqlNodes[KindsOf<'definitionStatement'>];
