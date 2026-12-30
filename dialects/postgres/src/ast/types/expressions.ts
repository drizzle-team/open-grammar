export type {
	AllColumns,
	BooleanLiteral,
	ColumnReference,
	IntegerLiteral,
	NullLiteral,
	NumericLiteral,
	Parameter,
	StringLiteral,
	WindowReference,
} from '../../../../../shared/ast/expressions.ts';
import type {
	intervalFields,
	jsonQuotes,
	jsonWrapper,
	KindsOf,
	NodeOf,
	normalForm,
	quantifier,
	sqlValueFunctionName,
} from '../schema.ts';
import type { PostgresNodes } from './nodes.ts';

/**
 * A type name in its canonical form. The SQL keyword types use the internal names that `gram.y`
 * gives them: `int` and `integer` are `['int4']`, `boolean` is `['bool']`, `varchar` is `['varchar']`,
 * `char` is `['bpchar']`, `timestamp with time zone` is `['timestamptz']`.
 */
export interface TypeName extends NodeOf<'typeName'> {}

export type IntervalFields = (typeof intervalFields)[number];

export interface BitStringLiteral extends NodeOf<'bitStringLiteral'> {}

export type Literal = PostgresNodes[KindsOf<'literal'>];

/** Field selections and subscripts on an expression, such as `(row).field`, `arr[1]` or `(f(x)).*`. */
export interface Indirection extends NodeOf<'indirection'> {}

export interface FieldSelection extends NodeOf<'fieldSelection'> {}

/** `.*` after an expression. */
export interface AllFieldsSelection extends NodeOf<'allFieldsSelection'> {}

export interface Subscript extends NodeOf<'subscript'> {}

/** `[lower:upper]`. A missing bound is null. */
export interface Slice extends NodeOf<'slice'> {}

export type IndirectionStep = PostgresNodes[KindsOf<'indirectionStep'>];

/**
 * An operator with two operands, including the comparisons. The operator is a qualified name:
 * `a + b` has `['+']`, `a OPERATOR(pg_catalog.+) b` has `['pg_catalog', '+']`. `!=` is `<>`.
 */
export interface BinaryExpression extends NodeOf<'binaryExpression'> {}

/** A prefix operator. A minus before a numeric literal is folded into the literal. */
export interface UnaryExpression extends NodeOf<'unaryExpression'> {}

/** A chain of `AND`, flattened into one list of at least two operands. */
export interface AndExpression extends NodeOf<'and'> {}

export interface OrExpression extends NodeOf<'or'> {}

export interface NotExpression extends NodeOf<'not'> {}

/** `IS [NOT] NULL`, `ISNULL`, `NOTNULL`. */
export interface NullTest extends NodeOf<'nullTest'> {}

/** `IS [NOT] TRUE`, `IS [NOT] FALSE`, `IS [NOT] UNKNOWN`. */
export interface BooleanTest extends NodeOf<'booleanTest'> {}

/** `IS [NOT] DISTINCT FROM`. */
export interface DistinctFrom extends NodeOf<'distinctFrom'> {}

/** `IS [NOT] DOCUMENT`. */
export interface DocumentTest extends NodeOf<'documentTest'> {}

export type NormalForm = (typeof normalForm)[number];

/** `IS [NOT] [form] NORMALIZED`. A missing form is `nfc`. */
export interface NormalizedTest extends NodeOf<'normalizedTest'> {}

/** `IS [NOT] JSON [VALUE | ARRAY | OBJECT | SCALAR] [WITH | WITHOUT UNIQUE [KEYS]]`. `IS JSON` is `value`. */
export interface JsonTest extends NodeOf<'jsonTest'> {}

/** `[NOT] LIKE` and `[NOT] ILIKE`. */
export interface LikeExpression extends NodeOf<'like'> {}

/** `[NOT] SIMILAR TO`. */
export interface SimilarToExpression extends NodeOf<'similarTo'> {}

/** `[NOT] BETWEEN [SYMMETRIC | ASYMMETRIC]`. */
export interface BetweenExpression extends NodeOf<'between'> {}

/** `x [NOT] IN (a, b)`. */
export interface InList extends NodeOf<'inList'> {}

/** `x [NOT] IN (SELECT ...)`. */
export interface InSubquery extends NodeOf<'inSubquery'> {}

export type Quantifier = (typeof quantifier)[number];

/**
 * `x op ANY (SELECT ...)` and `x op ALL (SELECT ...)`. `SOME` is `any`.
 * `LIKE`, `NOT LIKE`, `ILIKE` and `NOT ILIKE` as the operator are `~~`, `!~~`, `~~*` and `!~~*`.
 */
export interface SubqueryComparison extends NodeOf<'subqueryComparison'> {}

/** `x op ANY (array)` and `x op ALL (array)`, with the operators as in `SubqueryComparison`. */
export interface ArrayComparison extends NodeOf<'arrayComparison'> {}

export interface ExistsExpression extends NodeOf<'exists'> {}

/** A subquery in an expression that gives one value. */
export interface ScalarSubquery extends NodeOf<'scalarSubquery'> {}

/** `ARRAY(SELECT ...)`. */
export interface ArraySubquery extends NodeOf<'arraySubquery'> {}

/** `ARRAY[...]`. The inner brackets of `ARRAY[[1, 2], [3, 4]]` are array constructors too. */
export interface ArrayConstructor extends NodeOf<'arrayConstructor'> {}

/** `ROW(a, b)`, `ROW()` and `(a, b)`. */
export interface RowConstructor extends NodeOf<'row'> {}

/** `(a, b) OVERLAPS (c, d)`. */
export interface OverlapsExpression extends NodeOf<'overlaps'> {}

/** `GROUPING(a, b)`. */
export interface GroupingExpression extends NodeOf<'grouping'> {}

export interface CaseExpression extends NodeOf<'case'> {}

export interface WhenClause extends NodeOf<'whenClause'> {}

/** `CAST(x AS t)`, `x::t` and a typed literal such as `date '2020-01-01'` or `interval '1' day`. */
export interface CastExpression extends NodeOf<'cast'> {}

/** `TREAT(x AS t)`. */
export interface TreatExpression extends NodeOf<'treat'> {}

export interface CollateExpression extends NodeOf<'collate'> {}

export interface AtTimeZone extends NodeOf<'atTimeZone'> {}

/** `x AT LOCAL`: the value in the time zone of the session. */
export interface AtLocal extends NodeOf<'atLocal'> {}

/** `DEFAULT` in a value list, such as `VALUES (DEFAULT)` or `SET a = DEFAULT`. */
export interface DefaultValue extends NodeOf<'default'> {}

/** `f(x)` and aggregate and window calls. */
export interface FunctionCall extends NodeOf<'functionCall'> {}

/** `name => value` and `name := value`. */
export interface NamedArgument extends NodeOf<'namedArgument'> {}

export type FunctionArgument = PostgresNodes[KindsOf<'functionArgument'>];

export type SqlValueFunctionName = (typeof sqlValueFunctionName)[number];

/** `CURRENT_DATE`, `CURRENT_TIMESTAMP(3)`, `CURRENT_USER` and the other keyword functions. `USER`, `CURRENT_USER` and `CURRENT_ROLE` give different column names, so they stay apart. */
export interface SqlValueFunction extends NodeOf<'sqlValueFunction'> {}

/** `EXTRACT(field FROM source)`. The field is in lower case, also when written as a string or a quoted name. */
export interface ExtractExpression extends NodeOf<'extract'> {}

/** `OVERLAY(x PLACING y FROM start [FOR length])`. The form with commas is a function call of `pg_catalog.overlay`. */
export interface OverlayExpression extends NodeOf<'overlay'> {}

/** `POSITION(substring IN string)`. */
export interface PositionExpression extends NodeOf<'position'> {}

/** `SUBSTRING(x FROM start FOR length)` in any order of the clauses. The form with commas is a function call of `pg_catalog.substring`. */
export interface SubstringExpression extends NodeOf<'substring'> {}

/** `SUBSTRING(x SIMILAR pattern ESCAPE escape)`. */
export interface SubstringSimilarExpression extends NodeOf<'substringSimilar'> {}

/**
 * `TRIM([BOTH | LEADING | TRAILING] [characters] FROM x)` and `TRIM(x [, characters])`.
 * A missing side is `both`. The arguments are the expressions after FROM, or all expressions when there is no FROM.
 */
export interface TrimExpression extends NodeOf<'trim'> {}

export interface CoalesceExpression extends NodeOf<'coalesce'> {}

export interface GreatestExpression extends NodeOf<'greatest'> {}

export interface LeastExpression extends NodeOf<'least'> {}

export interface NullIfExpression extends NodeOf<'nullIf'> {}

/** `COLLATION FOR (x)`. */
export interface CollationFor extends NodeOf<'collationFor'> {}

/** `NORMALIZE(x [, form])`. A missing form is `nfc`. */
export interface NormalizeExpression extends NodeOf<'normalize'> {}

/** `MERGE_ACTION()`. */
export interface MergeActionFunction extends NodeOf<'mergeAction'> {}

export interface XmlConcat extends NodeOf<'xmlConcat'> {}

export interface XmlElement extends NodeOf<'xmlElement'> {}

/** An item of `XMLATTRIBUTES(...)` or `XMLFOREST(...)`: `value [AS name]`. */
export interface LabeledExpression extends NodeOf<'labeledExpression'> {}

/** `XMLEXISTS(query PASSING document)`. `BY REF` and `BY VALUE` have no effect and are dropped. */
export interface XmlExists extends NodeOf<'xmlExists'> {}

export interface XmlForest extends NodeOf<'xmlForest'> {}

/** `XMLPARSE(DOCUMENT | CONTENT x [PRESERVE | STRIP WHITESPACE])`. */
export interface XmlParse extends NodeOf<'xmlParse'> {}

/** `XMLPI(NAME name [, content])`. */
export interface XmlProcessingInstruction extends NodeOf<'xmlProcessingInstruction'> {}

/** `XMLROOT(x, VERSION v [, STANDALONE ...])`. `VERSION NO VALUE` is a null version. */
export interface XmlRoot extends NodeOf<'xmlRoot'> {}

/** `XMLSERIALIZE(DOCUMENT | CONTENT x AS type [[NO] INDENT])`. */
export interface XmlSerialize extends NodeOf<'xmlSerialize'> {}

/** `FORMAT JSON [ENCODING name]`. The encoding is in lower case. */
export interface JsonFormat extends NodeOf<'jsonFormat'> {}

/** An input value of a SQL/JSON function with its optional `FORMAT` clause. */
export interface JsonInput extends NodeOf<'jsonInput'> {}

/** `RETURNING type [FORMAT JSON]`. */
export interface JsonReturning extends NodeOf<'jsonReturning'> {}

/** `key VALUE value` and `key : value`. */
export interface JsonKeyValue extends NodeOf<'jsonKeyValue'> {}

/** An item of `PASSING`: `value AS name`. */
export interface JsonArgument extends NodeOf<'jsonArgument'> {}

/** `ERROR`, `NULL`, `DEFAULT x` and the other behaviors of `ON EMPTY` and `ON ERROR`. `EMPTY` is `emptyArray`. */
export interface JsonBehavior extends NodeOf<'jsonBehavior'> {}

/**
 * `WITHOUT [ARRAY] WRAPPER` is `none`. `WITH [ARRAY] WRAPPER` is `unconditional`.
 * A missing clause is null, because a JSON_TABLE column without the clause works as JSON_VALUE.
 */
export type JsonWrapper = (typeof jsonWrapper)[number];

/** `KEEP QUOTES [ON SCALAR STRING]` is `keep`. A missing clause is null, as for `JsonWrapper`. */
export type JsonQuotes = (typeof jsonQuotes)[number];

/** `JSON_OBJECT(key VALUE value, ...)`. `NULL ON NULL` is the default, so `isAbsentOnNull` is false unless `ABSENT ON NULL` is written. */
export interface JsonObjectConstructor extends NodeOf<'jsonObject'> {}

/** `JSON_ARRAY(value, ...)`. `ABSENT ON NULL` is the default, so `isAbsentOnNull` is true unless `NULL ON NULL` is written. */
export interface JsonArrayConstructor extends NodeOf<'jsonArray'> {}

/** `JSON_ARRAY(SELECT ...)`. */
export interface JsonArrayQuery extends NodeOf<'jsonArrayQuery'> {}

/** `JSON(x [WITH UNIQUE KEYS])`. */
export interface JsonParse extends NodeOf<'jsonParse'> {}

export interface JsonScalar extends NodeOf<'jsonScalar'> {}

export interface JsonSerialize extends NodeOf<'jsonSerialize'> {}

export interface JsonQuery extends NodeOf<'jsonQuery'> {}

export interface JsonValue extends NodeOf<'jsonValue'> {}

export interface JsonExists extends NodeOf<'jsonExists'> {}

export interface JsonObjectAggregate extends NodeOf<'jsonObjectAggregate'> {}

export interface JsonArrayAggregate extends NodeOf<'jsonArrayAggregate'> {}

/** `ORDER BY` item. */
export interface SortItem extends NodeOf<'sortItem'> {}

/** `OVER (...)` and the part in parentheses of `WINDOW w AS (...)`. */
export interface WindowSpecification extends NodeOf<'windowSpecification'> {}

/** A frame such as `ROWS BETWEEN 1 PRECEDING AND CURRENT ROW`. A frame with one bound has the implied end `CURRENT ROW`. */
export interface WindowFrame extends NodeOf<'windowFrame'> {}

export interface FrameBound extends NodeOf<'frameBound'> {}

/** An item of the `WINDOW` clause. */
export interface WindowDefinition extends NodeOf<'windowDefinition'> {}

export type SpecialFunction = PostgresNodes[KindsOf<'specialFunction'>];

/** What `func_expr_windowless` gives: a call without `OVER`, as in FROM and in index definitions. */
export type FunctionExpression = PostgresNodes[KindsOf<'functionExpression'>];

export type Expression = PostgresNodes[KindsOf<'expression'>];
