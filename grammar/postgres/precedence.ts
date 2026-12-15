// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { left, nonAssociative, right } from '../../generator/rules.ts';
import {
	AND, AT, BETWEEN, COLLATE, CROSS, CUBE, ESCAPE, EXCEPT, FOLLOWING, FULL, GROUPS, IDENTIFIER, ILIKE, IN, INNER,
	INTERSECT, IS, ISNULL, JOIN, KEYS, LEFT, LIKE, NATURAL, NESTED, NOT, NOTNULL, NOT_BEFORE_PREDICATE, OBJECT, OPERATOR,
	OPERATOR_SYMBOL, OR, PARTITION, PATH, PRECEDING, RANGE, RIGHT, ROLLUP, ROWS, SCALAR, SET, SIMILAR, UNARY_MINUS,
	UNBOUNDED, UNION, VALUE, WITH, WITHOUT,
} from './tokens.ts';

/** The precedence levels, from the weakest to the strongest binding. */
export const precedence = [
	left(UNION, EXCEPT),
	left(INTERSECT),
	left(OR),
	left(AND),
	right(NOT),
	nonAssociative(IS, ISNULL, NOTNULL),
	nonAssociative('<', '>', '=', '<=', '>=', '<>'),
	nonAssociative(BETWEEN, IN, LIKE, ILIKE, SIMILAR, NOT_BEFORE_PREDICATE),
	nonAssociative(ESCAPE),
	nonAssociative(UNBOUNDED, NESTED),
	nonAssociative(IDENTIFIER, PARTITION, RANGE, ROWS, GROUPS, PRECEDING, FOLLOWING, CUBE, ROLLUP, SET, KEYS, OBJECT, SCALAR, VALUE, WITH, WITHOUT, PATH),
	left(OPERATOR_SYMBOL, OPERATOR),
	left('+', '-'),
	left('*', '/', '%'),
	left('^'),
	left(AT),
	left(COLLATE),
	right(UNARY_MINUS),
	left('[', ']'),
	left('(', ')'),
	left('::'),
	left('.'),
	left(JOIN, CROSS, LEFT, FULL, RIGHT, INNER, NATURAL),
];
