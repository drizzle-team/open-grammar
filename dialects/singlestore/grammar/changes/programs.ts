// The procedural language of SingleStore and its routines, from the pages CREATE PROCEDURE, CREATE FUNCTION (UDF),
// CREATE FUNCTION (TVF), CREATE AGGREGATE, CREATE OR REPLACE EXTERNAL FUNCTION, CREATE OR REPLACE TEMPORARY PROCEDURE,
// Create Wasm UDFs, Create Wasm TVFs, Control Flow Statements, Exceptions and Exception Handling, Anonymous Code Blocks,
// ARRAY, RECORD, QUERY, %ROWTYPE and %TYPE, ECHO, ECHO SELECT, CALL, EXECUTE IMMEDIATE, INSERT_ALL, DROP FUNCTION, DROP
// PROCEDURE and DROP AGGREGATE (dialects/singlestore/sources.md).
import {
	addAlternatives,
	choice,
	list,
	nothing,
	optional,
	replaceRule,
	rule,
	sequence,
	token,
} from '../../../../generator/rules.ts';
import { definer_clause } from '../../../mysql/grammar/accounts.ts';
import { expression, expression_list, not_keyword, string_constant } from '../../../mysql/grammar/expressions.ts';
import * as k from '../../../mysql/grammar/keywords.ts';
import { column_ref, identifier, qualified_name } from '../../../mysql/grammar/names.ts';
import {
	create_function,
	create_procedure,
	drop_program,
	function_parameter,
	function_parameters,
	function_rest,
	if_exists,
	if_not_exists,
	loadable_function_rest,
	parameter_type,
	procedure_parameter,
	procedure_parameter_list,
	routine_body,
	routine_characteristic,
	routine_tail,
} from '../../../mysql/grammar/programs.ts';
import { select_no_parens, select_statement } from '../../../mysql/grammar/queries.ts';
import { call_statement } from '../../../mysql/grammar/sessions.ts';
import { statement } from '../../../mysql/grammar/statements.ts';
import * as t from '../../../mysql/grammar/tokens.ts';
import { field_definition_list, NAMED_ARGUMENT_OPERATOR } from './expressions.ts';
import * as s from './keywords.ts';
import { store_setting } from './tables.ts';

/**
 * REVERSE in `FOR i IN REVERSE a .. b`. REVERSE is also a function, and before `(` one token cannot tell the two
 * apart, so the token filter gives this token after `FOR name IN`.
 */
export const REVERSE_RANGE = token('REVERSE_RANGE');

/**
 * DO before DECLARE or BEGIN, which starts an anonymous block. MySQL reads `DO begin x` as the value `begin` with the
 * alias x, so the token filter gives this token.
 */
export const DO_BLOCK = token('DO_BLOCK');

/** `..` between the bounds of a FOR loop. The lexer reads it only with no name directly before it, as in `1 .. n`. */
export const RANGE_DOTS = token('RANGE_DOTS', '..');

/** `NOT NULL`, `NULL` and `DEFAULT value` after the type of a parameter or a variable. */
export const type_modifier = rule(() => choice(sequence(not_keyword, k.NULL), k.NULL, sequence(k.DEFAULT, expression)));
export const type_modifier_list = rule(() => list(type_modifier));
/** `NOT NULL` or `NULL`: the modifiers of a return type and of a variable, whose value follows `=`. */
export const null_modifier = rule(() => choice(sequence(not_keyword, k.NULL), k.NULL));

/** The words before PROCEDURE, FUNCTION and AGGREGATE: OR REPLACE, TEMPORARY and EXTERNAL. */
export const routine_prefix = rule(() =>
	choice(
		sequence(k.OR, k.REPLACE),
		sequence(k.OR, k.REPLACE, k.TEMPORARY),
		k.TEMPORARY,
		sequence(k.OR, k.REPLACE, k.EXTERNAL),
		k.EXTERNAL,
	)
);

// The body: `[DECLARE ...] BEGIN statements [EXCEPTION WHEN ...] END`.

/**
 * The types that only the procedural language has: QUERY, ARRAY, RECORD, `name%ROWTYPE` and `name%TYPE`. They are no
 * types of `:>`, where `%` after a type is the operator.
 */
export const procedural_type = rule(() =>
	choice(
		sequence(k.QUERY, '(', field_definition_list, ')'),
		sequence(k.QUERY, k.LIKE, qualified_name, '%', s.ROWTYPE),
		sequence(k.ARRAY, '(', any_type, optional(type_modifier_list), ')'),
		sequence(s.RECORD, '(', field_definition_list, ')'),
		sequence(column_ref, '%', choice(s.ROWTYPE, k.TYPE)),
	)
);
export const any_type = rule(() => choice(parameter_type, procedural_type));

/** A variable of a DECLARE section. A variable of QUERY can take a query without parentheses as its value. */
export const variable_declaration = rule(() =>
	sequence(
		identifier,
		any_type,
		optional(null_modifier),
		optional(sequence(choice('=', t.ASSIGN), choice(expression, select_no_parens))),
	)
);
/** `DECLARE a INT; b INT = 1;`. A section can hold many variables, and a body can have many sections. */
export const declare_section = rule(() => sequence(k.DECLARE, list(sequence(variable_declaration, ';'))));
export const declare_section_list = rule(() => list(declare_section));

/** The forms with and without statements are alternatives, so that END after BEGIN needs no reduction before it. */
export const procedural_block = rule(() => choice(sequence(declare_section_list, block_core), block_core));
export const block_core = rule(() =>
	choice(
		sequence(k.BEGIN, k.END),
		sequence(k.BEGIN, procedural_statement_list, k.END),
		sequence(k.BEGIN, procedural_statement_list, s.EXCEPTION, exception_handlers),
	)
);
/** The handlers nest to the right, so that END after the last list needs no reduction before it. */
export const exception_handlers = rule(() =>
	choice(
		sequence(k.WHEN, identifier, k.THEN, procedural_statement_list, k.END),
		sequence(k.WHEN, identifier, k.THEN, procedural_statement_list, exception_handlers),
	)
);

export const procedural_statement_list = rule(() => list(sequence(procedural_statement, ';')));

export const procedural_statement = rule(() =>
	choice(
		statement,
		procedural_block,
		assignment,
		procedural_if,
		procedural_loop,
		sequence(k.EXIT, optional(identifier), optional(sequence(k.WHEN, expression))),
		sequence(k.CONTINUE, optional(identifier), optional(sequence(k.WHEN, expression))),
		sequence(k.RETURN, optional(choice(expression, select_no_parens))),
		sequence(s.RAISE, optional(expression)),
		sequence(s.INSERT_ALL, '(', expression_list, ')'),
	)
);

/** `+=`, which adds to a variable. */
export const ADD_ASSIGN_OPERATOR = token('ADD_ASSIGN_OPERATOR');

/** `a = value`, `a := value` and `a += value`, also of a field or an element. A variable of QUERY takes a query. */
export const assignment = rule(() =>
	sequence(
		assignment_target,
		choice('=', t.ASSIGN, ADD_ASSIGN_OPERATOR),
		choice(expression, select_no_parens),
	)
);
export const assignment_target = rule(() =>
	choice(column_ref, sequence(column_ref, list(sequence('[', expression, ']'))))
);

/** The branches nest to the right, so that END after a list needs no reduction before it. */
export const procedural_if = rule(() => sequence(k.IF, expression, k.THEN, procedural_if_branches));
export const procedural_if_branches = rule(() =>
	choice(
		sequence(procedural_statement_list, k.END, k.IF),
		sequence(procedural_statement_list, k.ELSE, procedural_statement_list, k.END, k.IF),
		sequence(procedural_statement_list, s.ELSIF, expression, k.THEN, procedural_if_branches),
	)
);

/** LOOP, WHILE and FOR, with an optional label `<<name>>` before them and its name after END LOOP. */
export const procedural_loop = rule(() =>
	choice(loop_core, sequence(t.SHIFT_LEFT, identifier, t.SHIFT_RIGHT, loop_core))
);
export const loop_core = rule(() =>
	sequence(loop_head, k.LOOP, procedural_statement_list, k.END, k.LOOP, optional(identifier))
);
export const loop_head = rule(() =>
	choice(
		nothing,
		sequence(k.WHILE, expression),
		sequence(k.FOR, identifier, k.IN, expression),
		sequence(k.FOR, identifier, k.IN, expression, '..', expression, optional(sequence(k.BY, expression))),
		sequence(
			k.FOR,
			identifier,
			k.IN,
			REVERSE_RANGE,
			expression,
			'..',
			expression,
			optional(sequence(k.BY, expression)),
		),
	)
);

// The routines.

/** The source of the code of a Wasm function. */
export const wasm_source = rule(() =>
	choice(
		sequence(s.BASE64, string_constant),
		sequence(s.HTTP, string_constant, optional(list(store_setting))),
		sequence(s.LINK, qualified_name, string_constant),
		sequence(choice(k.S3, s.AZURE, s.GCS), string_constant, optional(list(store_setting))),
	)
);
export const wasm_body = rule(() =>
	sequence(
		s.WASM,
		optional(sequence(s.ABI, identifier)),
		optional(sequence(s.GROW, k.TO, t.NUM)),
		k.FROM,
		wasm_source,
		optional(sequence(k.WITH, s.WIT, k.FROM, wasm_source)),
		optional(sequence(k.USING, k.EXPORT, string_constant)),
	)
);

/** The body of an external function: the service, its format, its link and its protocol. */
export const external_service = rule(() =>
	sequence(
		optional(choice(s.COLLOCATED, s.REMOTE)),
		s.SERVICE,
		string_constant,
		k.FORMAT,
		identifier,
		optional(sequence(k.USING, s.DELIMITED, s.BATCHES)),
		optional(sequence(s.LINK, qualified_name)),
		optional(sequence(s.PROTOCOL, identifier)),
	)
);

/** DEFINER stands directly before AS, because a body of MySQL after an account could start with `(`. */
export const routineBodies = addAlternatives(
	routine_body,
	sequence(k.AS, procedural_block),
	sequence(k.AS, wasm_body),
	sequence(k.AS, external_service),
	sequence(definer_clause, k.AS, choice(procedural_block, wasm_body, external_service)),
);

/** RETURNS of a procedure, `AUTHORIZE AS`, DEFINER, and `NOT NULL` or `NULL` after the type that a function returns. */
export const routineCharacteristics = addAlternatives(
	routine_characteristic,
	sequence(k.RETURNS, any_type),
	sequence(s.AUTHORIZE, k.AS, choice(k.DEFINER, k.CURRENT_USER)),
	sequence(not_keyword, k.NULL),
	k.NULL,
);

export const procedureParameters = addAlternatives(
	procedure_parameter,
	sequence(optional(choice(k.IN, k.OUT, k.INOUT)), identifier, parameter_type, type_modifier_list),
	sequence(optional(choice(k.IN, k.OUT, k.INOUT)), identifier, procedural_type, optional(type_modifier_list)),
);
export const functionParameters = addAlternatives(
	function_parameter,
	sequence(identifier, parameter_type, type_modifier_list),
	sequence(identifier, procedural_type, optional(type_modifier_list)),
);

export const createProcedure = replaceRule(create_procedure, {
	expected: sequence(
		k.CREATE,
		optional(definer_clause),
		k.PROCEDURE,
		optional(if_not_exists),
		qualified_name,
		'(',
		optional(procedure_parameter_list),
		')',
		routine_tail,
	),
	replacement: choice(
		sequence(
			k.CREATE,
			optional(definer_clause),
			k.PROCEDURE,
			optional(if_not_exists),
			qualified_name,
			'(',
			optional(procedure_parameter_list),
			')',
			routine_tail,
		),
		sequence(
			k.CREATE,
			routine_prefix,
			k.PROCEDURE,
			optional(if_not_exists),
			qualified_name,
			'(',
			optional(procedure_parameter_list),
			')',
			routine_tail,
		),
	),
});

export const createFunction = replaceRule(create_function, {
	expected: choice(
		sequence(k.CREATE, optional(definer_clause), k.FUNCTION, optional(if_not_exists), qualified_name, function_rest),
		sequence(k.CREATE, k.AGGREGATE, k.FUNCTION, optional(if_not_exists), qualified_name, loadable_function_rest),
	),
	replacement: choice(
		sequence(k.CREATE, optional(definer_clause), k.FUNCTION, optional(if_not_exists), qualified_name, function_rest),
		sequence(k.CREATE, k.AGGREGATE, k.FUNCTION, optional(if_not_exists), qualified_name, loadable_function_rest),
		sequence(k.CREATE, routine_prefix, k.FUNCTION, optional(if_not_exists), qualified_name, function_rest),
	),
});

/** A table-valued function, `RETURNS TABLE AS RETURN query`, and a Wasm function without a type, which Wasm gives. */
export const functionRests = addAlternatives(
	function_rest,
	sequence(function_parameters, k.RETURNS, procedural_type, routine_tail),
	sequence(function_parameters, k.RETURNS, k.TABLE, k.AS, k.RETURN, select_statement),
	sequence(function_parameters, k.RETURNS, k.TABLE, '(', field_definition_list, ')', k.AS, wasm_body),
	sequence(k.AS, wasm_body),
);

/** CREATE AGGREGATE: the functions of its state, in PSQL or in Wasm. */
export const create_aggregate = rule(() =>
	choice(sequence(k.CREATE, aggregate_definition), sequence(k.CREATE, k.OR, k.REPLACE, aggregate_definition))
);
export const aggregate_definition = rule(() =>
	sequence(
		k.AGGREGATE,
		qualified_name,
		'(',
		optional(list(sequence(parameter_type, optional(type_modifier_list)), { separator: ',' })),
		')',
		k.RETURNS,
		parameter_type,
		optional(null_modifier),
		k.WITH,
		s.STATE,
		choice(any_type, s.HANDLE),
		optional(sequence(k.AS, wasm_body)),
		list(aggregate_function),
		optional(definer_clause),
	)
);
export const aggregate_function = rule(() =>
	sequence(
		choice(s.INITIALIZE, k.ITERATE, k.MERGE, s.TERMINATE, s.SERIALIZE, s.DESERIALIZE, s.COPYMERGE, k.CLONE, s.DESTROY),
		k.WITH,
		qualified_name,
	)
);

/** An argument of CALL and ECHO, by its place or as `name => value`. */
export const call_argument_list = rule(() =>
	list(choice(expression, sequence(identifier, NAMED_ARGUMENT_OPERATOR, expression)), { separator: ',' })
);

export const call_argument_parentheses = rule(() => sequence('(', optional(call_argument_list), ')'));

export const callStatement = replaceRule(call_statement, {
	expected: sequence(k.CALL, qualified_name, optional(sequence('(', optional(expression_list), ')'))),
	replacement: sequence(k.CALL, qualified_name, optional(call_argument_parentheses)),
});

/** DROP of a procedure, a function or an aggregate, with `WITH ID n` of an overloaded routine and FORCE. */
export const dropProgram = replaceRule(drop_program, {
	expected: sequence(
		k.DROP,
		choice(k.PROCEDURE, k.FUNCTION, k.TRIGGER, k.EVENT, k.LIBRARY),
		optional(if_exists),
		qualified_name,
	),
	replacement: sequence(
		k.DROP,
		choice(k.PROCEDURE, k.FUNCTION, k.TRIGGER, k.EVENT, k.LIBRARY, k.AGGREGATE),
		optional(if_exists),
		qualified_name,
		optional(sequence(k.WITH, s.ID, t.NUM)),
		optional(k.FORCE),
	),
});

export const programStatements = addAlternatives(
	statement,
	create_aggregate,
	// `EXECUTE IMMEDIATE text [INTO variables]`.
	sequence(k.EXECUTE, s.IMMEDIATE, expression, optional(sequence(k.INTO, list(identifier, { separator: ',' })))),
	sequence(s.ECHO, choice(select_statement, sequence(qualified_name, '(', optional(call_argument_list), ')'))),
	sequence(DO_BLOCK, procedural_block),
);
