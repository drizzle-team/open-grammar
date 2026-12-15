// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { all_Op, indirection } from './expression-parts.ts';
import { a_expr } from './expressions.ts';
import { type_func_name_keyword } from './keyword-categories.ts';
import { ColId, Sconst, func_name, name, type_function_name } from './names.ts';
import { opt_drop_behavior, stmt } from './start.ts';
import { NumericOnly } from './statements-create-objects.ts';
import { definition } from './statements-define.ts';
import { any_name, attrs } from './statements-drop.ts';
import { FunctionSetResetClause, NonReservedWord_or_Sconst } from './statements-settings.ts';
import { Typename } from './types.ts';
import {
	AGGREGATE, ALTER, AS, ASSIGNMENT, ATOMIC, BEGIN, BY, CALLED, CAST, COST, CREATE, DEFAULT, DEFINER, DO, DROP, END,
	EXISTS, EXTERNAL, FOR, FROM, FUNCTION, IF, IMMUTABLE, IMPLICIT, IN, INOUT, INPUT, INVOKER, LANGUAGE, LEAKPROOF, NONE,
	NOT, NULL, ON, OPERATOR, OR, ORDER, OUT, PARALLEL, PROCEDURE, REPLACE, RESTRICT, RETURN, RETURNS, ROUTINE, ROWS,
	SECURITY, SETOF, SQL, STABLE, STRICT, SUPPORT, TABLE, TO, TRANSFORM, TYPE, VARIADIC, VOLATILE, WINDOW, WITH, WITHOUT,
} from './tokens.ts';

// gram.y line 8499
export const CreateFunctionStmt = rule(() => choice(
	sequence(CREATE, opt_or_replace, FUNCTION, func_name, func_args_with_defaults, RETURNS, func_return, opt_createfunc_opt_list, opt_routine_body),
	sequence(CREATE, opt_or_replace, FUNCTION, func_name, func_args_with_defaults, RETURNS, TABLE, '(', table_func_column_list, ')', opt_createfunc_opt_list, opt_routine_body),
	sequence(CREATE, opt_or_replace, FUNCTION, func_name, func_args_with_defaults, opt_createfunc_opt_list, opt_routine_body),
	sequence(CREATE, opt_or_replace, PROCEDURE, func_name, func_args_with_defaults, opt_createfunc_opt_list, opt_routine_body),
));

// gram.y line 8559
export const opt_or_replace = rule(() => optional(sequence(OR, REPLACE)));

// gram.y line 8564
export const func_args = rule(() => choice(sequence('(', func_args_list, ')'), sequence('(', ')')));

// gram.y line 8568
export const func_args_list = rule(() => list(func_arg, { separator: ',' }));

// gram.y line 8573
export const function_with_argtypes_list = rule(() => list(function_with_argtypes, { separator: ',' }));

// gram.y line 8579
export const function_with_argtypes = rule(() => choice(
	sequence(func_name, func_args),
	type_func_name_keyword,
	ColId,
	sequence(ColId, indirection),
));

/*
 * func_args_with_defaults is separate because we only want to accept
 * defaults in CREATE FUNCTION, not in ALTER etc.
 */
// gram.y line 8625
export const func_args_with_defaults = rule(() => choice(
	sequence('(', func_args_with_defaults_list, ')'),
	sequence('(', ')'),
));

// gram.y line 8630
export const func_args_with_defaults_list = rule(() => list(func_arg_with_default, { separator: ',' }));

/*
 * The style with arg_class first is SQL99 standard, but Oracle puts
 * param_name first; accept both since it's likely people will try both
 * anyway.  Don't bother trying to save productions by letting arg_class
 * have an empty alternative ... you'll get shift/reduce conflicts.
 *
 * We can catch over-specified arguments here if we want to,
 * but for now better to silently swallow typmod, etc.
 * - thomas 2000-03-22
 */
// gram.y line 8646
export const func_arg = rule(() => choice(
	sequence(arg_class, param_name, func_type),
	sequence(param_name, arg_class, func_type),
	sequence(param_name, func_type),
	sequence(arg_class, func_type),
	func_type,
));

/* INOUT is SQL99 standard, IN OUT is for Oracle compatibility */
// gram.y line 8705
export const arg_class = rule(() => choice(IN, OUT, INOUT, sequence(IN, OUT), VARIADIC));

/*
 * Ideally param_name should be ColId, but that causes too many conflicts.
 */
// gram.y line 8715
export const param_name = rule(() => type_function_name);

// gram.y line 8718
export const func_return = rule(() => func_type);

/*
 * We would like to make the %TYPE productions here be ColId attrs etc,
 * but that causes reduce/reduce conflicts.  type_function_name
 * is next best choice.
 */
// gram.y line 8734
export const func_type = rule(() => choice(
	Typename,
	sequence(type_function_name, attrs, '%', TYPE),
	sequence(SETOF, type_function_name, attrs, '%', TYPE),
));

// gram.y line 8750
export const func_arg_with_default = rule(() => choice(
	func_arg,
	sequence(func_arg, DEFAULT, a_expr),
	sequence(func_arg, '=', a_expr),
));

/* Aggregate args can be most things that function args can be */
// gram.y line 8768
export const aggr_arg = rule(() => func_arg);

/*
 * The SQL standard offers no guidance on how to declare aggregate argument
 * lists, since it doesn't have CREATE AGGREGATE etc.  We accept these cases:
 *
 * (*)									- normal agg with no args
 * (aggr_arg,...)						- normal agg with args
 * (ORDER BY aggr_arg,...)				- ordered-set agg with no direct args
 * (aggr_arg,... ORDER BY aggr_arg,...)	- ordered-set agg with direct args
 *
 * The zero-argument case is spelled with '*' for consistency with COUNT(*).
 *
 * An additional restriction is that if the direct-args list ends in a
 * VARIADIC item, the ordered-args list must contain exactly one item that
 * is also VARIADIC with the same type.  This allows us to collapse the two
 * VARIADIC items into one, which is necessary to represent the aggregate in
 * pg_proc.  We check this at the grammar stage so that we can return a list
 * in which the second VARIADIC item is already discarded, avoiding extra work
 * in cases such as DROP AGGREGATE.
 *
 * The return value of this production is a two-element list, in which the
 * first item is a sublist of FunctionParameter nodes (with any duplicate
 * VARIADIC item already dropped, as per above) and the second is an Integer
 * node, containing -1 if there was no ORDER BY and otherwise the number
 * of argument declarations before the ORDER BY.  (If this number is equal
 * to the first sublist's length, then we dropped a duplicate VARIADIC item.)
 * This representation is passed as-is to CREATE AGGREGATE; for operations
 * on existing aggregates, we can just apply extractArgTypes to the first
 * sublist.
 */
// gram.y line 8810
export const aggr_args = rule(() => choice(
	sequence('(', '*', ')'),
	sequence('(', aggr_args_list, ')'),
	sequence('(', ORDER, BY, aggr_args_list, ')'),
	sequence('(', aggr_args_list, ORDER, BY, aggr_args_list, ')'),
));

// gram.y line 8829
export const aggr_args_list = rule(() => list(aggr_arg, { separator: ',' }));

// gram.y line 8834
export const aggregate_with_argtypes = rule(() => sequence(func_name, aggr_args));

// gram.y line 8846
export const aggregate_with_argtypes_list = rule(() => list(aggregate_with_argtypes, { separator: ',' }));

// gram.y line 8852
export const opt_createfunc_opt_list = rule(() => optional(createfunc_opt_list));

// gram.y line 8857
export const createfunc_opt_list = rule(() => list(createfunc_opt_item));

/*
 * Options common to both CREATE FUNCTION and ALTER FUNCTION
 */
// gram.y line 8866
export const common_func_opt_item = rule(() => choice(
	sequence(CALLED, ON, NULL, INPUT),
	sequence(RETURNS, NULL, ON, NULL, INPUT),
	STRICT,
	IMMUTABLE,
	STABLE,
	VOLATILE,
	sequence(EXTERNAL, SECURITY, DEFINER),
	sequence(EXTERNAL, SECURITY, INVOKER),
	sequence(SECURITY, DEFINER),
	sequence(SECURITY, INVOKER),
	LEAKPROOF,
	sequence(NOT, LEAKPROOF),
	sequence(COST, NumericOnly),
	sequence(ROWS, NumericOnly),
	sequence(SUPPORT, any_name),
	FunctionSetResetClause,
	sequence(PARALLEL, ColId),
));

// gram.y line 8938
export const createfunc_opt_item = rule(() => choice(
	sequence(AS, func_as),
	sequence(LANGUAGE, NonReservedWord_or_Sconst),
	sequence(TRANSFORM, transform_type_list),
	WINDOW,
	common_func_opt_item,
));

// gram.y line 8961
export const func_as = rule(() => choice(Sconst, sequence(Sconst, ',', Sconst)));

// gram.y line 8968
export const ReturnStmt = rule(() => sequence(RETURN, a_expr));

// gram.y line 8977
export const opt_routine_body = rule(() => optional(choice(
	ReturnStmt,
	sequence(BEGIN, ATOMIC, routine_body_stmt_list, END),
)));

// gram.y line 8998
export const routine_body_stmt_list = rule(() => optional(sequence(routine_body_stmt_list, routine_body_stmt, ';')));

// gram.y line 9013
export const routine_body_stmt = rule(() => choice(stmt, ReturnStmt));

// gram.y line 9018
export const transform_type_list = rule(() => choice(
	sequence(FOR, TYPE, Typename),
	sequence(transform_type_list, ',', FOR, TYPE, Typename),
));

// gram.y line 9023
export const opt_definition = rule(() => optional(sequence(WITH, definition)));

// gram.y line 9028
export const table_func_column = rule(() => sequence(param_name, func_type));

// gram.y line 9041
export const table_func_column_list = rule(() => list(table_func_column, { separator: ',' }));

/*****************************************************************************
 * ALTER FUNCTION / ALTER PROCEDURE / ALTER ROUTINE
 *
 * RENAME and OWNER subcommands are already provided by the generic
 * ALTER infrastructure, here we just specify alterations that can
 * only be applied to functions.
 *
 *****************************************************************************/
// gram.y line 9060
export const AlterFunctionStmt = rule(() => choice(
	sequence(ALTER, FUNCTION, function_with_argtypes, alterfunc_opt_list, opt_restrict),
	sequence(ALTER, PROCEDURE, function_with_argtypes, alterfunc_opt_list, opt_restrict),
	sequence(ALTER, ROUTINE, function_with_argtypes, alterfunc_opt_list, opt_restrict),
));

// gram.y line 9090
export const alterfunc_opt_list = rule(() => list(common_func_opt_item));

/* Ignored, merely for SQL compliance */
// gram.y line 9097
export const opt_restrict = rule(() => optional(RESTRICT));

// gram.y line 9115
export const RemoveFuncStmt = rule(() => choice(
	sequence(DROP, FUNCTION, function_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, FUNCTION, IF, EXISTS, function_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, PROCEDURE, function_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, PROCEDURE, IF, EXISTS, function_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, ROUTINE, function_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, ROUTINE, IF, EXISTS, function_with_argtypes_list, opt_drop_behavior),
));

// gram.y line 9184
export const RemoveAggrStmt = rule(() => choice(
	sequence(DROP, AGGREGATE, aggregate_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, AGGREGATE, IF, EXISTS, aggregate_with_argtypes_list, opt_drop_behavior),
));

// gram.y line 9209
export const RemoveOperStmt = rule(() => choice(
	sequence(DROP, OPERATOR, operator_with_argtypes_list, opt_drop_behavior),
	sequence(DROP, OPERATOR, IF, EXISTS, operator_with_argtypes_list, opt_drop_behavior),
));

// gram.y line 9234
export const oper_argtypes = rule(() => choice(
	sequence('(', Typename, ')'),
	sequence('(', Typename, ',', Typename, ')'),
	sequence('(', NONE, ',', Typename, ')'),
	sequence('(', Typename, ',', NONE, ')'),
));

// gram.y line 9251
export const any_operator = rule(() => choice(all_Op, sequence(ColId, '.', any_operator)));

// gram.y line 9258
export const operator_with_argtypes_list = rule(() => list(operator_with_argtypes, { separator: ',' }));

// gram.y line 9264
export const operator_with_argtypes = rule(() => sequence(any_operator, oper_argtypes));

// gram.y line 9284
export const DoStmt = rule(() => sequence(DO, dostmt_opt_list));

// gram.y line 9293
export const dostmt_opt_list = rule(() => list(dostmt_opt_item));

// gram.y line 9298
export const dostmt_opt_item = rule(() => choice(Sconst, sequence(LANGUAGE, NonReservedWord_or_Sconst)));

// gram.y line 9315
export const CreateCastStmt = rule(() => choice(
	sequence(CREATE, CAST, '(', Typename, AS, Typename, ')', WITH, FUNCTION, function_with_argtypes, cast_context),
	sequence(CREATE, CAST, '(', Typename, AS, Typename, ')', WITHOUT, FUNCTION, cast_context),
	sequence(CREATE, CAST, '(', Typename, AS, Typename, ')', WITH, INOUT, cast_context),
));

// gram.y line 9353
export const cast_context = rule(() => optional(choice(sequence(AS, IMPLICIT), sequence(AS, ASSIGNMENT))));

// gram.y line 9359
export const DropCastStmt = rule(() => sequence(DROP, CAST, opt_if_exists, '(', Typename, AS, Typename, ')', opt_drop_behavior));

// gram.y line 9372
export const opt_if_exists = rule(() => optional(sequence(IF, EXISTS)));

// gram.y line 9383
export const CreateTransformStmt = rule(() => sequence(CREATE, opt_or_replace, TRANSFORM, FOR, Typename, LANGUAGE, name, '(', transform_element_list, ')'));

// gram.y line 9396
export const transform_element_list = rule(() => choice(
	sequence(FROM, SQL, WITH, FUNCTION, function_with_argtypes, ',', TO, SQL, WITH, FUNCTION, function_with_argtypes),
	sequence(TO, SQL, WITH, FUNCTION, function_with_argtypes, ',', FROM, SQL, WITH, FUNCTION, function_with_argtypes),
	sequence(FROM, SQL, WITH, FUNCTION, function_with_argtypes),
	sequence(TO, SQL, WITH, FUNCTION, function_with_argtypes),
));

// gram.y line 9415
export const DropTransformStmt = rule(() => sequence(DROP, TRANSFORM, opt_if_exists, FOR, Typename, LANGUAGE, name, opt_drop_behavior));
