import type {
	ReferentialAction,
	SharedCheckConstraint,
	SharedColumnCheck,
	SharedColumnDefault,
	SharedColumnDefinition,
	SharedColumnForeignKey,
	SharedColumnGenerated,
	SharedColumnNotNull,
	SharedColumnNull,
	SharedColumnPrimaryKey,
	SharedColumnUnique,
	SharedCreateIndex,
	SharedCreateTable,
	SharedCreateTableAs,
} from '../../../../../shared/ast/tables.ts';
import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { BitValueLiteral, SortItem, Expression, FunctionCall, HexadecimalLiteral, IntegerLiteral, NullLiteral, NumericLiteral, StringLiteral, DefaultValue, TypeName } from './expressions.ts';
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

/**
 * `name type attributes`. A MySQL column always has a type. `SERIAL DEFAULT VALUE` is `NOT NULL AUTO_INCREMENT UNIQUE`.
 * ENFORCED belongs to the CHECK, ON DELETE and ON UPDATE to the REFERENCES, and VIRTUAL and STORED to the generated column
 * before them. MySQL accepts repeated attributes, and the last one counts. Of
 * two equal `NOT NULL`, `NULL`, `PRIMARY KEY` or `UNIQUE`, the first one is in the AST.
 */
export interface ColumnDefinition extends SharedColumnDefinition<MysqlNodes> {
	readonly type: TypeName;
	readonly default: ColumnDefault | null;
	readonly generated: ColumnGenerated | null;
	/** Before `unique`, because the walk visits two children with the same start in the order of these fields, and `SERIAL DEFAULT VALUE` gives both. */
	readonly notNull: ColumnNotNull | null;
	readonly checks: readonly ColumnCheck[];
	readonly unique: ColumnUnique | null;
	readonly references: readonly ColumnForeignKey[];
	readonly isAutoIncrement: boolean;
	readonly comment: StringLiteral | null;
	/** The word of `COLUMN_FORMAT`. */
	readonly format: 'fixed' | 'dynamic' | 'default' | null;
	readonly storage: 'disk' | 'memory' | 'default' | null;
	/** The JSON text of `ENGINE_ATTRIBUTE [=] 'json'`. */
	readonly engineAttribute: StringLiteral | null;
	readonly secondaryEngineAttribute: StringLiteral | null;
	/** True for `VISIBLE`, false for `INVISIBLE`, and null without a word. */
	readonly isVisible: boolean | null;
	/** The time of `ON UPDATE CURRENT_TIMESTAMP [(n)]` and its synonyms. */
	readonly onUpdate: FunctionCall | null;
	readonly srid: IntegerLiteral | NumericLiteral | HexadecimalLiteral | null;
	readonly maskingPolicy: string | null;
	/** False for `NOT SECONDARY`, which keeps the column out of the secondary engine. */
	readonly isInSecondaryEngine: boolean;
}

/** `NOT NULL`. MySQL has no name on the attributes of a column but CHECK. */
export interface ColumnNotNull extends SharedColumnNotNull {}

export interface ColumnNull extends SharedColumnNull {}

/** `UNIQUE [KEY]`. */
export interface ColumnUnique extends SharedColumnUnique {}

/** `[PRIMARY] KEY`. */
export interface ColumnPrimaryKey extends SharedColumnPrimaryKey {}

/** `[CONSTRAINT [name]] CHECK (expression) [[NOT] ENFORCED]`. Of several ENFORCED clauses, the last decides. */
export interface ColumnCheck extends SharedColumnCheck<MysqlNodes> {
	readonly isEnforced: boolean;
}

/**
 * `DEFAULT value`. A value in parentheses is an expression default, which the server evaluates for each row. The current
 * time, such as `CURRENT_TIMESTAMP(3)`, is a function call.
 */
export interface ColumnDefault extends SharedColumnDefault<MysqlNodes> {
	readonly isExpression: boolean;
}

/** `[GENERATED ALWAYS] AS (expression) [VIRTUAL | STORED]`. */
export interface ColumnGenerated extends SharedColumnGenerated<MysqlNodes> {}

/** `REFERENCES table [(columns)] [MATCH ...] [ON DELETE ...] [ON UPDATE ...]` on a column. The servers parse it and ignore it. */
export interface ColumnForeignKey extends SharedColumnForeignKey {
	readonly columns: readonly IndexElement[];
	readonly match: 'full' | 'partial' | 'simple' | null;
}

/** An attribute of a column that is a node. The column holds it in the field of its kind. */
export type ColumnClause = ColumnNotNull | ColumnNull | ColumnPrimaryKey | ColumnUnique | ColumnCheck | ColumnDefault | ColumnGenerated | ColumnForeignKey;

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
	/**
	 * The storage engine of `ENGINE = name` or `ENGINE = 'name'`. MySQL accepts a repeated table option. The last one
	 * counts.
	 */
	readonly engine: string | null;
	/** The default character set of the columns. */
	readonly characterSet: string | null;
	/** The default collation of the columns. */
	readonly collation: string | null;
	readonly comment: StringLiteral | null;
	/** The first value of the AUTO_INCREMENT column. */
	readonly autoIncrement: IntegerLiteral | NumericLiteral | null;
	/** The other table options, in the written order. */
	readonly options: readonly DefinitionOption[];
}

/** `CREATE [TEMPORARY] TABLE [IF NOT EXISTS] name [(columns and constraints)] [options] [partitions]`. */
export interface CreateTable extends SharedCreateTable<MysqlNodes>, TableProperties {
	readonly partitionBy: PartitionBy | null;
}

/**
 * `CREATE TABLE name [(columns and constraints)] [options] [partitions] [IGNORE | REPLACE] [AS] query`. The query adds its columns to
 * `columns`. AS adds nothing.
 */
export interface CreateTableAs extends SharedCreateTableAs<MysqlNodes>, TableProperties {
	readonly columns: readonly ColumnDefinition[];
	readonly constraints: readonly TableConstraint[];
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

/**
 * `CREATE [UNIQUE | FULLTEXT | SPATIAL] INDEX name [USING method] ON table (key) [options]`. The method after the name and
 * after the key are one, and of several, the last decides.
 */
export interface CreateIndex extends SharedCreateIndex<MysqlNodes>, IndexProperties {
	readonly name: string;
	/** `fulltext` and `spatial`, or null for a plain or UNIQUE index. */
	readonly indexType: 'fulltext' | 'spatial' | null;
}

/** `FIRST` (with `after` null) or `AFTER column` after a column of ALTER TABLE. */
export interface ColumnPosition extends NodeBase {
	readonly kind: 'columnPosition';
	readonly after: string | null;
}

/** `ADD [COLUMN] definition [position]`. */
export interface AddColumn extends NodeBase {
	readonly kind: 'addColumn';
	readonly column: ColumnDefinition;
	readonly position: ColumnPosition | null;
}

/** `ADD [COLUMN] (columns and constraints)`. */
export interface AddColumns extends NodeBase {
	readonly kind: 'addColumns';
	readonly columns: readonly ColumnDefinition[];
	readonly constraints: readonly TableConstraint[];
}

/** `ADD constraint`. */
export interface AddConstraint extends NodeBase {
	readonly kind: 'addConstraint';
	readonly constraint: TableConstraint;
}

/**
 * `DROP CHECK name`, `DROP CONSTRAINT name` (a constraint of any kind), `DROP {INDEX | KEY} name`, `DROP PRIMARY KEY` and
 * `DROP FOREIGN KEY name`. KEY is INDEX.
 */
export interface DropConstraint extends NodeBase {
	readonly kind: 'dropConstraint';
	readonly constraintType: 'check' | 'constraint' | 'index' | 'primaryKey' | 'foreignKey';
	/** Null for PRIMARY KEY. */
	readonly name: string | null;
}

/** `ALTER {CHECK | CONSTRAINT} name [NOT] ENFORCED`. */
export interface AlterConstraint extends NodeBase {
	readonly kind: 'alterConstraint';
	readonly constraintType: 'check' | 'constraint';
	readonly name: string;
	readonly isEnforced: boolean;
}

/** `ALTER [COLUMN] name SET DEFAULT value`, `DROP DEFAULT`, `SET {VISIBLE | INVISIBLE}`, `SET MASKING POLICY p` and `DROP MASKING POLICY`. */
export interface AlterColumnAttribute extends NodeBase {
	readonly kind: 'alterColumnAttribute';
	readonly column: string;
	readonly action: 'setDefault' | 'dropDefault' | 'setVisible' | 'setInvisible' | 'setMaskingPolicy' | 'dropMaskingPolicy';
	/** The default of SET DEFAULT, or null. */
	readonly default: ColumnDefault | null;
	/** The policy of SET MASKING POLICY, or null. */
	readonly policy: string | null;
}

/** `ALTER INDEX name {VISIBLE | INVISIBLE}`. */
export interface AlterIndex extends NodeBase {
	readonly kind: 'alterIndex';
	readonly name: string;
	readonly isVisible: boolean;
}

/** `CHANGE [COLUMN] old definition [position]`. */
export interface ChangeColumn extends NodeBase {
	readonly kind: 'changeColumn';
	readonly column: string;
	readonly definition: ColumnDefinition;
	readonly position: ColumnPosition | null;
}

/** `MODIFY [COLUMN] definition [position]`. */
export interface ModifyColumn extends NodeBase {
	readonly kind: 'modifyColumn';
	readonly definition: ColumnDefinition;
	readonly position: ColumnPosition | null;
}

/** `CONVERT TO CHARACTER SET name [COLLATE name]`. CHARSET and CHAR SET are CHARACTER SET. DEFAULT is a null character set. */
export interface ConvertCharacterSet extends NodeBase {
	readonly kind: 'convertCharacterSet';
	readonly characterSet: string | null;
	readonly collation: string | null;
}

/** `ENABLE KEYS` and `DISABLE KEYS`. */
export interface AlterKeys extends NodeBase {
	readonly kind: 'alterKeys';
	readonly isEnabled: boolean;
}

/** `DROP [COLUMN] name [RESTRICT | CASCADE]`. */
export interface DropColumn extends NodeBase {
	readonly kind: 'dropColumn';
	readonly column: string;
	readonly behavior: 'restrict' | 'cascade' | null;
}

/** `FORCE`, which rebuilds the table. */
export interface ForceRebuild extends NodeBase {
	readonly kind: 'forceRebuild';
}

/** `RENAME COLUMN old TO new`. */
export interface RenameColumn extends NodeBase {
	readonly kind: 'renameColumn';
	readonly column: string;
	readonly newName: string;
}

/** `RENAME {INDEX | KEY} old TO new`. */
export interface RenameIndex extends NodeBase {
	readonly kind: 'renameIndex';
	readonly name: string;
	readonly newName: string;
}

/** `RENAME [TO | AS | =] name`. */
export interface RenameTable extends NodeBase {
	readonly kind: 'renameTable';
	readonly newName: QualifiedName;
}

/** `WITH VALIDATION` and `WITHOUT VALIDATION`. */
export interface Validation extends NodeBase {
	readonly kind: 'validation';
	readonly isValidated: boolean;
}

/** `ORDER BY columns` of ALTER TABLE. */
export interface AlterOrderBy extends NodeBase {
	readonly kind: 'alterOrderBy';
	readonly items: readonly SortItem[];
}

/** `REMOVE PARTITIONING`. */
export interface RemovePartitioning extends NodeBase {
	readonly kind: 'removePartitioning';
}

/** The fields of the partition operations that LOCAL or NO_WRITE_TO_BINLOG keeps out of the binary log. */
interface PartitionLogging {
	/** True for LOCAL and NO_WRITE_TO_BINLOG, which keep the operation out of the binary log. */
	readonly isLocal: boolean;
}

/** `ADD PARTITION [LOCAL] [(definitions) | PARTITIONS n]`. */
export interface AddPartition extends NodeBase, PartitionLogging {
	readonly kind: 'addPartition';
	readonly partitions: readonly PartitionDefinition[];
	readonly count: number | null;
}

/** `DROP PARTITION names`. */
export interface DropPartition extends NodeBase {
	readonly kind: 'dropPartition';
	readonly partitions: readonly string[];
}

/**
 * `DISCARD TABLESPACE`, `IMPORT TABLESPACE` and the same with `PARTITION {names | ALL}`. A statement without PARTITION has
 * no partitions and `isAllPartitions` false.
 */
export interface TablespaceAction extends NodeBase {
	readonly kind: 'tablespaceAction';
	readonly action: 'discard' | 'import';
	readonly partitions: readonly string[];
	readonly isAllPartitions: boolean;
}

/** `{TRUNCATE | CHECK | ANALYZE | OPTIMIZE | REBUILD | REPAIR} PARTITION [LOCAL] {names | ALL}`. */
export interface PartitionMaintenance extends NodeBase, PartitionLogging {
	readonly kind: 'partitionMaintenance';
	readonly operation: 'truncate' | 'check' | 'analyze' | 'optimize' | 'rebuild' | 'repair';
	readonly partitions: readonly string[];
	readonly isAllPartitions: boolean;
}

/** `COALESCE PARTITION [LOCAL] n`. */
export interface CoalescePartition extends NodeBase, PartitionLogging {
	readonly kind: 'coalescePartition';
	readonly count: number;
}

/** `REORGANIZE PARTITION [LOCAL] [names INTO (definitions)]`. */
export interface ReorganizePartition extends NodeBase, PartitionLogging {
	readonly kind: 'reorganizePartition';
	readonly partitions: readonly string[];
	readonly definitions: readonly PartitionDefinition[];
}

/** `EXCHANGE PARTITION name WITH TABLE table [WITH | WITHOUT VALIDATION]`. */
export interface ExchangePartition extends NodeBase {
	readonly kind: 'exchangePartition';
	readonly partition: string;
	readonly table: QualifiedName;
	/** Null when not written. */
	readonly isValidated: boolean | null;
}

/** `SECONDARY_LOAD [PARTITION (names)]` and `SECONDARY_UNLOAD [PARTITION (names)]` of HeatWave. */
export interface SecondaryEngineAction extends NodeBase {
	readonly kind: 'secondaryEngineAction';
	readonly action: 'load' | 'unload';
	readonly partitions: readonly string[];
}

/** A command of ALTER TABLE. A table option is a `definitionOption`, and PARTITION BY is a `partitionBy`. */
export type AlterTableAction =
	| AddColumn
	| AddColumns
	| AddConstraint
	| DropConstraint
	| AlterConstraint
	| AlterColumnAttribute
	| AlterIndex
	| ChangeColumn
	| ModifyColumn
	| ConvertCharacterSet
	| AlterKeys
	| DropColumn
	| ForceRebuild
	| RenameColumn
	| RenameIndex
	| RenameTable
	| Validation
	| DefinitionOption
	| AlterOrderBy
	| PartitionBy
	| RemovePartitioning
	| AddPartition
	| DropPartition
	| TablespaceAction
	| PartitionMaintenance
	| CoalescePartition
	| ReorganizePartition
	| ExchangePartition
	| SecondaryEngineAction;

/** `ALTER TABLE name [commands]`, with the commands in the written order. */
export interface AlterTable extends NodeBase {
	readonly kind: 'alterTable';
	readonly name: QualifiedName;
	readonly actions: readonly AlterTableAction[];
}

export type TableStatement = CreateTable | CreateTableAs | CreateTableLike | AlterTable | CreateIndex;

