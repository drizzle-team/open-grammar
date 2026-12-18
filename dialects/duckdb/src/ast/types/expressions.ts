import type {
	AllColumns as SharedAllColumns,
	BooleanLiteral,
	ColumnReference,
	IntegerLiteral,
	NullLiteral,
	NumericLiteral,
	Parameter as SharedParameter,
	SharedAndExpression,
	SharedBetweenExpression,
	SharedBinaryExpression,
	SharedCaseExpression,
	SharedCastExpression,
	SharedCollateExpression,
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
	FrameExclusion,
	SharedWindowSpecification,
	StringLiteral,
	WindowReference,
} from '../../../../../shared/ast/expressions.ts';
import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { DuckdbNodes } from './nodes.ts';
import type { SelectStatement } from './queries.ts';

export type { BooleanLiteral, ColumnReference, IntegerLiteral, NullLiteral, NumericLiteral, StringLiteral, WindowReference };

/** `B'0101'`. */
export interface BitStringLiteral extends NodeBase {
	readonly kind: 'bitStringLiteral';
	/** The binary digits. */
	readonly value: string;
}

/** `X'1F'`, a blob. */
export interface HexStringLiteral extends NodeBase {
	readonly kind: 'hexStringLiteral';
	/** The hexadecimal digits as written. */
	readonly value: string;
}

/**
 * `?`, `?2`, `$2` and `$name`. `?` takes the number after the one before it. A named parameter has the number of its
 * first use among the named parameters.
 */
export interface Parameter extends SharedParameter {
	/** The name of `$name`, or null for a numbered parameter. */
	readonly name: string | null;
}

/** `#2`, the column at a place of the select list. */
export interface PositionalReference extends NodeBase {
	readonly kind: 'positionalReference';
	readonly index: number;
}

/** `name AS new_name` in `* RENAME (...)`. */
export interface StarRename extends NodeBase {
	readonly kind: 'starRename';
	readonly column: QualifiedName;
	readonly name: string;
}

/** `expression AS name` in `* REPLACE (...)`. */
export interface StarReplace extends NodeBase {
	readonly kind: 'starReplace';
	readonly expression: Expression;
	readonly name: string;
}

/** `*` and `t.*`, with `EXCLUDE`, `REPLACE` and `RENAME`. `EXCEPT` is `EXCLUDE`. */
export interface AllColumns extends SharedAllColumns {
	readonly exclude: readonly QualifiedName[];
	readonly replace: readonly StarReplace[];
	readonly rename: readonly StarRename[];
}

/** `COLUMNS(x)`: the columns that a pattern, a list, a lambda or a star picks. `COLUMNS(*)` has an `allColumns`. */
export interface ColumnsExpression extends NodeBase {
	readonly kind: 'columns';
	readonly expression: Expression;
}

/** `UNPACK(x)` and `*COLUMNS(x)`, which give the fields or the columns as separate items. */
export interface UnpackExpression extends NodeBase {
	readonly kind: 'unpack';
	readonly expression: Expression;
}

/**
 * An operator with two operands. `==` is `=`, `!=` is `<>`, and the operator keeps its text otherwise, such as `->`,
 * `->>`, `~~`, `//` and `**`. `->` stays an operator, because DuckDB decides by the call whether it is a lambda.
 */
export interface BinaryExpression extends SharedBinaryExpression<DuckdbNodes> {}

/** A prefix operator, such as `-x`, `~x` and `!x`. A minus before a number is folded into the number. */
export interface UnaryExpression extends SharedUnaryExpression<DuckdbNodes> {}

/** A postfix operator: `x!` and an operator after its operand. */
export interface PostfixExpression extends NodeBase {
	readonly kind: 'postfixExpression';
	readonly operator: QualifiedName;
	readonly operand: Expression;
}

export interface AndExpression extends SharedAndExpression<DuckdbNodes> {}

export interface OrExpression extends SharedOrExpression<DuckdbNodes> {}

export interface NotExpression extends SharedNotExpression<DuckdbNodes> {}

/** `IS [NOT] NULL`, `ISNULL`, `NOTNULL` and `NOT NULL`. */
export interface NullTest extends SharedNullTest<DuckdbNodes> {}

/** `IS [NOT] TRUE`, `IS [NOT] FALSE` and `IS [NOT] UNKNOWN`. */
export interface BooleanTest extends NodeBase {
	readonly kind: 'booleanTest';
	readonly expression: Expression;
	readonly value: 'true' | 'false' | 'unknown';
	readonly isNegated: boolean;
}

/** `IS [NOT] DISTINCT FROM`. */
export interface DistinctFrom extends SharedDistinctFrom<DuckdbNodes> {}

/** `[NOT] LIKE` and `[NOT] ILIKE`. */
export interface LikeExpression extends SharedLikeExpression<DuckdbNodes> {
	readonly isCaseInsensitive: boolean;
}

/** `[NOT] GLOB` and `[NOT] SIMILAR TO`. DuckDB calls the function of the operator, so these are no LIKE. */
export interface PatternMatch extends NodeBase {
	readonly kind: 'patternMatch';
	readonly operator: 'glob' | 'similarTo';
	readonly expression: Expression;
	readonly pattern: Expression;
	readonly escape: Expression | null;
	readonly isNegated: boolean;
}

/** `[NOT] BETWEEN [SYMMETRIC]`. `ASYMMETRIC` adds nothing. */
export interface BetweenExpression extends SharedBetweenExpression<DuckdbNodes> {
	readonly isSymmetric: boolean;
}

/** `x [NOT] IN (a, b)`. The list can be empty. */
export interface InList extends SharedInList<DuckdbNodes> {}

export interface InSubquery extends SharedInSubquery<DuckdbNodes> {}

/** `x [NOT] IN list`, where the list is one expression, such as a column or `[1, 2]`. */
export interface InExpression extends NodeBase {
	readonly kind: 'inExpression';
	readonly expression: Expression;
	readonly list: Expression;
	readonly isNegated: boolean;
}

/** `x op ANY (...)` and `x op ALL (...)`. `SOME` is `ANY`. The right side is a query or a list. */
export interface QuantifiedComparison extends NodeBase {
	readonly kind: 'quantifiedComparison';
	readonly expression: Expression;
	/** The operator, such as `['=']`, or `['~~']` for LIKE, `['!~~']` for NOT LIKE, `['~~*']` for ILIKE and `['~~~']` for GLOB. */
	readonly operator: QualifiedName;
	readonly quantifier: 'any' | 'all';
	readonly query: SelectStatement | null;
	readonly list: Expression | null;
}

/** `x IS [NOT] OF (types)`, which only the legacy parser reads. */
export interface IsOfType extends NodeBase {
	readonly kind: 'isOfType';
	readonly expression: Expression;
	readonly types: readonly Type[];
	readonly isNegated: boolean;
}

/** `(a, b) OVERLAPS (c, d)`, which only the legacy parser reads. */
export interface Overlaps extends NodeBase {
	readonly kind: 'overlaps';
	readonly left: RowConstructor;
	readonly right: RowConstructor;
}

export interface ExistsExpression extends SharedExistsExpression<DuckdbNodes> {}

export interface ScalarSubquery extends SharedScalarSubquery<DuckdbNodes> {}

/** `ARRAY(SELECT ...)`, the list of the values of the query. */
export interface ArraySubquery extends NodeBase {
	readonly kind: 'arraySubquery';
	readonly query: SelectStatement;
}

/** `ROW(a, b)`, `(a, b)` and `(a,)`. */
export interface RowConstructor extends SharedRowConstructor<DuckdbNodes> {}

/** `[a, b]`. */
export interface ListLiteral extends NodeBase {
	readonly kind: 'listLiteral';
	readonly items: readonly Expression[];
}

/** `ARRAY[a, b]`, which DuckDB 2.0 builds with the function array_constructor and not as a list literal. */
export interface ArrayConstructor extends NodeBase {
	readonly kind: 'arrayConstructor';
	readonly elements: readonly Expression[];
}

/** `name: value` in a struct literal. A name in quotes is the name. */
export interface StructField extends NodeBase {
	readonly kind: 'structField';
	readonly name: string;
	readonly value: Expression;
}

/** `{'a': 1, b: 2}`. */
export interface StructLiteral extends NodeBase {
	readonly kind: 'structLiteral';
	readonly fields: readonly StructField[];
}

/** `key: value` in a map literal. */
export interface MapEntry extends NodeBase {
	readonly kind: 'mapEntry';
	readonly key: Expression;
	readonly value: Expression;
}

/** `MAP {key: value, ...}`. */
export interface MapLiteral extends NodeBase {
	readonly kind: 'mapLiteral';
	readonly entries: readonly MapEntry[];
}

/** `[expression FOR x IN list IF condition]`. */
export interface ListComprehension extends NodeBase {
	readonly kind: 'listComprehension';
	readonly expression: Expression;
	readonly variables: readonly string[];
	readonly list: Expression;
	readonly condition: Expression | null;
}

/** `LAMBDA x, y: body`. */
export interface Lambda extends NodeBase {
	readonly kind: 'lambda';
	readonly parameters: readonly string[];
	readonly body: Expression;
}

/** `x[i]`. */
export interface Subscript extends NodeBase {
	readonly kind: 'subscript';
	readonly expression: Expression;
	readonly index: Expression;
}

/** `x[a:b]` and `x[a:b:step]`. A missing bound is null. `x[a:-:b]` has a null upper bound. */
export interface Slice extends NodeBase {
	readonly kind: 'slice';
	readonly expression: Expression;
	readonly lower: Expression | null;
	readonly upper: Expression | null;
	readonly step: Expression | null;
}

/** `(x).name`: a field of a struct value. `a.b` of names alone is a column reference. */
export interface FieldAccess extends NodeBase {
	readonly kind: 'fieldAccess';
	readonly expression: Expression;
	readonly field: string;
}

/** `DEFAULT` as a value, such as in VALUES of INSERT. */
export interface DefaultValue extends NodeBase {
	readonly kind: 'default';
}

export interface CaseExpression extends SharedCaseExpression<DuckdbNodes> {}

export interface WhenClause extends SharedWhenClause<DuckdbNodes> {}

/** `CAST(x AS t)`, `TRY_CAST(x AS t)`, `x::t` and a typed literal such as `DATE '2020-01-01'`. */
export interface CastExpression extends SharedCastExpression<DuckdbNodes> {
	/** True for TRY_CAST, which gives NULL when the value does not convert. */
	readonly isTry: boolean;
}

/** `x COLLATE name`. */
export interface CollateExpression extends SharedCollateExpression<DuckdbNodes> {}

/** `x AT TIME ZONE zone`. */
export interface AtTimeZone extends NodeBase {
	readonly kind: 'atTimeZone';
	readonly expression: Expression;
	readonly zone: Expression;
}

/** The unit of an interval, such as `day` or `dayToSecond`. A plural word is the singular unit. */
export type IntervalUnit =
	| 'year'
	| 'month'
	| 'day'
	| 'hour'
	| 'minute'
	| 'second'
	| 'millisecond'
	| 'microsecond'
	| 'week'
	| 'quarter'
	| 'decade'
	| 'century'
	| 'millennium'
	| 'yearToMonth'
	| 'dayToHour'
	| 'dayToMinute'
	| 'dayToSecond'
	| 'hourToMinute'
	| 'hourToSecond'
	| 'minuteToSecond';

/** `INTERVAL 3 DAY`, `INTERVAL '3' DAY` and `INTERVAL (x) DAY`. `INTERVAL '3 days'` without a unit is a cast. */
export interface IntervalExpression extends NodeBase {
	readonly kind: 'interval';
	readonly value: Expression;
	readonly unit: IntervalUnit;
}

/** `COALESCE(a, b)`. */
export interface CoalesceExpression extends NodeBase {
	readonly kind: 'coalesce';
	readonly arguments: readonly Expression[];
}

/** `GROUPING(a, b)` and `GROUPING_ID(a, b)`, which DuckDB reads as one function. */
export interface GroupingExpression extends NodeBase {
	readonly kind: 'grouping';
	readonly arguments: readonly Expression[];
}

/** `COLLATION FOR (x)` and `TREAT(x AS t)`, which only the legacy parser reads. */
export interface CollationFor extends NodeBase {
	readonly kind: 'collationFor';
	readonly expression: Expression;
}

export interface TreatExpression extends NodeBase {
	readonly kind: 'treat';
	readonly expression: Expression;
	readonly type: Type;
}

/** `name := value` and `name => value` in a call. */
export interface NamedArgument extends NodeBase {
	readonly kind: 'namedArgument';
	readonly name: string;
	readonly value: Expression;
}

export type FunctionArgument = Expression | NamedArgument;

/**
 * `f(x)` and aggregate and window calls. A method call `x.f(y)` on an expression is `f(x, y)`, as DuckDB reads it. On a
 * name, `a.f()` is the function `f` of the schema `a`, because only the catalog tells a schema from a column there.
 * The special forms of the SQL standard are calls of the DuckDB functions: `EXTRACT(year FROM x)` is
 * `date_part('year', x)`, with a field word in lower case, `POSITION(a IN b)` is `position(b, a)`, `SUBSTRING(a FROM b FOR c)` is `substring(a, b, c)`,
 * `OVERLAY(a PLACING b FROM c FOR d)` is `overlay(a, b, c, d)`, `TRIM(LEADING x FROM y)` is `ltrim(y, x)` and `NULLIF(a, b)` is a call too.
 * `f(*)` with a plain star has `hasStar` and no arguments.
 */
export interface FunctionCall extends SharedFunctionCall<DuckdbNodes> {
	/** The `ORDER BY` inside the argument list. */
	readonly orderBy: readonly SortItem[];
	readonly filter: Expression | null;
	/** The `ORDER BY` of `WITHIN GROUP (...)`. */
	readonly withinGroup: readonly SortItem[];
	readonly nullTreatment: 'ignoreNulls' | 'respectNulls' | null;
	/** True for `EXPORT_STATE`, which gives the state of the aggregate. */
	readonly isExportState: boolean;
	/** The `VARIADIC` argument, or null. */
	readonly variadic: FunctionArgument | null;
}

/** `ORDER BY` item. A missing direction and a missing NULLS order are null, because settings of DuckDB decide them. */
export interface SortItem extends SharedSortItem<DuckdbNodes> {
	readonly direction: 'asc' | 'desc' | null;
	readonly nulls: 'first' | 'last' | null;
	/** The operator of `USING op`, which only the legacy parser reads, or null. */
	readonly usingOperator: QualifiedName | null;
}

export interface WindowSpecification extends SharedWindowSpecification<DuckdbNodes> {}

/** A frame with one bound has the implied end `CURRENT ROW`. */
export interface WindowFrame extends SharedWindowFrame<DuckdbNodes> {
	readonly exclusion: FrameExclusion;
	readonly unit: 'rows' | 'range' | 'groups';
}

export interface FrameBound extends SharedFrameBound<DuckdbNodes> {}

export interface WindowDefinition extends SharedWindowDefinition<DuckdbNodes> {}

/**
 * A type by name, with its modifiers, such as `DECIMAL(10, 2)`. A keyword type has the name that DuckDB gives it:
 * `INT` and `INTEGER` are `INTEGER`, `REAL` is `FLOAT`, `DOUBLE PRECISION` is `DOUBLE`, `DEC` and `NUMERIC` are `DECIMAL`,
 * the character types are `VARCHAR`, `TIMESTAMP WITH TIME ZONE` keeps its words, and `ROW` is a struct. A type of a name
 * keeps its spelling, such as `int4`. `SETOF` adds nothing.
 */
export interface TypeName extends NodeBase {
	readonly kind: 'typeName';
	readonly name: QualifiedName;
	readonly modifiers: readonly Expression[];
}

/** `name type` of a STRUCT or UNION type. */
export interface TypeField extends NodeBase {
	readonly kind: 'typeField';
	readonly name: string;
	readonly type: Type;
}

/** `STRUCT(a INTEGER, ...)` and `ROW(...)`. `STRUCT` alone has no fields. */
export interface StructType extends NodeBase {
	readonly kind: 'structType';
	readonly fields: readonly TypeField[];
}

/** `UNION(a INTEGER, ...)`. */
export interface UnionType extends NodeBase {
	readonly kind: 'unionType';
	readonly fields: readonly TypeField[];
}

/** `MAP(key, value)`. `MAP` alone has no types. */
export interface MapType extends NodeBase {
	readonly kind: 'mapType';
	readonly types: readonly Type[];
}

/** `TUPLE(types)`. */
export interface TupleType extends NodeBase {
	readonly kind: 'tupleType';
	readonly types: readonly Type[];
}

/** `type[]` and `type ARRAY`: a list of any length. */
export interface ListType extends NodeBase {
	readonly kind: 'listType';
	readonly elementType: Type;
}

/** `type[n]` and `type ARRAY[n]`: an array of a fixed length. */
export interface ArrayType extends NodeBase {
	readonly kind: 'arrayType';
	readonly elementType: Type;
	readonly size: Expression;
}

/** `ENUM ('a', 'b')` as a type of CREATE TYPE, and `ENUM (SELECT ...)` with the values of a query. */
export interface EnumType extends NodeBase {
	readonly kind: 'enumType';
	readonly values: readonly Expression[];
	readonly query: SelectStatement | null;
}

/** `t.c%TYPE`: the type of a column, which only the legacy parser reads in a definition. */
export interface ColumnTypeReference extends NodeBase {
	readonly kind: 'columnTypeReference';
	readonly name: QualifiedName;
}

export type Type = TypeName | StructType | UnionType | MapType | TupleType | ListType | ArrayType | EnumType | ColumnTypeReference;

export type Expression =
	| IntegerLiteral
	| NumericLiteral
	| StringLiteral
	| BitStringLiteral
	| HexStringLiteral
	| BooleanLiteral
	| NullLiteral
	| ColumnReference
	| AllColumns
	| ColumnsExpression
	| UnpackExpression
	| Parameter
	| PositionalReference
	| BinaryExpression
	| UnaryExpression
	| PostfixExpression
	| AndExpression
	| OrExpression
	| NotExpression
	| NullTest
	| BooleanTest
	| DistinctFrom
	| LikeExpression
	| PatternMatch
	| BetweenExpression
	| InList
	| InSubquery
	| InExpression
	| QuantifiedComparison
	| IsOfType
	| Overlaps
	| ExistsExpression
	| ScalarSubquery
	| ArraySubquery
	| RowConstructor
	| ListLiteral
	| ArrayConstructor
	| StructLiteral
	| MapLiteral
	| ListComprehension
	| Lambda
	| Subscript
	| Slice
	| FieldAccess
	| DefaultValue
	| CaseExpression
	| CastExpression
	| CollateExpression
	| AtTimeZone
	| IntervalExpression
	| CoalesceExpression
	| GroupingExpression
	| CollationFor
	| TreatExpression
	| FunctionCall;
