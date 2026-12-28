export type { InsertTarget } from '../../../../../shared/ast/queries.ts';
import type { KindsOf, NodeOf, selectModifier, writeModifier } from '../schema.ts';
import type { MysqlNodes } from './nodes.ts';

/** The words after SELECT that change how the server runs the query. `DISTINCT` and `DISTINCTROW` are `isDistinct`. */
export type SelectModifier = (typeof selectModifier)[number];

/** `FOR UPDATE`, `FOR SHARE` and `LOCK IN SHARE MODE`, which is `FOR SHARE`. */
export interface LockingClause extends NodeOf<'lockingClause'> {}

/** One option of the FIELDS or LINES clause of `INTO OUTFILE`. `COLUMNS` is `FIELDS`. */
export interface ExportOption extends NodeOf<'exportOption'> {}

/** `INTO OUTFILE 'file' [CHARACTER SET name] [FIELDS ...] [LINES ...]`. */
export interface IntoOutfile extends NodeOf<'intoOutfile'> {}

/** `INTO DUMPFILE 'file'`. */
export interface IntoDumpfile extends NodeOf<'intoDumpfile'> {}

/** `INTO */
export interface IntoVariables extends NodeOf<'intoVariables'> {}

/** The INTO clause, after the select list or after the query. Both places mean the same. */
export type SelectInto = MysqlNodes[KindsOf<'selectInto'>];

/** `GROUP BY ROLLUP (...)`. `GROUP BY a WITH ROLLUP` is `hasRollup` of the select. */
export interface Rollup extends NodeOf<'rollup'> {}

export interface Cube extends NodeOf<'cube'> {}

export interface GroupingSets extends NodeOf<'groupingSets'> {}

/** `()` in GROUP BY. */
export interface EmptyGroupingSet extends NodeOf<'emptyGroupingSet'> {}

export type GroupingElement = MysqlNodes[KindsOf<'groupingElement'>];

/** `SELECT ...`. `TABLE t` is `SELECT * FROM t`. */
export interface Select extends NodeOf<'select'> {}

/** `VALUES ROW(...), ROW(...)` and the rows of INSERT. MySQL has ORDER BY and LIMIT on VALUES. */
export interface Values extends NodeOf<'values'> {}

/** `UNION`, `INTERSECT` and `EXCEPT`. `DISTINCTROW` is `DISTINCT`. */
export interface SetOperation extends NodeOf<'setOperation'> {}

/**
 * A query in parentheses with clauses of its own after it, such as `(SELECT ... LIMIT 2) ORDER BY a LIMIT 1`. The clauses
 * after the parentheses go into the query inside them when it has none of ORDER BY, LIMIT, INTO and locking, so this node
 * holds only a query whose clauses apply first.
 */
export interface ParenthesizedQuery extends NodeOf<'parenthesizedQuery'> {}

export type SelectStatement = MysqlNodes[KindsOf<'selectStatement'>];

/** An item of a select list: `expression [AS] alias`. The alias can be written as a string. */
export interface Target extends NodeOf<'target'> {}

export interface WithClause extends NodeOf<'with'> {}

/** MySQL has no MATERIALIZED clause on a common table expression. */
export interface CommonTableExpression extends NodeOf<'commonTableExpression'> {}

/** `AS name` or `name` after an item of FROM, with the column list of a derived table: `(SELECT ...) AS t (a, b)`. */
export interface Alias extends NodeOf<'alias'> {}

/** `USE INDEX (...)`, `IGNORE INDEX (...)` and `FORCE INDEX (...)`. `KEY` is `INDEX`. */
export interface IndexHint extends NodeOf<'indexHint'> {}

/** `TABLESAMPLE SYSTEM (percentage)` and `TABLESAMPLE BERNOULLI (percentage)`. */
export interface TableSample extends NodeOf<'tableSample'> {}

/** A table or a view in FROM, or the table of a DELETE of one table. */
export interface Relation extends NodeOf<'relation'> {}

/** `[LATERAL] (SELECT ...) [AS] alias [(columns)]`. */
export interface SubquerySource extends NodeOf<'subquerySource'> {}

/** `FOR ORDINALITY` of JSON_TABLE. */
export interface OrdinalityColumn extends NodeOf<'ordinalityColumn'> {}

/** `name type [COLLATE name] PATH 'path' [... ON EMPTY] [... ON ERROR]`. */
export interface JsonTableValueColumn extends NodeOf<'jsonTableValueColumn'> {}

/** `name type [COLLATE name] EXISTS PATH 'path'`. */
export interface JsonTableExistsColumn extends NodeOf<'jsonTableExistsColumn'> {}

/** `NESTED PATH 'path' COLUMNS (...)`. */
export interface JsonTableNestedColumns extends NodeOf<'jsonTableNestedColumns'> {}

export type JsonTableColumn = MysqlNodes[KindsOf<'jsonTableColumn'>];

/** `JSON_TABLE(document, path COLUMNS (...)) [AS] alias`. */
export interface JsonTable extends NodeOf<'jsonTable'> {}

/**
 * A join. `JOIN`, `INNER JOIN` and `CROSS JOIN` are `inner`, `LEFT OUTER JOIN` is `left`, and `STRAIGHT_JOIN` is an inner
 * join with `isStraight`. The tree groups as the servers group it: a join without ON or USING joins the table on its
 * left, so `a JOIN b JOIN c ON x` is `(a JOIN b) JOIN c ON x`. Parentheses keep the join inside them.
 * `(a, b)` is `a JOIN b`.
 */
export interface Join extends NodeOf<'join'> {}

export type FromItem = MysqlNodes[KindsOf<'fromItem'>];

/** A column as the target of an INSERT column list or a SET item. `t.a` and `db.t.a` keep the qualifier. */
export interface AssignmentTarget extends NodeOf<'assignmentTarget'> {}

/** `target = value` and `target := value` in SET and ON DUPLICATE KEY UPDATE. The value can be DEFAULT. */
export interface Assignment extends NodeOf<'assignment'> {}

export type SetItem = MysqlNodes['assignment'];

/** An item of the key of an index: a column with an optional prefix length, or `(expression)`. */
export interface IndexElement extends NodeOf<'indexElement'> {}

/** The words after INSERT, REPLACE, UPDATE and DELETE, in a fixed order, each once. */
export type WriteModifier = (typeof writeModifier)[number];

/** `AS alias [(columns)]` after the rows of INSERT: the name of the new row in ON DUPLICATE KEY UPDATE. */
export interface RowAlias extends NodeOf<'rowAlias'> {}

/**
 * `INSERT` and `REPLACE`. The rows are a `values` node, a query, or the assignments of `INSERT ... SET`, which has the query
 * null. `VALUE` is `VALUES`. MySQL has no WITH before INSERT, no alias of the table and no RETURNING.
 */
export interface Insert extends NodeOf<'insert'> {}

/**
 * `UPDATE tables SET ...`. An UPDATE of one table has one relation in `tables`, and one of several tables has more items
 * or a join. MySQL has no FROM and no RETURNING in UPDATE.
 */
export interface Update extends NodeOf<'update'> {}

/** A table that a DELETE of several tables deletes from: `t`, `t.*`, `db.t` or `db.t.*`. The `.*` adds nothing. */
export interface DeleteTarget extends NodeOf<'deleteTarget'> {}

/**
 * `DELETE`. A DELETE of one table has no targets and one relation in `from`, with its alias and partitions.
 * `DELETE t1, t2 FROM tables` and `DELETE FROM t1, t2 USING tables` are one form, with the targets and the tables.
 */
export interface Delete extends NodeOf<'delete'> {}

/** The statements of a WITH query. */
export type PreparableStatement = MysqlNodes[KindsOf<'preparableStatement'>];
