export type {
	AllColumns,
	BooleanLiteral,
	IntegerLiteral,
	NullLiteral,
	NumericLiteral,
	StringLiteral,
	WindowReference,
} from '../../../../../shared/ast/expressions.ts';
import type { KindsOf, NodeOf } from '../schema.ts';
import type { SqliteNodes } from './nodes.ts';

/** `X'0aff'`. */
export interface BlobLiteral extends NodeOf<'blobLiteral'> {}

/**
 * A column, such as `a`, `t.a` or `s.t.a`. Each part keeps the spelling of the source without its quotes.
 * SQLite compares names without regard to the case of ASCII letters.
 */
export interface ColumnReference extends NodeOf<'columnReference'> {}

/**
 * `?`, `?5`, `:name`, `@name`, `$name` and `#name`. The number is the one that SQLite binds: `?` takes the number after the
 * highest number before it, and a name takes a number at its first use.
 */
export interface Parameter extends NodeOf<'parameter'> {}

/** `CURRENT_DATE`, `CURRENT_TIME` and `CURRENT_TIMESTAMP`. */
export interface SqlValueFunction extends NodeOf<'sqlValueFunction'> {}

/** An operator with two operands: the comparisons, the arithmetic, `||`, `->` and `->>`. `!=` is `<>`, and `==` is `=`. */
export interface BinaryExpression extends NodeOf<'binaryExpression'> {}

/** `-x`, `+x` and `~x`. A minus before a number is folded into the number. */
export interface UnaryExpression extends NodeOf<'unaryExpression'> {}

export interface AndExpression extends NodeOf<'and'> {}

export interface OrExpression extends NodeOf<'or'> {}

export interface NotExpression extends NodeOf<'not'> {}

/** `IS [NOT] NULL`, `ISNULL`, `NOTNULL` and `NOT NULL`. */
export interface NullTest extends NodeOf<'nullTest'> {}

/** `IS [NOT]` with an operand other than NULL, and `IS [NOT] DISTINCT FROM`. `a IS b` is `a IS NOT DISTINCT FROM b`. */
export interface DistinctFrom extends NodeOf<'distinctFrom'> {}

/** `[NOT] LIKE`. */
export interface LikeExpression extends NodeOf<'like'> {}

/** `[NOT] GLOB`, `[NOT] REGEXP` and `[NOT] MATCH`. SQLite calls the function of the operator with the pattern as the first argument. */
export interface PatternMatch extends NodeOf<'patternMatch'> {}

export interface BetweenExpression extends NodeOf<'between'> {}

/** `x [NOT] IN (a, b)`. The list can be empty. */
export interface InList extends NodeOf<'inList'> {}

export interface InSubquery extends NodeOf<'inSubquery'> {}

/** `x [NOT] IN table` and `x [NOT] IN function(arguments)` with a table-valued function. */
export interface InTable extends NodeOf<'inTable'> {}

export interface ExistsExpression extends NodeOf<'exists'> {}

export interface ScalarSubquery extends NodeOf<'scalarSubquery'> {}

/** `(a, b)`. */
export interface RowConstructor extends NodeOf<'row'> {}

export interface CaseExpression extends NodeOf<'case'> {}

export interface WhenClause extends NodeOf<'whenClause'> {}

/** `CAST(x AS type)`. */
export interface CastExpression extends NodeOf<'cast'> {}

/** `x COLLATE name`. The collation has one part. */
export interface CollateExpression extends NodeOf<'collate'> {}

/** `f(x)` and aggregate and window calls. */
export interface FunctionCall extends NodeOf<'functionCall'> {}

/** `RAISE(IGNORE)` and `RAISE(ROLLBACK | ABORT | FAIL, message)` in a trigger. */
export interface Raise extends NodeOf<'raise'> {}

/** `ORDER BY` item. A missing direction is `asc`. */
export interface SortItem extends NodeOf<'sortItem'> {}

export interface WindowSpecification extends NodeOf<'windowSpecification'> {}

export interface WindowFrame extends NodeOf<'windowFrame'> {}

export interface FrameBound extends NodeOf<'frameBound'> {}

export interface WindowDefinition extends NodeOf<'windowDefinition'> {}

/**
 * A type is free text in SQLite, and SQLite gives a column its affinity from the words of the text.
 * The name holds the words without quotes, with one space between them, in the spelling of the source: `UNSIGNED BIG INT`.
 */
export interface TypeName extends NodeOf<'typeName'> {}

export type Expression = SqliteNodes[KindsOf<'expression'>];
