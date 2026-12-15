// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { expr_list, opt_indirection } from './expression-parts.ts';
import { a_expr } from './expressions.ts';
import {
	from_clause, from_list, relation_expr_list, relation_expr_opt_alias, table_ref, where_clause, where_or_current_clause,
} from './from-clause.ts';
import { ColId, name, qualified_name } from './names.ts';
import { SelectStmt, opt_for_locking_strength, opt_table, opt_with_clause, target_list } from './queries.ts';
import { index_params } from './statements-indexes.ts';
import {
	ACCESS, AND, AS, BY, CONFLICT, CONSTRAINT, DEFAULT, DELETE, DO, EXCLUSIVE, FROM, IN, INSERT, INTO, LOCK, LOCKED,
	MATCHED, MERGE, MODE, NEW, NOT, NOTHING, NOWAIT, OLD, ON, OVERRIDING, RETURNING, ROW, SELECT, SET, SHARE, SKIP, SOURCE,
	SYSTEM, TARGET, THEN, UPDATE, USER, USING, VALUE, VALUES, WHEN, WITH,
} from './tokens.ts';

// gram.y line 12491
export const InsertStmt = rule(() => sequence(opt_with_clause, INSERT, INTO, insert_target, insert_rest, opt_on_conflict, returning_clause));

/*
 * Can't easily make AS optional here, because VALUES in insert_rest would
 * have a shift/reduce conflict with VALUES as an optional alias.  We could
 * easily allow unreserved_keywords as optional aliases, but that'd be an odd
 * divergence from other places.  So just require AS for now.
 */
// gram.y line 12509
export const insert_target = rule(() => choice(qualified_name, sequence(qualified_name, AS, ColId)));

// gram.y line 12521
export const insert_rest = rule(() => choice(
	SelectStmt,
	sequence(OVERRIDING, override_kind, VALUE, SelectStmt),
	sequence('(', insert_column_list, ')', SelectStmt),
	sequence('(', insert_column_list, ')', OVERRIDING, override_kind, VALUE, SelectStmt),
	sequence(DEFAULT, VALUES),
));

// gram.y line 12556
export const override_kind = rule(() => choice(USER, SYSTEM));

// gram.y line 12561
export const insert_column_list = rule(() => list(insert_column_item, { separator: ',' }));

// gram.y line 12568
export const insert_column_item = rule(() => sequence(ColId, opt_indirection));

// gram.y line 12579
export const opt_on_conflict = rule(() => optional(choice(
	sequence(ON, CONFLICT, opt_conf_expr, DO, SELECT, opt_for_locking_strength, where_clause),
	sequence(ON, CONFLICT, opt_conf_expr, DO, UPDATE, SET, set_clause_list, where_clause),
	sequence(ON, CONFLICT, opt_conf_expr, DO, NOTHING),
)));

// gram.y line 12618
export const opt_conf_expr = rule(() => optional(choice(
	sequence('(', index_params, ')', where_clause),
	sequence(ON, CONSTRAINT, name),
)));

// gram.y line 12642
export const returning_clause = rule(() => optional(sequence(RETURNING, returning_with_clause, target_list)));

// gram.y line 12657
export const returning_with_clause = rule(() => optional(sequence(WITH, '(', returning_options, ')')));

// gram.y line 12662
export const returning_options = rule(() => list(returning_option, { separator: ',' }));

// gram.y line 12667
export const returning_option = rule(() => sequence(returning_option_kind, AS, ColId));

// gram.y line 12679
export const returning_option_kind = rule(() => choice(OLD, NEW));

// gram.y line 12692
export const DeleteStmt = rule(() => sequence(opt_with_clause, DELETE, FROM, relation_expr_opt_alias, using_clause, where_or_current_clause, returning_clause));

// gram.y line 12706
export const using_clause = rule(() => optional(sequence(USING, from_list)));

// gram.y line 12719
export const LockStmt = rule(() => sequence(LOCK, opt_table, relation_expr_list, opt_lock, opt_nowait));

// gram.y line 12730
export const opt_lock = rule(() => optional(sequence(IN, lock_type, MODE)));

// gram.y line 12734
export const lock_type = rule(() => choice(
	sequence(ACCESS, SHARE),
	sequence(ROW, SHARE),
	sequence(ROW, EXCLUSIVE),
	sequence(SHARE, UPDATE, EXCLUSIVE),
	SHARE,
	sequence(SHARE, ROW, EXCLUSIVE),
	EXCLUSIVE,
	sequence(ACCESS, EXCLUSIVE),
));

// gram.y line 12744
export const opt_nowait = rule(() => optional(NOWAIT));

// gram.y line 12748
export const opt_nowait_or_skip = rule(() => optional(choice(NOWAIT, sequence(SKIP, LOCKED))));

// gram.y line 12762
export const UpdateStmt = rule(() => sequence(opt_with_clause, UPDATE, relation_expr_opt_alias, SET, set_clause_list, from_clause, where_or_current_clause, returning_clause));

// gram.y line 12780
export const set_clause_list = rule(() => list(set_clause, { separator: ',' }));

// gram.y line 12785
export const set_clause = rule(() => choice(
	sequence(set_target, '=', a_expr),
	sequence('(', set_target_list, ')', '=', a_expr),
));

// gram.y line 12814
export const set_target = rule(() => sequence(ColId, opt_indirection));

// gram.y line 12825
export const set_target_list = rule(() => list(set_target, { separator: ',' }));

// gram.y line 12838
export const MergeStmt = rule(() => sequence(opt_with_clause, MERGE, INTO, relation_expr_opt_alias, USING, table_ref, ON, a_expr, merge_when_list, returning_clause));

// gram.y line 12858
export const merge_when_list = rule(() => list(merge_when_clause));

/*
 * A WHEN clause may be WHEN MATCHED, WHEN NOT MATCHED BY SOURCE, or WHEN NOT
 * MATCHED [BY TARGET]. The first two cases match target tuples, and support
 * UPDATE/DELETE/DO NOTHING actions. The third case does not match target
 * tuples, and only supports INSERT/DO NOTHING actions.
 */
// gram.y line 12869
export const merge_when_clause = rule(() => choice(
	sequence(merge_when_tgt_matched, opt_merge_when_condition, THEN, merge_update),
	sequence(merge_when_tgt_matched, opt_merge_when_condition, THEN, merge_delete),
	sequence(merge_when_tgt_not_matched, opt_merge_when_condition, THEN, merge_insert),
	sequence(merge_when_tgt_matched, opt_merge_when_condition, THEN, DO, NOTHING),
	sequence(merge_when_tgt_not_matched, opt_merge_when_condition, THEN, DO, NOTHING),
));

// gram.y line 12913
export const merge_when_tgt_matched = rule(() => choice(
	sequence(WHEN, MATCHED),
	sequence(WHEN, NOT, MATCHED, BY, SOURCE),
));

// gram.y line 12918
export const merge_when_tgt_not_matched = rule(() => choice(
	sequence(WHEN, NOT, MATCHED),
	sequence(WHEN, NOT, MATCHED, BY, TARGET),
));

// gram.y line 12923
export const opt_merge_when_condition = rule(() => optional(sequence(AND, a_expr)));

// gram.y line 12928
export const merge_update = rule(() => sequence(UPDATE, SET, set_clause_list));

// gram.y line 12941
export const merge_delete = rule(() => DELETE);

// gram.y line 12954
export const merge_insert = rule(() => choice(
	sequence(INSERT, merge_values_clause),
	sequence(INSERT, OVERRIDING, override_kind, VALUE, merge_values_clause),
	sequence(INSERT, '(', insert_column_list, ')', merge_values_clause),
	sequence(INSERT, '(', insert_column_list, ')', OVERRIDING, override_kind, VALUE, merge_values_clause),
	sequence(INSERT, DEFAULT, VALUES),
));

// gram.y line 13002
export const merge_values_clause = rule(() => sequence(VALUES, '(', expr_list, ')'));
