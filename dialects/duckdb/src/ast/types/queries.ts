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
	SharedWithClause,
} from '../../../../../shared/ast/queries.ts';
import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { Expression, FunctionCall, SortItem, Type } from './expressions.ts';
import type { DuckdbNodes } from './nodes.ts';
import type { Copy } from './utility.ts';

export type { InsertTarget };

/** `FOR UPDATE`, `FOR SHARE` and the other locking clauses, which only the legacy parser reads. */
export interface LockingClause extends NodeBase {
	readonly kind: 'lockingClause';
	readonly strength: 'update' | 'noKeyUpdate' | 'share' | 'keyShare';
	readonly tables: readonly QualifiedName[];
	readonly waitPolicy: 'noWait' | 'skipLocked' | null;
}

/**
 * The clauses after the body of a query. `LIMIT n`, `FETCH FIRST n ROWS ONLY` and `OFFSET n ROWS` are one form, and
 * `LIMIT a, b` is `LIMIT b OFFSET a`. ORDER BY ALL orders by `COLUMNS(*)`, as DuckDB reads it.
 */
export interface QueryTail {
	readonly with: WithClause | null;
	readonly orderBy: readonly SortItem[];
	readonly limit: Expression | null;
	/** True for `LIMIT 10%` and `LIMIT 10 PERCENT`. */
	readonly isLimitPercent: boolean;
	readonly offset: Expression | null;
	readonly locking: readonly LockingClause[];
}

/** `TABLESAMPLE` of a table and `USING SAMPLE` of a select. */
export interface Sample extends NodeBase {
	readonly kind: 'sample';
	/** The method, such as `reservoir` or `bernoulli`, or null when the text names none. */
	readonly method: string | null;
	readonly size: Expression;
	/** `percent` for `%` and `PERCENT`, `rows` for `ROWS`, and null for a number alone, which DuckDB reads by its value. */
	readonly unit: 'percent' | 'rows' | null;
	readonly seed: Expression | null;
}

/** `SELECT INTO name`, which only the legacy parser reads. */
export interface Into extends NodeBase {
	readonly kind: 'into';
	readonly name: QualifiedName;
	readonly isTemporary: boolean;
	readonly isUnlogged: boolean;
}

/**
 * `SELECT ...` and `FROM ... [SELECT ...]`. `FROM t` alone and `TABLE t` select `*`. The PIVOT and UNPIVOT statements and
 * SHOW, DESCRIBE and SUMMARIZE select `*` from a `pivot`, `unpivot` or `showSource`, as DuckDB reads them.
 */
export interface Select extends SharedSelect<DuckdbNodes>, QueryTail {
	readonly isDistinct: boolean;
	/** The expressions of `DISTINCT ON (...)`. */
	readonly distinctOn: readonly Expression[];
	readonly into: Into | null;
	/** True for `GROUP BY ALL`, which groups by every target without an aggregate. `GROUP BY *` and `GROUP BY t.*` are GROUP BY ALL. */
	readonly isGroupByAll: boolean;
	readonly qualify: Expression | null;
	readonly sample: Sample | null;
}

/** `VALUES (...), (...)`. A trailing comma adds nothing. */
export interface Values extends SharedValues<DuckdbNodes>, QueryTail {}

/** `UNION`, `INTERSECT` and `EXCEPT`. */
export interface SetOperation extends SharedSetOperation<DuckdbNodes>, QueryTail {
	/** True for `UNION BY NAME`, which matches the columns by their names. */
	readonly isByName: boolean;
}

export type SelectStatement = Select | Values | SetOperation;

/** An item of a select list or a RETURNING list. `name: expression` is `expression AS name`. */
export interface Target extends SharedTarget<DuckdbNodes> {}

export interface WithClause extends SharedWithClause<DuckdbNodes> {}

export interface CommonTableExpression extends SharedCommonTableExpression<DuckdbNodes> {
	readonly materialized: 'materialized' | 'notMaterialized' | null;
	/** The key of `USING KEY (...)` of a recursive query. */
	readonly usingKey: readonly Target[];
}

/** `AS name (columns)` or `name (columns)` after an item of FROM. `name: item` is `item AS name`. */
export interface Alias extends SharedAlias {
	readonly columns: readonly string[];
}

/** `AT (TIMESTAMP => x)` and `AT (VERSION => x)`: the state of the table at a time or a version. */
export interface AtClause extends NodeBase {
	readonly kind: 'atClause';
	readonly unit: 'timestamp' | 'version';
	readonly value: Expression;
}

/**
 * A table, a view, or a replacement scan in FROM. A name in quotes, such as `'data.csv'`, is the name, which DuckDB reads
 * as a file when no table has it. `ONLY` and `t *` add nothing.
 */
export interface Relation extends SharedRelation<DuckdbNodes> {
	readonly at: AtClause | null;
	readonly sample: Sample | null;
}

/** `(SELECT ...) [alias]`. `VALUES (...) alias` in FROM is `(VALUES (...)) alias`. */
export interface SubquerySource extends SharedSubquerySource<DuckdbNodes> {
	readonly isLateral: boolean;
	readonly sample: Sample | null;
}

/** `name type` in the column definitions of a table function. */
export interface ColumnDefinitionItem extends NodeBase {
	readonly kind: 'columnDefinitionItem';
	readonly name: string;
	readonly type: Type;
	readonly collation: QualifiedName | null;
}

/** A table function in FROM, such as `read_csv('x.csv')` or `range(10)`. `ROWS FROM (...)` has several calls. */
export interface FunctionSource extends SharedFunctionSource<DuckdbNodes> {
	readonly isLateral: boolean;
	readonly hasOrdinality: boolean;
	/** The other calls of `ROWS FROM (f(), g())` after the first one. */
	readonly otherFunctions: readonly FunctionCall[];
	/** The column definitions of `AS (a int)` or `alias (a int)`. */
	readonly columnDefinitions: readonly ColumnDefinitionItem[];
	readonly sample: Sample | null;
}

/** The `NEAREST` clause of a join: the rows of the right side nearest to each row of the left side. */
export interface Nearest extends NodeBase {
	readonly kind: 'nearest';
	readonly method: 'approx' | 'exact' | null;
	readonly count: Expression | null;
	readonly measure: 'distance' | 'similarity';
	readonly expression: Expression;
}

/**
 * A join. A comma in FROM separates items of the list, which do not see each other. `CROSS JOIN` and `POSITIONAL JOIN`
 * have no condition. `JOIN BY (TYPE SEMI)` is `SEMI JOIN`. Parentheses around a join keep their alias.
 */
export interface Join extends SharedJoin<DuckdbNodes> {
	/** `mark`, `single`, `rightSemi` and `rightAnti` come only from `JOIN BY (TYPE ...)`, which names the joins of the planner. */
	readonly joinType: 'inner' | 'left' | 'right' | 'full' | 'semi' | 'anti' | 'cross' | 'positional' | 'mark' | 'single' | 'rightSemi' | 'rightAnti';
	/** True for `ASOF JOIN`, which joins each row with the nearest row of an inequality. */
	readonly isAsof: boolean;
	readonly nearest: Nearest | null;
	readonly alias: Alias | null;
}

/**
 * A column of PIVOT with its values: `FOR column IN (values)` in FROM, and `column [IN (values)]` after ON of the
 * statement. Without IN, DuckDB reads the values from the data. `IN name` takes the values of an enum type.
 */
export interface PivotValue extends NodeBase {
	readonly kind: 'pivotValue';
	readonly columns: readonly Expression[];
	readonly values: readonly Target[];
	readonly enumName: string | null;
	/** The query of `IN (SELECT ...)`, or null. */
	readonly query: SelectStatement | null;
}

/**
 * `source PIVOT (aggregates FOR values GROUP BY names) alias` and the statement `PIVOT source ON values USING aggregates
 * GROUP BY names`. `PIVOT_WIDER` is `PIVOT`.
 */
export interface Pivot extends NodeBase {
	readonly kind: 'pivot';
	readonly source: FromItem;
	readonly aggregates: readonly Target[];
	readonly values: readonly PivotValue[];
	readonly groupBy: readonly string[];
	readonly alias: Alias | null;
}

/** A value of `UNPIVOT (... FOR name IN (columns))`. */
export interface UnpivotValue extends NodeBase {
	readonly kind: 'unpivotValue';
	readonly names: readonly string[];
	readonly columns: readonly Target[];
}

/**
 * `source UNPIVOT [INCLUDE NULLS] (values FOR ...) alias` and the statement `UNPIVOT source ON columns INTO NAME name VALUE
 * values`. `PIVOT_LONGER` is `UNPIVOT`, and `VALUES` is `VALUE`. Without INTO, the names are `name` and `value`.
 */
export interface Unpivot extends NodeBase {
	readonly kind: 'unpivot';
	readonly source: FromItem;
	/** True for `INCLUDE NULLS`. `EXCLUDE NULLS` is the default. */
	readonly isIncludeNulls: boolean;
	readonly valueColumns: readonly string[];
	readonly values: readonly UnpivotValue[];
	readonly alias: Alias | null;
}

/** SHOW, DESCRIBE and SUMMARIZE as an item of FROM. `DESC` is DESCRIBE. */
export interface ShowSource extends NodeBase {
	readonly kind: 'showSource';
	readonly command: 'show' | 'describe' | 'summarize';
	readonly object:
		| 'query'
		| 'relation'
		| 'tablesFrom'
		| 'timeZone'
		| 'transactionIsolationLevel'
		| 'all'
		| 'allTables'
		| 'externalResources'
		| 'allExternalResources'
		| 'externalResourceTypes';
	/** The name of `SHOW name` and of `SHOW TABLES FROM name`, or null. `SHOW TABLES` has the name `tables`. */
	readonly name: QualifiedName | null;
	readonly query: SelectStatement | null;
	/** The type of `WITH TYPE type` of the external resources, or null. */
	readonly resourceType: string | null;
}

export type FromItem = Relation | SubquerySource | FunctionSource | Join | Pivot | Unpivot | ShowSource;

/** A column as the target of an INSERT column list or an UPDATE SET item, with the fields of `a.b.c`. */
export interface AssignmentTarget extends SharedAssignmentTarget {
	readonly fields: readonly string[];
}

export interface Assignment extends SharedAssignment<DuckdbNodes> {}

export interface MultipleAssignment extends SharedMultipleAssignment<DuckdbNodes> {}

export type SetItem = Assignment | MultipleAssignment;

export interface ReturningClause extends SharedReturningClause<DuckdbNodes> {}

/** An item of an index column list, as in CREATE INDEX and `ON CONFLICT (...)`. */
export interface IndexElement extends SharedIndexElement<DuckdbNodes> {
	readonly collation: QualifiedName | null;
	readonly operatorClass: QualifiedName | null;
	readonly nulls: 'first' | 'last' | null;
}

export interface ConflictTarget extends SharedConflictTarget<DuckdbNodes> {}

/** `ON CONFLICT [target] DO NOTHING` and `ON CONFLICT [target] DO UPDATE SET ... [WHERE ...]`. */
export interface OnConflict extends SharedOnConflict<DuckdbNodes> {
	readonly target: ConflictTarget | null;
	/** The constraint of `ON CONFLICT ON CONSTRAINT name`, or null. */
	readonly constraint: string | null;
	readonly action: 'nothing' | 'update';
}

/** `INSERT`, `INSERT OR REPLACE` and `INSERT OR IGNORE`. */
export interface Insert extends SharedInsert<DuckdbNodes> {
	readonly with: WithClause | null;
	readonly alias: string | null;
	readonly orAction: 'replace' | 'ignore' | null;
	/** `BY NAME` matches the columns by their names, and `BY POSITION` and no clause by their order. */
	readonly isByName: boolean;
	readonly overriding: 'user' | 'system' | null;
	readonly onConflict: OnConflict | null;
	readonly returning: ReturningClause | null;
}

export interface Update extends SharedUpdate<DuckdbNodes> {
	readonly with: WithClause | null;
	readonly table: Relation;
	readonly from: readonly FromItem[];
	readonly where: Expression | null;
	readonly returning: ReturningClause | null;
}

export interface Delete extends SharedDelete<DuckdbNodes> {
	readonly with: WithClause | null;
	readonly table: Relation;
	readonly using: readonly FromItem[];
	readonly where: Expression | null;
	readonly returning: ReturningClause | null;
}

/** `TRUNCATE [TABLE] name`. An alias after the name adds nothing. */
export interface Truncate extends NodeBase {
	readonly kind: 'truncate';
	readonly table: QualifiedName;
}

/** `UPDATE SET ...`, `UPDATE SET *` and `UPDATE [BY NAME]` of MERGE. */
export interface MergeUpdate extends NodeBase {
	readonly kind: 'mergeUpdate';
	readonly assignments: readonly SetItem[];
	/** True for `UPDATE SET *` and `UPDATE` without SET, which set every column from the source. */
	readonly isAllColumns: boolean;
	readonly isByName: boolean;
}

/** `INSERT [(columns)] VALUES (...)`, `INSERT [BY NAME] [*]` and `INSERT DEFAULT VALUES` of MERGE. */
export interface MergeInsert extends NodeBase {
	readonly kind: 'mergeInsert';
	readonly columns: readonly AssignmentTarget[];
	/** The values, or null for the columns of the source and for `DEFAULT VALUES`. */
	readonly values: readonly Expression[] | null;
	readonly isDefaultValues: boolean;
	readonly isByName: boolean;
}

/** `DELETE`, `DO NOTHING` and `ERROR [message]` of MERGE. */
export interface MergeOtherAction extends NodeBase {
	readonly kind: 'mergeOtherAction';
	readonly action: 'delete' | 'doNothing' | 'error';
	/** The message of ERROR, or null. */
	readonly message: Expression | null;
}

export type MergeAction = MergeUpdate | MergeInsert | MergeOtherAction;

/** `WHEN [NOT] MATCHED [BY SOURCE | BY TARGET] [AND condition] THEN action`. `NOT MATCHED` is `notMatchedByTarget`. */
export interface MergeWhenClause extends NodeBase {
	readonly kind: 'mergeWhenClause';
	readonly match: 'matched' | 'notMatchedByTarget' | 'notMatchedBySource';
	readonly condition: Expression | null;
	readonly action: MergeAction;
}

/** `MERGE INTO target USING source ON condition WHEN ...`. */
export interface Merge extends NodeBase {
	readonly kind: 'merge';
	readonly with: WithClause | null;
	readonly target: Relation;
	readonly source: FromItem;
	readonly on: Expression | null;
	readonly using: readonly string[];
	readonly whenClauses: readonly MergeWhenClause[];
	readonly returning: ReturningClause | null;
}

/** The statements of a WITH query. DuckDB runs a COPY of a WITH query, also when no query reads it. */
export type PreparableStatement = SelectStatement | Insert | Update | Delete | Merge | Copy;

/** `()` in GROUP BY, and `ROLLUP ()` and `CUBE ()`, which DuckDB reads as the empty grouping set. */
export interface EmptyGroupingSet extends NodeBase {
	readonly kind: 'emptyGroupingSet';
}

export interface Rollup extends NodeBase {
	readonly kind: 'rollup';
	readonly items: readonly Expression[];
}

export interface Cube extends NodeBase {
	readonly kind: 'cube';
	readonly items: readonly Expression[];
}

export interface GroupingSets extends NodeBase {
	readonly kind: 'groupingSets';
	readonly items: readonly GroupingElement[];
}

export type GroupingElement = Expression | EmptyGroupingSet | Rollup | Cube | GroupingSets;
