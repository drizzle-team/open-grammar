export type { ReferentialAction } from '../../../../../shared/ast/tables.ts';
import type { KindsOf, NodeOf } from '../schema.ts';
import type { SqliteNodes } from './nodes.ts';

/**
 * `name [type] clauses`. A column without a type has the type null. SQLite accepts a repeated clause except for `PRIMARY KEY`
 * and `GENERATED`. The last `DEFAULT` and the last `COLLATE` count. Of the others, the first one is in the AST.
 */
export interface ColumnDefinition extends NodeOf<'columnDefinition'> {}

export interface ColumnNotNull extends NodeOf<'columnNotNull'> {}

export interface ColumnNull extends NodeOf<'columnNull'> {}

export interface ColumnPrimaryKey extends NodeOf<'columnPrimaryKey'> {}

export interface ColumnUnique extends NodeOf<'columnUnique'> {}

export interface ColumnCheck extends NodeOf<'columnCheck'> {}

/** `DEFAULT value`. A word such as `DEFAULT abc` is the string `abc`, and `DEFAULT true` is a boolean. */
export interface ColumnDefault extends NodeOf<'columnDefault'> {}

export interface ColumnGenerated extends NodeOf<'columnGenerated'> {}

/** `REFERENCES table [(columns)] [ON UPDATE ...] [ON DELETE ...] [deferral]`. */
export interface ColumnForeignKey extends NodeOf<'columnForeignKey'> {}

/** A clause of a column, which the column holds in the field of its kind. */
export type ColumnClause = SqliteNodes[KindsOf<'columnClause'>];

/** `[CONSTRAINT name] PRIMARY KEY (columns) [ON CONFLICT ...]` in a table. */
export interface PrimaryKeyConstraint extends NodeOf<'primaryKeyConstraint'> {}

/** `[CONSTRAINT name] UNIQUE (columns) [ON CONFLICT ...]` in a table. */
export interface UniqueConstraint extends NodeOf<'uniqueConstraint'> {}

/** `[CONSTRAINT name] CHECK (expression)` in a table. */
export interface CheckConstraint extends NodeOf<'checkConstraint'> {}

/** `[CONSTRAINT name] FOREIGN KEY (columns) REFERENCES table [(columns)] ...` in a table. */
export interface ForeignKeyConstraint extends NodeOf<'foreignKeyConstraint'> {}

export type TableConstraint = SqliteNodes[KindsOf<'tableConstraint'>];

/** `CREATE [TEMP] TABLE [IF NOT EXISTS] name (columns and constraints) [options]`. */
export interface CreateTable extends NodeOf<'createTable'> {}

/** `CREATE [TEMP] TABLE [IF NOT EXISTS] name AS query`. */
export interface CreateTableAs extends NodeOf<'createTableAs'> {}

/** `CREATE [TEMP] VIEW [IF NOT EXISTS] name [(columns)] AS query`. */
export interface CreateView extends NodeOf<'createView'> {}

/**
 * `CREATE [UNIQUE] INDEX [IF NOT EXISTS] [schema.]name ON table (elements) [WHERE condition]`.
 * The table is in the schema of the index, so the table has the schema of the index name when it has one:
 * `CREATE INDEX s.i ON t (a)` has the table `s.t`. A string in the elements is a column name, as in PRIMARY KEY.
 */
export interface CreateIndex extends NodeOf<'createIndex'> {}

/**
 * A statement of the body of a trigger. INSERT, UPDATE and DELETE have no WITH there. SQLite rejects RETURNING in a trigger in
 * `sqlite3AddReturning` of build.c, but not when the trigger exists and the statement has IF NOT EXISTS, so the AST keeps it.
 */
export type TriggerStep = SqliteNodes[KindsOf<'triggerStep'>];

/**
 * `CREATE [TEMP] TRIGGER [IF NOT EXISTS] name [timing] event ON table [FOR EACH ROW] [WHEN condition] BEGIN steps END`.
 * No timing is `before`. Every trigger of SQLite runs for each row, so `FOR EACH ROW` adds nothing.
 */
export interface CreateTrigger extends NodeOf<'createTrigger'> {}

/**
 * `CREATE VIRTUAL TABLE [IF NOT EXISTS] name USING module [(arguments)]`. Each argument is its text from its first token
 * to its last, as SQLite passes it to the module. SQLite skips an empty argument, so `m` and `m()` have no arguments.
 */
export interface CreateVirtualTable extends NodeOf<'createVirtualTable'> {}

/** `RENAME TO name`. */
export interface RenameTable extends NodeOf<'renameTable'> {}

/** `ADD [COLUMN] column`. */
export interface AddColumn extends NodeOf<'addColumn'> {}

/** `DROP [COLUMN] name`. */
export interface DropColumn extends NodeOf<'dropColumn'> {}

/** `RENAME [COLUMN] name TO name`. */
export interface RenameColumn extends NodeOf<'renameColumn'> {}

/** `ADD [CONSTRAINT name] CHECK (expression)`. SQLite parses ON CONFLICT after it and ignores it, as in CREATE TABLE. */
export interface AddConstraint extends NodeOf<'addConstraint'> {}

/** `DROP CONSTRAINT name`. */
export interface DropConstraint extends NodeOf<'dropConstraint'> {}

/** `ALTER [COLUMN] name SET NOT NULL [ON CONFLICT action]` or `DROP NOT NULL`. SQLite keeps the action in the schema. */
export interface AlterColumnNotNull extends NodeOf<'alterColumnNotNull'> {}

export type AlterTableAction = SqliteNodes[KindsOf<'alterTableAction'>];

/** `ALTER TABLE [schema.]table action`. SQLite has one action in a statement, so the list has one item. */
export interface AlterTable extends NodeOf<'alterTable'> {}

export type TableStatement = SqliteNodes[KindsOf<'tableStatement'>];
