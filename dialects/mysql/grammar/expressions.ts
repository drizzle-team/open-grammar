// Expressions. One rule takes every operator, and the precedence levels decide the grouping, from the manual page
// "Operator Precedence" and the views of tests/mysql/conformance/structure.json.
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
import { function_call } from './functions.ts';
import * as k from './keywords.ts';
import { column_ref, encoding_name, identifier } from './names.ts';
import { select_with_parens } from './queries.ts';
import * as t from './tokens.ts';

/** Gives the prefix operators their binding. */
export const UNARY = precedenceName('UNARY');
/** Gives IS TRUE, IS FALSE and IS UNKNOWN a weaker binding than the comparisons and a stronger one than NOT. */
export const IS_TRUTH = precedenceName('IS_TRUTH');
/**
 * Gives the end of a string a weaker binding than a string that follows, so that `'a' 'b'` is one string and not a string
 * with an alias. DATE, TIME and TIMESTAMP before a string start a literal, and are not a column name with an alias.
 */
export const STRING_END = precedenceName('STRING_END');

/**
 * The levels from the weakest to the strongest binding. The comparisons and IS NULL group to the left, as `a = b = c` is
 * `(a = b) = c`. BETWEEN, IN, LIKE, REGEXP, MEMBER OF and SOUNDS LIKE bind tighter than the comparisons, as the views
 * show for `a between b and c = d` and `a in (b, c) = d`, although the manual page lists BETWEEN below them.
 */
export const expressionPrecedence = [
	left(k.UNION, k.EXCEPT),
	left(k.INTERSECT),
	right(t.ASSIGN),
	left(k.OR, t.OR_OPERATOR),
	left(k.XOR),
	left(k.AND, t.AND_OPERATOR),
	right(k.NOT),
	left(IS_TRUTH),
	left('=', t.NULL_SAFE_EQUAL, '<', '>', t.LESS_OR_EQUAL, t.GREATER_OR_EQUAL, t.NOT_EQUAL, k.IS),
	// The upper bound of BETWEEN can be another BETWEEN, IN or LIKE.
	right(k.BETWEEN),
	nonAssociative(k.IN, k.LIKE, k.REGEXP, k.RLIKE, k.MEMBER, k.SOUNDS, t.NOT_PREDICATE),
	// ESCAPE after LIKE and its pattern is the escape clause. Elsewhere it can be an alias without AS.
	nonAssociative(k.ESCAPE),
	left(t.VERTICAL_BAR),
	left(t.AMPERSAND),
	left(t.SHIFT_LEFT, t.SHIFT_RIGHT),
	left('-', '+'),
	left('*', '/', '%', k.DIV, k.MOD),
	left('^'),
	left(t.CONCAT_OPERATOR),
	right(UNARY),
	left(k.COLLATE),
	nonAssociative(k.INTERVAL),
	// A query in parentheses inside parentheses is a query, so that it can be an operand of a set operation.
	left('(', ')'),
	left(STRING_END, k.DATE, k.TIME, k.TIMESTAMP),
	left(t.STRING_LITERAL),
];

/** NOT after IS. With HIGH_NOT_PRECEDENCE the lexer gives NOT_HIGH_PRECEDENCE. */
export const not_keyword = rule(() => choice(k.NOT, t.NOT_HIGH_PRECEDENCE));

export const comparison_operator = rule(() => choice('=', '<', '>', t.LESS_OR_EQUAL, t.GREATER_OR_EQUAL, t.NOT_EQUAL));

export const expression = rule(() =>
	choice(
		operand,
		sequence(expression, k.OR, expression),
		sequence(expression, t.OR_OPERATOR, expression),
		sequence(expression, k.XOR, expression),
		sequence(expression, k.AND, expression),
		sequence(expression, t.AND_OPERATOR, expression),
		sequence(k.NOT, expression),
		bindsLike(IS_TRUTH, sequence(expression, k.IS, optional(not_keyword), choice(k.TRUE, k.FALSE, k.UNKNOWN))),
		bindsLike(k.IS, sequence(expression, k.IS, optional(not_keyword), k.NULL)),
		bindsLike('=', sequence(expression, comparison_operator, expression)),
		sequence(expression, t.NULL_SAFE_EQUAL, expression),
		// ALL, ANY and SOME compare with each row of a subquery. `<=>` cannot.
		bindsLike('=', sequence(expression, comparison_operator, choice(k.ALL, k.ANY, k.SOME), select_with_parens)),
		...negatable(k.IN, sequence(k.IN, select_with_parens)),
		...negatable(k.IN, sequence(k.IN, '(', expression_list, ')')),
		// The lower bound cannot hold AND, so it is a bounded expression.
		...negatable(k.BETWEEN, sequence(k.BETWEEN, bounded_expression, k.AND, expression)),
		// The pattern and the escape character are operands: the servers reject `a LIKE b + 1`.
		...negatable(k.LIKE, sequence(k.LIKE, operand)),
		...negatable(k.LIKE, sequence(k.LIKE, operand, k.ESCAPE, operand)),
		...negatable(k.REGEXP, sequence(choice(k.REGEXP, k.RLIKE), expression)),
		bindsLike(k.SOUNDS, sequence(expression, k.SOUNDS, k.LIKE, expression)),
		bindsLike(k.MEMBER, sequence(expression, k.MEMBER, optional(k.OF), '(', operand, ')')),
		...arithmetic(() => expression),
		bindsLike(t.ASSIGN, sequence(t.USER_VARIABLE, t.ASSIGN, expression)),
	)
);

/** A predicate after an expression, with and without NOT before it. Both bind like the keyword of the predicate. */
function negatable(keyword: typeof k.IN, predicate: ReturnType<typeof sequence>) {
	return [
		bindsLike(keyword, sequence(expression, predicate)),
		bindsLike(keyword, sequence(expression, t.NOT_PREDICATE, predicate)),
	];
}

/** The operators of numbers and bits, and INTERVAL with `+` and `-`, over the rule that `operandRule` gives. */
function arithmetic(operandRule: () => typeof expression) {
	const self = operandRule();
	return [
		sequence(self, t.VERTICAL_BAR, self),
		sequence(self, t.AMPERSAND, self),
		sequence(self, t.SHIFT_LEFT, self),
		sequence(self, t.SHIFT_RIGHT, self),
		sequence(self, '+', self),
		sequence(self, '-', self),
		sequence(self, '*', self),
		sequence(self, '/', self),
		sequence(self, k.DIV, self),
		sequence(self, k.MOD, self),
		sequence(self, '%', self),
		sequence(self, '^', self),
		sequence(self, '+', interval_value),
		sequence(self, '-', interval_value),
		bindsLike('+', sequence(interval_value, '+', self)),
	];
}

/**
 * The lower bound of BETWEEN: the operators of numbers and bits only. An AND, a comparison or IS there would be
 * ambiguous with the AND of BETWEEN.
 */
export const bounded_expression = rule(() => choice(operand, ...arithmetic(() => bounded_expression)));

/** `INTERVAL expr unit`. It is an operand of `+` and `-` only. */
export const interval_value = rule(() => sequence(k.INTERVAL, expression, interval_unit));

/**
 * A value with its prefix operators, COLLATE and the `||` of PIPES_AS_CONCAT, which bind tighter than every other
 * operator. The pattern of LIKE is an operand.
 */
export const operand = rule(() =>
	choice(
		constant,
		t.PARAM_MARKER,
		column_ref,
		sequence(column_ref, choice(t.JSON_EXTRACT_OPERATOR, t.JSON_UNQUOTE_OPERATOR), t.STRING_LITERAL),
		function_call,
		variable,
		sequence(operand, k.COLLATE, encoding_name),
		sequence(operand, t.CONCAT_OPERATOR, operand),
		bindsLike(UNARY, sequence(choice('+', '-', t.TILDE, t.NOT_OPERATOR, t.NOT_HIGH_PRECEDENCE, k.BINARY), operand)),
		sequence('(', expression, ')'),
		sequence('(', expression, ',', expression_list, ')'),
		sequence(k.ROW, '(', expression, ',', expression_list, ')'),
		bindsLike(UNARY, select_with_parens),
		sequence(k.EXISTS, select_with_parens),
		sequence(t.LEFT_BRACE, identifier, expression, t.RIGHT_BRACE),
		case_expression,
	)
);

export const expression_list = rule(() => list(expression, { separator: ',' }));

/** The values of a row of INSERT or VALUES: an expression, or DEFAULT for the default of the column. */
export const value_list = rule(() => list(choice(expression, k.DEFAULT), { separator: ',' }));

/** A user variable, or a system variable: `@@name`, `@@global.name`, `@@session.name` or `@@local.name`. */
export const variable = rule(() =>
	choice(t.USER_VARIABLE, sequence(t.AT_SIGN, choice(identifier, t.STRING_LITERAL)), sequence(t.AT_AT, column_ref))
);

/** Adjacent strings form one string. */
export const string_constant = rule(() =>
	choice(
		t.STRING_LITERAL,
		t.NATIONAL_STRING,
		sequence(t.CHARSET_INTRODUCER, t.STRING_LITERAL),
		sequence(string_constant, t.STRING_LITERAL),
	)
);

export const constant = rule(() =>
	choice(
		bindsLike(STRING_END, string_constant),
		t.NUM,
		t.DECIMAL_NUMBER,
		t.FLOAT_NUMBER,
		sequence(optional(t.CHARSET_INTRODUCER), choice(t.HEX_NUMBER, t.BIN_NUMBER)),
		k.NULL,
		k.TRUE,
		k.FALSE,
		sequence(choice(k.DATE, k.TIME, k.TIMESTAMP), t.STRING_LITERAL),
	)
);

export const interval_unit = rule(() =>
	choice(
		k.MICROSECOND,
		k.SECOND,
		k.MINUTE,
		k.HOUR,
		k.DAY,
		k.WEEK,
		k.MONTH,
		k.QUARTER,
		k.YEAR,
		k.SECOND_MICROSECOND,
		k.MINUTE_MICROSECOND,
		k.MINUTE_SECOND,
		k.HOUR_MICROSECOND,
		k.HOUR_SECOND,
		k.HOUR_MINUTE,
		k.DAY_MICROSECOND,
		k.DAY_SECOND,
		k.DAY_MINUTE,
		k.DAY_HOUR,
		k.YEAR_MONTH,
	)
);

export const case_expression = rule(() =>
	sequence(k.CASE, optional(expression), list(when_clause), optional(sequence(k.ELSE, expression)), k.END)
);
export const when_clause = rule(() => sequence(k.WHEN, expression, k.THEN, expression));
