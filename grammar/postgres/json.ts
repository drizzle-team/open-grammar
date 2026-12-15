// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { bindsLike, choice, list, nothing, optional, rule, sequence } from '../../generator/rules.ts';
import { a_expr, c_expr } from './expressions.ts';
import { ColLabel, name } from './names.ts';
import { sortby_list } from './queries.ts';
import { Typename } from './types.ts';
import {
	ABSENT, ARRAY, AS, BY, CONDITIONAL, DEFAULT, EMPTY, ENCODING, ERROR, FALSE, FORMAT_BEFORE_JSON, JSON, JSON_ARRAYAGG,
	JSON_OBJECTAGG, KEEP, KEYS, NULL, OBJECT, OMIT, ON, ORDER, PASSING, QUOTES, RETURNING, SCALAR, STRING, TRUE, UNBOUNDED,
	UNCONDITIONAL, UNIQUE, UNKNOWN, VALUE, WITH, WITHOUT, WRAPPER,
} from './tokens.ts';

/* SQL/JSON support */
// gram.y line 17285
export const json_passing_clause_opt = rule(() => optional(sequence(PASSING, json_arguments)));

// gram.y line 17290
export const json_arguments = rule(() => list(json_argument, { separator: ',' }));

// gram.y line 17295
export const json_argument = rule(() => sequence(json_value_expr, AS, ColLabel));

/* ARRAY is a noise word */
// gram.y line 17307
export const json_wrapper_behavior = rule(() => optional(choice(
	sequence(WITHOUT, WRAPPER),
	sequence(WITHOUT, ARRAY, WRAPPER),
	sequence(WITH, WRAPPER),
	sequence(WITH, ARRAY, WRAPPER),
	sequence(WITH, CONDITIONAL, ARRAY, WRAPPER),
	sequence(WITH, UNCONDITIONAL, ARRAY, WRAPPER),
	sequence(WITH, CONDITIONAL, WRAPPER),
	sequence(WITH, UNCONDITIONAL, WRAPPER),
)));

// gram.y line 17319
export const json_behavior = rule(() => choice(sequence(DEFAULT, a_expr), json_behavior_type));

// gram.y line 17326
export const json_behavior_type = rule(() => choice(
	ERROR,
	NULL,
	TRUE,
	FALSE,
	UNKNOWN,
	sequence(EMPTY, ARRAY),
	sequence(EMPTY, OBJECT),
	EMPTY,
));

// gram.y line 17338
export const json_behavior_clause_opt = rule(() => optional(choice(
	sequence(json_behavior, ON, EMPTY),
	sequence(json_behavior, ON, ERROR),
	sequence(json_behavior, ON, EMPTY, json_behavior, ON, ERROR),
)));

// gram.y line 17349
export const json_on_error_clause_opt = rule(() => optional(sequence(json_behavior, ON, ERROR)));

// gram.y line 17356
export const json_value_expr = rule(() => sequence(a_expr, json_format_clause_opt));

// gram.y line 17365
export const json_format_clause = rule(() => choice(
	sequence(FORMAT_BEFORE_JSON, JSON, ENCODING, name),
	sequence(FORMAT_BEFORE_JSON, JSON),
));

// gram.y line 17390
export const json_format_clause_opt = rule(() => optional(json_format_clause));

// gram.y line 17401
export const json_quotes_clause_opt = rule(() => optional(choice(
	sequence(KEEP, QUOTES, ON, SCALAR, STRING),
	sequence(KEEP, QUOTES),
	sequence(OMIT, QUOTES, ON, SCALAR, STRING),
	sequence(OMIT, QUOTES),
)));

// gram.y line 17409
export const json_returning_clause_opt = rule(() => optional(sequence(RETURNING, Typename, json_format_clause_opt)));

/*
 * We must assign the only-JSON production a precedence less than IDENT in
 * order to favor shifting over reduction when JSON is followed by VALUE_P,
 * OBJECT_P, or SCALAR.  (ARRAY doesn't need that treatment, because it's a
 * fully reserved word.)  Because json_predicate_type_constraint is always
 * followed by json_key_uniqueness_constraint_opt, we also need the only-JSON
 * production to have precedence less than WITH and WITHOUT.  UNBOUNDED isn't
 * really related to this syntax, but it's a convenient choice because it
 * already has a precedence less than IDENT for other reasons.
 */
// gram.y line 17432
export const json_predicate_type_constraint = rule(() => choice(
	bindsLike(UNBOUNDED, JSON),
	sequence(JSON, VALUE),
	sequence(JSON, ARRAY),
	sequence(JSON, OBJECT),
	sequence(JSON, SCALAR),
));

/*
 * KEYS is a noise word here.  To avoid shift/reduce conflicts, assign the
 * KEYS-less productions a precedence less than IDENT (i.e., less than KEYS).
 * This prevents reducing them when the next token is KEYS.
 */
// gram.y line 17445
export const json_key_uniqueness_constraint_opt = rule(() => choice(
	sequence(WITH, UNIQUE, KEYS),
	bindsLike(UNBOUNDED, sequence(WITH, UNIQUE)),
	sequence(WITHOUT, UNIQUE, KEYS),
	bindsLike(UNBOUNDED, sequence(WITHOUT, UNIQUE)),
	bindsLike(UNBOUNDED, nothing),
));

// gram.y line 17453
export const json_name_and_value_list = rule(() => list(json_name_and_value, { separator: ',' }));

// gram.y line 17460
export const json_name_and_value = rule(() => choice(
	sequence(c_expr, VALUE, json_value_expr),
	sequence(a_expr, ':', json_value_expr),
));

/* empty means false for objects, true for arrays */
// gram.y line 17474
export const json_object_constructor_null_clause_opt = rule(() => optional(choice(
	sequence(NULL, ON, NULL),
	sequence(ABSENT, ON, NULL),
)));

// gram.y line 17480
export const json_array_constructor_null_clause_opt = rule(() => optional(choice(
	sequence(NULL, ON, NULL),
	sequence(ABSENT, ON, NULL),
)));

// gram.y line 17486
export const json_value_expr_list = rule(() => list(json_value_expr, { separator: ',' }));

// gram.y line 17491
export const json_aggregate_func = rule(() => choice(
	sequence(JSON_OBJECTAGG, '(', json_name_and_value, json_object_constructor_null_clause_opt, json_key_uniqueness_constraint_opt, json_returning_clause_opt, ')'),
	sequence(JSON_ARRAYAGG, '(', json_value_expr, json_array_aggregate_order_by_clause_opt, json_array_constructor_null_clause_opt, json_returning_clause_opt, ')'),
));

// gram.y line 17529
export const json_array_aggregate_order_by_clause_opt = rule(() => optional(sequence(ORDER, BY, sortby_list)));
