// Columns, the elements of a table, the storage clauses and ALTER, as ParserCreateQuery and ParserAlterQuery in
// src/Parsers read them. A column has one list of attributes, and a grammar check decides their order. The commands of
// ALTER share the forms `verb object [IF [NOT] EXISTS] name`, and a grammar check decides which objects CLEAR and
// MATERIALIZE take.
import { bindsLike, choice, continueRule, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { refresh_clause, sql_security } from './definitions.ts';
import {
	aliased_expression,
	element,
	element_list,
	expression,
	expression_list,
	query_parameter,
} from './expressions.ts';
import * as k from './keywords.ts';
import { name, name_list, name_or_parameter, qualified_name } from './names.ts';
import { PART_END, select_statement, settings_clause, sort_direction } from './queries.ts';
import { setting_list } from './sessions.ts';
import { query_body } from './statements.ts';
import * as t from './tokens.ts';
import { data_type } from './types.ts';

/** `ON CLUSTER name`. The name of a cluster can be a string. */
export const on_cluster = rule(() => sequence(k.ON, k.CLUSTER, choice(name, t.STRING)));

export const if_not_exists = rule(() => sequence(k.IF, k.NOT, k.EXISTS));
export const if_exists = rule(() => sequence(k.IF, k.EXISTS));

/** The partition of a command: an expression, `ID 'id'` or ALL. */
export const partition = rule(() =>
	choice(expression, sequence(k.ID, t.STRING), sequence(k.ID, query_parameter), k.ALL)
);

/** A column: the name, the type, and the attributes. ALTER can leave out the type. */
export const column_declaration = rule(() =>
	choice(
		sequence(column_name, optional(column_attributes)),
		sequence(column_name, data_type, optional(column_attributes)),
	)
);
/** A column name, with dots for the columns of a Nested column in ALTER. */
export const column_name = rule(() => choice(name, sequence(column_name, '.', name)));

/** The attributes after the type of a column. A grammar check decides their order and how often each stands. */
export const column_attributes = rule(() => list(column_attribute));
export const column_attribute = rule(() =>
	choice(
		k.NULL,
		sequence(k.NOT, k.NULL),
		sequence(k.COLLATE, name),
		sequence(k.DEFAULT, expression),
		sequence(k.MATERIALIZED, expression),
		sequence(k.ALIAS, expression),
		bindsLike(PART_END, k.EPHEMERAL),
		sequence(k.EPHEMERAL, expression),
		k.AUTO_INCREMENT,
		sequence(k.COMMENT, t.STRING),
		sequence(k.CODEC, '(', element_list, ')'),
		sequence(k.STATISTICS, '(', element_list, ')'),
		sequence(k.TTL, expression),
		sequence(k.PRIMARY, k.KEY),
		sequence(t.SETTINGS_BRACKET, '(', setting_list, ')'),
	)
);

/** An element of the list in brackets of CREATE TABLE: a column, an index, a constraint, a projection or a key. */
export const table_element = rule(() =>
	choice(
		column_declaration,
		sequence(k.INDEX, index_declaration),
		sequence(k.CONSTRAINT, constraint_declaration),
		sequence(k.PROJECTION, projection_declaration),
		sequence(k.CODEC, name, '(', element_list, ')'),
		sequence(k.CODEC, name, '.', name, '(', element_list, ')'),
		sequence(k.PRIMARY, k.KEY, expression),
		sequence(k.FOREIGN, k.KEY, expression, k.REFERENCES, qualified_name, expression, list(foreign_key_action)),
		sequence(k.FOREIGN, k.KEY, expression, k.REFERENCES, qualified_name, expression),
	)
);
export const table_elements = rule(() => sequence(list(table_element, { separator: ',' }), optional(',')));
export const foreign_key_action = rule(() =>
	sequence(
		k.ON,
		choice(k.DELETE, k.UPDATE),
		choice(k.RESTRICT, k.CASCADE, sequence(k.SET, k.NULL), sequence(k.NO, k.ACTION), sequence(k.SET, k.DEFAULT)),
	)
);

/** `name expr TYPE type(args) [GRANULARITY n]`. */
export const index_declaration = rule(() =>
	sequence(name, expression, k.TYPE, data_type, optional(sequence(k.GRANULARITY, t.NUMBER)))
);
/** `name CHECK expr` or `name ASSUME expr`. */
export const constraint_declaration = rule(() => sequence(name, choice(k.CHECK, k.ASSUME), expression));
/** `name (SELECT ...)` or `name INDEX expr TYPE type`, with `WITH SETTINGS (...)`. */
export const projection_declaration = rule(() =>
	sequence(
		name,
		choice(sequence('(', projection_select, ')'), sequence(k.INDEX, expression_list, k.TYPE, data_type)),
		optional(sequence(k.WITH, t.SETTINGS_BRACKET, '(', setting_list, ')')),
	)
);
/** The query of a projection: SELECT, GROUP BY and ORDER BY of the table, without FROM. */
export const projection_select = rule(() =>
	sequence(
		optional(sequence(k.WITH, list(element, { separator: ',' }))),
		k.SELECT,
		list(aliased_expression, { separator: ',' }),
		optional(sequence(k.WHERE, expression)),
		optional(sequence(k.GROUP, k.BY, expression_list)),
		optional(sequence(k.ORDER, k.BY, expression_list)),
	)
);

/** `ENGINE = name(args)` and the clauses of the storage, in any order. */
export const storage = rule(() =>
	choice(
		bindsLike(PART_END, engine_clause),
		bindsLike(PART_END, sequence(engine_clause, storage_clauses)),
		bindsLike(PART_END, storage_clauses),
	)
);
export const engine_clause = rule(() =>
	sequence(k.ENGINE, optional('='), name, optional(sequence('(', optional(element_list), ')')))
);
export const storage_clauses = rule(() =>
	choice(storage_clause, bindsLike(PART_END, sequence(storage_clauses, storage_clause)))
);
export const storage_clause = rule(() =>
	choice(
		sequence(k.PARTITION, k.BY, expression),
		sequence(k.PRIMARY, k.KEY, expression),
		sequence(k.ORDER, k.BY, expression, optional(sort_direction)),
		sequence(
			view_target_kind,
			optional(k.INNER),
			optional(sequence(k.UUID, t.STRING)),
			optional(sequence(k.COLUMNS, '(', table_elements, ')')),
			optional(engine_clause),
		),
		sequence(view_target_kind, qualified_name),
		sequence(k.SAMPLE, k.BY, expression),
		sequence(k.UNIQUE, k.KEY, expression),
		sequence(k.TTL, ttl_list),
		sequence(k.SETTINGS, setting_list),
	)
);

/** The tables that a TimeSeries table keeps its parts in. */
export const view_target_kind = rule(() =>
	choice(
		k.SAMPLES,
		k.DATA,
		sequence(k.RECENT, k.SAMPLES),
		k.TAGS,
		sequence(k.TIME, k.RANGES),
		sequence(k.METRIC, k.FAMILIES),
		k.METRICS,
	)
);

/** The TTL of a table: expressions with DELETE, RECOMPRESS, TO DISK, TO VOLUME or GROUP BY, and WHERE. */
export const ttl_list = rule(() => list(ttl_element, { separator: ',' }));
export const ttl_element = rule(() =>
	sequence(
		expression,
		optional(
			choice(
				k.DELETE,
				sequence(k.RECOMPRESS, k.CODEC, '(', element_list, ')'),
				sequence(k.TO, k.DISK, optional(if_exists), t.STRING),
				sequence(k.TO, k.VOLUME, optional(if_exists), t.STRING),
				bindsLike(PART_END, sequence(k.GROUP, k.BY, expression_list)),
				bindsLike(PART_END, sequence(k.GROUP, k.BY, expression_list, k.SET, assignments)),
			),
		),
		optional(sequence(k.WHERE, expression)),
	)
);

/** `ALTER TABLE name [ON CLUSTER c] command, ...` and ALTER of a database. */
export const alter_table_statement = rule(() =>
	choice(
		sequence(
			k.ALTER,
			optional(k.TEMPORARY),
			k.TABLE,
			qualified_name,
			optional(on_cluster),
			alter_commands,
			settings_clause,
		),
		sequence(k.ALTER, k.DATABASE, name_or_parameter, optional(on_cluster), alter_commands),
	)
);

/** The commands. MODIFY QUERY reads the rest of the statement, so it is the last command. */
export const alter_commands = rule(() =>
	choice(
		list(alter_command, { separator: ',' }),
		modify_query,
		sequence(list(alter_command, { separator: ',' }), ',', modify_query),
		sequence('(', modify_query, ')', optional(sequence(',', list(alter_command, { separator: ',' })))),
	)
);
export const modify_query = rule(() => sequence(k.MODIFY, k.QUERY, select_statement));

/** The place of a new column: FIRST or AFTER a column. */
export const column_position = rule(() => choice(k.FIRST, sequence(k.AFTER, column_name)));
export const in_partition = rule(() =>
	bindsLike(PART_END, sequence(t.IN_PARTITION, list(partition, { separator: ',' })))
);

/** The kinds of the objects of the commands of ALTER. */
export const alter_object = rule(() => choice(k.COLUMN, k.INDEX, k.PROJECTION, k.CONSTRAINT));

export const alter_command = rule(() =>
	choice(
		sequence(k.ADD, k.COLUMN, optional(if_not_exists), column_declaration, optional(column_position)),
		sequence(k.ADD, k.INDEX, optional(if_not_exists), index_declaration, optional(column_position)),
		sequence(k.ADD, k.PROJECTION, optional(if_not_exists), projection_declaration, optional(column_position)),
		sequence(k.ADD, k.CONSTRAINT, optional(if_not_exists), constraint_declaration),
		bindsLike(PART_END, sequence(k.ADD, k.STATISTICS, optional(if_not_exists), name_list, k.TYPE, element_list)),
		sequence(k.MODIFY, k.PROJECTION, optional(if_exists), projection_declaration),
		sequence(k.MODIFY, k.COLUMN, optional(if_exists), column_name, k.ADD, k.ENUM, k.VALUES, '(', element_list, ')'),
		sequence(k.MODIFY, sql_security),
		sequence(k.MODIFY, refresh_clause),
		sequence(k.MODIFY, k.CONSTRAINT, optional(if_exists), constraint_declaration),
		sequence('(', alter_command, ')'),
		bindsLike(PART_END, sequence(k.MODIFY, k.STATISTICS, name_list, k.TYPE, element_list)),
		sequence(
			choice(k.DROP, k.CLEAR, k.MATERIALIZE),
			alter_object,
			optional(if_exists),
			column_name,
			optional(in_partition),
		),
		bindsLike(PART_END, sequence(choice(k.DROP, k.CLEAR, k.MATERIALIZE), k.STATISTICS, optional(if_exists), name_list)),
		sequence(choice(k.CLEAR, k.MATERIALIZE), k.STATISTICS, optional(if_exists), name_list, in_partition),
		sequence(k.MODIFY, k.COLUMN, optional(if_exists), column_declaration, optional(column_position)),
		sequence(k.MODIFY, k.COLUMN, optional(if_exists), column_name, k.REMOVE, name),
		bindsLike(PART_END, sequence(k.MODIFY, k.COLUMN, optional(if_exists), name, k.MODIFY, k.SETTING, setting_list)),
		bindsLike(PART_END, sequence(k.MODIFY, k.COLUMN, optional(if_exists), name, k.RESET, k.SETTING, name_list)),
		sequence(k.ALTER, k.COLUMN, optional(if_exists), name, k.TYPE, data_type, optional(column_attributes)),
		sequence(k.RENAME, k.COLUMN, optional(if_exists), column_name, k.TO, column_name),
		sequence(k.COMMENT, k.COLUMN, optional(if_exists), column_name, t.STRING),
		sequence(k.MODIFY, k.ORDER, k.BY, expression),
		sequence(k.MODIFY, k.SAMPLE, k.BY, expression),
		sequence(k.REMOVE, k.SAMPLE, k.BY),
		bindsLike(PART_END, sequence(k.MODIFY, k.TTL, ttl_list)),
		sequence(k.REMOVE, k.TTL),
		sequence(k.MATERIALIZE, k.TTL, optional(in_partition)),
		bindsLike(PART_END, sequence(k.MODIFY, k.SETTING, setting_list)),
		bindsLike(PART_END, sequence(k.RESET, k.SETTING, name_list)),
		sequence(k.MODIFY, k.COMMENT, t.STRING),
		sequence(k.DELETE, optional(in_partition), k.WHERE, expression),
		sequence(k.UPDATE, assignments, optional(in_partition), k.WHERE, expression),
		sequence(k.DROP, optional(k.DETACHED), choice(k.PARTITION, k.PART), partition),
		sequence(k.FORGET, k.PARTITION, partition),
		sequence(
			choice(k.ATTACH, k.DETACH),
			choice(k.PARTITION, k.PART),
			partition,
			optional(sequence(k.FROM, qualified_name)),
		),
		sequence(k.REPLACE, k.PARTITION, partition, k.FROM, qualified_name),
		sequence(k.FETCH, choice(k.PARTITION, k.PART), partition, k.FROM, t.STRING),
		sequence(
			k.MOVE,
			k.PARTITION,
			partition,
			k.TO,
			choice(sequence(k.DISK, t.STRING), sequence(k.VOLUME, t.STRING), sequence(k.TABLE, qualified_name)),
		),
		sequence(
			k.MOVE,
			k.PART,
			partition,
			k.TO,
			choice(sequence(k.DISK, t.STRING), sequence(k.VOLUME, t.STRING), sequence(k.SHARD, t.STRING)),
		),
		sequence(
			choice(k.FREEZE, k.UNFREEZE),
			optional(sequence(k.PARTITION, partition)),
			optional(sequence(k.WITH, k.NAME, t.STRING)),
		),
		sequence(k.APPLY, k.DELETED, k.MASK, optional(in_partition)),
		sequence(k.APPLY, k.PATCHES, optional(in_partition)),
		sequence(k.REWRITE, k.PARTS, optional(in_partition)),
		sequence(k.EXECUTE, name, '(', optional(element_list), ')'),
	)
);

export const assignments = rule(() => list(sequence(name, '=', expression), { separator: ',' }));

export const tableStatements = continueRule(query_body, () => alter_table_statement);
