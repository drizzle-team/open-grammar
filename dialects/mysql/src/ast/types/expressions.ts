export type {
	AllColumns,
	BooleanLiteral,
	ColumnReference,
	IntegerLiteral,
	NullLiteral,
	NumericLiteral,
	Parameter,
	WindowReference,
} from '../../../../../shared/ast/expressions.ts';
import type { intervalUnit, KindsOf, NodeOf } from '../schema.ts';
import type { MysqlNodes } from './nodes.ts';

/**
 * `'text'`, `"text"` without ANSI_QUOTES, `N'text'` and `_charset'text'`. Adjacent strings are one string. The value has the
 * escapes of the backslash applied, except with NO_BACKSLASH_ESCAPES.
 */
export interface StringLiteral extends NodeOf<'stringLiteral'> {}

/** `X'0F'` and `0x0F`, a binary string unless an introducer gives a character set. */
export interface HexadecimalLiteral extends NodeOf<'hexadecimalLiteral'> {}

/** `b'01'` and `0b01`, a binary string unless an introducer gives a character set. */
export interface BitValueLiteral extends NodeOf<'bitValueLiteral'> {}

/** `DATE 'text'`, `TIME 'text'` and `TIMESTAMP 'text'`. */
export interface TemporalLiteral extends NodeOf<'temporalLiteral'> {}

/** `{ d 'text' }` and the other ODBC escapes: `{ name expression }`. */
export interface OdbcEscape extends NodeOf<'odbcEscape'> {}

/** `@name`, `@'name'` and `@ name`. */
export interface UserVariable extends NodeOf<'userVariable'> {}

/** `@@name`, `@@global.name` and `@@session.name`. `@@local.name` is `session`. */
export interface SystemVariable extends NodeOf<'systemVariable'> {}

/**
 * The name of a local variable or a parameter of a stored program: in INTO, LIMIT and FETCH, where the grammar takes only a
 * variable, and in a body for a name of one part that a declaration or a parameter has.
 */
export interface LocalVariable extends NodeOf<'localVariable'> {}

/** `@name := value`. */
export interface VariableAssignment extends NodeOf<'variableAssignment'> {}

/** `DEFAULT` as a value of INSERT, VALUES and SET: the default of the column. */
export interface DefaultValue extends NodeOf<'default'> {}

/**
 * An operator with two operands. `!=` is `<>`, `MOD` is `%`, `||` with PIPES_AS_CONCAT is `||`, and `XOR` and `DIV` keep
 * their names in upper case. `<=>` is the comparison that is true for two NULLs, which MySQL has no other spelling of.
 * `column->path` and `column->>path` have the path as the right operand.
 */
export interface BinaryExpression extends NodeOf<'binaryExpression'> {}

/** `-x`, `+x` and `~x`. A minus before a number is folded into the number. */
export interface UnaryExpression extends NodeOf<'unaryExpression'> {}

/** `AND` and `&&`. */
export interface AndExpression extends NodeOf<'and'> {}

/** `OR`, and `||` without PIPES_AS_CONCAT. */
export interface OrExpression extends NodeOf<'or'> {}

/** `NOT x` and `!x`. */
export interface NotExpression extends NodeOf<'not'> {}

/** `IS [NOT] NULL`. */
export interface NullTest extends NodeOf<'nullTest'> {}

/** `IS [NOT] TRUE`, `IS [NOT] FALSE` and `IS [NOT] UNKNOWN`. */
export interface BooleanTest extends NodeOf<'booleanTest'> {}

/** `[NOT] LIKE`. */
export interface LikeExpression extends NodeOf<'like'> {}

/** `[NOT] REGEXP` and `[NOT] RLIKE`. */
export interface RegexpMatch extends NodeOf<'regexpMatch'> {}

/** `a SOUNDS LIKE b`. */
export interface SoundsLike extends NodeOf<'soundsLike'> {}

/** `value MEMBER [OF] (array)`. */
export interface MemberOf extends NodeOf<'memberOf'> {}

export interface BetweenExpression extends NodeOf<'between'> {}

export interface InList extends NodeOf<'inList'> {}

export interface InSubquery extends NodeOf<'inSubquery'> {}

/** `x op ALL (query)` and `x op ANY (query)`. `SOME` is `ANY`. */
export interface SubqueryComparison extends NodeOf<'subqueryComparison'> {}

export interface ExistsExpression extends NodeOf<'exists'> {}

export interface ScalarSubquery extends NodeOf<'scalarSubquery'> {}

/** `(a, b)` and `ROW(a, b)`. */
export interface RowConstructor extends NodeOf<'row'> {}

export interface CaseExpression extends NodeOf<'case'> {}

export interface WhenClause extends NodeOf<'whenClause'> {}

/** `CAST(x AS type)`, `CONVERT(x, type)` and `BINARY x`, which is `CAST(x AS BINARY)`. */
export interface CastExpression extends NodeOf<'cast'> {}

/** `x COLLATE name`. */
export interface CollateExpression extends NodeOf<'collate'> {}

/** `CONVERT(x USING charset)`. */
export interface ConvertUsing extends NodeOf<'convertUsing'> {}

/**
 * `f(x)`, `db.f(x)`, the functions without parentheses such as CURRENT_DATE, and aggregate and window calls.
 * `SUBSTRING(a FROM b FOR c)` is `SUBSTRING(a, b, c)`, and `POSITION(a IN b)` is `POSITION(a, b)`.
 */
export interface FunctionCall extends NodeOf<'functionCall'> {}

/** An argument with an alias, `f(x AS name)`, which a loadable function can read. */
export interface AliasedArgument extends NodeOf<'aliasedArgument'> {}

/** `x AS CHAR(n)` and `x AS BINARY(n)` in WEIGHT_STRING, which casts the string and pads it to the length. */
export interface TypedArgument extends NodeOf<'typedArgument'> {}

export type FunctionArgument = MysqlNodes[KindsOf<'functionArgument'>];

/** The units of INTERVAL, EXTRACT, TIMESTAMPADD and TIMESTAMPDIFF. */
export type IntervalUnit = (typeof intervalUnit)[number];

/** `INTERVAL value unit`, an operand of `+` and `-` and an argument of DATE_ADD and its relatives. */
export interface Interval extends NodeOf<'interval'> {}

/** `EXTRACT(unit FROM source)`. */
export interface Extract extends NodeOf<'extract'> {}

/** `TIMESTAMPADD(unit, interval, expression)`. */
export interface TimestampAdd extends NodeOf<'timestampAdd'> {}

/** `TIMESTAMPDIFF(unit, start, end)`. */
export interface TimestampDiff extends NodeOf<'timestampDiff'> {}

/** `GET_FORMAT(type, locale)`. */
export interface GetFormat extends NodeOf<'getFormat'> {}

/** `TRIM([side] [characters] FROM expression)` and `TRIM(expression)`. Without a side, the side is `both`. */
export interface TrimExpression extends NodeOf<'trim'> {}

/** `ERROR`, `NULL` or `DEFAULT value` of `ON EMPTY` and `ON ERROR` in JSON_VALUE and JSON_TABLE. */
export interface JsonBehavior extends NodeOf<'jsonBehavior'> {}

/** `JSON_VALUE(document, path [RETURNING type] [... ON EMPTY] [... ON ERROR])`. */
export interface JsonValue extends NodeOf<'jsonValue'> {}

/**
 * `MATCH (columns) AGAINST (query [modifier])`. Without a modifier the mode is `naturalLanguage`, and `WITH QUERY EXPANSION`
 * alone is the natural language mode with query expansion.
 */
export interface FullTextMatch extends NodeOf<'fullTextMatch'> {}

/** `ORDER BY` item. A missing direction is `asc`. MySQL has no NULLS FIRST or NULLS LAST. */
export interface SortItem extends NodeOf<'sortItem'> {}

export interface WindowSpecification extends NodeOf<'windowSpecification'> {}

/** `ROWS` or `RANGE`. The servers parse EXCLUDE, and reject it later as not supported. */
export interface WindowFrame extends NodeOf<'windowFrame'> {}

/** A bound of a frame. The offset of a RANGE frame can be an `interval`. */
export interface FrameBound extends NodeOf<'frameBound'> {}

export interface WindowDefinition extends NodeOf<'windowDefinition'> {}

/**
 * A data type of a column, CAST or JSON_TABLE. The name is the MySQL type in lower case after its synonyms:
 * `integer` and `int4` are `int`, `bool` is `tinyint` with the length 1, `numeric`, `dec` and `fixed` are `decimal`,
 * `double precision` and `float8` are `double`, `real` is `double` or `float` with REAL_AS_FLOAT, `character varying`
 * is `varchar`, `long varchar` is `mediumtext`, and `char byte` is `binary`. SERIAL stays `serial`, because it also
 * implies NOT NULL, AUTO_INCREMENT and UNIQUE. A cast to SIGNED or UNSIGNED has the name `signed` or `unsigned`.
 */
export interface TypeName extends NodeOf<'typeName'> {}

/** `'key': value` of JSON_DUALITY_OBJECT. */
export interface JsonDualityPair extends NodeOf<'jsonDualityPair'> {}

/**
 * `JSON_DUALITY_OBJECT([WITH (annotations)] 'key': value, ...)` of a JSON duality view of 9.x. An annotation is the change
 * that the view allows or forbids on the table of the object, such as `insert` or `noUpdate`, in the written order. The
 * name keeps the spelling of the source.
 */
export interface JsonDualityObject extends NodeOf<'jsonDualityObject'> {}

export type Expression = MysqlNodes[KindsOf<'expression'>];
