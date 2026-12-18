import type {
	InsertTarget,
	SharedAlias,
	SharedAssignment,
	SharedAssignmentTarget,
	SharedCommonTableExpression,
	SharedDelete,
	SharedIndexElement,
	SharedInsert,
	SharedJoin,
	SharedRelation,
	SharedSelect,
	SharedSelectTail,
	SharedSortAndLimit,
	SharedSetOperation,
	SharedSubquerySource,
	SharedTarget,
	SharedUpdate,
	SharedValues,
	SharedWithClause,
} from '../../../../../shared/ast/queries.ts';
import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { BitValueLiteral, Expression, HexadecimalLiteral, JsonBehavior, LocalVariable, SortItem, StringLiteral, TypeName, UserVariable } from './expressions.ts';
import type { MysqlNodes } from './nodes.ts';

export type { InsertTarget };

/** The words after SELECT that change how the server runs the query. `DISTINCT` and `DISTINCTROW` are `isDistinct`. */
export type SelectModifier = 'highPriority' | 'straightJoin' | 'sqlSmallResult' | 'sqlBigResult' | 'sqlBufferResult' | 'sqlNoCache' | 'sqlCalcFoundRows';

/** `FOR UPDATE`, `FOR SHARE` and `LOCK IN SHARE MODE`, which is `FOR SHARE`. */
export interface LockingClause extends NodeBase {
	readonly kind: 'lockingClause';
	readonly strength: 'update' | 'share';
	/** The tables of `OF`, or an empty list. */
	readonly tables: readonly QualifiedName[];
	readonly waitPolicy: 'wait' | 'noWait' | 'skipLocked';
}

/** One option of the FIELDS or LINES clause of `INTO OUTFILE`. `COLUMNS` is `FIELDS`. */
export interface ExportOption extends NodeBase {
	readonly kind: 'exportOption';
	readonly clause: 'fields' | 'lines';
	readonly option: 'terminatedBy' | 'enclosedBy' | 'optionallyEnclosedBy' | 'escapedBy' | 'startingBy';
	readonly value: StringLiteral | HexadecimalLiteral | BitValueLiteral;
}

/** `INTO OUTFILE 'file' [CHARACTER SET name] [FIELDS ...] [LINES ...]`. */
export interface IntoOutfile extends NodeBase {
	readonly kind: 'intoOutfile';
	readonly file: StringLiteral;
	readonly characterSet: string | null;
	/** The options in the written order. */
	readonly options: readonly ExportOption[];
}

/** `INTO DUMPFILE 'file'`. */
export interface IntoDumpfile extends NodeBase {
	readonly kind: 'intoDumpfile';
	readonly file: StringLiteral;
}

/** `INTO @a, b`. A name without `@` is a local variable of a stored program. */
export interface IntoVariables extends NodeBase {
	readonly kind: 'intoVariables';
	readonly variables: readonly (UserVariable | LocalVariable)[];
}

/** The INTO clause, after the select list or after the query. Both places mean the same. */
export type SelectInto = IntoOutfile | IntoDumpfile | IntoVariables;

/** `GROUP BY ROLLUP (...)`. `GROUP BY a WITH ROLLUP` is `hasRollup` of the select. */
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

/** `()` in GROUP BY. */
export interface EmptyGroupingSet extends NodeBase {
	readonly kind: 'emptyGroupingSet';
}

export type GroupingElement = Expression | Rollup | Cube | GroupingSets | EmptyGroupingSet;

/** The clauses after a query that MySQL has besides ORDER BY and LIMIT. */
interface QueryTail {
	readonly into: SelectInto | null;
	readonly locking: readonly LockingClause[];
}

/** `SELECT ...`. `TABLE t` is `SELECT * FROM t`. */
export interface Select extends SharedSelect<MysqlNodes>, QueryTail {
	/** The text of the optimizer hint `/*+ ... *\/` after SELECT, with its delimiters, or null. */
	readonly hint: string | null;
	/** True for `DISTINCT` and `DISTINCTROW`. `ALL` and no word are false. */
	readonly isDistinct: boolean;
	/** The modifiers in a fixed order, each once. */
	readonly modifiers: readonly SelectModifier[];
	/** True for `GROUP BY ... WITH ROLLUP`. */
	readonly hasRollup: boolean;
	readonly qualify: Expression | null;
}

/** `VALUES ROW(...), ROW(...)` and the rows of INSERT. MySQL has ORDER BY and LIMIT on VALUES. */
export interface Values extends SharedValues<MysqlNodes>, SharedSortAndLimit<MysqlNodes>, QueryTail {
	readonly with: WithClause | null;
}

/** `UNION`, `INTERSECT` and `EXCEPT`. `DISTINCTROW` is `DISTINCT`. */
export interface SetOperation extends SharedSetOperation<MysqlNodes>, SharedSelectTail<MysqlNodes>, QueryTail {}

/**
 * A query in parentheses with clauses of its own after it, such as `(SELECT ... LIMIT 2) ORDER BY a LIMIT 1`. The clauses
 * after the parentheses go into the query inside them when it has none of ORDER BY, LIMIT, INTO and locking, so this node
 * holds only a query whose clauses apply first.
 */
export interface ParenthesizedQuery extends NodeBase, SharedSelectTail<MysqlNodes>, QueryTail {
	readonly kind: 'parenthesizedQuery';
	readonly query: SelectStatement;
}

export type SelectStatement = Select | Values | SetOperation | ParenthesizedQuery;

/** An item of a select list: `expression [AS] alias`. The alias can be written as a string. */
export interface Target extends SharedTarget<MysqlNodes> {}

export interface WithClause extends SharedWithClause<MysqlNodes> {}

/** MySQL has no MATERIALIZED clause on a common table expression. */
export interface CommonTableExpression extends SharedCommonTableExpression<MysqlNodes> {}

/** `AS name` or `name` after an item of FROM, with the column list of a derived table: `(SELECT ...) AS t (a, b)`. */
export interface Alias extends SharedAlias {
	readonly columns: readonly string[];
}

/** `USE INDEX (...)`, `IGNORE INDEX (...)` and `FORCE INDEX (...)`. `KEY` is `INDEX`. */
export interface IndexHint extends NodeBase {
	readonly kind: 'indexHint';
	readonly action: 'use' | 'ignore' | 'force';
	/** The scope of `FOR JOIN`, `FOR ORDER BY` and `FOR GROUP BY`, or null for all of them. */
	readonly scope: 'join' | 'orderBy' | 'groupBy' | null;
	/** The names of the indexes in the spelling of the source. `PRIMARY` is the primary key. `USE INDEX ()` has none. */
	readonly indexes: readonly string[];
}

/** `TABLESAMPLE SYSTEM (percentage)` and `TABLESAMPLE BERNOULLI (percentage)`. */
export interface TableSample extends NodeBase {
	readonly kind: 'tableSample';
	readonly method: 'system' | 'bernoulli';
	readonly percentage: Expression;
}

/** A table or a view in FROM, or the table of a DELETE of one table. */
export interface Relation extends SharedRelation<MysqlNodes> {
	/** The partitions of `PARTITION (p1, p2)`, or an empty list. */
	readonly partitions: readonly string[];
	readonly indexHints: readonly IndexHint[];
	readonly tableSample: TableSample | null;
}

/** `[LATERAL] (SELECT ...) [AS] alias [(columns)]`. */
export interface SubquerySource extends SharedSubquerySource<MysqlNodes> {
	readonly isLateral: boolean;
}

/** `FOR ORDINALITY` of JSON_TABLE. */
export interface OrdinalityColumn extends NodeBase {
	readonly kind: 'ordinalityColumn';
	readonly name: string;
}

/** `name type [COLLATE name] PATH 'path' [... ON EMPTY] [... ON ERROR]`. */
export interface JsonTableValueColumn extends NodeBase {
	readonly kind: 'jsonTableValueColumn';
	readonly name: string;
	readonly type: TypeName;
	readonly collation: string | null;
	readonly path: StringLiteral;
	readonly onEmpty: JsonBehavior | null;
	readonly onError: JsonBehavior | null;
}

/** `name type [COLLATE name] EXISTS PATH 'path'`. */
export interface JsonTableExistsColumn extends NodeBase {
	readonly kind: 'jsonTableExistsColumn';
	readonly name: string;
	readonly type: TypeName;
	readonly collation: string | null;
	readonly path: StringLiteral;
	readonly onEmpty: JsonBehavior | null;
	readonly onError: JsonBehavior | null;
}

/** `NESTED PATH 'path' COLUMNS (...)`. */
export interface JsonTableNestedColumns extends NodeBase {
	readonly kind: 'jsonTableNestedColumns';
	readonly path: StringLiteral;
	readonly columns: readonly JsonTableColumn[];
}

export type JsonTableColumn = OrdinalityColumn | JsonTableValueColumn | JsonTableExistsColumn | JsonTableNestedColumns;

/** `JSON_TABLE(document, path COLUMNS (...)) [AS] alias`. */
export interface JsonTable extends NodeBase {
	readonly kind: 'jsonTable';
	readonly document: Expression;
	readonly path: StringLiteral;
	readonly columns: readonly JsonTableColumn[];
	readonly alias: Alias | null;
}

/**
 * A join. `JOIN`, `INNER JOIN` and `CROSS JOIN` are `inner`, `LEFT OUTER JOIN` is `left`, and `STRAIGHT_JOIN` is an inner
 * join with `isStraight`. The tree groups as the servers group it: a join without ON or USING joins the table on its
 * left, so `a JOIN b JOIN c ON x` is `(a JOIN b) JOIN c ON x`. Parentheses keep the join inside them.
 * `(a, b)` is `a JOIN b`.
 */
export interface Join extends SharedJoin<MysqlNodes> {
	readonly joinType: 'inner' | 'left' | 'right';
	/** True for `STRAIGHT_JOIN`, which reads the left table first. */
	readonly isStraight: boolean;
}

export type FromItem = Relation | SubquerySource | JsonTable | Join;

/** A column as the target of an INSERT column list or a SET item. `t.a` and `db.t.a` keep the qualifier. */
export interface AssignmentTarget extends SharedAssignmentTarget {
	/** The table, or the database and the table, before the column name. Empty for a column name alone. */
	readonly qualifier: QualifiedName;
}

/** `target = value` and `target := value` in SET and ON DUPLICATE KEY UPDATE. The value can be DEFAULT. */
export interface Assignment extends SharedAssignment<MysqlNodes> {}

export type SetItem = Assignment;

/** An item of the key of an index: a column with an optional prefix length, or `(expression)`. */
export interface IndexElement extends SharedIndexElement<MysqlNodes> {
	/** The prefix length of `a(10)`, or null. */
	readonly length: number | null;
}

/** The words after INSERT, REPLACE, UPDATE and DELETE, in a fixed order, each once. */
export type WriteModifier = 'lowPriority' | 'delayed' | 'highPriority' | 'quick' | 'ignore';

/** `AS alias [(columns)]` after the rows of INSERT: the name of the new row in ON DUPLICATE KEY UPDATE. */
export interface RowAlias extends NodeBase {
	readonly kind: 'rowAlias';
	readonly name: string;
	readonly columns: readonly string[];
}

/**
 * `INSERT` and `REPLACE`. The rows are a `values` node, a query, or the assignments of `INSERT ... SET`, which has the query
 * null. `VALUE` is `VALUES`. MySQL has no WITH before INSERT, no alias of the table and no RETURNING.
 */
export interface Insert extends SharedInsert<MysqlNodes> {
	/** True for REPLACE, which deletes an old row with the same key first. */
	readonly isReplace: boolean;
	readonly hint: string | null;
	readonly modifiers: readonly WriteModifier[];
	readonly partitions: readonly string[];
	readonly assignments: readonly SetItem[];
	readonly rowAlias: RowAlias | null;
	/** The SET items of `ON DUPLICATE KEY UPDATE`, or an empty list. */
	readonly onDuplicateKeyUpdate: readonly SetItem[];
}

/**
 * `UPDATE tables SET ...`. An UPDATE of one table has one relation in `tables`, and one of several tables has more items
 * or a join. MySQL has no FROM and no RETURNING in UPDATE.
 */
export interface Update extends SharedUpdate<MysqlNodes> {
	readonly with: WithClause | null;
	readonly hint: string | null;
	readonly modifiers: readonly WriteModifier[];
	readonly tables: readonly FromItem[];
	readonly where: Expression | null;
	readonly orderBy: readonly SortItem[];
	/** The count of `LIMIT n`. UPDATE and DELETE have no offset. */
	readonly limit: Expression | null;
}

/** A table that a DELETE of several tables deletes from: `t`, `t.*`, `db.t` or `db.t.*`. The `.*` adds nothing. */
export interface DeleteTarget extends NodeBase {
	readonly kind: 'deleteTarget';
	readonly name: QualifiedName;
}

/**
 * `DELETE`. A DELETE of one table has no targets and one relation in `from`, with its alias and partitions.
 * `DELETE t1, t2 FROM tables` and `DELETE FROM t1, t2 USING tables` are one form, with the targets and the tables.
 */
export interface Delete extends SharedDelete<MysqlNodes> {
	readonly with: WithClause | null;
	readonly hint: string | null;
	readonly modifiers: readonly WriteModifier[];
	readonly targets: readonly DeleteTarget[];
	readonly from: readonly FromItem[];
	readonly where: Expression | null;
	readonly orderBy: readonly SortItem[];
	/** The count of `LIMIT n`. UPDATE and DELETE have no offset. */
	readonly limit: Expression | null;
}

/** The statements of a WITH query. */
export type PreparableStatement = SelectStatement;
