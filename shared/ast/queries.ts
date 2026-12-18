import type { DialectNodes, NodeBase, QualifiedName } from './node.ts';

/** ORDER BY and LIMIT after the body of a select. */
export interface SharedSortAndLimit<D extends DialectNodes> {
	readonly orderBy: readonly D['sortItem'][];
	/** `LIMIT n` and `FETCH FIRST n ROWS`. `LIMIT ALL` is null. */
	readonly limit: D['expression'] | null;
	readonly offset: D['expression'] | null;
}

/** The clauses that every form of a select can have after its body. */
export interface SharedSelectTail<D extends DialectNodes> extends SharedSortAndLimit<D> {
	readonly with: D['withClause'] | null;
}

/** `SELECT ...`. `DISTINCT` is a field of the dialect. */
export interface SharedSelect<D extends DialectNodes> extends NodeBase, SharedSelectTail<D> {
	readonly kind: 'select';
	readonly targets: readonly D['target'][];
	readonly from: readonly D['fromItem'][];
	readonly where: D['expression'] | null;
	readonly groupBy: readonly D['groupingElement'][];
	readonly having: D['expression'] | null;
	readonly windows: readonly D['windowDefinition'][];
}

/** `VALUES (...), (...)`. WITH, ORDER BY and LIMIT are fields of the dialect, because SQLite has no ORDER BY on VALUES and ClickHouse no WITH. */
export interface SharedValues<D extends DialectNodes> extends NodeBase {
	readonly kind: 'values';
	readonly rows: readonly (readonly D['expression'][])[];
}

/**
 * `UNION`, `INTERSECT` and `EXCEPT`. A missing quantifier and `DISTINCT` give `isAll: false`. WITH, ORDER BY and LIMIT of
 * the set operation are fields of the dialect, because ClickHouse gives them to the queries.
 */
export interface SharedSetOperation<D extends DialectNodes> extends NodeBase {
	readonly kind: 'setOperation';
	readonly operator: 'union' | 'intersect' | 'except';
	readonly isAll: boolean;
	readonly left: D['selectStatement'];
	readonly right: D['selectStatement'];
}

/** An item of a select list or a RETURNING list: `expression [AS] alias`. */
export interface SharedTarget<D extends DialectNodes> extends NodeBase {
	readonly kind: 'target';
	readonly expression: D['expression'];
	readonly alias: string | null;
}

export interface SharedWithClause<D extends DialectNodes> extends NodeBase {
	readonly kind: 'with';
	readonly isRecursive: boolean;
	readonly queries: readonly D['commonTableExpression'][];
}

export interface SharedCommonTableExpression<D extends DialectNodes> extends NodeBase {
	readonly kind: 'commonTableExpression';
	readonly name: string;
	readonly columns: readonly string[];
	readonly query: D['preparableStatement'];
}

/** `AS name` after an item of FROM. */
export interface SharedAlias extends NodeBase {
	readonly kind: 'alias';
	readonly name: string;
}

/** A table, view or other relation in FROM or as the target of UPDATE and DELETE. */
export interface SharedRelation<D extends DialectNodes> extends NodeBase {
	readonly kind: 'relation';
	readonly name: QualifiedName;
	readonly alias: D['alias'] | null;
}

/** `(SELECT ...) [alias]`. */
export interface SharedSubquerySource<D extends DialectNodes> extends NodeBase {
	readonly kind: 'subquerySource';
	readonly query: D['selectStatement'];
	readonly alias: D['alias'] | null;
}

/** `f(x) [alias]`. */
export interface SharedFunctionSource<D extends DialectNodes> extends NodeBase {
	readonly kind: 'functionSource';
	readonly function: D['functionExpression'];
	readonly alias: D['alias'] | null;
}

/** A join. The join types are a field of the dialect. */
export interface SharedJoin<D extends DialectNodes> extends NodeBase {
	readonly kind: 'join';
	readonly isNatural: boolean;
	readonly left: D['fromItem'];
	readonly right: D['fromItem'];
	readonly on: D['expression'] | null;
	readonly using: readonly string[];
}

/** A column as the target of an INSERT column list or an UPDATE SET item. */
export interface SharedAssignmentTarget extends NodeBase {
	readonly kind: 'assignmentTarget';
	readonly name: string;
}

/** `target = value` in SET. */
export interface SharedAssignment<D extends DialectNodes> extends NodeBase {
	readonly kind: 'assignment';
	readonly target: D['assignmentTarget'];
	readonly value: D['expression'];
}

/** `(a, b) = value` in SET, also with one target in the parentheses. */
export interface SharedMultipleAssignment<D extends DialectNodes> extends NodeBase {
	readonly kind: 'multipleAssignment';
	readonly targets: readonly D['assignmentTarget'][];
	readonly value: D['expression'];
}

/** `RETURNING targets`. */
export interface SharedReturningClause<D extends DialectNodes> extends NodeBase {
	readonly kind: 'returning';
	readonly targets: readonly D['target'][];
}

/** An item of an index column list, as in `ON CONFLICT (...)` and `CREATE INDEX`. `(a)` is the column `a`. */
export interface SharedIndexElement<D extends DialectNodes> extends NodeBase {
	readonly kind: 'indexElement';
	/** The column name, or null for an expression. */
	readonly column: string | null;
	/** The expression, or null for a column. */
	readonly expression: D['expression'] | null;
	/** Null when not written. */
	readonly direction: 'asc' | 'desc' | null;
}

/** `ON CONFLICT (elements) [WHERE ...]`. */
export interface SharedConflictTarget<D extends DialectNodes> extends NodeBase {
	readonly kind: 'conflictTarget';
	readonly elements: readonly D['indexElement'][];
	readonly where: D['expression'] | null;
}

/** `ON CONFLICT ...`. The target and the action are fields of the dialect. */
export interface SharedOnConflict<D extends DialectNodes> extends NodeBase {
	readonly kind: 'onConflict';
	/** The SET items of `DO UPDATE`. */
	readonly assignments: readonly D['setItem'][];
	readonly where: D['expression'] | null;
}

/** The table of INSERT, with the range of its written name. */
export interface InsertTarget extends NodeBase {
	readonly kind: 'insertTarget';
	readonly name: QualifiedName;
}

/** INSERT. WITH, the alias of the table and RETURNING are fields of the dialect. */
export interface SharedInsert<D extends DialectNodes> extends NodeBase {
	readonly kind: 'insert';
	readonly table: InsertTarget;
	readonly columns: readonly D['assignmentTarget'][];
	/** The rows to insert, or null for `DEFAULT VALUES`. */
	readonly query: D['selectStatement'] | null;
}

/** UPDATE. WITH, the tables and RETURNING are fields of the dialect. */
export interface SharedUpdate<D extends DialectNodes> extends NodeBase {
	readonly kind: 'update';
	readonly assignments: readonly D['setItem'][];
}

/** DELETE. WITH, the tables and RETURNING are fields of the dialect. */
export interface SharedDelete<D extends DialectNodes> extends NodeBase {
	readonly kind: 'delete';
}
