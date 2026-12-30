import type { HighlightRules } from '../../../shared/highlight.ts';

/**
 * The rule names of the MySQL CST that decide the class of a token. A keyword that some version does not reserve is a
 * name under `identifier`, through `non_reserved_keyword` and `alias_keyword`. The name before `(` of a call is a
 * function, also a keyword such as LEFT or COUNT, but CAST, CONVERT, EXTRACT, POSITION and MATCH are keywords of the
 * syntax, as in Postgres. The names of data types are types, and the formatter changes their case as the case of a keyword.
 */
export const highlightRules: HighlightRules = {
	nameRules: new Set(['identifier', 'non_reserved_keyword', 'alias_keyword']),
	// A character set introducer such as _utf8mb4, the character set binary, the user names SQL_BUFFER_RESULT and
	// SQL_NO_CACHE and the system variable sql_buffer_result are names.
	nameTokens: {
		special_function: new Set(['GROUP_CONCAT', 'TIMESTAMPADD', 'TIMESTAMPDIFF', 'GET_FORMAT', 'JSON_VALUE']),
		window_function_call: new Set(['NTH_VALUE']),
		current_time_value: new Set(['CURRENT_TIMESTAMP', 'LOCALTIME', 'LOCALTIMESTAMP', 'NOW']),
		encoding_name: new Set(['BINARY']),
		option_value: new Set(['BINARY']),
		string_constant: new Set(['CHARSET_INTRODUCER']),
		constant_optional_CHARSET_INTRODUCER: new Set(['CHARSET_INTRODUCER']),
		program_text_optional_CHARSET_INTRODUCER: new Set(['CHARSET_INTRODUCER']),
		account_name: new Set(['SQL_BUFFER_RESULT', 'SQL_NO_CACHE']),
		variable_name: new Set(['SQL_BUFFER_RESULT']),
	},
	// The size, the character set and the attributes of a type are no part of it.
	typeRules: new Set(['data_type', 'cast_target', 'type_name']),
	typeArgumentRules: new Set([
		'type_size',
		'decimal_pair',
		'number_size',
		'type_length',
		'decimal_size',
		'fractional_seconds_precision',
		'type_arguments',
		'charset_option',
		'number_attribute_list',
		'type_attribute_list',
	]),
	// NULL, TRUE and FALSE are values in an expression too, as in `IS NULL`.
	literalRules: new Set(['constant', 'expression']),
	literalClasses: { NULL: 'null', TRUE: 'boolean', FALSE: 'boolean' },
	// CURRENT_DATE and the other functions without parentheses.
	functionNameRule: 'niladic_keyword',
	callRules: {
		rules: new Set([
			'function_call',
			'aggregate_call',
			'window_function_call',
			'special_function',
			'current_time_value',
			'duality_object',
		]),
		opening: '(',
		names: new Set(['function_name', 'aggregate_name', 'window_function_name', 'identifier']),
	},
};
