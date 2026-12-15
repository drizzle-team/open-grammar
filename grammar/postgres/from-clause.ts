// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { bindsLike, choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { expr_list } from './expression-parts.ts';
import { a_expr, b_expr, c_expr, func_expr_windowless, xmlexists_argument } from './expressions.ts';
import {
	json_behavior_clause_opt, json_format_clause, json_on_error_clause_opt, json_passing_clause_opt,
	json_quotes_clause_opt, json_value_expr, json_wrapper_behavior,
} from './json.ts';
import { ColId, ColLabel, Sconst, func_name, name, name_list, qualified_name } from './names.ts';
import { select_with_parens } from './queries.ts';
import { opt_collate_clause } from './statements-alter-table.ts';
import { cursor_name } from './statements-cursors.ts';
import { Typename } from './types.ts';
import {
	AS, COLUMNS, CROSS, CURRENT, DEFAULT, EXISTS, FOR, FROM, FULL, IDENTIFIER, INNER, JOIN, JSON_TABLE, LATERAL, LEFT,
	NATURAL, NESTED, NOT, NULL, OF, ON, ONLY, ORDINALITY, OUTER, PATH, REPEATABLE, RIGHT, ROWS, TABLESAMPLE, UNARY_MINUS,
	USING, WHERE, WITH_BEFORE_TIME_OR_ORDINALITY, XMLNAMESPACES, XMLTABLE,
} from './tokens.ts';

// gram.y line 13868
export const from_clause = rule(() => optional(sequence(FROM, from_list)));

// gram.y line 13873
export const from_list = rule(() => list(table_ref, { separator: ',' }));

/*
 * table_ref is where an alias clause can be attached.
 */
// gram.y line 13881
export const table_ref = rule(() => choice(
	sequence(relation_expr, opt_alias_clause),
	sequence(relation_expr, opt_alias_clause, tablesample_clause),
	sequence(func_table, func_alias_clause),
	sequence(LATERAL, func_table, func_alias_clause),
	sequence(xmltable, opt_alias_clause),
	sequence(LATERAL, xmltable, opt_alias_clause),
	sequence(select_with_parens, opt_alias_clause),
	sequence(LATERAL, select_with_parens, opt_alias_clause),
	joined_table,
	sequence('(', joined_table, ')', alias_clause),
	sequence(json_table, opt_alias_clause),
	sequence(LATERAL, json_table, opt_alias_clause),
));

// gram.y line 13989
export const joined_table = rule(() => choice(
	sequence('(', joined_table, ')'),
	sequence(table_ref, CROSS, JOIN, table_ref),
	sequence(table_ref, join_type, JOIN, table_ref, join_qual),
	sequence(table_ref, JOIN, table_ref, join_qual),
	sequence(table_ref, NATURAL, join_type, JOIN, table_ref),
	sequence(table_ref, NATURAL, JOIN, table_ref),
));

// gram.y line 14080
export const alias_clause = rule(() => choice(
	sequence(AS, ColId, '(', name_list, ')'),
	sequence(AS, ColId),
	sequence(ColId, '(', name_list, ')'),
	ColId,
));

// gram.y line 14105
export const opt_alias_clause = rule(() => optional(alias_clause));

/*
 * The alias clause after JOIN ... USING only accepts the AS ColId spelling,
 * per SQL standard.  (The grammar could parse the other variants, but they
 * don't seem to be useful, and it might lead to parser problems in the
 * future.)
 */
// gram.y line 14115
export const opt_alias_clause_for_join_using = rule(() => optional(sequence(AS, ColId)));

/*
 * func_alias_clause can include both an Alias and a coldeflist, so we make it
 * return a 2-element list that gets disassembled by calling production.
 */
// gram.y line 14129
export const func_alias_clause = rule(() => optional(choice(
	alias_clause,
	sequence(AS, '(', TableFuncElementList, ')'),
	sequence(AS, ColId, '(', TableFuncElementList, ')'),
	sequence(ColId, '(', TableFuncElementList, ')'),
)));

// gram.y line 14158
export const join_type = rule(() => choice(
	sequence(FULL, opt_outer),
	sequence(LEFT, opt_outer),
	sequence(RIGHT, opt_outer),
	INNER,
));

/* OUTER is just noise... */
// gram.y line 14165
export const opt_outer = rule(() => optional(OUTER));

// gram.y line 14181
export const join_qual = rule(() => choice(
	sequence(USING, '(', name_list, ')', opt_alias_clause_for_join_using),
	sequence(ON, a_expr),
));

// gram.y line 14192
export const relation_expr = rule(() => choice(qualified_name, extended_relation_expr));

// gram.y line 14206
export const extended_relation_expr = rule(() => choice(
	sequence(qualified_name, '*'),
	sequence(ONLY, qualified_name),
	sequence(ONLY, '(', qualified_name, ')'),
));

// gram.y line 14231
export const relation_expr_list = rule(() => list(relation_expr, { separator: ',' }));

/*
 * Given "UPDATE foo set set ...", we have to decide without looking any
 * further ahead whether the first "set" is an alias or the UPDATE's SET
 * keyword.  Since "set" is allowed as a column name both interpretations
 * are feasible.  We resolve the shift/reduce conflict by giving the first
 * relation_expr_opt_alias production a higher precedence than the SET token
 * has, causing the parser to prefer to reduce, in effect assuming that the
 * SET is not an alias.
 */
// gram.y line 14246
export const relation_expr_opt_alias = rule(() => choice(
	bindsLike(UNARY_MINUS, relation_expr),
	sequence(relation_expr, ColId),
	sequence(relation_expr, AS, ColId),
));

/*
 * TABLESAMPLE decoration in a FROM item
 */
// gram.y line 14271
export const tablesample_clause = rule(() => sequence(TABLESAMPLE, func_name, '(', expr_list, ')', opt_repeatable_clause));

// gram.y line 14285
export const opt_repeatable_clause = rule(() => optional(sequence(REPEATABLE, '(', a_expr, ')')));

/*
 * func_table represents a function invocation in a FROM list. It can be
 * a plain function call, like "foo(...)", or a ROWS FROM expression with
 * one or more function calls, "ROWS FROM (foo(...), bar(...))",
 * optionally with WITH ORDINALITY attached.
 * In the ROWS FROM syntax, a column definition list can be given for each
 * function, for example:
 *     ROWS FROM (foo() AS (foo_res_a text, foo_res_b text),
 *                bar() AS (bar_res_a text, bar_res_b text))
 * It's also possible to attach a column definition list to the RangeFunction
 * as a whole, but that's handled by the table_ref production.
 */
// gram.y line 14302
export const func_table = rule(() => choice(
	sequence(func_expr_windowless, opt_ordinality),
	sequence(ROWS, FROM, '(', rowsfrom_list, ')', opt_ordinality),
));

// gram.y line 14326
export const rowsfrom_item = rule(() => sequence(func_expr_windowless, opt_col_def_list));

// gram.y line 14330
export const rowsfrom_list = rule(() => list(rowsfrom_item, { separator: ',' }));

// gram.y line 14335
export const opt_col_def_list = rule(() => optional(sequence(AS, '(', TableFuncElementList, ')')));

// gram.y line 14339
export const opt_ordinality = rule(() => optional(sequence(WITH_BEFORE_TIME_OR_ORDINALITY, ORDINALITY)));

// gram.y line 14344
export const where_clause = rule(() => optional(sequence(WHERE, a_expr)));

/* variant for UPDATE and DELETE */
// gram.y line 14350
export const where_or_current_clause = rule(() => optional(choice(
	sequence(WHERE, a_expr),
	sequence(WHERE, CURRENT, OF, cursor_name),
)));

// gram.y line 14365
export const OptTableFuncElementList = rule(() => optional(TableFuncElementList));

// gram.y line 14370
export const TableFuncElementList = rule(() => list(TableFuncElement, { separator: ',' }));

// gram.y line 14381
export const TableFuncElement = rule(() => sequence(ColId, Typename, opt_collate_clause));

/*
 * XMLTABLE
 */
// gram.y line 14405
export const xmltable = rule(() => choice(
	sequence(XMLTABLE, '(', c_expr, xmlexists_argument, COLUMNS, xmltable_column_list, ')'),
	sequence(XMLTABLE, '(', XMLNAMESPACES, '(', xml_namespace_list, ')', ',', c_expr, xmlexists_argument, COLUMNS, xmltable_column_list, ')'),
));

// gram.y line 14431
export const xmltable_column_list = rule(() => list(xmltable_column_el, { separator: ',' }));

// gram.y line 14435
export const xmltable_column_el = rule(() => choice(
	sequence(ColId, Typename),
	sequence(ColId, Typename, xmltable_column_option_list),
	sequence(ColId, FOR, ORDINALITY),
));

// gram.y line 14520
export const xmltable_column_option_list = rule(() => list(xmltable_column_option_el));

// gram.y line 14527
export const xmltable_column_option_el = rule(() => choice(
	sequence(IDENTIFIER, b_expr),
	sequence(DEFAULT, b_expr),
	sequence(NOT, NULL),
	NULL,
	sequence(PATH, b_expr),
));

// gram.y line 14547
export const xml_namespace_list = rule(() => list(xml_namespace_el, { separator: ',' }));

// gram.y line 14554
export const xml_namespace_el = rule(() => choice(sequence(b_expr, AS, ColLabel), sequence(DEFAULT, b_expr)));

// gram.y line 14573
export const json_table = rule(() => sequence(JSON_TABLE, '(', json_value_expr, ',', a_expr, json_table_path_name_opt, json_passing_clause_opt, COLUMNS, '(', json_table_column_definition_list, ')', json_on_error_clause_opt, ')'));

// gram.y line 14601
export const json_table_path_name_opt = rule(() => optional(sequence(AS, name)));

// gram.y line 14606
export const json_table_column_definition_list = rule(() => list(json_table_column_definition, { separator: ',' }));

// gram.y line 14613
export const json_table_column_definition = rule(() => choice(
	sequence(ColId, FOR, ORDINALITY),
	sequence(ColId, Typename, json_table_column_path_clause_opt, json_wrapper_behavior, json_quotes_clause_opt, json_behavior_clause_opt),
	sequence(ColId, Typename, json_format_clause, json_table_column_path_clause_opt, json_wrapper_behavior, json_quotes_clause_opt, json_behavior_clause_opt),
	sequence(ColId, Typename, EXISTS, json_table_column_path_clause_opt, json_on_error_clause_opt),
	sequence(NESTED, path_opt, Sconst, COLUMNS, '(', json_table_column_definition_list, ')'),
	sequence(NESTED, path_opt, Sconst, AS, name, COLUMNS, '(', json_table_column_definition_list, ')'),
));

// gram.y line 14707
export const path_opt = rule(() => optional(PATH));

// gram.y line 14712
export const json_table_column_path_clause_opt = rule(() => optional(sequence(PATH, Sconst)));
