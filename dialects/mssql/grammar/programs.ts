// The statements of the control of flow and of variables, EXECUTE, cursors and transactions, and the modules that have a
// body of statements: procedures, functions and triggers.
import { bindsLike, choice, list, optional, precedenceName, right, rule, sequence } from '../../../generator/rules.ts';
import { argument, argument_list, condition, constant, expression, expression_list } from './expressions.ts';
import * as k from './keywords.ts';
import { column_list, name, name_list, qualified_name } from './names.ts';
import { option_list, phrase } from './options.ts';
import { assignment_operator, cursor_name, select_statement } from './queries.ts';
import { STATEMENT_END } from './statements.ts';
import { statement, statement_list } from './statements.ts';
import { table_definition } from './tables.ts';
import * as t from './tokens.ts';
import { data_type } from './types.ts';

/** Gives IF without ELSE a weaker binding than ELSE, so that ELSE belongs to the nearest IF. */
export const IF_WITHOUT_ELSE = precedenceName('IF_WITHOUT_ELSE');
export const programPrecedence = [right(IF_WITHOUT_ELSE), right(k.ELSE)];

/** A statement of a branch of IF, ELSE or WHILE, with the semicolons after it, so that ELSE can follow them. */
export const branch = rule(() =>
	choice(bindsLike(STATEMENT_END, statement), bindsLike(STATEMENT_END, sequence(statement, semicolons)))
);
export const semicolons = rule(() => list(';'));

export const block_statement = rule(() => sequence(k.BEGIN, statement_list, k.END));
export const try_statement = rule(() =>
	sequence(k.BEGIN, k.TRY, statement_list, k.END, k.TRY, k.BEGIN, k.CATCH, optional(statement_list), k.END, k.CATCH)
);
/** BEGIN ATOMIC of a natively compiled procedure. */
export const atomic_block_statement = rule(() =>
	sequence(k.BEGIN, k.ATOMIC, k.WITH, '(', option_list, ')', statement_list, k.END)
);

export const if_statement = rule(() =>
	choice(
		bindsLike(IF_WITHOUT_ELSE, sequence(k.IF, condition, branch)),
		sequence(k.IF, condition, branch, k.ELSE, branch),
	)
);
export const while_statement = rule(() => sequence(k.WHILE, condition, branch));

export const declare_statement = rule(() =>
	choice(
		sequence(k.DECLARE, list(variable_declaration, { separator: ',' })),
		sequence(k.DECLARE, name, cursor_declaration),
	)
);
export const variable_declaration = rule(() =>
	choice(
		sequence(t.VARIABLE, optional(k.AS), data_type, optional(nullability), optional(sequence('=', expression))),
		sequence(t.VARIABLE, optional(k.AS), k.TABLE, table_definition),
		sequence(t.VARIABLE, optional(k.AS), k.CURSOR),
	)
);
/** `CURSOR [options] FOR select`, and the old form `INSENSITIVE SCROLL CURSOR FOR`. */
export const cursor_declaration = rule(() =>
	sequence(optional(name_list_without_commas), k.CURSOR, optional(name_list_without_commas), k.FOR, select_statement)
);
export const name_list_without_commas = rule(() => list(name));

export const set_statement = rule(() =>
	choice(
		sequence(k.SET, t.VARIABLE, assignment_operator, expression),
		sequence(k.SET, t.VARIABLE, '.', name, '=', expression),
		sequence(k.SET, t.VARIABLE, '=', k.CURSOR, optional(name_list_without_commas), k.FOR, select_statement),
		sequence(k.SET, name_list, choice(k.ON, k.OFF)),
		sequence(k.SET, name, set_value),
		sequence(k.SET, choice(k.ROWCOUNT, k.TEXTSIZE), choice(t.INTEGER, t.VARIABLE, sequence('-', t.INTEGER))),
		sequence(k.SET, k.IDENTITY_INSERT, qualified_name, choice(k.ON, k.OFF)),
		sequence(k.SET, k.STATISTICS, name_list, choice(k.ON, k.OFF)),
		sequence(
			k.SET,
			k.OFFSETS,
			list(choice(name, k.SELECT, k.FROM, k.ORDER, k.TABLE, k.PROCEDURE, k.EXECUTE, k.STATISTICS, k.COMPUTE), {
				separator: ',',
			}),
			choice(k.ON, k.OFF),
		),
		sequence(
			k.SET,
			transaction_word,
			k.ISOLATION,
			k.LEVEL,
			choice(sequence(k.READ, name), sequence(k.REPEATABLE, k.READ), k.SNAPSHOT, k.SERIALIZABLE),
		),
	)
);
/** The value of SET DATEFORMAT, LANGUAGE, DEADLOCK_PRIORITY, LOCK_TIMEOUT, CONTEXT_INFO and the like. */
export const set_value = rule(() =>
	choice(name, t.STRING, t.INTEGER, t.NUMBER, t.BINARY, t.VARIABLE, k.NULL, sequence('-', t.INTEGER))
);

export const execute_statement = rule(() =>
	choice(
		sequence(execute_word, procedure_reference, optional(execute_arguments), optional(execute_options)),
		sequence(
			execute_word,
			t.VARIABLE,
			'=',
			procedure_reference,
			optional(execute_arguments),
			optional(execute_options),
		),
		sequence(
			execute_word,
			'(',
			expression_list,
			')',
			optional(sequence(k.AS, choice(k.LOGIN, k.USER), '=', t.STRING)),
			optional(sequence(k.AT, name)),
			optional(execute_options),
		),
	)
);
export const execute_word = rule(() => choice(k.EXEC, k.EXECUTE));
/** A procedure, its number in a group, or a variable that holds its name. */
export const procedure_reference = rule(() =>
	choice(
		qualified_name,
		sequence(qualified_name, t.PROCEDURE_SEMICOLON, t.INTEGER),
		t.VARIABLE,
		sequence(k.OPENDATASOURCE, '(', argument_list, ')', '.', qualified_name),
	)
);
export const execute_arguments = rule(() => list(execute_argument, { separator: ',' }));
export const execute_argument = rule(() => choice(execute_value, sequence(t.VARIABLE, '=', execute_value)));
/** A value of a parameter: the server takes a constant, a variable, a bare word or DEFAULT here, and no expression. */
export const execute_value = rule(() => sequence(simple_value, optional(choice(k.OUTPUT, k.OUT))));
export const simple_value = rule(() =>
	choice(constant, sequence(choice('-', '+'), choice(t.INTEGER, t.NUMBER, t.MONEY)), t.VARIABLE, name, k.DEFAULT)
);
export const execute_options = rule(() => sequence(k.WITH, list(execute_option, { separator: ',' })));
export const execute_option = rule(() =>
	choice(
		k.RECOMPILE,
		sequence(k.RESULT, k.SETS, choice(k.NONE, k.UNDEFINED, sequence('(', list(result_set, { separator: ',' }), ')'))),
	)
);
export const result_set = rule(() =>
	choice(
		sequence('(', list(sequence(name, data_type, optional(nullability)), { separator: ',' }), ')'),
		sequence(k.AS, choice(k.OBJECT, k.TYPE), qualified_name),
		sequence(k.AS, k.FOR, k.XML),
	)
);

export const execute_as_statement = rule(() =>
	sequence(
		execute_word,
		k.AS,
		choice(k.CALLER, sequence(choice(k.LOGIN, k.USER), '=', t.STRING)),
		optional(sequence(k.WITH, choice(sequence(k.NO, k.REVERT), sequence(k.COOKIE, k.INTO, t.VARIABLE)))),
	)
);
export const revert_statement = rule(() => sequence(k.REVERT, optional(sequence(k.WITH, k.COOKIE, '=', t.VARIABLE))));

export const print_statement = rule(() => sequence(k.PRINT, expression));
export const raiserror_statement = rule(() =>
	choice(
		sequence(
			k.RAISERROR,
			'(',
			expression,
			',',
			expression,
			',',
			expression,
			optional(sequence(',', expression_list)),
			')',
			optional(sequence(k.WITH, name_list)),
		),
		sequence(k.RAISERROR, t.INTEGER, t.STRING),
	)
);
export const throw_statement = rule(() =>
	choice(bindsLike(STATEMENT_END, k.THROW), sequence(k.THROW, expression, ',', expression, ',', expression))
);
export const return_statement = rule(() => choice(bindsLike(STATEMENT_END, k.RETURN), sequence(k.RETURN, expression)));
export const break_statement = rule(() => k.BREAK);
export const continue_statement = rule(() => k.CONTINUE);
export const goto_statement = rule(() => sequence(k.GOTO, name));
export const label_statement = rule(() => t.LABEL);
export const waitfor_statement = rule(() =>
	choice(
		sequence(k.WAITFOR, choice(k.DELAY, k.TIME), expression),
		sequence(k.WAITFOR, '(', option_list, ')', optional(sequence(',', k.TIMEOUT, expression))),
	)
);
export const use_statement = rule(() =>
	choice(sequence(k.USE, name), sequence(k.USE, k.FEDERATION, name, '(', option_list, ')', k.WITH, phrase))
);

/** RENAME OBJECT and RENAME DATABASE of Azure Synapse. */
export const rename_statement = rule(() =>
	sequence(k.RENAME, choice(k.OBJECT, k.DATABASE), optional(t.DOUBLE_COLON), qualified_name, k.TO, name)
);

export const cursor_statement = rule(() =>
	choice(
		sequence(k.OPEN, optional(k.GLOBAL), cursor_name),
		sequence(k.CLOSE, optional(k.GLOBAL), cursor_name),
		sequence(k.DEALLOCATE, optional(k.GLOBAL), cursor_name),
		sequence(
			k.FETCH,
			optional(sequence(optional(fetch_orientation), k.FROM)),
			optional(k.GLOBAL),
			cursor_name,
			optional(sequence(k.INTO, list(t.VARIABLE, { separator: ',' }))),
		),
	)
);
export const fetch_orientation = rule(() =>
	choice(k.NEXT, k.PRIOR, k.FIRST, k.LAST, sequence(choice(k.ABSOLUTE, k.RELATIVE), expression))
);

export const transaction_word = rule(() => choice(k.TRAN, k.TRANSACTION));
export const transaction_name = rule(() => choice(name, t.VARIABLE));
export const transaction_statement = rule(() =>
	choice(
		sequence(
			k.BEGIN,
			transaction_word,
			optional(transaction_name),
			optional(sequence(k.WITH, k.MARK, optional(choice(t.STRING, t.VARIABLE)))),
		),
		sequence(k.BEGIN, k.DISTRIBUTED, transaction_word, optional(transaction_name)),
		sequence(
			k.COMMIT,
			optional(choice(sequence(transaction_word, optional(transaction_name)), k.WORK)),
			optional(sequence(k.WITH, '(', option_list, ')')),
		),
		sequence(k.ROLLBACK, optional(choice(sequence(transaction_word, optional(transaction_name)), k.WORK))),
		sequence(k.SAVE, transaction_word, transaction_name),
	)
);

// The modules with a body. A procedure and a trigger take the rest of the batch as their body.

export const create_or_alter = rule(() => choice(k.CREATE, k.ALTER, sequence(k.CREATE, k.OR, k.ALTER)));

export const create_procedure = rule(() =>
	sequence(
		create_or_alter,
		choice(k.PROC, k.PROCEDURE),
		qualified_name,
		optional(sequence(t.PROCEDURE_SEMICOLON, t.INTEGER)),
		optional(procedure_parameters),
		optional(sequence(k.WITH, list(module_option, { separator: ',' }))),
		optional(sequence(k.FOR, k.REPLICATION)),
		k.AS,
		module_body,
	)
);
export const procedure_parameters = rule(() =>
	choice(list(parameter, { separator: ',' }), sequence('(', list(parameter, { separator: ',' }), ')'))
);
export const parameter = rule(() =>
	choice(
		sequence(t.VARIABLE, optional(k.AS), k.CURSOR, k.VARYING, parameter_mode),
		sequence(
			t.VARIABLE,
			optional(k.AS),
			data_type,
			optional(nullability),
			optional(sequence('=', argument)),
			optional(parameter_mode),
		),
	)
);
export const nullability = rule(() => choice(k.NULL, sequence(k.NOT, k.NULL)));
export const parameter_mode = rule(() => choice(k.OUT, k.OUTPUT, k.READONLY));
/** ENCRYPTION, RECOMPILE, SCHEMABINDING, NATIVE_COMPILATION, `EXECUTE AS OWNER` and the other options of a module. */
export const module_option = rule(() => choice(name, sequence(execute_word, k.AS, choice(name, t.STRING))));
/** The statements of a module, or `EXTERNAL NAME assembly.class.method` of a CLR module. */
export const module_body = rule(() => choice(statement_list, sequence(k.EXTERNAL, k.NAME, qualified_name)));

export const create_function = rule(() =>
	sequence(
		create_or_alter,
		k.FUNCTION,
		qualified_name,
		'(',
		optional(list(parameter, { separator: ',' })),
		')',
		k.RETURNS,
		choice(
			sequence(
				data_type,
				optional(function_options),
				optional(k.AS),
				choice(block_statement, atomic_block_statement, sequence(k.EXTERNAL, k.NAME, qualified_name)),
			),
			sequence(
				k.TABLE,
				optional(function_options),
				optional(k.AS),
				k.RETURN,
				choice(select_statement, sequence('(', select_statement, ')')),
			),
			sequence(
				k.TABLE,
				table_definition,
				optional(sequence(k.ORDER, '(', option_list, ')')),
				optional(function_options),
				optional(k.AS),
				k.EXTERNAL,
				k.NAME,
				qualified_name,
			),
			sequence(
				t.VARIABLE,
				k.TABLE,
				table_definition,
				optional(function_options),
				optional(k.AS),
				choice(block_statement, sequence(k.EXTERNAL, k.NAME, qualified_name)),
			),
		),
	)
);
export const function_options = rule(() => sequence(k.WITH, list(function_option, { separator: ',' })));
export const function_option = rule(() =>
	choice(
		module_option,
		sequence(k.RETURNS, t.NULL_ON_NULL, k.INPUT),
		sequence(k.CALLED, k.ON, k.NULL, k.INPUT),
		sequence(name, '=', choice(k.ON, k.OFF)),
	)
);

export const create_trigger = rule(() =>
	sequence(
		create_or_alter,
		k.TRIGGER,
		qualified_name,
		k.ON,
		choice(qualified_name, k.DATABASE, sequence(k.ALL, k.SERVER)),
		optional(sequence(k.WITH, list(module_option, { separator: ',' }))),
		choice(k.FOR, k.AFTER, sequence(k.INSTEAD, k.OF)),
		list(trigger_event, { separator: ',' }),
		optional(sequence(k.WITH, k.APPEND)),
		optional(sequence(k.NOT, k.FOR, k.REPLICATION)),
		k.AS,
		module_body,
	)
);
export const trigger_event = rule(() => choice(k.INSERT, k.UPDATE, k.DELETE, name));

export const create_view = rule(() =>
	sequence(
		create_or_alter,
		k.VIEW,
		qualified_name,
		optional(column_list),
		optional(sequence(k.WITH, list(name, { separator: ',' }))),
		k.AS,
		select_statement,
		optional(t.WITH_CHECK_OPTION),
	)
);
