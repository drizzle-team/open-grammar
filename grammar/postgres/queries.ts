// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { bindsLike, choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { expr_list, qual_all_Op } from './expression-parts.ts';
import { a_expr, c_expr } from './expressions.ts';
import { from_clause, relation_expr, where_clause } from './from-clause.ts';
import {
	AexprConst, BareColLabel, ColId, ColLabel, Iconst, name, qualified_name, qualified_name_list,
} from './names.ts';
import { columnList } from './statements-create-table.ts';
import { PreparableStmt } from './statements-explain-prepare.ts';
import { opt_asc_desc, opt_nulls_order } from './statements-indexes.ts';
import { opt_name_list } from './statements-maintenance.ts';
import { opt_nowait_or_skip } from './statements-modify.ts';
import { window_clause } from './windows.ts';
import {
	ALL, AS, BREADTH, BY, CUBE, CYCLE, DECIMAL_LITERAL, DEFAULT, DEPTH, DISTINCT, EXCEPT, FETCH, FIRST, FOR, GLOBAL, GROUP,
	GROUPING, HAVING, INTERSECT, INTO, KEY, LIMIT, LOCAL, MATERIALIZED, NEXT, NO, NOT, OF, OFFSET, ON, ONLY, ORDER, READ,
	RECURSIVE, ROLLUP, ROW, ROWS, SEARCH, SELECT, SET, SETS, SHARE, TABLE, TEMP, TEMPORARY, TIES, TO, UNARY_MINUS, UNION,
	UNLOGGED, UPDATE, USING, VALUES, WITH, WITH_BEFORE_TIME_OR_ORDINALITY,
} from './tokens.ts';

// gram.y line 13088
export const SelectStmt = rule(() => choice(
	bindsLike(UNARY_MINUS, select_no_parens),
	bindsLike(UNARY_MINUS, select_with_parens),
));

// gram.y line 13092
export const select_with_parens = rule(() => choice(
	sequence('(', select_no_parens, ')'),
	sequence('(', select_with_parens, ')'),
));

/*
 * This rule parses the equivalent of the standard's <query expression>.
 * The duplicative productions are annoying, but hard to get rid of without
 * creating shift/reduce conflicts.
 *
 *	The locking clause (FOR UPDATE etc) may be before or after LIMIT/OFFSET.
 *	In <=7.2.X, LIMIT/OFFSET had to be after FOR UPDATE
 *	We now support both orderings, but prefer LIMIT/OFFSET before the locking
 * clause.
 *	2002-08-28 bjm
 */
// gram.y line 13108
export const select_no_parens = rule(() => choice(
	simple_select,
	sequence(select_clause, sort_clause),
	sequence(select_clause, opt_sort_clause, for_locking_clause, opt_select_limit),
	sequence(select_clause, opt_sort_clause, select_limit, opt_for_locking_clause),
	sequence(with_clause, select_clause),
	sequence(with_clause, select_clause, sort_clause),
	sequence(with_clause, select_clause, opt_sort_clause, for_locking_clause, opt_select_limit),
	sequence(with_clause, select_clause, opt_sort_clause, select_limit, opt_for_locking_clause),
));

// gram.y line 13167
export const select_clause = rule(() => choice(simple_select, select_with_parens));

/*
 * This rule parses SELECT statements that can appear within set operations,
 * including UNION, INTERSECT and EXCEPT.  '(' and ')' can be used to specify
 * the ordering of the set operations.	Without '(' and ')' we want the
 * operations to be ordered per the precedence specs at the head of this file.
 *
 * As with select_no_parens, simple_select cannot have outer parentheses,
 * but can have parenthesized subclauses.
 *
 * It might appear that we could fold the first two alternatives into one
 * by using opt_distinct_clause.  However, that causes a shift/reduce conflict
 * against INSERT ... SELECT ... ON CONFLICT.  We avoid the ambiguity by
 * requiring SELECT DISTINCT [ON] to be followed by a non-empty target_list.
 *
 * Note that sort clauses cannot be included at this level --- SQL requires
 *		SELECT foo UNION SELECT bar ORDER BY baz
 * to be parsed as
 *		(SELECT foo UNION SELECT bar) ORDER BY baz
 * not
 *		SELECT foo UNION (SELECT bar ORDER BY baz)
 * Likewise for WITH, FOR UPDATE and LIMIT.  Therefore, those clauses are
 * described as part of the select_no_parens production, not simple_select.
 * This does not limit functionality, because you can reintroduce these
 * clauses inside parentheses.
 *
 * NOTE: only the leftmost component SelectStmt should have INTO.
 * However, this is not checked by the grammar; parse analysis must check it.
 */
// gram.y line 13200
export const simple_select = rule(() => choice(
	sequence(SELECT, opt_all_clause, opt_target_list, into_clause, from_clause, where_clause, group_clause, having_clause, window_clause),
	sequence(SELECT, distinct_clause, target_list, into_clause, from_clause, where_clause, group_clause, having_clause, window_clause),
	values_clause,
	sequence(TABLE, relation_expr),
	sequence(select_clause, UNION, set_quantifier, select_clause),
	sequence(select_clause, INTERSECT, set_quantifier, select_clause),
	sequence(select_clause, EXCEPT, set_quantifier, select_clause),
));

/*
 * SQL standard WITH clause looks like:
 *
 * WITH [ RECURSIVE ] <query name> [ (<column>,...) ]
 *		AS (query) [ SEARCH or CYCLE clause ]
 *
 * Recognizing WITH_LA here allows a CTE to be named TIME or ORDINALITY.
 */
// gram.y line 13276
export const with_clause = rule(() => choice(
	sequence(WITH, cte_list),
	sequence(WITH_BEFORE_TIME_OR_ORDINALITY, cte_list),
	sequence(WITH, RECURSIVE, cte_list),
));

// gram.y line 13300
export const cte_list = rule(() => list(common_table_expr, { separator: ',' }));

// gram.y line 13305
export const common_table_expr = rule(() => sequence(name, opt_name_list, AS, opt_materialized, '(', PreparableStmt, ')', opt_search_clause, opt_cycle_clause));

// gram.y line 13320
export const opt_materialized = rule(() => optional(choice(MATERIALIZED, sequence(NOT, MATERIALIZED))));

// gram.y line 13326
export const opt_search_clause = rule(() => optional(choice(
	sequence(SEARCH, DEPTH, FIRST, BY, columnList, SET, ColId),
	sequence(SEARCH, BREADTH, FIRST, BY, columnList, SET, ColId),
)));

// gram.y line 13353
export const opt_cycle_clause = rule(() => optional(choice(
	sequence(CYCLE, columnList, SET, ColId, TO, AexprConst, DEFAULT, AexprConst, USING, ColId),
	sequence(CYCLE, columnList, SET, ColId, USING, ColId),
)));

// gram.y line 13384
export const opt_with_clause = rule(() => optional(with_clause));

// gram.y line 13389
export const into_clause = rule(() => optional(sequence(INTO, OptTempTableName)));

/*
 * Redundancy here is needed to avoid shift/reduce conflicts,
 * since TEMP is not a reserved word.  See also OptTemp.
 */
// gram.y line 13409
export const OptTempTableName = rule(() => choice(
	sequence(TEMPORARY, opt_table, qualified_name),
	sequence(TEMP, opt_table, qualified_name),
	sequence(LOCAL, TEMPORARY, opt_table, qualified_name),
	sequence(LOCAL, TEMP, opt_table, qualified_name),
	sequence(GLOBAL, TEMPORARY, opt_table, qualified_name),
	sequence(GLOBAL, TEMP, opt_table, qualified_name),
	sequence(UNLOGGED, opt_table, qualified_name),
	sequence(TABLE, qualified_name),
	qualified_name,
));

// gram.y line 13463
export const opt_table = rule(() => optional(TABLE));

// gram.y line 13467
export const set_quantifier = rule(() => optional(choice(ALL, DISTINCT)));

/* We use (NIL) as a placeholder to indicate that all target expressions
 * should be placed in the DISTINCT list during parsetree analysis.
 */
// gram.y line 13476
export const distinct_clause = rule(() => choice(DISTINCT, sequence(DISTINCT, ON, '(', expr_list, ')')));

// gram.y line 13481
export const opt_all_clause = rule(() => optional(ALL));

// gram.y line 13486
export const opt_distinct_clause = rule(() => choice(distinct_clause, opt_all_clause));

// gram.y line 13491
export const opt_sort_clause = rule(() => optional(sort_clause));

// gram.y line 13496
export const sort_clause = rule(() => sequence(ORDER, BY, sortby_list));

// gram.y line 13500
export const sortby_list = rule(() => list(sortby, { separator: ',' }));

// gram.y line 13505
export const sortby = rule(() => choice(
	sequence(a_expr, USING, qual_all_Op, opt_nulls_order),
	sequence(a_expr, opt_asc_desc, opt_nulls_order),
));

// gram.y line 13526
export const select_limit = rule(() => choice(
	sequence(limit_clause, offset_clause),
	sequence(offset_clause, limit_clause),
	limit_clause,
	offset_clause,
));

// gram.y line 13557
export const opt_select_limit = rule(() => optional(select_limit));

// gram.y line 13562
export const limit_clause = rule(() => choice(
	sequence(LIMIT, select_limit_value),
	sequence(LIMIT, select_limit_value, ',', select_offset_value),
	sequence(FETCH, first_or_next, select_fetch_first_value, row_or_rows, ONLY),
	sequence(FETCH, first_or_next, select_fetch_first_value, row_or_rows, WITH, TIES),
	sequence(FETCH, first_or_next, row_or_rows, ONLY),
	sequence(FETCH, first_or_next, row_or_rows, WITH, TIES),
));

// gram.y line 13641
export const offset_clause = rule(() => choice(
	sequence(OFFSET, select_offset_value),
	sequence(OFFSET, select_fetch_first_value, row_or_rows),
));

// gram.y line 13649
export const select_limit_value = rule(() => choice(a_expr, ALL));

// gram.y line 13658
export const select_offset_value = rule(() => a_expr);

/*
 * Allowing full expressions without parentheses causes various parsing
 * problems with the trailing ROW/ROWS key words.  SQL spec only calls for
 * <simple value specification>, which is either a literal or a parameter (but
 * an <SQL parameter reference> could be an identifier, bringing up conflicts
 * with ROW/ROWS). We solve this by leveraging the presence of ONLY (see above)
 * to determine whether the expression is missing rather than trying to make it
 * optional in this rule.
 *
 * c_expr covers almost all the spec-required cases (and more), but it doesn't
 * cover signed numeric literals, which are allowed by the spec. So we include
 * those here explicitly. We need FCONST as well as ICONST because values that
 * don't fit in the platform's "long", but do fit in bigint, should still be
 * accepted here. (This is possible in 64-bit Windows as well as all 32-bit
 * builds.)
 */
// gram.y line 13678
export const select_fetch_first_value = rule(() => choice(
	c_expr,
	sequence('+', I_or_F_const),
	sequence('-', I_or_F_const),
));

// gram.y line 13686
export const I_or_F_const = rule(() => choice(Iconst, DECIMAL_LITERAL));

/* noise words */
// gram.y line 13692
export const row_or_rows = rule(() => choice(ROW, ROWS));

// gram.y line 13696
export const first_or_next = rule(() => choice(FIRST, NEXT));

/*
 * This syntax for group_clause tries to follow the spec quite closely.
 * However, the spec allows only column references, not expressions,
 * which introduces an ambiguity between implicit row constructors
 * (a,b) and lists of column references.
 *
 * We handle this by using the a_expr production for what the spec calls
 * <ordinary grouping set>, which in the spec represents either one column
 * reference or a parenthesized list of column references. Then, we check the
 * top node of the a_expr to see if it's an implicit RowExpr, and if so, just
 * grab and use the list, discarding the node. (this is done in parse analysis,
 * not here)
 *
 * (we abuse the row_format field of RowExpr to distinguish implicit and
 * explicit row constructors; it's debatable if anyone sanely wants to use them
 * in a group clause, but if they have a reason to, we make it possible.)
 *
 * Each item in the group_clause list is either an expression tree or a
 * GroupingSet node of some type.
 */
// gram.y line 13721
export const group_clause = rule(() => optional(sequence(GROUP, BY, set_quantifier, group_by_list)));

// gram.y line 13740
export const group_by_list = rule(() => list(group_by_item, { separator: ',' }));

// gram.y line 13745
export const group_by_item = rule(() => choice(
	a_expr,
	empty_grouping_set,
	cube_clause,
	rollup_clause,
	grouping_sets_clause,
));

// gram.y line 13753
export const empty_grouping_set = rule(() => sequence('(', ')'));

// gram.y line 13766
export const rollup_clause = rule(() => sequence(ROLLUP, '(', expr_list, ')'));

// gram.y line 13773
export const cube_clause = rule(() => sequence(CUBE, '(', expr_list, ')'));

// gram.y line 13780
export const grouping_sets_clause = rule(() => sequence(GROUPING, SETS, '(', group_by_list, ')'));

// gram.y line 13787
export const having_clause = rule(() => optional(sequence(HAVING, a_expr)));

// gram.y line 13792
export const for_locking_clause = rule(() => choice(for_locking_items, sequence(FOR, READ, ONLY)));

// gram.y line 13797
export const opt_for_locking_clause = rule(() => optional(for_locking_clause));

// gram.y line 13802
export const for_locking_items = rule(() => list(for_locking_item));

// gram.y line 13807
export const for_locking_item = rule(() => sequence(for_locking_strength, locked_rels_list, opt_nowait_or_skip));

// gram.y line 13819
export const for_locking_strength = rule(() => choice(
	sequence(FOR, UPDATE),
	sequence(FOR, NO, KEY, UPDATE),
	sequence(FOR, SHARE),
	sequence(FOR, KEY, SHARE),
));

// gram.y line 13826
export const opt_for_locking_strength = rule(() => optional(for_locking_strength));

// gram.y line 13831
export const locked_rels_list = rule(() => optional(sequence(OF, qualified_name_list)));

/*
 * We should allow ROW '(' expr_list ')' too, but that seems to require
 * making VALUES a fully reserved word, which will probably break more apps
 * than allowing the noise-word is worth.
 */
// gram.y line 13842
export const values_clause = rule(() => choice(
	sequence(VALUES, '(', expr_list, ')'),
	sequence(values_clause, ',', '(', expr_list, ')'),
));

// gram.y line 17540
export const opt_target_list = rule(() => optional(target_list));

// gram.y line 17544
export const target_list = rule(() => list(target_el, { separator: ',' }));

// gram.y line 17549
export const target_el = rule(() => choice(sequence(a_expr, AS, ColLabel), sequence(a_expr, BareColLabel), a_expr, '*'));
