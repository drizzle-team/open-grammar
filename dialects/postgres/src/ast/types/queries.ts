export type { InsertTarget } from '../../../../../shared/ast/queries.ts';
import type { FieldsOf, KindsOf, NodeOf, lockingStrength, selectTail } from '../schema.ts';
import type { PostgresNodes } from './nodes.ts';

/** The clauses that every form of `SelectStmt` can have after its body. */
export interface SelectTail extends FieldsOf<typeof selectTail> {}

/** `SELECT ...`. `TABLE t` is `SELECT * FROM t`. */
export interface Select extends NodeOf<'select'> {}

/** `VALUES (...), (...)`. */
export interface Values extends NodeOf<'values'> {}

/** `UNION`, `INTERSECT` and `EXCEPT`. A missing quantifier and `DISTINCT` give `isAll: false`. */
export interface SetOperation extends NodeOf<'setOperation'> {}

/** Parentheses around a select are dropped, and the clauses outside them go into the select node inside. */
export type SelectStatement = PostgresNodes[KindsOf<'selectStatement'>];

/** `DISTINCT` or `DISTINCT ON (...)`. */
export interface Distinct extends NodeOf<'distinct'> {}

/** An item of a select list or a RETURNING list: `expression [AS] alias`. */
export interface Target extends NodeOf<'target'> {}

/** `INTO [TEMPORARY | UNLOGGED] [TABLE] name`. `TEMP`, `LOCAL` and `GLOBAL` spellings are `temporary`. */
export interface IntoClause extends NodeOf<'into'> {}

export interface WithClause extends NodeOf<'with'> {}

export interface CommonTableExpression extends NodeOf<'commonTableExpression'> {}

/** `SEARCH DEPTH | BREADTH FIRST BY columns SET column`. */
export interface SearchClause extends NodeOf<'searchClause'> {}

/** `CYCLE columns SET column [TO value DEFAULT value] USING column`. Without `TO`, the values are the implied `true` and `false`. */
export interface CycleClause extends NodeOf<'cycleClause'> {}

/** `AS name (columns)` after an item of FROM. */
export interface Alias extends NodeOf<'alias'> {}

/** A table, view or other relation in FROM or as the target of UPDATE, DELETE and MERGE. `t *` is `t`. */
export interface Relation extends NodeOf<'relation'> {}

/** `TABLESAMPLE method (arguments) [REPEATABLE (seed)]`. */
export interface TableSample extends NodeOf<'tableSample'> {}

/** `[LATERAL] (SELECT ...) [alias]`. */
export interface SubquerySource extends NodeOf<'subquerySource'> {}

/** A column definition of a function in FROM: `name type [COLLATE collation]`. */
export interface FunctionColumn extends NodeOf<'functionColumn'> {}

/** `[LATERAL] f(x) [WITH ORDINALITY] [alias] [AS (column definitions)]`. */
export interface FunctionSource extends NodeOf<'functionSource'> {}

/** `[LATERAL] ROWS FROM (f(x) [AS (...)], ...) [WITH ORDINALITY] [alias] [AS (column definitions)]`. */
export interface RowsFrom extends NodeOf<'rowsFrom'> {}

export interface RowsFromItem extends NodeOf<'rowsFromItem'> {}

/** `XMLTABLE([XMLNAMESPACES (...),] row PASSING document COLUMNS ...)`. */
export interface XmlTable extends NodeOf<'xmlTable'> {}

/** `uri AS name`, or `DEFAULT uri` with a null name. */
export interface XmlNamespace extends NodeOf<'xmlNamespace'> {}

export interface XmlTableColumn extends NodeOf<'xmlTableColumn'> {}

/** `name FOR ORDINALITY` in XMLTABLE and JSON_TABLE. */
export interface OrdinalityColumn extends NodeOf<'ordinalityColumn'> {}

/** `[LATERAL] JSON_TABLE(context, path [AS name] [PASSING ...] COLUMNS (...) [ON ERROR])`. */
export interface JsonTable extends NodeOf<'jsonTable'> {}

/** A value column of JSON_TABLE. A `FORMAT` clause makes it a formatted column. */
export interface JsonTableValueColumn extends NodeOf<'jsonTableValueColumn'> {}

/** `name type EXISTS [PATH '...'] [ON ERROR]`. */
export interface JsonTableExistsColumn extends NodeOf<'jsonTableExistsColumn'> {}

/** `NESTED [PATH] '...' [AS name] COLUMNS (...)`. */
export interface JsonTableNestedColumns extends NodeOf<'jsonTableNestedColumns'> {}

export type JsonTableColumn = PostgresNodes[KindsOf<'jsonTableColumn'>];

/**
 * A join. `JOIN` is `inner`, `LEFT OUTER JOIN` is `left`. Parentheses around a join are dropped,
 * and an alias after them goes into `alias`.
 */
export interface Join extends NodeOf<'join'> {}

export type FromItem = PostgresNodes[KindsOf<'fromItem'>];

/** `()` in GROUP BY. */
export interface EmptyGroupingSet extends NodeOf<'emptyGroupingSet'> {}

export interface Rollup extends NodeOf<'rollup'> {}

export interface Cube extends NodeOf<'cube'> {}

export interface GroupingSets extends NodeOf<'groupingSets'> {}

export type GroupingElement = PostgresNodes[KindsOf<'groupingElement'>];

export type LockingStrength = (typeof lockingStrength)[number];

/** `FOR UPDATE [OF tables] [NOWAIT | SKIP LOCKED]` and the other strengths. */
export interface LockingClause extends NodeOf<'lockingClause'> {}

/** A column with optional subscripts or field names, as the target of an INSERT column list or an UPDATE SET item. */
export interface AssignmentTarget extends NodeOf<'assignmentTarget'> {}

/** `target = value` in SET. */
export interface Assignment extends NodeOf<'assignment'> {}

/** `(a, b) = value` in SET, also with one target in the parentheses. */
export interface MultipleAssignment extends NodeOf<'multipleAssignment'> {}

export type SetItem = PostgresNodes[KindsOf<'setItem'>];

/** `RETURNING [WITH (OLD AS o, NEW AS n)] targets`. */
export interface ReturningClause extends NodeOf<'returning'> {}

export interface ReturningAlias extends NodeOf<'returningAlias'> {}

/** An item of an index column list, as in `ON CONFLICT (...)` and `CREATE INDEX`. `(a)` is the column `a`. */
export interface IndexElement extends NodeOf<'indexElement'> {}

/** `ON CONFLICT (elements) [WHERE ...]`. */
export interface ConflictTarget extends NodeOf<'conflictTarget'> {}

/** `ON CONFLICT ON CONSTRAINT name`. */
export interface ConflictConstraint extends NodeOf<'conflictConstraint'> {}

export interface OnConflict extends NodeOf<'onConflict'> {}

export interface Insert extends NodeOf<'insert'> {}

/** `WHERE CURRENT OF cursor` in UPDATE and DELETE. */
export interface CurrentOf extends NodeOf<'currentOf'> {}

export interface Update extends NodeOf<'update'> {}

export interface Delete extends NodeOf<'delete'> {}

export interface Merge extends NodeOf<'merge'> {}

/** `WHEN [NOT] MATCHED [BY SOURCE | BY TARGET] [AND condition] THEN action`. `NOT MATCHED` is `notMatchedByTarget`. */
export interface MergeWhenClause extends NodeOf<'mergeWhenClause'> {}

export interface MergeUpdate extends NodeOf<'mergeUpdate'> {}

export interface MergeDelete extends NodeOf<'mergeDelete'> {}

export interface MergeInsert extends NodeOf<'mergeInsert'> {}

export interface MergeDoNothing extends NodeOf<'mergeDoNothing'> {}

/** The statements that can be inside a WITH query, EXPLAIN, PREPARE and similar statements. */
export type PreparableStatement = PostgresNodes[KindsOf<'preparableStatement'>];
