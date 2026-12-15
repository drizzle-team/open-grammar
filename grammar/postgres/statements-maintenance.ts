// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { relation_expr } from './from-clause.ts';
import { Sconst, file_name, name, name_list, qualified_name } from './names.ts';
import {
	opt_concurrently, opt_single_name, opt_usingindex, opt_utility_option_list, utility_option_list,
} from './start.ts';
import {
	ANALYSE, ANALYZE, CLUSTER, DATABASE, FOR, FREEZE, FULL, INDEX, LOAD, LSN, ON, REINDEX, REPACK, SCHEMA, SYSTEM, TABLE,
	USING, VACUUM, VERBOSE, WAIT, WITH,
} from './tokens.ts';

// gram.y line 9436
export const ReindexStmt = rule(() => choice(
	sequence(REINDEX, opt_utility_option_list, reindex_target_relation, opt_concurrently, qualified_name),
	sequence(REINDEX, opt_utility_option_list, SCHEMA, opt_concurrently, name),
	sequence(REINDEX, opt_utility_option_list, reindex_target_all, opt_concurrently, opt_single_name),
));

// gram.y line 9477
export const reindex_target_relation = rule(() => choice(INDEX, TABLE));

// gram.y line 9481
export const reindex_target_all = rule(() => choice(SYSTEM, DATABASE));

// gram.y line 11608
export const LoadStmt = rule(() => sequence(LOAD, file_name));

// gram.y line 12080
export const RepackStmt = rule(() => choice(
	sequence(REPACK, opt_utility_option_list, qualified_name, opt_name_list, USING, INDEX, name),
	sequence(REPACK, opt_utility_option_list, qualified_name, opt_name_list, opt_usingindex),
	sequence(REPACK, opt_utility_option_list, opt_usingindex),
	sequence(CLUSTER, '(', utility_option_list, ')', qualified_name, cluster_index_specification),
	sequence(CLUSTER, opt_utility_option_list),
	sequence(CLUSTER, opt_verbose, qualified_name, cluster_index_specification),
	sequence(CLUSTER, VERBOSE),
	sequence(CLUSTER, opt_verbose, name, ON, qualified_name),
));

// gram.y line 12179
export const cluster_index_specification = rule(() => optional(sequence(USING, name)));

// gram.y line 12193
export const VacuumStmt = rule(() => choice(
	sequence(VACUUM, opt_full, opt_freeze, opt_verbose, opt_analyze, opt_vacuum_relation_list),
	sequence(VACUUM, '(', utility_option_list, ')', opt_vacuum_relation_list),
));

// gram.y line 12225
export const AnalyzeStmt = rule(() => choice(
	sequence(analyze_keyword, opt_utility_option_list, opt_vacuum_relation_list),
	sequence(analyze_keyword, VERBOSE, opt_vacuum_relation_list),
));

// gram.y line 12245
export const analyze_keyword = rule(() => choice(ANALYZE, ANALYSE));

// gram.y line 12250
export const opt_analyze = rule(() => optional(analyze_keyword));

// gram.y line 12255
export const opt_verbose = rule(() => optional(VERBOSE));

// gram.y line 12260
export const opt_full = rule(() => optional(FULL));

// gram.y line 12264
export const opt_freeze = rule(() => optional(FREEZE));

// gram.y line 12268
export const opt_name_list = rule(() => optional(sequence('(', name_list, ')')));

// gram.y line 12273
export const vacuum_relation = rule(() => sequence(relation_expr, opt_name_list));

// gram.y line 12280
export const vacuum_relation_list = rule(() => list(vacuum_relation, { separator: ',' }));

// gram.y line 12287
export const opt_vacuum_relation_list = rule(() => optional(vacuum_relation_list));

// gram.y line 16635
export const WaitStmt = rule(() => sequence(WAIT, FOR, LSN, Sconst, opt_wait_with_clause));

// gram.y line 16646
export const opt_wait_with_clause = rule(() => optional(sequence(WITH, '(', utility_option_list, ')')));
