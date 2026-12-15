// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { a_expr, func_expr_windowless } from './expressions.ts';
import { from_list } from './from-clause.ts';
import { ColId, RoleSpec, Sconst, SignedIconst, name, qualified_name } from './names.ts';
import { SelectStmt } from './queries.ts';
import { opt_concurrently, opt_qualified_name } from './start.ts';
import { opt_reloptions, set_statistics_value } from './statements-alter-table.ts';
import {
	OnCommitOption, OptTableSpace, OptTemp, OptWith, columnList, opt_column_list, table_access_method_clause,
} from './statements-create-table.ts';
import { any_name, attrs, object_type_any_name, object_type_name } from './statements-drop.ts';
import {
	aggregate_with_argtypes, function_with_argtypes, operator_with_argtypes, opt_or_replace,
} from './statements-functions.ts';
import { opt_name_list } from './statements-maintenance.ts';
import { add_drop, opt_with } from './statements-roles.ts';
import { NonReservedWord_or_Sconst } from './statements-settings.ts';
import { SimpleTypename, Typename } from './types.ts';
import {
	AGGREGATE, ALTER, AS, BY, CACHE, CASCADE, CASCADED, CAST, CHECK, CLASS, CREATE, CYCLE, DATA, DECIMAL_LITERAL, DOMAIN,
	DROP, EXISTS, EXTENSION, FAMILY, FOR, FROM, FUNCTION, HANDLER, IF, INCREMENT, INLINE, LANGUAGE, LOCAL, LOCATION,
	LOGGED, MATERIALIZED, MAXVALUE, MINVALUE, NAME, NO, NOT, ON, OPERATOR, OPTION, OR, OWNED, OWNER, PROCEDURAL, PROCEDURE,
	RECURSIVE, REFRESH, REPLACE, RESTART, ROUTINE, SCHEMA, SEQUENCE, SET, START, STATISTICS, TABLE, TABLESPACE, TO,
	TRANSFORM, TRUSTED, TYPE, UNLOGGED, UPDATE, USING, VALIDATOR, VERSION, VIEW, WITH,
} from './tokens.ts';

// gram.y line 4787
export const CreateStatsStmt = rule(() => choice(
	sequence(CREATE, STATISTICS, opt_qualified_name, opt_name_list, ON, stats_params, FROM, from_list),
	sequence(CREATE, STATISTICS, IF, NOT, EXISTS, any_name, opt_name_list, ON, stats_params, FROM, from_list),
));

// gram.y line 4823
export const stats_params = rule(() => list(stats_param, { separator: ',' }));

// gram.y line 4827
export const stats_param = rule(() => choice(ColId, func_expr_windowless, sequence('(', a_expr, ')')));

// gram.y line 4855
export const AlterStatsStmt = rule(() => choice(
	sequence(ALTER, STATISTICS, any_name, SET, STATISTICS, set_statistics_value),
	sequence(ALTER, STATISTICS, IF, EXISTS, any_name, SET, STATISTICS, set_statistics_value),
));

// gram.y line 4886
export const CreateAsStmt = rule(() => choice(
	sequence(CREATE, OptTemp, TABLE, create_as_target, AS, SelectStmt, opt_with_data),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, create_as_target, AS, SelectStmt, opt_with_data),
));

// gram.y line 4917
export const create_as_target = rule(() => sequence(qualified_name, opt_column_list, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace));

// gram.y line 4933
export const opt_with_data = rule(() => optional(choice(sequence(WITH, DATA), sequence(WITH, NO, DATA))));

// gram.y line 4947
export const CreateMatViewStmt = rule(() => choice(
	sequence(CREATE, OptNoLog, MATERIALIZED, VIEW, create_mv_target, AS, SelectStmt, opt_with_data),
	sequence(CREATE, OptNoLog, MATERIALIZED, VIEW, IF, NOT, EXISTS, create_mv_target, AS, SelectStmt, opt_with_data),
));

// gram.y line 4978
export const create_mv_target = rule(() => sequence(qualified_name, opt_column_list, table_access_method_clause, opt_reloptions, OptTableSpace));

// gram.y line 4993
export const OptNoLog = rule(() => optional(UNLOGGED));

// gram.y line 5005
export const RefreshMatViewStmt = rule(() => sequence(REFRESH, MATERIALIZED, VIEW, opt_concurrently, qualified_name, opt_with_data));

// gram.y line 5026
export const CreateSeqStmt = rule(() => choice(
	sequence(CREATE, OptTemp, SEQUENCE, qualified_name, OptSeqOptList),
	sequence(CREATE, OptTemp, SEQUENCE, IF, NOT, EXISTS, qualified_name, OptSeqOptList),
));

// gram.y line 5051
export const AlterSeqStmt = rule(() => choice(
	sequence(ALTER, SEQUENCE, qualified_name, SeqOptList),
	sequence(ALTER, SEQUENCE, IF, EXISTS, qualified_name, SeqOptList),
));

// gram.y line 5073
export const OptSeqOptList = rule(() => optional(SeqOptList));

// gram.y line 5077
export const OptParenthesizedSeqOptList = rule(() => optional(sequence('(', SeqOptList, ')')));

// gram.y line 5081
export const SeqOptList = rule(() => list(SeqOptElem));

// gram.y line 5085
export const SeqOptElem = rule(() => choice(
	sequence(AS, SimpleTypename),
	sequence(CACHE, NumericOnly),
	CYCLE,
	sequence(NO, CYCLE),
	sequence(INCREMENT, opt_by, NumericOnly),
	LOGGED,
	sequence(MAXVALUE, NumericOnly),
	sequence(MINVALUE, NumericOnly),
	sequence(NO, MAXVALUE),
	sequence(NO, MINVALUE),
	sequence(OWNED, BY, any_name),
	sequence(SEQUENCE, NAME, any_name),
	sequence(START, opt_with, NumericOnly),
	RESTART,
	sequence(RESTART, opt_with, NumericOnly),
	UNLOGGED,
));

// gram.y line 5151
export const opt_by = rule(() => optional(BY));

// gram.y line 5155
export const NumericOnly = rule(() => choice(
	DECIMAL_LITERAL,
	sequence('+', DECIMAL_LITERAL),
	sequence('-', DECIMAL_LITERAL),
	SignedIconst,
));

// gram.y line 5168
export const NumericOnly_list = rule(() => list(NumericOnly, { separator: ',' }));

// gram.y line 5180
export const CreatePLangStmt = rule(() => choice(
	sequence(CREATE, opt_or_replace, opt_trusted, opt_procedural, LANGUAGE, name),
	sequence(CREATE, opt_or_replace, opt_trusted, opt_procedural, LANGUAGE, name, HANDLER, handler_name, opt_inline_handler, opt_validator),
));

// gram.y line 5212
export const opt_trusted = rule(() => optional(TRUSTED));

/* This ought to be just func_name, but that causes reduce/reduce conflicts
 * (CREATE LANGUAGE is the only place where func_name isn't followed by '(').
 * Work around by using simple names, instead.
 */
// gram.y line 5221
export const handler_name = rule(() => choice(name, sequence(name, attrs)));

// gram.y line 5226
export const opt_inline_handler = rule(() => optional(sequence(INLINE, handler_name)));

// gram.y line 5231
export const validator_clause = rule(() => choice(sequence(VALIDATOR, handler_name), sequence(NO, VALIDATOR)));

// gram.y line 5236
export const opt_validator = rule(() => optional(validator_clause));

// gram.y line 5241
export const opt_procedural = rule(() => optional(PROCEDURAL));

// gram.y line 5253
export const CreateTableSpaceStmt = rule(() => sequence(CREATE, TABLESPACE, name, OptTableSpaceOwner, LOCATION, Sconst, opt_reloptions));

// gram.y line 5265
export const OptTableSpaceOwner = rule(() => optional(sequence(OWNER, RoleSpec)));

// gram.y line 5279
export const DropTableSpaceStmt = rule(() => choice(
	sequence(DROP, TABLESPACE, name),
	sequence(DROP, TABLESPACE, IF, EXISTS, name),
));

// gram.y line 5305
export const CreateExtensionStmt = rule(() => choice(
	sequence(CREATE, EXTENSION, name, opt_with, create_extension_opt_list),
	sequence(CREATE, EXTENSION, IF, NOT, EXISTS, name, opt_with, create_extension_opt_list),
));

// gram.y line 5325
export const create_extension_opt_list = rule(() => optional(sequence(create_extension_opt_list, create_extension_opt_item)));

// gram.y line 5332
export const create_extension_opt_item = rule(() => choice(
	sequence(SCHEMA, name),
	sequence(VERSION, NonReservedWord_or_Sconst),
	sequence(FROM, NonReservedWord_or_Sconst),
	CASCADE,
));

// gram.y line 5360
export const AlterExtensionStmt = rule(() => sequence(ALTER, EXTENSION, name, UPDATE, alter_extension_opt_list));

// gram.y line 5370
export const alter_extension_opt_list = rule(() => optional(sequence(alter_extension_opt_list, alter_extension_opt_item)));

// gram.y line 5377
export const alter_extension_opt_item = rule(() => sequence(TO, NonReservedWord_or_Sconst));

// gram.y line 5390
export const AlterExtensionContentsStmt = rule(() => choice(
	sequence(ALTER, EXTENSION, name, add_drop, object_type_name, name),
	sequence(ALTER, EXTENSION, name, add_drop, object_type_any_name, any_name),
	sequence(ALTER, EXTENSION, name, add_drop, AGGREGATE, aggregate_with_argtypes),
	sequence(ALTER, EXTENSION, name, add_drop, CAST, '(', Typename, AS, Typename, ')'),
	sequence(ALTER, EXTENSION, name, add_drop, DOMAIN, Typename),
	sequence(ALTER, EXTENSION, name, add_drop, FUNCTION, function_with_argtypes),
	sequence(ALTER, EXTENSION, name, add_drop, OPERATOR, operator_with_argtypes),
	sequence(ALTER, EXTENSION, name, add_drop, OPERATOR, CLASS, any_name, USING, name),
	sequence(ALTER, EXTENSION, name, add_drop, OPERATOR, FAMILY, any_name, USING, name),
	sequence(ALTER, EXTENSION, name, add_drop, PROCEDURE, function_with_argtypes),
	sequence(ALTER, EXTENSION, name, add_drop, ROUTINE, function_with_argtypes),
	sequence(ALTER, EXTENSION, name, add_drop, TRANSFORM, FOR, Typename, LANGUAGE, name),
	sequence(ALTER, EXTENSION, name, add_drop, TYPE, Typename),
));

// gram.y line 11526
export const ViewStmt = rule(() => choice(
	sequence(CREATE, OptTemp, VIEW, qualified_name, opt_column_list, opt_reloptions, AS, SelectStmt, opt_check_option),
	sequence(CREATE, OR, REPLACE, OptTemp, VIEW, qualified_name, opt_column_list, opt_reloptions, AS, SelectStmt, opt_check_option),
	sequence(CREATE, OptTemp, RECURSIVE, VIEW, qualified_name, '(', columnList, ')', opt_reloptions, AS, SelectStmt, opt_check_option),
	sequence(CREATE, OR, REPLACE, OptTemp, RECURSIVE, VIEW, qualified_name, '(', columnList, ')', opt_reloptions, AS, SelectStmt, opt_check_option),
));

// gram.y line 11594
export const opt_check_option = rule(() => optional(choice(
	sequence(WITH, CHECK, OPTION),
	sequence(WITH, CASCADED, CHECK, OPTION),
	sequence(WITH, LOCAL, CHECK, OPTION),
)));
