import type { DialectNodes, NodeBase, QualifiedName } from './node.ts';

export interface IntegerLiteral extends NodeBase {
	readonly kind: 'integerLiteral';
	/** The value. Postgres makes an integer that does not fit 32 bits a numeric literal. */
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

export interface BooleanLiteral extends NodeBase {
	readonly kind: 'booleanLiteral';
	readonly value: boolean;
}

export interface NullLiteral extends NodeBase {
	readonly kind: 'nullLiteral';
}

/** A column, such as `a`, `t.a` or `s.t.a`. In Postgres, subscripts after the name make an `indirection` node around it. */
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

/**
 * An operator with two operands, including the comparisons. The operator is a qualified name:
 * `a + b` has `['+']`, `a OPERATOR(pg_catalog.+) b` has `['pg_catalog', '+']`. `!=` is `<>`.
 */
export interface SharedBinaryExpression<D extends DialectNodes> extends NodeBase {
	readonly kind: 'binaryExpression';
	readonly operator: QualifiedName;
	readonly left: D['expression'];
	readonly right: D['expression'];
}

/** A prefix operator. A minus before a numeric literal is folded into the literal. */
export interface SharedUnaryExpression<D extends DialectNodes> extends NodeBase {
	readonly kind: 'unaryExpression';
	readonly operator: QualifiedName;
	readonly operand: D['expression'];
}

/** A chain of `AND`, flattened into one list of at least two operands. */
export interface SharedAndExpression<D extends DialectNodes> extends NodeBase {
	readonly kind: 'and';
	readonly operands: readonly D['expression'][];
}

export interface SharedOrExpression<D extends DialectNodes> extends NodeBase {
	readonly kind: 'or';
	readonly operands: readonly D['expression'][];
}

export interface SharedNotExpression<D extends DialectNodes> extends NodeBase {
	readonly kind: 'not';
	readonly operand: D['expression'];
}

/** `IS [NOT] NULL`, `ISNULL`, `NOTNULL`. */
export interface SharedNullTest<D extends DialectNodes> extends NodeBase {
	readonly kind: 'nullTest';
	readonly expression: D['expression'];
	readonly isNegated: boolean;
}

/** `IS [NOT] DISTINCT FROM`. */
export interface SharedDistinctFrom<D extends DialectNodes> extends NodeBase {
	readonly kind: 'distinctFrom';
	readonly left: D['expression'];
	readonly right: D['expression'];
	readonly isNegated: boolean;
}

/** `[NOT] LIKE`. */
export interface SharedLikeExpression<D extends DialectNodes> extends NodeBase {
	readonly kind: 'like';
	readonly expression: D['expression'];
	readonly pattern: D['expression'];
	readonly escape: D['expression'] | null;
	readonly isNegated: boolean;
}

/** `[NOT] BETWEEN`. */
export interface SharedBetweenExpression<D extends DialectNodes> extends NodeBase {
	readonly kind: 'between';
	readonly expression: D['expression'];
	readonly lower: D['expression'];
	readonly upper: D['expression'];
	readonly isNegated: boolean;
}

/** `x [NOT] IN (a, b)`. */
export interface SharedInList<D extends DialectNodes> extends NodeBase {
	readonly kind: 'inList';
	readonly expression: D['expression'];
	readonly values: readonly D['expression'][];
	readonly isNegated: boolean;
}

/** `x [NOT] IN (SELECT ...)`. */
export interface SharedInSubquery<D extends DialectNodes> extends NodeBase {
	readonly kind: 'inSubquery';
	readonly expression: D['expression'];
	readonly query: D['selectStatement'];
	readonly isNegated: boolean;
}

export interface SharedExistsExpression<D extends DialectNodes> extends NodeBase {
	readonly kind: 'exists';
	readonly query: D['selectStatement'];
}

/** A subquery in an expression that gives one value. */
export interface SharedScalarSubquery<D extends DialectNodes> extends NodeBase {
	readonly kind: 'scalarSubquery';
	readonly query: D['selectStatement'];
}

/** `ROW(a, b)`, `ROW()` and `(a, b)`. */
export interface SharedRowConstructor<D extends DialectNodes> extends NodeBase {
	readonly kind: 'row';
	readonly items: readonly D['expression'][];
}

export interface SharedCaseExpression<D extends DialectNodes> extends NodeBase {
	readonly kind: 'case';
	/** The operand of a simple CASE, or null for a searched CASE. */
	readonly argument: D['expression'] | null;
	readonly whenClauses: readonly D['whenClause'][];
	readonly defaultResult: D['expression'] | null;
}

export interface SharedWhenClause<D extends DialectNodes> extends NodeBase {
	readonly kind: 'whenClause';
	readonly condition: D['expression'];
	readonly result: D['expression'];
}

/** `CAST(x AS t)`, `x::t` and a typed literal such as `date '2020-01-01'`. */
export interface SharedCastExpression<D extends DialectNodes> extends NodeBase {
	readonly kind: 'cast';
	readonly expression: D['expression'];
	readonly type: D['typeName'];
}

export interface SharedCollateExpression<D extends DialectNodes> extends NodeBase {
	readonly kind: 'collate';
	readonly expression: D['expression'];
	readonly collation: QualifiedName;
}

/** `f(x)` and aggregate and window calls. */
export interface SharedFunctionCall<D extends DialectNodes> extends NodeBase {
	readonly kind: 'functionCall';
	readonly name: QualifiedName;
	readonly arguments: readonly D['functionArgument'][];
	/** True for `count(*)`. The argument list is then empty. */
	readonly hasStar: boolean;
	readonly isDistinct: boolean;
	/** The `ORDER BY` inside the argument list. */
	readonly orderBy: readonly D['sortItem'][];
	readonly filter: D['expression'] | null;
	readonly over: D['windowSpecification'] | WindowReference | null;
}

/** `ORDER BY` item. The direction is a field of the dialect. */
export interface SharedSortItem<D extends DialectNodes> extends NodeBase {
	readonly kind: 'sortItem';
	readonly expression: D['expression'];
	/** Null when not written. Postgres then puts nulls last for `asc` and first for `desc`. */
	readonly nulls: 'first' | 'last' | null;
}

/** `OVER (...)` and the part in parentheses of `WINDOW w AS (...)`. */
export interface SharedWindowSpecification<D extends DialectNodes> extends NodeBase {
	readonly kind: 'windowSpecification';
	/** The window that this one copies, as in `OVER (w ORDER BY x)`. */
	readonly referenceName: string | null;
	readonly partitionBy: readonly D['expression'][];
	readonly orderBy: readonly D['sortItem'][];
	readonly frame: D['windowFrame'] | null;
}

/** `OVER w` without parentheses. */
export interface WindowReference extends NodeBase {
	readonly kind: 'windowReference';
	readonly name: string;
}

/** A frame such as `ROWS BETWEEN 1 PRECEDING AND CURRENT ROW`. A frame with one bound has the implied end `CURRENT ROW`. */
export interface SharedWindowFrame<D extends DialectNodes> extends NodeBase {
	readonly kind: 'windowFrame';
	readonly unit: 'range' | 'rows' | 'groups';
	readonly startBound: D['frameBound'];
	readonly endBound: D['frameBound'];
	/** Null for a missing clause and for `EXCLUDE NO OTHERS`. */
	readonly exclusion: 'currentRow' | 'group' | 'ties' | null;
}

export interface SharedFrameBound<D extends DialectNodes> extends NodeBase {
	readonly kind: 'frameBound';
	readonly boundType: 'unboundedPreceding' | 'preceding' | 'currentRow' | 'following' | 'unboundedFollowing';
	/** The offset of `n PRECEDING` and `n FOLLOWING`, or null. */
	readonly offset: D['expression'] | null;
}

/** An item of the `WINDOW` clause. */
export interface SharedWindowDefinition<D extends DialectNodes> extends NodeBase {
	readonly kind: 'windowDefinition';
	readonly name: string;
	readonly specification: D['windowSpecification'];
}
