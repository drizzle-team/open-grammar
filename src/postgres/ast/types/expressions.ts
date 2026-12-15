import type { NodeBase, QualifiedName } from './node.ts';
import type { SelectStatement } from './queries.ts';

/**
 * A type name in its canonical form. The SQL keyword types use the internal names that `gram.y`
 * gives them: `int` and `integer` are `['int4']`, `boolean` is `['bool']`, `varchar` is `['varchar']`,
 * `char` is `['bpchar']`, `timestamp with time zone` is `['timestamptz']`.
 */
export interface TypeName extends NodeBase {
	readonly kind: 'typeName';
	readonly name: QualifiedName;
	/** The type modifiers, such as the length of `varchar(20)` or the precision of `timestamp(3)` and `interval second(3)`. */
	readonly modifiers: readonly Expression[];
	/** One entry per array dimension: the written size, or null for `[]` and `ARRAY`. */
	readonly arrayBounds: readonly (number | null)[];
	readonly isSetOf: boolean;
	/** The fields of an interval type, such as `dayToSecond` for `interval day to second`. */
	readonly intervalFields: IntervalFields | null;
	/** True for `name%TYPE`, where `name` is a column whose type is copied. */
	readonly isColumnTypeReference: boolean;
}

export type IntervalFields =
	| 'year'
	| 'month'
	| 'day'
	| 'hour'
	| 'minute'
	| 'second'
	| 'yearToMonth'
	| 'dayToHour'
	| 'dayToMinute'
	| 'dayToSecond'
	| 'hourToMinute'
	| 'hourToSecond'
	| 'minuteToSecond';

export interface IntegerLiteral extends NodeBase {
	readonly kind: 'integerLiteral';
	/** The value. The lexer makes an integer that does not fit 32 bits a numeric literal. */
	readonly value: number;
}

export interface NumericLiteral extends NodeBase {
	readonly kind: 'numericLiteral';
	/** The digits as written, without underscores, with a leading `-` for a negative value. */
	readonly value: string;
}

export interface StringLiteral extends NodeBase {
	readonly kind: 'stringLiteral';
	/** The content with quotes removed and escapes applied. */
	readonly value: string;
}

export interface BitStringLiteral extends NodeBase {
	readonly kind: 'bitStringLiteral';
	/** The bits as `0` and `1` characters. `X'1F'` gives `00011111`. */
	readonly value: string;
}

export interface BooleanLiteral extends NodeBase {
	readonly kind: 'booleanLiteral';
	readonly value: boolean;
}

export interface NullLiteral extends NodeBase {
	readonly kind: 'nullLiteral';
}

export type Literal = IntegerLiteral | NumericLiteral | StringLiteral | BitStringLiteral | BooleanLiteral | NullLiteral;

/** A column, such as `a`, `t.a` or `s.t.a`. Subscripts after the name make an `indirection` node around it. */
export interface ColumnReference extends NodeBase {
	readonly kind: 'columnReference';
	readonly name: QualifiedName;
}

/** `*` or `t.*`. The qualifier is empty for a plain `*`. */
export interface AllColumns extends NodeBase {
	readonly kind: 'allColumns';
	readonly qualifier: QualifiedName;
}

/** `$1`. */
export interface Parameter extends NodeBase {
	readonly kind: 'parameter';
	readonly number: number;
}

/** Field selections and subscripts on an expression, such as `(row).field`, `arr[1]` or `(f(x)).*`. */
export interface Indirection extends NodeBase {
	readonly kind: 'indirection';
	readonly base: Expression;
	readonly path: readonly IndirectionStep[];
}

export interface FieldSelection extends NodeBase {
	readonly kind: 'fieldSelection';
	readonly name: string;
}

/** `.*` after an expression. */
export interface AllFieldsSelection extends NodeBase {
	readonly kind: 'allFieldsSelection';
}

export interface Subscript extends NodeBase {
	readonly kind: 'subscript';
	readonly index: Expression;
}

/** `[lower:upper]`. A missing bound is null. */
export interface Slice extends NodeBase {
	readonly kind: 'slice';
	readonly lower: Expression | null;
	readonly upper: Expression | null;
}

export type IndirectionStep = FieldSelection | AllFieldsSelection | Subscript | Slice;

/**
 * An operator with two operands, including the comparisons. The operator is a qualified name:
 * `a + b` has `['+']`, `a OPERATOR(pg_catalog.+) b` has `['pg_catalog', '+']`. `!=` is `<>`.
 */
export interface BinaryExpression extends NodeBase {
	readonly kind: 'binaryExpression';
	readonly operator: QualifiedName;
	readonly left: Expression;
	readonly right: Expression;
}

/** A prefix operator. A minus before a numeric literal is folded into the literal. */
export interface UnaryExpression extends NodeBase {
	readonly kind: 'unaryExpression';
	readonly operator: QualifiedName;
	readonly operand: Expression;
}

/** A chain of `AND`, flattened into one list of at least two operands. */
export interface AndExpression extends NodeBase {
	readonly kind: 'and';
	readonly operands: readonly Expression[];
}

export interface OrExpression extends NodeBase {
	readonly kind: 'or';
	readonly operands: readonly Expression[];
}

export interface NotExpression extends NodeBase {
	readonly kind: 'not';
	readonly operand: Expression;
}

/** `IS [NOT] NULL`, `ISNULL`, `NOTNULL`. */
export interface NullTest extends NodeBase {
	readonly kind: 'nullTest';
	readonly expression: Expression;
	readonly isNegated: boolean;
}

/** `IS [NOT] TRUE`, `IS [NOT] FALSE`, `IS [NOT] UNKNOWN`. */
export interface BooleanTest extends NodeBase {
	readonly kind: 'booleanTest';
	readonly expression: Expression;
	readonly value: 'true' | 'false' | 'unknown';
	readonly isNegated: boolean;
}

/** `IS [NOT] DISTINCT FROM`. */
export interface DistinctFrom extends NodeBase {
	readonly kind: 'distinctFrom';
	readonly left: Expression;
	readonly right: Expression;
	readonly isNegated: boolean;
}

/** `IS [NOT] DOCUMENT`. */
export interface DocumentTest extends NodeBase {
	readonly kind: 'documentTest';
	readonly expression: Expression;
	readonly isNegated: boolean;
}

export type NormalForm = 'nfc' | 'nfd' | 'nfkc' | 'nfkd';

/** `IS [NOT] [form] NORMALIZED`. A missing form is `nfc`. */
export interface NormalizedTest extends NodeBase {
	readonly kind: 'normalizedTest';
	readonly expression: Expression;
	readonly form: NormalForm;
	readonly isNegated: boolean;
}

/** `IS [NOT] JSON [VALUE | ARRAY | OBJECT | SCALAR] [WITH | WITHOUT UNIQUE [KEYS]]`. `IS JSON` is `value`. */
export interface JsonTest extends NodeBase {
	readonly kind: 'jsonTest';
	readonly expression: Expression;
	readonly type: 'value' | 'array' | 'object' | 'scalar';
	readonly hasUniqueKeys: boolean;
	readonly isNegated: boolean;
}

/** `[NOT] LIKE` and `[NOT] ILIKE`. */
export interface LikeExpression extends NodeBase {
	readonly kind: 'like';
	readonly expression: Expression;
	readonly pattern: Expression;
	readonly escape: Expression | null;
	readonly isNegated: boolean;
	readonly isCaseInsensitive: boolean;
}

/** `[NOT] SIMILAR TO`. */
export interface SimilarToExpression extends NodeBase {
	readonly kind: 'similarTo';
	readonly expression: Expression;
	readonly pattern: Expression;
	readonly escape: Expression | null;
	readonly isNegated: boolean;
}

/** `[NOT] BETWEEN [SYMMETRIC | ASYMMETRIC]`. */
export interface BetweenExpression extends NodeBase {
	readonly kind: 'between';
	readonly expression: Expression;
	readonly lower: Expression;
	readonly upper: Expression;
	readonly isNegated: boolean;
	readonly isSymmetric: boolean;
}

/** `x [NOT] IN (a, b)`. */
export interface InList extends NodeBase {
	readonly kind: 'inList';
	readonly expression: Expression;
	readonly values: readonly Expression[];
	readonly isNegated: boolean;
}

/** `x [NOT] IN (SELECT ...)`. */
export interface InSubquery extends NodeBase {
	readonly kind: 'inSubquery';
	readonly expression: Expression;
	readonly query: SelectStatement;
	readonly isNegated: boolean;
}

export type Quantifier = 'any' | 'all';

/**
 * `x op ANY (SELECT ...)` and `x op ALL (SELECT ...)`. `SOME` is `any`.
 * `LIKE`, `NOT LIKE`, `ILIKE` and `NOT ILIKE` as the operator are `~~`, `!~~`, `~~*` and `!~~*`.
 */
export interface SubqueryComparison extends NodeBase {
	readonly kind: 'subqueryComparison';
	readonly expression: Expression;
	readonly operator: QualifiedName;
	readonly quantifier: Quantifier;
	readonly query: SelectStatement;
}

/** `x op ANY (array)` and `x op ALL (array)`, with the operators as in `SubqueryComparison`. */
export interface ArrayComparison extends NodeBase {
	readonly kind: 'arrayComparison';
	readonly expression: Expression;
	readonly operator: QualifiedName;
	readonly quantifier: Quantifier;
	readonly array: Expression;
}

export interface ExistsExpression extends NodeBase {
	readonly kind: 'exists';
	readonly query: SelectStatement;
}

/** A subquery in an expression that gives one value. */
export interface ScalarSubquery extends NodeBase {
	readonly kind: 'scalarSubquery';
	readonly query: SelectStatement;
}

/** `ARRAY(SELECT ...)`. */
export interface ArraySubquery extends NodeBase {
	readonly kind: 'arraySubquery';
	readonly query: SelectStatement;
}

/** `ARRAY[...]`. The inner brackets of `ARRAY[[1, 2], [3, 4]]` are array constructors too. */
export interface ArrayConstructor extends NodeBase {
	readonly kind: 'arrayConstructor';
	readonly elements: readonly Expression[];
}

/** `ROW(a, b)`, `ROW()` and `(a, b)`. */
export interface RowConstructor extends NodeBase {
	readonly kind: 'row';
	readonly items: readonly Expression[];
}

/** `(a, b) OVERLAPS (c, d)`. */
export interface OverlapsExpression extends NodeBase {
	readonly kind: 'overlaps';
	readonly left: RowConstructor;
	readonly right: RowConstructor;
}

/** `GROUPING(a, b)`. */
export interface GroupingExpression extends NodeBase {
	readonly kind: 'grouping';
	readonly arguments: readonly Expression[];
}

export interface CaseExpression extends NodeBase {
	readonly kind: 'case';
	/** The operand of a simple CASE, or null for a searched CASE. */
	readonly argument: Expression | null;
	readonly whenClauses: readonly WhenClause[];
	readonly defaultResult: Expression | null;
}

export interface WhenClause extends NodeBase {
	readonly kind: 'whenClause';
	readonly condition: Expression;
	readonly result: Expression;
}

/** `CAST(x AS t)`, `x::t` and a typed literal such as `date '2020-01-01'` or `interval '1' day`. */
export interface CastExpression extends NodeBase {
	readonly kind: 'cast';
	readonly expression: Expression;
	readonly type: TypeName;
}

/** `TREAT(x AS t)`. */
export interface TreatExpression extends NodeBase {
	readonly kind: 'treat';
	readonly expression: Expression;
	readonly type: TypeName;
}

export interface CollateExpression extends NodeBase {
	readonly kind: 'collate';
	readonly expression: Expression;
	readonly collation: QualifiedName;
}

export interface AtTimeZone extends NodeBase {
	readonly kind: 'atTimeZone';
	readonly expression: Expression;
	readonly zone: Expression;
}

/** `x AT LOCAL`: the value in the time zone of the session. */
export interface AtLocal extends NodeBase {
	readonly kind: 'atLocal';
	readonly expression: Expression;
}

/** `DEFAULT` in a value list, such as `VALUES (DEFAULT)` or `SET a = DEFAULT`. */
export interface DefaultValue extends NodeBase {
	readonly kind: 'default';
}

/** `f(x)` and aggregate and window calls. */
export interface FunctionCall extends NodeBase {
	readonly kind: 'functionCall';
	readonly name: QualifiedName;
	readonly arguments: readonly FunctionArgument[];
	/** True for `count(*)`. The argument list is then empty. */
	readonly hasStar: boolean;
	readonly isDistinct: boolean;
	/** True when the last argument has `VARIADIC`. */
	readonly isVariadic: boolean;
	/** The `ORDER BY` inside the argument list. */
	readonly orderBy: readonly SortItem[];
	/** The `ORDER BY` of `WITHIN GROUP (...)`. */
	readonly withinGroup: readonly SortItem[];
	readonly filter: Expression | null;
	readonly nullTreatment: 'ignoreNulls' | 'respectNulls' | null;
	readonly over: WindowSpecification | WindowReference | null;
}

/** `name => value` and `name := value`. */
export interface NamedArgument extends NodeBase {
	readonly kind: 'namedArgument';
	readonly name: string;
	readonly value: Expression;
}

export type FunctionArgument = Expression | NamedArgument;

export type SqlValueFunctionName =
	| 'currentDate'
	| 'currentTime'
	| 'currentTimestamp'
	| 'localTime'
	| 'localTimestamp'
	| 'currentRole'
	| 'currentUser'
	| 'user'
	| 'sessionUser'
	| 'systemUser'
	| 'currentCatalog'
	| 'currentSchema';

/** `CURRENT_DATE`, `CURRENT_TIMESTAMP(3)`, `CURRENT_USER` and the other keyword functions. `USER`, `CURRENT_USER` and `CURRENT_ROLE` give different column names, so they stay apart. */
export interface SqlValueFunction extends NodeBase {
	readonly kind: 'sqlValueFunction';
	readonly function: SqlValueFunctionName;
	readonly precision: number | null;
}

/** `EXTRACT(field FROM source)`. The field is in lower case, also when written as a string or a quoted name. */
export interface ExtractExpression extends NodeBase {
	readonly kind: 'extract';
	readonly field: string;
	readonly source: Expression;
}

/** `OVERLAY(x PLACING y FROM start [FOR length])`. The form with commas is a function call of `pg_catalog.overlay`. */
export interface OverlayExpression extends NodeBase {
	readonly kind: 'overlay';
	readonly expression: Expression;
	readonly placing: Expression;
	readonly from: Expression;
	readonly for: Expression | null;
}

/** `POSITION(substring IN string)`. */
export interface PositionExpression extends NodeBase {
	readonly kind: 'position';
	readonly substring: Expression;
	readonly string: Expression;
}

/** `SUBSTRING(x FROM start FOR length)` in any order of the clauses. The form with commas is a function call of `pg_catalog.substring`. */
export interface SubstringExpression extends NodeBase {
	readonly kind: 'substring';
	readonly expression: Expression;
	readonly from: Expression | null;
	readonly for: Expression | null;
}

/** `SUBSTRING(x SIMILAR pattern ESCAPE escape)`. */
export interface SubstringSimilarExpression extends NodeBase {
	readonly kind: 'substringSimilar';
	readonly expression: Expression;
	readonly pattern: Expression;
	readonly escape: Expression;
}

/**
 * `TRIM([BOTH | LEADING | TRAILING] [characters] FROM x)` and `TRIM(x [, characters])`.
 * A missing side is `both`. The arguments are the expressions after FROM, or all expressions when there is no FROM.
 */
export interface TrimExpression extends NodeBase {
	readonly kind: 'trim';
	readonly side: 'both' | 'leading' | 'trailing';
	readonly characters: Expression | null;
	readonly arguments: readonly Expression[];
}

export interface CoalesceExpression extends NodeBase {
	readonly kind: 'coalesce';
	readonly arguments: readonly Expression[];
}

export interface GreatestExpression extends NodeBase {
	readonly kind: 'greatest';
	readonly arguments: readonly Expression[];
}

export interface LeastExpression extends NodeBase {
	readonly kind: 'least';
	readonly arguments: readonly Expression[];
}

export interface NullIfExpression extends NodeBase {
	readonly kind: 'nullIf';
	readonly left: Expression;
	readonly right: Expression;
}

/** `COLLATION FOR (x)`. */
export interface CollationFor extends NodeBase {
	readonly kind: 'collationFor';
	readonly expression: Expression;
}

/** `NORMALIZE(x [, form])`. A missing form is `nfc`. */
export interface NormalizeExpression extends NodeBase {
	readonly kind: 'normalize';
	readonly expression: Expression;
	readonly form: NormalForm;
}

/** `MERGE_ACTION()`. */
export interface MergeActionFunction extends NodeBase {
	readonly kind: 'mergeAction';
}

export interface XmlConcat extends NodeBase {
	readonly kind: 'xmlConcat';
	readonly arguments: readonly Expression[];
}

export interface XmlElement extends NodeBase {
	readonly kind: 'xmlElement';
	readonly name: string;
	readonly attributes: readonly LabeledExpression[];
	readonly content: readonly Expression[];
}

/** An item of `XMLATTRIBUTES(...)` or `XMLFOREST(...)`: `value [AS name]`. */
export interface LabeledExpression extends NodeBase {
	readonly kind: 'labeledExpression';
	readonly value: Expression;
	readonly name: string | null;
}

/** `XMLEXISTS(query PASSING document)`. `BY REF` and `BY VALUE` have no effect and are dropped. */
export interface XmlExists extends NodeBase {
	readonly kind: 'xmlExists';
	readonly query: Expression;
	readonly document: Expression;
}

export interface XmlForest extends NodeBase {
	readonly kind: 'xmlForest';
	readonly elements: readonly LabeledExpression[];
}

/** `XMLPARSE(DOCUMENT | CONTENT x [PRESERVE | STRIP WHITESPACE])`. */
export interface XmlParse extends NodeBase {
	readonly kind: 'xmlParse';
	readonly isDocument: boolean;
	readonly expression: Expression;
	readonly isWhitespacePreserved: boolean;
}

/** `XMLPI(NAME name [, content])`. */
export interface XmlProcessingInstruction extends NodeBase {
	readonly kind: 'xmlProcessingInstruction';
	readonly name: string;
	readonly content: Expression | null;
}

/** `XMLROOT(x, VERSION v [, STANDALONE ...])`. `VERSION NO VALUE` is a null version. */
export interface XmlRoot extends NodeBase {
	readonly kind: 'xmlRoot';
	readonly expression: Expression;
	readonly version: Expression | null;
	readonly standalone: 'yes' | 'no' | 'noValue' | null;
}

/** `XMLSERIALIZE(DOCUMENT | CONTENT x AS type [[NO] INDENT])`. */
export interface XmlSerialize extends NodeBase {
	readonly kind: 'xmlSerialize';
	readonly isDocument: boolean;
	readonly expression: Expression;
	readonly type: TypeName;
	readonly isIndented: boolean;
}

/** `FORMAT JSON [ENCODING name]`. The encoding is in lower case. */
export interface JsonFormat extends NodeBase {
	readonly kind: 'jsonFormat';
	readonly encoding: string | null;
}

/** An input value of a SQL/JSON function with its optional `FORMAT` clause. */
export interface JsonInput extends NodeBase {
	readonly kind: 'jsonInput';
	readonly expression: Expression;
	readonly format: JsonFormat | null;
}

/** `RETURNING type [FORMAT JSON]`. */
export interface JsonReturning extends NodeBase {
	readonly kind: 'jsonReturning';
	readonly type: TypeName;
	readonly format: JsonFormat | null;
}

/** `key VALUE value` and `key : value`. */
export interface JsonKeyValue extends NodeBase {
	readonly kind: 'jsonKeyValue';
	readonly key: Expression;
	readonly value: JsonInput;
}

/** An item of `PASSING`: `value AS name`. */
export interface JsonArgument extends NodeBase {
	readonly kind: 'jsonArgument';
	readonly value: JsonInput;
	readonly name: string;
}

/** `ERROR`, `NULL`, `DEFAULT x` and the other behaviors of `ON EMPTY` and `ON ERROR`. `EMPTY` is `emptyArray`. */
export interface JsonBehavior extends NodeBase {
	readonly kind: 'jsonBehavior';
	readonly behavior: 'error' | 'null' | 'true' | 'false' | 'unknown' | 'emptyArray' | 'emptyObject' | 'default';
	/** The expression of `DEFAULT x`, or null. */
	readonly expression: Expression | null;
}

/**
 * `WITHOUT [ARRAY] WRAPPER` is `none`. `WITH [ARRAY] WRAPPER` is `unconditional`.
 * A missing clause is null, because a JSON_TABLE column without the clause works as JSON_VALUE.
 */
export type JsonWrapper = 'none' | 'conditional' | 'unconditional';

/** `KEEP QUOTES [ON SCALAR STRING]` is `keep`. A missing clause is null, as for `JsonWrapper`. */
export type JsonQuotes = 'keep' | 'omit';

/** `JSON_OBJECT(key VALUE value, ...)`. `NULL ON NULL` is the default, so `isAbsentOnNull` is false unless `ABSENT ON NULL` is written. */
export interface JsonObjectConstructor extends NodeBase {
	readonly kind: 'jsonObject';
	readonly entries: readonly JsonKeyValue[];
	readonly isAbsentOnNull: boolean;
	readonly hasUniqueKeys: boolean;
	readonly returning: JsonReturning | null;
}

/** `JSON_ARRAY(value, ...)`. `ABSENT ON NULL` is the default, so `isAbsentOnNull` is true unless `NULL ON NULL` is written. */
export interface JsonArrayConstructor extends NodeBase {
	readonly kind: 'jsonArray';
	readonly elements: readonly JsonInput[];
	readonly isAbsentOnNull: boolean;
	readonly returning: JsonReturning | null;
}

/** `JSON_ARRAY(SELECT ...)`. */
export interface JsonArrayQuery extends NodeBase {
	readonly kind: 'jsonArrayQuery';
	readonly query: SelectStatement;
	readonly format: JsonFormat | null;
	readonly returning: JsonReturning | null;
}

/** `JSON(x [WITH UNIQUE KEYS])`. */
export interface JsonParse extends NodeBase {
	readonly kind: 'jsonParse';
	readonly input: JsonInput;
	readonly hasUniqueKeys: boolean;
}

export interface JsonScalar extends NodeBase {
	readonly kind: 'jsonScalar';
	readonly expression: Expression;
}

export interface JsonSerialize extends NodeBase {
	readonly kind: 'jsonSerialize';
	readonly input: JsonInput;
	readonly returning: JsonReturning | null;
}

export interface JsonQuery extends NodeBase {
	readonly kind: 'jsonQuery';
	readonly context: JsonInput;
	readonly path: Expression;
	readonly passing: readonly JsonArgument[];
	readonly returning: JsonReturning | null;
	readonly wrapper: JsonWrapper | null;
	readonly quotes: JsonQuotes | null;
	readonly onEmpty: JsonBehavior | null;
	readonly onError: JsonBehavior | null;
}

export interface JsonValue extends NodeBase {
	readonly kind: 'jsonValue';
	readonly context: JsonInput;
	readonly path: Expression;
	readonly passing: readonly JsonArgument[];
	readonly returning: JsonReturning | null;
	readonly onEmpty: JsonBehavior | null;
	readonly onError: JsonBehavior | null;
}

export interface JsonExists extends NodeBase {
	readonly kind: 'jsonExists';
	readonly context: JsonInput;
	readonly path: Expression;
	readonly passing: readonly JsonArgument[];
	readonly onError: JsonBehavior | null;
}

export interface JsonObjectAggregate extends NodeBase {
	readonly kind: 'jsonObjectAggregate';
	readonly entry: JsonKeyValue;
	readonly isAbsentOnNull: boolean;
	readonly hasUniqueKeys: boolean;
	readonly returning: JsonReturning | null;
	readonly filter: Expression | null;
	readonly over: WindowSpecification | WindowReference | null;
}

export interface JsonArrayAggregate extends NodeBase {
	readonly kind: 'jsonArrayAggregate';
	readonly element: JsonInput;
	readonly orderBy: readonly SortItem[];
	/** `ABSENT ON NULL` is the default. */
	readonly isAbsentOnNull: boolean;
	readonly returning: JsonReturning | null;
	readonly filter: Expression | null;
	readonly over: WindowSpecification | WindowReference | null;
}

/** `ORDER BY` item. */
export interface SortItem extends NodeBase {
	readonly kind: 'sortItem';
	readonly expression: Expression;
	/** A missing direction is `asc`. */
	readonly direction: 'asc' | 'desc' | 'using';
	/** The operator of `USING op`, or null. */
	readonly usingOperator: QualifiedName | null;
	/** Null when not written. Postgres then puts nulls last for `asc` and first for `desc`. */
	readonly nulls: 'first' | 'last' | null;
}

/** `OVER (...)` and the part in parentheses of `WINDOW w AS (...)`. */
export interface WindowSpecification extends NodeBase {
	readonly kind: 'windowSpecification';
	/** The window that this one copies, as in `OVER (w ORDER BY x)`. */
	readonly referenceName: string | null;
	readonly partitionBy: readonly Expression[];
	readonly orderBy: readonly SortItem[];
	readonly frame: WindowFrame | null;
}

/** `OVER w` without parentheses. */
export interface WindowReference extends NodeBase {
	readonly kind: 'windowReference';
	readonly name: string;
}

/** A frame such as `ROWS BETWEEN 1 PRECEDING AND CURRENT ROW`. A frame with one bound has the implied end `CURRENT ROW`. */
export interface WindowFrame extends NodeBase {
	readonly kind: 'windowFrame';
	readonly unit: 'range' | 'rows' | 'groups';
	readonly startBound: FrameBound;
	readonly endBound: FrameBound;
	/** Null for a missing clause and for `EXCLUDE NO OTHERS`. */
	readonly exclusion: 'currentRow' | 'group' | 'ties' | null;
}

export interface FrameBound extends NodeBase {
	readonly kind: 'frameBound';
	readonly boundType: 'unboundedPreceding' | 'preceding' | 'currentRow' | 'following' | 'unboundedFollowing';
	/** The offset of `n PRECEDING` and `n FOLLOWING`, or null. */
	readonly offset: Expression | null;
}

/** An item of the `WINDOW` clause. */
export interface WindowDefinition extends NodeBase {
	readonly kind: 'windowDefinition';
	readonly name: string;
	readonly specification: WindowSpecification;
}

export type SpecialFunction =
	| SqlValueFunction
	| CastExpression
	| TreatExpression
	| CollationFor
	| ExtractExpression
	| NormalizeExpression
	| OverlayExpression
	| PositionExpression
	| SubstringExpression
	| SubstringSimilarExpression
	| TrimExpression
	| NullIfExpression
	| CoalesceExpression
	| GreatestExpression
	| LeastExpression
	| MergeActionFunction
	| XmlConcat
	| XmlElement
	| XmlExists
	| XmlForest
	| XmlParse
	| XmlProcessingInstruction
	| XmlRoot
	| XmlSerialize
	| JsonObjectConstructor
	| JsonArrayConstructor
	| JsonArrayQuery
	| JsonParse
	| JsonScalar
	| JsonSerialize
	| JsonQuery
	| JsonValue
	| JsonExists;

/** What `func_expr_windowless` gives: a call without `OVER`, as in FROM and in index definitions. */
export type FunctionExpression = FunctionCall | SpecialFunction | JsonObjectAggregate | JsonArrayAggregate;

export type Expression =
	| Literal
	| ColumnReference
	| AllColumns
	| Parameter
	| Indirection
	| BinaryExpression
	| UnaryExpression
	| AndExpression
	| OrExpression
	| NotExpression
	| NullTest
	| BooleanTest
	| DistinctFrom
	| DocumentTest
	| NormalizedTest
	| JsonTest
	| LikeExpression
	| SimilarToExpression
	| BetweenExpression
	| InList
	| InSubquery
	| SubqueryComparison
	| ArrayComparison
	| ExistsExpression
	| ScalarSubquery
	| ArraySubquery
	| ArrayConstructor
	| RowConstructor
	| OverlapsExpression
	| GroupingExpression
	| CaseExpression
	| CollateExpression
	| AtTimeZone
	| AtLocal
	| DefaultValue
	| FunctionExpression;
