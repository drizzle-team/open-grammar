import type {
	InsertTarget,
	SharedAlias,
	SharedAssignment,
	SharedAssignmentTarget,
	SharedCommonTableExpression,
	SharedDelete,
	SharedFunctionSource,
	SharedInsert,
	SharedJoin,
	SharedRelation,
	SharedSelect,
	SharedSetOperation,
	SharedSubquerySource,
	SharedTarget,
	SharedUpdate,
	SharedValues,
	SharedWithClause,
} from '../../../../../shared/ast/queries.ts';
import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { Expression, FunctionCall, SortItem } from './expressions.ts';
import type { ClickhouseNodes } from './nodes.ts';
import type { Partition } from './tables.ts';

export type { InsertTarget };

/**
 * A SELECT. A query that starts with FROM, such as `FROM t SELECT a`, and a query of the setting implicit_select without
 * SELECT, such as `1 + 2`, are SELECT too.
 */
export interface Select extends SharedSelect<ClickhouseNodes> {
	readonly isDistinct: boolean;
	/** The expressions of DISTINCT ON (...). */
	readonly distinctOn: readonly Expression[];
	readonly top: Top | null;
	readonly prewhere: Expression | null;
	/** True for GROUP BY ALL, which groups by every column of the select list without an aggregate. */
	readonly isGroupByAll: boolean;
	/** WITH ROLLUP, WITH CUBE and WITH TOTALS after GROUP BY, in the written order. */
	readonly groupByModifiers: readonly ('rollup' | 'cube' | 'totals')[];
	readonly qualify: Expression | null;
	/** ORDER BY ALL, which sorts by every column of the select list. The list of `orderBy` is then empty. */
	readonly orderByAll: SortAll | null;
	/** True for SHUFFLE, which gives the rows in a random order. */
	readonly isShuffled: boolean;
	/** INTERPOLATE after ORDER BY, with its items, or null without the clause. */
	readonly interpolate: readonly InterpolateItem[] | null;
	readonly limitBy: LimitBy | null;
	/** True for WITH TIES after LIMIT or FETCH. */
	readonly hasTies: boolean;
	/** LIMIT AFTER and LIMIT UNTIL of a range of rows. */
	readonly limitRange: LimitRange | null;
	readonly settings: readonly Setting[];
	/** The operators of the pipe syntax after the query, such as `|> WHERE x`. */
	readonly pipeSteps: readonly PipeStep[];
}

/** `TOP n [WITH TIES]`. */
export interface Top extends NodeBase {
	readonly kind: 'top';
	readonly count: Expression;
	readonly hasTies: boolean;
}

/** `ORDER BY ALL [ASC | DESC] [NULLS FIRST | LAST]`. */
export interface SortAll extends NodeBase {
	readonly kind: 'sortAll';
	readonly direction: 'asc' | 'desc' | null;
	readonly nulls: 'first' | 'last' | null;
}

/** `column [AS expr]` in INTERPOLATE. */
export interface InterpolateItem extends NodeBase {
	readonly kind: 'interpolateItem';
	readonly column: string;
	readonly expression: Expression | null;
}

/** `LIMIT n [OFFSET m] BY expr, ...`, the first rows of each group of the expressions. `LIMIT m, n BY` has the offset m. */
export interface LimitBy extends NodeBase {
	readonly kind: 'limitBy';
	readonly limit: Expression;
	readonly offset: Expression | null;
	readonly expressions: readonly Expression[];
	/** True for `LIMIT n BY ALL`, which groups by every column of the select list. */
	readonly isByAll: boolean;
}

/** `LIMIT [n] AFTER cond [ALL] [UNTIL cond]` and `LIMIT [n] UNTIL cond`: the rows after a row that matches, up to a row that matches. */
export interface LimitRange extends NodeBase {
	readonly kind: 'limitRange';
	readonly after: Expression | null;
	readonly isAfterAll: boolean;
	readonly until: Expression | null;
}

/**
 * UNION, EXCEPT and INTERSECT. A missing quantifier and DISTINCT give `isAll: false`. Without a quantifier, the setting
 * union_default_mode (and except_default_mode, intersect_default_mode) decides, so `isDistinct` tells a written DISTINCT.
 * ORDER BY and LIMIT after the last query belong to that query, as ClickHouse reads them.
 */
export interface SetOperation extends SharedSetOperation<ClickhouseNodes> {
	readonly isDistinct: boolean;
}

export interface Target extends SharedTarget<ClickhouseNodes> {}

/** WITH: the common table expressions, and the named expressions, such as `WITH 1 AS x SELECT x`. */
export interface WithClause extends SharedWithClause<ClickhouseNodes> {
	readonly expressions: readonly WithExpression[];
}

/** `name [(columns)] AS [MATERIALIZED] (query)`. */
export interface CommonTableExpression extends SharedCommonTableExpression<ClickhouseNodes> {
	readonly isMaterialized: boolean;
}

/** `expr AS name` in WITH: a name for an expression, which the query can use as a column, or an expression without a name. */
export interface WithExpression extends NodeBase {
	readonly kind: 'withExpression';
	readonly expression: Expression;
	readonly alias: string | null;
}

/** `[AS] name [(columns)]` after a table. */
export interface Alias extends SharedAlias {
	readonly columns: readonly string[];
}

/** `SAMPLE ratio [OFFSET ratio]`. A ratio is a number or `a/b`. */
export interface SampleClause extends NodeBase {
	readonly kind: 'sampleClause';
	readonly ratio: SampleRatio;
	readonly offset: SampleRatio | null;
}

export interface SampleRatio extends NodeBase {
	readonly kind: 'sampleRatio';
	/** The number as written, which can be a fraction or a count of rows. */
	readonly numerator: string;
	readonly denominator: string | null;
}

/** `STREAM [options]`: the rows that arrive in the table after the query starts. */
export interface StreamClause extends NodeBase {
	readonly kind: 'streamClause';
	readonly isBounded: boolean;
	readonly isUnordered: boolean;
	readonly cursor: MapLiteral | null;
	readonly watermark: Watermark | null;
}

/** `WATERMARK FOR column AS expr`. */
export interface Watermark extends NodeBase {
	readonly kind: 'watermark';
	readonly column: Expression;
	readonly expression: Expression;
}

/** The parts after a table, a table function or a subquery in FROM. */
interface TableModifiers {
	readonly isFinal: boolean;
	readonly sample: SampleClause | null;
	readonly stream: StreamClause | null;
}

/** A table, also `name UUID 'uuid'`. */
export interface Relation extends SharedRelation<ClickhouseNodes>, TableModifiers {
	readonly uuid: string | null;
}

export interface SubquerySource extends SharedSubquerySource<ClickhouseNodes>, TableModifiers {
	readonly isLateral: boolean;
}

/** A table function, such as `numbers(10)` or `s3('url')`. */
export interface FunctionSource extends SharedFunctionSource<ClickhouseNodes>, TableModifiers {}

/** `(a JOIN b)` in brackets with an alias, FINAL, SAMPLE or STREAM after it. Brackets without them add nothing. */
export interface NestedTables extends NodeBase, TableModifiers {
	readonly kind: 'nestedTables';
	readonly tables: FromItem;
	readonly alias: Alias | null;
}

/**
 * A join. JOIN without a kind is an INNER JOIN, and OUTER adds nothing. The strictness and the place are null when not
 * written, because the settings join_default_strictness and the distributed tables decide them.
 */
export interface Join extends SharedJoin<ClickhouseNodes> {
	/** `comma` for a comma, which ClickHouse reads as a join of the chain without a condition. */
	readonly joinType: 'inner' | 'left' | 'right' | 'full' | 'cross' | 'paste' | 'comma';
	readonly strictness: 'any' | 'all' | 'asof' | 'semi' | 'anti' | null;
	readonly locality: 'global' | 'local' | null;
	/** The items of USING that are no name, such as `a AS b` and `*`. */
	readonly usingExpressions: readonly Expression[];
}

/** `[LEFT | INNER] ARRAY JOIN expr [AS name], ...` after the tables on its left. INNER is the default. */
export interface ArrayJoin extends NodeBase {
	readonly kind: 'arrayJoin';
	readonly left: FromItem;
	readonly isLeft: boolean;
	readonly targets: readonly Target[];
}

export type FromItem = Relation | SubquerySource | FunctionSource | NestedTables | Join | ArrayJoin;

/** `GROUP BY ROLLUP (a, b)` and `GROUP BY CUBE (a, b)`. */
export interface GroupingSetsFunction extends NodeBase {
	readonly kind: 'groupingFunction';
	readonly function: 'rollup' | 'cube';
	readonly items: readonly Expression[];
}

/** `GROUP BY GROUPING SETS ((a), (a, b))`. Each set is an expression, a tuple for several columns. */
export interface GroupingSets extends NodeBase {
	readonly kind: 'groupingSets';
	readonly sets: readonly Expression[];
}

export type GroupingElement = Expression | GroupingSetsFunction | GroupingSets;

/** `name = value` of SETTINGS and SET. `name` alone is `name = 1`. */
export interface Setting extends NodeBase {
	readonly kind: 'setting';
	readonly name: string;
	/** The value, or null for a name alone. */
	readonly value: Expression | MapLiteral | SettingDefault | null;
}

/** `name = DEFAULT`, which gives the setting its default value. */
export interface SettingDefault extends NodeBase {
	readonly kind: 'settingDefault';
}

/** `{'key': value, ...}`, a map as the value of a setting. */
export interface MapLiteral extends NodeBase {
	readonly kind: 'mapLiteral';
	readonly entries: readonly MapEntry[];
}

export interface MapEntry extends NodeBase {
	readonly kind: 'mapEntry';
	readonly key: Expression;
	readonly value: Expression | MapLiteral;
}

/**
 * A query. `(EXPLAIN ...)` in brackets is `SELECT * FROM viewExplain('EXPLAIN kind', 'settings', (query))`, as the parser of
 * ClickHouse reads it.
 */
export type SelectStatement = Select | SetOperation;

/**
 * INTO OUTFILE, FORMAT and SETTINGS after a statement with output, such as a query or SHOW. The settings apply to the
 * statement.
 */
export interface QueryOutput extends NodeBase {
	readonly kind: 'queryOutput';
	readonly statement: import('./statement.ts').OutputStatement;
	readonly outfile: IntoOutfile | null;
	/** The name of the output format, with its spelling. */
	readonly format: string | null;
	readonly settings: readonly Setting[];
}

/** `INTO OUTFILE 'file' [AND STDOUT] [APPEND | TRUNCATE] [COMPRESSION 'method' [LEVEL n]]`, a file of the client. */
export interface IntoOutfile extends NodeBase {
	readonly kind: 'intoOutfile';
	readonly file: string;
	readonly hasStdout: boolean;
	/** `append` adds to the file and `truncate` replaces it. Null fails when the file exists. */
	readonly mode: 'append' | 'truncate' | null;
	readonly compression: string | null;
	readonly compressionLevel: number | null;
}

// ---- The operators of the pipe syntax ----

export interface PipeWhere extends NodeBase {
	readonly kind: 'pipeWhere';
	readonly condition: Expression;
}

/** `|> SELECT [DISTINCT] list`, `|> EXTEND list` and `|> AGGREGATE list [GROUP BY ...]`. */
export interface PipeSelect extends NodeBase {
	readonly kind: 'pipeSelect';
	readonly operation: 'select' | 'extend' | 'aggregate';
	readonly isDistinct: boolean;
	readonly targets: readonly Target[];
	readonly groupBy: readonly Expression[];
}

export interface PipeDistinct extends NodeBase {
	readonly kind: 'pipeDistinct';
}

export interface PipeSet extends NodeBase {
	readonly kind: 'pipeSet';
	readonly assignments: readonly Assignment[];
}

export interface PipeDrop extends NodeBase {
	readonly kind: 'pipeDrop';
	readonly columns: readonly string[];
}

export interface PipeAlias extends NodeBase {
	readonly kind: 'pipeAlias';
	readonly name: string;
}

export interface PipeOrderBy extends NodeBase {
	readonly kind: 'pipeOrderBy';
	readonly orderBy: readonly SortItem[];
	readonly orderByAll: SortAll | null;
	readonly interpolate: readonly InterpolateItem[] | null;
}

/** `|> LIMIT n [OFFSET m]` and `|> OFFSET m`. */
export interface PipeLimit extends NodeBase {
	readonly kind: 'pipeLimit';
	readonly limit: Expression | null;
	readonly offset: Expression | null;
}

/** `|> , table, ...`: the tables of the query so far, joined with more. */
export interface PipeTables extends NodeBase {
	readonly kind: 'pipeTables';
	readonly tables: readonly FromItem[];
}

/** `|> JOIN ...`: the rows of the query so far, joined with a table. */
export interface PipeJoin extends NodeBase {
	readonly kind: 'pipeJoin';
	readonly joinType: Join['joinType'];
	readonly strictness: Join['strictness'];
	readonly locality: Join['locality'];
	readonly isNatural: boolean;
	readonly right: FromItem;
	readonly on: Expression | null;
	readonly using: readonly string[];
	readonly usingExpressions: readonly Expression[];
}

/** `|> [LEFT] ARRAY JOIN ...`. */
export interface PipeArrayJoin extends NodeBase {
	readonly kind: 'pipeArrayJoin';
	readonly isLeft: boolean;
	readonly targets: readonly Target[];
}

export interface PipeSetOperation extends NodeBase {
	readonly kind: 'pipeSetOperation';
	readonly operator: 'union' | 'intersect' | 'except';
	readonly isAll: boolean;
	readonly isDistinct: boolean;
	readonly query: SelectStatement;
}

export type PipeStep = PipeWhere | PipeSelect | PipeDistinct | PipeSet | PipeDrop | PipeAlias | PipeOrderBy | PipeLimit | PipeTables | PipeJoin | PipeArrayJoin | PipeSetOperation;


// ---- INSERT, DELETE and UPDATE ----

export interface AssignmentTarget extends SharedAssignmentTarget {}

/** `column = expr`. */
export interface Assignment extends SharedAssignment<ClickhouseNodes> {}

/** The rows of VALUES of an INSERT, read from its inline data. */
export interface Values extends SharedValues<ClickhouseNodes> {}

/**
 * `INSERT INTO [TABLE] t [(columns)] ...` with a query, VALUES or a format with inline data. The inline data is the text
 * after VALUES or after the name of the format, as the server reads it with the input format. The rows of VALUES are also
 * read as `values`, when they are expressions. VALUES is the format Values.
 */
export interface Insert extends Omit<SharedInsert<ClickhouseNodes>, 'query'>, InsertParts {
	readonly query: SelectStatement | Values | null;
}

/** The parts of INSERT after the target. */
interface InsertParts {
	readonly with: WithClause | null;
	/** Expressions in the column list, such as `* EXCEPT (a)` or `COLUMNS('a')`. A name is a column of `columns`. */
	readonly columnMatchers: readonly Expression[];
	readonly infile: InsertInfile | null;
	readonly settings: readonly Setting[];
	/** The input format of the data, or null for a query without FORMAT. */
	readonly format: string | null;
	/** The settings after the format, with the setting allow_settings_after_format_in_insert. */
	readonly formatSettings: readonly Setting[];
	/** The inline data as the text that the input format reads, or null when the statement has none. */
	readonly data: string | null;
	/** The query of RETURNING, which reads the inserted rows. */
	readonly returningQuery: SelectStatement | null;
}

/** `INSERT INTO FUNCTION f(...) [PARTITION BY expr]`: the rows go to a table function, such as a file or a remote server. */
export interface InsertIntoFunction extends NodeBase, InsertParts {
	readonly kind: 'insertIntoFunction';
	readonly function: FunctionCall;
	readonly partitionBy: Expression | null;
	readonly columns: readonly AssignmentTarget[];
	readonly query: SelectStatement | Values | null;
}

/** `FROM INFILE 'file' [COMPRESSION 'method']`, a file of the client. */
export interface InsertInfile extends NodeBase {
	readonly kind: 'insertInfile';
	readonly file: string;
	readonly compression: string | null;
}

/** `DELETE FROM t [ON CLUSTER c] [IN PARTITION p] WHERE expr [SETTINGS ...]`, the lightweight delete. */
export interface Delete extends SharedDelete<ClickhouseNodes> {
	readonly table: Relation;
	readonly cluster: string | null;
	readonly partitions: readonly Partition[];
	readonly where: Expression;
	readonly settings: readonly Setting[];
}

/** `UPDATE t [ON CLUSTER c] SET a = expr, ... [IN PARTITION p] WHERE expr [SETTINGS ...]`, the lightweight update. */
export interface Update extends SharedUpdate<ClickhouseNodes> {
	readonly table: Relation;
	readonly cluster: string | null;
	readonly partitions: readonly Partition[];
	readonly where: Expression;
	readonly settings: readonly Setting[];
}

export type QueryNode =
	| Select
	| Top
	| SortAll
	| InterpolateItem
	| LimitBy
	| LimitRange
	| SetOperation
	| Target
	| WithClause
	| CommonTableExpression
	| WithExpression
	| Alias
	| SampleClause
	| SampleRatio
	| StreamClause
	| Watermark
	| FromItem
	| GroupingSetsFunction
	| GroupingSets
	| Setting
	| SettingDefault
	| MapLiteral
	| MapEntry
	| QueryOutput
	| IntoOutfile
	| PipeStep
	| InsertTarget
	| AssignmentTarget
	| Assignment
	| Values
	| Insert
	| InsertIntoFunction
	| InsertInfile
	| Delete
	| Update;
