import type {
	AllColumns,
	BooleanLiteral,
	ColumnReference as SharedColumnReference,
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
	SharedWindowSpecification,
	StringLiteral,
	WindowReference,
	FrameExclusion,
} from '../../../../../shared/ast/expressions.ts';
import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { SqliteNodes } from './nodes.ts';

export type { AllColumns, BooleanLiteral, IntegerLiteral, NullLiteral, NumericLiteral, StringLiteral, WindowReference };

/** `X'0aff'`. */
export interface BlobLiteral extends NodeBase {
	readonly kind: 'blobLiteral';
	/** The hexadecimal digits in lower case. */
	readonly value: string;
}

/**
 * A column, such as `a`, `t.a` or `s.t.a`. Each part keeps the spelling of the source without its quotes.
 * SQLite compares names without regard to the case of ASCII letters.
 */
export interface ColumnReference extends SharedColumnReference {
	/**
	 * The value that SQLite reads a name of one part as when no column has the name: `'stringLiteral'` for a name in double quotes,
	 * and `'booleanLiteral'` for `true` and `false` without quotes. Null for the other names.
	 */
	readonly withoutColumn: 'stringLiteral' | 'booleanLiteral' | null;
}

/**
 * `?`, `?5`, `:name`, `@name`, `$name` and `#name`. The number is the one that SQLite binds: `?` takes the number after the
 * highest number before it, and a name takes a number at its first use.
 */
export interface Parameter extends SharedParameter {
	/** The name with its first character, such as `:id`, or null for `?` and `?5`. */
	readonly name: string | null;
}

/** `CURRENT_DATE`, `CURRENT_TIME` and `CURRENT_TIMESTAMP`. */
export interface SqlValueFunction extends NodeBase {
	readonly kind: 'sqlValueFunction';
	readonly function: 'currentDate' | 'currentTime' | 'currentTimestamp';
}

/** An operator with two operands: the comparisons, the arithmetic, `||`, `->` and `->>`. `!=` is `<>`, and `==` is `=`. */
export interface BinaryExpression extends SharedBinaryExpression<SqliteNodes> {}

/** `-x`, `+x` and `~x`. A minus before a number is folded into the number. */
export interface UnaryExpression extends SharedUnaryExpression<SqliteNodes> {}

export interface AndExpression extends SharedAndExpression<SqliteNodes> {}

export interface OrExpression extends SharedOrExpression<SqliteNodes> {}

export interface NotExpression extends SharedNotExpression<SqliteNodes> {}

/** `IS [NOT] NULL`, `ISNULL`, `NOTNULL` and `NOT NULL`. */
export interface NullTest extends SharedNullTest<SqliteNodes> {}

/** `IS [NOT]` with an operand other than NULL, and `IS [NOT] DISTINCT FROM`. `a IS b` is `a IS NOT DISTINCT FROM b`. */
export interface DistinctFrom extends SharedDistinctFrom<SqliteNodes> {}

/** `[NOT] LIKE`. */
export interface LikeExpression extends SharedLikeExpression<SqliteNodes> {}

/** `[NOT] GLOB`, `[NOT] REGEXP` and `[NOT] MATCH`. SQLite calls the function of the operator with the pattern as the first argument. */
export interface PatternMatch extends NodeBase {
	readonly kind: 'patternMatch';
	readonly operator: 'glob' | 'regexp' | 'match';
	readonly expression: Expression;
	readonly pattern: Expression;
	readonly escape: Expression | null;
	readonly isNegated: boolean;
}

export interface BetweenExpression extends SharedBetweenExpression<SqliteNodes> {}

/** `x [NOT] IN (a, b)`. The list can be empty. */
export interface InList extends SharedInList<SqliteNodes> {}

export interface InSubquery extends SharedInSubquery<SqliteNodes> {}

/** `x [NOT] IN table` and `x [NOT] IN function(arguments)` with a table-valued function. */
export interface InTable extends NodeBase {
	readonly kind: 'inTable';
	readonly expression: Expression;
	readonly table: QualifiedName;
	/** The arguments of a table-valued function, or null for a table. `x IN f()` has an empty list. */
	readonly arguments: readonly Expression[] | null;
	readonly isNegated: boolean;
}

export interface ExistsExpression extends SharedExistsExpression<SqliteNodes> {}

export interface ScalarSubquery extends SharedScalarSubquery<SqliteNodes> {}

/** `(a, b)`. */
export interface RowConstructor extends SharedRowConstructor<SqliteNodes> {}

export interface CaseExpression extends SharedCaseExpression<SqliteNodes> {}

export interface WhenClause extends SharedWhenClause<SqliteNodes> {}

/** `CAST(x AS type)`. */
export interface CastExpression extends SharedCastExpression<SqliteNodes> {}

/** `x COLLATE name`. The collation has one part. */
export interface CollateExpression extends SharedCollateExpression<SqliteNodes> {}

/** `f(x)` and aggregate and window calls. */
export interface FunctionCall extends SharedFunctionCall<SqliteNodes> {
	/** The `ORDER BY` inside the argument list. */
	readonly orderBy: readonly SortItem[];
	readonly filter: Expression | null;
}

/** `RAISE(IGNORE)` and `RAISE(ROLLBACK | ABORT | FAIL, message)` in a trigger. */
export interface Raise extends NodeBase {
	readonly kind: 'raise';
	readonly action: 'ignore' | 'rollback' | 'abort' | 'fail';
	/** The message, or null for `IGNORE`. */
	readonly message: Expression | null;
}

/** `ORDER BY` item. A missing direction is `asc`. */
export interface SortItem extends SharedSortItem<SqliteNodes> {
	/** Null when not written. */
	readonly nulls: 'first' | 'last' | null;
	readonly direction: 'asc' | 'desc';
}

export interface WindowSpecification extends SharedWindowSpecification<SqliteNodes> {}

export interface WindowFrame extends SharedWindowFrame<SqliteNodes> {
	readonly exclusion: FrameExclusion;
	readonly unit: 'range' | 'rows' | 'groups';
}

export interface FrameBound extends SharedFrameBound<SqliteNodes> {}

export interface WindowDefinition extends SharedWindowDefinition<SqliteNodes> {}

/**
 * A type is free text in SQLite, and SQLite gives a column its affinity from the words of the text.
 * The name holds the words without quotes, with one space between them, in the spelling of the source: `UNSIGNED BIG INT`.
 */
export interface TypeName extends NodeBase {
	readonly kind: 'typeName';
	/** The words of the type. `CAST(x AS)` has the empty text. */
	readonly name: string;
	/** The numbers in parentheses after the name, such as `10` and `2` of `decimal(10, 2)`. */
	readonly modifiers: readonly (IntegerLiteral | NumericLiteral)[];
}

export type Expression =
	| IntegerLiteral
	| NumericLiteral
	| StringLiteral
	| BlobLiteral
	| BooleanLiteral
	| NullLiteral
	| ColumnReference
	| AllColumns
	| Parameter
	| SqlValueFunction
	| BinaryExpression
	| UnaryExpression
	| AndExpression
	| OrExpression
	| NotExpression
	| NullTest
	| DistinctFrom
	| LikeExpression
	| PatternMatch
	| BetweenExpression
	| InList
	| InSubquery
	| InTable
	| ExistsExpression
	| ScalarSubquery
	| RowConstructor
	| CaseExpression
	| CastExpression
	| CollateExpression
	| FunctionCall
	| Raise;
