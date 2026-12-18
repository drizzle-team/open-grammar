import type {
	AllColumns as SharedAllColumns,
	BooleanLiteral,
	ColumnReference,
	IntegerLiteral,
	NullLiteral,
	NumericLiteral,
	SharedAndExpression,
	SharedBetweenExpression,
	SharedBinaryExpression,
	SharedCaseExpression,
	SharedCastExpression,
	SharedDistinctFrom,
	SharedExistsExpression,
	SharedFrameBound,
	SharedFunctionCall,
	SharedInList,
	SharedInSubquery,
	SharedLikeExpression,
	SharedNotExpression,
	SharedNullTest,
	SharedOrExpression,
	SharedRowConstructor,
	SharedScalarSubquery,
	SharedSortItem,
	SharedUnaryExpression,
	SharedWhenClause,
	SharedWindowDefinition,
	SharedWindowFrame,
	SharedWindowSpecification,
	StringLiteral,
	WindowReference,
} from '../../../../../shared/ast/expressions.ts';
import type { NodeBase } from '../../../../../shared/ast/node.ts';
import type { ClickhouseNodes } from './nodes.ts';
import type { SelectStatement, Setting } from './queries.ts';

export type { BooleanLiteral, ColumnReference, IntegerLiteral, NullLiteral, NumericLiteral, StringLiteral, WindowReference };

/** `*`, `t.*` and `COLUMNS(...)` take transformers: `* EXCEPT (a) APPLY f`. */
export interface AllColumns extends SharedAllColumns {
	readonly transformers: readonly ColumnTransformer[];
}

/** `COLUMNS('regexp')` or `COLUMNS(a, b)`, also after a qualifier: the columns that match. */
export interface ColumnsMatcher extends NodeBase {
	readonly kind: 'columnsMatcher';
	readonly qualifier: QualifiedNameParts;
	/** The regular expression of `COLUMNS('regexp')`, or null for a list. */
	readonly pattern: string | null;
	readonly columns: readonly Expression[];
	readonly transformers: readonly ColumnTransformer[];
}

type QualifiedNameParts = readonly string[];

/** `APPLY f`, `APPLY f(params)`, `APPLY(x -> expr)` and `APPLY x -> expr`: the function that each column goes through. */
export interface ColumnsApply extends NodeBase {
	readonly kind: 'columnsApply';
	/** A name, a parametric call without arguments, or a lambda. */
	readonly function: Expression;
	/** The prefix of the names of the columns of `APPLY(f, 'prefix')`, an expression for a string. */
	readonly prefix: Expression | null;
}

/** `EXCEPT [STRICT] (a, b)`, `EXCEPT a` or `EXCEPT 'regexp'`. */
export interface ColumnsExcept extends NodeBase {
	readonly kind: 'columnsExcept';
	readonly isStrict: boolean;
	readonly columns: readonly Expression[];
	readonly pattern: string | null;
}

/** `REPLACE [STRICT] (expr AS name, ...)`. */
export interface ColumnsReplace extends NodeBase {
	readonly kind: 'columnsReplace';
	readonly isStrict: boolean;
	readonly replacements: readonly ColumnReplacement[];
}

export interface ColumnReplacement extends NodeBase {
	readonly kind: 'columnReplacement';
	readonly expression: Expression;
	readonly name: string;
}

/** `LIKE 'pattern'` and `ILIKE 'pattern'` after `*`. */
export interface ColumnsLike extends NodeBase {
	readonly kind: 'columnsLike';
	readonly pattern: string;
	readonly isCaseInsensitive: boolean;
}

export type ColumnTransformer = ColumnsApply | ColumnsExcept | ColumnsReplace | ColumnsLike;

/**
 * An operator with two operands. The operator keeps its symbol, which ClickHouse rewrites into a function: `+` is plus,
 * `-` minus, `*` multiply, `/` divide, `%` modulo (also MOD), `DIV` intDiv, `||` concat, `|` __compose, `=` equals (also
 * `==`), `<>` notEquals (also `!=`), `<`, `>`, `<=` and `>=`, and `~`, `~*`, `!~` and `!~*` the matches of a regular
 * expression (REGEXP is `~`).
 */
export interface BinaryExpression extends SharedBinaryExpression<ClickhouseNodes> {}

/** `-x`, which ClickHouse calls negate. A minus before a number folds into the number, and `+x` is `x`. */
export interface UnaryExpression extends SharedUnaryExpression<ClickhouseNodes> {}

export interface AndExpression extends SharedAndExpression<ClickhouseNodes> {}
export interface OrExpression extends SharedOrExpression<ClickhouseNodes> {}
export interface NotExpression extends SharedNotExpression<ClickhouseNodes> {}

/** `IS [NOT] NULL`. `IS UNKNOWN` is `IS NULL`. */
export interface NullTest extends SharedNullTest<ClickhouseNodes> {}

/** `IS [NOT] TRUE` and `IS [NOT] FALSE`. */
export interface BooleanTest extends NodeBase {
	readonly kind: 'booleanTest';
	readonly expression: Expression;
	readonly value: boolean;
	readonly isNegated: boolean;
}

/** `IS [NOT] DISTINCT FROM`. `a <=> b` is `a IS NOT DISTINCT FROM b`. */
export interface DistinctFrom extends SharedDistinctFrom<ClickhouseNodes> {}

/** `[NOT] LIKE` and `[NOT] ILIKE`. */
export interface LikeExpression extends SharedLikeExpression<ClickhouseNodes> {
	readonly isCaseInsensitive: boolean;
}

/** `[NOT] SIMILAR TO`. */
export interface SimilarTo extends NodeBase {
	readonly kind: 'similarTo';
	readonly expression: Expression;
	readonly pattern: Expression;
	readonly isNegated: boolean;
}

export interface BetweenExpression extends SharedBetweenExpression<ClickhouseNodes> {}

/** `x [GLOBAL] [NOT] IN (a, b)`, also with one value in brackets. */
export interface InList extends SharedInList<ClickhouseNodes> {
	readonly isGlobal: boolean;
}

/** `x [GLOBAL] [NOT] IN (SELECT ...)`. */
export interface InSubquery extends SharedInSubquery<ClickhouseNodes> {
	readonly isGlobal: boolean;
}

/** `x [GLOBAL] [NOT] IN set`, where the set is a table, an array, a call or another expression without brackets. */
export interface InExpression extends NodeBase {
	readonly kind: 'inExpression';
	readonly expression: Expression;
	readonly set: Expression;
	readonly isNegated: boolean;
	readonly isGlobal: boolean;
}

/** `x op ANY (SELECT ...)` and `x op ALL (SELECT ...)`. SOME is ANY. */
export interface SubqueryComparison extends NodeBase {
	readonly kind: 'subqueryComparison';
	readonly left: Expression;
	readonly operator: string;
	readonly quantifier: 'any' | 'all';
	readonly query: SelectStatement;
}

/**
 * `x op ALL (array)` and `x op SOME (array)` with a comparison, a match such as LIKE or `~`, or IS [NOT] DISTINCT FROM.
 * SOME is ANY. The operator is the symbol of a comparison, `~` for REGEXP, or the words of the match in upper case.
 */
export interface ArrayComparison extends NodeBase {
	readonly kind: 'arrayComparison';
	readonly left: Expression;
	readonly operator: string;
	readonly quantifier: 'any' | 'all';
	readonly array: Expression;
	/** The ESCAPE of LIKE. */
	readonly escape: Expression | null;
}

export interface ExistsExpression extends SharedExistsExpression<ClickhouseNodes> {}
export interface ScalarSubquery extends SharedScalarSubquery<ClickhouseNodes> {}

/** `(a, b)`, `(a,)` and `()`: a tuple. */
export interface RowConstructor extends SharedRowConstructor<ClickhouseNodes> {}

/** `[a, b]` and `ARRAY[a, b]`. */
export interface ArrayLiteral extends NodeBase {
	readonly kind: 'arrayLiteral';
	readonly elements: readonly Expression[];
}

/** `a[i]`, which ClickHouse calls arrayElement. `a[]` has no index. */
export interface ArrayElement extends NodeBase {
	readonly kind: 'arrayElement';
	readonly expression: Expression;
	readonly index: Expression | null;
}

/** `t.1`, `t.-1` and `(expr).name`, which ClickHouse calls tupleElement. */
export interface TupleElement extends NodeBase {
	readonly kind: 'tupleElement';
	readonly expression: Expression;
	/** The position from 1, negative from the end, or null for a name. */
	readonly index: number | null;
	readonly name: string | null;
}

/** `x.:Type`, `x.^path` and `x.@path`: a subcolumn of a Dynamic or JSON column. */
export interface Subcolumn extends NodeBase {
	readonly kind: 'subcolumn';
	readonly expression: Expression;
	/** `:` for the values of one type, `^` for the sub-object, `@` for the paths of a column of the type. */
	readonly operator: ':' | '^' | '@';
	readonly name: string;
}

/** `(expr).*`: the elements of a tuple as columns. */
export interface TupleExpansion extends NodeBase {
	readonly kind: 'tupleExpansion';
	readonly expression: Expression;
	readonly transformers: readonly ColumnTransformer[];
}

/** `a DESC` in the brackets of the key of a table, as `ORDER BY (a DESC, b)`. A grammar check allows it there only. */
export interface OrderedKey extends NodeBase {
	readonly kind: 'orderedKey';
	readonly expression: Expression;
	readonly direction: 'asc' | 'desc';
}

/** `{name:Type}`, a value that the client gives with the query. */
export interface QueryParameter extends NodeBase {
	readonly kind: 'queryParameter';
	readonly name: string;
	readonly type: TypeName;
}

/** `@@name`, a variable of the MySQL protocol. */
export interface SystemVariable extends NodeBase {
	readonly kind: 'systemVariable';
	readonly name: string;
}

/** `expr AS name` inside brackets, a call or an array, where a later part of the query can use the name. */
export interface AliasedExpression extends NodeBase {
	readonly kind: 'aliasedExpression';
	readonly expression: Expression;
	readonly alias: string;
}

/** `x -> body` and `(x, y) -> body`. */
export interface Lambda extends NodeBase {
	readonly kind: 'lambda';
	readonly parameters: readonly LambdaParameter[];
	readonly body: Expression;
}

/** A parameter of a lambda, which can carry an alias: `(x AS y) -> y`. */
export interface LambdaParameter extends NodeBase {
	readonly kind: 'lambdaParameter';
	readonly name: string;
	readonly alias: string | null;
}

/** `condition ? result : alternative`, which ClickHouse calls if. */
export interface Conditional extends NodeBase {
	readonly kind: 'conditional';
	readonly condition: Expression;
	readonly result: Expression;
	readonly alternative: Expression;
}

/** `CAST(x AS T)`, `TRY_CAST(x AS T)` and `x::T`. `CAST(x, 'T')` is a call, because its type is a value. */
export interface CastExpression extends SharedCastExpression<ClickhouseNodes> {
	readonly isTry: boolean;
}

/** `x AT TIME ZONE zone`, which ClickHouse calls toTimeZone, and `x AT LOCAL`, with the zone null. */
export interface AtTimeZone extends NodeBase {
	readonly kind: 'atTimeZone';
	readonly expression: Expression;
	readonly zone: Expression | null;
}

/** `DATE 'text'` and `TIMESTAMP 'text'`, which ClickHouse calls toDate and toDateTime. */
export interface TypedLiteral extends NodeBase {
	readonly kind: 'typedLiteral';
	readonly type: 'date' | 'timestamp';
	readonly value: string;
}

/** The kinds of an interval, as parseIntervalKind reads their words: `days`, `dd` and `sql_tsi_day` are `day`. */
export type IntervalUnit = 'nanosecond' | 'microsecond' | 'millisecond' | 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year';

/**
 * `INTERVAL value unit`, `INTERVAL 'text'` with the units in the text, and `INTERVAL 'text' unit TO unit`. The unit is
 * null when the text holds the units.
 */
export interface Interval extends NodeBase {
	readonly kind: 'interval';
	readonly value: Expression;
	readonly unit: IntervalUnit | null;
	readonly endUnit: IntervalUnit | null;
}

/** `EXTRACT(unit FROM x)`. The unit keeps its spelling, because EXTRACT takes more words than the interval kinds. EXTRACT with commas is a call. */
export interface Extract extends NodeBase {
	readonly kind: 'extract';
	readonly unit: string;
	readonly expression: Expression;
}

/** `TRIM([BOTH | LEADING | TRAILING] [chars] FROM x)`. TRIM without a side trims both sides. */
export interface TrimExpression extends NodeBase {
	readonly kind: 'trim';
	readonly side: 'both' | 'leading' | 'trailing';
	readonly characters: Expression | null;
	readonly expression: Expression;
}

export interface CaseExpression extends SharedCaseExpression<ClickhouseNodes> {}
export interface WhenClause extends SharedWhenClause<ClickhouseNodes> {}

/**
 * A call: `f(x)`, the parametric `f(params)(x)` and an aggregate with DISTINCT, FILTER, RESPECT NULLS or IGNORE NULLS and
 * OVER. `count(*)` has the star and no arguments, as in the other dialects. The name keeps its spelling, and ClickHouse
 * compares it with or without case by the function.
 */
export interface FunctionCall extends SharedFunctionCall<ClickhouseNodes> {
	/** The parameters of a parametric function, as `0.5` of `quantile(0.5)(x)`, or null for a call with one list. */
	readonly parameters: readonly FunctionArgument[] | null;
	readonly filter: Expression | null;
	readonly nullTreatment: 'respect' | 'ignore' | null;
}

/** An argument of a call: an expression, an expression with an alias, the settings of a table function or a query. */
export type FunctionArgument = Expression | SettingsArgument;

/** `SETTINGS a = 1` among the arguments of a table function. */
export interface SettingsArgument extends NodeBase {
	readonly kind: 'settingsArgument';
	readonly settings: readonly Setting[];
}

export interface SortItem extends SharedSortItem<ClickhouseNodes> {
	/** Null when not written. ASCENDING is ASC and DESCENDING is DESC. */
	readonly direction: 'asc' | 'desc' | null;
	readonly nulls: 'first' | 'last' | null;
	/** The collation of `COLLATE 'name'`. */
	readonly collation: string | null;
	readonly fill: WithFill | null;
}

/** `WITH FILL [FROM a] [TO b] [STEP c] [STALENESS d]`. */
export interface WithFill extends NodeBase {
	readonly kind: 'withFill';
	readonly from: Expression | null;
	readonly to: Expression | null;
	readonly step: Expression | null;
	readonly staleness: Expression | null;
}

export interface WindowSpecification extends SharedWindowSpecification<ClickhouseNodes> {}

export interface WindowFrame extends SharedWindowFrame<ClickhouseNodes> {
	readonly unit: 'rows' | 'range' | 'groups';
}

export interface FrameBound extends SharedFrameBound<ClickhouseNodes> {}
export interface WindowDefinition extends SharedWindowDefinition<ClickhouseNodes> {}

/**
 * A data type: a name with arguments, as ParserDataType reads it. The name keeps its spelling, and a name of several words,
 * such as `DOUBLE PRECISION` or `INT UNSIGNED`, has one space between its words.
 */
export interface TypeName extends NodeBase {
	readonly kind: 'typeName';
	readonly name: string;
	readonly arguments: readonly TypeArgument[];
}

/** An argument of a type. */
export type TypeArgument = Expression | TypeName | EnumElement | NamedTypeElement | TypeParameter | TypePathSkip;

/** `'a' = 1` of an Enum. `'a'` alone, which takes the next value, is a string. */
export interface EnumElement extends NodeBase {
	readonly kind: 'enumElement';
	readonly name: string;
	readonly value: number;
}

/** `a UInt8` of Tuple and Nested, `a.b UInt8` of JSON, and `SHARED path Type`. */
export interface NamedTypeElement extends NodeBase {
	readonly kind: 'namedTypeElement';
	/** The name, or the path with dots. */
	readonly name: string;
	readonly type: TypeName;
	readonly isShared: boolean;
}

/** `name = value`, a parameter of Dynamic, JSON and other types. */
export interface TypeParameter extends NodeBase {
	readonly kind: 'typeParameter';
	readonly name: string;
	readonly value: Expression;
}

/** `SKIP path` and `SKIP REGEXP 'pattern'` of JSON. */
export interface TypePathSkip extends NodeBase {
	readonly kind: 'typePathSkip';
	readonly path: string | null;
	readonly pattern: string | null;
}

/** An expression of the AST. */
export type Expression =
	| IntegerLiteral
	| NumericLiteral
	| StringLiteral
	| BooleanLiteral
	| NullLiteral
	| TypedLiteral
	| ColumnReference
	| AllColumns
	| TupleExpansion
	| ColumnsMatcher
	| OrderedKey
	| QueryParameter
	| SystemVariable
	| BinaryExpression
	| UnaryExpression
	| AndExpression
	| OrExpression
	| NotExpression
	| NullTest
	| BooleanTest
	| DistinctFrom
	| LikeExpression
	| SimilarTo
	| BetweenExpression
	| InList
	| InSubquery
	| InExpression
	| SubqueryComparison
	| ArrayComparison
	| ExistsExpression
	| ScalarSubquery
	| RowConstructor
	| ArrayLiteral
	| ArrayElement
	| TupleElement
	| Subcolumn
	| AliasedExpression
	| Lambda
	| Conditional
	| CastExpression
	| AtTimeZone
	| Interval
	| Extract
	| TrimExpression
	| CaseExpression
	| FunctionCall;

export type ExpressionNode =
	| Expression
	| ColumnTransformer
	| ColumnReplacement
	| LambdaParameter
	| WhenClause
	| SettingsArgument
	| SortItem
	| WithFill
	| WindowReference
	| WindowSpecification
	| WindowFrame
	| FrameBound
	| WindowDefinition
	| TypeName
	| EnumElement
	| NamedTypeElement
	| TypeParameter
	| TypePathSkip;
