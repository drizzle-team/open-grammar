// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, rule, sequence } from '../../generator/rules.ts';
import { func_arg_list, indirection } from './expression-parts.ts';
import {
	bare_label_keyword, col_name_keyword, reserved_keyword, type_func_name_keyword, unreserved_keyword,
} from './keyword-categories.ts';
import { opt_sort_clause } from './queries.ts';
import { ConstInterval, ConstTypename, opt_interval } from './types.ts';
import {
	BIT_STRING_LITERAL, CURRENT_ROLE, CURRENT_USER, DECIMAL_LITERAL, FALSE, HEX_STRING_LITERAL, IDENTIFIER,
	INTEGER_LITERAL, NULL, SESSION_USER, STRING_LITERAL, TRUE,
} from './tokens.ts';

// gram.y line 17595
export const qualified_name_list = rule(() => list(qualified_name, { separator: ',' }));

/*
 * The production for a qualified relation name has to exactly match the
 * production for a qualified func_name, because in a FROM clause we cannot
 * tell which we are parsing until we see what comes after it ('(' for a
 * func_name, something else for a relation). Therefore we allow 'indirection'
 * which may contain subscripts, and reject that case in the C code.
 */
// gram.y line 17607
export const qualified_name = rule(() => choice(ColId, sequence(ColId, indirection)));

// gram.y line 17618
export const name_list = rule(() => list(name, { separator: ',' }));

// gram.y line 17625
export const name = rule(() => ColId);

// gram.y line 17627
export const attr_name = rule(() => ColLabel);

// gram.y line 17629
export const file_name = rule(() => Sconst);

/*
 * The production for a qualified func_name has to exactly match the
 * production for a qualified columnref, because we cannot tell which we
 * are parsing until we see what comes after it ('(' or Sconst for a func_name,
 * anything else for a columnref).  Therefore we allow 'indirection' which
 * may contain subscripts, and reject that case in the C code.  (If we
 * ever implement SQL99-like methods, such syntax may actually become legal!)
 */
// gram.y line 17639
export const func_name = rule(() => choice(type_function_name, sequence(ColId, indirection)));

/*
 * Constants
 */
// gram.y line 17652
export const AexprConst = rule(() => choice(
	Iconst,
	DECIMAL_LITERAL,
	Sconst,
	BIT_STRING_LITERAL,
	HEX_STRING_LITERAL,
	sequence(func_name, Sconst),
	sequence(func_name, '(', func_arg_list, opt_sort_clause, ')', Sconst),
	sequence(ConstTypename, Sconst),
	sequence(ConstInterval, Sconst, opt_interval),
	sequence(ConstInterval, '(', Iconst, ')', Sconst),
	TRUE,
	FALSE,
	NULL,
));

// gram.y line 17750
export const Iconst = rule(() => INTEGER_LITERAL);

// gram.y line 17751
export const Sconst = rule(() => STRING_LITERAL);

// gram.y line 17753
export const SignedIconst = rule(() => choice(Iconst, sequence('+', Iconst), sequence('-', Iconst)));

/* Role specifications */
// gram.y line 17759
export const RoleId = rule(() => RoleSpec);

// gram.y line 17800
export const RoleSpec = rule(() => choice(NonReservedWord, CURRENT_ROLE, CURRENT_USER, SESSION_USER));

// gram.y line 17842
export const role_list = rule(() => list(RoleSpec, { separator: ',' }));

/* Column identifier --- names that can be column, table, etc names.
 */
// gram.y line 17930
export const ColId = rule(() => choice(IDENTIFIER, unreserved_keyword, col_name_keyword));

/* Type/function identifier --- names that can be type or function names.
 */
// gram.y line 17937
export const type_function_name = rule(() => choice(IDENTIFIER, unreserved_keyword, type_func_name_keyword));

/* Any not-fully-reserved word --- these names can be, eg, role names.
 */
// gram.y line 17944
export const NonReservedWord = rule(() => choice(
	IDENTIFIER,
	unreserved_keyword,
	col_name_keyword,
	type_func_name_keyword,
));

/* Column label --- allowed labels in "AS" clauses.
 * This presently includes *all* Postgres keywords.
 */
// gram.y line 17953
export const ColLabel = rule(() => choice(
	IDENTIFIER,
	unreserved_keyword,
	col_name_keyword,
	type_func_name_keyword,
	reserved_keyword,
));

/* Bare column label --- names that can be column labels without writing "AS".
 * This classification is orthogonal to the other keyword categories.
 */
// gram.y line 17963
export const BareColLabel = rule(() => choice(IDENTIFIER, bare_label_keyword));
