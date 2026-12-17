import type { DialectNodes, NodeBase, QualifiedName } from './node.ts';

/** `name [type] constraints` in CREATE TABLE and ALTER TABLE ADD COLUMN. */
export interface SharedColumnDefinition<D extends DialectNodes> extends NodeBase {
	readonly kind: 'columnDefinition';
	readonly name: string;
	/** Null for a column without a type. In Postgres, only a column of a typed table or a partition has no type. */
	readonly type: D['typeName'] | null;
	/** The `COLLATE` clause among the constraints. */
	readonly collation: QualifiedName | null;
	readonly constraints: readonly D['columnConstraint'][];
}

/** `NOT NULL` on a column. The name of `CONSTRAINT name` is a field of the dialect. */
export interface SharedColumnNotNull extends NodeBase {
	readonly kind: 'columnNotNull';
}

/** `NULL` on a column. */
export interface SharedColumnNull extends NodeBase {
	readonly kind: 'columnNull';
}

/** `UNIQUE` on a column. */
export interface SharedColumnUnique extends NodeBase {
	readonly kind: 'columnUnique';
}

/** `PRIMARY KEY` on a column. */
export interface SharedColumnPrimaryKey extends NodeBase {
	readonly kind: 'columnPrimaryKey';
}

/** `[CONSTRAINT name] CHECK (expression)` on a column. */
export interface SharedColumnCheck<D extends DialectNodes> extends NodeBase {
	readonly kind: 'columnCheck';
	readonly name: string | null;
	readonly expression: D['expression'];
}

/** `DEFAULT expression` on a column. */
export interface SharedColumnDefault<D extends DialectNodes> extends NodeBase {
	readonly kind: 'columnDefault';
	readonly expression: D['expression'];
}

/** `GENERATED ALWAYS AS (expression) [STORED | VIRTUAL]`. A missing kind is `virtual`. */
export interface SharedColumnGenerated<D extends DialectNodes> extends NodeBase {
	readonly kind: 'columnGenerated';
	readonly expression: D['expression'];
	readonly storage: 'stored' | 'virtual';
}

/** A missing action is `noAction`. */
export type ReferentialAction = 'noAction' | 'restrict' | 'cascade' | 'setNull' | 'setDefault';

/** `REFERENCES table [(columns)] [ON UPDATE ...] [ON DELETE ...]` on a column. The columns are a field of the dialect. */
export interface SharedColumnForeignKey extends NodeBase {
	readonly kind: 'columnForeignKey';
	readonly table: QualifiedName;
	readonly onUpdate: ReferentialAction;
	readonly onDelete: ReferentialAction;
}

/** `[CONSTRAINT name] CHECK (expression)` in a table element list. */
export interface SharedCheckConstraint<D extends DialectNodes> extends NodeBase {
	readonly kind: 'checkConstraint';
	readonly name: string | null;
	readonly expression: D['expression'];
}

/** `CREATE TABLE [IF NOT EXISTS] name (elements)`. */
export interface SharedCreateTable<D extends DialectNodes> extends NodeBase {
	readonly kind: 'createTable';
	readonly name: QualifiedName;
	readonly hasIfNotExists: boolean;
	readonly elements: readonly D['tableElement'][];
}

/** `CREATE TABLE [IF NOT EXISTS] name AS query`. */
export interface SharedCreateTableAs<D extends DialectNodes> extends NodeBase {
	readonly kind: 'createTableAs';
	readonly name: QualifiedName;
	readonly hasIfNotExists: boolean;
	readonly query: D['selectStatement'];
}

/** `CREATE VIEW name [(columns)] AS query`. */
export interface SharedCreateView<D extends DialectNodes> extends NodeBase {
	readonly kind: 'createView';
	readonly name: QualifiedName;
	readonly columns: readonly string[];
	readonly query: D['selectStatement'];
}

/** `CREATE [UNIQUE] INDEX name ON table (elements)`. IF NOT EXISTS and WHERE are fields of the dialect. */
export interface SharedCreateIndex<D extends DialectNodes> extends NodeBase {
	readonly kind: 'createIndex';
	readonly isUnique: boolean;
	readonly table: QualifiedName;
	readonly elements: readonly D['indexElement'][];
}

/** `CREATE TRIGGER name timing event ON table ...`. The timing, `UPDATE OF` and WHEN are fields of the dialect. */
export interface SharedCreateTrigger extends NodeBase {
	readonly kind: 'createTrigger';
	readonly table: QualifiedName;
}
