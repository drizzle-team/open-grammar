import {
	addAlternatives,
	bindsLike,
	left,
	nonAssociative,
	precedenceName,
	removeAlternatives,
	replacePrecedence,
	right,
	sequence,
	token,
} from '../../../../generator/rules.ts';
import {
	a_expr,
	ALL,
	all_Op,
	AND,
	ANTI,
	ASOF,
	AT,
	b_expr,
	BETWEEN,
	COLLATE,
	CROSS,
	CUBE,
	DISTINCT,
	ENUM,
	ESCAPE,
	EXCEPT,
	expr_list,
	FOLLOWING,
	FROM,
	FULL,
	func_arg_list,
	func_expr_common_subexpr,
	GENERATED,
	GLOB,
	GROUPS,
	IDENT,
	IGNORE,
	ILIKE,
	IN,
	INNER,
	INTERSECT,
	IS,
	ISNULL,
	JOIN,
	LEFT,
	LIKE,
	NATURAL,
	NOT,
	NOT_LA,
	NOTNULL,
	NULL,
	Op,
	OPERATOR,
	opt_func_arguments,
	opt_ignore_nulls,
	opt_sort_clause,
	OR,
	OVERLAY,
	PARTITION,
	PIVOT,
	POSITIONAL,
	POSTFIXOP,
	PRECEDING,
	PRESERVE,
	qual_Op,
	RANGE,
	RESPECT,
	RIGHT,
	ROLLUP,
	ROWS,
	SEMI,
	SET,
	SIMILAR,
	SINGLE_COLON,
	sort_clause,
	STRIP,
	UMINUS,
	UNBOUNDED,
	UNION,
	UNPIVOT,
} from '../duckdb.ts';
import { bareLabelKeywords } from './aliases.ts';

/**
 * The operators of DuckDB 2.0, which bind as the levels of expression.gram do where the PEG parser accepts the expression,
 * and as the legacy parser binds them where only that one does. SHA-256 hash of the file, after `normalizeSource` in
 * generator/upstream-hash.ts. The path is relative to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/expression.gram':
		'3609a7c90914c5463482b6fae49ba32cbf166f01a8693bdd882729b4660ead18',
} as const;

/**
 * `==`, which the token filter makes from Op. It compares as `=` does, but stands only where an expression stands. It is no
 * postfix operator, which the legacy grammar takes, because `a == NOT b` then would be `(a ==) NOT b`.
 */
export const DOUBLE_EQUALS = token('DOUBLE_EQUALS');
/** `&`, `|`, `<<` and `>>`, which the token filter makes from Op. They bind more strongly than the other operators. */
export const BITWISE_OPERATOR = token('BITWISE_OPERATOR');
/** `~`, `~*`, `!~`, `!~*` and the forms `~~`, `~~*`, `~~~`, `!~~` and `!~~*` of LIKE, ILIKE and GLOB, which the token filter makes from Op. */
export const MATCH_OPERATOR = token('MATCH_OPERATOR');
/** The postfix operator `!`, which the token filter makes from Op. It binds as strongly as `::`, so `2 * 3!` is `2 * (3!)`. */
export const FACTORIAL = token('FACTORIAL');
/** IS DISTINCT FROM binds between the tests with IS and the comparisons. */
export const DISTINCT_FROM = precedenceName('DISTINCT_FROM');
/** A prefix operator such as `~` or `@` takes an operand of `+` and `-`, and it binds more strongly than the bitwise operators. */
export const PREFIX_OPERATOR = precedenceName('PREFIX_OPERATOR');

/** The keywords of the levels below, which have a precedence of their own. */
const keywordsWithPrecedence = new Set([
	SET,
	UNION,
	EXCEPT,
	INTERSECT,
	OR,
	AND,
	NOT,
	IS,
	ISNULL,
	NOTNULL,
	BETWEEN,
	IN,
	GLOB,
	LIKE,
	ILIKE,
	SIMILAR,
	ESCAPE,
	UNBOUNDED,
	GENERATED,
	NULL,
	PARTITION,
	RANGE,
	ROWS,
	GROUPS,
	PRECEDING,
	FOLLOWING,
	CUBE,
	ROLLUP,
	ENUM,
	OPERATOR,
	COLLATE,
	AT,
	JOIN,
	CROSS,
	LEFT,
	FULL,
	RIGHT,
	INNER,
	NATURAL,
	POSITIONAL,
	PIVOT,
	UNPIVOT,
	ANTI,
	SEMI,
	ASOF,
	PRESERVE,
	STRIP,
	IGNORE,
	RESPECT,
]);

/**
 * The levels of the legacy parser, with these changes for the PEG parser:
 * - IS DISTINCT FROM has its own level above IS, so `a IS DISTINCT FROM b IS NULL` is `(a IS DISTINCT FROM b) IS NULL`;
 * - the comparisons chain to the left, as in `1 < 2 < 3`, which the transformer rejects after the parse;
 * - `->>` binds as the other operators. `->` keeps the lowest level, so a lambda body extends as far as possible and `a -> b -> c`
 *   is `(a -> b) -> c`. The PEG parser reads `a = b -> c` as `a = (b -> c)`, which one level cannot give together with both;
 * - the operators of MATCH_OPERATOR bind above LIKE and below the other operators;
 * - COLLATE binds below AT TIME ZONE;
 * - the keywords that can be an alias without AS bind as IDENT.
 */
export const operatorLevels = replacePrecedence({
	expected: [
		left(SINGLE_COLON),
		nonAssociative(SET),
		left(UNION, EXCEPT),
		left(INTERSECT),
		left('->', '->>'),
		left(OR),
		left(AND),
		right(NOT),
		nonAssociative(IS, ISNULL, NOTNULL),
		nonAssociative('<', '>', '=', '<=', '>=', '<>'),
		nonAssociative(BETWEEN, IN, GLOB, LIKE, ILIKE, SIMILAR, NOT_LA),
		nonAssociative(ESCAPE),
		left(POSTFIXOP),
		nonAssociative(UNBOUNDED),
		nonAssociative(IDENT, GENERATED, NULL, PARTITION, RANGE, ROWS, GROUPS, PRECEDING, FOLLOWING, CUBE, ROLLUP, ENUM),
		left(Op, OPERATOR),
		left('+', '-'),
		left('*', '/', '%', '//'),
		left('^', '**'),
		left(AT),
		left(COLLATE),
		right(UMINUS),
		left('[', ']'),
		left('(', ')'),
		left('::'),
		left('.'),
		left(JOIN, CROSS, LEFT, FULL, RIGHT, INNER, NATURAL, POSITIONAL, PIVOT, UNPIVOT, ANTI, SEMI, ASOF),
		right(PRESERVE, STRIP, IGNORE, RESPECT),
	],
	replacement: [
		left(SINGLE_COLON),
		nonAssociative(SET),
		left(UNION, EXCEPT),
		left(INTERSECT),
		left('->'),
		left(OR),
		left(AND),
		right(NOT),
		nonAssociative(IS, ISNULL, NOTNULL),
		left(DISTINCT_FROM),
		left('<', '>', '=', '<=', '>=', '<>', DOUBLE_EQUALS),
		nonAssociative(BETWEEN, IN, GLOB, LIKE, ILIKE, SIMILAR, NOT_LA),
		nonAssociative(ESCAPE),
		left(MATCH_OPERATOR),
		left(POSTFIXOP),
		nonAssociative(UNBOUNDED),
		nonAssociative(
			IDENT,
			GENERATED,
			NULL,
			PARTITION,
			RANGE,
			ROWS,
			GROUPS,
			PRECEDING,
			FOLLOWING,
			CUBE,
			ROLLUP,
			ENUM,
			...bareLabelKeywords.filter((item) => !keywordsWithPrecedence.has(item)),
		),
		left(Op, OPERATOR, '->>'),
		left(BITWISE_OPERATOR),
		right(PREFIX_OPERATOR),
		left('+', '-'),
		left('*', '/', '%', '//'),
		left('^', '**'),
		left(COLLATE),
		left(AT),
		right(UMINUS),
		left('[', ']'),
		left('(', ')'),
		left('::', FACTORIAL),
		left('.'),
		left(JOIN, CROSS, LEFT, FULL, RIGHT, INNER, NATURAL, POSITIONAL, PIVOT, UNPIVOT, ANTI, SEMI, ASOF),
		right(PRESERVE, STRIP, IGNORE, RESPECT),
	],
});

export const withoutLegacyBindings = removeAlternatives(
	a_expr,
	bindsLike(Op, sequence(qual_Op, a_expr)),
	bindsLike(IS, sequence(a_expr, IS, DISTINCT, FROM, a_expr)),
	bindsLike(IS, sequence(a_expr, IS, NOT, DISTINCT, FROM, a_expr)),
);

export const operators = addAlternatives(
	a_expr,
	bindsLike(PREFIX_OPERATOR, sequence(qual_Op, a_expr)),
	bindsLike(DISTINCT_FROM, sequence(a_expr, IS, DISTINCT, FROM, a_expr)),
	bindsLike(DISTINCT_FROM, sequence(a_expr, IS, NOT, DISTINCT, FROM, a_expr)),
	sequence(a_expr, DOUBLE_EQUALS, a_expr),
	bindsLike(PREFIX_OPERATOR, sequence(DOUBLE_EQUALS, a_expr)),
	sequence(a_expr, BITWISE_OPERATOR, a_expr),
	bindsLike(PREFIX_OPERATOR, sequence(BITWISE_OPERATOR, a_expr)),
	bindsLike(POSTFIXOP, sequence(a_expr, BITWISE_OPERATOR)),
	sequence(a_expr, MATCH_OPERATOR, a_expr),
	bindsLike(PREFIX_OPERATOR, sequence(MATCH_OPERATOR, a_expr)),
	bindsLike(POSTFIXOP, sequence(a_expr, MATCH_OPERATOR)),
	sequence(a_expr, FACTORIAL),
	bindsLike(PREFIX_OPERATOR, sequence(FACTORIAL, a_expr)),
);

export const withoutLegacyRestrictedBindings = removeAlternatives(
	b_expr,
	bindsLike(Op, sequence(qual_Op, b_expr)),
	bindsLike(IS, sequence(b_expr, IS, DISTINCT, FROM, b_expr)),
	bindsLike(IS, sequence(b_expr, IS, NOT, DISTINCT, FROM, b_expr)),
);

export const restrictedOperators = addAlternatives(
	b_expr,
	bindsLike(PREFIX_OPERATOR, sequence(qual_Op, b_expr)),
	bindsLike(DISTINCT_FROM, sequence(b_expr, IS, DISTINCT, FROM, b_expr)),
	bindsLike(DISTINCT_FROM, sequence(b_expr, IS, NOT, DISTINCT, FROM, b_expr)),
	sequence(b_expr, DOUBLE_EQUALS, b_expr),
	bindsLike(PREFIX_OPERATOR, sequence(DOUBLE_EQUALS, b_expr)),
	sequence(b_expr, BITWISE_OPERATOR, b_expr),
	bindsLike(PREFIX_OPERATOR, sequence(BITWISE_OPERATOR, b_expr)),
	bindsLike(POSTFIXOP, sequence(b_expr, BITWISE_OPERATOR)),
	sequence(b_expr, MATCH_OPERATOR, b_expr),
	bindsLike(PREFIX_OPERATOR, sequence(MATCH_OPERATOR, b_expr)),
	bindsLike(POSTFIXOP, sequence(b_expr, MATCH_OPERATOR)),
	sequence(b_expr, FACTORIAL),
	bindsLike(PREFIX_OPERATOR, sequence(FACTORIAL, b_expr)),
);

/** The operators of the token filter also stand in `OPERATOR(...)`, before ANY and ALL, and after USING in ORDER BY. */
export const operatorNames = addAlternatives(all_Op, DOUBLE_EQUALS, BITWISE_OPERATOR, MATCH_OPERATOR, FACTORIAL);

/** A method call takes DISTINCT, ORDER BY and IGNORE NULLS, as a function call does. */
export const withoutPlainMethodArguments = removeAlternatives(opt_func_arguments, sequence('(', func_arg_list, ')'));
export const methodArguments = addAlternatives(
	opt_func_arguments,
	sequence('(', func_arg_list, opt_sort_clause, opt_ignore_nulls, ')'),
	sequence('(', sort_clause, opt_ignore_nulls, ')'),
	sequence('(', ALL, func_arg_list, opt_sort_clause, opt_ignore_nulls, ')'),
	sequence('(', DISTINCT, func_arg_list, opt_sort_clause, opt_ignore_nulls, ')'),
);

/** OVERLAY is also a function with plain arguments. */
export const overlayCall = addAlternatives(func_expr_common_subexpr, sequence(OVERLAY, '(', expr_list, ')'));

/** NOT before GLOB and before a match operator, which the token filter makes NOT_LA, as before LIKE. */
export const notGlob = addAlternatives(
	a_expr,
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, GLOB, a_expr)),
	bindsLike(NOT_LA, sequence(a_expr, NOT_LA, MATCH_OPERATOR, a_expr)),
);
