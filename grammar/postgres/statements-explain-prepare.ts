// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, optional, rule, sequence } from '../../generator/rules.ts';
import { expr_list, type_list } from './expression-parts.ts';
import { name } from './names.ts';
import { SelectStmt } from './queries.ts';
import { utility_option_list } from './start.ts';
import {
	CreateAsStmt, CreateMatViewStmt, RefreshMatViewStmt, create_as_target, opt_with_data,
} from './statements-create-objects.ts';
import { OptTemp } from './statements-create-table.ts';
import { DeclareCursorStmt } from './statements-cursors.ts';
import { analyze_keyword, opt_verbose } from './statements-maintenance.ts';
import { DeleteStmt, InsertStmt, MergeStmt, UpdateStmt } from './statements-modify.ts';
import { ALL, AS, CREATE, DEALLOCATE, EXECUTE, EXISTS, EXPLAIN, IF, NOT, PREPARE, TABLE, VERBOSE } from './tokens.ts';

// gram.y line 12301
export const ExplainStmt = rule(() => choice(
	sequence(EXPLAIN, ExplainableStmt),
	sequence(EXPLAIN, analyze_keyword, opt_verbose, ExplainableStmt),
	sequence(EXPLAIN, VERBOSE, ExplainableStmt),
	sequence(EXPLAIN, '(', utility_option_list, ')', ExplainableStmt),
));

// gram.y line 12339
export const ExplainableStmt = rule(() => choice(
	SelectStmt,
	InsertStmt,
	UpdateStmt,
	DeleteStmt,
	MergeStmt,
	DeclareCursorStmt,
	CreateAsStmt,
	CreateMatViewStmt,
	RefreshMatViewStmt,
	ExecuteStmt,
));

// gram.y line 12359
export const PrepareStmt = rule(() => sequence(PREPARE, name, prep_type_clause, AS, PreparableStmt));

// gram.y line 12370
export const prep_type_clause = rule(() => optional(sequence('(', type_list, ')')));

// gram.y line 12374
export const PreparableStmt = rule(() => choice(SelectStmt, InsertStmt, UpdateStmt, DeleteStmt, MergeStmt));

// gram.y line 12389
export const ExecuteStmt = rule(() => choice(
	sequence(EXECUTE, name, execute_param_clause),
	sequence(CREATE, OptTemp, TABLE, create_as_target, AS, EXECUTE, name, execute_param_clause, opt_with_data),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, create_as_target, AS, EXECUTE, name, execute_param_clause, opt_with_data),
));

// gram.y line 12435
export const execute_param_clause = rule(() => optional(sequence('(', expr_list, ')')));

// gram.y line 12446
export const DeallocateStmt = rule(() => choice(
	sequence(DEALLOCATE, name),
	sequence(DEALLOCATE, PREPARE, name),
	sequence(DEALLOCATE, ALL),
	sequence(DEALLOCATE, PREPARE, ALL),
));
