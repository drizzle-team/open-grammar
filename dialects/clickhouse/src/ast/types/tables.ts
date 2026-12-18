import type {
	SharedCheckConstraint,
	SharedColumnDefault,
	SharedColumnDefinition,
	SharedColumnNotNull,
	SharedColumnNull,
	SharedColumnPrimaryKey,
} from '../../../../../shared/ast/tables.ts';
import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { Expression, TypeName } from './expressions.ts';
import type { ClickhouseNodes } from './nodes.ts';
import type { Assignment, SelectStatement, Setting } from './queries.ts';
import type { RefreshClause, SqlSecurity } from './definitions.ts';

/**
 * A column: the name, the type and the attributes. A column of ALTER can leave out the type, and a column of CREATE TABLE
 * with a default can too. The name of a column of a Nested column has its parts with dots, such as `n.a`.
 */
export interface ColumnDefinition extends SharedColumnDefinition<ClickhouseNodes> {}

export interface ColumnNull extends SharedColumnNull {}
export interface ColumnNotNull extends SharedColumnNotNull {}
export interface ColumnPrimaryKey extends SharedColumnPrimaryKey {}

/** `DEFAULT expr`. */
export interface ColumnDefault extends SharedColumnDefault<ClickhouseNodes> {}

/** `MATERIALIZED expr`: a column that the server computes on insert. */
export interface ColumnMaterialized extends NodeBase {
	readonly kind: 'columnMaterialized';
	readonly expression: Expression;
}

/** `ALIAS expr`: a column that the server computes on read and never stores. */
export interface ColumnAlias extends NodeBase {
	readonly kind: 'columnAlias';
	readonly expression: Expression;
}

/** `EPHEMERAL [expr]`: a column that an insert can give, which the table never stores. */
export interface ColumnEphemeral extends NodeBase {
	readonly kind: 'columnEphemeral';
	readonly expression: Expression | null;
}

export interface ColumnAutoIncrement extends NodeBase {
	readonly kind: 'columnAutoIncrement';
}

export interface ColumnComment extends NodeBase {
	readonly kind: 'columnComment';
	readonly comment: string;
}

/** `CODEC(Delta, ZSTD(3))`: the compression of the column, as calls or names. */
export interface ColumnCodec extends NodeBase {
	readonly kind: 'columnCodec';
	readonly codecs: readonly Expression[];
}

/** `STATISTICS(tdigest, minmax)`. */
export interface ColumnStatistics extends NodeBase {
	readonly kind: 'columnStatistics';
	readonly types: readonly Expression[];
}

/** `TTL expr`: when the values of the column expire. */
export interface ColumnTtl extends NodeBase {
	readonly kind: 'columnTtl';
	readonly expression: Expression;
}

/** `SETTINGS (name = value, ...)` of a column. */
export interface ColumnSettings extends NodeBase {
	readonly kind: 'columnSettings';
	readonly settings: readonly Setting[];
}

export type ColumnConstraint =
	| ColumnNull
	| ColumnNotNull
	| ColumnPrimaryKey
	| ColumnDefault
	| ColumnMaterialized
	| ColumnAlias
	| ColumnEphemeral
	| ColumnAutoIncrement
	| ColumnComment
	| ColumnCodec
	| ColumnStatistics
	| ColumnTtl
	| ColumnSettings;

/** `INDEX name expr [TYPE type(args)] [GRANULARITY n]`, a skipping index. */
export interface IndexDefinition extends NodeBase {
	readonly kind: 'indexDefinition';
	readonly name: string;
	readonly expression: Expression;
	readonly type: TypeName | null;
	readonly granularity: number | null;
}

/** `CONSTRAINT name CHECK expr`, which an insert must pass. */
export interface CheckConstraint extends SharedCheckConstraint<ClickhouseNodes> {}

/** `CONSTRAINT name ASSUME expr`, which the optimizer takes as true and never checks. */
export interface AssumeConstraint extends NodeBase {
	readonly kind: 'assumeConstraint';
	readonly name: string;
	readonly expression: Expression;
}

/** `PROJECTION name (SELECT ...)` or `PROJECTION name INDEX expr TYPE type`, with `WITH SETTINGS (...)`. */
export interface ProjectionDefinition extends NodeBase {
	readonly kind: 'projectionDefinition';
	readonly name: string;
	/** The query of the projection, or null for an index. */
	readonly query: ProjectionQuery | null;
	readonly index: readonly Expression[];
	readonly indexType: TypeName | null;
	readonly settings: readonly Setting[];
}

/** The query of a projection: WITH, SELECT, WHERE, GROUP BY and ORDER BY over the rows of the table. */
export interface ProjectionQuery extends NodeBase {
	readonly kind: 'projectionQuery';
	readonly with: readonly Expression[];
	readonly targets: readonly import('./queries.ts').Target[];
	readonly where: Expression | null;
	readonly groupBy: readonly Expression[];
	readonly orderBy: readonly Expression[];
}

/** `CODEC name(...)` in the list of a table, the codec of a column or of a subcolumn `name.sub`. */
export interface CodecDeclaration extends NodeBase {
	readonly kind: 'codecDeclaration';
	readonly column: QualifiedName;
	readonly codecs: readonly Expression[];
}

/** `PRIMARY KEY expr` in the list of a table. */
export interface PrimaryKeyDeclaration extends NodeBase {
	readonly kind: 'primaryKeyDeclaration';
	readonly expression: Expression;
}

/** A missing action is `noAction`. */
export type ReferentialAction = 'noAction' | 'restrict' | 'cascade' | 'setNull' | 'setDefault';

/** `FOREIGN KEY expr REFERENCES t expr [ON DELETE ...] [ON UPDATE ...]`, which ClickHouse reads and ignores. */
export interface ForeignKeyDeclaration extends NodeBase {
	readonly kind: 'foreignKeyDeclaration';
	readonly columns: Expression;
	readonly table: QualifiedName;
	readonly referencedColumns: Expression;
	readonly onDelete: ReferentialAction;
	readonly onUpdate: ReferentialAction;
}

export type TableElement = ColumnDefinition | IndexDefinition | CheckConstraint | AssumeConstraint | ProjectionDefinition | CodecDeclaration | PrimaryKeyDeclaration | ForeignKeyDeclaration;

/** `ENGINE [=] name[(args)]`. A missing list differs from an empty one: `Memory` and `Memory()` are both valid. */
export interface Engine extends NodeBase {
	readonly kind: 'engine';
	readonly name: string;
	readonly arguments: readonly Expression[] | null;
}

/** The storage of a table: the engine and its clauses in any order, each at most once. */
export interface Storage extends NodeBase {
	readonly kind: 'storage';
	readonly engine: Engine | null;
	readonly partitionBy: Expression | null;
	readonly primaryKey: Expression | null;
	readonly orderBy: StorageOrderBy | null;
	readonly sampleBy: Expression | null;
	readonly uniqueKey: Expression | null;
	readonly ttl: readonly TtlElement[];
	readonly settings: readonly Setting[];
	/** The inner tables of a TimeSeries table. */
	readonly targets: readonly ViewTarget[];
}

/** `ORDER BY expr [ASC | DESC]` of the storage. An order in brackets, `ORDER BY (a DESC, b)`, is part of its key elements. */
export interface StorageOrderBy extends NodeBase {
	readonly kind: 'storageOrderBy';
	readonly expression: Expression;
	readonly direction: 'asc' | 'desc' | null;
}

/** An inner table of a TimeSeries table, such as `DATA ENGINE = MergeTree` or `TAGS TO t`. */
export interface ViewTarget extends NodeBase {
	readonly kind: 'viewTarget';
	readonly target: 'data' | 'tags' | 'metrics' | 'samples' | 'recentSamples' | 'timeRanges' | 'metricFamilies';
	/** The table of `TO name` or of `name`, or null for an inner table. */
	readonly table: QualifiedName | null;
	readonly isInner: boolean;
	readonly uuid: string | null;
	readonly elements: readonly TableElement[];
	/** The storage of an inner table: its engine and the clauses after it. */
	readonly storage: Storage | null;
}

/** An element of TTL: the expression and what happens when it passes. */
export interface TtlElement extends NodeBase {
	readonly kind: 'ttlElement';
	readonly expression: Expression;
	/** Null when not written, which deletes the rows. */
	readonly action: 'delete' | 'recompress' | 'toDisk' | 'toVolume' | 'groupBy' | null;
	readonly codecs: readonly Expression[];
	/** The disk or the volume. */
	readonly destination: string | null;
	readonly hasIfExists: boolean;
	readonly groupBy: readonly Expression[];
	readonly assignments: readonly Assignment[];
	readonly where: Expression | null;
}

/** The partition of a command: an expression, `ID 'id'`, or ALL. */
export interface Partition extends NodeBase {
	readonly kind: 'partition';
	readonly value: Expression | null;
	/** The id of `ID 'id'`, a string or a query parameter. */
	readonly id: Expression | null;
	readonly isAll: boolean;
}

/** `ALTER [TEMPORARY] TABLE t [ON CLUSTER c] command, ... [SETTINGS ...]`. */
export interface AlterTable extends NodeBase {
	readonly kind: 'alterTable';
	readonly name: QualifiedName;
	readonly isTemporary: boolean;
	readonly cluster: string | null;
	readonly actions: readonly AlterAction[];
	readonly settings: readonly Setting[];
}

/** `ALTER DATABASE name [ON CLUSTER c] command, ...`. */
export interface AlterDatabase extends NodeBase {
	readonly kind: 'alterDatabase';
	readonly name: string;
	readonly cluster: string | null;
	readonly actions: readonly AlterAction[];
}

/** FIRST or AFTER a column. */
export interface ColumnPosition extends NodeBase {
	readonly kind: 'columnPosition';
	/** The column before the new place, or null for FIRST. */
	readonly after: string | null;
}

/** `ADD COLUMN`, `ADD INDEX`, `ADD PROJECTION`, `ADD CONSTRAINT` and `ADD STATISTICS`. */
export interface AddElement extends NodeBase {
	readonly kind: 'addElement';
	readonly element: ColumnDefinition | IndexDefinition | ProjectionDefinition | CheckConstraint | AssumeConstraint | StatisticsDefinition;
	readonly hasIfNotExists: boolean;
	readonly position: ColumnPosition | null;
}

/** `STATISTICS a, b TYPE tdigest, minmax`. */
export interface StatisticsDefinition extends NodeBase {
	readonly kind: 'statisticsDefinition';
	readonly columns: readonly string[];
	readonly types: readonly Expression[];
}

/** `MODIFY COLUMN`, `MODIFY PROJECTION`, `MODIFY CONSTRAINT` and `MODIFY STATISTICS`. */
export interface ModifyElement extends NodeBase {
	readonly kind: 'modifyElement';
	readonly element: ColumnDefinition | ProjectionDefinition | CheckConstraint | AssumeConstraint | StatisticsDefinition;
	readonly hasIfExists: boolean;
	readonly position: ColumnPosition | null;
}

/** `MODIFY COLUMN c ADD ENUM VALUES (...)`. */
export interface AddEnumValues extends NodeBase {
	readonly kind: 'addEnumValues';
	readonly column: string;
	readonly hasIfExists: boolean;
	readonly values: readonly Expression[];
}

/** `MODIFY COLUMN c REMOVE property`, such as DEFAULT, CODEC or TTL. */
export interface RemoveColumnProperty extends NodeBase {
	readonly kind: 'removeColumnProperty';
	readonly column: string;
	readonly hasIfExists: boolean;
	/** The word of the property, in upper case. */
	readonly property: string;
}

/** `MODIFY COLUMN c MODIFY SETTING ...` and `MODIFY COLUMN c RESET SETTING ...`. */
export interface ColumnSettingChange extends NodeBase {
	readonly kind: 'columnSettingChange';
	readonly column: string;
	readonly hasIfExists: boolean;
	readonly settings: readonly Setting[];
	/** The names of RESET SETTING. */
	readonly resets: readonly string[];
}

/** `ALTER COLUMN c TYPE type [attributes]`. */
export interface AlterColumnType extends NodeBase {
	readonly kind: 'alterColumnType';
	readonly column: string;
	readonly hasIfExists: boolean;
	readonly type: TypeName;
	readonly constraints: readonly ColumnConstraint[];
}

/** `RENAME COLUMN [IF EXISTS] a TO b`. */
export interface RenameColumn extends NodeBase {
	readonly kind: 'renameColumn';
	readonly column: string;
	readonly newName: string;
	readonly hasIfExists: boolean;
}

/** `COMMENT COLUMN [IF EXISTS] c 'text'`. */
export interface CommentColumn extends NodeBase {
	readonly kind: 'commentColumn';
	readonly column: string;
	readonly hasIfExists: boolean;
	readonly comment: string;
}

/** `DROP`, `CLEAR` or `MATERIALIZE` of a column, an index, a projection, a constraint or statistics, also `IN PARTITION p`. */
export interface AlterElement extends NodeBase {
	readonly kind: 'alterElement';
	readonly action: 'drop' | 'clear' | 'materialize';
	readonly objectType: 'column' | 'index' | 'projection' | 'constraint' | 'statistics';
	readonly names: readonly string[];
	readonly hasIfExists: boolean;
	readonly partitions: readonly Partition[];
}

/** `MODIFY ORDER BY`, `MODIFY SAMPLE BY` and `MODIFY TTL` of the table, and `MODIFY QUERY` of a materialized view. */
export interface ModifyTableExpression extends NodeBase {
	readonly kind: 'modifyTableExpression';
	readonly property: 'orderBy' | 'sampleBy';
	readonly expression: Expression;
}

export interface ModifyTtl extends NodeBase {
	readonly kind: 'modifyTtl';
	readonly ttl: readonly TtlElement[];
}

/** `REMOVE SAMPLE BY` and `REMOVE TTL`. */
export interface RemoveTableProperty extends NodeBase {
	readonly kind: 'removeTableProperty';
	readonly property: 'sampleBy' | 'ttl';
}

/** `MATERIALIZE TTL`, `APPLY DELETED MASK`, `APPLY PATCHES` and `REWRITE PARTS`, also `IN PARTITION p`: work on the parts of the table. */
export interface PartsOperation extends NodeBase {
	readonly kind: 'partsOperation';
	readonly operation: 'materializeTtl' | 'applyDeletedMask' | 'applyPatches' | 'rewriteParts';
	readonly partitions: readonly Partition[];
}

/** `MODIFY SETTING ...` and `RESET SETTING ...` of the table. */
export interface TableSettingChange extends NodeBase {
	readonly kind: 'tableSettingChange';
	readonly settings: readonly Setting[];
	readonly resets: readonly string[];
}

export interface ModifyComment extends NodeBase {
	readonly kind: 'modifyComment';
	readonly comment: string;
}

export interface ModifyQuery extends NodeBase {
	readonly kind: 'modifyQuery';
	readonly query: SelectStatement;
}

export interface ModifySqlSecurity extends NodeBase {
	readonly kind: 'modifySqlSecurity';
	readonly security: SqlSecurity;
}

export interface ModifyRefresh extends NodeBase {
	readonly kind: 'modifyRefresh';
	readonly refresh: RefreshClause;
}

/** `DELETE [IN PARTITION p] WHERE expr`, a mutation that deletes rows. */
export interface DeleteMutation extends NodeBase {
	readonly kind: 'deleteMutation';
	readonly partitions: readonly Partition[];
	readonly where: Expression;
}

/** `UPDATE a = expr, ... [IN PARTITION p] WHERE expr`, a mutation that changes rows. */
export interface UpdateMutation extends NodeBase {
	readonly kind: 'updateMutation';
	readonly assignments: readonly Assignment[];
	readonly partitions: readonly Partition[];
	readonly where: Expression;
}

/**
 * A command on a partition or a part: DROP [DETACHED], FORGET, ATTACH, DETACH, REPLACE, FETCH and MOVE. FROM names a
 * table for ATTACH and REPLACE, and the path in ZooKeeper for FETCH.
 */
export interface PartitionCommand extends NodeBase {
	readonly kind: 'partitionCommand';
	readonly action: 'drop' | 'forget' | 'attach' | 'detach' | 'replace' | 'fetch' | 'move';
	readonly isPart: boolean;
	readonly isDetached: boolean;
	readonly partition: Partition;
	readonly fromTable: QualifiedName | null;
	readonly fromPath: string | null;
	readonly destination: MoveDestination | null;
}

/** `TO DISK 'd'`, `TO VOLUME 'v'`, `TO TABLE t` or `TO SHARD 'path'` of MOVE. */
export interface MoveDestination extends NodeBase {
	readonly kind: 'moveDestination';
	readonly destinationType: 'disk' | 'volume' | 'table' | 'shard';
	readonly name: string | null;
	readonly table: QualifiedName | null;
}

/** `FREEZE [PARTITION p] [WITH NAME 'name']` and UNFREEZE, the backups of the parts. */
export interface Freeze extends NodeBase {
	readonly kind: 'freeze';
	readonly isUnfreeze: boolean;
	readonly partition: Partition | null;
	readonly name: string | null;
}

/** `EXECUTE name(args)`, a command of the table engine. */
export interface ExecuteCommand extends NodeBase {
	readonly kind: 'executeCommand';
	readonly name: string;
	readonly arguments: readonly Expression[];
}

export type AlterAction =
	| AddElement
	| ModifyElement
	| AddEnumValues
	| RemoveColumnProperty
	| ColumnSettingChange
	| AlterColumnType
	| RenameColumn
	| CommentColumn
	| AlterElement
	| ModifyTableExpression
	| ModifyTtl
	| RemoveTableProperty
	| PartsOperation
	| TableSettingChange
	| ModifyComment
	| ModifyQuery
	| ModifySqlSecurity
	| ModifyRefresh
	| DeleteMutation
	| UpdateMutation
	| PartitionCommand
	| Freeze
	| ExecuteCommand;

export type TableStatement = AlterTable | AlterDatabase;

export type TableNode =
	| ColumnDefinition
	| ColumnConstraint
	| TableElement
	| ProjectionQuery
	| Engine
	| Storage
	| StorageOrderBy
	| ViewTarget
	| TtlElement
	| Partition
	| AlterTable
	| AlterDatabase
	| ColumnPosition
	| StatisticsDefinition
	| AlterAction
	| MoveDestination;

