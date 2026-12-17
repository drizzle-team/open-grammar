// INSERT, the lightweight DELETE and UPDATE, as ParserInsertQuery, ParserDeleteQuery and ParserUpdateQuery read them.
import { bindsLike, choice, continueRule, list, nothing, optional, rule, sequence } from '../../../generator/rules.ts';
import { element, expression, function_arguments } from './expressions.ts';
import * as k from './keywords.ts';
import { name, qualified_name } from './names.ts';
import { format_clause, PART_END, select_no_parens, select_statement, select_with_parens, settings_clause, with_clause } from './queries.ts';
import { setting_list } from './sessions.ts';
import { non_query_statement } from './statements.ts';
import { in_partition, on_cluster } from './tables.ts';
import * as t from './tokens.ts';

/**
 * `INSERT INTO [TABLE] target [(columns)] [FROM INFILE ...] [SETTINGS ...]` and then VALUES, FORMAT or a query. The
 * lexer gives the inline data after VALUES or after the name of the format as one token.
 */
export const insert_statement = rule(() =>
	sequence(
		optional(with_clause),
		k.INSERT,
		k.INTO,
		optional(k.TABLE),
		insert_target,
		insert_columns,
		optional(sequence(k.RETURNING, select_with_parens)),
		optional(sequence(t.FROM_INFILE, t.STRING, optional(sequence(k.COMPRESSION, t.STRING)))),
		settings_clause,
		insert_source,
	),
);
/**
 * The columns in brackets. A query in brackets after the table is the query of the INSERT and not a list of columns, as
 * the upstream parser reads it when the columns fail, so this rule holds it too.
 */
export const insert_columns = rule(() =>
	choice(bindsLike(PART_END, nothing), sequence('(', optional(sequence(list(element, { separator: ',' }), optional(','))), ')'), sequence('(', select_no_parens, ')'), sequence('(', select_with_parens, ')')),
);
export const insert_target = rule(() => choice(qualified_name, sequence(k.FUNCTION, name, '(', function_arguments, ')', optional(sequence(k.PARTITION, k.BY, expression)))));
export const insert_source = rule(() =>
	choice(
		bindsLike(PART_END, nothing),
		sequence(k.VALUES, settings_clause, optional(t.INSERT_DATA)),
		sequence(format_clause, settings_clause, optional(t.INSERT_DATA)),
		sequence(select_statement, insert_format),
	),
);

/** FORMAT after the query of an INSERT. It belongs to the INSERT and not to an EXPLAIN around it. */
export const insert_format = rule(() => choice(bindsLike(PART_END, nothing), sequence(format_clause, optional(t.INSERT_DATA))));

/** `DELETE FROM table [ON CLUSTER c] [IN PARTITION p] WHERE expr [SETTINGS ...]`. */
export const delete_statement = rule(() =>
	sequence(k.DELETE, k.FROM, qualified_name, optional(on_cluster), optional(in_partition), k.WHERE, expression, settings_clause),
);

/** `UPDATE table [ON CLUSTER c] SET a = expr, ... [IN PARTITION p] WHERE expr [SETTINGS ...]`. */
export const update_statement = rule(() =>
	sequence(
		k.UPDATE,
		qualified_name,
		optional(on_cluster),
		k.SET,
		assignment_list,
		optional(in_partition),
		k.WHERE,
		expression,
		settings_clause,
	),
);
export const assignment_list = rule(() => list(sequence(name, '=', expression), { separator: ',' }));

export const writeStatements = continueRule(non_query_statement, () => choice(insert_statement, delete_statement, update_statement));
