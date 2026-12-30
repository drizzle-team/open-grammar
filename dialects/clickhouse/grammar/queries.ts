// Queries: SELECT with its clauses, the set operations, FROM and joins, and the window definitions, as ParserSelectQuery,
// ParserSelectWithUnionQuery and ParserTablesInSelectQuery in src/Parsers read them.
import {
	bindsLike,
	choice,
	left,
	list,
	nonAssociative,
	nothing,
	optional,
	precedenceName,
	rule,
	sequence,
} from '../../../generator/rules.ts';
import { explain_statement } from './administration.ts';
import {
	aliased_expression,
	between_bound,
	element,
	element_list,
	expression,
	function_arguments,
} from './expressions.ts';
import * as k from './keywords.ts';
import { alias, name, name_list, qualified_name } from './names.ts';
import { map_literal, setting_list } from './sessions.ts';
import * as t from './tokens.ts';

/** Gives the end of a part that can end before a keyword a weaker binding, so that the keyword continues the part. */
export const PART_END = precedenceName('PART_END');

/**
 * The levels from the weakest to the strongest binding. A query before SETTINGS takes the SETTINGS, and the SETTINGS
 * of the whole statement come after them. EXCEPT, APPLY and REPLACE after `*` are transformers of the columns, and
 * INTERSECT binds tighter than UNION and EXCEPT.
 */
export const queryPrecedence = [
	nonAssociative(PART_END),
	left('(', ')'),
	nonAssociative(k.SETTINGS, k.FORMAT, k.APPLY, k.REPLACE, k.OFFSET, ',', k.NULL, k.AS, t.PIPE_OPERATOR),
	left(k.UNION, k.EXCEPT),
	left(k.INTERSECT),
];

/** A query, in brackets or not. */
export const select_statement = rule(() => choice(select_no_parens, select_with_parens));

/** A query in brackets. A query in brackets inside brackets is a query, as `((SELECT 1))`. */
export const select_with_parens = rule(() =>
	choice(
		sequence('(', select_no_parens, ')'),
		sequence('(', select_with_parens, ')'),
		sequence('(', explain_statement, ')'),
	)
);

/** A SELECT, or SELECT statements joined by UNION, EXCEPT and INTERSECT, without brackets around the whole. */
export const select_no_parens = rule(() => choice(simple_select, set_operation));

export const set_operation = rule(() =>
	choice(
		sequence(select_operand, choice(k.UNION, k.EXCEPT), set_quantifier, select_operand),
		sequence(select_operand, k.INTERSECT, set_quantifier, select_operand),
	)
);
export const set_quantifier = rule(() => optional(choice(k.ALL, k.DISTINCT)));

/** A query that starts with SELECT, WITH or FROM, the argument of the table functions view, viewIfPermitted, obfuscate and eval. */
export const leading_select = rule(() =>
	choice(
		simple_select,
		sequence(leading_select, choice(k.UNION, k.EXCEPT), set_quantifier, select_operand),
		sequence(leading_select, k.INTERSECT, set_quantifier, select_operand),
	)
);

export const select_operand = rule(() => choice(simple_select, select_with_parens, set_operation));

/** A SELECT, with its SETTINGS. */
export const simple_select = rule(() =>
	choice(
		bindsLike(PART_END, select_core),
		sequence(select_core, k.SETTINGS, setting_list),
		bindsLike(PART_END, sequence(select_core, list(pipe_step))),
		sequence(select_core, list(pipe_step), k.SETTINGS, setting_list),
	)
);

export const select_core = rule(() =>
	choice(
		sequence(
			optional(with_clause),
			k.SELECT,
			optional(select_modifier),
			select_list,
			optional(from_clause),
			select_tail,
		),
		sequence(optional(with_clause), from_clause, k.SELECT, optional(select_modifier), select_list, select_tail),
		sequence(optional(with_clause), from_clause, select_tail),
		sequence(t.IMPLICIT_SELECT, select_list, optional(from_clause), select_tail),
	)
);

/** DISTINCT, DISTINCT ON (...), ALL and TOP n [WITH TIES]. */
export const select_modifier = rule(() =>
	choice(
		k.DISTINCT,
		sequence(k.DISTINCT, k.ON, '(', element_list, ')'),
		k.ALL,
		top_clause,
		sequence(k.DISTINCT, top_clause),
		sequence(k.ALL, top_clause),
	)
);
export const top_clause = rule(() => sequence(k.TOP, t.NUMBER, optional(sequence(k.WITH, k.TIES))));

/** The select list. It can end with a comma. */
export const select_list = rule(() => choice(bindsLike(PART_END, select_items), sequence(select_items, ',')));
export const select_items = rule(() => list(aliased_expression, { separator: ',' }));

export const select_tail = rule(() =>
	sequence(
		optional(sequence(k.PREWHERE, element)),
		optional(sequence(k.WHERE, element)),
		optional(group_by_clause),
		optional(list(sequence(k.WITH, choice(k.ROLLUP, k.CUBE, k.TOTALS)))),
		optional(sequence(k.HAVING, element)),
		optional(window_clause),
		optional(sequence(k.QUALIFY, element)),
		optional(choice(order_by_clause, k.SHUFFLE)),
		optional(limit_section),
	)
);

export const with_clause = rule(() =>
	sequence(k.WITH, optional(k.RECURSIVE), list(with_element, { separator: ',' }), optional(','))
);

/**
 * `name AS (query)` is a common table expression, and `expr AS name` names an expression. One token of lookahead cannot
 * tell at the name before AS which of them follows, so both start with an expression, and a grammar check accepts only
 * a name, or a name with its columns in brackets, before `AS (query)`.
 */
export const with_element = rule(() =>
	choice(
		bindsLike(PART_END, expression),
		sequence(expression, k.AS, name),
		sequence(expression, k.AS, select_with_parens),
		sequence(expression, k.AS, k.MATERIALIZED, select_with_parens),
	)
);

export const from_clause = rule(() => bindsLike(PART_END, sequence(k.FROM, tables)));

/** The tables of FROM: a table, then joins, ARRAY JOIN and tables after a comma. */
export const tables = rule(() =>
	choice(
		table_expression,
		sequence(tables, ',', table_expression),
		sequence(tables, join_clause),
		sequence(tables, array_join_clause),
	)
);

/** A table, a table function or a subquery, with an alias, FINAL, SAMPLE and STREAM. */
export const table_expression = rule(() =>
	sequence(
		table_source,
		optional(table_alias),
		optional(k.FINAL),
		optional(sample_clause),
		optional(sequence(k.STREAM, optional(list(stream_option)))),
	)
);
/** An option of STREAM: BOUNDED, UNORDERED, CURSOR {...} and WATERMARK FOR column AS expr. */
export const stream_option = rule(() =>
	choice(
		k.BOUNDED,
		k.UNORDERED,
		sequence(k.CURSOR, map_literal),
		sequence(k.WATERMARK, k.FOR, expression, k.AS, expression),
	)
);
export const table_source = rule(() =>
	choice(
		qualified_name,
		sequence(qualified_name, k.UUID, t.STRING),
		table_function,
		bindsLike(PART_END, select_with_parens),
		sequence(k.LATERAL, select_with_parens),
		sequence('(', tables, ')'),
		sequence('(', k.VALUES, element_list, ')'),
	)
);
export const table_function = rule(() =>
	choice(sequence(name, '(', function_arguments, ')'), sequence(name, '(', leading_select, ')'))
);
export const table_alias = rule(() => choice(alias, sequence(alias, '(', name_list, ')')));
export const sample_clause = rule(() =>
	choice(
		bindsLike(PART_END, sequence(k.SAMPLE, sample_ratio)),
		sequence(k.SAMPLE, sample_ratio, k.OFFSET, sample_ratio),
	)
);
export const sample_ratio = rule(() => choice(t.NUMBER, sequence(t.NUMBER, '/', t.NUMBER)));

/**
 * A join. The words before JOIN are GLOBAL or LOCAL, NATURAL, the strictness and the kind, and a grammar check decides
 * their combination and order.
 */
export const join_clause = rule(() =>
	choice(
		sequence(optional(join_words), k.JOIN, table_expression),
		sequence(optional(join_words), k.JOIN, table_expression, k.ON, expression),
		bindsLike(PART_END, sequence(optional(join_words), k.JOIN, table_expression, k.USING, element_list_in_using)),
	)
);
export const join_words = rule(() => list(join_word));
export const join_word = rule(() =>
	choice(
		k.GLOBAL,
		k.LOCAL,
		k.NATURAL,
		k.ANY,
		k.ALL,
		k.ASOF,
		k.SEMI,
		k.ANTI,
		k.ONLY,
		k.INNER,
		k.LEFT,
		k.RIGHT,
		k.FULL,
		k.CROSS,
		k.PASTE,
		k.OUTER,
	)
);
export const element_list_in_using = rule(() => list(element, { separator: ',' }));

/** `[LEFT | INNER] ARRAY JOIN expr [AS name], ...`. */
export const array_join_clause = rule(() =>
	bindsLike(
		PART_END,
		sequence(optional(choice(k.LEFT, k.INNER)), k.ARRAY, k.JOIN, list(aliased_expression, { separator: ',' })),
	)
);

export const group_by_clause = rule(() =>
	sequence(
		k.GROUP,
		k.BY,
		choice(
			k.ALL,
			element_list,
			sequence(choice(k.ROLLUP, k.CUBE), '(', element_list, ')'),
			sequence(k.GROUPING, k.SETS, '(', element_list, ')'),
		),
	)
);

export const window_clause = rule(() =>
	sequence(k.WINDOW, list(sequence(name, k.AS, '(', window_specification, ')'), { separator: ',' }))
);

/** The window of OVER and WINDOW: a base window, PARTITION BY, ORDER BY and the frame. */
export const window_specification = rule(() =>
	sequence(
		optional(name),
		optional(sequence(k.PARTITION, k.BY, element_list)),
		optional(sequence(k.ORDER, k.BY, order_by_list)),
		optional(window_frame),
	)
);
export const window_frame = rule(() =>
	sequence(choice(k.ROWS, k.RANGE, k.GROUPS), choice(frame_bound, sequence(k.BETWEEN, frame_bound, k.AND, frame_bound)))
);
export const frame_bound = rule(() =>
	choice(
		sequence(k.UNBOUNDED, k.PRECEDING),
		sequence(k.UNBOUNDED, k.FOLLOWING),
		sequence(k.CURRENT, k.ROW),
		sequence(between_frame_value, k.PRECEDING),
		sequence(between_frame_value, k.FOLLOWING),
	)
);
export const between_frame_value = rule(() => between_bound);

export const order_by_clause = rule(() => sequence(k.ORDER, k.BY, order_by_list, optional(interpolate_clause)));
export const order_by_list = rule(() =>
	choice(
		sequence(k.ALL, optional(sort_direction), optional(sequence(k.NULLS, choice(k.FIRST, k.LAST)))),
		list(order_by_element, { separator: ',' }),
	)
);
export const order_by_element = rule(() =>
	sequence(
		element,
		optional(sort_direction),
		optional(sequence(k.NULLS, choice(k.FIRST, k.LAST))),
		optional(sequence(k.COLLATE, t.STRING)),
		optional(with_fill),
	)
);
export const sort_direction = rule(() => choice(k.ASC, k.DESC, k.ASCENDING, k.DESCENDING));
export const with_fill = rule(() =>
	sequence(
		k.WITH,
		k.FILL,
		optional(sequence(k.FROM, expression)),
		optional(sequence(k.TO, expression)),
		optional(sequence(k.STEP, expression)),
		optional(sequence(k.STALENESS, expression)),
	)
);
export const interpolate_clause = rule(() =>
	sequence(k.INTERPOLATE, optional(sequence('(', optional(list(interpolate_element, { separator: ',' })), ')')))
);
export const interpolate_element = rule(() => sequence(name, optional(sequence(k.AS, expression))));

/** `LIMIT n BY expr, ...`, then LIMIT with its forms, OFFSET and FETCH. */
export const limit_section = rule(() =>
	choice(sequence(limit_values, k.BY, element_list, optional(limit_clause)), limit_clause)
);
export const limit_clause = rule(() =>
	choice(
		sequence(limit_values, optional(sequence(k.WITH, k.TIES))),
		sequence(k.OFFSET, expression, optional(choice(k.ROW, k.ROWS)), optional(fetch_clause)),
		fetch_clause,
	)
);
export const limit_values = rule(() =>
	choice(
		sequence(k.LIMIT, expression),
		sequence(k.LIMIT, expression, ',', expression),
		sequence(k.LIMIT, expression, k.OFFSET, expression),
		sequence(k.LIMIT, optional(expression), k.AFTER, element, optional(k.ALL), optional(sequence(k.UNTIL, element))),
		sequence(k.LIMIT, optional(expression), k.UNTIL, element),
	)
);

/** An operator of the pipe syntax: `FROM t |> WHERE x |> SELECT y`. */
export const pipe_step = rule(() =>
	sequence(
		t.PIPE_OPERATOR,
		choice(
			sequence(k.WHERE, element),
			sequence(k.SELECT, optional(k.DISTINCT), select_list),
			k.DISTINCT,
			sequence(k.EXTEND, select_list),
			sequence(k.SET, list(sequence(name, '=', expression), { separator: ',' })),
			sequence(k.DROP, name_list),
			sequence(k.AS, name),
			sequence(k.AGGREGATE, select_list, optional(sequence(k.GROUP, k.BY, element_list))),
			sequence(k.ORDER, k.BY, order_by_list, optional(interpolate_clause)),
			sequence(k.LIMIT, expression, optional(sequence(k.OFFSET, expression))),
			sequence(',', list(table_expression, { separator: ',' })),
			sequence(k.OFFSET, expression),
			sequence(choice(k.UNION, k.INTERSECT, k.EXCEPT), set_quantifier, select_operand),
			join_clause,
			array_join_clause,
		),
	)
);
export const fetch_clause = rule(() =>
	sequence(
		k.FETCH,
		choice(k.FIRST, k.NEXT),
		expression,
		choice(k.ROW, k.ROWS),
		choice(k.ONLY, sequence(k.WITH, k.TIES)),
	)
);

/** SETTINGS of a statement or of a part. SETTINGS after the part belong to the statement around it. */
export const settings_clause = rule(() => choice(bindsLike(PART_END, nothing), sequence(k.SETTINGS, setting_list)));

/** INTO OUTFILE, FORMAT and SETTINGS after a query. FORMAT and SETTINGS can stand in either order. */
export const output_clauses = rule(() =>
	sequence(
		optional(into_outfile),
		optional(
			choice(
				format_clause,
				sequence(k.SETTINGS, setting_list),
				sequence(format_clause, k.SETTINGS, setting_list),
				sequence(k.SETTINGS, setting_list, format_clause),
			),
		),
	)
);
export const format_clause = rule(() => sequence(k.FORMAT, name));
export const into_outfile = rule(() =>
	sequence(
		k.INTO,
		k.OUTFILE,
		t.STRING,
		optional(sequence(k.AND, k.STDOUT)),
		optional(choice(k.APPEND, k.TRUNCATE)),
		optional(sequence(k.COMPRESSION, t.STRING, optional(sequence(k.LEVEL, t.NUMBER)))),
	)
);
