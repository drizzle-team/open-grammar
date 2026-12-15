import type { RoleSpecification } from './access.ts';
import type { Expression, IntegerLiteral, NumericLiteral, StringLiteral, TypeName } from './expressions.ts';
import type { NodeBase, QualifiedName } from './node.ts';
import type { DefinitionElement } from './options.ts';
import type { FromItem, IndexElement, SelectStatement } from './queries.ts';

/** `TEMP`, `TEMPORARY`, `LOCAL TEMP` and `GLOBAL TEMP` are all `temporary`. */
export type RelationPersistence = 'permanent' | 'temporary' | 'unlogged';

/** `name type [STORAGE s] [COMPRESSION c] [OPTIONS (...)] constraints` in CREATE TABLE and ALTER TABLE ADD COLUMN. */
export interface ColumnDefinition extends NodeBase {
	readonly kind: 'columnDefinition';
	readonly name: string;
	/** Null for a column of a typed table or a partition, which has no type: `name [WITH OPTIONS] constraints`. */
	readonly type: TypeName | null;
	/** The storage mode as written, such as `plain`. `STORAGE DEFAULT` is `default`. */
	readonly storage: string | null;
	/** The compression method as written. `COMPRESSION DEFAULT` is `default`. */
	readonly compression: string | null;
	/** The foreign-data wrapper options of `OPTIONS (name 'value', ...)`. */
	readonly options: readonly DefinitionElement[];
	/** The `COLLATE` clause among the constraints. */
	readonly collation: QualifiedName | null;
	readonly constraints: readonly ColumnConstraintClause[];
}

/** The result of a ColQualList: its constraints, and the collation that the list can hold. */
export interface ColumnConstraints {
	readonly constraints: readonly ColumnConstraintClause[];
	readonly collation: QualifiedName | null;
}

/** `[CONSTRAINT name] NOT NULL [NO INHERIT]` on a column. */
export interface ColumnNotNull extends NodeBase {
	readonly kind: 'columnNotNull';
	readonly name: string | null;
	/** False for `NO INHERIT`. */
	readonly isInheritable: boolean;
}

/** `[CONSTRAINT name] NULL` on a column. */
export interface ColumnNull extends NodeBase {
	readonly kind: 'columnNull';
	readonly name: string | null;
}

/** `[CONSTRAINT name] UNIQUE [NULLS [NOT] DISTINCT] [WITH (...)] [USING INDEX TABLESPACE t]` on a column. */
export interface ColumnUnique extends NodeBase {
	readonly kind: 'columnUnique';
	readonly name: string | null;
	/** False for `NULLS NOT DISTINCT`. */
	readonly areNullsDistinct: boolean;
	readonly options: readonly DefinitionElement[];
	readonly indexTablespace: string | null;
}

/** `[CONSTRAINT name] PRIMARY KEY [WITH (...)] [USING INDEX TABLESPACE t]` on a column. */
export interface ColumnPrimaryKey extends NodeBase {
	readonly kind: 'columnPrimaryKey';
	readonly name: string | null;
	readonly options: readonly DefinitionElement[];
	readonly indexTablespace: string | null;
}

/** `[CONSTRAINT name] CHECK (expression) [NO INHERIT]` on a column. */
export interface ColumnCheck extends NodeBase {
	readonly kind: 'columnCheck';
	readonly name: string | null;
	readonly expression: Expression;
	/** False for `NO INHERIT`. */
	readonly isInheritable: boolean;
}

/** `[CONSTRAINT name] DEFAULT expression` on a column. */
export interface ColumnDefault extends NodeBase {
	readonly kind: 'columnDefault';
	readonly name: string | null;
	readonly expression: Expression;
}

export type IdentityGeneration = 'always' | 'byDefault';

/** `[CONSTRAINT name] GENERATED ALWAYS | BY DEFAULT AS IDENTITY [(sequence options)]` on a column. */
export interface ColumnIdentity extends NodeBase {
	readonly kind: 'columnIdentity';
	readonly name: string | null;
	readonly generation: IdentityGeneration;
	readonly options: readonly SequenceOption[];
}

/** `[CONSTRAINT name] GENERATED ALWAYS AS (expression) [STORED | VIRTUAL]`. A missing kind is `virtual`, as in Postgres. */
export interface ColumnGenerated extends NodeBase {
	readonly kind: 'columnGenerated';
	readonly name: string | null;
	readonly expression: Expression;
	readonly storage: 'stored' | 'virtual';
}

/** `[CONSTRAINT name] REFERENCES table [(columns)] [MATCH ...] [ON UPDATE ...] [ON DELETE ...]` on a column. */
export interface ColumnForeignKey extends NodeBase {
	readonly kind: 'columnForeignKey';
	readonly name: string | null;
	readonly table: QualifiedName;
	readonly columns: readonly string[];
	readonly match: ForeignKeyMatch;
	readonly onUpdate: ReferentialAction;
	readonly onDelete: ReferentialAction;
	/** The columns of `ON DELETE SET NULL (columns)` and `ON DELETE SET DEFAULT (columns)`. */
	readonly onDeleteColumns: readonly string[];
}

/**
 * A constraint attribute in a column constraint list, such as `DEFERRABLE` or `NOT ENFORCED`.
 * Postgres attaches it to the constraint before it in a later phase, so it stays a separate item here.
 */
export interface ColumnConstraintAttribute extends NodeBase {
	readonly kind: 'columnConstraintAttribute';
	readonly attribute: 'deferrable' | 'notDeferrable' | 'initiallyDeferred' | 'initiallyImmediate' | 'enforced' | 'notEnforced';
}

export type ColumnConstraintClause =
	| ColumnNotNull
	| ColumnNull
	| ColumnUnique
	| ColumnPrimaryKey
	| ColumnCheck
	| ColumnDefault
	| ColumnIdentity
	| ColumnGenerated
	| ColumnForeignKey
	| ColumnConstraintAttribute;

/** `MATCH SIMPLE` and a missing clause are both `simple`. Postgres rejects `MATCH PARTIAL` in the grammar. */
export type ForeignKeyMatch = 'simple' | 'full';

/** A missing action is `noAction`. */
export type ReferentialAction = 'noAction' | 'restrict' | 'cascade' | 'setNull' | 'setDefault';

/**
 * The deferral of a constraint. `INITIALLY DEFERRED` implies `DEFERRABLE`. `NOT DEFERRABLE`,
 * `INITIALLY IMMEDIATE` alone and a missing clause are `notDeferrable`.
 */
export type ConstraintDeferral = 'notDeferrable' | 'deferrable' | 'initiallyDeferred';

/** `[CONSTRAINT name] CHECK (expression)` with `NO INHERIT`, `NOT VALID` and `[NOT] ENFORCED`. */
export interface CheckConstraint extends NodeBase {
	readonly kind: 'checkConstraint';
	readonly name: string | null;
	readonly expression: Expression;
	/** False for `NO INHERIT`. */
	readonly isInheritable: boolean;
	/** False for `NOT ENFORCED`. */
	readonly isEnforced: boolean;
	/** False for `NOT VALID` and for `NOT ENFORCED`, which implies it. */
	readonly isValidated: boolean;
}

/** `[CONSTRAINT name] NOT NULL column [NO INHERIT] [NOT VALID]` in a table element list. */
export interface NotNullConstraint extends NodeBase {
	readonly kind: 'notNullConstraint';
	readonly name: string | null;
	readonly column: string;
	readonly isInheritable: boolean;
	readonly isValidated: boolean;
}

/** `[CONSTRAINT name] UNIQUE [NULLS [NOT] DISTINCT] (columns [WITHOUT OVERLAPS]) ...` or `UNIQUE USING INDEX name`. */
export interface UniqueConstraint extends NodeBase {
	readonly kind: 'uniqueConstraint';
	readonly name: string | null;
	readonly areNullsDistinct: boolean;
	readonly columns: readonly string[];
	/** True for `WITHOUT OVERLAPS` after the last column. */
	readonly isWithoutOverlaps: boolean;
	readonly include: readonly string[];
	readonly options: readonly DefinitionElement[];
	readonly indexTablespace: string | null;
	/** The index of `USING INDEX name`. The columns are then empty. */
	readonly existingIndex: string | null;
	readonly deferral: ConstraintDeferral;
}

/** `[CONSTRAINT name] PRIMARY KEY (columns [WITHOUT OVERLAPS]) ...` or `PRIMARY KEY USING INDEX name`. */
export interface PrimaryKeyConstraint extends NodeBase {
	readonly kind: 'primaryKeyConstraint';
	readonly name: string | null;
	readonly columns: readonly string[];
	readonly isWithoutOverlaps: boolean;
	readonly include: readonly string[];
	readonly options: readonly DefinitionElement[];
	readonly indexTablespace: string | null;
	readonly existingIndex: string | null;
	readonly deferral: ConstraintDeferral;
}

/** `element WITH operator` in EXCLUDE. `WITH OPERATOR(op)` is `WITH op`. */
export interface ExclusionElement extends NodeBase {
	readonly kind: 'exclusionElement';
	readonly element: IndexElement;
	readonly operator: QualifiedName;
}

/** `[CONSTRAINT name] EXCLUDE [USING method] (elements) ... [WHERE (predicate)]`. A missing method is `btree`. */
export interface ExclusionConstraint extends NodeBase {
	readonly kind: 'exclusionConstraint';
	readonly name: string | null;
	readonly accessMethod: string;
	readonly elements: readonly ExclusionElement[];
	readonly include: readonly string[];
	readonly options: readonly DefinitionElement[];
	readonly indexTablespace: string | null;
	readonly where: Expression | null;
	readonly deferral: ConstraintDeferral;
}

/** `[CONSTRAINT name] FOREIGN KEY (columns [, PERIOD column]) REFERENCES table [(columns [, PERIOD column])] ...`. */
export interface ForeignKeyConstraint extends NodeBase {
	readonly kind: 'foreignKeyConstraint';
	readonly name: string | null;
	readonly columns: readonly string[];
	/** The column of `PERIOD column` after the columns. */
	readonly periodColumn: string | null;
	readonly referencedTable: QualifiedName;
	readonly referencedColumns: readonly string[];
	readonly referencedPeriodColumn: string | null;
	readonly match: ForeignKeyMatch;
	readonly onUpdate: ReferentialAction;
	readonly onDelete: ReferentialAction;
	readonly onDeleteColumns: readonly string[];
	readonly deferral: ConstraintDeferral;
	readonly isEnforced: boolean;
	readonly isValidated: boolean;
}

export type TableConstraint = CheckConstraint | NotNullConstraint | UniqueConstraint | PrimaryKeyConstraint | ExclusionConstraint | ForeignKeyConstraint;

export type TableLikeOption = 'comments' | 'compression' | 'constraints' | 'defaults' | 'generated' | 'identity' | 'indexes' | 'statistics' | 'storage';

/**
 * `LIKE table INCLUDING ... EXCLUDING ...`. The clauses fold into the set of included options, in the order of
 * `TableLikeOption`, as Postgres folds them into a bit mask: `INCLUDING ALL EXCLUDING INDEXES` lists all options but `indexes`.
 */
export interface TableLikeClause extends NodeBase {
	readonly kind: 'tableLike';
	readonly table: QualifiedName;
	readonly including: readonly TableLikeOption[];
}

export type TableElement = ColumnDefinition | TableLikeClause | TableConstraint;

/** `FOR VALUES WITH (MODULUS m, REMAINDER r)`, in either order. */
export interface HashPartitionBound extends NodeBase {
	readonly kind: 'hashPartitionBound';
	readonly modulus: number;
	readonly remainder: number;
}

/** `FOR VALUES IN (values)`. */
export interface ListPartitionBound extends NodeBase {
	readonly kind: 'listPartitionBound';
	readonly values: readonly Expression[];
}

/** `FOR VALUES FROM (values) TO (values)`. `MINVALUE` and `MAXVALUE` are column references, as in the Postgres parser. */
export interface RangePartitionBound extends NodeBase {
	readonly kind: 'rangePartitionBound';
	readonly from: readonly Expression[];
	readonly to: readonly Expression[];
}

export interface DefaultPartitionBound extends NodeBase {
	readonly kind: 'defaultPartitionBound';
}

export type PartitionBound = HashPartitionBound | ListPartitionBound | RangePartitionBound | DefaultPartitionBound;

/** An item of `PARTITION BY strategy (...)`. `(a)` is the column `a`. */
export interface PartitionElement extends NodeBase {
	readonly kind: 'partitionElement';
	/** The column name, or null for an expression. */
	readonly column: string | null;
	readonly expression: Expression | null;
	readonly collation: QualifiedName | null;
	readonly operatorClass: QualifiedName | null;
}

/** `PARTITION BY LIST | RANGE | HASH (elements)`. */
export interface PartitionSpecification extends NodeBase {
	readonly kind: 'partitionSpecification';
	readonly strategy: 'list' | 'range' | 'hash';
	readonly elements: readonly PartitionElement[];
}

/** `AS type` of a sequence. */
export interface SequenceDataType extends NodeBase {
	readonly kind: 'sequenceDataType';
	readonly type: TypeName;
}

/**
 * A number option of a sequence: `CACHE n`, `INCREMENT [BY] n`, `MAXVALUE n`, `MINVALUE n`, `START [WITH] n` and `RESTART [WITH] n`.
 * `NO MAXVALUE`, `NO MINVALUE` and `RESTART` without a number have a null value.
 */
export interface SequenceNumberOption extends NodeBase {
	readonly kind: 'sequenceNumberOption';
	readonly option: 'cache' | 'increment' | 'maxValue' | 'minValue' | 'start' | 'restart';
	readonly value: IntegerLiteral | NumericLiteral | null;
}

/** `CYCLE` or `NO CYCLE`. */
export interface SequenceCycle extends NodeBase {
	readonly kind: 'sequenceCycle';
	readonly isCyclic: boolean;
}

/** `LOGGED` or `UNLOGGED` in a sequence option list. */
export interface SequencePersistence extends NodeBase {
	readonly kind: 'sequencePersistence';
	readonly persistence: 'logged' | 'unlogged';
}

/** `OWNED BY table.column`. `OWNED BY NONE` is `['none']`, as in Postgres. */
export interface SequenceOwnedBy extends NodeBase {
	readonly kind: 'sequenceOwnedBy';
	readonly column: QualifiedName;
}

/** `SEQUENCE NAME name`, which names the sequence of an identity column. */
export interface SequenceNameOption extends NodeBase {
	readonly kind: 'sequenceNameOption';
	readonly name: QualifiedName;
}

/** `SET GENERATED ALWAYS | BY DEFAULT` in ALTER COLUMN of an identity column. */
export interface IdentityGenerationOption extends NodeBase {
	readonly kind: 'identityGenerationOption';
	readonly generation: IdentityGeneration;
}

export type SequenceOption =
	| SequenceDataType
	| SequenceNumberOption
	| SequenceCycle
	| SequencePersistence
	| SequenceOwnedBy
	| SequenceNameOption
	| IdentityGenerationOption;

/** `ON COMMIT DROP | DELETE ROWS | PRESERVE ROWS`. */
export type OnCommitAction = 'drop' | 'deleteRows' | 'preserveRows';

/**
 * `CREATE [TEMPORARY | UNLOGGED] TABLE [IF NOT EXISTS] name (...)`, also `OF type` and `PARTITION OF parent`.
 * `WITHOUT OIDS` adds nothing.
 */
export interface CreateTable extends NodeBase {
	readonly kind: 'createTable';
	readonly name: QualifiedName;
	readonly persistence: RelationPersistence;
	readonly hasIfNotExists: boolean;
	/** The type of `OF type`. */
	readonly ofType: QualifiedName | null;
	/** The parent of `PARTITION OF parent`. */
	readonly partitionOf: QualifiedName | null;
	/** The bound of `PARTITION OF parent`. */
	readonly partitionBound: PartitionBound | null;
	readonly elements: readonly TableElement[];
	readonly inherits: readonly QualifiedName[];
	readonly partitionBy: PartitionSpecification | null;
	readonly accessMethod: string | null;
	readonly options: readonly DefinitionElement[];
	readonly onCommit: OnCommitAction | null;
	readonly tablespace: string | null;
}

/** `CREATE [TEMPORARY | UNLOGGED] TABLE [IF NOT EXISTS] name [(columns)] ... AS query [WITH [NO] DATA]`. */
export interface CreateTableAs extends NodeBase {
	readonly kind: 'createTableAs';
	readonly name: QualifiedName;
	readonly persistence: RelationPersistence;
	readonly hasIfNotExists: boolean;
	readonly columns: readonly string[];
	readonly accessMethod: string | null;
	readonly options: readonly DefinitionElement[];
	readonly onCommit: OnCommitAction | null;
	readonly tablespace: string | null;
	readonly query: SelectStatement;
	/** False for `WITH NO DATA`. `WITH DATA` and a missing clause are true. */
	readonly hasData: boolean;
}

/** `CREATE [UNLOGGED] MATERIALIZED VIEW [IF NOT EXISTS] name [(columns)] ... AS query [WITH [NO] DATA]`. */
export interface CreateMaterializedView extends NodeBase {
	readonly kind: 'createMaterializedView';
	readonly name: QualifiedName;
	readonly isUnlogged: boolean;
	readonly hasIfNotExists: boolean;
	readonly columns: readonly string[];
	readonly accessMethod: string | null;
	readonly options: readonly DefinitionElement[];
	readonly tablespace: string | null;
	readonly query: SelectStatement;
	readonly hasData: boolean;
}

/**
 * `CREATE [OR REPLACE] [TEMPORARY] [RECURSIVE] VIEW name [(columns)] [WITH (...)] AS query [WITH [CASCADED | LOCAL] CHECK OPTION]`.
 * `WITH CHECK OPTION` is `cascaded`. The query of a recursive view is the query as written.
 */
export interface CreateView extends NodeBase {
	readonly kind: 'createView';
	readonly name: QualifiedName;
	readonly isOrReplace: boolean;
	readonly persistence: RelationPersistence;
	readonly isRecursive: boolean;
	readonly columns: readonly string[];
	readonly options: readonly DefinitionElement[];
	readonly query: SelectStatement;
	readonly checkOption: 'cascaded' | 'local' | null;
}

/**
 * `CREATE [UNIQUE] INDEX [CONCURRENTLY] [[IF NOT EXISTS] name] ON [ONLY] table [USING method] (elements) ...`.
 * A missing method is `btree`.
 */
export interface CreateIndex extends NodeBase {
	readonly kind: 'createIndex';
	readonly isUnique: boolean;
	readonly isConcurrent: boolean;
	readonly hasIfNotExists: boolean;
	readonly name: string | null;
	readonly table: QualifiedName;
	readonly isOnly: boolean;
	readonly accessMethod: string;
	readonly elements: readonly IndexElement[];
	readonly include: readonly IndexElement[];
	readonly areNullsDistinct: boolean;
	readonly options: readonly DefinitionElement[];
	readonly tablespace: string | null;
	readonly where: Expression | null;
}

/** An item of CREATE STATISTICS. `(a)` is the column `a`. */
export interface StatisticsElement extends NodeBase {
	readonly kind: 'statisticsElement';
	readonly column: string | null;
	readonly expression: Expression | null;
}

/** `CREATE STATISTICS [[IF NOT EXISTS] name] [(kinds)] ON elements FROM tables`. */
export interface CreateStatistics extends NodeBase {
	readonly kind: 'createStatistics';
	readonly name: QualifiedName | null;
	readonly hasIfNotExists: boolean;
	/** The statistics kinds as written, such as `ndistinct`. */
	readonly statisticsKinds: readonly string[];
	readonly elements: readonly StatisticsElement[];
	readonly from: readonly FromItem[];
}

/** `ALTER STATISTICS [IF EXISTS] name SET STATISTICS target`. `DEFAULT` is a null target. */
export interface AlterStatistics extends NodeBase {
	readonly kind: 'alterStatistics';
	readonly name: QualifiedName;
	readonly hasIfExists: boolean;
	readonly target: number | null;
}

export interface CreateSequence extends NodeBase {
	readonly kind: 'createSequence';
	readonly name: QualifiedName;
	readonly persistence: RelationPersistence;
	readonly hasIfNotExists: boolean;
	readonly options: readonly SequenceOption[];
}

/** `ALTER SEQUENCE [IF EXISTS] name options`. The forms with ALTER TABLE actions are `alterTable`. */
export interface AlterSequence extends NodeBase {
	readonly kind: 'alterSequence';
	readonly name: QualifiedName;
	readonly hasIfExists: boolean;
	readonly options: readonly SequenceOption[];
}

export type AlterTableObjectType = 'table' | 'index' | 'sequence' | 'view' | 'materializedView' | 'foreignTable';

/** `ALTER TABLE | INDEX | SEQUENCE | VIEW | MATERIALIZED VIEW | FOREIGN TABLE [IF EXISTS] [ONLY] name actions`. */
export interface AlterTable extends NodeBase {
	readonly kind: 'alterTable';
	readonly objectType: AlterTableObjectType;
	readonly name: QualifiedName;
	/** True for `ONLY name`, which only TABLE and FOREIGN TABLE accept. */
	readonly isOnly: boolean;
	readonly hasIfExists: boolean;
	readonly actions: readonly AlterTableAction[];
}

/** `ALTER TABLE | INDEX | MATERIALIZED VIEW ALL IN TABLESPACE t [OWNED BY roles] SET TABLESPACE n [NOWAIT]`. */
export interface AlterTableMoveAll extends NodeBase {
	readonly kind: 'alterTableMoveAll';
	readonly objectType: 'table' | 'index' | 'materializedView';
	readonly tablespace: string;
	readonly roles: readonly RoleSpecification[];
	readonly newTablespace: string;
	readonly isNoWait: boolean;
}

/** `ADD [COLUMN] [IF NOT EXISTS] definition`. */
export interface AlterTableAddColumn extends NodeBase {
	readonly kind: 'addColumn';
	readonly hasIfNotExists: boolean;
	readonly column: ColumnDefinition;
}

/** `ALTER [COLUMN] c SET DEFAULT expression`, or `DROP DEFAULT` with a null expression. */
export interface AlterTableColumnDefault extends NodeBase {
	readonly kind: 'alterColumnDefault';
	readonly column: string;
	readonly expression: Expression | null;
}

/** `ALTER [COLUMN] c SET NOT NULL` or `DROP NOT NULL`. */
export interface AlterTableColumnNotNull extends NodeBase {
	readonly kind: 'alterColumnNotNull';
	readonly column: string;
	readonly isNotNull: boolean;
}

/** `ALTER [COLUMN] c SET EXPRESSION AS (expression)`. */
export interface AlterTableSetExpression extends NodeBase {
	readonly kind: 'setExpression';
	readonly column: string;
	readonly expression: Expression;
}

/** `ALTER [COLUMN] c DROP EXPRESSION [IF EXISTS]`. */
export interface AlterTableDropExpression extends NodeBase {
	readonly kind: 'dropExpression';
	readonly column: string;
	readonly hasIfExists: boolean;
}

/** `ALTER [COLUMN] c SET STATISTICS target`, with a column name or a column number. `DEFAULT` is a null target. */
export interface AlterTableSetStatistics extends NodeBase {
	readonly kind: 'setStatistics';
	readonly column: string | null;
	readonly columnNumber: number | null;
	readonly target: number | null;
}

/** `ALTER [COLUMN] c SET (options)` or `RESET (options)`. */
export interface AlterTableColumnOptions extends NodeBase {
	readonly kind: 'alterColumnOptions';
	readonly column: string;
	readonly isReset: boolean;
	readonly options: readonly DefinitionElement[];
}

/** `ALTER [COLUMN] c SET STORAGE mode`. `DEFAULT` is `default`. */
export interface AlterTableSetStorage extends NodeBase {
	readonly kind: 'setStorage';
	readonly column: string;
	readonly storage: string;
}

/** `ALTER [COLUMN] c SET COMPRESSION method`. `DEFAULT` is `default`. */
export interface AlterTableSetCompression extends NodeBase {
	readonly kind: 'setCompression';
	readonly column: string;
	readonly compression: string;
}

/** `ALTER [COLUMN] c ADD GENERATED ALWAYS | BY DEFAULT AS IDENTITY [(sequence options)]`. */
export interface AlterTableAddIdentity extends NodeBase {
	readonly kind: 'addIdentity';
	readonly column: string;
	readonly generation: IdentityGeneration;
	readonly options: readonly SequenceOption[];
}

/** `ALTER [COLUMN] c SET sequence option | RESTART [WITH n] | SET GENERATED ...`, one or more. `SET` before an option adds nothing. */
export interface AlterTableSetIdentity extends NodeBase {
	readonly kind: 'setIdentity';
	readonly column: string;
	readonly options: readonly SequenceOption[];
}

/** `ALTER [COLUMN] c DROP IDENTITY [IF EXISTS]`. */
export interface AlterTableDropIdentity extends NodeBase {
	readonly kind: 'dropIdentity';
	readonly column: string;
	readonly hasIfExists: boolean;
}

/** `DROP [COLUMN] [IF EXISTS] c [CASCADE | RESTRICT]`. */
export interface AlterTableDropColumn extends NodeBase {
	readonly kind: 'dropColumn';
	readonly column: string;
	readonly hasIfExists: boolean;
	/** `RESTRICT` and a missing clause are both `restrict`. */
	readonly behavior: 'cascade' | 'restrict';
}

/** `ALTER [COLUMN] c [SET DATA] TYPE type [COLLATE collation] [USING expression]`. */
export interface AlterTableColumnType extends NodeBase {
	readonly kind: 'alterColumnType';
	readonly column: string;
	readonly type: TypeName;
	readonly collation: QualifiedName | null;
	readonly using: Expression | null;
}

/**
 * An item of `OPTIONS (...)` in ALTER: `[ADD | SET] name 'value'` or `DROP name`.
 * An item without a keyword is `add`, as in Postgres.
 */
export interface GenericOptionChange extends NodeBase {
	readonly kind: 'genericOptionChange';
	readonly action: 'add' | 'set' | 'drop';
	readonly name: string;
	readonly value: StringLiteral | null;
}

/** `ALTER [COLUMN] c OPTIONS (...)` of a foreign table. */
export interface AlterTableColumnGenericOptions extends NodeBase {
	readonly kind: 'alterColumnGenericOptions';
	readonly column: string;
	readonly options: readonly GenericOptionChange[];
}

/** `ADD table constraint`. */
export interface AlterTableAddConstraint extends NodeBase {
	readonly kind: 'addConstraint';
	readonly constraint: TableConstraint;
}

/**
 * `ALTER CONSTRAINT name attributes` and `ALTER CONSTRAINT name INHERIT`.
 * A null field is not changed. Any deferral clause sets the whole deferral, so `INITIALLY IMMEDIATE` alone is `notDeferrable`.
 */
export interface AlterTableAlterConstraint extends NodeBase {
	readonly kind: 'alterConstraint';
	readonly name: string;
	readonly deferral: ConstraintDeferral | null;
	readonly isEnforced: boolean | null;
	/** True for `INHERIT`, false for `NO INHERIT`. */
	readonly isInheritable: boolean | null;
}

/** `VALIDATE CONSTRAINT name`. */
export interface AlterTableValidateConstraint extends NodeBase {
	readonly kind: 'validateConstraint';
	readonly name: string;
}

/** `DROP CONSTRAINT [IF EXISTS] name [CASCADE | RESTRICT]`. */
export interface AlterTableDropConstraint extends NodeBase {
	readonly kind: 'dropConstraint';
	readonly name: string;
	readonly hasIfExists: boolean;
	/** `RESTRICT` and a missing clause are both `restrict`. */
	readonly behavior: 'cascade' | 'restrict';
}

/** `SET WITHOUT OIDS`, which Postgres accepts and ignores. */
export interface AlterTableSetWithoutOids extends NodeBase {
	readonly kind: 'setWithoutOids';
}

/** `CLUSTER ON index`, or `SET WITHOUT CLUSTER` with a null index. */
export interface AlterTableCluster extends NodeBase {
	readonly kind: 'setCluster';
	readonly index: string | null;
}

/** `SET LOGGED` or `SET UNLOGGED`. */
export interface AlterTableSetPersistence extends NodeBase {
	readonly kind: 'setPersistence';
	readonly persistence: 'logged' | 'unlogged';
}

/** `ENABLE`, `ENABLE ALWAYS`, `ENABLE REPLICA` and `DISABLE`. */
export type TriggerFiring = 'enabled' | 'always' | 'replica' | 'disabled';

/** `ENABLE | DISABLE TRIGGER name | ALL | USER` and `ENABLE ALWAYS | REPLICA TRIGGER name`. */
export interface AlterTableTriggerState extends NodeBase {
	readonly kind: 'setTriggerState';
	readonly firing: TriggerFiring;
	/** `all` and `user` are the keywords `ALL` and `USER`. */
	readonly selection: 'named' | 'all' | 'user';
	/** The trigger name, or null for `ALL` and `USER`. */
	readonly trigger: string | null;
}

/** `ENABLE [ALWAYS | REPLICA] RULE name` and `DISABLE RULE name`. */
export interface AlterTableRuleState extends NodeBase {
	readonly kind: 'setRuleState';
	readonly firing: TriggerFiring;
	readonly rule: string;
}

/** `INHERIT parent` or `NO INHERIT parent`. */
export interface AlterTableInherit extends NodeBase {
	readonly kind: 'alterInherit';
	readonly isRemoved: boolean;
	readonly parent: QualifiedName;
}

/** `OF type`, or `NOT OF` with a null type. */
export interface AlterTableOf extends NodeBase {
	readonly kind: 'setOf';
	readonly type: QualifiedName | null;
}

/** `OWNER TO role`. */
export interface AlterTableOwner extends NodeBase {
	readonly kind: 'setOwner';
	readonly owner: RoleSpecification;
}

/** `SET ACCESS METHOD name`. `DEFAULT` is null. */
export interface AlterTableSetAccessMethod extends NodeBase {
	readonly kind: 'setAccessMethod';
	readonly accessMethod: string | null;
}

/** `SET TABLESPACE name`. */
export interface AlterTableSetTablespace extends NodeBase {
	readonly kind: 'setTablespace';
	readonly tablespace: string;
}

/** `SET (options)` or `RESET (options)` of the relation. */
export interface AlterTableRelationOptions extends NodeBase {
	readonly kind: 'alterRelationOptions';
	readonly isReset: boolean;
	readonly options: readonly DefinitionElement[];
}

/** `REPLICA IDENTITY NOTHING | FULL | DEFAULT | USING INDEX name`. */
export interface AlterTableReplicaIdentity extends NodeBase {
	readonly kind: 'setReplicaIdentity';
	readonly identity: 'nothing' | 'full' | 'default' | 'index';
	readonly index: string | null;
}

/** `ENABLE | DISABLE | FORCE | NO FORCE ROW LEVEL SECURITY`. */
export interface AlterTableRowSecurity extends NodeBase {
	readonly kind: 'setRowSecurity';
	readonly setting: 'enable' | 'disable' | 'force' | 'noForce';
}

/** `OPTIONS (...)` of a foreign table. */
export interface AlterTableGenericOptions extends NodeBase {
	readonly kind: 'alterGenericOptions';
	readonly options: readonly GenericOptionChange[];
}

/** `ATTACH PARTITION name bound`. The bound is null in ALTER INDEX. */
export interface AlterTableAttachPartition extends NodeBase {
	readonly kind: 'attachPartition';
	readonly partition: QualifiedName;
	readonly bound: PartitionBound | null;
}

/** `DETACH PARTITION name [CONCURRENTLY | FINALIZE]`. */
export interface AlterTableDetachPartition extends NodeBase {
	readonly kind: 'detachPartition';
	readonly partition: QualifiedName;
	readonly mode: 'concurrently' | 'finalize' | null;
}

export type AlterTableAction =
	| AlterTableAddColumn
	| AlterTableColumnDefault
	| AlterTableColumnNotNull
	| AlterTableSetExpression
	| AlterTableDropExpression
	| AlterTableSetStatistics
	| AlterTableColumnOptions
	| AlterTableSetStorage
	| AlterTableSetCompression
	| AlterTableAddIdentity
	| AlterTableSetIdentity
	| AlterTableDropIdentity
	| AlterTableDropColumn
	| AlterTableColumnType
	| AlterTableColumnGenericOptions
	| AlterTableAddConstraint
	| AlterTableAlterConstraint
	| AlterTableValidateConstraint
	| AlterTableDropConstraint
	| AlterTableSetWithoutOids
	| AlterTableCluster
	| AlterTableSetPersistence
	| AlterTableTriggerState
	| AlterTableRuleState
	| AlterTableInherit
	| AlterTableOf
	| AlterTableOwner
	| AlterTableSetAccessMethod
	| AlterTableSetTablespace
	| AlterTableRelationOptions
	| AlterTableReplicaIdentity
	| AlterTableRowSecurity
	| AlterTableGenericOptions
	| AlterTableAttachPartition
	| AlterTableDetachPartition;

/** The statements of tables, columns, constraints, indexes, sequences, views, partitions and statistics. */
export type TableStatement =
	| CreateTable
	| CreateTableAs
	| CreateMaterializedView
	| CreateView
	| CreateIndex
	| CreateStatistics
	| AlterStatistics
	| CreateSequence
	| AlterSequence
	| AlterTable
	| AlterTableMoveAll;
