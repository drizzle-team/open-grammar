import type {
	ColumnNull as SharedColumnNull,
	ReferentialAction,
	SharedCheckConstraint,
	SharedColumnCheck,
	SharedColumnDefault,
	SharedColumnDefinition,
	SharedColumnForeignKey,
	SharedColumnGenerated,
	SharedColumnNotNull,
	SharedColumnPrimaryKey,
	SharedColumnUnique,
	SharedCreateTable,
	SharedCreateTableAs,
} from '../../../shared/ast/tables.ts';
import type { NodeBase, QualifiedName } from '../../../shared/ast/node.ts';
import type { BitValueLiteral, Expression, FunctionCall, HexadecimalLiteral, IntegerLiteral, NullLiteral, NumericLiteral, StringLiteral, DefaultValue, TypeName } from './expressions.ts';
import type { MysqlNodes } from './nodes.ts';
import type { IndexElement } from './queries.ts';

export type { ReferentialAction };

/** A word as the value of an option, such as `InnoDB` of `ENGINE = InnoDB`, in the spelling of the source. */
export interface OptionWord extends NodeBase {
	readonly kind: 'optionWord';
	readonly word: string;
}

/** The tables of `UNION = (t1, t2)`. */
export interface OptionTables extends NodeBase {
	readonly kind: 'optionTables';
	readonly tables: readonly QualifiedName[];
}

/** The options of `FILE_FORMAT = (...)` of an external table. */
export interface FileFormat extends NodeBase {
	readonly kind: 'fileFormat';
	readonly options: readonly DefinitionOption[];
}

/** One file of `FILES = (...)` of an external table, with its attributes. */
export interface FileSpecification extends NodeBase {
	readonly kind: 'fileSpecification';
	readonly attributes: readonly DefinitionOption[];
}

/** The files of `FILES = (...)`. */
export interface FileList extends NodeBase {
	readonly kind: 'fileList';
	readonly files: readonly FileSpecification[];
}

export type OptionValue =
	| StringLiteral
	| IntegerLiteral
	| NumericLiteral
	| HexadecimalLiteral
	| BitValueLiteral
	| NullLiteral
	| DefaultValue
	| OptionWord
	| OptionTables
	| FileFormat
	| FileList;

/**
 * An option `name [=] value` of a table, a partition or an index, in the written order. The name is the name of the manual
 * in camelCase: `AUTO_INCREMENT` is `autoIncrement`, `DATA DIRECTORY` is `dataDirectory`. `[DEFAULT] CHARACTER SET`,
 * `CHARSET` and `CHAR SET` are `characterSet`, `[DEFAULT] COLLATE` is `collate`, `TABLE_CHECKSUM` is `checksum`,
 * `STORAGE ENGINE` is `engine`, and `DEFAULT ENCRYPTION` is `encryption`. `=` and `:=` add nothing.
 */
export interface DefinitionOption extends NodeBase {
	readonly kind: 'definitionOption';
	readonly name: string;
	/** Null for an option without a value, such as `START TRANSACTION`. */
	readonly value: OptionValue | null;
}

/** `name type attributes`. A MySQL column always has a type. */
export interface ColumnDefinition extends SharedColumnDefinition<MysqlNodes> {
	readonly type: TypeName;
}

/** `NOT NULL`. MySQL has no name on the attributes of a column but CHECK. */
export interface ColumnNotNull extends Omit<SharedColumnNotNull, 'name'> {}

export interface ColumnNull extends Omit<SharedColumnNull, 'name'> {}

/** `UNIQUE [KEY]`. */
export interface ColumnUnique extends Omit<SharedColumnUnique, 'name'> {}

/** `[PRIMARY] KEY`. */
export interface ColumnPrimaryKey extends Omit<SharedColumnPrimaryKey, 'name'> {}

/** `[CONSTRAINT [name]] CHECK (expression) [[NOT] ENFORCED]`. Of several ENFORCED clauses, the last decides. */
export interface ColumnCheck extends SharedColumnCheck<MysqlNodes> {
	readonly isEnforced: boolean;
}

/**
 * `DEFAULT value`. A value in parentheses is an expression default, which the server evaluates for each row. The current
 * time, such as `CURRENT_TIMESTAMP(3)`, is a function call.
 */
export interface ColumnDefault extends Omit<SharedColumnDefault<MysqlNodes>, 'name'> {
	readonly isExpression: boolean;
}

/** `[GENERATED ALWAYS] AS (expression) [VIRTUAL | STORED]`. */
export interface ColumnGenerated extends Omit<SharedColumnGenerated<MysqlNodes>, 'name'> {}

/** `REFERENCES table [(columns)] [MATCH ...] [ON DELETE ...] [ON UPDATE ...]` on a column. The servers parse it and ignore it. */
export interface ColumnForeignKey extends Omit<SharedColumnForeignKey, 'name' | 'columns'> {
	readonly columns: readonly IndexElement[];
	readonly match: 'full' | 'partial' | 'simple' | null;
}

/** `AUTO_INCREMENT`. */
export interface ColumnAutoIncrement extends NodeBase {
	readonly kind: 'columnAutoIncrement';
}

/** `COMMENT 'text'`. */
export interface ColumnComment extends NodeBase {
	readonly kind: 'columnComment';
	readonly comment: StringLiteral;
}

/** `COLUMN_FORMAT FIXED | DYNAMIC | DEFAULT`. */
export interface ColumnFormat extends NodeBase {
	readonly kind: 'columnFormat';
	readonly format: 'fixed' | 'dynamic' | 'default';
}

/** `ENGINE_ATTRIBUTE [=] 'json'` and `SECONDARY_ENGINE_ATTRIBUTE [=] 'json'`. */
export interface ColumnEngineAttribute extends NodeBase {
	readonly kind: 'columnEngineAttribute';
	readonly isSecondary: boolean;
	readonly value: StringLiteral;
}

/** `STORAGE DISK | MEMORY | DEFAULT`. */
export interface ColumnStorage extends NodeBase {
	readonly kind: 'columnStorage';
	readonly storage: 'disk' | 'memory' | 'default';
}

/** `VISIBLE` and `INVISIBLE`. */
export interface ColumnVisibility extends NodeBase {
	readonly kind: 'columnVisibility';
	readonly isVisible: boolean;
}

/** `ON UPDATE CURRENT_TIMESTAMP [(n)]` and its synonyms. */
export interface ColumnOnUpdate extends NodeBase {
	readonly kind: 'columnOnUpdate';
	readonly expression: FunctionCall;
}

/** `SRID n`. */
export interface ColumnSrid extends NodeBase {
	readonly kind: 'columnSrid';
	readonly srid: IntegerLiteral | NumericLiteral | HexadecimalLiteral;
}

/** `MASKING POLICY name`. */
export interface ColumnMaskingPolicy extends NodeBase {
	readonly kind: 'columnMaskingPolicy';
	readonly policy: string;
}

/** `NOT SECONDARY`, which keeps the column out of the secondary engine. */
export interface ColumnSecondaryExclusion extends NodeBase {
	readonly kind: 'columnSecondaryExclusion';
}

/**
 * The attributes of a column in the written order. `SERIAL DEFAULT VALUE` is `NOT NULL AUTO_INCREMENT UNIQUE`. `COLLATE`
 * is the `collation` of the column. ENFORCED belongs to the CHECK, ON DELETE and ON UPDATE to the REFERENCES, and VIRTUAL
 * and STORED to the generated column before them.
 */
export type ColumnConstraint =
	| ColumnNotNull
	| ColumnNull
	| ColumnPrimaryKey
	| ColumnUnique
	| ColumnCheck
	| ColumnDefault
	| ColumnGenerated
	| ColumnForeignKey
	| ColumnAutoIncrement
	| ColumnComment
	| ColumnFormat
	| ColumnEngineAttribute
	| ColumnStorage
	| ColumnVisibility
	| ColumnOnUpdate
	| ColumnSrid
	| ColumnMaskingPolicy
	| ColumnSecondaryExclusion;

/** The options of an index after its key. `TYPE` is `USING`, and of several, the last decides. */
interface IndexProperties {
	readonly method: 'btree' | 'hash' | 'rtree' | null;
	/** KEY_BLOCK_SIZE, COMMENT, ENGINE_ATTRIBUTE and SECONDARY_ENGINE_ATTRIBUTE, in the written order. */
	readonly options: readonly DefinitionOption[];
	/** The parser of `WITH PARSER name`, or null. */
	readonly parser: string | null;
	/** False for INVISIBLE. */
	readonly isVisible: boolean;
}

/** `{INDEX | KEY} [name] (key)`, `FULLTEXT [INDEX] [name] (key)` and `SPATIAL [INDEX] [name] (key)` in a table. */
export interface IndexConstraint extends NodeBase, IndexProperties {
	readonly kind: 'indexConstraint';
	readonly indexType: 'index' | 'fulltext' | 'spatial';
	readonly name: string | null;
	readonly columns: readonly IndexElement[];
}

/** `[CONSTRAINT [name]] PRIMARY KEY (key)`. The servers ignore a name of the index after PRIMARY KEY. */
export interface PrimaryKeyConstraint extends NodeBase, IndexProperties {
	readonly kind: 'primaryKeyConstraint';
	readonly name: string | null;
	readonly columns: readonly IndexElement[];
}

/** `[CONSTRAINT [name]] UNIQUE [INDEX | KEY] [index name] (key)`. */
export interface UniqueConstraint extends NodeBase, IndexProperties {
	readonly kind: 'uniqueConstraint';
	readonly name: string | null;
	readonly indexName: string | null;
	readonly columns: readonly IndexElement[];
}

/** `[CONSTRAINT [name]] FOREIGN KEY [index name] (key) REFERENCES table (key) ...`. */
export interface ForeignKeyConstraint extends NodeBase {
	readonly kind: 'foreignKeyConstraint';
	readonly name: string | null;
	readonly indexName: string | null;
	readonly columns: readonly IndexElement[];
	readonly referencedTable: QualifiedName;
	readonly referencedColumns: readonly IndexElement[];
	readonly match: 'full' | 'partial' | 'simple' | null;
	readonly onUpdate: ReferentialAction;
	readonly onDelete: ReferentialAction;
}

/** `[CONSTRAINT [name]] CHECK (expression) [[NOT] ENFORCED]` in a table. */
export interface CheckConstraint extends SharedCheckConstraint<MysqlNodes> {
	readonly isEnforced: boolean;
}

export type TableConstraint = IndexConstraint | PrimaryKeyConstraint | UniqueConstraint | ForeignKeyConstraint | CheckConstraint;

export type TableElement = ColumnDefinition | TableConstraint;

/** `MAXVALUE` in the values of a partition. */
export interface MaxValue extends NodeBase {
	readonly kind: 'maxValue';
}

/**
 * `VALUES LESS THAN (...)` and `VALUES IN (...)` of a partition. `LESS THAN MAXVALUE` is `LESS THAN (MAXVALUE)`. An item of
 * `VALUES IN` with several columns is a row.
 */
export interface PartitionValues extends NodeBase {
	readonly kind: 'partitionValues';
	readonly operator: 'lessThan' | 'in';
	readonly values: readonly (Expression | MaxValue)[];
}

export interface SubpartitionDefinition extends NodeBase {
	readonly kind: 'subpartitionDefinition';
	readonly name: string;
	readonly options: readonly DefinitionOption[];
}

export interface PartitionDefinition extends NodeBase {
	readonly kind: 'partitionDefinition';
	readonly name: string;
	readonly values: PartitionValues | null;
	readonly options: readonly DefinitionOption[];
	readonly subpartitions: readonly SubpartitionDefinition[];
}

/** The method of PARTITION BY and SUBPARTITION BY. `FIELDS` is `COLUMNS`. */
export interface PartitionMethod extends NodeBase {
	readonly kind: 'partitionMethod';
	/** `range` and `list` with `columns` are RANGE COLUMNS and LIST COLUMNS. */
	readonly method: 'hash' | 'key' | 'range' | 'list';
	readonly isLinear: boolean;
	/** The expression of HASH, RANGE and LIST, or null. */
	readonly expression: Expression | null;
	/** The columns of KEY, RANGE COLUMNS and LIST COLUMNS. */
	readonly columns: readonly string[];
	/** The ALGORITHM of KEY, or null. */
	readonly algorithm: number | null;
}

/** `PARTITION BY method [PARTITIONS n] [SUBPARTITION BY method [SUBPARTITIONS n]] [(definitions)]`. */
export interface PartitionBy extends NodeBase {
	readonly kind: 'partitionBy';
	readonly method: PartitionMethod;
	readonly partitionCount: number | null;
	readonly subpartitionMethod: PartitionMethod | null;
	readonly subpartitionCount: number | null;
	readonly partitions: readonly PartitionDefinition[];
}

/** The fields of MySQL of CREATE TABLE with elements, options or a query. */
interface TableProperties {
	/** True for `CREATE TEMPORARY TABLE`. */
	readonly isTemporary: boolean;
	/** True for `CREATE EXTERNAL TABLE` of 9.x, which needs an ENGINE option. */
	readonly isExternal: boolean;
}

/** `CREATE [TEMPORARY] TABLE [IF NOT EXISTS] name [(elements)] [options] [partitions]`. */
export interface CreateTable extends SharedCreateTable<MysqlNodes>, TableProperties {
	readonly options: readonly DefinitionOption[];
	readonly partitionBy: PartitionBy | null;
}

/**
 * `CREATE TABLE name [(elements)] [options] [partitions] [IGNORE | REPLACE] [AS] query`. The query adds its columns to the
 * elements. AS adds nothing.
 */
export interface CreateTableAs extends SharedCreateTableAs<MysqlNodes>, TableProperties {
	readonly elements: readonly TableElement[];
	readonly options: readonly DefinitionOption[];
	readonly partitionBy: PartitionBy | null;
	/** What a row with a duplicate key does: IGNORE keeps the old row, REPLACE the new one. Null is an error. */
	readonly duplicates: 'ignore' | 'replace' | null;
}

/** `CREATE [TEMPORARY] TABLE name LIKE table` and `CREATE TABLE name (LIKE table)`. */
export interface CreateTableLike extends NodeBase {
	readonly kind: 'createTableLike';
	readonly isTemporary: boolean;
	readonly name: QualifiedName;
	readonly hasIfNotExists: boolean;
	readonly table: QualifiedName;
}

export type TableStatement = CreateTable | CreateTableAs | CreateTableLike;

