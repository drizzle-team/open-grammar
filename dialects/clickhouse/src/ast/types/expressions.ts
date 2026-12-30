export type {
	BooleanLiteral,
	ColumnReference,
	IntegerLiteral,
	NullLiteral,
	NumericLiteral,
	StringLiteral,
	WindowReference,
} from '../../../../../shared/ast/expressions.ts';
import type { intervalUnit, KindsOf, NodeOf } from '../schema.ts';
import type { ClickhouseNodes } from './nodes.ts';

/** `*`, `t.*` and `COLUMNS(...)` take transformers: `* EXCEPT (a) APPLY f`. */
export interface AllColumns extends NodeOf<'allColumns'> {}

/** `COLUMNS('regexp')` or `COLUMNS(a, b)`, also after a qualifier: the columns that match. */
export interface ColumnsMatcher extends NodeOf<'columnsMatcher'> {}

/** `APPLY f`, `APPLY f(params)`, `APPLY(x -> expr)` and `APPLY x -> expr`: the function that each column goes through. */
export interface ColumnsApply extends NodeOf<'columnsApply'> {}

/** `EXCEPT [STRICT] (a, b)`, `EXCEPT a` or `EXCEPT 'regexp'`. */
export interface ColumnsExcept extends NodeOf<'columnsExcept'> {}

/** `REPLACE [STRICT] (expr AS name, ...)`. */
export interface ColumnsReplace extends NodeOf<'columnsReplace'> {}

export interface ColumnReplacement extends NodeOf<'columnReplacement'> {}

/** `LIKE 'pattern'` and `ILIKE 'pattern'` after `*`. */
export interface ColumnsLike extends NodeOf<'columnsLike'> {}

export type ColumnTransformer = ClickhouseNodes[KindsOf<'columnTransformer'>];

/**
 * An operator with two operands. The operator keeps its symbol, which ClickHouse rewrites into a function: `+` is plus,
 * `-` minus, `*` multiply, `/` divide, `%` modulo (also MOD), `DIV` intDiv, `||` concat, `|` __compose, `=` equals (also
 * `==`), `<>` notEquals (also `!=`), `<`, `>`, `<=` and `>=`, and `~`, `~*`, `!~` and `!~*` the matches of a regular
 * expression (REGEXP is `~`).
 */
export interface BinaryExpression extends NodeOf<'binaryExpression'> {}

/** `-x`, which ClickHouse calls negate. A minus before a number folds into the number, and `+x` is `x`. */
export interface UnaryExpression extends NodeOf<'unaryExpression'> {}

export interface AndExpression extends NodeOf<'and'> {}

export interface OrExpression extends NodeOf<'or'> {}

export interface NotExpression extends NodeOf<'not'> {}

/** `IS [NOT] NULL`. `IS UNKNOWN` is `IS NULL`. */
export interface NullTest extends NodeOf<'nullTest'> {}

/** `IS [NOT] TRUE` and `IS [NOT] FALSE`. */
export interface BooleanTest extends NodeOf<'booleanTest'> {}

/** `IS [NOT] DISTINCT FROM`. `a <=> b` is `a IS NOT DISTINCT FROM b`. */
export interface DistinctFrom extends NodeOf<'distinctFrom'> {}

/** `[NOT] LIKE` and `[NOT] ILIKE`. */
export interface LikeExpression extends NodeOf<'like'> {}

/** `[NOT] SIMILAR TO`. */
export interface SimilarTo extends NodeOf<'similarTo'> {}

export interface BetweenExpression extends NodeOf<'between'> {}

/** `x [GLOBAL] [NOT] IN (a, b)`, also with one value in brackets. */
export interface InList extends NodeOf<'inList'> {}

/** `x [GLOBAL] [NOT] IN (SELECT ...)`. */
export interface InSubquery extends NodeOf<'inSubquery'> {}

/** `x [GLOBAL] [NOT] IN set`, where the set is a table, an array, a call or another expression without brackets. */
export interface InExpression extends NodeOf<'inExpression'> {}

/** `x op ANY (SELECT ...)` and `x op ALL (SELECT ...)`. SOME is ANY. */
export interface SubqueryComparison extends NodeOf<'subqueryComparison'> {}

/**
 * `x op ALL (array)` and `x op SOME (array)` with a comparison, a match such as LIKE or `~`, or IS [NOT] DISTINCT FROM.
 * SOME is ANY. The operator is the symbol of a comparison, `~` for REGEXP, or the words of the match in upper case.
 */
export interface ArrayComparison extends NodeOf<'arrayComparison'> {}

export interface ExistsExpression extends NodeOf<'exists'> {}

export interface ScalarSubquery extends NodeOf<'scalarSubquery'> {}

/** `(a, b)`, `(a,)` and `()`: a tuple. */
export interface RowConstructor extends NodeOf<'row'> {}

/** `[a, b]` and `ARRAY[a, b]`. */
export interface ArrayLiteral extends NodeOf<'arrayLiteral'> {}

/** `a[i]`, which ClickHouse calls arrayElement. `a[]` has no index. */
export interface ArrayElement extends NodeOf<'arrayElement'> {}

/** `t.1`, `t.-1` and `(expr).name`, which ClickHouse calls tupleElement. */
export interface TupleElement extends NodeOf<'tupleElement'> {}

/** `x.:Type`, `x.^path` and `x.@path`: a subcolumn of a Dynamic or JSON column. */
export interface Subcolumn extends NodeOf<'subcolumn'> {}

/** `(expr).*`: the elements of a tuple as columns. */
export interface TupleExpansion extends NodeOf<'tupleExpansion'> {}

/** `a DESC` in the brackets of the key of a table, as `ORDER BY (a DESC, b)`. A grammar check allows it there only. */
export interface OrderedKey extends NodeOf<'orderedKey'> {}

/** `{name:Type}`, a value that the client gives with the query. */
export interface QueryParameter extends NodeOf<'queryParameter'> {}

/** `@@name`, a variable of the MySQL protocol. */
export interface SystemVariable extends NodeOf<'systemVariable'> {}

/** `expr AS name` inside brackets, a call or an array, where a later part of the query can use the name. */
export interface AliasedExpression extends NodeOf<'aliasedExpression'> {}

/** `x -> body` and `(x, y) -> body`. */
export interface Lambda extends NodeOf<'lambda'> {}

/** A parameter of a lambda, which can carry an alias: `(x AS y) -> y`. */
export interface LambdaParameter extends NodeOf<'lambdaParameter'> {}

/** `condition ? result : alternative`, which ClickHouse calls if. */
export interface Conditional extends NodeOf<'conditional'> {}

/** `CAST(x AS T)`, `TRY_CAST(x AS T)` and `x::T`. `CAST(x, 'T')` is a call, because its type is a value. */
export interface CastExpression extends NodeOf<'cast'> {}

/** `x AT TIME ZONE zone`, which ClickHouse calls toTimeZone, and `x AT LOCAL`, with the zone null. */
export interface AtTimeZone extends NodeOf<'atTimeZone'> {}

/** `DATE 'text'` and `TIMESTAMP 'text'`, which ClickHouse calls toDate and toDateTime. */
export interface TypedLiteral extends NodeOf<'typedLiteral'> {}

/** The kinds of an interval, as parseIntervalKind reads their words: `days`, `dd` and `sql_tsi_day` are `day`. */
export type IntervalUnit = (typeof intervalUnit)[number];

/**
 * `INTERVAL value unit`, `INTERVAL 'text'` with the units in the text, and `INTERVAL 'text' unit TO unit`. The unit is
 * null when the text holds the units.
 */
export interface Interval extends NodeOf<'interval'> {}

/** `EXTRACT(unit FROM x)`. The unit keeps its spelling, because EXTRACT takes more words than the interval kinds. EXTRACT with commas is a call. */
export interface Extract extends NodeOf<'extract'> {}

/** `TRIM([BOTH | LEADING | TRAILING] [chars] FROM x)`. TRIM without a side trims both sides. */
export interface TrimExpression extends NodeOf<'trim'> {}

export interface CaseExpression extends NodeOf<'case'> {}

export interface WhenClause extends NodeOf<'whenClause'> {}

/**
 * A call: `f(x)`, the parametric `f(params)(x)` and an aggregate with DISTINCT, FILTER, RESPECT NULLS or IGNORE NULLS and
 * OVER. `count(*)` has the star and no arguments, as in the other dialects. The name keeps its spelling, and ClickHouse
 * compares it with or without case by the function.
 */
export interface FunctionCall extends NodeOf<'functionCall'> {}

/** An argument of a call: an expression, an expression with an alias, the settings of a table function or a query. */
export type FunctionArgument = ClickhouseNodes[KindsOf<'functionArgument'>];

/** `SETTINGS a = 1` among the arguments of a table function. */
export interface SettingsArgument extends NodeOf<'settingsArgument'> {}

export interface SortItem extends NodeOf<'sortItem'> {}

/** `WITH FILL [FROM a] [TO b] [STEP c] [STALENESS d]`. */
export interface WithFill extends NodeOf<'withFill'> {}

export interface WindowSpecification extends NodeOf<'windowSpecification'> {}

export interface WindowFrame extends NodeOf<'windowFrame'> {}

export interface FrameBound extends NodeOf<'frameBound'> {}

export interface WindowDefinition extends NodeOf<'windowDefinition'> {}

/**
 * A data type: a name with arguments, as ParserDataType reads it. The name keeps its spelling, and a name of several words,
 * such as `DOUBLE PRECISION` or `INT UNSIGNED`, has one space between its words.
 */
export interface TypeName extends NodeOf<'typeName'> {}

/** An argument of a type. */
export type TypeArgument = ClickhouseNodes[KindsOf<'typeArgument'>];

/** `'a' = 1` of an Enum. `'a'` alone, which takes the next value, is a string. */
export interface EnumElement extends NodeOf<'enumElement'> {}

/** `a UInt8` of Tuple and Nested, `a.b UInt8` of JSON, and `SHARED path Type`. */
export interface NamedTypeElement extends NodeOf<'namedTypeElement'> {}

/** `name = value`, a parameter of Dynamic, JSON and other types. */
export interface TypeParameter extends NodeOf<'typeParameter'> {}

/** `SKIP path` and `SKIP REGEXP 'pattern'` of JSON. */
export interface TypePathSkip extends NodeOf<'typePathSkip'> {}

/** An expression of the AST. */
export type Expression = ClickhouseNodes[KindsOf<'expression'>];

export type ExpressionNode = ClickhouseNodes[KindsOf<'expressionNode'>];
