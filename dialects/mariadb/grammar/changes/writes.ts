// INSERT, REPLACE and DELETE of MariaDB, from the manual pages "INSERT...RETURNING", "REPLACE...RETURNING" and "DELETE".
import {
	addAlternatives,
	choice,
	list,
	optional,
	removeAlternatives,
	replaceRule,
	rule,
	sequence,
} from '../../../../generator/rules.ts';
import { expression } from '../../../mysql/grammar/expressions.ts';
import * as k from '../../../mysql/grammar/keywords.ts';
import { alias_clause, name_list_in_parentheses, qualified_name, target_alias } from '../../../mysql/grammar/names.ts';
import { from_list, select_limit, sort_clause, where_clause } from '../../../mysql/grammar/queries.ts';
import {
	delete_rest,
	delete_target,
	insert_column_list,
	insert_rest,
	insert_row,
	insert_statement,
	insert_target,
	replace_statement,
	row_alias,
	set_clause_list,
} from '../../../mysql/grammar/writes.ts';

/**
 * The rows of VALUES are a table value constructor, a query, as `values_clause` of `queries.ts` gives it, so the forms
 * of MySQL with rows of their own go. MariaDB has no row alias.
 */
export const rowsAsQuery = removeAlternatives(
	insert_rest,
	sequence(choice(k.VALUES, k.VALUE), list(insert_row, { separator: ',' }), optional(row_alias)),
	sequence(insert_column_list, choice(k.VALUES, k.VALUE), list(insert_row, { separator: ',' }), optional(row_alias)),
	sequence(k.SET, set_clause_list, optional(row_alias)),
);
export const setWithoutAlias = addAlternatives(insert_rest, sequence(k.SET, set_clause_list));

export const returning_clause = rule(() =>
	sequence(k.RETURNING, list(sequence(choice(expression, '*'), optional(target_alias)), { separator: ',' }))
);

export const insertReturning = replaceRule(insert_statement, {
	expected: sequence(
		k.INSERT,
		insert_target,
		insert_rest,
		optional(sequence(k.ON, k.DUPLICATE, k.KEY, k.UPDATE, set_clause_list)),
	),
	replacement: sequence(
		k.INSERT,
		insert_target,
		insert_rest,
		optional(sequence(k.ON, k.DUPLICATE, k.KEY, k.UPDATE, set_clause_list)),
		optional(returning_clause),
	),
});
export const replaceReturning = replaceRule(replace_statement, {
	expected: sequence(k.REPLACE, insert_target, insert_rest),
	replacement: sequence(k.REPLACE, insert_target, insert_rest, optional(returning_clause)),
});
/** DELETE of one table takes RETURNING. */
export const deleteReturning = replaceRule(delete_rest, {
	expected: choice(
		sequence(
			k.FROM,
			qualified_name,
			optional(alias_clause),
			optional(sequence(k.PARTITION, name_list_in_parentheses)),
			where_clause,
			optional(sort_clause),
			optional(select_limit),
		),
		sequence(list(delete_target, { separator: ',' }), k.FROM, from_list, where_clause),
		sequence(k.FROM, list(delete_target, { separator: ',' }), k.USING, from_list, where_clause),
	),
	replacement: choice(
		sequence(
			k.FROM,
			qualified_name,
			optional(alias_clause),
			optional(sequence(k.PARTITION, name_list_in_parentheses)),
			where_clause,
			optional(sort_clause),
			optional(select_limit),
			optional(returning_clause),
		),
		sequence(list(delete_target, { separator: ',' }), k.FROM, from_list, where_clause),
		sequence(k.FROM, list(delete_target, { separator: ',' }), k.USING, from_list, where_clause),
	),
});
