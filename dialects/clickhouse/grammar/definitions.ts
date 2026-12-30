// CREATE, ATTACH, DROP, DETACH, TRUNCATE, UNDROP, RENAME and EXCHANGE of tables, views, databases, dictionaries and
// functions, as ParserCreateQuery, ParserDropQuery, ParserUndropQuery, ParserRenameQuery and ParserCreateFunctionQuery
// in src/Parsers read them.
import { bindsLike, choice, continueRule, list, nothing, optional, rule, sequence } from '../../../generator/rules.ts';
import { word_list } from './administration.ts';
import { constant, element_list, expression, function_call } from './expressions.ts';
import * as k from './keywords.ts';
import { name, name_or_parameter, qualified_name } from './names.ts';
import { order_by_element, PART_END, select_statement, settings_clause, table_function } from './queries.ts';
import { setting_list } from './sessions.ts';
import { non_query_statement, query_body } from './statements.ts';
import { if_exists, if_not_exists, on_cluster, projection_select, storage, table_elements } from './tables.ts';
import * as t from './tokens.ts';
import { data_type } from './types.ts';

/** CREATE, CREATE OR REPLACE, REPLACE or ATTACH before the kind of the object. */
export const create_head = rule(() =>
	choice(sequence(k.CREATE, optional(sequence(k.OR, k.REPLACE))), k.REPLACE, k.ATTACH)
);

export const qualified_name_list = rule(() => list(qualified_name, { separator: ',' }));

export const comment_clause = rule(() => sequence(k.COMMENT, t.STRING));

/** `CREATE TABLE name ...` with the columns, the storage, a query or a table to copy, and a comment. */
export const create_table_statement = rule(() =>
	sequence(
		create_head,
		optional(k.TEMPORARY),
		k.TABLE,
		optional(if_not_exists),
		qualified_name,
		optional(sequence(k.UUID, t.STRING)),
		optional(on_cluster),
		table_definition,
	)
);
export const table_definition = rule(() =>
	choice(
		bindsLike(PART_END, nothing),
		sequence('(', table_elements, ')', storage_part, optional(sql_security), optional(table_tail)),
		sequence(storage, optional(sql_security), optional(table_tail)),
		sequence(create_source, optional(comment_clause)),
		sequence(k.FROM, t.STRING, optional(sequence('(', table_elements, ')')), storage_part),
		comment_clause,
	)
);
/** A comment and the source of the table, in either order. */
export const table_tail = rule(() =>
	choice(
		comment_clause,
		sequence(create_source, optional(comment_clause)),
		sequence(comment_clause, create_source, optional(comment_clause)),
	)
);

/** The storage, where the clauses of the storage can follow. */
export const storage_part = rule(() => choice(bindsLike(PART_END, nothing), storage));

/** `AS query`, `AS table` or `AS table_function(...)`, with EMPTY or CLONE before AS. */
export const create_source = rule(() =>
	sequence(
		optional(choice(k.EMPTY, k.CLONE)),
		k.AS,
		choice(select_statement, sequence(qualified_name, storage_part), table_function),
	)
);

/** `DEFINER = user SQL SECURITY DEFINER | INVOKER | NONE`, in either part. */
export const sql_security = rule(() =>
	choice(
		sequence(k.DEFINER, '=', choice(name, k.CURRENT_USER)),
		sequence(k.SQL, k.SECURITY, choice(k.DEFINER, k.INVOKER, k.NONE)),
		sequence(k.DEFINER, '=', choice(name, k.CURRENT_USER), k.SQL, k.SECURITY, choice(k.DEFINER, k.INVOKER, k.NONE)),
	)
);

/** CREATE VIEW and CREATE MATERIALIZED VIEW. A grammar check decides which parts the kind of the view takes. */
export const create_view_statement = rule(() =>
	sequence(
		create_head,
		optional(view_prefix),
		k.VIEW,
		optional(if_not_exists),
		qualified_name,
		optional(sequence(k.UUID, t.STRING)),
		optional(on_cluster),
		optional(refresh_clause),
		optional(choice(sequence(k.TO, qualified_name), sequence(k.TO, k.INNER, k.UUID, t.STRING))),
		optional(sequence('(', table_elements, ')')),
		storage_part,
		optional(view_population),
		optional(sql_security),
		optional(comment_clause),
		k.AS,
		select_statement,
		optional(comment_clause),
	)
);
export const view_prefix = rule(() => choice(sql_security, view_kind, sequence(sql_security, view_kind)));
export const view_kind = rule(() => choice(k.MATERIALIZED, k.TEMPORARY));
export const view_population = rule(() => choice(k.POPULATE, k.EMPTY));

/** `REFRESH EVERY interval [OFFSET interval] | AFTER interval`, with RANDOMIZE FOR, DEPENDS ON, SETTINGS and APPEND. */
export const refresh_clause = rule(() =>
	sequence(
		k.REFRESH,
		choice(
			sequence(k.EVERY, refresh_interval, optional(sequence(k.OFFSET, refresh_interval))),
			sequence(k.AFTER, refresh_interval),
		),
		optional(sequence(k.RANDOMIZE, k.FOR, refresh_interval)),
		optional(depends_on),
		refresh_settings,
		optional(sequence(k.APPEND, optional(k.INCREMENTAL))),
	)
);
/** `DEPENDS ON name, ...`. A comma after it continues the list. */
export const depends_on = rule(() => bindsLike(PART_END, sequence(k.DEPENDS, k.ON, qualified_name_list)));

/** The SETTINGS of the refresh. SETTINGS after them belong to the storage. */
export const refresh_settings = rule(() => choice(bindsLike(PART_END, nothing), sequence(k.SETTINGS, setting_list)));
export const refresh_interval = rule(() => list(sequence(t.NUMBER, name)));

/** `CREATE DATABASE name [ENGINE = engine(args)] [SETTINGS ...] [COMMENT 'text']`. */
export const create_database_statement = rule(() =>
	sequence(
		create_head,
		k.DATABASE,
		optional(if_not_exists),
		name_or_parameter,
		optional(sequence(k.UUID, t.STRING)),
		optional(on_cluster),
		optional(sequence(k.ENGINE, optional('='), name, optional(sequence('(', optional(element_list), ')')))),
		settings_clause,
		optional(comment_clause),
	)
);

/** `CREATE DICTIONARY name (attributes) PRIMARY KEY ... SOURCE(...) LIFETIME(...) LAYOUT(...) ...`. */
export const create_dictionary_statement = rule(() =>
	sequence(
		create_head,
		k.DICTIONARY,
		optional(if_not_exists),
		qualified_name,
		optional(sequence(k.UUID, t.STRING)),
		optional(on_cluster),
		optional(
			sequence(
				'(',
				list(dictionary_attribute, { separator: ',' }),
				optional(','),
				')',
				dictionary_clauses,
				optional(comment_clause),
			),
		),
	)
);
export const dictionary_clauses = rule(() => choice(bindsLike(PART_END, nothing), list(dictionary_clause)));
export const dictionary_attribute = rule(() =>
	sequence(
		name,
		data_type,
		optional(
			list(
				choice(
					sequence(k.DEFAULT, expression),
					sequence(k.EXPRESSION, expression),
					k.HIERARCHICAL,
					k.BIDIRECTIONAL,
					k.INJECTIVE,
					k.IS_OBJECT_ID,
				),
			),
		),
	)
);
export const dictionary_clause = rule(() =>
	choice(
		sequence(k.PRIMARY, k.KEY, element_list),
		sequence(k.SOURCE, '(', key_value_function, ')'),
		sequence(k.LAYOUT, '(', key_value_function, ')'),
		sequence(k.LIFETIME, '(', choice(t.NUMBER, list(sequence(name, t.NUMBER))), ')'),
		sequence(k.RANGE, '(', list(sequence(name, name)), ')'),
		sequence(t.SETTINGS_BRACKET, '(', setting_list, ')'),
	)
);
/** `name(key value ...)`, the source and the layout of a dictionary. */
export const key_value_function = rule(() => choice(name, sequence(name, '(', optional(list(key_value_pair)), ')')));
export const key_value_pair = rule(() =>
	sequence(
		name,
		choice(
			constant,
			name,
			sequence('-', t.NUMBER),
			sequence(name, '(', optional(element_list), ')'),
			sequence('(', optional(list(key_value_pair)), ')'),
			sequence('[', optional(element_list), ']'),
		),
	)
);

/** `CREATE FUNCTION name AS (params) -> body`. */
export const create_function_statement = rule(() =>
	choice(
		sequence(create_head, k.FUNCTION, optional(if_not_exists), name, optional(on_cluster), k.AS, expression),
		sequence(create_head, k.FUNCTION, optional(if_not_exists), name, optional(on_cluster), k.LANGUAGE, word_list),
		sequence(k.DROP, k.FUNCTION, optional(if_exists), name, optional(on_cluster)),
	)
);

/**
 * DROP, DETACH and TRUNCATE of a database, a table, a view or a dictionary, and TRUNCATE ALL TABLES. A grammar check
 * decides which verb takes which object and how many names.
 */
export const drop_statement = rule(() =>
	choice(
		sequence(choice(k.DROP, k.DETACH, k.TRUNCATE), k.DATABASE, optional(drop_conditions), name_or_parameter, drop_tail),
		sequence(
			choice(k.DROP, k.DETACH, k.TRUNCATE),
			optional(k.TEMPORARY),
			choice(k.TABLE, k.VIEW, k.DICTIONARY),
			optional(drop_conditions),
			qualified_name_list,
			drop_tail,
		),
		sequence(k.TRUNCATE, optional(if_exists), qualified_name_list, drop_tail),
		sequence(
			k.TRUNCATE,
			optional(k.ALL),
			k.TABLES,
			k.FROM,
			optional(if_exists),
			name_or_parameter,
			optional(sequence(optional(t.NOT_LA), choice(k.LIKE, k.ILIKE), t.STRING)),
			drop_tail,
		),
	)
);
/** IF EXISTS, IF EMPTY, or both. */
export const drop_conditions = rule(() =>
	choice(if_exists, sequence(k.IF, k.EMPTY), sequence(if_exists, k.IF, k.EMPTY))
);
export const drop_tail = rule(() =>
	sequence(optional(on_cluster), optional(k.PERMANENTLY), optional(choice(k.SYNC, sequence(k.NO, k.DELAY))))
);

/** `UNDROP TABLE name [UUID 'uuid'] [ON CLUSTER c]`. */
export const undrop_statement = rule(() =>
	sequence(k.UNDROP, k.TABLE, qualified_name, optional(sequence(k.UUID, t.STRING)), optional(on_cluster))
);

/** RENAME and EXCHANGE of tables, dictionaries and databases. */
export const rename_statement = rule(() =>
	choice(
		sequence(
			k.RENAME,
			optional(choice(k.TABLE, k.DICTIONARY, k.DATABASE)),
			optional(if_exists),
			list(sequence(qualified_name, k.TO, qualified_name), { separator: ',' }),
			optional(on_cluster),
		),
		sequence(k.EXCHANGE, choice(k.TABLES, k.DICTIONARIES), qualified_name, k.AND, qualified_name, optional(on_cluster)),
	)
);

/** `CREATE [HYPOTHETICAL] INDEX [IF NOT EXISTS] name ON table (expr) TYPE type [GRANULARITY n]` and DROP INDEX. */
export const index_statement = rule(() =>
	choice(
		sequence(
			k.CREATE,
			optional(choice(k.HYPOTHETICAL, k.UNIQUE)),
			k.INDEX,
			optional(if_not_exists),
			name,
			k.ON,
			qualified_name,
			index_expression,
			optional(sequence(k.TYPE, data_type)),
			optional(sequence(k.GRANULARITY, t.NUMBER)),
		),
		sequence(
			k.DROP,
			optional(k.HYPOTHETICAL),
			choice(k.INDEX, k.PROJECTION),
			optional(if_exists),
			name,
			k.ON,
			qualified_name,
		),
		sequence(
			k.CREATE,
			k.HYPOTHETICAL,
			k.PROJECTION,
			optional(if_not_exists),
			name,
			k.ON,
			qualified_name,
			'(',
			projection_select,
			')',
			optional(sequence(k.WITH, t.SETTINGS_BRACKET, '(', setting_list, ')')),
		),
	)
);

/** The expression of CREATE INDEX: columns in brackets with an order, a call or a name. */
export const index_expression = rule(() =>
	choice(sequence('(', list(order_by_element, { separator: ',' }), ')'), function_call, name)
);

/** CREATE, ALTER and DROP of named collections, workloads and resources, with the words of their clauses. */
export const named_object_statement = rule(() =>
	choice(
		sequence(create_head, named_object, word_list),
		sequence(k.ALTER, named_object, word_list),
		sequence(k.DROP, named_object, word_list),
	)
);
export const named_object = rule(() => choice(sequence(k.NAMED, k.COLLECTION), k.WORKLOAD, k.RESOURCE, k.HANDLER));

export const definitionQueries = continueRule(
	query_body,
	() =>
		choice(
			create_table_statement,
			create_view_statement,
			create_database_statement,
			create_dictionary_statement,
			drop_statement,
			undrop_statement,
			rename_statement,
		),
);
export const definitionStatements = continueRule(
	non_query_statement,
	() => choice(create_function_statement, index_statement, named_object_statement),
);
