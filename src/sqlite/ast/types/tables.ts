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
import type { SqliteNodes } from './nodes.ts';
import type { ConflictAction, IndexElement } from './queries.ts';

export type { ReferentialAction };

/** `name [type] constraints`. A column without a type has the type null. */
export interface ColumnDefinition extends SharedColumnDefinition<SqliteNodes> {}

export interface ColumnNotNull extends SharedColumnNotNull {
	readonly conflictAction: ConflictAction | null;
}

export interface ColumnNull extends SharedColumnNull {
	readonly conflictAction: ConflictAction | null;
}

export interface ColumnPrimaryKey extends SharedColumnPrimaryKey {
	/** Null when not written. */
	readonly direction: 'asc' | 'desc' | null;
	readonly conflictAction: ConflictAction | null;
	readonly isAutoincrement: boolean;
}

export interface ColumnUnique extends SharedColumnUnique {
	readonly conflictAction: ConflictAction | null;
}

export interface ColumnCheck extends SharedColumnCheck<SqliteNodes> {}

/** `DEFAULT value`. A word such as `DEFAULT abc` is the string `abc`, and `DEFAULT true` is a boolean. */
export interface ColumnDefault extends SharedColumnDefault<SqliteNodes> {}

export interface ColumnGenerated extends SharedColumnGenerated<SqliteNodes> {}

/** `REFERENCES table [(columns)] [ON UPDATE ...] [ON DELETE ...]`. */
export interface ColumnForeignKey extends SharedColumnForeignKey {}

/**
 * `DEFERRABLE ...` and `NOT DEFERRABLE ...` in a column. SQLite applies it to the foreign key before it in the table.
 * Only `DEFERRABLE INITIALLY DEFERRED` defers the check. The other forms check at once.
 */
export interface ColumnDeferral extends NodeBase {
	readonly kind: 'columnDeferral';
	readonly isDeferred: boolean;
}

export type ColumnConstraint =
	| ColumnNotNull
	| ColumnNull
	| ColumnPrimaryKey
	| ColumnUnique
	| ColumnCheck
	| ColumnDefault
	| ColumnGenerated
	| ColumnForeignKey
	| ColumnDeferral;

/** `[CONSTRAINT name] PRIMARY KEY (columns) [ON CONFLICT ...]` in a table. */
export interface PrimaryKeyConstraint extends NodeBase {
	readonly kind: 'primaryKeyConstraint';
	readonly name: string | null;
	readonly columns: readonly IndexElement[];
	readonly isAutoincrement: boolean;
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

export type TableElement = ColumnDefinition | TableConstraint;

/** `CREATE [TEMP] TABLE [IF NOT EXISTS] name (elements) [options]`. */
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

export type TableStatement = CreateTable | CreateTableAs;
