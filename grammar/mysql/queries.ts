// Queries, after select_no_parens, select_clause and simple_select of grammar/postgres.ts, with the clauses of the
// manual pages of SELECT, JOIN, UNION, INTERSECT, EXCEPT, WITH, VALUES, TABLE, SELECT ... INTO and Locking Reads.
import { bindsLike, choice, left, list, nothing, optional, precedenceName, rule, sequence } from '../../generator/rules.ts';
import { expression, string_constant, UNARY, value_list } from './expressions.ts';
import { json_on_conditions, window_specification } from './functions.ts';
import * as k from './keywords.ts';
import { alias_clause, encoding_name, identifier, name_list_in_parentheses, qualified_name, target_alias } from './names.ts';
import * as t from './tokens.ts';

/** Gives an inner join without ON or USING a weaker binding than a join after it and than ON and USING. */
export const JOIN_WITHOUT_CONDITION = precedenceName('JOIN_WITHOUT_CONDITION');
/** Gives a query block that ends after its select list a weaker binding than INTO, so that INTO there belongs to the block. */
export const QUERY_BLOCK_END = precedenceName('QUERY_BLOCK_END');
/** Gives a DELETE without QUICK a weaker binding than QUICK, so that QUICK after DELETE is the option and not a table. */
export const QUICK_OMITTED = precedenceName('QUICK_OMITTED');

/**
 * An inner join takes a join on its right side, as `a JOIN b LEFT JOIN c ON x ON y` needs, and ON and USING belong to
 * the nearest join. A NATURAL join groups to the left.
 */
export const queryPrecedence = [
	left(JOIN_WITHOUT_CONDITION),
	left(k.JOIN, k.INNER, k.CROSS, k.STRAIGHT_JOIN, k.LEFT, k.RIGHT, k.NATURAL, k.ON, k.USING),
	left(QUERY_BLOCK_END),
	left(k.INTO),
	left(QUICK_OMITTED),
	left(k.QUICK),
];

export const select_statement = rule(() => choice(select_no_parens, select_with_parens));

export const select_with_parens = rule(() => choice(sequence('(', select_no_parens, ')'), sequence('(', select_with_parens, ')')));

/** A grammar check decides the order of ORDER BY, LIMIT, INTO and the locking clauses after the query. */
export const select_no_parens = rule(() =>
	choice(simple_select, sequence(select_clause, list(select_tail_part)), sequence(with_clause, select_clause), sequence(with_clause, select_clause, list(select_tail_part))),
);

export const select_tail_part = rule(() => choice(sort_clause, select_limit, select_into, for_locking_item));

export const select_clause = rule(() => choice(simple_select, select_with_parens));

/** INTERSECT binds tighter than UNION and EXCEPT. */
export const simple_select = rule(() =>
	choice(
		sequence(
			k.SELECT,
			optional(t.HINT),
			optional(modifier_list),
			target_list,
			block_into,
			from_clause,
			where_clause,
			group_clause,
			having_clause,
			window_clause,
			qualify_clause,
		),
		values_clause,
		sequence(k.TABLE, qualified_name),
		sequence(select_clause, k.UNION, set_quantifier, select_clause),
		sequence(select_clause, k.INTERSECT, set_quantifier, select_clause),
		sequence(select_clause, k.EXCEPT, set_quantifier, select_clause),
	),
);

export const set_quantifier = rule(() => optional(choice(k.ALL, k.DISTINCT, k.DISTINCTROW)));

/**
 * The words after SELECT, INSERT, REPLACE, UPDATE and DELETE. A grammar check decides which words each statement takes,
 * and in which order.
 */
export const modifier_list = rule(() =>
	list(
		choice(
			k.ALL,
			k.DISTINCT,
			k.DISTINCTROW,
			k.HIGH_PRIORITY,
			k.STRAIGHT_JOIN,
			k.SQL_SMALL_RESULT,
			k.SQL_BIG_RESULT,
			k.SQL_BUFFER_RESULT,
			k.SQL_NO_CACHE,
			k.SQL_CALC_FOUND_ROWS,
			k.LOW_PRIORITY,
			k.DELAYED,
			k.IGNORE,
		),
	),
);

export const with_clause = rule(() => sequence(k.WITH, optional(k.RECURSIVE), list(common_table_expr, { separator: ',' })));
export const common_table_expr = rule(() => sequence(identifier, optional(name_list_in_parentheses), k.AS, select_with_parens));

/** `*` can only be the first item. */
export const target_list = rule(() => choice(list(target_el, { separator: ',' }), sequence('*', optional(sequence(',', list(target_el, { separator: ',' }))))));
export const target_el = rule(() =>
	choice(sequence(expression, optional(target_alias)), sequence(identifier, '.', '*'), sequence(identifier, '.', identifier, '.', '*')),
);

/** INTO after the select list. INTO after the query is a part of its tail. */
export const block_into = rule(() => choice(bindsLike(QUERY_BLOCK_END, nothing), select_into));

export const select_into = rule(() =>
	sequence(
		k.INTO,
		choice(
			sequence(k.OUTFILE, string_constant, optional(export_charset), optional(sequence(choice(k.FIELDS, k.COLUMNS), list(export_option))), optional(sequence(k.LINES, list(export_option)))),
			sequence(k.DUMPFILE, string_constant),
			list(choice(t.USER_VARIABLE, identifier), { separator: ',' }),
		),
	),
);
export const export_charset = rule(() => choice(sequence(k.CHARACTER, k.SET, encoding_name), sequence(k.CHARSET, encoding_name)));
export const export_option = rule(() =>
	sequence(choice(k.TERMINATED, k.ENCLOSED, sequence(k.OPTIONALLY, k.ENCLOSED), k.ESCAPED, k.STARTING), k.BY, string_constant),
);

export const from_clause = rule(() => optional(choice(sequence(k.FROM, from_list), sequence(k.FROM, k.DUAL))));

export const from_list = rule(() => list(from_item, { separator: ',' }));
/** A table, or the ODBC form `{ OJ table }`. */
export const from_item = rule(() => choice(table_ref, sequence(t.LEFT_BRACE, k.OJ, table_ref, t.RIGHT_BRACE)));

/**
 * A derived table without an alias binds like a prefix operator, so that `((SELECT 1))` is a query in parentheses. A
 * grammar check reports the missing alias, as the servers do.
 */
export const table_ref = rule(() =>
	choice(
		sequence(qualified_name, optional(sequence(k.PARTITION, name_list_in_parentheses)), optional(alias_clause), optional(list(index_hint)), optional(tablesample_clause)),
		sequence(select_with_parens, alias_clause, optional(name_list_in_parentheses)),
		sequence(k.LATERAL, select_with_parens, alias_clause, optional(name_list_in_parentheses)),
		bindsLike(UNARY, select_with_parens),
		sequence(k.LATERAL, select_with_parens),
		sequence(k.JSON_TABLE, '(', expression, ',', string_constant, k.COLUMNS, json_table_columns, ')', optional(alias_clause)),
		sequence('(', from_list, ')'),
		join_expression,
	),
);

export const join_expression = rule(() =>
	choice(
		bindsLike(JOIN_WITHOUT_CONDITION, sequence(table_ref, innerJoin(), table_ref)),
		sequence(table_ref, innerJoin(), table_ref, join_qual),
		sequence(table_ref, choice(k.LEFT, k.RIGHT), optional(k.OUTER), k.JOIN, table_ref, join_qual),
		sequence(table_ref, k.NATURAL, optional(choice(k.INNER, sequence(choice(k.LEFT, k.RIGHT), optional(k.OUTER)))), k.JOIN, table_ref),
	),
);

/** JOIN, INNER JOIN, CROSS JOIN and STRAIGHT_JOIN: an inner join, with ON or USING or without them. The words stand in the join. */
function innerJoin() {
	return choice(k.JOIN, sequence(choice(k.INNER, k.CROSS), k.JOIN), k.STRAIGHT_JOIN);
}

export const join_qual = rule(() => choice(sequence(k.ON, expression), sequence(k.USING, name_list_in_parentheses)));

export const index_hint = rule(() =>
	sequence(
		choice(k.USE, k.IGNORE, k.FORCE),
		choice(k.INDEX, k.KEY),
		optional(sequence(k.FOR, choice(k.JOIN, sequence(choice(k.ORDER, k.GROUP), k.BY)))),
		'(',
		optional(list(choice(identifier, k.PRIMARY), { separator: ',' })),
		')',
	),
);

export const tablesample_clause = rule(() => sequence(k.TABLESAMPLE, choice(k.SYSTEM, k.BERNOULLI), '(', expression, ')'));

export const json_table_columns = rule(() => sequence('(', list(json_table_column, { separator: ',' }), ')'));
export const json_table_column = rule(() =>
	choice(
		sequence(identifier, k.FOR, k.ORDINALITY),
		sequence(identifier, json_column_type, optional(k.EXISTS), k.PATH, string_constant, optional(json_on_conditions)),
		sequence(k.NESTED, k.PATH, string_constant, k.COLUMNS, json_table_columns),
	),
);

/** The column types of JSON_TABLE. The rules for data definition can widen it to all data types. */
export const json_column_type = rule(() =>
	choice(
		sequence(choice(k.INT, k.INTEGER, k.BIGINT, k.SMALLINT, k.TINYINT, k.MEDIUMINT), optional(k.UNSIGNED)),
		sequence(choice(k.VARCHAR, k.NVARCHAR, k.VARBINARY, k.CHAR, k.NCHAR, k.BINARY, sequence(k.NATIONAL, choice(k.CHAR, k.VARCHAR))), optional(sequence('(', t.NUM, ')')), column_charset),
		sequence(choice(k.TEXT, k.TINYTEXT, k.MEDIUMTEXT, k.LONGTEXT), column_charset),
		choice(k.JSON, k.DATE, k.DATETIME, k.TIME, k.TIMESTAMP, k.YEAR, k.DOUBLE, k.FLOAT, k.BLOB),
		sequence(k.DECIMAL, optional(choice(sequence('(', t.NUM, ')'), sequence('(', t.NUM, ',', t.NUM, ')')))),
	),
);
export const column_charset = rule(() => sequence(optional(export_charset), optional(sequence(k.COLLATE, encoding_name))));

export const where_clause = rule(() => optional(sequence(k.WHERE, expression)));

export const group_clause = rule(() => optional(sequence(k.GROUP, k.BY, list(group_by_item, { separator: ',' }), optional(sequence(k.WITH, k.ROLLUP)))));
export const group_by_item = rule(() =>
	choice(
		expression,
		sequence('(', ')'),
		sequence(choice(k.ROLLUP, k.CUBE), '(', list(expression, { separator: ',' }), ')'),
		sequence(k.GROUPING, k.SETS, '(', list(group_by_item, { separator: ',' }), ')'),
	),
);

export const having_clause = rule(() => optional(sequence(k.HAVING, expression)));
export const window_clause = rule(() => optional(sequence(k.WINDOW, list(window_definition, { separator: ',' }))));
export const window_definition = rule(() => sequence(identifier, k.AS, '(', window_specification, ')'));
export const qualify_clause = rule(() => optional(sequence(k.QUALIFY, expression)));

export const sort_clause = rule(() => sequence(k.ORDER, k.BY, list(sortby, { separator: ',' })));
export const sortby = rule(() => sequence(expression, optional(choice(k.ASC, k.DESC))));

export const select_limit = rule(() => sequence(k.LIMIT, limit_value, optional(choice(sequence(',', limit_value), sequence(k.OFFSET, limit_value)))));
/** A number, a parameter, or the name of a local variable or a parameter of a stored program. */
export const limit_value = rule(() => choice(t.NUM, t.PARAM_MARKER, identifier));

export const for_locking_item = rule(() =>
	choice(
		sequence(k.FOR, choice(k.UPDATE, k.SHARE), optional(sequence(k.OF, list(qualified_name, { separator: ',' }))), optional(choice(k.NOWAIT, sequence(k.SKIP, k.LOCKED)))),
		sequence(k.LOCK, k.IN, k.SHARE, k.MODE),
	),
);

/** `VALUES ROW(...), ROW(...)`. */
export const values_clause = rule(() => sequence(k.VALUES, list(sequence(k.ROW, '(', optional(value_list), ')'), { separator: ',' })));
