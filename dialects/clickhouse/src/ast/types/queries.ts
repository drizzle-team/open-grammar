export type { InsertTarget } from '../../../../../shared/ast/queries.ts';
import type { KindsOf, NodeOf } from '../schema.ts';
import type { ClickhouseNodes } from './nodes.ts';

/**
 * A SELECT. A query that starts with FROM, such as `FROM t SELECT a`, and a query of the setting implicit_select without
 * SELECT, such as `1 + 2`, are SELECT too.
 */
export interface Select extends NodeOf<'select'> {}

/** `TOP n [WITH TIES]`. */
export interface Top extends NodeOf<'top'> {}

/** `ORDER BY ALL [ASC | DESC] [NULLS FIRST | LAST]`. */
export interface SortAll extends NodeOf<'sortAll'> {}

/** `column [AS expr]` in INTERPOLATE. */
export interface InterpolateItem extends NodeOf<'interpolateItem'> {}

/** `LIMIT n [OFFSET m] BY expr, ...`, the first rows of each group of the expressions. `LIMIT m, n BY` has the offset m. */
export interface LimitBy extends NodeOf<'limitBy'> {}

/** `LIMIT [n] AFTER cond [ALL] [UNTIL cond]` and `LIMIT [n] UNTIL cond`: the rows after a row that matches, up to a row that matches. */
export interface LimitRange extends NodeOf<'limitRange'> {}

/**
 * UNION, EXCEPT and INTERSECT. A missing quantifier and DISTINCT give `isAll: false`. Without a quantifier, the setting
 * union_default_mode (and except_default_mode, intersect_default_mode) decides, so `isDistinct` tells a written DISTINCT.
 * ORDER BY and LIMIT after the last query belong to that query, as ClickHouse reads them.
 */
export interface SetOperation extends NodeOf<'setOperation'> {}

export interface Target extends NodeOf<'target'> {}

/** WITH: the common table expressions, and the named expressions, such as `WITH 1 AS x SELECT x`. */
export interface WithClause extends NodeOf<'with'> {}

/** `name [(columns)] AS [MATERIALIZED] (query)`. */
export interface CommonTableExpression extends NodeOf<'commonTableExpression'> {}

/** `expr AS name` in WITH: a name for an expression, which the query can use as a column, or an expression without a name. */
export interface WithExpression extends NodeOf<'withExpression'> {}

/** `[AS] name [(columns)]` after a table. */
export interface Alias extends NodeOf<'alias'> {}

/** `SAMPLE ratio [OFFSET ratio]`. A ratio is a number or `a/b`. */
export interface SampleClause extends NodeOf<'sampleClause'> {}

export interface SampleRatio extends NodeOf<'sampleRatio'> {}

/** `STREAM [options]`: the rows that arrive in the table after the query starts. */
export interface StreamClause extends NodeOf<'streamClause'> {}

/** `WATERMARK FOR column AS expr`. */
export interface Watermark extends NodeOf<'watermark'> {}

/** A table, also `name UUID 'uuid'`. */
export interface Relation extends NodeOf<'relation'> {}

export interface SubquerySource extends NodeOf<'subquerySource'> {}

/** A table function, such as `numbers(10)` or `s3('url')`. */
export interface FunctionSource extends NodeOf<'functionSource'> {}

/** `(a JOIN b)` in brackets with an alias, FINAL, SAMPLE or STREAM after it. Brackets without them add nothing. */
export interface NestedTables extends NodeOf<'nestedTables'> {}

/**
 * A join. JOIN without a kind is an INNER JOIN, and OUTER adds nothing. The strictness and the place are null when not
 * written, because the settings join_default_strictness and the distributed tables decide them.
 */
export interface Join extends NodeOf<'join'> {}

/** `[LEFT | INNER] ARRAY JOIN expr [AS name], ...` after the tables on its left. INNER is the default. */
export interface ArrayJoin extends NodeOf<'arrayJoin'> {}

export type FromItem = ClickhouseNodes[KindsOf<'fromItem'>];

/** `GROUP BY ROLLUP (a, b)` and `GROUP BY CUBE (a, b)`. */
export interface GroupingSetsFunction extends NodeOf<'groupingFunction'> {}

/** `GROUP BY GROUPING SETS ((a), (a, b))`. Each set is an expression, a tuple for several columns. */
export interface GroupingSets extends NodeOf<'groupingSets'> {}

export type GroupingElement = ClickhouseNodes[KindsOf<'groupingElement'>];

/** `name = value` of SETTINGS and SET. `name` alone is `name = 1`. */
export interface Setting extends NodeOf<'setting'> {}

/** `name = DEFAULT`, which gives the setting its default value. */
export interface SettingDefault extends NodeOf<'settingDefault'> {}

/** `{'key': value, ...}`, a map as the value of a setting. */
export interface MapLiteral extends NodeOf<'mapLiteral'> {}

export interface MapEntry extends NodeOf<'mapEntry'> {}

/**
 * A query. `(EXPLAIN ...)` in brackets is `SELECT * FROM viewExplain('EXPLAIN kind', 'settings', (query))`, as the parser of
 * ClickHouse reads it.
 */
export type SelectStatement = ClickhouseNodes[KindsOf<'selectStatement'>];

/**
 * INTO OUTFILE, FORMAT and SETTINGS after a statement with output, such as a query or SHOW. The settings apply to the
 * statement.
 */
export interface QueryOutput extends NodeOf<'queryOutput'> {}

/** `INTO OUTFILE 'file' [AND STDOUT] [APPEND | TRUNCATE] [COMPRESSION 'method' [LEVEL n]]`, a file of the client. */
export interface IntoOutfile extends NodeOf<'intoOutfile'> {}

export interface PipeWhere extends NodeOf<'pipeWhere'> {}

/** `|> SELECT [DISTINCT] list`, `|> EXTEND list` and `|> AGGREGATE list [GROUP BY ...]`. */
export interface PipeSelect extends NodeOf<'pipeSelect'> {}

export interface PipeDistinct extends NodeOf<'pipeDistinct'> {}

export interface PipeSet extends NodeOf<'pipeSet'> {}

export interface PipeDrop extends NodeOf<'pipeDrop'> {}

export interface PipeAlias extends NodeOf<'pipeAlias'> {}

export interface PipeOrderBy extends NodeOf<'pipeOrderBy'> {}

/** `|> LIMIT n [OFFSET m]` and `|> OFFSET m`. */
export interface PipeLimit extends NodeOf<'pipeLimit'> {}

/** `|> , table, ...`: the tables of the query so far, joined with more. */
export interface PipeTables extends NodeOf<'pipeTables'> {}

/** `|> JOIN ...`: the rows of the query so far, joined with a table. */
export interface PipeJoin extends NodeOf<'pipeJoin'> {}

/** `|> [LEFT] ARRAY JOIN ...`. */
export interface PipeArrayJoin extends NodeOf<'pipeArrayJoin'> {}

export interface PipeSetOperation extends NodeOf<'pipeSetOperation'> {}

export type PipeStep = ClickhouseNodes[KindsOf<'pipeStep'>];

export interface AssignmentTarget extends NodeOf<'assignmentTarget'> {}

/** `column = expr`. */
export interface Assignment extends NodeOf<'assignment'> {}

/** The rows of VALUES of an INSERT, read from its inline data. */
export interface Values extends NodeOf<'values'> {}

/**
 * `INSERT INTO [TABLE] t [(columns)] ...` with a query, VALUES or a format with inline data. The inline data is the text
 * after VALUES or after the name of the format, as the server reads it with the input format. The rows of VALUES are also
 * read as `values`, when they are expressions. VALUES is the format Values.
 */
export interface Insert extends NodeOf<'insert'> {}

/** `INSERT INTO FUNCTION f(...) [PARTITION BY expr]`: the rows go to a table function, such as a file or a remote server. */
export interface InsertIntoFunction extends NodeOf<'insertIntoFunction'> {}

/** `FROM INFILE 'file' [COMPRESSION 'method']`, a file of the client. */
export interface InsertInfile extends NodeOf<'insertInfile'> {}

/** `DELETE FROM t [ON CLUSTER c] [IN PARTITION p] WHERE expr [SETTINGS ...]`, the lightweight delete. */
export interface Delete extends NodeOf<'delete'> {}

/** `UPDATE t [ON CLUSTER c] SET a = expr, ... [IN PARTITION p] WHERE expr [SETTINGS ...]`, the lightweight update. */
export interface Update extends NodeOf<'update'> {}

export type QueryNode = ClickhouseNodes[KindsOf<'queryNode'>];
