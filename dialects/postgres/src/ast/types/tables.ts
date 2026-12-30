export type { ReferentialAction } from '../../../../../shared/ast/tables.ts';
import type {
	alterTableObjectType,
	constraintDeferral,
	foreignKeyMatch,
	identityGeneration,
	KindsOf,
	NodeOf,
	onCommitAction,
	relationPersistence,
	tableLikeOption,
	triggerFiring,
} from '../schema.ts';
import type { PostgresNodes } from './nodes.ts';

/** `TEMP`, `TEMPORARY`, `LOCAL TEMP` and `GLOBAL TEMP` are all `temporary`. */
export type RelationPersistence = (typeof relationPersistence)[number];

/**
 * `name type [STORAGE s] [COMPRESSION c] [OPTIONS (...)] clauses` in CREATE TABLE and ALTER TABLE ADD COLUMN.
 * Postgres accepts a repeated `NOT NULL`, `NULL` and `UNIQUE`. The first one is in the AST.
 */
export interface ColumnDefinition extends NodeOf<'columnDefinition'> {}

/** `[CONSTRAINT name] NOT NULL [NO INHERIT]` on a column. */
export interface ColumnNotNull extends NodeOf<'columnNotNull'> {}

/** `[CONSTRAINT name] NULL` on a column. */
export interface ColumnNull extends NodeOf<'columnNull'> {}

/** `[CONSTRAINT name] UNIQUE [NULLS [NOT] DISTINCT] [WITH (...)] [USING INDEX TABLESPACE t] [deferral]` on a column. */
export interface ColumnUnique extends NodeOf<'columnUnique'> {}

/** `[CONSTRAINT name] PRIMARY KEY [WITH (...)] [USING INDEX TABLESPACE t] [deferral]` on a column. */
export interface ColumnPrimaryKey extends NodeOf<'columnPrimaryKey'> {}

/** `[CONSTRAINT name] CHECK (expression) [NO INHERIT] [[NOT] ENFORCED]` on a column. */
export interface ColumnCheck extends NodeOf<'columnCheck'> {}

/** `[CONSTRAINT name] DEFAULT expression` on a column. */
export interface ColumnDefault extends NodeOf<'columnDefault'> {}

export type IdentityGeneration = (typeof identityGeneration)[number];

/** `[CONSTRAINT name] GENERATED ALWAYS | BY DEFAULT AS IDENTITY [(sequence options)]` on a column. */
export interface ColumnIdentity extends NodeOf<'columnIdentity'> {}

/** `[CONSTRAINT name] GENERATED ALWAYS AS (expression) [STORED | VIRTUAL]`. A missing kind is `virtual`, as in Postgres. */
export interface ColumnGenerated extends NodeOf<'columnGenerated'> {}

/** `[CONSTRAINT name] REFERENCES table [(columns)] [MATCH ...] [ON UPDATE ...] [ON DELETE ...] [deferral] [[NOT] ENFORCED]` on a column. */
export interface ColumnForeignKey extends NodeOf<'columnForeignKey'> {}

/** A clause of a column, which the column holds in the field of its kind. */
export type ColumnClause = PostgresNodes[KindsOf<'columnClause'>];

/** `MATCH SIMPLE` and a missing clause are both `simple`. Postgres rejects `MATCH PARTIAL` in the grammar. */
export type ForeignKeyMatch = (typeof foreignKeyMatch)[number];

/**
 * The deferral of a constraint. `INITIALLY DEFERRED` implies `DEFERRABLE`. `NOT DEFERRABLE`,
 * `INITIALLY IMMEDIATE` alone and a missing clause are `notDeferrable`.
 */
export type ConstraintDeferral = (typeof constraintDeferral)[number];

/** `[CONSTRAINT name] CHECK (expression)` with `NO INHERIT`, `NOT VALID` and `[NOT] ENFORCED`. */
export interface CheckConstraint extends NodeOf<'checkConstraint'> {}

/** `[CONSTRAINT name] NOT NULL column [NO INHERIT] [NOT VALID]` in a table element list. */
export interface NotNullConstraint extends NodeOf<'notNullConstraint'> {}

/** `[CONSTRAINT name] UNIQUE [NULLS [NOT] DISTINCT] (columns [WITHOUT OVERLAPS]) ...` or `UNIQUE USING INDEX name`. */
export interface UniqueConstraint extends NodeOf<'uniqueConstraint'> {}

/** `[CONSTRAINT name] PRIMARY KEY (columns [WITHOUT OVERLAPS]) ...` or `PRIMARY KEY USING INDEX name`. */
export interface PrimaryKeyConstraint extends NodeOf<'primaryKeyConstraint'> {}

/** `element WITH operator` in EXCLUDE. `WITH OPERATOR(op)` is `WITH op`. */
export interface ExclusionElement extends NodeOf<'exclusionElement'> {}

/** `[CONSTRAINT name] EXCLUDE [USING method] (elements) ... [WHERE (predicate)]`. A missing method is `btree`. */
export interface ExclusionConstraint extends NodeOf<'exclusionConstraint'> {}

/** `[CONSTRAINT name] FOREIGN KEY (columns [, PERIOD column]) REFERENCES table [(columns [, PERIOD column])] ...`. */
export interface ForeignKeyConstraint extends NodeOf<'foreignKeyConstraint'> {}

export type TableConstraint = PostgresNodes[KindsOf<'tableConstraint'>];

export type TableLikeOption = (typeof tableLikeOption)[number];

/**
 * `LIKE table INCLUDING ... EXCLUDING ...`. The clauses fold into the set of included options, in the order of
 * `TableLikeOption`, as Postgres folds them into a bit mask: `INCLUDING ALL EXCLUDING INDEXES` lists all options but `indexes`.
 */
export interface TableLikeClause extends NodeOf<'tableLike'> {}

/** `FOR VALUES WITH (MODULUS m, REMAINDER r)`, in either order. */
export interface HashPartitionBound extends NodeOf<'hashPartitionBound'> {}

/** `FOR VALUES IN (values)`. */
export interface ListPartitionBound extends NodeOf<'listPartitionBound'> {}

/** `FOR VALUES FROM (values) TO (values)`. `MINVALUE` and `MAXVALUE` are column references, as in the Postgres parser. */
export interface RangePartitionBound extends NodeOf<'rangePartitionBound'> {}

export interface DefaultPartitionBound extends NodeOf<'defaultPartitionBound'> {}

export type PartitionBound = PostgresNodes[KindsOf<'partitionBound'>];

/** An item of `PARTITION BY strategy (...)`. `(a)` is the column `a`. */
export interface PartitionElement extends NodeOf<'partitionElement'> {}

/** `PARTITION BY LIST | RANGE | HASH (elements)`. */
export interface PartitionSpecification extends NodeOf<'partitionSpecification'> {}

/** The options of a sequence or of an identity column. */
export interface SequenceOptions extends NodeOf<'sequenceOptions'> {}

/** `ON COMMIT DROP | DELETE ROWS | PRESERVE ROWS`. */
export type OnCommitAction = (typeof onCommitAction)[number];

/**
 * `CREATE [TEMPORARY | UNLOGGED] TABLE [IF NOT EXISTS] name (...)`, also `OF type` and `PARTITION OF parent`.
 * `WITHOUT OIDS` adds nothing.
 */
export interface CreateTable extends NodeOf<'createTable'> {}

/** `CREATE [TEMPORARY | UNLOGGED] TABLE [IF NOT EXISTS] name [(columns)] ... AS query [WITH [NO] DATA]`. */
export interface CreateTableAs extends NodeOf<'createTableAs'> {}

/** `CREATE [UNLOGGED] MATERIALIZED VIEW [IF NOT EXISTS] name [(columns)] ... AS query [WITH [NO] DATA]`. */
export interface CreateMaterializedView extends NodeOf<'createMaterializedView'> {}

/**
 * `CREATE [OR REPLACE] [TEMPORARY] [RECURSIVE] VIEW name [(columns)] [WITH (...)] AS query [WITH [CASCADED | LOCAL] CHECK OPTION]`.
 * `WITH CHECK OPTION` is `cascaded`. The query of a recursive view is the query as written.
 */
export interface CreateView extends NodeOf<'createView'> {}

/**
 * `CREATE [UNIQUE] INDEX [CONCURRENTLY] [[IF NOT EXISTS] name] ON [ONLY] table [USING method] (elements) ...`.
 * A missing method is `btree`.
 */
export interface CreateIndex extends NodeOf<'createIndex'> {}

/** An item of CREATE STATISTICS. `(a)` is the column `a`. */
export interface StatisticsElement extends NodeOf<'statisticsElement'> {}

/** `CREATE STATISTICS [[IF NOT EXISTS] name] [(kinds)] ON elements FROM tables`. */
export interface CreateStatistics extends NodeOf<'createStatistics'> {}

/** `ALTER STATISTICS [IF EXISTS] name SET STATISTICS target`. `DEFAULT` is a null target. */
export interface AlterStatistics extends NodeOf<'alterStatistics'> {}

export interface CreateSequence extends NodeOf<'createSequence'> {}

/** `ALTER SEQUENCE [IF EXISTS] name options`. The forms with ALTER TABLE actions are `alterTable`. */
export interface AlterSequence extends NodeOf<'alterSequence'> {}

export type AlterTableObjectType = (typeof alterTableObjectType)[number];

/** `ALTER TABLE | INDEX | SEQUENCE | VIEW | MATERIALIZED VIEW | FOREIGN TABLE [IF EXISTS] [ONLY] name actions`. */
export interface AlterTable extends NodeOf<'alterTable'> {}

/** `ALTER TABLE | INDEX | MATERIALIZED VIEW ALL IN TABLESPACE t [OWNED BY roles] SET TABLESPACE n [NOWAIT]`. */
export interface AlterTableMoveAll extends NodeOf<'alterTableMoveAll'> {}

/** `ADD [COLUMN] [IF NOT EXISTS] definition`. */
export interface AlterTableAddColumn extends NodeOf<'addColumn'> {}

/** `ALTER [COLUMN] c SET DEFAULT expression`, or `DROP DEFAULT` with a null expression. */
export interface AlterTableColumnDefault extends NodeOf<'alterColumnDefault'> {}

/** `ALTER [COLUMN] c SET NOT NULL` or `DROP NOT NULL`. */
export interface AlterTableColumnNotNull extends NodeOf<'alterColumnNotNull'> {}

/** `ALTER [COLUMN] c SET EXPRESSION AS (expression)`. */
export interface AlterTableSetExpression extends NodeOf<'setExpression'> {}

/** `ALTER [COLUMN] c DROP EXPRESSION [IF EXISTS]`. */
export interface AlterTableDropExpression extends NodeOf<'dropExpression'> {}

/** `ALTER [COLUMN] c SET STATISTICS target`, with a column name or a column number. `DEFAULT` is a null target. */
export interface AlterTableSetStatistics extends NodeOf<'setStatistics'> {}

/** `ALTER [COLUMN] c SET (options)` or `RESET (options)`. */
export interface AlterTableColumnOptions extends NodeOf<'alterColumnOptions'> {}

/** `ALTER [COLUMN] c SET STORAGE mode`. `DEFAULT` is `default`. */
export interface AlterTableSetStorage extends NodeOf<'setStorage'> {}

/** `ALTER [COLUMN] c SET COMPRESSION method`. `DEFAULT` is `default`. */
export interface AlterTableSetCompression extends NodeOf<'setCompression'> {}

/** `ALTER [COLUMN] c ADD GENERATED ALWAYS | BY DEFAULT AS IDENTITY [(sequence options)]`. */
export interface AlterTableAddIdentity extends NodeOf<'addIdentity'> {}

/** `ALTER [COLUMN] c SET sequence option | RESTART [WITH n] | SET GENERATED ...`, one or more. `SET` before an option adds nothing. */
export interface AlterTableSetIdentity extends NodeOf<'setIdentity'> {}

/** `ALTER [COLUMN] c DROP IDENTITY [IF EXISTS]`. */
export interface AlterTableDropIdentity extends NodeOf<'dropIdentity'> {}

/** `DROP [COLUMN] [IF EXISTS] c [CASCADE | RESTRICT]`. */
export interface AlterTableDropColumn extends NodeOf<'dropColumn'> {}

/** `ALTER [COLUMN] c [SET DATA] TYPE type [COLLATE collation] [USING expression]`. */
export interface AlterTableColumnType extends NodeOf<'alterColumnType'> {}

/**
 * An item of `OPTIONS (...)` in ALTER: `[ADD | SET] name 'value'` or `DROP name`.
 * An item without a keyword is `add`, as in Postgres.
 */
export interface GenericOptionChange extends NodeOf<'genericOptionChange'> {}

/** `ALTER [COLUMN] c OPTIONS (...)` of a foreign table. */
export interface AlterTableColumnGenericOptions extends NodeOf<'alterColumnGenericOptions'> {}

/** `ADD table constraint`. */
export interface AlterTableAddConstraint extends NodeOf<'addConstraint'> {}

/**
 * `ALTER CONSTRAINT name attributes` and `ALTER CONSTRAINT name INHERIT`.
 * A null field is not changed. Any deferral clause sets the whole deferral, so `INITIALLY IMMEDIATE` alone is `notDeferrable`.
 */
export interface AlterTableAlterConstraint extends NodeOf<'alterConstraint'> {}

/** `VALIDATE CONSTRAINT name`. */
export interface AlterTableValidateConstraint extends NodeOf<'validateConstraint'> {}

/** `DROP CONSTRAINT [IF EXISTS] name [CASCADE | RESTRICT]`. */
export interface AlterTableDropConstraint extends NodeOf<'dropConstraint'> {}

/** `SET WITHOUT OIDS`, which Postgres accepts and ignores. */
export interface AlterTableSetWithoutOids extends NodeOf<'setWithoutOids'> {}

/** `CLUSTER ON index`, or `SET WITHOUT CLUSTER` with a null index. */
export interface AlterTableCluster extends NodeOf<'setCluster'> {}

/** `SET LOGGED` or `SET UNLOGGED`. */
export interface AlterTableSetPersistence extends NodeOf<'setPersistence'> {}

/** `ENABLE`, `ENABLE ALWAYS`, `ENABLE REPLICA` and `DISABLE`. */
export type TriggerFiring = (typeof triggerFiring)[number];

/** `ENABLE | DISABLE TRIGGER name | ALL | USER` and `ENABLE ALWAYS | REPLICA TRIGGER name`. */
export interface AlterTableTriggerState extends NodeOf<'setTriggerState'> {}

/** `ENABLE [ALWAYS | REPLICA] RULE name` and `DISABLE RULE name`. */
export interface AlterTableRuleState extends NodeOf<'setRuleState'> {}

/** `INHERIT parent` or `NO INHERIT parent`. */
export interface AlterTableInherit extends NodeOf<'alterInherit'> {}

/** `OF type`, or `NOT OF` with a null type. */
export interface AlterTableOf extends NodeOf<'setOf'> {}

/** `OWNER TO role`. */
export interface AlterTableOwner extends NodeOf<'setOwner'> {}

/** `SET ACCESS METHOD name`. `DEFAULT` is null. */
export interface AlterTableSetAccessMethod extends NodeOf<'setAccessMethod'> {}

/** `SET TABLESPACE name`. */
export interface AlterTableSetTablespace extends NodeOf<'setTablespace'> {}

/** `SET (options)` or `RESET (options)` of the relation. */
export interface AlterTableRelationOptions extends NodeOf<'alterRelationOptions'> {}

/** `REPLICA IDENTITY NOTHING | FULL | DEFAULT | USING INDEX name`. */
export interface AlterTableReplicaIdentity extends NodeOf<'setReplicaIdentity'> {}

/** `ENABLE | DISABLE | FORCE | NO FORCE ROW LEVEL SECURITY`. */
export interface AlterTableRowSecurity extends NodeOf<'setRowSecurity'> {}

/** `OPTIONS (...)` of a foreign table. */
export interface AlterTableGenericOptions extends NodeOf<'alterGenericOptions'> {}

/** `ATTACH PARTITION name bound`. The bound is null in ALTER INDEX. */
export interface AlterTableAttachPartition extends NodeOf<'attachPartition'> {}

/** `DETACH PARTITION name [CONCURRENTLY | FINALIZE]`. */
export interface AlterTableDetachPartition extends NodeOf<'detachPartition'> {}

export type AlterTableAction = PostgresNodes[KindsOf<'alterTableAction'>];

/** The statements of tables, columns, constraints, indexes, sequences, views, partitions and statistics. */
export type TableStatement = PostgresNodes[KindsOf<'tableStatement'>];
