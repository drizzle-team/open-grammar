// The operators, the functions with a syntax of their own, and the parts of queries that SingleStore adds, from the
// pages SQL Command Syntax, CAST or CONVERT, Using JSON, Vector Type, MATCH, HIGHLIGHT, SELECT, PIVOT, EXCEPT and MINUS,
// TO_QUERY, COLLECT, SCALAR, ARRAY and the examples of TABLE() on the SELECT page (dialects/singlestore/sources.md).
import {
	addAlternatives,
	addPrecedence,
	choice,
	left,
	list,
	optional,
	replaceRule,
	rule,
	sequence,
	token,
} from '../../../../generator/rules.ts';
import { expression, expression_list, operand, string_constant } from '../../../mysql/grammar/expressions.ts';
import { function_call } from '../../../mysql/grammar/functions.ts';
import { new_keyword } from '../../../mysql/grammar/keywords.ts';
import * as k from '../../../mysql/grammar/keywords.ts';
import {
	alias_clause,
	column_ref,
	identifier,
	name_list_in_parentheses,
	qualified_name,
	target_alias,
} from '../../../mysql/grammar/names.ts';
import { parameter_type } from '../../../mysql/grammar/programs.ts';
import {
	export_option,
	from_list,
	group_by_item,
	select_into,
	select_limit,
	select_no_parens,
	select_tail_part,
	select_with_parens,
	sortby,
	table_ref,
	where_clause,
} from '../../../mysql/grammar/queries.ts';
import { modifier_list } from '../../../mysql/grammar/queries.ts';
import * as t from '../../../mysql/grammar/tokens.ts';
import {
	delete_rest,
	delete_target,
	insert_rest,
	insert_statement,
	insert_target,
	set_clause_list,
} from '../../../mysql/grammar/writes.ts';
import * as s from './keywords.ts';
import { store_setting } from './tables.ts';

/** `::`, the JSON key after a value, as in `data::address::city`. */
export const JSON_EXTRACT_PATH_OPERATOR = token('JSON_EXTRACT_PATH_OPERATOR');
/** `::$`, the JSON key as a string. */
export const JSON_STRING_OPERATOR = token('JSON_STRING_OPERATOR');
/** `::%`, the JSON key as a number. */
export const JSON_NUMBER_OPERATOR = token('JSON_NUMBER_OPERATOR');
/** `::?`, a path of keys that JSON_MATCH_ANY matches. */
export const JSON_MATCH_OPERATOR = token('JSON_MATCH_OPERATOR');
/** `:>`, the cast to a data type. */
export const CAST_OPERATOR = token('CAST_OPERATOR');
/** `!:>`, the cast that always succeeds. */
export const FORCED_CAST_OPERATOR = token('FORCED_CAST_OPERATOR');
/** `<*>`, DOT_PRODUCT of two vectors. */
export const DOT_PRODUCT_OPERATOR = token('DOT_PRODUCT_OPERATOR');
/** `<->`, EUCLIDEAN_DISTANCE of two vectors. */
export const EUCLIDEAN_DISTANCE_OPERATOR = token('EUCLIDEAN_DISTANCE_OPERATOR');
/**
 * The comma before `QUERY(` in COLLECT and SCALAR. A query before a comma could go on with a list, so the token filter
 * gives this token.
 */
export const QUERY_FIELDS_COMMA = token('QUERY_FIELDS_COMMA');
/** `=>`, between the name and the value of an argument of CALL and ECHO. */
export const NAMED_ARGUMENT_OPERATOR = token('NAMED_ARGUMENT_OPERATOR');

/**
 * The docs give no precedence of the new operators. Here the vector operators bind tighter than every operator of
 * MySQL, the casts tighter still, and the JSON keys and `[` of an array element bind tightest.
 */
export const expressionPrecedence = addPrecedence(
	left(DOT_PRODUCT_OPERATOR, EUCLIDEAN_DISTANCE_OPERATOR),
	left(CAST_OPERATOR, FORCED_CAST_OPERATOR),
	// RAISE, ELSIF and DO before `[` start an array and are no names of a variable whose element is set.
	left(s.RAISE, s.ELSIF, k.DO),
	// REBALANCE and RESTORE after EXPLAIN start EXPLAIN REBALANCE and EXPLAIN RESTORE REDUNDANCY, and name no table.
	left(k.RESTORE, s.REBALANCE),
	left(s.REDUNDANCY, k.PARTITIONS),
	// EXTENDED after SHOW AGGREGATORS, SHOW AGGREGATES and SHOW PARTITIONS belongs to the listing, which can go on with
	// FROM or ON, and is no filter.
	left(s.AGGREGATES, s.AGGREGATORS),
	left(k.EXTENDED),
	// COMPILE after KILL QUERY starts KILL QUERY COMPILE, and is no name of a column.
	left(s.COMPILE),
	left(t.NUM),
	// BEGIN after the variables of a DECLARE section starts the block, and is no name of one more variable.
	left(k.BEGIN),
	left(k.DECLARE),
	left(JSON_EXTRACT_PATH_OPERATOR, JSON_STRING_OPERATOR, JSON_NUMBER_OPERATOR, JSON_MATCH_OPERATOR, '['),
);

/** A key of a JSON value: a name, or a number in backticks, which the lexer reads as a name. */
export const json_key = rule(() => identifier);

/** A field of QUERY, RECORD and the second argument of COLLECT and SCALAR: a name and a data type. */
export const field_definition = rule(() =>
	sequence(identifier, parameter_type, optional(sequence(optional(k.NOT), k.NULL)))
);
export const field_definition_list = rule(() => list(field_definition, { separator: ',' }));

export const operands = addAlternatives(
	operand,
	sequence(operand, JSON_EXTRACT_PATH_OPERATOR, json_key),
	sequence(operand, JSON_STRING_OPERATOR, json_key),
	sequence(operand, JSON_NUMBER_OPERATOR, json_key),
	sequence(operand, JSON_MATCH_OPERATOR, column_ref),
	sequence(operand, CAST_OPERATOR, parameter_type),
	sequence(operand, FORCED_CAST_OPERATOR, parameter_type),
	// An array value `[1, 2]` and an element of an array `a[i]`, from the pages ARRAY and SQL Command Syntax.
	sequence('[', optional(expression_list), ']'),
	sequence(operand, '[', expression, ']'),
);

export const expressions = addAlternatives(
	expression,
	sequence(expression, DOT_PRODUCT_OPERATOR, expression),
	sequence(expression, EUCLIDEAN_DISTANCE_OPERATOR, expression),
);

/**
 * The new keywords stay names of functions, as `VERSION()` and `TEST()`, except the words that have a syntax of their own
 * before `(` in an expression.
 */
const ownSyntax = new Set([s.COLLECT, s.SCALAR, s.TO_QUERY, s.HIGHLIGHT, s.INSERT_ALL]);
export const functionNames = addAlternatives(new_keyword, ...Object.values(s).filter((word) => !ownSyntax.has(word)));

export const functionCalls = addAlternatives(
	function_call,
	// The version 2 form of full-text search, and HIGHLIGHT.
	sequence(k.MATCH, '(', k.TABLE, qualified_name, ')', k.AGAINST, '(', expression, ')'),
	sequence(s.HIGHLIGHT, '(', expression, ')', k.AGAINST, '(', expression, optional(sequence(',', expression)), ')'),
	// TO_QUERY takes a query, COLLECT and SCALAR a value of QUERY or a query with the fields of its rows.
	sequence(s.TO_QUERY, '(', choice(select_no_parens, expression), ')'),
	sequence(choice(s.COLLECT, s.SCALAR), '(', expression, ')'),
	sequence(
		choice(s.COLLECT, s.SCALAR),
		'(',
		select_no_parens,
		QUERY_FIELDS_COMMA,
		k.QUERY,
		'(',
		field_definition_list,
		')',
		')',
	),
);

export const nulls_order = rule(() => sequence(k.NULLS, choice(k.FIRST, k.LAST)));
export const duplicate_key_clause = rule(() =>
	choice(
		sequence(k.ON, k.DUPLICATE, k.KEY, k.UPDATE, set_clause_list),
		sequence(k.ON, k.DUPLICATE, k.KEY, k.DELETE, k.WHEN, expression, k.ELSE, k.UPDATE, set_clause_list),
	)
);

/** `WITH (name = value, ...)`: the hints after SELECT, and SAMPLE_RATIO after a table. */
export const hint_settings = rule(() =>
	sequence(k.WITH, '(', list(sequence(identifier, '=', hint_value), { separator: ',' }), ')')
);
export const hint_value = rule(() =>
	choice(t.NUM, t.DECIMAL_NUMBER, t.FLOAT_NUMBER, string_constant, identifier, k.TRUE, k.FALSE, k.ON)
);

/** The hints are an item of the list of the words after SELECT, as the first item or after another one. */
export const modifiers = addAlternatives(modifier_list, hint_settings, sequence(modifier_list, hint_settings));

/** `OPTION (name = value, ...)` after a query. */
export const query_options = rule(() =>
	sequence(k.OPTION, '(', list(sequence(identifier, '=', hint_value), { separator: ',' }), ')')
);
export const queryTail = addAlternatives(select_tail_part, query_options);

/** The format of the files of SELECT ... INTO: the fields and lines of CSV, or PARQUET. */
export const export_format = rule(() =>
	choice(
		sequence(k.FORMAT, s.PARQUET),
		sequence(choice(k.FIELDS, k.COLUMNS), list(export_option), optional(sequence(k.LINES, list(export_option)))),
		sequence(k.LINES, list(export_option)),
	)
);

/** The targets of SELECT ... INTO: object stores, Kafka, HDFS and a connection link. */
export const selectTargets = addAlternatives(
	select_into,
	sequence(
		k.INTO,
		choice(s.FS, k.S3, s.GCS, s.AZURE, s.HDFS),
		string_constant,
		optional(list(store_setting)),
		optional(export_format),
		optional(sequence(k.WITH, k.COMPRESSION)),
	),
	sequence(
		k.INTO,
		s.KAFKA,
		string_constant,
		optional(list(store_setting)),
		optional(sequence(s.KAFKA, k.KEY, identifier)),
		optional(export_format),
	),
	sequence(k.INTO, s.LINK, choice(t.IDENT, sequence(t.IDENT, '.', t.IDENT)), string_constant),
);

/**
 * A table function with its arguments, `TABLE(array)` with or without LATERAL, a table WITH (SAMPLE_RATIO = n) before or
 * after its alias, and PIVOT after a derived table.
 */
export const pivot_clause = rule(() =>
	sequence(
		s.PIVOT,
		'(',
		list(sequence(function_call, optional(target_alias)), { separator: ',' }),
		k.FOR,
		column_ref,
		k.IN,
		'(',
		expression_list,
		')',
		')',
		alias_clause,
	)
);

export const tableRefs = addAlternatives(
	table_ref,
	sequence(qualified_name, '(', optional(expression_list), ')', optional(alias_clause)),
	sequence(k.TABLE, '(', expression, ')', optional(alias_clause)),
	sequence(k.LATERAL, k.TABLE, '(', expression, ')', optional(alias_clause)),
	sequence(
		qualified_name,
		optional(sequence(k.PARTITION, name_list_in_parentheses)),
		optional(alias_clause),
		hint_settings,
		optional(alias_clause),
	),
	sequence(select_with_parens, alias_clause, pivot_clause),
);

// The parts of queries and writes from the pages SELECT, INSERT and DELETE.

/** `NULLS FIRST` and `NULLS LAST` after an item of ORDER BY, and `ORDER BY ALL`. */
export const sortItem = replaceRule(sortby, {
	expected: sequence(expression, optional(choice(k.ASC, k.DESC))),
	replacement: choice(
		sequence(expression, optional(choice(k.ASC, k.DESC)), optional(nulls_order)),
		sequence(k.ALL, optional(choice(k.ASC, k.DESC))),
	),
});
export const groupItems = addAlternatives(group_by_item, k.ALL);

/** `ON DUPLICATE KEY UPDATE` and `ON DUPLICATE KEY DELETE WHEN condition ELSE UPDATE ...` after INSERT. */
export const insertStatement = replaceRule(insert_statement, {
	expected: sequence(
		k.INSERT,
		insert_target,
		insert_rest,
		optional(sequence(k.ON, k.DUPLICATE, k.KEY, k.UPDATE, set_clause_list)),
	),
	replacement: sequence(k.INSERT, insert_target, insert_rest, optional(duplicate_key_clause)),
});

/** LIMIT after DELETE of the tables of a join. */
export const deleteRests = addAlternatives(
	delete_rest,
	sequence(list(delete_target, { separator: ',' }), k.FROM, from_list, where_clause, select_limit),
);
