import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { SharedCreateView } from '../../../../../shared/ast/tables.ts';
import type { ObjectName, SharedDrop } from '../../../../../shared/ast/utility.ts';
import type { IntegerLiteral, NumericLiteral, StringLiteral } from './expressions.ts';
import type { MysqlNodes } from './nodes.ts';
import type { AccountName } from './security.ts';
import type { DefinitionOption } from './tables.ts';

export type { ObjectName };

/** `CREATE {DATABASE | SCHEMA} [IF NOT EXISTS] name [options]`. SCHEMA is DATABASE. */
export interface CreateDatabase extends NodeBase {
	readonly kind: 'createDatabase';
	readonly hasIfNotExists: boolean;
	readonly name: string;
	readonly options: readonly DefinitionOption[];
}

/** `ALTER {DATABASE | SCHEMA} [name] options`. Without a name, the statement changes the default database. */
export interface AlterDatabase extends NodeBase {
	readonly kind: 'alterDatabase';
	readonly name: string | null;
	readonly options: readonly DefinitionOption[];
}

/** The words before VIEW that CREATE VIEW and ALTER VIEW share. */
interface ViewProperties {
	/** Null when not written. */
	readonly algorithm: 'undefined' | 'merge' | 'temptable' | null;
	readonly definer: AccountName | null;
	/** Null when not written. */
	readonly sqlSecurity: 'definer' | 'invoker' | null;
	/** True for MATERIALIZED of 9.x. */
	readonly isMaterialized: boolean;
	/** True for `JSON [RELATIONAL] DUALITY VIEW` of 9.x. RELATIONAL adds nothing. */
	readonly isJsonDuality: boolean;
	/** The option of `WITH [CASCADED | LOCAL] CHECK OPTION`, or null. CASCADED is the default. */
	readonly checkOption: 'cascaded' | 'local' | null;
}

/** `CREATE [OR REPLACE] [modifiers] VIEW [IF NOT EXISTS] name [(columns)] AS query [WITH CHECK OPTION]`. */
export interface CreateView extends SharedCreateView<MysqlNodes>, ViewProperties {
	readonly isOrReplace: boolean;
	readonly hasIfNotExists: boolean;
}

/** `ALTER [modifiers] VIEW name [(columns)] AS query [WITH CHECK OPTION]`. */
export interface AlterView extends NodeBase, ViewProperties {
	readonly kind: 'alterView';
	readonly name: QualifiedName;
	readonly columns: readonly string[];
	readonly query: MysqlNodes['selectStatement'];
}

/** The objects of DROP that have a name. TABLES is TABLE and SCHEMA is DATABASE. */
export type DropObjectType =
	| 'table'
	| 'view'
	| 'database'
	| 'tablespace'
	| 'undoTablespace'
	| 'logfileGroup'
	| 'resourceGroup'
	| 'server'
	| 'procedure'
	| 'function'
	| 'trigger'
	| 'event'
	| 'library'
	| 'maskingPolicy';

/**
 * `DROP [TEMPORARY] TABLE`, VIEW, DATABASE, TABLESPACE, LOGFILE GROUP, RESOURCE GROUP, SERVER, the programs and MASKING
 * POLICY. The servers ignore RESTRICT and CASCADE, so they add nothing. A name of a server can be a string.
 */
export interface Drop extends SharedDrop {
	readonly objectType: DropObjectType;
	readonly isTemporary: boolean;
	readonly objects: readonly ObjectName[];
	/** True for FORCE after DROP RESOURCE GROUP. */
	readonly isForced: boolean;
	/** The options after the names, such as `ENGINE = NDB` of DROP TABLESPACE. */
	readonly options: readonly DefinitionOption[];
}

/** `DROP INDEX name ON table [ALGORITHM = ...] [LOCK = ...]`. */
export interface DropIndex extends NodeBase {
	readonly kind: 'dropIndex';
	readonly name: string;
	readonly table: QualifiedName;
	readonly options: readonly DefinitionOption[];
}

/** `old TO new` of RENAME TABLE. */
export interface TableRename extends NodeBase {
	readonly kind: 'tableRename';
	readonly name: QualifiedName;
	readonly newName: QualifiedName;
}

/** `RENAME {TABLE | TABLES} old TO new, ...`. */
export interface RenameTables extends NodeBase {
	readonly kind: 'renameTables';
	readonly renames: readonly TableRename[];
}

/** `TRUNCATE [TABLE] name`. */
export interface Truncate extends NodeBase {
	readonly kind: 'truncate';
	readonly table: QualifiedName;
}

/**
 * An option of a tablespace or a log file group, in the written order. Besides the options `name [=] value`, `USE LOGFILE
 * GROUP g` is `useLogfileGroup` with the word, `RENAME TO name` is `renameTo`, `SET ACTIVE` and `SET INACTIVE` are `set`
 * with the word, and NO_WAIT is `noWait` without a value.
 */
export type TablespaceOption = DefinitionOption;

/** `CREATE [UNDO] TABLESPACE name [ADD DATAFILE 'file'] [options]`. */
export interface CreateTablespace extends NodeBase {
	readonly kind: 'createTablespace';
	readonly isUndo: boolean;
	readonly name: string;
	readonly dataFile: StringLiteral | null;
	readonly options: readonly TablespaceOption[];
}

/**
 * `ALTER TABLESPACE name {ADD | DROP} DATAFILE 'file' [options]`, `ALTER TABLESPACE name options` and `ALTER UNDO
 * TABLESPACE name SET {ACTIVE | INACTIVE} [options]`.
 */
export interface AlterTablespace extends NodeBase {
	readonly kind: 'alterTablespace';
	readonly isUndo: boolean;
	readonly name: string;
	/** The change of the data files, or null. */
	readonly dataFileAction: 'add' | 'drop' | null;
	readonly dataFile: StringLiteral | null;
	/** The state of `SET ACTIVE` and `SET INACTIVE` of an undo tablespace, or null. */
	readonly state: 'active' | 'inactive' | null;
	readonly options: readonly TablespaceOption[];
}

/** `{CREATE | ALTER} LOGFILE GROUP name ADD UNDOFILE 'file' [options]`. */
export interface LogfileGroup extends NodeBase {
	readonly kind: 'logfileGroup';
	readonly isAlter: boolean;
	readonly name: string;
	readonly undoFile: StringLiteral;
	readonly options: readonly TablespaceOption[];
}

/** `name value` in `OPTIONS (...)` of CREATE SERVER and ALTER SERVER. */
export interface ServerOption extends NodeBase {
	readonly kind: 'serverOption';
	readonly name: 'host' | 'database' | 'user' | 'password' | 'socket' | 'owner' | 'port';
	readonly value: StringLiteral | IntegerLiteral | NumericLiteral;
}

/** `CREATE SERVER name FOREIGN DATA WRAPPER wrapper OPTIONS (...)`. A name can be a string. */
export interface CreateServer extends NodeBase {
	readonly kind: 'createServer';
	readonly name: string;
	readonly wrapper: string;
	readonly options: readonly ServerOption[];
}

/** `ALTER SERVER name OPTIONS (...)`. */
export interface AlterServer extends NodeBase {
	readonly kind: 'alterServer';
	readonly name: string;
	readonly options: readonly ServerOption[];
}

/** An attribute of CREATE SPATIAL REFERENCE SYSTEM, in the written order. */
export interface SpatialReferenceAttribute extends NodeBase {
	readonly kind: 'spatialReferenceAttribute';
	readonly name: 'name' | 'definition' | 'description' | 'organization';
	readonly value: StringLiteral;
	/** The number of `ORGANIZATION 'name' IDENTIFIED BY number`, or null. */
	readonly identifier: number | null;
}

/** `CREATE [OR REPLACE] SPATIAL REFERENCE SYSTEM [IF NOT EXISTS] srid attributes`. */
export interface CreateSpatialReferenceSystem extends NodeBase {
	readonly kind: 'createSpatialReferenceSystem';
	readonly isOrReplace: boolean;
	readonly hasIfNotExists: boolean;
	readonly srid: number;
	readonly attributes: readonly SpatialReferenceAttribute[];
}

/** `DROP SPATIAL REFERENCE SYSTEM [IF EXISTS] srid`. */
export interface DropSpatialReferenceSystem extends NodeBase {
	readonly kind: 'dropSpatialReferenceSystem';
	readonly hasIfExists: boolean;
	readonly srid: number;
}

/** A CPU or a range of CPUs of `VCPU = 0-3, 5`. */
export interface CpuRange extends NodeBase {
	readonly kind: 'cpuRange';
	readonly first: number;
	/** The last CPU of a range, or null for one CPU. */
	readonly last: number | null;
}

/** The attributes that CREATE and ALTER RESOURCE GROUP share. `=` adds nothing. */
interface ResourceGroupProperties {
	readonly name: string;
	readonly cpus: readonly CpuRange[];
	readonly threadPriority: number | null;
	/** True for ENABLE, false for DISABLE, null when not written. */
	readonly isEnabled: boolean | null;
}

/** `CREATE RESOURCE GROUP name TYPE = {SYSTEM | USER} [VCPU = ...] [THREAD_PRIORITY = n] [ENABLE | DISABLE]`. */
export interface CreateResourceGroup extends NodeBase, ResourceGroupProperties {
	readonly kind: 'createResourceGroup';
	readonly groupType: 'system' | 'user';
}

/** `ALTER RESOURCE GROUP name [VCPU = ...] [THREAD_PRIORITY = n] [ENABLE | DISABLE] [FORCE]`. */
export interface AlterResourceGroup extends NodeBase, ResourceGroupProperties {
	readonly kind: 'alterResourceGroup';
	readonly isForced: boolean;
}

export type DefinitionStatement =
	| CreateDatabase
	| AlterDatabase
	| CreateView
	| AlterView
	| Drop
	| DropIndex
	| RenameTables
	| Truncate
	| CreateTablespace
	| AlterTablespace
	| LogfileGroup
	| CreateServer
	| AlterServer
	| CreateSpatialReferenceSystem
	| DropSpatialReferenceSystem
	| CreateResourceGroup
	| AlterResourceGroup;
