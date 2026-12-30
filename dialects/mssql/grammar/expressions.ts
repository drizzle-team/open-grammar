// Expressions. `expression` is a scalar value and takes every scalar operator; `condition` is a search condition, with
// the predicates, NOT, AND and OR. SQL Server keeps the two apart: a comparison is no value, so `SELECT a = 1` gives the
// alias a. The precedence levels follow the page "Operator precedence" of the docs and the answers of the server in
// tests/mssql/conformance/structure.json: `<<` and `>>` are on the level of `+`, where the server puts them.
import {
	bindsLike,
	choice,
	left,
	list,
	optional,
	precedenceName,
	right,
	rule,
	sequence,
} from '../../../generator/rules.ts';
import * as k from './keywords.ts';
import { name, qualified_name } from './names.ts';
import { select_with_parens, sort_clause, window_specification } from './queries.ts';
import { STATEMENT_END } from './statements.ts';
import * as t from './tokens.ts';
import { data_type } from './types.ts';

/** Gives the prefix minus, plus and `~` their binding. */
export const UNARY_OPERATOR = precedenceName('UNARY_OPERATOR');

/** The levels from the weakest to the strongest binding. */
export const expressionPrecedence = [
	left(k.OR),
	left(k.AND),
	right(k.NOT),
	left(t.AT_TIME_ZONE),
	left('+', '-', t.AMPERSAND, t.VERTICAL_LINE, '^', t.LEFT_SHIFT, t.RIGHT_SHIFT, t.CONCAT),
	left('*', '/', '%'),
	right(UNARY_OPERATOR),
];

export const expression = rule(() =>
	choice(
		collated_operand,
		sequence(expression, '+', expression),
		sequence(expression, '-', expression),
		sequence(expression, '*', expression),
		sequence(expression, '/', expression),
		sequence(expression, '%', expression),
		sequence(expression, t.AMPERSAND, expression),
		sequence(expression, t.VERTICAL_LINE, expression),
		sequence(expression, '^', expression),
		sequence(expression, t.LEFT_SHIFT, expression),
		sequence(expression, t.RIGHT_SHIFT, expression),
		sequence(expression, t.CONCAT, expression),
		bindsLike(UNARY_OPERATOR, sequence('-', expression)),
		bindsLike(UNARY_OPERATOR, sequence('+', expression)),
		bindsLike(UNARY_OPERATOR, sequence(t.TILDE, expression)),
		sequence(expression, t.AT_TIME_ZONE, collated_operand),
	)
);

/** COLLATE binds to the operand before it, and one operand takes one COLLATE. */
export const collated_operand = rule(() =>
	choice(bindsLike(STATEMENT_END, operand), sequence(operand, k.COLLATE, name))
);

export const operand = rule(() =>
	choice(
		constant,
		t.VARIABLE,
		qualified_name,
		sequence(qualified_name, '.', t.PSEUDO_COLUMN),
		t.PSEUDO_COLUMN,
		sequence('(', expression, ')'),
		select_with_parens,
		function_call,
		special_function,
		case_expression,
		member_access,
		static_member,
		k.IDENTITYCOL,
		k.ROWGUIDCOL,
		sequence(qualified_name, '.', choice(k.IDENTITYCOL, k.ROWGUIDCOL)),
		sequence(qualified_name, '.', t.DOLLAR_PARTITION, '.', name, '(', expression, ')'),
		odbc_escape,
	)
);

/** A property or a method of a value that is no name, such as `@x.value('.', 'int')`. A method of a column is a call of a qualified name. */
export const member_access = rule(() =>
	sequence(member_target, '.', name, optional(sequence('(', optional(argument_list), ')')))
);
export const member_target = rule(() =>
	choice(
		t.VARIABLE,
		sequence('(', expression, ')'),
		select_with_parens,
		function_call,
		cast_function,
		member_access,
		static_member,
	)
);

/** A static property or method of a type, such as `geography::Point(1, 2, 4326)`. */
export const static_member = rule(() =>
	sequence(data_type_name, t.DOUBLE_COLON, name, optional(sequence('(', optional(argument_list), ')')))
);

/** The name before `::` of a static method or property of a type, such as `geography::Point`. */
export const data_type_name = rule(() => qualified_name);

export const constant = rule(() => choice(t.INTEGER, t.NUMBER, t.STRING, t.BINARY, t.MONEY, k.NULL));

/** `f(args)`, with OVER or WITHIN GROUP after it. A grammar check takes `*` only in COUNT and COUNT_BIG. */
export const function_call = rule(() =>
	choice(
		sequence(
			function_name,
			'(',
			optional(function_arguments),
			')',
			optional(within_group_clause),
			optional(nulls_treatment),
			optional(over_clause),
		),
	)
);
export const function_name = rule(() => choice(qualified_name, k.LEFT, k.RIGHT));
export const function_arguments = rule(() =>
	choice(
		'*',
		sequence(choice(k.ALL, k.DISTINCT), argument_list),
		function_argument_list,
		sequence(function_argument_list, sort_clause),
		sequence(function_argument_list, optional(sort_clause), json_null_clause, optional(json_returning)),
		sequence(function_argument_list, optional(sort_clause), json_returning),
		sequence(function_argument_list, k.WITH, name, name),
	)
);
export const function_argument_list = rule(() => list(function_argument, { separator: ',' }));
/**
 * An argument of a call: a value, DEFAULT, a named argument such as `SOURCE = 'text'` of AI_GENERATE_CHUNKS, or
 * `text USE MODEL m` of AI_GENERATE_EMBEDDINGS.
 */
export const function_argument = rule(() =>
	choice(
		argument,
		sequence(choice(name, k.TABLE, k.COLUMN), '=', expression),
		sequence(choice(name, k.TABLE, k.COLUMN), '=', expression, k.AS, name),
		sequence(expression, k.USE, k.MODEL, qualified_name, optional(sequence(k.PARAMETERS, expression))),
	)
);
/** The arguments of a call. DEFAULT stands for the default of a parameter of a function. */
export const argument = rule(() => choice(expression, k.DEFAULT));
export const argument_list = rule(() => list(argument, { separator: ',' }));

/** WITHIN GROUP (ORDER BY ...) of an ordered aggregate, and WITHIN GROUP (GRAPH PATH) of SHORTEST_PATH. */
export const within_group_clause = rule(() =>
	sequence(t.WITHIN_GROUP, '(', choice(sort_clause, sequence(name, name)), ')')
);
/** IGNORE NULLS or RESPECT NULLS of FIRST_VALUE, LAST_VALUE, LAG and LEAD. */
export const nulls_treatment = rule(() => t.NULLS_TREATMENT);
export const over_clause = rule(() => sequence(k.OVER, choice(sequence('(', window_specification, ')'), name)));

/** The calls whose arguments have keywords, and the values that look like names. */
export const special_function = rule(() =>
	choice(
		cast_function,
		sequence(
			choice(k.PARSE, k.TRY_PARSE),
			'(',
			expression,
			k.AS,
			data_type,
			optional(sequence(k.USING, expression)),
			')',
		),
		sequence(k.IIF, '(', condition, ',', expression, ',', expression, ')'),
		sequence(k.COALESCE, '(', expression_list, ')'),
		sequence(k.NULLIF, '(', expression, ',', expression, ')'),
		sequence(k.TRIM, '(', choice(k.LEADING, k.TRAILING, k.BOTH), optional(expression), k.FROM, expression, ')'),
		sequence(k.TRIM, '(', expression, k.FROM, expression, ')'),
		sequence(k.TRIM, '(', expression, ')'),
		sequence(t.NEXT_VALUE_FOR, qualified_name, optional(over_clause)),
		sequence(t.DOLLAR_PARTITION, '.', qualified_name, '(', expression, ')'),
		sequence(k.JSON_OBJECT, '(', optional(json_pair_list), optional(json_null_clause), optional(json_returning), ')'),
		sequence(k.JSON_OBJECTAGG, '(', json_pair, optional(json_null_clause), ')', optional(over_clause)),
		sequence(k.JSON_ARRAY, '(', optional(expression_list), optional(json_null_clause), optional(json_returning), ')'),
		k.CURRENT_TIMESTAMP,
		k.CURRENT_USER,
		k.SESSION_USER,
		k.SYSTEM_USER,
		k.USER,
		k.CURRENT_DATE,
		sequence(k.IDENTITY, '(', data_type, optional(sequence(',', expression, ',', expression)), ')'),
	)
);

/** CAST and CONVERT, whose value can have a method, as `CAST(x AS xml).value('.', 'int')`. */
export const cast_function = rule(() =>
	choice(
		sequence(choice(k.CAST, k.TRY_CAST), '(', expression, k.AS, data_type, ')'),
		sequence(
			choice(k.CONVERT, k.TRY_CONVERT),
			'(',
			data_type,
			',',
			expression,
			optional(sequence(',', expression)),
			')',
		),
	)
);

/** A key and a value of JSON_OBJECT. The lexer makes a LABEL of a name directly before `:`. */
export const json_pair = rule(() => choice(sequence(expression, ':', expression), sequence(t.LABEL, expression)));
export const json_pair_list = rule(() => list(json_pair, { separator: ',' }));
export const json_null_clause = rule(() => choice(t.NULL_ON_NULL, t.ABSENT_ON_NULL));
export const json_returning = rule(() => sequence(k.RETURNING, data_type));

/** The columns of CONTAINS and FREETEXT: one column, a list in brackets, `*`, or PROPERTY(column, 'name'). */
export const contains_columns = rule(() =>
	choice(
		contains_column,
		sequence('(', list(contains_column, { separator: ',' }), ')'),
		sequence(k.PROPERTY, '(', qualified_name, ',', t.STRING, ')'),
	)
);
export const contains_column = rule(() =>
	choice(
		qualified_name,
		'*',
		sequence(qualified_name, '.', '*'),
		t.PSEUDO_COLUMN,
		sequence(qualified_name, '.', t.PSEUDO_COLUMN),
	)
);

/** `{fn f()}`, `{d '2020-01-01'}`, `{t ...}`, `{ts ...}` and `{guid ...}`, the escapes of ODBC. */
export const odbc_escape = rule(() =>
	choice(
		sequence(t.LEFT_BRACE, name, function_call, t.RIGHT_BRACE),
		sequence(t.LEFT_BRACE, name, t.STRING, t.RIGHT_BRACE),
	)
);

export const case_expression = rule(() =>
	choice(
		sequence(k.CASE, expression, list(simple_when), optional(sequence(k.ELSE, expression)), k.END),
		sequence(k.CASE, list(searched_when), optional(sequence(k.ELSE, expression)), k.END),
	)
);
export const simple_when = rule(() => sequence(k.WHEN, expression, k.THEN, expression));
export const searched_when = rule(() => sequence(k.WHEN, condition, k.THEN, expression));

export const expression_list = rule(() => list(expression, { separator: ',' }));

/** The comparisons. `! =`, `< >`, `< =` and `> =` with white space are comparisons too, as the server reads them. */
export const comparison_operator = rule(() =>
	choice(
		'=',
		'<>',
		t.NOT_EQUALS,
		'<',
		'>',
		'<=',
		'>=',
		t.NOT_LESS,
		t.NOT_GREATER,
		sequence(t.BANG, choice('=', '<', '>')),
		sequence('<', '>'),
		sequence('<', '='),
		sequence('>', '='),
	)
);

export const condition = rule(() =>
	choice(
		predicate,
		sequence(condition, k.OR, condition),
		sequence(condition, k.AND, condition),
		sequence(k.NOT, condition),
		sequence('(', condition, ')'),
	)
);

export const predicate = rule(() =>
	choice(
		sequence(expression, comparison_operator, expression),
		sequence(expression, comparison_operator, choice(k.ALL, k.ANY, k.SOME), select_with_parens),
		sequence(expression, optional(k.NOT), k.BETWEEN, expression, k.AND, expression),
		sequence(
			expression,
			optional(k.NOT),
			k.LIKE,
			expression,
			optional(choice(sequence(k.ESCAPE, expression), sequence(t.LEFT_BRACE, k.ESCAPE, expression, t.RIGHT_BRACE))),
		),
		sequence(k.TSEQUAL, '(', expression, ',', expression, ')'),
		sequence(expression, optional(k.NOT), k.IN, select_with_parens),
		sequence(expression, optional(k.NOT), k.IN, '(', expression_list, ')'),
		sequence(expression, k.IS, optional(k.NOT), k.NULL),
		sequence(expression, k.IS, optional(k.NOT), k.DISTINCT, k.FROM, expression),
		sequence(k.EXISTS, select_with_parens),
		sequence(k.CONTAINS, '(', contains_columns, ',', expression, optional(sequence(',', k.LANGUAGE, expression)), ')'),
		sequence(k.FREETEXT, '(', contains_columns, ',', expression, optional(sequence(',', k.LANGUAGE, expression)), ')'),
		sequence(k.UPDATE, '(', name, ')'),
		sequence(k.MATCH, '(', match_pattern, ')'),
		sequence(k.REGEXP_LIKE, '(', argument_list, ')'),
	)
);

/** The pattern of MATCH of a graph, such as `a-(e)->b`, with SHORTEST_PATH and its quantifiers. */
export const match_pattern = rule(() => list(match_word));
export const match_word = rule(() =>
	choice(
		name,
		'-',
		'<',
		'>',
		'+',
		'.',
		',',
		'=',
		k.AND,
		t.LEFT_BRACE,
		t.RIGHT_BRACE,
		t.INTEGER,
		sequence('(', match_pattern, ')'),
	)
);
