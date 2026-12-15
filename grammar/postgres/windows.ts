// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { bindsLike, choice, list, nothing, optional, rule, sequence } from '../../generator/rules.ts';
import { expr_list } from './expression-parts.ts';
import { a_expr } from './expressions.ts';
import { ColId } from './names.ts';
import { opt_sort_clause, sort_clause } from './queries.ts';
import {
	AND, AS, BETWEEN, BY, CURRENT, EXCLUDE, FILTER, FOLLOWING, GROUP, GROUPS, IGNORE, NO, NULLS, OPERATOR_SYMBOL, OTHERS,
	OVER, PARTITION, PRECEDING, RANGE, RESPECT, ROW, ROWS, TIES, UNBOUNDED, WHERE, WINDOW, WITHIN,
} from './tokens.ts';

/*
 * Aggregate decoration clauses
 */
// gram.y line 16654
export const within_group_clause = rule(() => optional(sequence(WITHIN, GROUP, '(', sort_clause, ')')));

// gram.y line 16659
export const filter_clause = rule(() => optional(sequence(FILTER, '(', WHERE, a_expr, ')')));

/*
 * Window Definitions
 */
// gram.y line 16668
export const null_treatment = rule(() => optional(choice(sequence(IGNORE, NULLS), sequence(RESPECT, NULLS))));

// gram.y line 16674
export const window_clause = rule(() => optional(sequence(WINDOW, window_definition_list)));

// gram.y line 16679
export const window_definition_list = rule(() => list(window_definition, { separator: ',' }));

// gram.y line 16685
export const window_definition = rule(() => sequence(ColId, AS, window_specification));

// gram.y line 16695
export const over_clause = rule(() => optional(choice(sequence(OVER, window_specification), sequence(OVER, ColId))));

// gram.y line 16715
export const window_specification = rule(() => sequence('(', opt_existing_window_name, opt_partition_clause, opt_sort_clause, opt_frame_clause, ')'));

/*
 * If we see PARTITION, RANGE, ROWS or GROUPS as the first token after the '('
 * of a window_specification, we want the assumption to be that there is
 * no existing_window_name; but those keywords are unreserved and so could
 * be ColIds.  We fix this by making them have the same precedence as IDENT
 * and giving the empty production here a slightly higher precedence, so
 * that the shift/reduce conflict is resolved in favor of reducing the rule.
 * These keywords are thus precluded from being an existing_window_name but
 * are not reserved for any other purpose.
 */
// gram.y line 16743
export const opt_existing_window_name = rule(() => choice(ColId, bindsLike(OPERATOR_SYMBOL, nothing)));

// gram.y line 16747
export const opt_partition_clause = rule(() => optional(sequence(PARTITION, BY, expr_list)));

/*
 * For frame clauses, we return a WindowDef, but only some fields are used:
 * frameOptions, startOffset, and endOffset.
 */
// gram.y line 16755
export const opt_frame_clause = rule(() => optional(choice(
	sequence(RANGE, frame_extent, opt_window_exclusion_clause),
	sequence(ROWS, frame_extent, opt_window_exclusion_clause),
	sequence(GROUPS, frame_extent, opt_window_exclusion_clause),
)));

// gram.y line 16791
export const frame_extent = rule(() => choice(frame_bound, sequence(BETWEEN, frame_bound, AND, frame_bound)));

/*
 * This is used for both frame start and frame end, with output set up on
 * the assumption it's frame start; the frame_extent productions must reject
 * invalid cases.
 */
// gram.y line 16854
export const frame_bound = rule(() => choice(
	sequence(UNBOUNDED, PRECEDING),
	sequence(UNBOUNDED, FOLLOWING),
	sequence(CURRENT, ROW),
	sequence(a_expr, PRECEDING),
	sequence(a_expr, FOLLOWING),
));

// gram.y line 16902
export const opt_window_exclusion_clause = rule(() => optional(choice(
	sequence(EXCLUDE, CURRENT, ROW),
	sequence(EXCLUDE, GROUP),
	sequence(EXCLUDE, TIES),
	sequence(EXCLUDE, NO, OTHERS),
)));
