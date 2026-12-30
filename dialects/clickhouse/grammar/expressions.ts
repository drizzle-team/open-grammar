// Expressions. One rule takes every operator, and the precedence levels decide the grouping, by the priorities of
// `ParserExpressionImpl::operators_table` in src/Parsers/ExpressionListParsers.cpp and the trees of
// tests/clickhouse/conformance/structure.json.
import {
	bindsLike,
	choice,
	left,
	list,
	nonAssociative,
	optional,
	precedenceName,
	right,
	rule,
	sequence,
} from '../../../generator/rules.ts';
import * as k from './keywords.ts';
import { alias, bare_alias, name } from './names.ts';
import { leading_select, PART_END, select_with_parens, sort_direction, window_specification } from './queries.ts';
import { setting_list } from './sessions.ts';
import * as t from './tokens.ts';
import { data_type } from './types.ts';

/** Gives the prefix minus its binding. */
export const UNARY_MINUS = precedenceName('UNARY_MINUS');

/**
 * The levels from the weakest to the strongest binding, as the priorities of the upstream table: the lambda (1), `?`
 * (2), `:` and OR (3), AND (4), NOT (5), the IS tests (6), BETWEEN (7), `|` (8), the comparisons, LIKE, IN and the
 * matches (9), `||` (10), `+` and `-` (11), `*`, `/`, `%`, MOD and DIV (12), the prefix minus and AT TIME ZONE (13),
 * and `.`, `[` and `::` (14). A ternary without brackets before OR and an OR after it are both errors upstream, and a
 * grammar check rejects them.
 */
export const expressionPrecedence = [
	nonAssociative(t.ARROW),
	right(t.QUESTION),
	left(':', k.OR),
	left(k.AND),
	right(k.NOT),
	left(k.IS),
	left(k.BETWEEN, t.NOT_BETWEEN),
	left(t.PIPE),
	left(
		'=',
		t.NOT_EQUALS,
		t.SPACESHIP,
		'<',
		'>',
		t.LESS_OR_EQUALS,
		t.GREATER_OR_EQUALS,
		k.LIKE,
		k.ILIKE,
		k.REGEXP,
		t.TILDE,
		t.TILDE_ASTERISK,
		t.NOT_TILDE,
		t.NOT_TILDE_ASTERISK,
		k.IN,
		k.SIMILAR,
		t.NOT_LA,
		t.GLOBAL_LA,
	),
	nonAssociative(k.ESCAPE),
	left(t.CONCAT),
	left('+', '-'),
	left('*', '/', '%', k.MOD, k.DIV),
	left(UNARY_MINUS, k.AT),
	left('.', '[', '::'),
];

export const comparison_operator = rule(() =>
	choice('=', t.NOT_EQUALS, t.SPACESHIP, '<', '>', t.LESS_OR_EQUALS, t.GREATER_OR_EQUALS)
);

/** The operators with the priority of the comparisons that take a pattern or a set on the right. */
export const match_operator = rule(() =>
	choice(
		k.LIKE,
		k.ILIKE,
		sequence(t.NOT_LA, k.LIKE),
		sequence(t.NOT_LA, k.ILIKE),
		k.REGEXP,
		t.TILDE,
		t.TILDE_ASTERISK,
		t.NOT_TILDE,
		t.NOT_TILDE_ASTERISK,
		sequence(k.SIMILAR, k.TO),
		sequence(t.NOT_LA, k.SIMILAR, k.TO),
		k.IN,
		sequence(t.NOT_LA, k.IN),
		sequence(t.GLOBAL_LA, k.IN),
		sequence(t.GLOBAL_LA, t.NOT_LA, k.IN),
	)
);

export const expression = rule(() =>
	choice(
		bindsLike(PART_END, operand),
		bindsLike(t.ARROW, sequence(expression, t.ARROW, expression)),
		bindsLike(':', sequence(expression, t.QUESTION, expression, ':', expression)),
		sequence(expression, k.OR, expression),
		sequence(expression, k.AND, expression),
		sequence(k.NOT, expression),
		sequence(expression, k.IS, optional(k.NOT), choice(k.NULL, k.TRUE, k.FALSE, k.UNKNOWN)),
		bindsLike(k.IS, sequence(expression, k.IS, optional(k.NOT), k.DISTINCT, k.FROM, expression)),
		bindsLike(
			t.PIPE,
			sequence(expression, choice(k.BETWEEN, sequence(t.NOT_BETWEEN, k.BETWEEN)), between_bound, k.AND, expression),
		),
		...binaryOperators(() => expression),
	)
);

/**
 * The operators that bind at least as tight as `|`, over the rule that `operandRule` gives. These are the operators that
 * the lower bound of BETWEEN can hold, because the AND after it ends the bound.
 */
function binaryOperators(operandRule: () => typeof expression) {
	const self = operandRule();
	return [
		sequence(self, t.PIPE, self),
		bindsLike('=', sequence(self, comparison_operator, self)),
		bindsLike('=', sequence(self, comparison_operator, choice(k.ANY, k.ALL, k.SOME), select_with_parens)),
		bindsLike('=', sequence(self, comparison_operator, choice(k.SOME, k.ALL), '(', expression, ')')),
		bindsLike(k.LIKE, sequence(self, match_operator, self)),
		bindsLike(k.LIKE, sequence(self, match_operator, self, k.ESCAPE, t.STRING)),
		sequence(self, t.CONCAT, self),
		sequence(self, '+', self),
		sequence(self, '-', self),
		sequence(self, '*', self),
		sequence(self, '/', self),
		sequence(self, '%', self),
		sequence(self, k.MOD, self),
		sequence(self, k.DIV, self),
		bindsLike(UNARY_MINUS, sequence('-', self)),
		bindsLike(UNARY_MINUS, sequence('+', self)),
		bindsLike(k.AT, sequence(self, k.AT, k.TIME, k.ZONE, self)),
		bindsLike(k.AT, sequence(self, k.AT, k.LOCAL)),
	];
}

/** The lower bound of BETWEEN. */
export const between_bound = rule(() => choice(operand, ...binaryOperators(() => between_bound)));

/** A value and the operators of priority 14 after it: `.`, `[` and `::`. */
export const operand = rule(() =>
	choice(
		constant,
		bindsLike(PART_END, name),
		function_call,
		special_function,
		query_parameter,
		sequence(t.DOUBLE_AT, name),
		sequence(operand, '.', choice(name, t.NUMBER)),
		sequence(operand, '.', '-', t.NUMBER),
		bindsLike(PART_END, sequence(operand, '.', '*')),
		bindsLike(PART_END, sequence(operand, '.', '*', column_transformers)),
		sequence(operand, '.', columns_matcher),
		sequence(operand, '.', ':', name),
		sequence(operand, '.', '^', name),
		sequence(operand, '.', t.AT_SIGN, name),
		sequence(operand, '.', query_parameter),
		sequence(operand, '[', ']'),
		sequence(operand, '[', expression, ']'),
		sequence(operand, '::', data_type),
		bindsLike(PART_END, '*'),
		bindsLike(PART_END, sequence('*', column_transformers)),
		columns_matcher,
		sequence('(', ')'),
		sequence('(', bracket_element, ')'),
		sequence('(', bracket_element, ',', ')'),
		sequence('(', bracket_element, ',', list(bracket_element, { separator: ',' }), optional(','), ')'),
		bindsLike(PART_END, select_with_parens),
		sequence('[', ']'),
		sequence('[', element_list, ']'),
		sequence(k.ARRAY, '[', optional(element_list), ']'),
		sequence(k.EXISTS, select_with_parens),
		case_expression,
		interval_expression,
	)
);

/** An expression in brackets, a function call or an array, which can carry an alias with AS. */
export const element = rule(() =>
	choice(
		bindsLike(PART_END, expression),
		sequence(expression, k.AS, name),
		bindsLike(PART_END, sequence(k.SETTINGS, setting_list)),
	)
);
/** An element in round brackets. A sort order there is a part of an ORDER BY of a table or of an index. */
export const bracket_element = rule(() => choice(element, sequence(expression, sort_direction)));
export const element_list = rule(() => list(element, { separator: ',' }));

/** `COLUMNS('regexp')` or `COLUMNS(a, b)`, with transformers. */
export const columns_matcher = rule(() =>
	choice(
		bindsLike(PART_END, sequence(k.COLUMNS, '(', element_list, ')')),
		bindsLike(PART_END, sequence(k.COLUMNS, '(', element_list, ')', column_transformers)),
	)
);

export const column_transformers = rule(() => list(column_transformer));
export const column_transformer = rule(() =>
	choice(
		sequence(k.APPLY, '(', element_list, ')'),
		bindsLike(PART_END, sequence(k.APPLY, name)),
		sequence(k.APPLY, name, t.ARROW, expression),
		sequence(k.APPLY, name, '(', element_list, ')'),
		sequence(k.EXCEPT, optional(k.STRICT), '(', element_list, ')'),
		sequence(k.EXCEPT, optional(k.STRICT), name),
		sequence(k.EXCEPT, optional(k.STRICT), t.STRING),
		sequence(k.REPLACE, optional(k.STRICT), '(', replace_list, ')'),
		sequence(choice(k.LIKE, k.ILIKE), t.STRING),
	)
);
export const replace_item = rule(() => sequence(expression, k.AS, name));
export const replace_list = rule(() => list(replace_item, { separator: ',' }));

/** `{name:Type}`, a parameter that the server replaces before the query runs. */
export const query_parameter = rule(() => sequence(t.LEFT_BRACE, name, ':', data_type, t.RIGHT_BRACE));

export const string_constant = rule(() => choice(t.STRING, t.HEREDOC));

export const constant = rule(() =>
	choice(t.NUMBER, string_constant, k.NULL, k.TRUE, k.FALSE, sequence(choice(k.DATE, k.TIMESTAMP), t.STRING))
);

/**
 * A call: `f(args)`, a parametric function `f(params)(args)`, with DISTINCT or ALL before the arguments, and FILTER,
 * RESPECT NULLS or IGNORE NULLS and OVER after them.
 */
export const function_call = rule(() =>
	sequence(function_head, optional(function_filter), optional(nulls_action), optional(over_clause))
);
export const function_head = rule(() =>
	choice(
		bindsLike(PART_END, sequence(name, '(', function_arguments, ')')),
		sequence(name, '(', function_arguments, ')', '(', function_arguments, ')'),
		sequence(name, '(', leading_select, ')'),
	)
);
export const function_arguments = rule(() =>
	choice(sequence(optional(choice(k.DISTINCT, k.ALL)), optional(element_list)))
);
export const function_filter = rule(() => sequence(k.FILTER, '(', k.WHERE, expression, ')'));
export const nulls_action = rule(() => sequence(choice(k.RESPECT, k.IGNORE), k.NULLS));
export const over_clause = rule(() => sequence(k.OVER, choice(name, sequence('(', window_specification, ')'))));

/**
 * The calls whose arguments have keywords. The token filter gives the token of such a name only directly before `(`, so
 * a column can have the name.
 */
export const special_function = rule(() =>
	choice(
		sequence(t.CAST_FUNCTION, '(', expression, k.AS, data_type, ')'),
		sequence(t.CAST_FUNCTION, '(', expression, k.AS, data_type, k.AS, data_type, ')'),
		sequence(t.CAST_FUNCTION, '(', special_element, ',', special_element_list, ')'),
		sequence(t.EXTRACT_FUNCTION, '(', name, k.FROM, special_element, ')'),
		sequence(t.EXTRACT_FUNCTION, '(', special_element_list, ')'),
		sequence(
			t.SUBSTRING_FUNCTION,
			'(',
			special_element,
			k.FROM,
			special_element,
			optional(sequence(k.FOR, element)),
			')',
		),
		sequence(t.SUBSTRING_FUNCTION, '(', special_element_list, ')'),
		sequence(
			t.OVERLAY_FUNCTION,
			'(',
			special_element,
			k.PLACING,
			special_element,
			k.FROM,
			special_element,
			optional(sequence(k.FOR, element)),
			')',
		),
		sequence(t.OVERLAY_FUNCTION, '(', special_element_list, ')'),
		sequence(
			t.TRIM_FUNCTION,
			'(',
			choice(k.BOTH, k.LEADING, k.TRAILING),
			special_element,
			k.FROM,
			special_element,
			')',
		),
		sequence(t.TRIM_FUNCTION, '(', special_element_list, ')'),
		sequence(t.POSITION_FUNCTION, '(', special_element_list, ')'),
		sequence(t.DATE_FUNCTION, '(', special_element_list, ')'),
		sequence(t.CAST_FUNCTION, '(', expression, bare_alias, k.AS, data_type, ')'),
	)
);

/** An argument of a call with keywords. It can have an alias without AS. */
export const special_element = rule(() => choice(element, sequence(expression, bare_alias)));
export const special_element_list = rule(() => list(special_element, { separator: ',' }));

/** `CASE [x] WHEN a THEN b ... [ELSE c] END`. */
export const case_expression = rule(() =>
	sequence(k.CASE, optional(element), list(when_clause), optional(sequence(k.ELSE, element)), k.END)
);
export const when_clause = rule(() => sequence(k.WHEN, element, k.THEN, element));

/**
 * `INTERVAL expr unit`, or `INTERVAL 'text'` where the text holds the units. The token filter gives INTERVAL only when an
 * interval kind follows, and a grammar check reads the text of `INTERVAL 'text' kind TO kind`.
 */
export const interval_expression = rule(() =>
	choice(
		sequence(k.INTERVAL, expression, name),
		sequence(t.INTERVAL_RANGE, t.STRING, name, k.TO, name),
		sequence(t.INTERVAL_TEXT, t.STRING),
	)
);

export const expression_list = rule(() => list(expression, { separator: ',' }));

/** An expression of the select list or of WITH, with an alias with or without AS. */
export const aliased_expression = rule(() => choice(expression, sequence(expression, alias)));
