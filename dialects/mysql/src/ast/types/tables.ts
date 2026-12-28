export type { ReferentialAction } from '../../../../../shared/ast/tables.ts';
import type { KindsOf, NodeOf } from '../schema.ts';
import type { MysqlNodes } from './nodes.ts';

/** A word as the value of an option, such as `InnoDB` of `ENGINE = InnoDB`, in the spelling of the source. */
export interface OptionWord extends NodeOf<'optionWord'> {}

/** The tables of `UNION = (t1, t2)`. */
export interface OptionTables extends NodeOf<'optionTables'> {}

/** The options of `FILE_FORMAT = (...)` of an external table. */
export interface FileFormat extends NodeOf<'fileFormat'> {}

/** One file of `FILES = (...)` of an external table, with its attributes. */
export interface FileSpecification extends NodeOf<'fileSpecification'> {}

/** The files of `FILES = (...)`. */
export interface FileList extends NodeOf<'fileList'> {}

export type OptionValue = MysqlNodes[KindsOf<'optionValue'>];

/**
 * An option `name [=] value` of a table, a partition or an index, in the written order. The name is the name of the manual
 * in camelCase: `AUTO_INCREMENT` is `autoIncrement`, `DATA DIRECTORY` is `dataDirectory`. `[DEFAULT] CHARACTER SET`,
 * `CHARSET` and `CHAR SET` are `characterSet`, `[DEFAULT] COLLATE` is `collate`, `TABLE_CHECKSUM` is `checksum`,
 * `STORAGE ENGINE` is `engine`, and `DEFAULT ENCRYPTION` is `encryption`. `=` and `:=` add nothing.
 */
export interface DefinitionOption extends NodeOf<'definitionOption'> {}

/**
 * `name type attributes`. A MySQL column always has a type. `SERIAL DEFAULT VALUE` is `NOT NULL AUTO_INCREMENT UNIQUE`.
 * ENFORCED belongs to the CHECK, ON DELETE and ON UPDATE to the REFERENCES, and VIRTUAL and STORED to the generated column
 * before them. MySQL accepts repeated attributes, and the last one counts. Of
 * two equal `NOT NULL`, `NULL`, `PRIMARY KEY` or `UNIQUE`, the first one is in the AST.
 */
export interface ColumnDefinition extends NodeOf<'columnDefinition'> {}

/** `NOT NULL`. MySQL has no name on the attributes of a column but CHECK. */
export interface ColumnNotNull extends NodeOf<'columnNotNull'> {}

export interface ColumnNull extends NodeOf<'columnNull'> {}

/** `UNIQUE [KEY]`. */
export interface ColumnUnique extends NodeOf<'columnUnique'> {}

/** `[PRIMARY] KEY`. */
export interface ColumnPrimaryKey extends NodeOf<'columnPrimaryKey'> {}

/** `[CONSTRAINT [name]] CHECK (expression) [[NOT] ENFORCED]`. Of several ENFORCED clauses, the last decides. */
export interface ColumnCheck extends NodeOf<'columnCheck'> {}

/**
 * `DEFAULT value`. A value in parentheses is an expression default, which the server evaluates for each row. The current
 * time, such as `CURRENT_TIMESTAMP(3)`, is a function call.
 */
export interface ColumnDefault extends NodeOf<'columnDefault'> {}

/** `[GENERATED ALWAYS] AS (expression) [VIRTUAL | STORED]`. */
export interface ColumnGenerated extends NodeOf<'columnGenerated'> {}

/** `REFERENCES table [(columns)] [MATCH ...] [ON DELETE ...] [ON UPDATE ...]` on a column. The servers parse it and ignore it. */
export interface ColumnForeignKey extends NodeOf<'columnForeignKey'> {}

/** An attribute of a column that is a node. The column holds it in the field of its kind. */
export type ColumnClause = MysqlNodes[KindsOf<'columnClause'>];

/** `{INDEX | KEY} [name] (key)`, `FULLTEXT [INDEX] [name] (key)` and `SPATIAL [INDEX] [name] (key)` in a table. */
export interface IndexConstraint extends NodeOf<'indexConstraint'> {}

/** `[CONSTRAINT [name]] PRIMARY KEY (key)`. The servers ignore a name of the index after PRIMARY KEY. */
export interface PrimaryKeyConstraint extends NodeOf<'primaryKeyConstraint'> {}

/** `[CONSTRAINT [name]] UNIQUE [INDEX | KEY] [index name] (key)`. */
export interface UniqueConstraint extends NodeOf<'uniqueConstraint'> {}

/** `[CONSTRAINT [name]] FOREIGN KEY [index name] (key) REFERENCES table (key) ...`. */
export interface ForeignKeyConstraint extends NodeOf<'foreignKeyConstraint'> {}

/** `[CONSTRAINT [name]] CHECK (expression) [[NOT] ENFORCED]` in a table. */
export interface CheckConstraint extends NodeOf<'checkConstraint'> {}

export type TableConstraint = MysqlNodes[KindsOf<'tableConstraint'>];

/** `MAXVALUE` in the values of a partition. */
export interface MaxValue extends NodeOf<'maxValue'> {}

/**
 * `VALUES LESS THAN (...)` and `VALUES IN (...)` of a partition. `LESS THAN MAXVALUE` is `LESS THAN (MAXVALUE)`. An item of
 * `VALUES IN` with several columns is a row.
 */
export interface PartitionValues extends NodeOf<'partitionValues'> {}

export interface SubpartitionDefinition extends NodeOf<'subpartitionDefinition'> {}

export interface PartitionDefinition extends NodeOf<'partitionDefinition'> {}

/** The method of PARTITION BY and SUBPARTITION BY. `FIELDS` is `COLUMNS`. */
export interface PartitionMethod extends NodeOf<'partitionMethod'> {}

/** `PARTITION BY method [PARTITIONS n] [SUBPARTITION BY method [SUBPARTITIONS n]] [(definitions)]`. */
export interface PartitionBy extends NodeOf<'partitionBy'> {}

/** `CREATE [TEMPORARY] TABLE [IF NOT EXISTS] name [(columns and constraints)] [options] [partitions]`. */
export interface CreateTable extends NodeOf<'createTable'> {}

/**
 * `CREATE TABLE name [(columns and constraints)] [options] [partitions] [IGNORE | REPLACE] [AS] query`. The query adds its columns to
 * `columns`. AS adds nothing.
 */
export interface CreateTableAs extends NodeOf<'createTableAs'> {}

/** `CREATE [TEMPORARY] TABLE name LIKE table` and `CREATE TABLE name (LIKE table)`. */
export interface CreateTableLike extends NodeOf<'createTableLike'> {}

/**
 * `CREATE [UNIQUE | FULLTEXT | SPATIAL] INDEX name [USING method] ON table (key) [options]`. The method after the name and
 * after the key are one, and of several, the last decides.
 */
export interface CreateIndex extends NodeOf<'createIndex'> {}

/** `FIRST` (with `after` null) or `AFTER column` after a column of ALTER TABLE. */
export interface ColumnPosition extends NodeOf<'columnPosition'> {}

/** `ADD [COLUMN] definition [position]`. */
export interface AddColumn extends NodeOf<'addColumn'> {}

/** `ADD [COLUMN] (columns and constraints)`. */
export interface AddColumns extends NodeOf<'addColumns'> {}

/** `ADD constraint`. */
export interface AddConstraint extends NodeOf<'addConstraint'> {}

/**
 * `DROP CHECK name`, `DROP CONSTRAINT name` (a constraint of any kind), `DROP {INDEX | KEY} name`, `DROP PRIMARY KEY` and
 * `DROP FOREIGN KEY name`. KEY is INDEX.
 */
export interface DropConstraint extends NodeOf<'dropConstraint'> {}

/** `ALTER {CHECK | CONSTRAINT} name [NOT] ENFORCED`. */
export interface AlterConstraint extends NodeOf<'alterConstraint'> {}

/** `ALTER [COLUMN] name SET DEFAULT value`, `DROP DEFAULT`, `SET {VISIBLE | INVISIBLE}`, `SET MASKING POLICY p` and `DROP MASKING POLICY`. */
export interface AlterColumnAttribute extends NodeOf<'alterColumnAttribute'> {}

/** `ALTER INDEX name {VISIBLE | INVISIBLE}`. */
export interface AlterIndex extends NodeOf<'alterIndex'> {}

/** `CHANGE [COLUMN] old definition [position]`. */
export interface ChangeColumn extends NodeOf<'changeColumn'> {}

/** `MODIFY [COLUMN] definition [position]`. */
export interface ModifyColumn extends NodeOf<'modifyColumn'> {}

/** `CONVERT TO CHARACTER SET name [COLLATE name]`. CHARSET and CHAR SET are CHARACTER SET. DEFAULT is a null character set. */
export interface ConvertCharacterSet extends NodeOf<'convertCharacterSet'> {}

/** `ENABLE KEYS` and `DISABLE KEYS`. */
export interface AlterKeys extends NodeOf<'alterKeys'> {}

/** `DROP [COLUMN] name [RESTRICT | CASCADE]`. */
export interface DropColumn extends NodeOf<'dropColumn'> {}

/** `FORCE`, which rebuilds the table. */
export interface ForceRebuild extends NodeOf<'forceRebuild'> {}

/** `RENAME COLUMN old TO new`. */
export interface RenameColumn extends NodeOf<'renameColumn'> {}

/** `RENAME {INDEX | KEY} old TO new`. */
export interface RenameIndex extends NodeOf<'renameIndex'> {}

/** `RENAME [TO | AS | =] name`. */
export interface RenameTable extends NodeOf<'renameTable'> {}

/** `WITH VALIDATION` and `WITHOUT VALIDATION`. */
export interface Validation extends NodeOf<'validation'> {}

/** `ORDER BY columns` of ALTER TABLE. */
export interface AlterOrderBy extends NodeOf<'alterOrderBy'> {}

/** `REMOVE PARTITIONING`. */
export interface RemovePartitioning extends NodeOf<'removePartitioning'> {}

/** `ADD PARTITION [LOCAL] [(definitions) | PARTITIONS n]`. */
export interface AddPartition extends NodeOf<'addPartition'> {}

/** `DROP PARTITION names`. */
export interface DropPartition extends NodeOf<'dropPartition'> {}

/**
 * `DISCARD TABLESPACE`, `IMPORT TABLESPACE` and the same with `PARTITION {names | ALL}`. A statement without PARTITION has
 * no partitions and `isAllPartitions` false.
 */
export interface TablespaceAction extends NodeOf<'tablespaceAction'> {}

/** `{TRUNCATE | CHECK | ANALYZE | OPTIMIZE | REBUILD | REPAIR} PARTITION [LOCAL] {names | ALL}`. */
export interface PartitionMaintenance extends NodeOf<'partitionMaintenance'> {}

/** `COALESCE PARTITION [LOCAL] n`. */
export interface CoalescePartition extends NodeOf<'coalescePartition'> {}

/** `REORGANIZE PARTITION [LOCAL] [names INTO (definitions)]`. */
export interface ReorganizePartition extends NodeOf<'reorganizePartition'> {}

/** `EXCHANGE PARTITION name WITH TABLE table [WITH | WITHOUT VALIDATION]`. */
export interface ExchangePartition extends NodeOf<'exchangePartition'> {}

/** `SECONDARY_LOAD [PARTITION (names)]` and `SECONDARY_UNLOAD [PARTITION (names)]` of HeatWave. */
export interface SecondaryEngineAction extends NodeOf<'secondaryEngineAction'> {}

/** A command of ALTER TABLE. A table option is a `definitionOption`, and PARTITION BY is a `partitionBy`. */
export type AlterTableAction = MysqlNodes[KindsOf<'alterTableAction'>];

/** `ALTER TABLE name [commands]`, with the commands in the written order. */
export interface AlterTable extends NodeOf<'alterTable'> {}

export type TableStatement = MysqlNodes[KindsOf<'tableStatement'>];
