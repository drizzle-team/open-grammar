// Function calls. A function whose name is an identifier or a keyword takes a list of arguments, and a grammar check
// counts them. Only the functions with keywords between their arguments have rules of their own, from the manual pages
// of the cast, string, date and time, full-text, aggregate, window and JSON functions.
import { choice, list, optional, rule, sequence } from '../../../generator/rules.ts';
import {
	bounded_expression,
	expression,
	expression_list,
	interval_unit,
	interval_value,
	operand,
	string_constant,
} from './expressions.ts';
import * as k from './keywords.ts';
import { column_ref, encoding_name, identifier, target_alias } from './names.ts';
import { sort_clause } from './queries.ts';
import * as t from './tokens.ts';

/**
 * The keywords that name a built-in function with a normal list of arguments. `dialects/mysql/src/checks/functions.ts` holds the number
 * of arguments that the servers accept for each.
 */
export const callable_keyword = rule(() =>
	choice(
		k.ASCII,
		k.CHAR,
		k.CHARACTER,
		k.CHARSET,
		k.COALESCE,
		k.COLLATION,
		k.DATABASE,
		k.DATE,
		k.DAY,
		k.DEFAULT,
		k.FORMAT,
		k.GEOMCOLLECTION,
		k.GEOMETRYCOLLECTION,
		k.GROUPING,
		k.HOUR,
		k.IF,
		k.INSERT,
		k.LEFT,
		k.LINESTRING,
		k.LOG,
		k.MICROSECOND,
		k.MINUTE,
		k.MOD,
		k.MONTH,
		k.MULTILINESTRING,
		k.MULTIPOINT,
		k.MULTIPOLYGON,
		k.POINT,
		k.POLYGON,
		k.QUARTER,
		k.REPEAT,
		k.REPLACE,
		k.REVERSE,
		k.RIGHT,
		k.ROW_COUNT,
		k.SCHEMA,
		k.SECOND,
		k.TIME,
		k.TIMESTAMP,
		k.TRUNCATE,
		k.USER,
		k.VALUES,
		k.WEEK,
		k.WEIGHT_STRING,
		k.YEAR,
		k.CURRENT_DATE,
		k.CURRENT_TIME,
		k.CURRENT_TIMESTAMP,
		k.CURRENT_USER,
		k.LOCALTIME,
		k.LOCALTIMESTAMP,
		k.UTC_DATE,
		k.UTC_TIME,
		k.UTC_TIMESTAMP,
		t.ADDDATE,
		t.CURDATE,
		t.CURTIME,
		t.MID,
		t.NOW,
		t.SESSION_USER,
		t.SUBDATE,
		t.SUBSTR,
		t.SUBSTRING,
		t.SYSDATE,
		t.SYSTEM_USER,
		t.TRIM,
		t.DATE_ADD,
		t.DATE_SUB,
		t.INTERVAL_FUNCTION,
	)
);

/** The functions of the current date, time and user, which need no parentheses. */
export const niladic_keyword = rule(() =>
	choice(
		k.CURRENT_DATE,
		k.CURRENT_TIME,
		k.CURRENT_TIMESTAMP,
		k.CURRENT_USER,
		k.LOCALTIME,
		k.LOCALTIMESTAMP,
		k.UTC_DATE,
		k.UTC_TIME,
		k.UTC_TIMESTAMP,
	)
);

/** The name of a function without a syntax of its own: an identifier, or a keyword that a supported version does not know. */
export const function_name = rule(() => choice(t.IDENT, k.new_keyword, callable_keyword));

export const function_call = rule(() =>
	choice(
		sequence(function_name, '(', optional(call_arguments), ')'),
		sequence(identifier, '.', identifier, '(', optional(expression_list), ')'),
		niladic_keyword,
		special_function,
		aggregate_call,
		window_function_call,
	)
);

/**
 * The arguments of a call, and the forms with keywords of SUBSTRING, TRIM and CHAR. A grammar check decides which form
 * each function takes.
 */
export const call_arguments = rule(() =>
	choice(
		function_argument_list,
		sequence(function_argument_list, k.USING, encoding_name),
		sequence(expression, k.FROM, expression, optional(sequence(k.FOR, expression))),
		sequence(choice(k.BOTH, k.LEADING, k.TRAILING), optional(expression), k.FROM, expression),
	)
);

/**
 * An argument. The servers accept an alias after an argument, and a grammar check rejects it for a native function.
 * DATE_ADD and its relatives take an interval value, and WEIGHT_STRING takes `AS CHAR(n)`.
 */
export const function_argument_list = rule(() => list(function_argument, { separator: ',' }));
export const function_argument = rule(() =>
	choice(
		sequence(expression, optional(target_alias)),
		interval_value,
		sequence(expression, k.AS, choice(k.CHAR, k.BINARY), type_length),
	)
);

/** The functions with keywords between their arguments. */
export const special_function = rule(() =>
	choice(
		sequence(t.CAST, '(', expression, k.AS, cast_target, optional(k.ARRAY), ')'),
		sequence(
			t.CAST,
			'(',
			expression,
			k.AT,
			k.TIME,
			k.ZONE,
			optional(k.INTERVAL),
			t.STRING_LITERAL,
			k.AS,
			k.DATETIME,
			optional(fractional_seconds_precision),
			')',
		),
		sequence(k.CONVERT, '(', expression, ',', cast_target, ')'),
		sequence(k.CONVERT, '(', expression, k.USING, encoding_name, ')'),
		sequence(t.EXTRACT, '(', interval_unit, k.FROM, expression, ')'),
		sequence(t.POSITION, '(', bounded_expression, k.IN, expression, ')'),
		sequence(choice(k.TIMESTAMPADD, k.TIMESTAMPDIFF), '(', interval_unit, ',', expression, ',', expression, ')'),
		sequence(k.GET_FORMAT, '(', choice(k.DATE, k.TIME, k.DATETIME, k.TIMESTAMP), ',', expression, ')'),
		sequence(
			k.JSON_VALUE,
			'(',
			expression,
			',',
			string_constant,
			optional(sequence(k.RETURNING, cast_target)),
			optional(json_on_conditions),
			')',
		),
		sequence(
			k.MATCH,
			choice(column_list, sequence('(', column_list, ')')),
			k.AGAINST,
			'(',
			expression,
			optional(search_modifier),
			')',
		),
		sequence(
			t.GROUP_CONCAT,
			'(',
			optional(distinct_word),
			expression_list,
			optional(sort_clause),
			optional(sequence(k.SEPARATOR, string_constant)),
			')',
			optional(over_clause),
		),
	)
);

/** The columns of MATCH. The servers take them also without parentheses. */
export const column_list = rule(() => list(column_ref, { separator: ',' }));

export const search_modifier = rule(() =>
	choice(
		sequence(k.IN, k.NATURAL, k.LANGUAGE, k.MODE, optional(sequence(k.WITH, k.QUERY, k.EXPANSION))),
		sequence(k.IN, k.BOOLEAN, k.MODE),
		sequence(k.WITH, k.QUERY, k.EXPANSION),
	)
);

/** What JSON_VALUE and a column of JSON_TABLE give for an empty value and for an error, in either order. */
export const json_on_conditions = rule(() => list(json_on_condition));
export const json_on_condition = rule(() =>
	sequence(choice(k.ERROR, k.NULL, sequence(k.DEFAULT, operand)), k.ON, choice(k.EMPTY, k.ERROR))
);

export const distinct_word = rule(() => choice(k.DISTINCT, k.DISTINCTROW));

/** The aggregate functions with a normal list of arguments. A grammar check counts them and checks DISTINCT and ALL. */
export const aggregate_name = rule(() =>
	choice(
		t.SUM,
		k.AVG,
		t.MIN,
		t.MAX,
		t.COUNT,
		t.BIT_AND,
		t.BIT_OR,
		t.BIT_XOR,
		t.STD,
		t.STDDEV,
		t.STDDEV_POP,
		t.STDDEV_SAMP,
		t.VARIANCE,
		t.VAR_POP,
		t.VAR_SAMP,
		t.JSON_ARRAYAGG,
		t.JSON_OBJECTAGG,
		t.ST_COLLECT,
	)
);

/** A grammar check decides which function takes `*`, DISTINCT, ALL and the null clause, and counts the arguments. */
export const aggregate_call = rule(() =>
	sequence(
		aggregate_name,
		'(',
		choice(
			sequence(optional(k.ALL), '*'),
			sequence(list(aggregate_argument, { separator: ',' }), optional(null_clause)),
			sequence(distinct_word, list(aggregate_argument, { separator: ',' })),
		),
		')',
		optional(over_clause),
	)
);

/** ALL before an argument changes nothing. */
export const aggregate_argument = rule(() => sequence(optional(k.ALL), expression));

/** `NULL ON NULL` or `ABSENT ON NULL` of JSON_ARRAYAGG in 9.x. A grammar check rejects ABSENT, as the servers do. */
export const null_clause = rule(() => sequence(choice(k.NULL, k.ABSENT), k.ON, k.NULL));

export const window_function_name = rule(() =>
	choice(
		k.CUME_DIST,
		k.DENSE_RANK,
		k.FIRST_VALUE,
		k.LAG,
		k.LAST_VALUE,
		k.LEAD,
		k.NTILE,
		k.PERCENT_RANK,
		k.RANK,
		k.ROW_NUMBER,
	)
);

/**
 * A window function needs OVER. RESPECT NULLS or IGNORE NULLS can follow its arguments, and a grammar check counts the
 * arguments and decides which function takes them. NTH_VALUE also takes FROM FIRST or FROM LAST, which needs its own
 * rule: after the arguments of another function, FROM starts the FROM clause.
 */
export const window_function_call = rule(() =>
	choice(
		sequence(window_function_name, '(', optional(expression_list), ')', optional(null_treatment), over_clause),
		sequence(
			k.NTH_VALUE,
			'(',
			expression_list,
			')',
			optional(sequence(k.FROM, choice(k.FIRST, k.LAST))),
			optional(null_treatment),
			over_clause,
		),
	)
);
export const null_treatment = rule(() => sequence(choice(k.RESPECT, k.IGNORE), k.NULLS));

export const over_clause = rule(() => sequence(k.OVER, choice(identifier, sequence('(', window_specification, ')'))));

/** The body of `OVER (...)` and of a named window. */
export const window_specification = rule(() =>
	sequence(
		optional(identifier),
		optional(sequence(k.PARTITION, k.BY, expression_list)),
		optional(sort_clause),
		optional(frame_clause),
	)
);

/** ROWS or RANGE with one bound or BETWEEN two, and an exclusion, which the servers reject as not supported. */
export const frame_clause = rule(() =>
	sequence(
		choice(k.ROWS, k.RANGE),
		choice(frame_bound, sequence(k.BETWEEN, frame_bound, k.AND, frame_bound)),
		optional(sequence(k.EXCLUDE, frame_exclusion)),
	)
);

/** One bound of a frame. A grammar check decides which bound can start and which can end a frame. */
export const frame_bound = rule(() =>
	choice(
		sequence(k.UNBOUNDED, choice(k.PRECEDING, k.FOLLOWING)),
		sequence(k.CURRENT, k.ROW),
		sequence(frame_offset, choice(k.PRECEDING, k.FOLLOWING)),
	)
);
export const frame_offset = rule(() =>
	choice(t.NUM, t.DECIMAL_NUMBER, t.FLOAT_NUMBER, t.PARAM_MARKER, sequence(k.INTERVAL, expression, interval_unit))
);
export const frame_exclusion = rule(() =>
	choice(sequence(k.CURRENT, k.ROW), k.GROUP, k.TIES, sequence(k.NO, k.OTHERS))
);

/** The types of CAST, CONVERT and JSON_VALUE ... RETURNING. */
export const cast_target = rule(() =>
	choice(
		sequence(choice(k.BINARY, k.NCHAR, sequence(k.NATIONAL, k.CHAR)), optional(type_length)),
		sequence(choice(k.CHAR, k.CHARACTER), optional(type_length), optional(charset_option)),
		sequence(choice(k.DATETIME, k.TIME), optional(fractional_seconds_precision)),
		sequence(choice(k.DECIMAL, k.DEC), optional(decimal_size)),
		sequence(k.FLOAT, optional(type_length)),
		sequence(choice(k.SIGNED, k.UNSIGNED), optional(choice(k.INT, k.INTEGER))),
		sequence(k.DOUBLE, optional(k.PRECISION)),
		choice(k.DATE, k.FLOAT4, k.FLOAT8, k.REAL, k.JSON, k.YEAR),
		choice(
			k.POINT,
			k.LINESTRING,
			k.POLYGON,
			k.MULTIPOINT,
			k.MULTILINESTRING,
			k.MULTIPOLYGON,
			k.GEOMETRYCOLLECTION,
			k.GEOMCOLLECTION,
		),
	)
);

export const type_length = rule(() => sequence('(', t.NUM, ')'));
export const decimal_size = rule(() => choice(type_length, sequence('(', t.NUM, ',', t.NUM, ')')));
export const fractional_seconds_precision = rule(() => sequence('(', t.NUM, ')'));

/** The character set of a string type, with BINARY before or after it, as the manual page "String Data Type Syntax" gives it. */
export const charset_option = rule(() =>
	choice(sequence(encoding, optional(k.BINARY)), sequence(k.BINARY, optional(encoding)), k.BYTE)
);
/** `CHAR SET` is a synonym of `CHARACTER SET`, as the servers accept it. */
export const encoding = rule(() =>
	choice(
		sequence(choice(k.CHARACTER, k.CHAR), k.SET, encoding_name),
		sequence(k.CHARSET, encoding_name),
		k.ASCII,
		k.UNICODE,
	)
);
