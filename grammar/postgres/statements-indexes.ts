// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { a_expr, func_expr_windowless } from './expressions.ts';
import { relation_expr, where_clause } from './from-clause.ts';
import { ColId, name } from './names.ts';
import { opt_concurrently, opt_qualified_name, opt_single_name } from './start.ts';
import { opt_reloptions, reloptions } from './statements-alter-table.ts';
import { OptTableSpace, opt_unique_null_treatment } from './statements-create-table.ts';
import { any_name } from './statements-drop.ts';
import {
	ASC, COLLATE, CREATE, DESC, EXISTS, FIRST, IF, INCLUDE, INDEX, LAST, NOT, NULLS_BEFORE_FIRST_OR_LAST, ON, UNIQUE,
	USING,
} from './tokens.ts';

// gram.y line 8329
export const IndexStmt = rule(() => choice(
	sequence(CREATE, opt_unique, INDEX, opt_concurrently, opt_single_name, ON, relation_expr, access_method_clause, '(', index_params, ')', opt_include, opt_unique_null_treatment, opt_reloptions, OptTableSpace, where_clause),
	sequence(CREATE, opt_unique, INDEX, opt_concurrently, IF, NOT, EXISTS, name, ON, relation_expr, access_method_clause, '(', index_params, ')', opt_include, opt_unique_null_treatment, opt_reloptions, OptTableSpace, where_clause),
));

// gram.y line 8395
export const opt_unique = rule(() => optional(UNIQUE));

// gram.y line 8400
export const access_method_clause = rule(() => optional(sequence(USING, name)));

// gram.y line 8405
export const index_params = rule(() => list(index_elem, { separator: ',' }));

// gram.y line 8410
export const index_elem_options = rule(() => choice(
	sequence(opt_collate, opt_qualified_name, opt_asc_desc, opt_nulls_order),
	sequence(opt_collate, any_name, reloptions, opt_asc_desc, opt_nulls_order),
));

/*
 * Index attributes can be either simple column references, or arbitrary
 * expressions in parens.  For backwards-compatibility reasons, we allow
 * an expression that's just a function call to be written without parens.
 */
// gram.y line 8444
export const index_elem = rule(() => choice(
	sequence(ColId, index_elem_options),
	sequence(func_expr_windowless, index_elem_options),
	sequence('(', a_expr, ')', index_elem_options),
));

// gram.y line 8464
export const opt_include = rule(() => optional(sequence(INCLUDE, '(', index_including_params, ')')));

// gram.y line 8468
export const index_including_params = rule(() => list(index_elem, { separator: ',' }));

// gram.y line 8472
export const opt_collate = rule(() => optional(sequence(COLLATE, any_name)));

// gram.y line 8477
export const opt_asc_desc = rule(() => optional(choice(ASC, DESC)));

// gram.y line 8482
export const opt_nulls_order = rule(() => optional(choice(
	sequence(NULLS_BEFORE_FIRST_OR_LAST, FIRST),
	sequence(NULLS_BEFORE_FIRST_OR_LAST, LAST),
)));
