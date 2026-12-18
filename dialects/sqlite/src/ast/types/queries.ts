import type {
	InsertTarget,
	SharedAlias,
	SharedAssignment,
	SharedAssignmentTarget,
	SharedCommonTableExpression,
	SharedConflictTarget,
	SharedDelete,
	SharedFunctionSource,
	SharedIndexElement,
	SharedInsert,
	SharedJoin,
	SharedMultipleAssignment,
	SharedOnConflict,
	SharedRelation,
	SharedReturningClause,
	SharedSelect,
	SharedSetOperation,
	SharedSubquerySource,
	SharedTarget,
	SharedUpdate,
	SharedValues,
	SharedSelectTail,
	SharedWithClause,
} from '../../../../../shared/ast/queries.ts';
import type { QualifiedName } from '../../../../../shared/ast/node.ts';
import type { Expression } from './expressions.ts';
import type { SqliteNodes } from './nodes.ts';

export type { InsertTarget };

/** `SELECT ...`. In a compound select, ORDER BY and LIMIT belong to the `setOperation`. */
export interface Select extends SharedSelect<SqliteNodes> {
	/** True for `DISTINCT`. `ALL` and no word are false. */
	readonly isDistinct: boolean;
}

/** `VALUES (...), (...)`. SQLite has no ORDER BY or LIMIT on VALUES: in a compound select they belong to the `setOperation`. */
export interface Values extends SharedValues<SqliteNodes> {
	readonly with: WithClause | null;
}

/** `UNION`, `UNION ALL`, `INTERSECT` and `EXCEPT`. */
export interface SetOperation extends SharedSetOperation<SqliteNodes>, SharedSelectTail<SqliteNodes> {}

export type SelectStatement = Select | Values | SetOperation;

/** An item of a select list or a RETURNING list: `expression [AS] alias`. */
export interface Target extends SharedTarget<SqliteNodes> {}

export interface WithClause extends SharedWithClause<SqliteNodes> {}

export interface CommonTableExpression extends SharedCommonTableExpression<SqliteNodes> {
	readonly materialized: 'materialized' | 'notMaterialized' | null;
}

/** `AS name` or `name` after an item of FROM. */
export interface Alias extends SharedAlias {}

/** A table or view in FROM or as the target of UPDATE and DELETE. */
export interface Relation extends SharedRelation<SqliteNodes> {
	/** The index of `INDEXED BY name`, or null. */
	readonly indexedBy: string | null;
	/** False for `NOT INDEXED`, which keeps SQLite from using an index of the table. */
	readonly canUseIndex: boolean;
}

/** `(SELECT ...) [alias]`. */
export interface SubquerySource extends SharedSubquerySource<SqliteNodes> {}

/** A table-valued function in FROM: `f(x) [alias]`. */
export interface FunctionSource extends SharedFunctionSource<SqliteNodes> {}

/**
 * A join. A comma in FROM is a join of the chain, as `JOIN` is: `FROM a, b` is `FROM a JOIN b`, and the condition of a later
 * join sees `a`. So the FROM list of SQLite has one item at most. Parentheses around a join keep their alias.
 */
export interface Join extends SharedJoin<SqliteNodes> {
	readonly joinType: 'inner' | 'left' | 'right' | 'full' | 'cross';
	readonly alias: Alias | null;
}

export type FromItem = Relation | SubquerySource | FunctionSource | Join;

/** A column as the target of an INSERT column list or an UPDATE SET item. */
export interface AssignmentTarget extends SharedAssignmentTarget {}

/** `target = value` in SET. */
export interface Assignment extends SharedAssignment<SqliteNodes> {}

/** `(a, b) = value` in SET. */
export interface MultipleAssignment extends SharedMultipleAssignment<SqliteNodes> {}

export type SetItem = Assignment | MultipleAssignment;

/** `RETURNING targets`. */
export interface ReturningClause extends SharedReturningClause<SqliteNodes> {}

/** An item of the column list of `ON CONFLICT (...)` and of PRIMARY KEY and UNIQUE in a table. `(a)` is the column `a`. */
export interface IndexElement extends SharedIndexElement<SqliteNodes> {
	readonly collation: QualifiedName | null;
	readonly nulls: 'first' | 'last' | null;
}

/** `ON CONFLICT (elements) [WHERE ...]`. */
export interface ConflictTarget extends SharedConflictTarget<SqliteNodes> {}

/** `ON CONFLICT [target] DO NOTHING` and `ON CONFLICT [target] DO UPDATE SET ...`. Only the last clause can have no target. */
export interface OnConflict extends SharedOnConflict<SqliteNodes> {
	readonly target: ConflictTarget | null;
	readonly action: 'nothing' | 'update';
}

/**
 * The action of `OR ...` after INSERT and UPDATE, and of `ON CONFLICT ...` on a constraint. It is null when the text has none:
 * then a statement takes the action of the constraint, and a constraint takes `abort`.
 */
export type ConflictAction = 'rollback' | 'abort' | 'fail' | 'ignore' | 'replace';

/** `INSERT`, `REPLACE` and `INSERT OR ...`. `REPLACE` is `INSERT OR REPLACE`. */
export interface Insert extends SharedInsert<SqliteNodes> {
	readonly with: WithClause | null;
	readonly alias: string | null;
	readonly returning: ReturningClause | null;
	readonly conflictAction: ConflictAction | null;
	/** The ON CONFLICT clauses in the written order. */
	readonly upserts: readonly OnConflict[];
}

export interface Update extends SharedUpdate<SqliteNodes> {
	readonly with: WithClause | null;
	readonly table: Relation;
	readonly from: readonly FromItem[];
	readonly returning: ReturningClause | null;
	readonly conflictAction: ConflictAction | null;
	readonly where: Expression | null;
}

export interface Delete extends SharedDelete<SqliteNodes> {
	readonly with: WithClause | null;
	readonly table: Relation;
	readonly returning: ReturningClause | null;
	readonly where: Expression | null;
}

/** The statements of a WITH query. */
export type PreparableStatement = SelectStatement;
