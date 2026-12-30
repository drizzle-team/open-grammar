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
import type { DuckdbNodes } from './nodes.ts';

/** `B'0101'`. */
export interface BitStringLiteral extends NodeOf<'bitStringLiteral'> {}

/** `X'1F'`, a blob. */
export interface HexStringLiteral extends NodeOf<'hexStringLiteral'> {}

/**
 * `?`, `?2`, `$2` and `$name`. `?` takes the number after the one before it. A named parameter has the number of its
 * first use among the named parameters.
 */
export interface Parameter extends NodeOf<'parameter'> {}

/** `#2`, the column at a place of the select list. */
export interface PositionalReference extends NodeOf<'positionalReference'> {}

/** `name AS new_name` in `* RENAME (...)`. */
export interface StarRename extends NodeOf<'starRename'> {}

/** `expression AS name` in `* REPLACE (...)`. */
export interface StarReplace extends NodeOf<'starReplace'> {}

/** `*` and `t.*`, with `EXCLUDE`, `REPLACE` and `RENAME`. `EXCEPT` is `EXCLUDE`. */
export interface AllColumns extends NodeOf<'allColumns'> {}

/** `COLUMNS(x)`: the columns that a pattern, a list, a lambda or a star picks. `COLUMNS(*)` has an `allColumns`. */
export interface ColumnsExpression extends NodeOf<'columns'> {}

/** `UNPACK(x)` and `*COLUMNS(x)`, which give the fields or the columns as separate items. */
export interface UnpackExpression extends NodeOf<'unpack'> {}

/**
 * An operator with two operands. `==` is `=`, `!=` is `<>`, and the operator keeps its text otherwise, such as `->`,
 * `->>`, `~~`, `//` and `**`. `->` stays an operator, because DuckDB decides by the call whether it is a lambda.
 */
export interface BinaryExpression extends NodeOf<'binaryExpression'> {}

/** A prefix operator, such as `-x`, `~x` and `!x`. A minus before a number is folded into the number. */
export interface UnaryExpression extends NodeOf<'unaryExpression'> {}

/** A postfix operator: `x!` and an operator after its operand. */
export interface PostfixExpression extends NodeOf<'postfixExpression'> {}

export interface AndExpression extends NodeOf<'and'> {}

export interface OrExpression extends NodeOf<'or'> {}

export interface NotExpression extends NodeOf<'not'> {}

/** `IS [NOT] NULL`, `ISNULL`, `NOTNULL` and `NOT NULL`. */
export interface NullTest extends NodeOf<'nullTest'> {}

/** `IS [NOT] TRUE`, `IS [NOT] FALSE` and `IS [NOT] UNKNOWN`. */
export interface BooleanTest extends NodeOf<'booleanTest'> {}

/** `IS [NOT] DISTINCT FROM`. */
export interface DistinctFrom extends NodeOf<'distinctFrom'> {}

/** `[NOT] LIKE` and `[NOT] ILIKE`. */
export interface LikeExpression extends NodeOf<'like'> {}

/** `[NOT] GLOB` and `[NOT] SIMILAR TO`. DuckDB calls the function of the operator, so these are no LIKE. */
export interface PatternMatch extends NodeOf<'patternMatch'> {}

/** `[NOT] BETWEEN [SYMMETRIC]`. `ASYMMETRIC` adds nothing. */
export interface BetweenExpression extends NodeOf<'between'> {}

/** `x [NOT] IN (a, b)`. The list can be empty. */
export interface InList extends NodeOf<'inList'> {}

export interface InSubquery extends NodeOf<'inSubquery'> {}

/** `x [NOT] IN list`, where the list is one expression, such as a column or `[1, 2]`. */
export interface InExpression extends NodeOf<'inExpression'> {}

/** `x op ANY (...)` and `x op ALL (...)`. `SOME` is `ANY`. The right side is a query or a list. */
export interface QuantifiedComparison extends NodeOf<'quantifiedComparison'> {}

/** `x IS [NOT] OF (types)`, which only the legacy parser reads. */
export interface IsOfType extends NodeOf<'isOfType'> {}

/** `(a, b) OVERLAPS (c, d)`, which only the legacy parser reads. */
export interface Overlaps extends NodeOf<'overlaps'> {}

export interface ExistsExpression extends NodeOf<'exists'> {}

export interface ScalarSubquery extends NodeOf<'scalarSubquery'> {}

/** `ARRAY(SELECT ...)`, the list of the values of the query. */
export interface ArraySubquery extends NodeOf<'arraySubquery'> {}

/** `ROW(a, b)`, `(a, b)` and `(a,)`. */
export interface RowConstructor extends NodeOf<'row'> {}

/** `[a, b]`. */
export interface ListLiteral extends NodeOf<'listLiteral'> {}

/** `ARRAY[a, b]`, which DuckDB 2.0 builds with the function array_constructor and not as a list literal. */
export interface ArrayConstructor extends NodeOf<'arrayConstructor'> {}

/** `name: value` in a struct literal. A name in quotes is the name. */
export interface StructField extends NodeOf<'structField'> {}

/** `{'a': 1, b: 2}`. */
export interface StructLiteral extends NodeOf<'structLiteral'> {}

/** `key: value` in a map literal. */
export interface MapEntry extends NodeOf<'mapEntry'> {}

/** `MAP {key: value, ...}`. */
export interface MapLiteral extends NodeOf<'mapLiteral'> {}

/** `[expression FOR x IN list IF condition]`. */
export interface ListComprehension extends NodeOf<'listComprehension'> {}

/** `LAMBDA x, y: body`. */
export interface Lambda extends NodeOf<'lambda'> {}

/** `x[i]`. */
export interface Subscript extends NodeOf<'subscript'> {}

/** `x[a:b]` and `x[a:b:step]`. A missing bound is null. `x[a:-:b]` has a null upper bound. */
export interface Slice extends NodeOf<'slice'> {}

/** `(x).name`: a field of a struct value. `a.b` of names alone is a column reference. */
export interface FieldAccess extends NodeOf<'fieldAccess'> {}

/** `DEFAULT` as a value, such as in VALUES of INSERT. */
export interface DefaultValue extends NodeOf<'default'> {}

export interface CaseExpression extends NodeOf<'case'> {}

export interface WhenClause extends NodeOf<'whenClause'> {}

/** `CAST(x AS t)`, `TRY_CAST(x AS t)`, `x::t` and a typed literal such as `DATE '2020-01-01'`. */
export interface CastExpression extends NodeOf<'cast'> {}

/** `x COLLATE name`. */
export interface CollateExpression extends NodeOf<'collate'> {}

/** `x AT TIME ZONE zone`. */
export interface AtTimeZone extends NodeOf<'atTimeZone'> {}

/** The unit of an interval, such as `day` or `dayToSecond`. A plural word is the singular unit. */
export type IntervalUnit = (typeof intervalUnit)[number];

/** `INTERVAL 3 DAY`, `INTERVAL '3' DAY` and `INTERVAL (x) DAY`. `INTERVAL '3 days'` without a unit is a cast. */
export interface IntervalExpression extends NodeOf<'interval'> {}

/** `COALESCE(a, b)`. */
export interface CoalesceExpression extends NodeOf<'coalesce'> {}

/** `GROUPING(a, b)` and `GROUPING_ID(a, b)`, which DuckDB reads as one function. */
export interface GroupingExpression extends NodeOf<'grouping'> {}

/** `COLLATION FOR (x)` and `TREAT(x AS t)`, which only the legacy parser reads. */
export interface CollationFor extends NodeOf<'collationFor'> {}

export interface TreatExpression extends NodeOf<'treat'> {}

/** `name := value` and `name => value` in a call. */
export interface NamedArgument extends NodeOf<'namedArgument'> {}

export type FunctionArgument = DuckdbNodes[KindsOf<'functionArgument'>];

/**
 * `f(x)` and aggregate and window calls. A method call `x.f(y)` on an expression is `f(x, y)`, as DuckDB reads it. On a
 * name, `a.f()` is the function `f` of the schema `a`, because only the catalog tells a schema from a column there.
 * The special forms of the SQL standard are calls of the DuckDB functions: `EXTRACT(year FROM x)` is
 * `date_part('year', x)`, with a field word in lower case, `POSITION(a IN b)` is `position(b, a)`, `SUBSTRING(a FROM b FOR c)` is `substring(a, b, c)`,
 * `OVERLAY(a PLACING b FROM c FOR d)` is `overlay(a, b, c, d)`, `TRIM(LEADING x FROM y)` is `ltrim(y, x)` and `NULLIF(a, b)` is a call too.
 * `f(*)` with a plain star has `hasStar` and no arguments.
 */
export interface FunctionCall extends NodeOf<'functionCall'> {}

/** `ORDER BY` item. A missing direction and a missing NULLS order are null, because settings of DuckDB decide them. */
export interface SortItem extends NodeOf<'sortItem'> {}

export interface WindowSpecification extends NodeOf<'windowSpecification'> {}

/** A frame with one bound has the implied end `CURRENT ROW`. */
export interface WindowFrame extends NodeOf<'windowFrame'> {}

export interface FrameBound extends NodeOf<'frameBound'> {}

export interface WindowDefinition extends NodeOf<'windowDefinition'> {}

/**
 * A type by name, with its modifiers, such as `DECIMAL(10, 2)`. A keyword type has the name that DuckDB gives it:
 * `INT` and `INTEGER` are `INTEGER`, `REAL` is `FLOAT`, `DOUBLE PRECISION` is `DOUBLE`, `DEC` and `NUMERIC` are `DECIMAL`,
 * the character types are `VARCHAR`, `TIMESTAMP WITH TIME ZONE` keeps its words, and `ROW` is a struct. A type of a name
 * keeps its spelling, such as `int4`. `SETOF` adds nothing.
 */
export interface TypeName extends NodeOf<'typeName'> {}

/** `name type` of a STRUCT or UNION type. */
export interface TypeField extends NodeOf<'typeField'> {}

/** `STRUCT(a INTEGER, ...)` and `ROW(...)`. `STRUCT` alone has no fields. */
export interface StructType extends NodeOf<'structType'> {}

/** `UNION(a INTEGER, ...)`. */
export interface UnionType extends NodeOf<'unionType'> {}

/** `MAP(key, value)`. `MAP` alone has no types. */
export interface MapType extends NodeOf<'mapType'> {}

/** `TUPLE(types)`. */
export interface TupleType extends NodeOf<'tupleType'> {}

/** `type[]` and `type ARRAY`: a list of any length. */
export interface ListType extends NodeOf<'listType'> {}

/** `type[n]` and `type ARRAY[n]`: an array of a fixed length. */
export interface ArrayType extends NodeOf<'arrayType'> {}

/** `ENUM ('a', 'b')` as a type of CREATE TYPE, and `ENUM (SELECT ...)` with the values of a query. */
export interface EnumType extends NodeOf<'enumType'> {}

/** `t.c%TYPE`: the type of a column, which only the legacy parser reads in a definition. */
export interface ColumnTypeReference extends NodeOf<'columnTypeReference'> {}

export type Type = DuckdbNodes[KindsOf<'type'>];

export type Expression = DuckdbNodes[KindsOf<'expression'>];
