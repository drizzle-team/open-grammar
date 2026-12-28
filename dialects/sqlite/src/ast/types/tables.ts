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
	SharedCreateTrigger,
	SharedCreateView,
} from '../../../../../shared/ast/tables.ts';
import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { Expression } from './expressions.ts';
import type { SqliteNodes } from './nodes.ts';
import type { ConflictAction, Delete, IndexElement, Insert, SelectStatement, Update } from './queries.ts';

export type { ReferentialAction };

/**
 * `name [type] clauses`. A column without a type has the type null. SQLite accepts a repeated clause except for `PRIMARY KEY`
 * and `GENERATED`. The last `DEFAULT` and the last `COLLATE` count. Of the others, the first one is in the AST.
 */
export interface ColumnDefinition extends SharedColumnDefinition<SqliteNodes> {
	readonly default: ColumnDefault | null;
	readonly generated: ColumnGenerated | null;
	readonly notNull: ColumnNotNull | null;
	readonly explicitNull: ColumnNull | null;
	readonly checks: readonly ColumnCheck[];
	readonly primaryKey: ColumnPrimaryKey | null;
	readonly unique: ColumnUnique | null;
	readonly references: readonly ColumnForeignKey[];
}

export interface ColumnNotNull extends SharedColumnNotNull {
	readonly name: string | null;
	readonly conflictAction: ConflictAction | null;
}

export interface ColumnNull extends SharedColumnNull {
	readonly name: string | null;
	readonly conflictAction: ConflictAction | null;
}

export interface ColumnPrimaryKey extends SharedColumnPrimaryKey {
	readonly name: string | null;
	/** Null when not written. */
	readonly direction: 'asc' | 'desc' | null;
	readonly conflictAction: ConflictAction | null;
	readonly isAutoIncrement: boolean;
}

export interface ColumnUnique extends SharedColumnUnique {
	readonly name: string | null;
	readonly conflictAction: ConflictAction | null;
}

export interface ColumnCheck extends SharedColumnCheck<SqliteNodes> {}

/** `DEFAULT value`. A word such as `DEFAULT abc` is the string `abc`, and `DEFAULT true` is a boolean. */
export interface ColumnDefault extends SharedColumnDefault<SqliteNodes> {
	readonly name: string | null;
}

export interface ColumnGenerated extends SharedColumnGenerated<SqliteNodes> {
	readonly name: string | null;
}

/** `REFERENCES table [(columns)] [ON UPDATE ...] [ON DELETE ...] [deferral]`. */
export interface ColumnForeignKey extends SharedColumnForeignKey {
	readonly name: string | null;
	readonly columns: readonly string[];
	/** True for `DEFERRABLE INITIALLY DEFERRED`. The other forms check at once. */
	readonly isDeferred: boolean;
}

/** A clause of a column, which the column holds in the field of its kind. */
export type ColumnClause =
	| ColumnNotNull
	| ColumnNull
	| ColumnPrimaryKey
	| ColumnUnique
	| ColumnCheck
	| ColumnDefault
	| ColumnGenerated
	| ColumnForeignKey;

/** `[CONSTRAINT name] PRIMARY KEY (columns) [ON CONFLICT ...]` in a table. */
export interface PrimaryKeyConstraint extends NodeBase {
	readonly kind: 'primaryKeyConstraint';
	readonly name: string | null;
	readonly columns: readonly IndexElement[];
	readonly isAutoIncrement: boolean;
	readonly conflictAction: ConflictAction | null;
}

/** `[CONSTRAINT name] UNIQUE (columns) [ON CONFLICT ...]` in a table. */
export interface UniqueConstraint extends NodeBase {
	readonly kind: 'uniqueConstraint';
	readonly name: string | null;
	readonly columns: readonly IndexElement[];
	readonly conflictAction: ConflictAction | null;
}

/** `[CONSTRAINT name] CHECK (expression)` in a table. */
export interface CheckConstraint extends SharedCheckConstraint<SqliteNodes> {}

/** `[CONSTRAINT name] FOREIGN KEY (columns) REFERENCES table [(columns)] ...` in a table. */
export interface ForeignKeyConstraint extends NodeBase {
	readonly kind: 'foreignKeyConstraint';
	readonly name: string | null;
	readonly columns: readonly string[];
	readonly referencedTable: QualifiedName;
	readonly referencedColumns: readonly string[];
	readonly onUpdate: ReferentialAction;
	readonly onDelete: ReferentialAction;
	/** True for `DEFERRABLE INITIALLY DEFERRED`. */
	readonly isDeferred: boolean;
}

export type TableConstraint = PrimaryKeyConstraint | UniqueConstraint | CheckConstraint | ForeignKeyConstraint;

/** `CREATE [TEMP] TABLE [IF NOT EXISTS] name (columns and constraints) [options]`. */
export interface CreateTable extends SharedCreateTable<SqliteNodes> {
	/** True for `TEMP` and `TEMPORARY`. */
	readonly isTemporary: boolean;
	/** False for `WITHOUT ROWID`. */
	readonly hasRowid: boolean;
	/** True for `STRICT`. */
	readonly isStrict: boolean;
}

/** `CREATE [TEMP] TABLE [IF NOT EXISTS] name AS query`. */
export interface CreateTableAs extends SharedCreateTableAs<SqliteNodes> {
	readonly isTemporary: boolean;
}

/** `CREATE [TEMP] VIEW [IF NOT EXISTS] name [(columns)] AS query`. */
export interface CreateView extends SharedCreateView<SqliteNodes> {
	readonly isTemporary: boolean;
	readonly hasIfNotExists: boolean;
}

/**
 * `CREATE [UNIQUE] INDEX [IF NOT EXISTS] [schema.]name ON table (elements) [WHERE condition]`.
 * The table is in the schema of the index, so the table has the schema of the index name when it has one:
 * `CREATE INDEX s.i ON t (a)` has the table `s.t`. A string in the elements is a column name, as in PRIMARY KEY.
 */
export interface CreateIndex extends SharedCreateIndex<SqliteNodes> {
	readonly hasIfNotExists: boolean;
	readonly where: Expression | null;
	readonly name: QualifiedName;
}

/**
 * A statement of the body of a trigger. INSERT, UPDATE and DELETE have no WITH there. SQLite rejects RETURNING in a trigger in
 * `sqlite3AddReturning` of build.c, but not when the trigger exists and the statement has IF NOT EXISTS, so the AST keeps it.
 */
export type TriggerStep = Insert | Update | Delete | SelectStatement;

/**
 * `CREATE [TEMP] TRIGGER [IF NOT EXISTS] name [timing] event ON table [FOR EACH ROW] [WHEN condition] BEGIN steps END`.
 * No timing is `before`. Every trigger of SQLite runs for each row, so `FOR EACH ROW` adds nothing.
 */
export interface CreateTrigger extends SharedCreateTrigger {
	readonly timing: 'before' | 'after' | 'insteadOf';
	/** The columns of `UPDATE OF columns`. */
	readonly updateColumns: readonly string[];
	readonly when: Expression | null;
	readonly isTemporary: boolean;
	readonly hasIfNotExists: boolean;
	readonly name: QualifiedName;
	readonly event: 'insert' | 'update' | 'delete';
	readonly steps: readonly TriggerStep[];
}

/**
 * `CREATE VIRTUAL TABLE [IF NOT EXISTS] name USING module [(arguments)]`. Each argument is its text from its first token
 * to its last, as SQLite passes it to the module. SQLite skips an empty argument, so `m` and `m()` have no arguments.
 */
export interface CreateVirtualTable extends NodeBase {
	readonly kind: 'createVirtualTable';
	readonly name: QualifiedName;
	readonly hasIfNotExists: boolean;
	readonly module: string;
	readonly arguments: readonly string[];
}

/** `RENAME TO name`. */
export interface RenameTable extends NodeBase {
	readonly kind: 'renameTable';
	readonly newName: string;
}

/** `ADD [COLUMN] column`. */
export interface AddColumn extends NodeBase {
	readonly kind: 'addColumn';
	readonly column: ColumnDefinition;
}

/** `DROP [COLUMN] name`. */
export interface DropColumn extends NodeBase {
	readonly kind: 'dropColumn';
	readonly column: string;
}

/** `RENAME [COLUMN] name TO name`. */
export interface RenameColumn extends NodeBase {
	readonly kind: 'renameColumn';
	readonly column: string;
	readonly newName: string;
}

/** `ADD [CONSTRAINT name] CHECK (expression)`. SQLite parses ON CONFLICT after it and ignores it, as in CREATE TABLE. */
export interface AddConstraint extends NodeBase {
	readonly kind: 'addConstraint';
	readonly constraint: CheckConstraint;
}

/** `DROP CONSTRAINT name`. */
export interface DropConstraint extends NodeBase {
	readonly kind: 'dropConstraint';
	readonly name: string;
}

/** `ALTER [COLUMN] name SET NOT NULL [ON CONFLICT action]` or `DROP NOT NULL`. SQLite keeps the action in the schema. */
export interface AlterColumnNotNull extends NodeBase {
	readonly kind: 'alterColumnNotNull';
	readonly column: string;
	readonly isNotNull: boolean;
	readonly conflictAction: ConflictAction | null;
}

export type AlterTableAction = RenameTable | AddColumn | DropColumn | RenameColumn | AddConstraint | DropConstraint | AlterColumnNotNull;

/** `ALTER TABLE [schema.]table action`. SQLite has one action in a statement, so the list has one item. */
export interface AlterTable extends NodeBase {
	readonly kind: 'alterTable';
	readonly name: QualifiedName;
	readonly actions: readonly AlterTableAction[];
}

export type TableStatement = CreateTable | CreateTableAs | CreateView | CreateIndex | CreateTrigger | CreateVirtualTable | AlterTable;
