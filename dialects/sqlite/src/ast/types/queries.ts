export type { InsertTarget } from '../../../../../shared/ast/queries.ts';
import type { KindsOf, NodeOf, conflictAction } from '../schema.ts';
import type { SqliteNodes } from './nodes.ts';

/** `SELECT ...`. In a compound select, ORDER BY and LIMIT belong to the `setOperation`. */
export interface Select extends NodeOf<'select'> {}

/** `VALUES (...), (...)`. SQLite has no ORDER BY or LIMIT on VALUES: in a compound select they belong to the `setOperation`. */
export interface Values extends NodeOf<'values'> {}

/** `UNION`, `UNION ALL`, `INTERSECT` and `EXCEPT`. */
export interface SetOperation extends NodeOf<'setOperation'> {}

export type SelectStatement = SqliteNodes[KindsOf<'selectStatement'>];

/** An item of a select list or a RETURNING list: `expression [AS] alias`. */
export interface Target extends NodeOf<'target'> {}

export interface WithClause extends NodeOf<'with'> {}

export interface CommonTableExpression extends NodeOf<'commonTableExpression'> {}

/** `AS name` or `name` after an item of FROM. */
export interface Alias extends NodeOf<'alias'> {}

/** A table or view in FROM or as the target of UPDATE and DELETE. */
export interface Relation extends NodeOf<'relation'> {}

/** `(SELECT ...) [alias]`. */
export interface SubquerySource extends NodeOf<'subquerySource'> {}

/** A table-valued function in FROM: `f(x) [alias]`. */
export interface FunctionSource extends NodeOf<'functionSource'> {}

/**
 * A join. A comma in FROM is a join of the chain, as `JOIN` is: `FROM a, b` is `FROM a JOIN b`, and the condition of a later
 * join sees `a`. So the FROM list of SQLite has one item at most. Parentheses around a join keep their alias.
 */
export interface Join extends NodeOf<'join'> {}

export type FromItem = SqliteNodes[KindsOf<'fromItem'>];

/** A column as the target of an INSERT column list or an UPDATE SET item. */
export interface AssignmentTarget extends NodeOf<'assignmentTarget'> {}

/** `target = value` in SET. */
export interface Assignment extends NodeOf<'assignment'> {}

/** `(a, b) = value` in SET. */
export interface MultipleAssignment extends NodeOf<'multipleAssignment'> {}

export type SetItem = SqliteNodes[KindsOf<'setItem'>];

/** `RETURNING targets`. */
export interface ReturningClause extends NodeOf<'returning'> {}

/** An item of the column list of `ON CONFLICT (...)` and of PRIMARY KEY and UNIQUE in a table. `(a)` is the column `a`. */
export interface IndexElement extends NodeOf<'indexElement'> {}

/** `ON CONFLICT (elements) [WHERE ...]`. */
export interface ConflictTarget extends NodeOf<'conflictTarget'> {}

/** `ON CONFLICT [target] DO NOTHING` and `ON CONFLICT [target] DO UPDATE SET ...`. Only the last clause can have no target. */
export interface OnConflict extends NodeOf<'onConflict'> {}

/**
 * The action of `OR ...` after INSERT and UPDATE, and of `ON CONFLICT ...` on a constraint. It is null when the text has none:
 * then a statement takes the action of the constraint, and a constraint takes `abort`.
 */
export type ConflictAction = (typeof conflictAction)[number];

/** `INSERT`, `REPLACE` and `INSERT OR ...`. `REPLACE` is `INSERT OR REPLACE`. */
export interface Insert extends NodeOf<'insert'> {}

export interface Update extends NodeOf<'update'> {}

export interface Delete extends NodeOf<'delete'> {}

/** The statements of a WITH query. */
export type PreparableStatement = SqliteNodes[KindsOf<'preparableStatement'>];
