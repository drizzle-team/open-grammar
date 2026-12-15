// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { bindsLike, choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import {
	array_expr, case_expr, columnref, explicit_row, expr_list, extract_list, func_arg_expr, func_arg_list,
	func_arg_list_opt, implicit_row, indirection, opt_asymmetric, opt_indirection, overlay_list, position_list, qual_Op,
	row, sub_type, subquery_Op, substr_list, trim_list, unicode_normal_form,
} from './expression-parts.ts';
import {
	json_aggregate_func, json_array_constructor_null_clause_opt, json_behavior_clause_opt, json_format_clause_opt,
	json_key_uniqueness_constraint_opt, json_name_and_value_list, json_object_constructor_null_clause_opt,
	json_on_error_clause_opt, json_passing_clause_opt, json_predicate_type_constraint, json_quotes_clause_opt,
	json_returning_clause_opt, json_value_expr, json_value_expr_list, json_wrapper_behavior,
} from './json.ts';
import { AexprConst, ColLabel, Iconst, func_name } from './names.ts';
import { opt_sort_clause, select_no_parens, select_with_parens } from './queries.ts';
import { opt_unique_null_treatment } from './statements-create-table.ts';
import { any_name } from './statements-drop.ts';
import { SimpleTypename, Typename } from './types.ts';
import { filter_clause, null_treatment, over_clause, within_group_clause } from './windows.ts';
import {
	ALL, AND, ARRAY, AS, AT, BETWEEN, BOTH, BY, CAST, COALESCE, COLLATE, COLLATION, CONTENT, CURRENT_CATALOG, CURRENT_DATE,
	CURRENT_ROLE, CURRENT_SCHEMA, CURRENT_TIME, CURRENT_TIMESTAMP, CURRENT_USER, DEFAULT, DISTINCT, DOCUMENT, ESCAPE,
	EXISTS, EXTRACT, FALSE, FOR, FROM, GREATEST, GROUPING, ILIKE, IN, INDENT, IS, ISNULL, JSON, JSON_ARRAY, JSON_EXISTS,
	JSON_OBJECT, JSON_QUERY, JSON_SCALAR, JSON_SERIALIZE, JSON_VALUE, LEADING, LEAST, LIKE, LOCAL, LOCALTIME,
	LOCALTIMESTAMP, MERGE_ACTION, NAME, NO, NORMALIZE, NORMALIZED, NOT, NOTNULL, NOT_BEFORE_PREDICATE, NULL, NULLIF,
	OPERATOR_SYMBOL, OR, OVERLAPS, OVERLAY, PARAMETER_REFERENCE, PASSING, POSITION, PRESERVE, REF, SESSION_USER, SIMILAR,
	STANDALONE, STRIP, SUBSTRING, SYMMETRIC, SYSTEM_USER, TIME, TO, TRAILING, TREAT, TRIM, TRUE, UNARY_MINUS, UNIQUE,
	UNKNOWN, USER, VALUE, VARIADIC, VERSION, WHITESPACE, XMLATTRIBUTES, XMLCONCAT, XMLELEMENT, XMLEXISTS, XMLFOREST,
	XMLPARSE, XMLPI, XMLROOT, XMLSERIALIZE, YES, ZONE,
} from './tokens.ts';

/*
 * General expressions
 * This is the heart of the expression syntax.
 *
 * We have two expression types: a_expr is the unrestricted kind, and
 * b_expr is a subset that must be used in some places to avoid shift/reduce
 * conflicts.  For example, we can't do BETWEEN as "BETWEEN a_expr AND a_expr"
 * because that use of AND conflicts with AND as a boolean operator.  So,
 * b_expr is used in BETWEEN and we remove boolean keywords from b_expr.
 *
 * Note that '(' a_expr ')' is a b_expr, so an unrestricted expression can
 * always be used by surrounding it with parens.
 *
 * c_expr is all the productions that are common to a_expr and b_expr;
 * it's factored out just to eliminate redundant coding.
 *
 * Be careful of productions involving more than one terminal token.
 * By default, bison will assign such productions the precedence of their
 * last terminal, but in nearly all cases you want it to be the precedence
 * of the first terminal instead; otherwise you will not get the behavior
 * you expect!  So we use %prec annotations freely to set precedences.
 */
// gram.y line 15215
export const a_expr = rule(() => choice(
	c_expr,
	sequence(a_expr, '::', Typename),
	sequence(a_expr, COLLATE, any_name),
	bindsLike(AT, sequence(a_expr, AT, TIME, ZONE, a_expr)),
	bindsLike(AT, sequence(a_expr, AT, LOCAL)),
	bindsLike(UNARY_MINUS, sequence('+', a_expr)),
	bindsLike(UNARY_MINUS, sequence('-', a_expr)),
	sequence(a_expr, '+', a_expr),
	sequence(a_expr, '-', a_expr),
	sequence(a_expr, '*', a_expr),
	sequence(a_expr, '/', a_expr),
	sequence(a_expr, '%', a_expr),
	sequence(a_expr, '^', a_expr),
	sequence(a_expr, '<', a_expr),
	sequence(a_expr, '>', a_expr),
	sequence(a_expr, '=', a_expr),
	sequence(a_expr, '<=', a_expr),
	sequence(a_expr, '>=', a_expr),
	sequence(a_expr, '<>', a_expr),
	bindsLike(OPERATOR_SYMBOL, sequence(a_expr, qual_Op, a_expr)),
	bindsLike(OPERATOR_SYMBOL, sequence(qual_Op, a_expr)),
	sequence(a_expr, AND, a_expr),
	sequence(a_expr, OR, a_expr),
	sequence(NOT, a_expr),
	bindsLike(NOT, sequence(NOT_BEFORE_PREDICATE, a_expr)),
	sequence(a_expr, LIKE, a_expr),
	bindsLike(LIKE, sequence(a_expr, LIKE, a_expr, ESCAPE, a_expr)),
	bindsLike(NOT_BEFORE_PREDICATE, sequence(a_expr, NOT_BEFORE_PREDICATE, LIKE, a_expr)),
	bindsLike(NOT_BEFORE_PREDICATE, sequence(a_expr, NOT_BEFORE_PREDICATE, LIKE, a_expr, ESCAPE, a_expr)),
	sequence(a_expr, ILIKE, a_expr),
	bindsLike(ILIKE, sequence(a_expr, ILIKE, a_expr, ESCAPE, a_expr)),
	bindsLike(NOT_BEFORE_PREDICATE, sequence(a_expr, NOT_BEFORE_PREDICATE, ILIKE, a_expr)),
	bindsLike(NOT_BEFORE_PREDICATE, sequence(a_expr, NOT_BEFORE_PREDICATE, ILIKE, a_expr, ESCAPE, a_expr)),
	bindsLike(SIMILAR, sequence(a_expr, SIMILAR, TO, a_expr)),
	bindsLike(SIMILAR, sequence(a_expr, SIMILAR, TO, a_expr, ESCAPE, a_expr)),
	bindsLike(NOT_BEFORE_PREDICATE, sequence(a_expr, NOT_BEFORE_PREDICATE, SIMILAR, TO, a_expr)),
	bindsLike(NOT_BEFORE_PREDICATE, sequence(a_expr, NOT_BEFORE_PREDICATE, SIMILAR, TO, a_expr, ESCAPE, a_expr)),
	bindsLike(IS, sequence(a_expr, IS, NULL)),
	sequence(a_expr, ISNULL),
	bindsLike(IS, sequence(a_expr, IS, NOT, NULL)),
	sequence(a_expr, NOTNULL),
	sequence(row, OVERLAPS, row),
	bindsLike(IS, sequence(a_expr, IS, TRUE)),
	bindsLike(IS, sequence(a_expr, IS, NOT, TRUE)),
	bindsLike(IS, sequence(a_expr, IS, FALSE)),
	bindsLike(IS, sequence(a_expr, IS, NOT, FALSE)),
	bindsLike(IS, sequence(a_expr, IS, UNKNOWN)),
	bindsLike(IS, sequence(a_expr, IS, NOT, UNKNOWN)),
	bindsLike(IS, sequence(a_expr, IS, DISTINCT, FROM, a_expr)),
	bindsLike(IS, sequence(a_expr, IS, NOT, DISTINCT, FROM, a_expr)),
	bindsLike(BETWEEN, sequence(a_expr, BETWEEN, opt_asymmetric, b_expr, AND, a_expr)),
	bindsLike(
		NOT_BEFORE_PREDICATE,
		sequence(a_expr, NOT_BEFORE_PREDICATE, BETWEEN, opt_asymmetric, b_expr, AND, a_expr),
	),
	bindsLike(BETWEEN, sequence(a_expr, BETWEEN, SYMMETRIC, b_expr, AND, a_expr)),
	bindsLike(NOT_BEFORE_PREDICATE, sequence(a_expr, NOT_BEFORE_PREDICATE, BETWEEN, SYMMETRIC, b_expr, AND, a_expr)),
	sequence(a_expr, IN, select_with_parens),
	sequence(a_expr, IN, '(', expr_list, ')'),
	bindsLike(NOT_BEFORE_PREDICATE, sequence(a_expr, NOT_BEFORE_PREDICATE, IN, select_with_parens)),
	sequence(a_expr, NOT_BEFORE_PREDICATE, IN, '(', expr_list, ')'),
	bindsLike(OPERATOR_SYMBOL, sequence(a_expr, subquery_Op, sub_type, select_with_parens)),
	bindsLike(OPERATOR_SYMBOL, sequence(a_expr, subquery_Op, sub_type, '(', a_expr, ')')),
	sequence(UNIQUE, opt_unique_null_treatment, select_with_parens),
	bindsLike(IS, sequence(a_expr, IS, DOCUMENT)),
	bindsLike(IS, sequence(a_expr, IS, NOT, DOCUMENT)),
	bindsLike(IS, sequence(a_expr, IS, NORMALIZED)),
	bindsLike(IS, sequence(a_expr, IS, unicode_normal_form, NORMALIZED)),
	bindsLike(IS, sequence(a_expr, IS, NOT, NORMALIZED)),
	bindsLike(IS, sequence(a_expr, IS, NOT, unicode_normal_form, NORMALIZED)),
	bindsLike(IS, sequence(a_expr, IS, json_predicate_type_constraint, json_key_uniqueness_constraint_opt)),
	bindsLike(IS, sequence(a_expr, IS, NOT, json_predicate_type_constraint, json_key_uniqueness_constraint_opt)),
	DEFAULT,
));

/*
 * Restricted expressions
 *
 * b_expr is a subset of the complete expression syntax defined by a_expr.
 *
 * Presently, AND, NOT, IS, and IN are the a_expr keywords that would
 * cause trouble in the places where b_expr is used.  For simplicity, we
 * just eliminate all the boolean-keyword-operator productions from b_expr.
 */
// gram.y line 15726
export const b_expr = rule(() => choice(
	c_expr,
	sequence(b_expr, '::', Typename),
	bindsLike(UNARY_MINUS, sequence('+', b_expr)),
	bindsLike(UNARY_MINUS, sequence('-', b_expr)),
	sequence(b_expr, '+', b_expr),
	sequence(b_expr, '-', b_expr),
	sequence(b_expr, '*', b_expr),
	sequence(b_expr, '/', b_expr),
	sequence(b_expr, '%', b_expr),
	sequence(b_expr, '^', b_expr),
	sequence(b_expr, '<', b_expr),
	sequence(b_expr, '>', b_expr),
	sequence(b_expr, '=', b_expr),
	sequence(b_expr, '<=', b_expr),
	sequence(b_expr, '>=', b_expr),
	sequence(b_expr, '<>', b_expr),
	bindsLike(OPERATOR_SYMBOL, sequence(b_expr, qual_Op, b_expr)),
	bindsLike(OPERATOR_SYMBOL, sequence(qual_Op, b_expr)),
	bindsLike(IS, sequence(b_expr, IS, DISTINCT, FROM, b_expr)),
	bindsLike(IS, sequence(b_expr, IS, NOT, DISTINCT, FROM, b_expr)),
	bindsLike(IS, sequence(b_expr, IS, DOCUMENT)),
	bindsLike(IS, sequence(b_expr, IS, NOT, DOCUMENT)),
));

/*
 * Productions that can be used in both a_expr and b_expr.
 *
 * Note: productions that refer recursively to a_expr or b_expr mostly
 * cannot appear here.	However, it's OK to refer to a_exprs that occur
 * inside parentheses, such as function arguments; that cannot introduce
 * ambiguity to the b_expr syntax.
 */
// gram.y line 15791
export const c_expr = rule(() => choice(
	columnref,
	AexprConst,
	sequence(PARAMETER_REFERENCE, opt_indirection),
	sequence('(', a_expr, ')', opt_indirection),
	case_expr,
	func_expr,
	bindsLike(UNARY_MINUS, select_with_parens),
	sequence(select_with_parens, indirection),
	sequence(EXISTS, select_with_parens),
	sequence(ARRAY, select_with_parens),
	sequence(ARRAY, array_expr),
	explicit_row,
	implicit_row,
	sequence(GROUPING, '(', expr_list, ')'),
));

// gram.y line 15928
export const func_application = rule(() => choice(
	sequence(func_name, '(', ')'),
	sequence(func_name, '(', func_arg_list, opt_sort_clause, ')'),
	sequence(func_name, '(', VARIADIC, func_arg_expr, opt_sort_clause, ')'),
	sequence(func_name, '(', func_arg_list, ',', VARIADIC, func_arg_expr, opt_sort_clause, ')'),
	sequence(func_name, '(', ALL, func_arg_list, opt_sort_clause, ')'),
	sequence(func_name, '(', DISTINCT, func_arg_list, opt_sort_clause, ')'),
	sequence(func_name, '(', '*', ')'),
));

/*
 * func_expr and its cousin func_expr_windowless are split out from c_expr just
 * so that we have classifications for "everything that is a function call or
 * looks like one".  This isn't very important, but it saves us having to
 * document which variants are legal in places like "FROM function()" or the
 * backwards-compatible functional-index syntax for CREATE INDEX.
 * (Note that many of the special SQL functions wouldn't actually make any
 * sense as functional index entries, but we ignore that consideration here.)
 */
// gram.y line 16017
export const func_expr = rule(() => choice(
	sequence(func_application, within_group_clause, filter_clause, null_treatment, over_clause),
	sequence(json_aggregate_func, filter_clause, over_clause),
	func_expr_common_subexpr,
));

/*
 * Like func_expr but does not accept WINDOW functions directly
 * (but they can still be contained in arguments for functions etc).
 * Use this when window expressions are not allowed, where needed to
 * disambiguate the grammar (e.g. in CREATE INDEX).
 */
// gram.y line 16074
export const func_expr_windowless = rule(() => choice(func_application, func_expr_common_subexpr, json_aggregate_func));

/*
 * Special expressions that are considered to be functions.
 */
// gram.y line 16083
export const func_expr_common_subexpr = rule(() => choice(
	sequence(COLLATION, FOR, '(', a_expr, ')'),
	CURRENT_DATE,
	CURRENT_TIME,
	sequence(CURRENT_TIME, '(', Iconst, ')'),
	CURRENT_TIMESTAMP,
	sequence(CURRENT_TIMESTAMP, '(', Iconst, ')'),
	LOCALTIME,
	sequence(LOCALTIME, '(', Iconst, ')'),
	LOCALTIMESTAMP,
	sequence(LOCALTIMESTAMP, '(', Iconst, ')'),
	CURRENT_ROLE,
	CURRENT_USER,
	SESSION_USER,
	SYSTEM_USER,
	USER,
	CURRENT_CATALOG,
	CURRENT_SCHEMA,
	sequence(CAST, '(', a_expr, AS, Typename, ')'),
	sequence(EXTRACT, '(', extract_list, ')'),
	sequence(NORMALIZE, '(', a_expr, ')'),
	sequence(NORMALIZE, '(', a_expr, ',', unicode_normal_form, ')'),
	sequence(OVERLAY, '(', overlay_list, ')'),
	sequence(OVERLAY, '(', func_arg_list_opt, ')'),
	sequence(POSITION, '(', position_list, ')'),
	sequence(SUBSTRING, '(', substr_list, ')'),
	sequence(SUBSTRING, '(', func_arg_list_opt, ')'),
	sequence(TREAT, '(', a_expr, AS, Typename, ')'),
	sequence(TRIM, '(', BOTH, trim_list, ')'),
	sequence(TRIM, '(', LEADING, trim_list, ')'),
	sequence(TRIM, '(', TRAILING, trim_list, ')'),
	sequence(TRIM, '(', trim_list, ')'),
	sequence(NULLIF, '(', a_expr, ',', a_expr, ')'),
	sequence(COALESCE, '(', expr_list, ')'),
	sequence(GREATEST, '(', expr_list, ')'),
	sequence(LEAST, '(', expr_list, ')'),
	sequence(XMLCONCAT, '(', expr_list, ')'),
	sequence(XMLELEMENT, '(', NAME, ColLabel, ')'),
	sequence(XMLELEMENT, '(', NAME, ColLabel, ',', xml_attributes, ')'),
	sequence(XMLELEMENT, '(', NAME, ColLabel, ',', expr_list, ')'),
	sequence(XMLELEMENT, '(', NAME, ColLabel, ',', xml_attributes, ',', expr_list, ')'),
	sequence(XMLEXISTS, '(', c_expr, xmlexists_argument, ')'),
	sequence(XMLFOREST, '(', labeled_expr_list, ')'),
	sequence(XMLPARSE, '(', document_or_content, a_expr, xml_whitespace_option, ')'),
	sequence(XMLPI, '(', NAME, ColLabel, ')'),
	sequence(XMLPI, '(', NAME, ColLabel, ',', a_expr, ')'),
	sequence(XMLROOT, '(', a_expr, ',', xml_root_version, opt_xml_root_standalone, ')'),
	sequence(XMLSERIALIZE, '(', document_or_content, a_expr, AS, SimpleTypename, xml_indent_option, ')'),
	sequence(JSON_OBJECT, '(', func_arg_list, ')'),
	sequence(JSON_OBJECT, '(', json_name_and_value_list, json_object_constructor_null_clause_opt, json_key_uniqueness_constraint_opt, json_returning_clause_opt, ')'),
	sequence(JSON_OBJECT, '(', json_returning_clause_opt, ')'),
	sequence(JSON_ARRAY, '(', json_value_expr_list, json_array_constructor_null_clause_opt, json_returning_clause_opt, ')'),
	sequence(JSON_ARRAY, '(', select_no_parens, json_format_clause_opt, json_returning_clause_opt, ')'),
	sequence(JSON_ARRAY, '(', json_returning_clause_opt, ')'),
	sequence(JSON, '(', json_value_expr, json_key_uniqueness_constraint_opt, ')'),
	sequence(JSON_SCALAR, '(', a_expr, ')'),
	sequence(JSON_SERIALIZE, '(', json_value_expr, json_returning_clause_opt, ')'),
	sequence(MERGE_ACTION, '(', ')'),
	sequence(JSON_QUERY, '(', json_value_expr, ',', a_expr, json_passing_clause_opt, json_returning_clause_opt, json_wrapper_behavior, json_quotes_clause_opt, json_behavior_clause_opt, ')'),
	sequence(JSON_EXISTS, '(', json_value_expr, ',', a_expr, json_passing_clause_opt, json_on_error_clause_opt, ')'),
	sequence(JSON_VALUE, '(', json_value_expr, ',', a_expr, json_passing_clause_opt, json_returning_clause_opt, json_behavior_clause_opt, ')'),
));

/*
 * SQL/XML support
 */
// gram.y line 16549
export const xml_root_version = rule(() => choice(sequence(VERSION, a_expr), sequence(VERSION, NO, VALUE)));

// gram.y line 16555
export const opt_xml_root_standalone = rule(() => optional(choice(
	sequence(',', STANDALONE, YES),
	sequence(',', STANDALONE, NO),
	sequence(',', STANDALONE, NO, VALUE),
)));

// gram.y line 16565
export const xml_attributes = rule(() => sequence(XMLATTRIBUTES, '(', labeled_expr_list, ')'));

// gram.y line 16568
export const labeled_expr_list = rule(() => list(labeled_expr, { separator: ',' }));

// gram.y line 16572
export const labeled_expr = rule(() => choice(sequence(a_expr, AS, ColLabel), a_expr));

// gram.y line 16590
export const document_or_content = rule(() => choice(DOCUMENT, CONTENT));

// gram.y line 16594
export const xml_indent_option = rule(() => optional(choice(INDENT, sequence(NO, INDENT))));

// gram.y line 16599
export const xml_whitespace_option = rule(() => optional(choice(
	sequence(PRESERVE, WHITESPACE),
	sequence(STRIP, WHITESPACE),
)));

/* We allow several variants for SQL and other compatibility. */
// gram.y line 16605
export const xmlexists_argument = rule(() => choice(
	sequence(PASSING, c_expr),
	sequence(PASSING, c_expr, xml_passing_mech),
	sequence(PASSING, xml_passing_mech, c_expr),
	sequence(PASSING, xml_passing_mech, c_expr, xml_passing_mech),
));

// gram.y line 16624
export const xml_passing_mech = rule(() => choice(sequence(BY, REF), sequence(BY, VALUE)));
