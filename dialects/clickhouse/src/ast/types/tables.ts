import type { FieldsOf, KindsOf, NodeOf, referentialAction, tableElements } from '../schema.ts';
import type { ClickhouseNodes } from './nodes.ts';

/**
 * A column: the name, the type and the attributes. A column of ALTER can leave out the type, and a column of CREATE TABLE
 * with a default can too. The name of a column of a Nested column has its parts with dots, such as `n.a`.
 */
export interface ColumnDefinition extends NodeOf<'columnDefinition'> {}

export interface ColumnNull extends NodeOf<'columnNull'> {}

export interface ColumnNotNull extends NodeOf<'columnNotNull'> {}

export interface ColumnPrimaryKey extends NodeOf<'columnPrimaryKey'> {}

/** `DEFAULT expr`. */
export interface ColumnDefault extends NodeOf<'columnDefault'> {}

/** `EPHEMERAL [expr]`: a column that an insert can give, which the table never stores. */
export interface ColumnEphemeral extends NodeOf<'columnEphemeral'> {}

/** `INDEX name expr [TYPE type(args)] [GRANULARITY n]`, a skipping index. */
export interface IndexDefinition extends NodeOf<'indexDefinition'> {}

/** `CONSTRAINT name CHECK expr`, which an insert must pass. */
export interface CheckConstraint extends NodeOf<'checkConstraint'> {}

/** `CONSTRAINT name ASSUME expr`, which the optimizer takes as true and never checks. */
export interface AssumeConstraint extends NodeOf<'assumeConstraint'> {}

/** `PROJECTION name (SELECT ...)` or `PROJECTION name INDEX expr TYPE type`, with `WITH SETTINGS (...)`. */
export interface ProjectionDefinition extends NodeOf<'projectionDefinition'> {}

/** The query of a projection: WITH, SELECT, WHERE, GROUP BY and ORDER BY over the rows of the table. */
export interface ProjectionQuery extends NodeOf<'projectionQuery'> {}

/** `CODEC name(...)` in the list of a table, the codec of a column or of a subcolumn `name.sub`. */
export interface CodecDeclaration extends NodeOf<'codecDeclaration'> {}

/** `PRIMARY KEY expr` in the list of a table. */
export interface PrimaryKeyDeclaration extends NodeOf<'primaryKeyDeclaration'> {}

/** A missing action is `noAction`. */
export type ReferentialAction = (typeof referentialAction)[number];

/** `FOREIGN KEY expr REFERENCES t expr [ON DELETE ...] [ON UPDATE ...]`, which ClickHouse reads and ignores. */
export interface ForeignKeyDeclaration extends NodeOf<'foreignKeyDeclaration'> {}

export type TableConstraint = ClickhouseNodes[KindsOf<'tableConstraint'>];

export type TableElement = ClickhouseNodes[KindsOf<'tableElement'>];

/** The items of the list in brackets of a table, one list for each kind of item. */
export interface TableElements extends FieldsOf<typeof tableElements> {}

/** `ENGINE [=] name[(args)]`. A missing list differs from an empty one: `Memory` and `Memory()` are both valid. */
export interface Engine extends NodeOf<'engine'> {}

/** The storage of a table: the engine and its clauses in any order, each at most once. */
export interface Storage extends NodeOf<'storage'> {}

/** `ORDER BY expr [ASC | DESC]` of the storage. An order in brackets, `ORDER BY (a DESC, b)`, is part of its key elements. */
export interface StorageOrderBy extends NodeOf<'storageOrderBy'> {}

/** An inner table of a TimeSeries table, such as `DATA ENGINE = MergeTree` or `TAGS TO t`. */
export interface ViewTarget extends NodeOf<'viewTarget'> {}

/** An element of TTL: the expression and what happens when it passes. */
export interface TtlElement extends NodeOf<'ttlElement'> {}

/** The partition of a command: an expression, `ID 'id'`, or ALL. */
export interface Partition extends NodeOf<'partition'> {}

/** `ALTER [TEMPORARY] TABLE t [ON CLUSTER c] command, ... [SETTINGS ...]`. */
export interface AlterTable extends NodeOf<'alterTable'> {}

/** `ALTER DATABASE name [ON CLUSTER c] command, ...`. */
export interface AlterDatabase extends NodeOf<'alterDatabase'> {}

/** FIRST or AFTER a column. */
export interface ColumnPosition extends NodeOf<'columnPosition'> {}

/** `ADD COLUMN`, `ADD INDEX`, `ADD PROJECTION`, `ADD CONSTRAINT` and `ADD STATISTICS`. */
export interface AddElement extends NodeOf<'addElement'> {}

/** `STATISTICS a, b TYPE tdigest, minmax`. */
export interface StatisticsDefinition extends NodeOf<'statisticsDefinition'> {}

/** `MODIFY COLUMN`, `MODIFY PROJECTION`, `MODIFY CONSTRAINT` and `MODIFY STATISTICS`. */
export interface ModifyElement extends NodeOf<'modifyElement'> {}

/** `MODIFY COLUMN c ADD ENUM VALUES (...)`. */
export interface AddEnumValues extends NodeOf<'addEnumValues'> {}

/** `MODIFY COLUMN c REMOVE property`, such as DEFAULT, CODEC or TTL. */
export interface RemoveColumnProperty extends NodeOf<'removeColumnProperty'> {}

/** `MODIFY COLUMN c MODIFY SETTING ...` and `MODIFY COLUMN c RESET SETTING ...`. */
export interface ColumnSettingChange extends NodeOf<'columnSettingChange'> {}

/** `ALTER COLUMN c TYPE type [attributes]`. */
export interface AlterColumnType extends NodeOf<'alterColumnType'> {}

/** `RENAME COLUMN [IF EXISTS] a TO b`. */
export interface RenameColumn extends NodeOf<'renameColumn'> {}

/** `COMMENT COLUMN [IF EXISTS] c 'text'`. */
export interface CommentColumn extends NodeOf<'commentColumn'> {}

/** `DROP`, `CLEAR` or `MATERIALIZE` of a column, an index, a projection, a constraint or statistics, also `IN PARTITION p`. */
export interface AlterElement extends NodeOf<'alterElement'> {}

/** `MODIFY ORDER BY`, `MODIFY SAMPLE BY` and `MODIFY TTL` of the table, and `MODIFY QUERY` of a materialized view. */
export interface ModifyTableExpression extends NodeOf<'modifyTableExpression'> {}

export interface ModifyTtl extends NodeOf<'modifyTtl'> {}

/** `REMOVE SAMPLE BY` and `REMOVE TTL`. */
export interface RemoveTableProperty extends NodeOf<'removeTableProperty'> {}

/** `MATERIALIZE TTL`, `APPLY DELETED MASK`, `APPLY PATCHES` and `REWRITE PARTS`, also `IN PARTITION p`: work on the parts of the table. */
export interface PartsOperation extends NodeOf<'partsOperation'> {}

/** `MODIFY SETTING ...` and `RESET SETTING ...` of the table. */
export interface TableSettingChange extends NodeOf<'tableSettingChange'> {}

export interface ModifyComment extends NodeOf<'modifyComment'> {}

export interface ModifyQuery extends NodeOf<'modifyQuery'> {}

export interface ModifySqlSecurity extends NodeOf<'modifySqlSecurity'> {}

export interface ModifyRefresh extends NodeOf<'modifyRefresh'> {}

/** `DELETE [IN PARTITION p] WHERE expr`, a mutation that deletes rows. */
export interface DeleteMutation extends NodeOf<'deleteMutation'> {}

/** `UPDATE a = expr, ... [IN PARTITION p] WHERE expr`, a mutation that changes rows. */
export interface UpdateMutation extends NodeOf<'updateMutation'> {}

/**
 * A command on a partition or a part: DROP [DETACHED], FORGET, ATTACH, DETACH, REPLACE, FETCH and MOVE. FROM names a
 * table for ATTACH and REPLACE, and the path in ZooKeeper for FETCH.
 */
export interface PartitionCommand extends NodeOf<'partitionCommand'> {}

/** `TO DISK 'd'`, `TO VOLUME 'v'`, `TO TABLE t` or `TO SHARD 'path'` of MOVE. */
export interface MoveDestination extends NodeOf<'moveDestination'> {}

/** `FREEZE [PARTITION p] [WITH NAME 'name']` and UNFREEZE, the backups of the parts. */
export interface Freeze extends NodeOf<'freeze'> {}

/** `EXECUTE name(args)`, a command of the table engine. */
export interface ExecuteCommand extends NodeOf<'executeCommand'> {}

export type AlterAction = ClickhouseNodes[KindsOf<'alterAction'>];

export type TableStatement = ClickhouseNodes[KindsOf<'tableStatement'>];

export type TableNode = ClickhouseNodes[KindsOf<'tableNode'>];
