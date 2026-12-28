export type { InsertTarget } from '../../../../../shared/ast/queries.ts';
import type { FieldsOf, KindsOf, NodeOf, queryTail } from '../schema.ts';
import type { DuckdbNodes } from './nodes.ts';

/** `FOR UPDATE`, `FOR SHARE` and the other locking clauses, which only the legacy parser reads. */
export interface LockingClause extends NodeOf<'lockingClause'> {}

/**
 * The clauses after the body of a query. `LIMIT n`, `FETCH FIRST n ROWS ONLY` and `OFFSET n ROWS` are one form, and
 * `LIMIT a, b` is `LIMIT b OFFSET a`. ORDER BY ALL orders by `COLUMNS(*)`, as DuckDB reads it.
 */
export interface QueryTail extends FieldsOf<typeof queryTail> {}

/** `TABLESAMPLE` of a table and `USING SAMPLE` of a select. */
export interface Sample extends NodeOf<'sample'> {}

/** `SELECT INTO name`, which only the legacy parser reads. */
export interface Into extends NodeOf<'into'> {}

/**
 * `SELECT ...` and `FROM ... [SELECT ...]`. `FROM t` alone and `TABLE t` select `*`. The PIVOT and UNPIVOT statements and
 * SHOW, DESCRIBE and SUMMARIZE select `*` from a `pivot`, `unpivot` or `showSource`, as DuckDB reads them.
 */
export interface Select extends NodeOf<'select'> {}

/** `VALUES (...), (...)`. A trailing comma adds nothing. */
export interface Values extends NodeOf<'values'> {}

/** `UNION`, `INTERSECT` and `EXCEPT`. */
export interface SetOperation extends NodeOf<'setOperation'> {}

export type SelectStatement = DuckdbNodes[KindsOf<'selectStatement'>];

/** An item of a select list or a RETURNING list. `name: expression` is `expression AS name`. */
export interface Target extends NodeOf<'target'> {}

export interface WithClause extends NodeOf<'with'> {}

export interface CommonTableExpression extends NodeOf<'commonTableExpression'> {}

/** `AS name (columns)` or `name (columns)` after an item of FROM. `name: item` is `item AS name`. */
export interface Alias extends NodeOf<'alias'> {}

/** `AT (TIMESTAMP => x)` and `AT (VERSION => x)`: the state of the table at a time or a version. */
export interface AtClause extends NodeOf<'atClause'> {}

/**
 * A table, a view, or a replacement scan in FROM. A name in quotes, such as `'data.csv'`, is the name, which DuckDB reads
 * as a file when no table has it. `ONLY` and `t *` add nothing.
 */
export interface Relation extends NodeOf<'relation'> {}

/** `(SELECT ...) [alias]`. `VALUES (...) alias` in FROM is `(VALUES (...)) alias`. */
export interface SubquerySource extends NodeOf<'subquerySource'> {}

/** `name type` in the column definitions of a table function. */
export interface ColumnDefinitionItem extends NodeOf<'columnDefinitionItem'> {}

/** A table function in FROM, such as `read_csv('x.csv')` or `range(10)`. `ROWS FROM (...)` has several calls. */
export interface FunctionSource extends NodeOf<'functionSource'> {}

/** The `NEAREST` clause of a join: the rows of the right side nearest to each row of the left side. */
export interface Nearest extends NodeOf<'nearest'> {}

/**
 * A join. A comma in FROM separates items of the list, which do not see each other. `CROSS JOIN` and `POSITIONAL JOIN`
 * have no condition. `JOIN BY (TYPE SEMI)` is `SEMI JOIN`. Parentheses around a join keep their alias.
 */
export interface Join extends NodeOf<'join'> {}

/**
 * A column of PIVOT with its values: `FOR column IN (values)` in FROM, and `column [IN (values)]` after ON of the
 * statement. Without IN, DuckDB reads the values from the data. `IN name` takes the values of an enum type.
 */
export interface PivotValue extends NodeOf<'pivotValue'> {}

/**
 * `source PIVOT (aggregates FOR values GROUP BY names) alias` and the statement `PIVOT source ON values USING aggregates
 * GROUP BY names`. `PIVOT_WIDER` is `PIVOT`.
 */
export interface Pivot extends NodeOf<'pivot'> {}

/** A value of `UNPIVOT (... FOR name IN (columns))`. */
export interface UnpivotValue extends NodeOf<'unpivotValue'> {}

/**
 * `source UNPIVOT [INCLUDE NULLS] (values FOR ...) alias` and the statement `UNPIVOT source ON columns INTO NAME name VALUE
 * values`. `PIVOT_LONGER` is `UNPIVOT`, and `VALUES` is `VALUE`. Without INTO, the names are `name` and `value`.
 */
export interface Unpivot extends NodeOf<'unpivot'> {}

/** SHOW, DESCRIBE and SUMMARIZE as an item of FROM. `DESC` is DESCRIBE. */
export interface ShowSource extends NodeOf<'showSource'> {}

export type FromItem = DuckdbNodes[KindsOf<'fromItem'>];

/** A column as the target of an INSERT column list or an UPDATE SET item, with the fields of `a.b.c`. */
export interface AssignmentTarget extends NodeOf<'assignmentTarget'> {}

export interface Assignment extends NodeOf<'assignment'> {}

export interface MultipleAssignment extends NodeOf<'multipleAssignment'> {}

export type SetItem = DuckdbNodes[KindsOf<'setItem'>];

export interface ReturningClause extends NodeOf<'returning'> {}

/** An item of an index column list, as in CREATE INDEX and `ON CONFLICT (...)`. */
export interface IndexElement extends NodeOf<'indexElement'> {}

export interface ConflictTarget extends NodeOf<'conflictTarget'> {}

/** `ON CONFLICT [target] DO NOTHING` and `ON CONFLICT [target] DO UPDATE SET ... [WHERE ...]`. */
export interface OnConflict extends NodeOf<'onConflict'> {}

/** `INSERT`, `INSERT OR REPLACE` and `INSERT OR IGNORE`. */
export interface Insert extends NodeOf<'insert'> {}

export interface Update extends NodeOf<'update'> {}

export interface Delete extends NodeOf<'delete'> {}

/** `TRUNCATE [TABLE] name`. An alias after the name adds nothing. */
export interface Truncate extends NodeOf<'truncate'> {}

/** `UPDATE SET ...`, `UPDATE SET *` and `UPDATE [BY NAME]` of MERGE. */
export interface MergeUpdate extends NodeOf<'mergeUpdate'> {}

/** `INSERT [(columns)] VALUES (...)`, `INSERT [BY NAME] [*]` and `INSERT DEFAULT VALUES` of MERGE. */
export interface MergeInsert extends NodeOf<'mergeInsert'> {}

/** `DELETE`, `DO NOTHING` and `ERROR [message]` of MERGE. */
export interface MergeOtherAction extends NodeOf<'mergeOtherAction'> {}

export type MergeAction = DuckdbNodes[KindsOf<'mergeAction'>];

/** `WHEN [NOT] MATCHED [BY SOURCE | BY TARGET] [AND condition] THEN action`. `NOT MATCHED` is `notMatchedByTarget`. */
export interface MergeWhenClause extends NodeOf<'mergeWhenClause'> {}

/** `MERGE INTO target USING source ON condition WHEN ...`. */
export interface Merge extends NodeOf<'merge'> {}

/** The statements of a WITH query. DuckDB runs a COPY of a WITH query, also when no query reads it. */
export type PreparableStatement = DuckdbNodes[KindsOf<'preparableStatement'>];

/** `()` in GROUP BY, and `ROLLUP ()` and `CUBE ()`, which DuckDB reads as the empty grouping set. */
export interface EmptyGroupingSet extends NodeOf<'emptyGroupingSet'> {}

export interface Rollup extends NodeOf<'rollup'> {}

export interface Cube extends NodeOf<'cube'> {}

export interface GroupingSets extends NodeOf<'groupingSets'> {}

export type GroupingElement = DuckdbNodes[KindsOf<'groupingElement'>];
