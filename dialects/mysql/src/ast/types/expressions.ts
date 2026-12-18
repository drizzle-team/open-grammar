import type {
	AllColumns,
	BooleanLiteral,
	ColumnReference,
	IntegerLiteral,
	NullLiteral,
	NumericLiteral,
	Parameter,
	SharedAndExpression,
	SharedBetweenExpression,
	SharedBinaryExpression,
	SharedCaseExpression,
	SharedCastExpression,
	SharedCollateExpression,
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
	StringLiteral as SharedStringLiteral,
	WindowReference,
	FrameExclusion,
} from '../../../../../shared/ast/expressions.ts';
import type { NodeBase } from '../../../../../shared/ast/node.ts';
import type { MysqlNodes } from './nodes.ts';
import type { SelectStatement } from './queries.ts';

export type { AllColumns, BooleanLiteral, ColumnReference, IntegerLiteral, NullLiteral, NumericLiteral, Parameter, WindowReference };

/**
 * `'text'`, `"text"` without ANSI_QUOTES, `N'text'` and `_charset'text'`. Adjacent strings are one string. The value has the
 * escapes of the backslash applied, except with NO_BACKSLASH_ESCAPES.
 */
export interface StringLiteral extends SharedStringLiteral {
	/** The character set of the introducer, such as `utf8mb4` of `_utf8mb4'x'`, and `utf8mb3` for `N'x'`. Null without one. */
	readonly characterSet: string | null;
}

/** `X'0F'` and `0x0F`, a binary string unless an introducer gives a character set. */
export interface HexadecimalLiteral extends NodeBase {
	readonly kind: 'hexadecimalLiteral';
	/** The digits in lower case, with a leading 0 for an odd number of digits, as `0xaaa` is `0x0aaa`. */
	readonly value: string;
	readonly characterSet: string | null;
}

/** `b'01'` and `0b01`, a binary string unless an introducer gives a character set. */
export interface BitValueLiteral extends NodeBase {
	readonly kind: 'bitValueLiteral';
	/** The digits as written. */
	readonly value: string;
	readonly characterSet: string | null;
}

/** `DATE 'text'`, `TIME 'text'` and `TIMESTAMP 'text'`. */
export interface TemporalLiteral extends NodeBase {
	readonly kind: 'temporalLiteral';
	readonly type: 'date' | 'time' | 'timestamp';
	readonly value: string;
}

/** `{ d 'text' }` and the other ODBC escapes: `{ name expression }`. */
export interface OdbcEscape extends NodeBase {
	readonly kind: 'odbcEscape';
	/** The name after the brace, in the spelling of the source, such as `d`, `t` or `ts`. */
	readonly type: string;
	readonly expression: Expression;
}

/** `@name`, `@'name'` and `@ name`. */
export interface UserVariable extends NodeBase {
	readonly kind: 'userVariable';
	readonly name: string;
}

/** `@@name`, `@@global.name` and `@@session.name`. `@@local.name` is `session`. */
export interface SystemVariable extends NodeBase {
	readonly kind: 'systemVariable';
	/** Null without a scope: the session value, or the global value for a variable without a session value. */
	readonly scope: 'global' | 'session' | null;
	/** The name, with the name of its component first when it has one. */
	readonly name: readonly string[];
}

/**
 * The name of a local variable or a parameter of a stored program: in INTO, LIMIT and FETCH, where the grammar takes only a
 * variable, and in a body for a name of one part that a declaration or a parameter has.
 */
export interface LocalVariable extends NodeBase {
	readonly kind: 'localVariable';
	readonly name: string;
}

/** `@name := value`. */
export interface VariableAssignment extends NodeBase {
	readonly kind: 'variableAssignment';
	readonly variable: UserVariable;
	readonly value: Expression;
}

/** `DEFAULT` as a value of INSERT, VALUES and SET: the default of the column. */
export interface DefaultValue extends NodeBase {
	readonly kind: 'default';
}

/**
 * An operator with two operands. `!=` is `<>`, `MOD` is `%`, `||` with PIPES_AS_CONCAT is `||`, and `XOR` and `DIV` keep
 * their names in upper case. `<=>` is the comparison that is true for two NULLs, which MySQL has no other spelling of.
 * `column->path` and `column->>path` have the path as the right operand.
 */
export interface BinaryExpression extends SharedBinaryExpression<MysqlNodes> {}

/** `-x`, `+x` and `~x`. A minus before a number is folded into the number. */
export interface UnaryExpression extends SharedUnaryExpression<MysqlNodes> {}

/** `AND` and `&&`. */
export interface AndExpression extends SharedAndExpression<MysqlNodes> {}

/** `OR`, and `||` without PIPES_AS_CONCAT. */
export interface OrExpression extends SharedOrExpression<MysqlNodes> {}

/** `NOT x` and `!x`. */
export interface NotExpression extends SharedNotExpression<MysqlNodes> {}

/** `IS [NOT] NULL`. */
export interface NullTest extends SharedNullTest<MysqlNodes> {}

/** `IS [NOT] TRUE`, `IS [NOT] FALSE` and `IS [NOT] UNKNOWN`. */
export interface BooleanTest extends NodeBase {
	readonly kind: 'booleanTest';
	readonly expression: Expression;
	readonly value: 'true' | 'false' | 'unknown';
	readonly isNegated: boolean;
}

/** `[NOT] LIKE`. */
export interface LikeExpression extends SharedLikeExpression<MysqlNodes> {}

/** `[NOT] REGEXP` and `[NOT] RLIKE`. */
export interface RegexpMatch extends NodeBase {
	readonly kind: 'regexpMatch';
	readonly expression: Expression;
	readonly pattern: Expression;
	readonly isNegated: boolean;
}

/** `a SOUNDS LIKE b`. */
export interface SoundsLike extends NodeBase {
	readonly kind: 'soundsLike';
	readonly left: Expression;
	readonly right: Expression;
}

/** `value MEMBER [OF] (array)`. */
export interface MemberOf extends NodeBase {
	readonly kind: 'memberOf';
	readonly value: Expression;
	readonly array: Expression;
}

export interface BetweenExpression extends SharedBetweenExpression<MysqlNodes> {}

export interface InList extends SharedInList<MysqlNodes> {}

export interface InSubquery extends SharedInSubquery<MysqlNodes> {}

/** `x op ALL (query)` and `x op ANY (query)`. `SOME` is `ANY`. */
export interface SubqueryComparison extends NodeBase {
	readonly kind: 'subqueryComparison';
	readonly expression: Expression;
	readonly operator: readonly string[];
	readonly quantifier: 'any' | 'all';
	readonly query: SelectStatement;
}

export interface ExistsExpression extends SharedExistsExpression<MysqlNodes> {}

export interface ScalarSubquery extends SharedScalarSubquery<MysqlNodes> {}

/** `(a, b)` and `ROW(a, b)`. */
export interface RowConstructor extends SharedRowConstructor<MysqlNodes> {}

export interface CaseExpression extends SharedCaseExpression<MysqlNodes> {}

export interface WhenClause extends SharedWhenClause<MysqlNodes> {}

/** `CAST(x AS type)`, `CONVERT(x, type)` and `BINARY x`, which is `CAST(x AS BINARY)`. */
export interface CastExpression extends SharedCastExpression<MysqlNodes> {
	/** The time zone of `CAST(x AT TIME ZONE [INTERVAL] 'zone' AS DATETIME)`, or null. */
	readonly timeZone: string | null;
}

/** `x COLLATE name`. */
export interface CollateExpression extends SharedCollateExpression<MysqlNodes> {}

/** `CONVERT(x USING charset)`. */
export interface ConvertUsing extends NodeBase {
	readonly kind: 'convertUsing';
	readonly expression: Expression;
	readonly characterSet: string;
}

/**
 * `f(x)`, `db.f(x)`, the functions without parentheses such as CURRENT_DATE, and aggregate and window calls.
 * `SUBSTRING(a FROM b FOR c)` is `SUBSTRING(a, b, c)`, and `POSITION(a IN b)` is `POSITION(a, b)`.
 */
export interface FunctionCall extends SharedFunctionCall<MysqlNodes> {
	/** The `ORDER BY` inside the argument list. */
	readonly orderBy: readonly SortItem[];
	/** The SEPARATOR of GROUP_CONCAT, or null. */
	readonly separator: StringLiteral | null;
	/** The character set of `CHAR(... USING charset)`, or null. */
	readonly characterSet: string | null;
	/** `RESPECT NULLS` or `IGNORE NULLS` of a window function, or null. */
	readonly nullTreatment: 'respect' | 'ignore' | null;
	/** True for `ABSENT ON NULL` of JSON_ARRAYAGG in a JSON duality view. `NULL ON NULL` is the default. */
	readonly isAbsentOnNull: boolean;
	/** True for `NTH_VALUE(...) FROM LAST`. `FROM FIRST` is the default. */
	readonly isFromLast: boolean;
}

/** An argument with an alias, `f(x AS name)`, which a loadable function can read. */
export interface AliasedArgument extends NodeBase {
	readonly kind: 'aliasedArgument';
	readonly expression: Expression;
	readonly alias: string;
}

/** `x AS CHAR(n)` and `x AS BINARY(n)` in WEIGHT_STRING, which casts the string and pads it to the length. */
export interface TypedArgument extends NodeBase {
	readonly kind: 'typedArgument';
	readonly expression: Expression;
	readonly type: TypeName;
}

export type FunctionArgument = Expression | AliasedArgument | TypedArgument;

/** The units of INTERVAL, EXTRACT, TIMESTAMPADD and TIMESTAMPDIFF. */
export type IntervalUnit =
	| 'microsecond'
	| 'second'
	| 'minute'
	| 'hour'
	| 'day'
	| 'week'
	| 'month'
	| 'quarter'
	| 'year'
	| 'secondMicrosecond'
	| 'minuteMicrosecond'
	| 'minuteSecond'
	| 'hourMicrosecond'
	| 'hourSecond'
	| 'hourMinute'
	| 'dayMicrosecond'
	| 'daySecond'
	| 'dayMinute'
	| 'dayHour'
	| 'yearMonth';

/** `INTERVAL value unit`, an operand of `+` and `-` and an argument of DATE_ADD and its relatives. */
export interface Interval extends NodeBase {
	readonly kind: 'interval';
	readonly value: Expression;
	readonly unit: IntervalUnit;
}

/** `EXTRACT(unit FROM source)`. */
export interface Extract extends NodeBase {
	readonly kind: 'extract';
	readonly field: IntervalUnit;
	readonly source: Expression;
}

/** `TIMESTAMPADD(unit, interval, expression)`. */
export interface TimestampAdd extends NodeBase {
	readonly kind: 'timestampAdd';
	readonly unit: IntervalUnit;
	readonly interval: Expression;
	readonly expression: Expression;
}

/** `TIMESTAMPDIFF(unit, start, end)`. */
export interface TimestampDiff extends NodeBase {
	readonly kind: 'timestampDiff';
	readonly unit: IntervalUnit;
	readonly startValue: Expression;
	readonly endValue: Expression;
}

/** `GET_FORMAT(type, locale)`. */
export interface GetFormat extends NodeBase {
	readonly kind: 'getFormat';
	readonly type: 'date' | 'time' | 'datetime' | 'timestamp';
	readonly locale: Expression;
}

/** `TRIM([side] [characters] FROM expression)` and `TRIM(expression)`. Without a side, the side is `both`. */
export interface TrimExpression extends NodeBase {
	readonly kind: 'trim';
	readonly side: 'both' | 'leading' | 'trailing';
	/** The characters to remove, or null for spaces. */
	readonly characters: Expression | null;
	readonly expression: Expression;
}

/** `ERROR`, `NULL` or `DEFAULT value` of `ON EMPTY` and `ON ERROR` in JSON_VALUE and JSON_TABLE. */
export interface JsonBehavior extends NodeBase {
	readonly kind: 'jsonBehavior';
	readonly behavior: 'error' | 'null' | 'default';
	/** The value of `DEFAULT value`, or null. */
	readonly expression: Expression | null;
}

/** `JSON_VALUE(document, path [RETURNING type] [... ON EMPTY] [... ON ERROR])`. */
export interface JsonValue extends NodeBase {
	readonly kind: 'jsonValue';
	readonly document: Expression;
	readonly path: StringLiteral;
	readonly returning: TypeName | null;
	readonly onEmpty: JsonBehavior | null;
	readonly onError: JsonBehavior | null;
}

/**
 * `MATCH (columns) AGAINST (query [modifier])`. Without a modifier the mode is `naturalLanguage`, and `WITH QUERY EXPANSION`
 * alone is the natural language mode with query expansion.
 */
export interface FullTextMatch extends NodeBase {
	readonly kind: 'fullTextMatch';
	readonly columns: readonly ColumnReference[];
	readonly query: Expression;
	readonly mode: 'naturalLanguage' | 'boolean';
	readonly hasQueryExpansion: boolean;
}

/** `ORDER BY` item. A missing direction is `asc`. MySQL has no NULLS FIRST or NULLS LAST. */
export interface SortItem extends SharedSortItem<MysqlNodes> {
	readonly direction: 'asc' | 'desc';
}

export interface WindowSpecification extends SharedWindowSpecification<MysqlNodes> {}

/** `ROWS` or `RANGE`. The servers parse EXCLUDE, and reject it later as not supported. */
export interface WindowFrame extends SharedWindowFrame<MysqlNodes> {
	readonly exclusion: FrameExclusion;
	readonly unit: 'range' | 'rows';
}

/** A bound of a frame. The offset of a RANGE frame can be an `interval`. */
export interface FrameBound extends SharedFrameBound<MysqlNodes> {}

export interface WindowDefinition extends SharedWindowDefinition<MysqlNodes> {}

/**
 * A data type of a column, CAST or JSON_TABLE. The name is the MySQL type in lower case after its synonyms:
 * `integer` and `int4` are `int`, `bool` is `tinyint` with the length 1, `numeric`, `dec` and `fixed` are `decimal`,
 * `double precision` and `float8` are `double`, `real` is `double` or `float` with REAL_AS_FLOAT, `character varying`
 * is `varchar`, `long varchar` is `mediumtext`, and `char byte` is `binary`. SERIAL stays `serial`, because it also
 * implies NOT NULL, AUTO_INCREMENT and UNIQUE. A cast to SIGNED or UNSIGNED has the name `signed` or `unsigned`.
 */
export interface TypeName extends NodeBase {
	readonly kind: 'typeName';
	readonly name: string;
	/** The length, the display width, the precision or the precision of the fractional seconds, or null. */
	readonly length: number | null;
	/** The number of digits after the decimal point of `decimal(10, 2)`, or null. */
	readonly scale: number | null;
	/** True for UNSIGNED and ZEROFILL, which implies UNSIGNED. SIGNED adds nothing. */
	readonly isUnsigned: boolean;
	readonly isZerofill: boolean;
	/** The character set of the type: CHARACTER SET, `ascii` (latin1), `unicode` (ucs2), and utf8mb3 for NATIONAL types. */
	readonly characterSet: string | null;
	/** True for the BINARY attribute of a string type, which selects the `_bin` collation of the character set. */
	readonly isBinary: boolean;
	/** The values of ENUM and SET. */
	readonly values: readonly (StringLiteral | HexadecimalLiteral | BitValueLiteral)[];
	/** True for `CAST(x AS type ARRAY)`. */
	readonly isArray: boolean;
}

/** `'key': value` of JSON_DUALITY_OBJECT. */
export interface JsonDualityPair extends NodeBase {
	readonly kind: 'jsonDualityPair';
	readonly key: StringLiteral;
	readonly value: Expression;
}

/**
 * `JSON_DUALITY_OBJECT([WITH (annotations)] 'key': value, ...)` of a JSON duality view of 9.x. An annotation is the change
 * that the view allows or forbids on the table of the object, such as `insert` or `noUpdate`, in the written order. The
 * name keeps the spelling of the source.
 */
export interface JsonDualityObject extends NodeBase {
	readonly kind: 'jsonDualityObject';
	readonly name: string;
	readonly annotations: readonly ('insert' | 'update' | 'delete' | 'noInsert' | 'noUpdate' | 'noDelete')[];
	readonly pairs: readonly JsonDualityPair[];
}

export type Expression =
	| IntegerLiteral
	| NumericLiteral
	| StringLiteral
	| HexadecimalLiteral
	| BitValueLiteral
	| BooleanLiteral
	| NullLiteral
	| TemporalLiteral
	| OdbcEscape
	| ColumnReference
	| AllColumns
	| Parameter
	| UserVariable
	| SystemVariable
	| LocalVariable
	| VariableAssignment
	| DefaultValue
	| BinaryExpression
	| UnaryExpression
	| AndExpression
	| OrExpression
	| NotExpression
	| NullTest
	| BooleanTest
	| LikeExpression
	| RegexpMatch
	| SoundsLike
	| MemberOf
	| BetweenExpression
	| InList
	| InSubquery
	| SubqueryComparison
	| ExistsExpression
	| ScalarSubquery
	| RowConstructor
	| CaseExpression
	| CastExpression
	| CollateExpression
	| ConvertUsing
	| FunctionCall
	| Interval
	| Extract
	| TimestampAdd
	| TimestampDiff
	| GetFormat
	| TrimExpression
	| JsonValue
	| FullTextMatch
	| JsonDualityObject;
