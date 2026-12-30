// Tables, their columns and constraints, ALTER TABLE, indexes, statistics and types.
import { bindsLike, choice, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { condition, expression } from './expressions.ts';
import * as k from './keywords.ts';
import { column_list, name, name_list, qualified_name } from './names.ts';
import { option_list, phrase } from './options.ts';
import { nullability } from './programs.ts';
import { select_statement } from './queries.ts';
import { STATEMENT_END } from './statements.ts';
import * as t from './tokens.ts';
import { data_type } from './types.ts';
import { insert_column } from './writes.ts';

/** The columns and constraints of a table, in brackets. */
/** The columns and constraints of a table in brackets. A `,` can end the list. */
export const table_definition = rule(() => sequence('(', list(table_element, { separator: ',' }), optional(','), ')'));
export const table_element = rule(() =>
	choice(
		column_definition,
		table_constraint,
		table_index,
		sequence(k.PERIOD, t.FOR_SYSTEM_TIME, '(', name, ',', name, ')'),
	)
);

export const column_definition = rule(() =>
	choice(
		sequence(name, data_type, optional(column_options)),
		sequence(name, k.AS, expression, optional(column_options)),
		sequence(name, optional(column_options)),
	)
);
export const column_options = rule(() => list(column_option));
export const column_option = rule(() =>
	choice(
		k.NULL,
		sequence(k.NOT, k.NULL),
		sequence(k.IDENTITY, optional(sequence('(', expression, ',', expression, ')'))),
		sequence(k.NOT, k.FOR, k.REPLICATION),
		k.ROWGUIDCOL,
		sequence(k.COLLATE, name),
		k.PERSISTED,
		k.SPARSE,
		k.HIDDEN,
		k.FILESTREAM,
		sequence(k.MASKED, k.WITH, '(', option_list, ')'),
		sequence(k.ENCRYPTED, k.WITH, '(', option_list, ')'),
		sequence(k.GENERATED, k.ALWAYS, k.AS, name, choice(name, k.END)),
		sequence(k.NOT, k.ENFORCED),
		sequence(k.COLUMN_SET, k.FOR, k.ALL_SPARSE_COLUMNS),
		sequence(k.INDEX, name, optional(index_type), optional(column_list), optional(index_clauses)),
		sequence(optional(sequence(k.CONSTRAINT, name)), column_constraint),
	)
);
export const column_constraint = rule(() =>
	choice(
		sequence(
			choice(sequence(k.PRIMARY, k.KEY), k.UNIQUE),
			optional(index_type),
			optional(sequence('(', option_list, ')')),
			optional(constraint_clauses),
		),
		sequence(k.CHECK, optional(sequence(k.NOT, k.FOR, k.REPLICATION)), '(', condition, ')'),
		sequence(optional(sequence(k.FOREIGN, k.KEY, optional(column_list))), references_clause),
		sequence(k.DEFAULT, expression, optional(sequence(k.WITH, k.VALUES))),
	)
);
export const index_type = rule(() =>
	choice(
		k.CLUSTERED,
		k.NONCLUSTERED,
		k.COLUMNSTORE,
		sequence(choice(k.CLUSTERED, k.NONCLUSTERED), k.COLUMNSTORE),
		k.HASH,
		sequence(k.NONCLUSTERED, k.HASH),
	)
);
export const references_clause = rule(() =>
	sequence(k.REFERENCES, qualified_name, optional(column_list), optional(list(referential_action)))
);
export const referential_action = rule(() =>
	sequence(
		k.ON,
		choice(k.DELETE, k.UPDATE),
		choice(sequence(k.NO, k.ACTION), k.CASCADE, sequence(k.SET, k.NULL), sequence(k.SET, k.DEFAULT)),
	)
);

export const table_constraint = rule(() =>
	sequence(
		optional(sequence(k.CONSTRAINT, name)),
		choice(
			sequence(
				choice(sequence(k.PRIMARY, k.KEY), k.UNIQUE),
				optional(index_type),
				'(',
				option_list,
				')',
				optional(constraint_clauses),
				optional(sequence(k.NOT, k.ENFORCED)),
			),
			sequence(
				k.FOREIGN,
				k.KEY,
				optional(column_list),
				references_clause,
				optional(choice(sequence(k.NOT, k.FOR, k.REPLICATION), sequence(k.NOT, k.ENFORCED))),
			),
			sequence(k.CHECK, optional(sequence(k.NOT, k.FOR, k.REPLICATION)), '(', condition, ')'),
			sequence(k.DEFAULT, expression, k.FOR, name, optional(sequence(k.WITH, k.VALUES))),
			sequence(
				k.CONNECTION,
				'(',
				list(sequence(qualified_name, k.TO, qualified_name), { separator: ',' }),
				')',
				optional(sequence(k.ON, k.DELETE, k.CASCADE)),
			),
		),
	)
);
export const table_index = rule(() =>
	sequence(
		k.INDEX,
		name,
		optional(k.UNIQUE),
		optional(index_type),
		optional(sequence('(', option_list, ')')),
		optional(index_clauses),
	)
);

/** The clauses after the columns of an index or a constraint, in any order. A grammar check reads the names of the options. */
export const index_clauses = rule(() => list(index_clause));
export const index_clause = rule(() =>
	choice(
		sequence(k.INCLUDE, '(', list(insert_column, { separator: ',' }), ')'),
		sequence(k.WHERE, condition),
		sequence(k.WITH, '(', option_list, ')'),
		sequence(k.ON, '(', option_list, ')'),
		sequence(k.ON, storage),
		sequence(k.FILESTREAM_ON, storage),
		sequence(k.ORDER, column_list),
		sequence(
			k.USING,
			k.XML,
			k.INDEX,
			name,
			choice(k.FOR, t.FOR_PATH),
			optional(choice(name, sequence('(', option_list, ')'))),
		),
		sequence(k.USING, name),
		sequence(k.FOR, '(', option_list, ')'),
		sequence(k.KEY, k.INDEX, name),
	)
);
/** A filegroup, a partition scheme with its column, or the default filegroup. */
export const storage = rule(() => choice(name, k.PRIMARY, k.DEFAULT, sequence(name, '(', name_list, ')'), t.STRING));

export const create_table = rule(() =>
	sequence(
		k.CREATE,
		k.TABLE,
		qualified_name,
		choice(
			sequence(table_definition, optional(table_options)),
			sequence(table_definition, k.AS, choice(k.NODE, k.EDGE, k.FILETABLE), optional(table_options)),
			sequence(k.AS, choice(k.FILETABLE, k.NODE, k.EDGE), optional(table_options)),
			sequence(k.AS, select_statement),
			sequence(table_options, k.AS, select_statement),
			sequence(table_definition, table_options, k.AS, select_statement),
		),
	)
);
export const table_options = rule(() => list(table_option));
export const table_option = rule(() =>
	choice(
		sequence(k.ON, storage),
		sequence(k.TEXTIMAGE_ON, storage),
		sequence(k.FILESTREAM_ON, storage),
		sequence(k.WITH, '(', option_list, ')'),
		sequence(k.FEDERATED, k.ON, '(', option_list, ')'),
	)
);

export const alter_table = rule(() => sequence(k.ALTER, k.TABLE, qualified_name, alter_table_command));
export const alter_table_command = rule(() =>
	choice(
		sequence(k.ADD, list(table_element, { separator: ',' })),
		sequence(constraint_check, k.ADD, list(table_element, { separator: ',' })),
		sequence(choice(k.CHECK, k.NOCHECK), k.CONSTRAINT, choice(k.ALL, name_list)),
		sequence(constraint_check, choice(k.CHECK, k.NOCHECK), k.CONSTRAINT, choice(k.ALL, name_list)),
		sequence(alter_word, k.COLUMN, name, alter_column_action),
		sequence(k.ALTER, k.INDEX, name, phrase),
		sequence(choice(t.MERGE_RANGE, sequence(k.SPLIT, k.RANGE)), '(', expression, ')'),
		sequence(drop_word, list(drop_table_element, { separator: ',' })),
		sequence(choice(k.ENABLE, k.DISABLE), k.TRIGGER, choice(k.ALL, name_list)),
		sequence(choice(k.ENABLE, k.DISABLE), k.CHANGE_TRACKING, optional(sequence(k.WITH, '(', option_list, ')'))),
		sequence(choice(k.ENABLE, k.DISABLE), k.FILETABLE_NAMESPACE),
		sequence(
			k.SWITCH,
			optional(sequence(k.PARTITION, expression)),
			k.TO,
			qualified_name,
			optional(sequence(k.PARTITION, expression)),
			optional(sequence(k.WITH, '(', option_list, ')')),
		),
		sequence(t.SET_OPTIONS, '(', option_list, ')'),
		sequence(
			k.REBUILD,
			optional(sequence(k.PARTITION, '=', choice(k.ALL, expression))),
			optional(sequence(k.WITH, '(', option_list, ')')),
		),
	)
);
/** DROP of ALTER TABLE, which the filter gives as DROP_CLAUSE before a word that names no kind of object. */
export const drop_word = rule(() => choice(k.DROP, t.DROP_CLAUSE));
/** ALTER of ALTER TABLE ... ALTER COLUMN, which the filter gives as ALTER_CLAUSE before COLUMN. */
export const alter_word = rule(() => choice(k.ALTER, t.ALTER_CLAUSE));
export const constraint_check = rule(() => sequence(k.WITH, choice(k.CHECK, k.NOCHECK)));
export const alter_column_action = rule(() =>
	choice(
		sequence(data_type, optional(list(alter_column_option)), optional(sequence(k.WITH, '(', option_list, ')'))),
		sequence(
			choice(k.ADD, drop_word),
			choice(k.ROWGUIDCOL, k.PERSISTED, sequence(k.NOT, k.FOR, k.REPLICATION), k.SPARSE, k.HIDDEN, k.MASKED),
			optional(sequence(k.WITH, '(', option_list, ')')),
		),
	)
);
export const alter_column_option = rule(() =>
	choice(
		sequence(k.COLLATE, name),
		k.NULL,
		sequence(k.NOT, k.NULL),
		k.SPARSE,
		k.HIDDEN,
		k.ROWGUIDCOL,
		k.PERSISTED,
		k.FILESTREAM,
		sequence(choice(k.MASKED, k.ENCRYPTED), k.WITH, '(', option_list, ')'),
		sequence(k.COLUMN_SET, k.FOR, k.ALL_SPARSE_COLUMNS),
		sequence(k.GENERATED, k.ALWAYS, k.AS, name, choice(name, k.END)),
	)
);
export const drop_table_element = rule(() =>
	choice(
		sequence(
			optional(choice(k.CONSTRAINT, k.COLUMN)),
			optional(t.IF_EXISTS),
			name,
			optional(sequence(k.WITH, '(', option_list, ')')),
		),
		sequence(k.PERIOD, t.FOR_SYSTEM_TIME),
		sequence(k.INDEX, name),
	)
);

/** CREATE INDEX of every kind: the words before INDEX, such as UNIQUE CLUSTERED or COLUMNSTORE, are one list that a grammar check reads. */
export const create_index = rule(() =>
	choice(
		sequence(k.CREATE, optional(index_kind_list), k.INDEX, index_rest),
		sequence(k.CREATE, k.OR, k.ALTER, optional(index_kind_list), k.INDEX, index_rest),
	)
);
export const index_rest = rule(() =>
	choice(
		bindsLike(STATEMENT_END, sequence(index_name, k.ON, qualified_name)),
		bindsLike(STATEMENT_END, sequence(index_name, k.ON, qualified_name, index_columns)),
		bindsLike(STATEMENT_END, sequence(index_name, k.ON, qualified_name, create_index_clauses)),
		bindsLike(STATEMENT_END, sequence(index_name, k.ON, qualified_name, index_columns, create_index_clauses)),
		sequence(
			index_name,
			k.ON,
			qualified_name,
			index_columns,
			t.WITH_CTE,
			k.XMLNAMESPACES,
			'(',
			option_list,
			')',
			optional(create_index_clauses),
		),
	)
);
export const index_name = rule(() => optional(name));
/** The clauses of CREATE INDEX, also the old options without brackets, such as `WITH FILLFACTOR = 80, PAD_INDEX`. */
export const create_index_clauses = rule(() =>
	list(choice(index_clause, sequence(k.WITH, list(old_index_option, { separator: ',' }))))
);
/** An option of CREATE INDEX without brackets, such as `FILLFACTOR = 80`, `PAD_INDEX`, or `CHANGE_TRACKING OFF` of a full-text index. */
export const old_index_option = rule(() =>
	choice(
		old_option_words,
		sequence(old_option_words, '=', choice(t.INTEGER, name, k.OFF)),
		sequence(old_option_words, k.OFF),
	)
);
export const old_option_words = rule(() => list(choice(name, k.FILLFACTOR)));
/** The clauses of a constraint, with the old option `WITH FILLFACTOR = n`. */
export const constraint_clauses = rule(() =>
	list(choice(index_clause, sequence(k.WITH, k.FILLFACTOR, '=', t.INTEGER)))
);
export const index_columns = rule(() => sequence('(', option_list, ')'));
export const index_kind_list = rule(() => list(index_kind));
export const index_kind = rule(() => choice(name, k.UNIQUE, k.CLUSTERED, k.NONCLUSTERED, k.PRIMARY, k.XML, k.FULLTEXT));

export const create_statistics = rule(() =>
	sequence(
		k.CREATE,
		k.STATISTICS,
		name,
		k.ON,
		qualified_name,
		column_list,
		optional(sequence(k.WHERE, condition)),
		optional(sequence(k.WITH, phrase)),
	)
);
export const update_statistics = rule(() =>
	sequence(
		k.UPDATE,
		k.STATISTICS,
		qualified_name,
		optional(choice(name, sequence('(', name_list, ')'))),
		optional(sequence(k.WITH, phrase)),
	)
);

export const create_type = rule(() =>
	sequence(
		k.CREATE,
		k.TYPE,
		qualified_name,
		choice(
			sequence(k.FROM, data_type, optional(nullability)),
			sequence(k.AS, k.TABLE, table_definition, optional(sequence(k.WITH, '(', option_list, ')'))),
			sequence(k.EXTERNAL, k.NAME, qualified_name),
		),
	)
);
