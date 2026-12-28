import type { NodeFrom } from './node-schema.ts';

export const integerLiteral = {
	/** The value. A dialect can make an integer that does not fit 32 bits a numeric literal, as Postgres does. */
	value: 'number',
} as const;

export interface IntegerLiteral extends NodeFrom<'integerLiteral', typeof integerLiteral> {}

export const numericLiteral = {
	/** The digits as written, without underscores, with a leading `-` for a negative value. */
	value: 'string',
} as const;

export interface NumericLiteral extends NodeFrom<'numericLiteral', typeof numericLiteral> {}

export const stringLiteral = {
	/** The content with quotes removed and escapes applied. */
	value: 'string',
} as const;

export interface StringLiteral extends NodeFrom<'stringLiteral', typeof stringLiteral> {}

export const booleanLiteral = {
	value: 'boolean',
} as const;

export interface BooleanLiteral extends NodeFrom<'booleanLiteral', typeof booleanLiteral> {}

export const nullLiteral = {} as const;

export interface NullLiteral extends NodeFrom<'nullLiteral', typeof nullLiteral> {}

export const columnReference = {
	name: 'qualifiedName',
} as const;

/** A column, such as `a`, `t.a` or `s.t.a`. In a dialect with subscripts, such as Postgres, subscripts after the name make an `indirection` node around it. */
export interface ColumnReference extends NodeFrom<'columnReference', typeof columnReference> {}

export const allColumns = {
	qualifier: 'qualifiedName',
} as const;

/** `*` or `t.*`. The qualifier is empty for a plain `*`. */
export interface AllColumns extends NodeFrom<'allColumns', typeof allColumns> {}

export const parameter = {
	number: 'number',
} as const;

/** `$1`. */
export interface Parameter extends NodeFrom<'parameter', typeof parameter> {}

/**
 * An operator with two operands, including the comparisons. The operator is a qualified name:
 * `a + b` has `['+']`, `a OPERATOR(pg_catalog.+) b` has `['pg_catalog', '+']`. `!=` is `<>`.
 */
export const sharedBinaryExpression = {
	operator: 'qualifiedName',
	left: 'expression',
	right: 'expression',
} as const;

/** A prefix operator. A minus before a numeric literal is folded into the literal. */
export const sharedUnaryExpression = {
	operator: 'qualifiedName',
	operand: 'expression',
} as const;

/** A chain of `AND`, flattened into one list of at least two operands. */
export const sharedAnd = {
	operands: 'expression[]',
} as const;

export const sharedOr = {
	operands: 'expression[]',
} as const;

export const sharedNot = {
	operand: 'expression',
} as const;

/** `IS [NOT] NULL`, `ISNULL`, `NOTNULL`. */
export const sharedNullTest = {
	expression: 'expression',
	isNegated: 'boolean',
} as const;

/** `IS [NOT] DISTINCT FROM`. */
export const sharedDistinctFrom = {
	left: 'expression',
	right: 'expression',
	isNegated: 'boolean',
} as const;

/** `[NOT] LIKE`. */
export const sharedLike = {
	expression: 'expression',
	pattern: 'expression',
	escape: 'expression?',
	isNegated: 'boolean',
} as const;

/** `[NOT] BETWEEN`. */
export const sharedBetween = {
	expression: 'expression',
	lower: 'expression',
	upper: 'expression',
	isNegated: 'boolean',
} as const;

/** `x [NOT] IN (a, b)`. */
export const sharedInList = {
	expression: 'expression',
	values: 'expression[]',
	isNegated: 'boolean',
} as const;

/** `x [NOT] IN (SELECT ...)`. */
export const sharedInSubquery = {
	expression: 'expression',
	query: 'selectStatement',
	isNegated: 'boolean',
} as const;

export const sharedExists = {
	query: 'selectStatement',
} as const;

/** A subquery in an expression that gives one value. */
export const sharedScalarSubquery = {
	query: 'selectStatement',
} as const;

/** `ROW(a, b)`, `ROW()` and `(a, b)`. */
export const sharedRow = {
	items: 'expression[]',
} as const;

export const sharedCase = {
	/** The operand of a simple CASE, or null for a searched CASE. */
	argument: 'expression?',
	whenClauses: 'whenClause[]',
	defaultResult: 'expression?',
} as const;

export const sharedWhenClause = {
	condition: 'expression',
	result: 'expression',
} as const;

/** `CAST(x AS t)`, `x::t` and a typed literal such as `date '2020-01-01'`. */
export const sharedCast = {
	expression: 'expression',
	type: 'dataType',
} as const;

export const sharedCollate = {
	expression: 'expression',
	collation: 'qualifiedName',
} as const;

/** `f(x)` and aggregate and window calls. */
export const sharedFunctionCall = {
	name: 'qualifiedName',
	arguments: 'functionArgument[]',
	/** True for `count(*)`. The argument list is then empty. */
	hasStar: 'boolean',
	isDistinct: 'boolean',
	over: 'windowTarget?',
} as const;

/** `ORDER BY` item. The direction and NULLS FIRST are fields of the dialect. */
export const sharedSortItem = {
	expression: 'expression',
} as const;

/** `OVER (...)` and the part in parentheses of `WINDOW w AS (...)`. */
export const sharedWindowSpecification = {
	/** The window that this one copies, as in `OVER (w ORDER BY x)`. */
	referenceName: 'string?',
	partitionBy: 'expression[]',
	orderBy: 'sortItem[]',
	frame: 'windowFrame?',
} as const;

export const windowReference = {
	name: 'string',
} as const;

/** `OVER w` without parentheses. */
export interface WindowReference extends NodeFrom<'windowReference', typeof windowReference> {}

/** A frame such as `ROWS BETWEEN 1 PRECEDING AND CURRENT ROW`. The units are a field of the dialect. */
export const sharedWindowFrame = {
	startBound: 'frameBound',
	endBound: 'frameBound',
} as const;

export const frameExclusion = ['currentRow', 'group', 'ties', null] as const;
/** The `EXCLUDE` clause of a frame, which is null when missing and for `EXCLUDE NO OTHERS`. */
export type FrameExclusion = (typeof frameExclusion)[number];

export const sharedFrameBound = {
	boundType: ['unboundedPreceding', 'preceding', 'currentRow', 'following', 'unboundedFollowing'],
	/** The offset of `n PRECEDING` and `n FOLLOWING`, or null. */
	offset: 'expression?',
} as const;

/** An item of the `WINDOW` clause. */
export const sharedWindowDefinition = {
	name: 'string',
	specification: 'windowSpecification',
} as const;
