// INSERT, UPDATE, DELETE, MERGE, BULK INSERT, INSERT BULK, TRUNCATE TABLE and the statements of text and image
// columns.
import { choice, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { argument, argument_list, condition, expression } from './expressions.ts';
import * as k from './keywords.ts';
import { column_list, name, qualified_name } from './names.ts';
import { option_list } from './options.ts';
import { execute_statement, simple_value } from './programs.ts';
import {
	assignment_operator,
	compound_assignment_operator,
	from_clause,
	option_clause,
	rowset_function,
	select_body,
	select_with_parens,
	table_alias,
	table_hints,
	table_ref,
	target_list,
	values_clause,
	where_or_current_clause,
} from './queries.ts';
import * as t from './tokens.ts';

/** TOP of INSERT, UPDATE, DELETE and MERGE, which needs brackets. */
export const write_top_clause = rule(() =>
	sequence(k.TOP, choice(sequence('(', expression, ')'), select_with_parens), optional(k.PERCENT))
);

/** The table that a statement writes: a name, a table variable, or a rowset function such as OPENQUERY. */
export const write_target = rule(() => choice(qualified_name, t.VARIABLE, rowset_function));

/** The target of UPDATE and DELETE, which can also be a function that returns a table. */
export const change_target = rule(() =>
	choice(write_target, sequence(qualified_name, '(', optional(argument_list), ')'))
);

export const insert_statement = rule(() =>
	sequence(
		k.INSERT,
		optional(write_top_clause),
		optional(k.INTO),
		write_target,
		optional(table_hints),
		optional(insert_columns),
		optional(output_clause),
		insert_source,
		optional(option_clause),
	)
);
/** The columns of an INSERT, with the columns of a graph such as `$from_id`. */
export const insert_columns = rule(() => sequence('(', list(insert_column, { separator: ',' }), ')'));
export const insert_column = rule(() =>
	choice(qualified_name, t.PSEUDO_COLUMN, sequence(qualified_name, '.', t.PSEUDO_COLUMN))
);
export const insert_source = rule(() =>
	choice(values_clause, select_body, execute_statement, sequence(k.DEFAULT, k.VALUES))
);

/** `OUTPUT inserted.*, deleted.a [INTO target (columns)]`, also twice: once INTO a table and once to the client. */
export const output_clause = rule(() => choice(output_part, sequence(output_part, output_part)));
export const output_part = rule(() =>
	sequence(k.OUTPUT, target_list, optional(sequence(k.INTO, write_target, optional(column_list))))
);

export const update_statement = rule(() =>
	sequence(
		k.UPDATE,
		optional(write_top_clause),
		change_target,
		optional(table_hints),
		k.SET,
		set_clause_list,
		optional(output_clause),
		optional(from_clause),
		optional(where_or_current_clause),
		optional(option_clause),
	)
);
export const set_clause_list = rule(() => list(set_clause, { separator: ',' }));
/** `column = value`, `@v = column = value`, `column += value`, and the methods of a column, such as `c.WRITE(...)`. */
export const set_clause = rule(() =>
	choice(
		sequence(qualified_name, assignment_operator, argument),
		sequence(t.PSEUDO_COLUMN, '=', argument),
		sequence(t.VARIABLE, '=', argument),
		sequence(t.VARIABLE, compound_assignment_operator, argument),
		sequence(t.VARIABLE, '=', qualified_name, assignment_operator, argument),
		sequence(qualified_name, '(', optional(argument_list), ')'),
	)
);

export const delete_statement = rule(() =>
	sequence(
		k.DELETE,
		optional(write_top_clause),
		optional(k.FROM),
		change_target,
		optional(table_hints),
		optional(output_clause),
		optional(from_clause),
		optional(where_or_current_clause),
		optional(option_clause),
	)
);

export const merge_statement = rule(() =>
	sequence(
		k.MERGE,
		optional(write_top_clause),
		optional(k.INTO),
		write_target,
		optional(table_hints),
		optional(table_alias),
		k.USING,
		table_ref,
		k.ON,
		condition,
		list(merge_when_clause),
		optional(output_clause),
		optional(option_clause),
	)
);
export const merge_when_clause = rule(() =>
	choice(
		sequence(k.WHEN, k.MATCHED, optional(sequence(k.AND, condition)), k.THEN, merge_action),
		sequence(
			k.WHEN,
			k.NOT,
			k.MATCHED,
			optional(sequence(k.BY, choice(k.TARGET, k.SOURCE))),
			optional(sequence(k.AND, condition)),
			k.THEN,
			merge_action,
		),
	)
);
export const merge_action = rule(() =>
	choice(
		sequence(k.UPDATE, k.SET, set_clause_list),
		k.DELETE,
		sequence(k.INSERT, optional(insert_columns), values_clause),
		sequence(k.INSERT, optional(insert_columns), k.DEFAULT, k.VALUES),
	)
);

export const bulk_insert_statement = rule(() =>
	sequence(
		k.BULK,
		k.INSERT,
		qualified_name,
		k.FROM,
		choice(t.STRING, name),
		optional(sequence(k.WITH, '(', option_list, ')')),
	)
);
export const insert_bulk_statement = rule(() =>
	sequence(
		k.INSERT,
		k.BULK,
		qualified_name,
		optional(
			sequence(
				'(',
				list(sequence(name, name, optional(sequence('(', list(t.INTEGER, { separator: ',' }), ')'))), {
					separator: ',',
				}),
				')',
			),
		),
		optional(sequence(k.WITH, '(', option_list, ')')),
	)
);

export const truncate_statement = rule(() =>
	sequence(k.TRUNCATE, k.TABLE, qualified_name, optional(sequence(k.WITH, '(', option_list, ')')))
);

/** READTEXT, WRITETEXT and UPDATETEXT of text, ntext and image columns. */
export const text_statement = rule(() =>
	choice(
		sequence(k.READTEXT, qualified_name, simple_value, simple_value, simple_value, optional(k.HOLDLOCK)),
		sequence(
			k.WRITETEXT,
			optional(k.BULK),
			qualified_name,
			simple_value,
			optional(sequence(k.WITH, k.LOG)),
			simple_value,
		),
		sequence(
			k.UPDATETEXT,
			optional(k.BULK),
			qualified_name,
			simple_value,
			simple_value,
			simple_value,
			optional(sequence(k.WITH, k.LOG)),
			optional(sequence(simple_value, optional(simple_value))),
		),
	)
);
