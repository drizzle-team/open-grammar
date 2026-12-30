// Queries: SELECT, the set operations, FROM with joins, APPLY, PIVOT and table hints, the clauses after the query and
// the CTEs. The rule names follow the query rules of gram.y of Postgres.
import { bindsLike, choice, left, list, optional, rule, sequence } from '../../../generator/rules.ts';
import {
	argument_list,
	condition,
	constant,
	contains_columns,
	expression,
	expression_list,
	function_argument_list,
} from './expressions.ts';
import * as k from './keywords.ts';
import { column_list, name, name_list, qualified_name } from './names.ts';
import { option_list } from './options.ts';
import { STATEMENT_END } from './statements.ts';
import * as t from './tokens.ts';
import { data_type } from './types.ts';

/** The set operations, and the joins: a join without a condition, such as CROSS JOIN, groups from the left. */
export const queryPrecedence = [
	left(k.UNION, k.EXCEPT),
	left(k.INTERSECT),
	left(k.JOIN, k.CROSS, k.INNER, k.LEFT, k.RIGHT, k.FULL, k.OUTER, k.APPLY, k.PIVOT, k.UNPIVOT),
];

/** A SELECT statement: CTEs, the query, and the clauses that only a statement has. */
export const select_statement = rule(() => sequence(optional(with_clause), select_body, optional(option_clause)));

/** A query with ORDER BY, OFFSET and FOR XML or FOR JSON. */
export const select_body = rule(() =>
	sequence(select_clause, optional(sort_clause), optional(offset_clause), optional(for_clause))
);

/** A query in brackets. The token filter gives QUERY_PARENTHESIS for `(` before SELECT or WITH. */
export const select_with_parens = rule(() => sequence(t.QUERY_PARENTHESIS, select_body, ')'));

export const select_clause = rule(() =>
	choice(
		simple_select,
		select_with_parens,
		sequence(select_clause, k.UNION, optional(k.ALL), select_clause),
		sequence(select_clause, k.EXCEPT, optional(k.ALL), select_clause),
		sequence(select_clause, k.INTERSECT, optional(k.ALL), select_clause),
	)
);

export const simple_select = rule(() =>
	sequence(
		k.SELECT,
		optional(choice(k.ALL, k.DISTINCT)),
		optional(top_clause),
		target_list,
		optional(into_clause),
		optional(from_clause),
		optional(where_clause),
		optional(group_clause),
		optional(having_clause),
		optional(window_clause),
	)
);

/** `TOP n` or `TOP (expr)`, with PERCENT and WITH TIES. */
export const top_clause = rule(() =>
	sequence(
		k.TOP,
		choice(t.INTEGER, t.NUMBER, t.VARIABLE, sequence('(', expression, ')'), select_with_parens),
		optional(k.PERCENT),
		optional(sequence(k.WITH, choice(k.TIES, k.APPROXIMATE, k.APPROX))),
	)
);

export const target_list = rule(() => list(target_el, { separator: ',' }));
export const target_el = rule(() =>
	choice(
		expression,
		sequence(expression, alias),
		sequence(name, '=', expression),
		sequence(t.STRING, '=', expression),
		sequence(t.VARIABLE, assignment_operator, expression),
		'*',
		sequence(qualified_name, '.', '*'),
	)
);

/** `=` and the compound assignments, such as `+=`. */
export const assignment_operator = rule(() => choice('=', compound_assignment_operator));
export const compound_assignment_operator = rule(() =>
	choice(
		t.ADD_EQUALS,
		t.SUBTRACT_EQUALS,
		t.MULTIPLY_EQUALS,
		t.DIVIDE_EQUALS,
		t.MODULO_EQUALS,
		t.AND_EQUALS,
		t.OR_EQUALS,
		t.XOR_EQUALS,
		t.CONCAT_EQUALS,
	)
);

/** An alias of the select list, with or without AS. A string can be an alias. */
export const alias = rule(() => choice(sequence(k.AS, choice(name, t.STRING)), name, t.STRING));

export const into_clause = rule(() => sequence(k.INTO, qualified_name, optional(sequence(k.ON, name))));

export const from_clause = rule(() => sequence(k.FROM, from_list));
export const from_list = rule(() => list(table_ref, { separator: ',' }));

export const table_ref = rule(() =>
	choice(
		sequence(
			qualified_name,
			optional(temporal_clause),
			optional(table_alias),
			optional(tablesample_clause),
			optional(table_hints),
		),
		sequence(qualified_name, t.FOR_PATH, optional(table_alias)),
		sequence(
			qualified_name,
			t.HINT_PARENTHESIS_BEFORE_ALIAS,
			table_hint_list,
			')',
			table_alias,
			optional(tablesample_clause),
		),
		sequence(t.VARIABLE, optional(table_alias)),
		sequence(function_table, optional(table_alias_with_columns)),
		sequence(select_with_parens, table_alias_with_columns),
		sequence('(', values_clause, ')', table_alias_with_columns),
		sequence('(', table_ref, ')'),
		sequence('(', select_body, ')', table_alias_with_columns),
		sequence(t.DOUBLE_COLON, name, '(', optional(argument_list), ')', optional(table_alias_with_columns)),
		joined_table,
		sequence(table_ref, k.PIVOT, '(', expression, k.FOR, qualified_name, k.IN, column_list, ')', table_alias),
		sequence(
			table_ref,
			k.UNPIVOT,
			'(',
			name,
			k.FOR,
			name,
			k.IN,
			'(',
			list(qualified_name, { separator: ',' }),
			')',
			')',
			table_alias,
		),
	)
);

/** A function that returns rows, a method of xml such as `@x.nodes(...)`, and the rowset functions. */
export const function_table = rule(() =>
	choice(
		sequence(qualified_name, '(', optional(function_argument_list), ')', optional(rowset_schema)),
		sequence(k.CHANGETABLE, '(', option_list, ')'),
		sequence(t.VARIABLE, '.', name, '(', optional(argument_list), ')'),
		sequence(rowset_function, optional(rowset_schema)),
		sequence(
			choice(k.CONTAINSTABLE, k.FREETEXTTABLE),
			'(',
			qualified_name,
			',',
			contains_columns,
			',',
			list(choice(expression, sequence(k.LANGUAGE, expression)), { separator: ',' }),
			')',
		),
		sequence(
			choice(k.SEMANTICKEYPHRASETABLE, k.SEMANTICSIMILARITYTABLE, k.SEMANTICSIMILARITYDETAILSTABLE),
			'(',
			option_list,
			')',
		),
	)
);
/** OPENROWSET, OPENQUERY, OPENXML and OPENDATASOURCE, which an INSERT, UPDATE or DELETE can also write. */
export const rowset_function = rule(() =>
	choice(
		sequence(choice(k.OPENROWSET, k.OPENQUERY, k.OPENXML), '(', optional(option_list), ')'),
		sequence(k.OPENDATASOURCE, '(', argument_list, ')', '.', qualified_name),
	)
);
/** `WITH (column type ['path'], ...)` of OPENJSON, OPENXML and OPENROWSET. */
export const rowset_schema = rule(() =>
	choice(sequence(k.WITH, '(', list(rowset_column, { separator: ',' }), ')'), sequence(k.WITH, qualified_name))
);
export const rowset_column = rule(() =>
	sequence(
		name,
		data_type,
		optional(sequence(k.COLLATE, name)),
		optional(choice(t.STRING, t.INTEGER)),
		optional(sequence(k.AS, name)),
	)
);

export const table_alias = rule(() => choice(sequence(k.AS, name), name));
export const table_alias_with_columns = rule(() => sequence(table_alias, optional(column_list)));

/** `FOR SYSTEM_TIME` of a temporal table. The filter makes one token of FOR before SYSTEM_TIME. */
export const temporal_clause = rule(() =>
	sequence(
		t.FOR_SYSTEM_TIME,
		choice(
			sequence(k.AS, k.OF, expression),
			sequence(k.FROM, expression, k.TO, expression),
			sequence(k.BETWEEN, expression, k.AND, expression),
			sequence(k.CONTAINED, k.IN, '(', expression, ',', expression, ')'),
			k.ALL,
		),
	)
);

export const tablesample_clause = rule(() =>
	sequence(
		k.TABLESAMPLE,
		optional(k.SYSTEM),
		'(',
		expression,
		optional(choice(k.PERCENT, k.ROWS)),
		')',
		optional(sequence(k.REPEATABLE, '(', expression, ')')),
	)
);

/** `WITH (NOLOCK, INDEX(ix))`, or the old form without WITH, for which the filter gives HINT_PARENTHESIS. */
export const table_hints = rule(() =>
	choice(sequence(k.WITH, '(', table_hint_list, ')'), sequence(t.HINT_PARENTHESIS, table_hint_list, ')'))
);
export const table_hint_list = rule(() => list(table_hint, { separator: optional(',') }));
export const table_hint = rule(() =>
	choice(
		name,
		k.HOLDLOCK,
		sequence(k.INDEX, '(', list(index_value, { separator: ',' }), ')'),
		sequence(k.INDEX, '=', index_value),
		sequence(name, '(', list(index_value, { separator: ',' }), ')'),
		sequence(name, '(', index_value, '(', name_list, ')', ')'),
		sequence(name, '=', constant),
	)
);
export const index_value = rule(() => choice(name, t.INTEGER));

export const joined_table = rule(() =>
	choice(
		sequence(table_ref, k.JOIN, table_ref, k.ON, condition),
		sequence(table_ref, join_type, optional(join_hint), k.JOIN, table_ref, k.ON, condition),
		sequence(table_ref, k.CROSS, k.JOIN, table_ref),
		sequence(table_ref, k.CROSS, k.APPLY, table_ref),
		sequence(table_ref, k.OUTER, k.APPLY, table_ref),
	)
);
export const join_type = rule(() => choice(k.INNER, sequence(choice(k.LEFT, k.RIGHT, k.FULL), optional(k.OUTER))));
/** LOOP, HASH, MERGE, REMOTE and the hints of Azure Synapse, such as REDUCE. */
export const join_hint = rule(() => choice(name, k.MERGE));

export const where_clause = rule(() => sequence(k.WHERE, condition));
/** WHERE of UPDATE and DELETE, which can name the row of a cursor. */
export const where_or_current_clause = rule(() =>
	choice(where_clause, sequence(k.WHERE, k.CURRENT, k.OF, optional(k.GLOBAL), cursor_name))
);
export const cursor_name = rule(() => choice(name, t.VARIABLE));

export const group_clause = rule(() =>
	sequence(
		k.GROUP,
		k.BY,
		optional(k.ALL),
		list(group_by_item, { separator: ',' }),
		optional(sequence(k.WITH, choice(k.ROLLUP, k.CUBE))),
	)
);
export const group_by_item = rule(() =>
	choice(
		expression,
		sequence(choice(k.ROLLUP, k.CUBE), '(', list(grouping_element, { separator: ',' }), ')'),
		sequence(k.GROUPING, k.SETS, '(', list(grouping_set, { separator: ',' }), ')'),
		sequence('(', ')'),
	)
);
export const grouping_element = rule(() => choice(expression, sequence('(', expression, ',', expression_list, ')')));
export const grouping_set = rule(() => choice(group_by_item, sequence('(', expression, ',', expression_list, ')')));
export const having_clause = rule(() => sequence(k.HAVING, condition));

export const window_clause = rule(() => sequence(k.WINDOW, list(window_definition, { separator: ',' })));
export const window_definition = rule(() => sequence(name, k.AS, '(', window_specification, ')'));
export const window_specification = rule(() =>
	sequence(
		optional(name),
		optional(sequence(k.PARTITION, k.BY, expression_list)),
		optional(sort_clause),
		optional(frame_clause),
	)
);
export const frame_clause = rule(() =>
	sequence(choice(k.ROWS, k.RANGE), choice(frame_bound, sequence(k.BETWEEN, frame_bound, k.AND, frame_bound)))
);
export const frame_bound = rule(() =>
	choice(
		sequence(k.UNBOUNDED, choice(k.PRECEDING, k.FOLLOWING)),
		sequence(k.CURRENT, k.ROW),
		sequence(expression, choice(k.PRECEDING, k.FOLLOWING)),
	)
);

export const sort_clause = rule(() => sequence(k.ORDER, k.BY, list(sortby, { separator: ',' })));
export const sortby = rule(() => sequence(expression, optional(choice(k.ASC, k.DESC))));
export const offset_clause = rule(() =>
	choice(
		bindsLike(STATEMENT_END, sequence(k.OFFSET, expression, choice(k.ROW, k.ROWS))),
		sequence(
			k.OFFSET,
			expression,
			choice(k.ROW, k.ROWS),
			k.FETCH,
			choice(k.FIRST, k.NEXT),
			expression,
			choice(k.ROW, k.ROWS),
			k.ONLY,
		),
	)
);

/** FOR BROWSE, FOR XML, FOR JSON, and FOR UPDATE or FOR READ ONLY of a cursor. A grammar check reads the options. */
export const for_clause = rule(() =>
	sequence(
		k.FOR,
		choice(
			k.BROWSE,
			sequence(k.XML, list(for_option, { separator: ',' })),
			sequence(k.JSON, list(for_option, { separator: ',' })),
			sequence(k.UPDATE, optional(sequence(k.OF, name_list))),
			sequence(k.READ, k.ONLY),
		),
	)
);
/** An option of FOR XML or FOR JSON, such as `PATH('row')`, `BINARY BASE64` or `ELEMENTS XSINIL`. */
export const for_option = rule(() => sequence(list(name), optional(sequence('(', t.STRING, ')'))));

/** `OPTION (hint, ...)`. A hint is a list of words, values and brackets, and a grammar check reads it. */
export const option_clause = rule(() => sequence(k.OPTION, '(', option_list, ')'));

/** The CTEs, and WITH XMLNAMESPACES. */
export const with_clause = rule(() => sequence(t.WITH_CTE, list(common_table_expr, { separator: ',' })));
export const common_table_expr = rule(() =>
	choice(
		sequence(name, optional(column_list), k.AS, select_with_parens),
		sequence(k.XMLNAMESPACES, '(', list(xml_namespace, { separator: ',' }), ')'),
		sequence(k.CHANGE_TRACKING_CONTEXT, '(', expression, ')'),
	)
);
export const xml_namespace = rule(() => choice(sequence(t.STRING, k.AS, name), sequence(k.DEFAULT, t.STRING)));

export const values_clause = rule(() => sequence(k.VALUES, list(values_row, { separator: ',' })));
export const values_row = rule(() => sequence('(', argument_list, ')'));
