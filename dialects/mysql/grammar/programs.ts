// Stored programs: procedures, functions, triggers, events and libraries, and the language of their bodies, from the
// manual pages of CREATE PROCEDURE and FUNCTION, CREATE FUNCTION for loadable functions, CREATE TRIGGER, CREATE EVENT,
// CREATE LIBRARY, their ALTER and DROP pages, "Compound Statements" and "JavaScript Stored Programs".
import {
	bindsLike,
	choice,
	continueRule,
	left,
	list,
	optional,
	precedenceName,
	rule,
	sequence,
} from '../../../generator/rules.ts';
import { definer_clause } from './accounts.ts';
import { expression, interval_unit, not_keyword, string_constant } from './expressions.ts';
import * as k from './keywords.ts';
import { encoding_name, identifier, name_list, qualified_name } from './names.ts';
import { select_statement } from './queries.ts';
import { statement } from './statements.ts';
import * as t from './tokens.ts';

export const program_statements = continueRule(statement, () =>
	choice(
		create_procedure,
		create_function,
		create_trigger,
		create_event,
		create_library,
		alter_routine,
		alter_event,
		alter_library,
		drop_program,
		signal_statement,
		resignal_statement,
		get_diagnostics_statement,
	));

/**
 * Gives the end of a data type a weaker binding than its parentheses and attributes, so that a body after the type of
 * a function cannot start there with `(` or with a label that has the name of an attribute.
 */
export const TYPE_END = precedenceName('TYPE_END');
export const programPrecedence = [left(TYPE_END), left(k.ASCII, k.BYTE, k.CHARSET, k.SIGNED, k.UNICODE)];

export const if_not_exists = rule(() => sequence(k.IF, not_keyword, k.EXISTS));
export const if_exists = rule(() => sequence(k.IF, k.EXISTS));

export const create_procedure = rule(() =>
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
	)
);

/**
 * A stored function, or a function of a shared library, which has no parentheses after its name. A grammar check
 * rejects DEFINER and a qualified name for a function of a library.
 */
export const create_function = rule(() =>
	choice(
		sequence(k.CREATE, optional(definer_clause), k.FUNCTION, optional(if_not_exists), qualified_name, function_rest),
		sequence(k.CREATE, k.AGGREGATE, k.FUNCTION, optional(if_not_exists), qualified_name, loadable_function_rest),
	)
);
export const function_rest = rule(() =>
	choice(sequence(function_parameters, k.RETURNS, parameter_type, routine_tail), loadable_function_rest)
);
export const function_parameters = rule(() => sequence('(', optional(function_parameter_list), ')'));
export const loadable_function_rest = rule(() =>
	sequence(k.RETURNS, choice(k.STRING, k.INTEGER, k.REAL, k.DECIMAL), k.SONAME, string_constant)
);

/** The characteristics and the body. A body can start with a label that has the name of a characteristic. */
export const routine_tail = rule(() => choice(routine_body, sequence(routine_characteristic_list, routine_body)));

export const procedure_parameter_list = rule(() => list(procedure_parameter, { separator: ',' }));
export const function_parameter_list = rule(() => list(function_parameter, { separator: ',' }));
export const routine_characteristic_list = rule(() => list(routine_characteristic));
export const procedure_parameter = rule(() =>
	sequence(optional(choice(k.IN, k.OUT, k.INOUT)), identifier, parameter_type)
);
export const function_parameter = rule(() => sequence(identifier, parameter_type));

export const routine_characteristic = rule(() =>
	choice(
		sequence(k.COMMENT, string_constant),
		sequence(k.LANGUAGE, choice(k.SQL, identifier)),
		sequence(optional(not_keyword), k.DETERMINISTIC),
		sequence(k.CONTAINS, k.SQL),
		sequence(k.NO, k.SQL),
		sequence(k.READS, k.SQL, k.DATA),
		sequence(k.MODIFIES, k.SQL, k.DATA),
		sequence(k.SQL, k.SECURITY, choice(k.DEFINER, k.INVOKER)),
		sequence(k.USING, '(', optional(list(library_reference, { separator: ',' })), ')'),
	)
);

/** A library of a JavaScript routine, with an optional alias. */
export const library_reference = rule(() => sequence(qualified_name, optional(sequence(optional(k.AS), identifier))));

/** A statement of SQL, or `AS` and the text of a program in another language. */
export const routine_body = rule(() => choice(program_statement, sequence(k.AS, program_text)));
/** The text of a program, or the bytes of a library of WebAssembly as a hexadecimal or binary string. */
export const program_text = rule(() =>
	choice(
		t.DOLLAR_QUOTED_STRING,
		string_constant,
		sequence(optional(t.CHARSET_INTRODUCER), choice(t.HEX_NUMBER, t.BIN_NUMBER)),
	)
);

/**
 * The data type of a parameter, a return value or a local variable: a type name, its numbers or values in
 * parentheses and its attributes. A grammar check decides which type takes which part.
 */
export const parameter_type = rule(() =>
	choice(
		bindsLike(TYPE_END, type_name),
		bindsLike(TYPE_END, sequence(type_name, type_arguments)),
		bindsLike(TYPE_END, sequence(type_name, type_attribute_list)),
		bindsLike(TYPE_END, sequence(type_name, type_arguments, type_attribute_list)),
	)
);
export const type_attribute_list = rule(() => list(type_attribute));

export const type_name = rule(() =>
	choice(
		k.TINYINT,
		k.SMALLINT,
		k.MEDIUMINT,
		k.INT,
		k.INTEGER,
		k.BIGINT,
		k.INT1,
		k.INT2,
		k.INT3,
		k.INT4,
		k.INT8,
		k.MIDDLEINT,
		k.BIT,
		k.BOOL,
		k.BOOLEAN,
		k.SERIAL,
		k.DECIMAL,
		k.DEC,
		k.NUMERIC,
		k.FIXED,
		k.FLOAT,
		k.FLOAT4,
		k.FLOAT8,
		k.DOUBLE,
		sequence(k.DOUBLE, k.PRECISION),
		k.REAL,
		k.DATE,
		k.TIME,
		k.DATETIME,
		k.TIMESTAMP,
		k.YEAR,
		k.CHAR,
		k.CHARACTER,
		k.NCHAR,
		sequence(k.NATIONAL, choice(k.CHAR, k.CHARACTER)),
		k.VARCHAR,
		k.NVARCHAR,
		sequence(choice(k.CHAR, k.CHARACTER, k.NCHAR, sequence(k.NATIONAL, choice(k.CHAR, k.CHARACTER))), k.VARYING),
		sequence(k.NATIONAL, k.VARCHAR),
		sequence(k.NCHAR, k.VARCHAR),
		k.BINARY,
		k.VARBINARY,
		k.TINYBLOB,
		k.BLOB,
		k.MEDIUMBLOB,
		k.LONGBLOB,
		k.TINYTEXT,
		k.TEXT,
		k.MEDIUMTEXT,
		k.LONGTEXT,
		k.LONG,
		sequence(k.LONG, choice(k.VARCHAR, k.VARBINARY)),
		k.ENUM,
		k.SET,
		k.JSON,
		k.VECTOR,
		k.GEOMETRY,
		k.POINT,
		k.LINESTRING,
		k.POLYGON,
		k.MULTIPOINT,
		k.MULTILINESTRING,
		k.MULTIPOLYGON,
		k.GEOMETRYCOLLECTION,
		k.GEOMCOLLECTION,
	)
);

export const type_arguments = rule(() => sequence('(', list(choice(t.NUM, string_constant), { separator: ',' }), ')'));

export const type_attribute = rule(() =>
	choice(
		k.SIGNED,
		k.UNSIGNED,
		k.ZEROFILL,
		k.BINARY,
		k.ASCII,
		k.UNICODE,
		k.BYTE,
		sequence(choice(sequence(k.CHARACTER, k.SET), sequence(k.CHAR, k.SET), k.CHARSET), encoding_name),
		sequence(k.COLLATE, encoding_name),
	)
);

export const create_trigger = rule(() =>
	sequence(
		k.CREATE,
		optional(definer_clause),
		k.TRIGGER,
		optional(if_not_exists),
		qualified_name,
		choice(k.BEFORE, k.AFTER),
		choice(k.INSERT, k.UPDATE, k.DELETE),
		k.ON,
		qualified_name,
		k.FOR,
		k.EACH,
		k.ROW,
		choice(program_statement, sequence(choice(k.FOLLOWS, k.PRECEDES), identifier, program_statement)),
	)
);

export const create_event = rule(() =>
	sequence(
		k.CREATE,
		optional(definer_clause),
		k.EVENT,
		optional(if_not_exists),
		qualified_name,
		k.ON,
		k.SCHEDULE,
		event_schedule,
		optional(event_completion),
		optional(event_status),
		optional(sequence(k.COMMENT, string_constant)),
		k.DO,
		program_statement,
	)
);

export const alter_event = rule(() =>
	sequence(
		k.ALTER,
		optional(definer_clause),
		k.EVENT,
		qualified_name,
		optional(choice(sequence(k.ON, k.SCHEDULE, event_schedule, optional(event_completion)), event_completion)),
		optional(sequence(k.RENAME, k.TO, qualified_name)),
		optional(event_status),
		optional(sequence(k.COMMENT, string_constant)),
		optional(sequence(k.DO, program_statement)),
	)
);

/** `AT time` or `EVERY n unit` with an optional start and end. A time can add intervals to a timestamp. */
export const event_schedule = rule(() =>
	choice(
		sequence(k.AT, expression),
		sequence(
			k.EVERY,
			expression,
			interval_unit,
			optional(sequence(k.STARTS, expression)),
			optional(sequence(k.ENDS, expression)),
		),
	)
);
export const event_completion = rule(() => sequence(k.ON, k.COMPLETION, optional(not_keyword), k.PRESERVE));
export const event_status = rule(() =>
	choice(k.ENABLE, k.DISABLE, sequence(k.DISABLE, k.ON, choice(k.REPLICA, k.SLAVE)))
);

/** LANGUAGE and COMMENT come in any order and can repeat. A grammar check requires LANGUAGE. */
export const create_library = rule(() =>
	sequence(
		k.CREATE,
		k.LIBRARY,
		optional(if_not_exists),
		qualified_name,
		optional(list(library_option)),
		k.AS,
		program_text,
	)
);
export const library_option = rule(() =>
	choice(sequence(k.LANGUAGE, identifier), sequence(k.COMMENT, string_constant))
);
export const alter_library = rule(() => sequence(k.ALTER, k.LIBRARY, qualified_name, k.COMMENT, string_constant));

export const alter_routine = rule(() =>
	sequence(k.ALTER, choice(k.PROCEDURE, k.FUNCTION), qualified_name, optional(routine_characteristic_list))
);

/** DROP of a routine, a loadable function, a trigger, an event or a library. */
export const drop_program = rule(() =>
	sequence(k.DROP, choice(k.PROCEDURE, k.FUNCTION, k.TRIGGER, k.EVENT, k.LIBRARY), optional(if_exists), qualified_name)
);

// The body language.

/** A statement of a program body: a statement, a compound statement, or one of the statements that only a body has. */
export const program_statement = rule(() =>
	choice(
		statement,
		block,
		if_statement,
		case_statement,
		loop_statement,
		while_statement,
		repeat_statement,
		sequence(choice(k.LEAVE, k.ITERATE), identifier),
		return_statement,
		sequence(choice(k.OPEN, k.CLOSE), identifier),
		fetch_statement,
	)
);

export const return_statement = rule(() => sequence(k.RETURN, expression));

/** Each statement of a list ends with `;`. An item is a rule of its own, so that the list is one flat node. */
export const program_statement_list = rule(() => list(terminated_statement));
export const terminated_statement = rule(() => sequence(program_statement, ';'));

/** The declarations stand at the start of a block. */
export const declaration_list = rule(() => list(terminated_declaration));
export const terminated_declaration = rule(() => sequence(declaration, ';'));

export const begin_label = rule(() => sequence(identifier, ':'));

/** An end label needs a begin label. */
export const block = rule(() =>
	choice(sequence(k.BEGIN, block_content), sequence(begin_label, k.BEGIN, block_content, optional(identifier)))
);

/** The parts of a block up to END, each part with or without content, so that END needs no reduction before it. */
export const block_content = rule(() =>
	choice(
		k.END,
		sequence(declaration_list, k.END),
		sequence(program_statement_list, k.END),
		sequence(declaration_list, program_statement_list, k.END),
	)
);

export const loop_statement = rule(() =>
	choice(
		sequence(k.LOOP, program_statement_list, k.END, k.LOOP),
		sequence(begin_label, k.LOOP, program_statement_list, k.END, k.LOOP, optional(identifier)),
	)
);

export const while_statement = rule(() =>
	choice(
		sequence(k.WHILE, expression, k.DO, program_statement_list, k.END, k.WHILE),
		sequence(begin_label, k.WHILE, expression, k.DO, program_statement_list, k.END, k.WHILE, optional(identifier)),
	)
);

export const repeat_statement = rule(() =>
	choice(
		sequence(k.REPEAT, program_statement_list, k.UNTIL, expression, k.END, k.REPEAT),
		sequence(begin_label, k.REPEAT, program_statement_list, k.UNTIL, expression, k.END, k.REPEAT, optional(identifier)),
	)
);

/** The branches nest to the right, so that END after a list needs no reduction before it. */
export const if_statement = rule(() => sequence(k.IF, expression, k.THEN, if_branches));
export const if_branches = rule(() =>
	choice(
		sequence(program_statement_list, k.END, k.IF),
		sequence(program_statement_list, k.ELSE, program_statement_list, k.END, k.IF),
		sequence(program_statement_list, k.ELSEIF, expression, k.THEN, if_branches),
	)
);

export const case_statement = rule(() => sequence(k.CASE, optional(expression), case_branches));
export const case_branches = rule(() =>
	choice(
		sequence(k.WHEN, expression, k.THEN, program_statement_list, k.END, k.CASE),
		sequence(k.WHEN, expression, k.THEN, program_statement_list, k.ELSE, program_statement_list, k.END, k.CASE),
		sequence(k.WHEN, expression, k.THEN, program_statement_list, case_branches),
	)
);

export const declaration = rule(() =>
	choice(
		sequence(k.DECLARE, name_list, parameter_type, optional(sequence(k.DEFAULT, expression))),
		sequence(k.DECLARE, identifier, k.CONDITION, k.FOR, condition_value),
		sequence(k.DECLARE, identifier, k.CURSOR, k.FOR, select_statement),
		sequence(
			k.DECLARE,
			choice(k.CONTINUE, k.EXIT),
			k.HANDLER,
			k.FOR,
			list(handler_condition, { separator: ',' }),
			program_statement,
		),
	)
);

/** An error number, or SQLSTATE and its value. */
export const condition_value = rule(() => choice(t.NUM, sequence(k.SQLSTATE, optional(k.VALUE), string_constant)));
export const handler_condition = rule(() =>
	choice(condition_value, identifier, k.SQLWARNING, sequence(not_keyword, k.FOUND), k.SQLEXCEPTION)
);

/** NEXT can name a cursor, so FETCH and the cursor need no reduction between them. */
export const fetch_statement = rule(() =>
	choice(sequence(k.FETCH, identifier, fetch_into), sequence(k.FETCH, optional(k.NEXT), k.FROM, identifier, fetch_into))
);
export const fetch_into = rule(() => sequence(k.INTO, list(identifier, { separator: ',' })));

export const signal_statement = rule(() => sequence(k.SIGNAL, signal_condition, optional(signal_information)));
export const resignal_statement = rule(() =>
	sequence(k.RESIGNAL, optional(signal_condition), optional(signal_information))
);
export const signal_condition = rule(() =>
	choice(sequence(k.SQLSTATE, optional(k.VALUE), string_constant), identifier)
);
export const signal_information = rule(() =>
	sequence(k.SET, list(sequence(condition_item_name, '=', simple_value), { separator: ',' }))
);

/** A literal, a variable, or a column of the row of a trigger such as NEW.a. */
export const simple_value = rule(() =>
	choice(
		string_constant,
		t.NUM,
		t.DECIMAL_NUMBER,
		t.FLOAT_NUMBER,
		t.HEX_NUMBER,
		t.BIN_NUMBER,
		k.NULL,
		identifier,
		sequence(identifier, '.', identifier),
		t.USER_VARIABLE,
		sequence(t.AT_AT, identifier),
	)
);

export const condition_item_name = rule(() =>
	choice(
		k.CLASS_ORIGIN,
		k.SUBCLASS_ORIGIN,
		k.MESSAGE_TEXT,
		k.MYSQL_ERRNO,
		k.CONSTRAINT_CATALOG,
		k.CONSTRAINT_SCHEMA,
		k.CONSTRAINT_NAME,
		k.CATALOG_NAME,
		k.SCHEMA_NAME,
		k.TABLE_NAME,
		k.COLUMN_NAME,
		k.CURSOR_NAME,
	)
);

export const get_diagnostics_statement = rule(() =>
	sequence(
		k.GET,
		optional(choice(k.CURRENT, k.STACKED)),
		k.DIAGNOSTICS,
		choice(
			list(statement_diagnostics_item, { separator: ',' }),
			sequence(k.CONDITION, simple_value, list(condition_diagnostics_item, { separator: ',' })),
		),
	)
);
export const statement_diagnostics_item = rule(() => sequence(diagnostics_target, '=', choice(k.NUMBER, k.ROW_COUNT)));
export const condition_diagnostics_item = rule(() =>
	sequence(diagnostics_target, '=', choice(condition_item_name, k.RETURNED_SQLSTATE))
);
export const diagnostics_target = rule(() => choice(identifier, t.USER_VARIABLE));
