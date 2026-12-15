// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, nothing, optional, rule, sequence } from '../../generator/rules.ts';
import { a_expr, b_expr } from './expressions.ts';
import { ColId, Sconst, attr_name } from './names.ts';
import { any_operator, param_name } from './statements-functions.ts';
import { Typename } from './types.ts';
import {
	ALL, ANY, ASYMMETRIC, CASE, DAY, ELSE, END, ESCAPE, FOR, FROM, HOUR, IDENTIFIER, ILIKE, IN, LIKE, MINUTE, MONTH, NFC,
	NFD, NFKC, NFKD, NOT_BEFORE_PREDICATE, OPERATOR, OPERATOR_SYMBOL, PLACING, ROW, SECOND, SIMILAR, SOME, THEN, WHEN,
	YEAR,
} from './tokens.ts';

/* Explicit row production.
 *
 * SQL99 allows an optional ROW keyword, so we can now do single-element rows
 * without conflicting with the parenthesized a_expr production.  Without the
 * ROW keyword, there must be more than one a_expr inside the parens.
 */
// gram.y line 16921
export const row = rule(() => choice(
	sequence(ROW, '(', expr_list, ')'),
	sequence(ROW, '(', ')'),
	sequence('(', expr_list, ',', a_expr, ')'),
));

// gram.y line 16926
export const explicit_row = rule(() => choice(sequence(ROW, '(', expr_list, ')'), sequence(ROW, '(', ')')));

// gram.y line 16930
export const implicit_row = rule(() => sequence('(', expr_list, ',', a_expr, ')'));

// gram.y line 16933
export const sub_type = rule(() => choice(ANY, SOME, ALL));

// gram.y line 16938
export const all_Op = rule(() => choice(OPERATOR_SYMBOL, MathOp));

// gram.y line 16942
export const MathOp = rule(() => choice('+', '-', '*', '/', '%', '^', '<', '>', '=', '<=', '>=', '<>'));

// gram.y line 16956
export const qual_Op = rule(() => choice(OPERATOR_SYMBOL, sequence(OPERATOR, '(', any_operator, ')')));

// gram.y line 16962
export const qual_all_Op = rule(() => choice(all_Op, sequence(OPERATOR, '(', any_operator, ')')));

// gram.y line 16969
export const subquery_Op = rule(() => choice(
	all_Op,
	sequence(OPERATOR, '(', any_operator, ')'),
	LIKE,
	sequence(NOT_BEFORE_PREDICATE, LIKE),
	ILIKE,
	sequence(NOT_BEFORE_PREDICATE, ILIKE),
));

// gram.y line 16992
export const expr_list = rule(() => list(a_expr, { separator: ',' }));

/* function arguments can have names */
// gram.y line 17003
export const func_arg_list = rule(() => list(func_arg_expr, { separator: ',' }));

// gram.y line 17013
export const func_arg_expr = rule(() => choice(
	a_expr,
	sequence(param_name, ':=', a_expr),
	sequence(param_name, '=>', a_expr),
));

// gram.y line 17039
export const func_arg_list_opt = rule(() => optional(func_arg_list));

// gram.y line 17043
export const type_list = rule(() => list(Typename, { separator: ',' }));

// gram.y line 17047
export const array_expr = rule(() => choice(
	sequence('[', expr_list, ']'),
	sequence('[', array_expr_list, ']'),
	sequence('[', ']'),
));

// gram.y line 17061
export const array_expr_list = rule(() => list(array_expr, { separator: ',' }));

// gram.y line 17066
export const extract_list = rule(() => sequence(extract_arg, FROM, a_expr));

/* Allow delimited string Sconst in extract_arg as an SQL extension.
 * - thomas 2001-04-12
 */
// gram.y line 17076
export const extract_arg = rule(() => choice(IDENTIFIER, YEAR, MONTH, DAY, HOUR, MINUTE, SECOND, Sconst));

// gram.y line 17087
export const unicode_normal_form = rule(() => choice(NFC, NFD, NFKC, NFKD));

/* OVERLAY() arguments */
// gram.y line 17095
export const overlay_list = rule(() => choice(
	sequence(a_expr, PLACING, a_expr, FROM, a_expr, FOR, a_expr),
	sequence(a_expr, PLACING, a_expr, FROM, a_expr),
));

/* position_list uses b_expr not a_expr to avoid conflict with general IN */
// gram.y line 17109
export const position_list = rule(() => sequence(b_expr, IN, b_expr));

/*
 * SUBSTRING() arguments
 *
 * Note that SQL:1999 has both
 *     text FROM int FOR int
 * and
 *     text FROM pattern FOR escape
 *
 * In the parser we map them both to a call to the substring() function and
 * rely on type resolution to pick the right one.
 *
 * In SQL:2003, the second variant was changed to
 *     text SIMILAR pattern ESCAPE escape
 * We could in theory map that to a different function internally, but
 * since we still support the SQL:1999 version, we don't.  However,
 * ruleutils.c will reverse-list the call in the newer style.
 */
// gram.y line 17130
export const substr_list = rule(() => choice(
	sequence(a_expr, FROM, a_expr, FOR, a_expr),
	sequence(a_expr, FOR, a_expr, FROM, a_expr),
	sequence(a_expr, FROM, a_expr),
	sequence(a_expr, FOR, a_expr),
	sequence(a_expr, SIMILAR, a_expr, ESCAPE, a_expr),
));

// gram.y line 17174
export const trim_list = rule(() => choice(sequence(a_expr, FROM, expr_list), sequence(FROM, expr_list), expr_list));

/*
 * Define SQL-style CASE clause.
 * - Full specification
 *	CASE WHEN a = b THEN c ... ELSE d END
 * - Implicit argument
 *	CASE a WHEN b THEN c ... ELSE d END
 */
// gram.y line 17186
export const case_expr = rule(() => sequence(CASE, case_arg, when_clause_list, case_default, END));

// gram.y line 17199
export const when_clause_list = rule(() => list(when_clause));

// gram.y line 17205
export const when_clause = rule(() => sequence(WHEN, a_expr, THEN, a_expr));

// gram.y line 17217
export const case_default = rule(() => optional(sequence(ELSE, a_expr)));

// gram.y line 17222
export const case_arg = rule(() => optional(a_expr));

// gram.y line 17226
export const columnref = rule(() => choice(ColId, sequence(ColId, indirection)));

// gram.y line 17236
export const indirection_el = rule(() => choice(
	sequence('.', attr_name),
	sequence('.', '*'),
	sequence('[', a_expr, ']'),
	sequence('[', opt_slice_bound, ':', opt_slice_bound, ']'),
));

// gram.y line 17265
export const opt_slice_bound = rule(() => optional(a_expr));

// gram.y line 17270
export const indirection = rule(() => list(indirection_el));

// gram.y line 17275
export const opt_indirection = rule(() => choice(nothing, sequence(opt_indirection, indirection_el)));

// gram.y line 17280
export const opt_asymmetric = rule(() => optional(ASYMMETRIC));
