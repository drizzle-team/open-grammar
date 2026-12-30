// INSERT, REPLACE, UPDATE and DELETE, from the manual pages of these statements.
import { bindsLike, choice, list, nothing, optional, rule, sequence } from '../../../generator/rules.ts';
import { expression, value_list } from './expressions.ts';
import * as k from './keywords.ts';
import { alias_clause, column_ref, identifier, name_list_in_parentheses, qualified_name } from './names.ts';
import {
	from_list,
	modifier_list,
	QUICK_OMITTED,
	select_limit,
	select_statement,
	sort_clause,
	where_clause,
	with_clause,
} from './queries.ts';
import * as t from './tokens.ts';

export const insert_statement = rule(() =>
	sequence(
		k.INSERT,
		insert_target,
		insert_rest,
		optional(sequence(k.ON, k.DUPLICATE, k.KEY, k.UPDATE, set_clause_list)),
	)
);

/** REPLACE takes the rows of INSERT. A grammar check rejects the row alias, which REPLACE does not have. */
export const replace_statement = rule(() => sequence(k.REPLACE, insert_target, insert_rest));

export const insert_target = rule(() =>
	sequence(
		optional(t.HINT),
		optional(modifier_list),
		optional(k.INTO),
		qualified_name,
		optional(sequence(k.PARTITION, name_list_in_parentheses)),
	)
);

export const insert_rest = rule(() =>
	choice(
		sequence(choice(k.VALUES, k.VALUE), list(insert_row, { separator: ',' }), optional(row_alias)),
		sequence(insert_column_list, choice(k.VALUES, k.VALUE), list(insert_row, { separator: ',' }), optional(row_alias)),
		sequence(k.SET, set_clause_list, optional(row_alias)),
		select_statement,
		sequence(insert_column_list, select_statement),
	)
);

export const insert_row = rule(() => sequence('(', optional(value_list), ')'));

/** The columns of INSERT. The list can be empty, and a column can have the name of its table. */
export const insert_column_list = rule(() => sequence('(', optional(list(column_ref, { separator: ',' })), ')'));

/** `AS alias [(columns)]` for the new row in ON DUPLICATE KEY UPDATE. */
export const row_alias = rule(() => sequence(k.AS, identifier, optional(name_list_in_parentheses)));

export const set_clause_list = rule(() => list(set_clause, { separator: ',' }));
export const set_clause = rule(() => sequence(column_ref, choice('=', t.ASSIGN), choice(expression, k.DEFAULT)));

export const update_statement = rule(() =>
	sequence(
		optional(with_clause),
		k.UPDATE,
		optional(t.HINT),
		optional(modifier_list),
		from_list,
		k.SET,
		set_clause_list,
		where_clause,
		optional(sort_clause),
		optional(select_limit),
	)
);

export const delete_statement = rule(() =>
	sequence(optional(with_clause), k.DELETE, optional(t.HINT), optional(modifier_list), delete_quick, delete_rest)
);

/** QUICK, then more words. QUICK is a keyword that some versions do not reserve, so it has its own place. */
export const delete_quick = rule(() =>
	choice(bindsLike(QUICK_OMITTED, nothing), sequence(k.QUICK, optional(modifier_list)))
);

export const delete_rest = rule(() =>
	choice(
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
	)
);

/** A table that a DELETE of several tables deletes from: `t`, `t.*`, `db.t` or `db.t.*`. */
export const delete_target = rule(() =>
	choice(qualified_name, sequence(identifier, '.', '*'), sequence(identifier, '.', identifier, '.', '*'))
);
