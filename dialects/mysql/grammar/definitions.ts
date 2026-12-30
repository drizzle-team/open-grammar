// Databases, views, tablespaces, log file groups, servers, spatial reference systems, resource groups, DROP, RENAME
// and TRUNCATE, and the options of data definition, from the manual pages of these statements.
import { choice, continueRule, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { definer_clause } from './accounts.ts';
import { expression, not_keyword, string_constant } from './expressions.ts';
import { function_call, function_name } from './functions.ts';
import * as k from './keywords.ts';
import { encoding_name, identifier, name_list_in_parentheses, qualified_name } from './names.ts';
import { export_option, select_statement } from './queries.ts';
import { statement } from './statements.ts';
import * as t from './tokens.ts';

export const definition_statements = continueRule(statement, () =>
	choice(
		create_database_statement,
		alter_database_statement,
		create_view_statement,
		alter_view_statement,
		drop_object_statement,
		drop_index_statement,
		rename_table_statement,
		truncate_statement,
		create_tablespace_statement,
		alter_tablespace_statement,
		logfile_group_statement,
		drop_server_statement,
		create_server_statement,
		alter_server_statement,
		create_spatial_reference_system_statement,
		drop_spatial_reference_system_statement,
		create_resource_group_statement,
		alter_resource_group_statement,
	));

export const if_exists_clause = rule(() => sequence(k.IF, k.EXISTS));
export const if_not_exists_clause = rule(() => sequence(k.IF, not_keyword, k.EXISTS));

export const create_database_statement = rule(() =>
	sequence(
		k.CREATE,
		choice(k.DATABASE, k.SCHEMA),
		optional(if_not_exists_clause),
		identifier,
		optional(definition_option_list),
	)
);

/**
 * Without a name, ALTER DATABASE changes the default database. A word after DATABASE that is not reserved is the name,
 * so the first option of the form without a name starts with a reserved word.
 */
export const alter_database_statement = rule(() =>
	sequence(
		k.ALTER,
		choice(k.DATABASE, k.SCHEMA),
		choice(
			sequence(identifier, definition_option_list),
			sequence(leading_database_option, optional(sequence(optional(','), definition_option_list))),
		),
	)
);

export const create_view_statement = rule(() =>
	sequence(k.CREATE, optional(view_modifier_list), view_kind, optional(if_not_exists_clause), view_definition)
);

export const alter_view_statement = rule(() =>
	sequence(k.ALTER, optional(view_modifier_list), view_kind, view_definition)
);

/** A view, a JSON duality view of 9.x, or a materialized view of 9.x with MATERIALIZED among the modifiers. */
export const view_kind = rule(() => choice(k.VIEW, sequence(k.JSON, optional(k.RELATIONAL), k.DUALITY, k.VIEW)));

export const view_definition = rule(() =>
	sequence(
		qualified_name,
		optional(name_list_in_parentheses),
		k.AS,
		select_statement,
		optional(sequence(t.WITH_CHECK_OPTION, optional(choice(k.CASCADED, k.LOCAL)), k.CHECK, k.OPTION)),
	)
);

/** The words before VIEW. A grammar check decides which words each statement takes, and in which order. */
export const view_modifier_list = rule(() =>
	list(
		choice(
			sequence(k.OR, k.REPLACE),
			sequence(k.ALGORITHM, '=', choice(k.UNDEFINED, k.MERGE, k.TEMPTABLE)),
			definer_clause,
			sequence(k.SQL, k.SECURITY, choice(k.DEFINER, k.INVOKER)),
			k.MATERIALIZED,
		),
	)
);

/** A grammar check decides which options each form takes. An undo tablespace needs its data file. */
export const create_tablespace_statement = rule(() =>
	sequence(
		k.CREATE,
		choice(
			sequence(k.TABLESPACE, identifier, optional(datafile_clause)),
			sequence(k.UNDO, k.TABLESPACE, identifier, datafile_clause),
		),
		optional(tablespace_option_list),
	)
);
export const datafile_clause = rule(() => sequence(k.ADD, k.DATAFILE, t.STRING_LITERAL));

/** An undo tablespace can only be set active or inactive. */
export const alter_tablespace_statement = rule(() =>
	sequence(
		k.ALTER,
		choice(
			sequence(
				k.TABLESPACE,
				identifier,
				choice(
					sequence(choice(k.ADD, k.DROP), k.DATAFILE, t.STRING_LITERAL, optional(tablespace_option_list)),
					tablespace_option_list,
				),
			),
			sequence(k.UNDO, k.TABLESPACE, identifier, k.SET, choice(k.ACTIVE, k.INACTIVE), optional(tablespace_option_list)),
		),
	)
);

/** CREATE LOGFILE GROUP and ALTER LOGFILE GROUP, which add one undo file. */
export const logfile_group_statement = rule(() =>
	sequence(
		choice(k.CREATE, k.ALTER),
		k.LOGFILE,
		k.GROUP,
		identifier,
		k.ADD,
		k.UNDOFILE,
		t.STRING_LITERAL,
		optional(tablespace_option_list),
	)
);

/** Two options can follow each other with or without a comma. */
export const tablespace_option_list = rule(() =>
	choice(
		tablespace_option,
		sequence(tablespace_option_list, tablespace_option),
		sequence(tablespace_option_list, ',', tablespace_option),
	)
);
export const tablespace_option = rule(() =>
	choice(
		definition_option,
		sequence(k.USE, k.LOGFILE, k.GROUP, identifier),
		sequence(k.RENAME, k.TO, identifier),
		sequence(k.SET, choice(k.ACTIVE, k.INACTIVE)),
		k.NO_WAIT,
	)
);

/** The name of a server can be a string. */
export const create_server_statement = rule(() =>
	sequence(k.CREATE, k.SERVER, server_name, k.FOREIGN, k.DATA, k.WRAPPER, server_name, server_option_list)
);
export const alter_server_statement = rule(() => sequence(k.ALTER, k.SERVER, server_name, server_option_list));
export const drop_server_statement = rule(() => sequence(k.DROP, k.SERVER, optional(if_exists_clause), server_name));
export const server_name = rule(() => choice(identifier, t.STRING_LITERAL));

/** A grammar check decides that PORT takes a number and the other options take a string. */
export const server_option_list = rule(() =>
	sequence(
		k.OPTIONS,
		'(',
		list(
			sequence(
				choice(k.HOST, k.DATABASE, k.USER, k.PASSWORD, k.SOCKET, k.OWNER, k.PORT),
				choice(t.STRING_LITERAL, t.NUM, t.DECIMAL_NUMBER),
			),
			{ separator: ',' },
		),
		')',
	)
);

/**
 * A grammar check reports an attribute given twice, a missing NAME or DEFINITION, a bad name and an SRID out of range,
 * as the servers do.
 */
export const create_spatial_reference_system_statement = rule(() =>
	sequence(
		k.CREATE,
		// OR REPLACE is not an optional part, because CREATE SPATIAL can also start CREATE SPATIAL INDEX.
		choice(sequence(k.OR, k.REPLACE, k.SPATIAL), k.SPATIAL),
		k.REFERENCE,
		k.SYSTEM,
		optional(if_not_exists_clause),
		srid_value,
		optional(
			list(
				choice(
					sequence(choice(k.NAME, k.DEFINITION, k.DESCRIPTION), t.STRING_LITERAL),
					sequence(k.ORGANIZATION, t.STRING_LITERAL, k.IDENTIFIED, k.BY, t.NUM),
				),
			),
		),
	)
);

export const drop_spatial_reference_system_statement = rule(() =>
	sequence(k.DROP, k.SPATIAL, k.REFERENCE, k.SYSTEM, optional(if_exists_clause), srid_value)
);

export const srid_value = rule(() => choice(t.NUM, t.HEX_NUMBER));

/** The attributes come in a fixed order, as the servers take them. */
export const create_resource_group_statement = rule(() =>
	sequence(
		k.CREATE,
		k.RESOURCE,
		k.GROUP,
		identifier,
		k.TYPE,
		optional(equals_sign),
		choice(k.SYSTEM, k.USER),
		optional(vcpu_clause),
		optional(thread_priority_clause),
		optional(choice(k.ENABLE, k.DISABLE)),
	)
);
export const alter_resource_group_statement = rule(() =>
	sequence(
		k.ALTER,
		k.RESOURCE,
		k.GROUP,
		identifier,
		optional(vcpu_clause),
		optional(thread_priority_clause),
		optional(choice(k.ENABLE, k.DISABLE)),
		optional(k.FORCE),
	)
);
export const vcpu_clause = rule(() =>
	sequence(k.VCPU, optional(equals_sign), list(sequence(t.NUM, optional(sequence('-', t.NUM))), { separator: ',' }))
);
export const thread_priority_clause = rule(() =>
	sequence(k.THREAD_PRIORITY, optional(equals_sign), optional('-'), t.NUM)
);

/** `:=` can stand for the `=` of an option, as the servers take it. */
export const equals_sign = rule(() => choice('=', t.ASSIGN));

/** The DROP statements that name their objects. A grammar check decides which kind takes a list, which options and IF EXISTS. */
export const drop_object_statement = rule(() =>
	sequence(
		k.DROP,
		drop_object_kind,
		optional(if_exists_clause),
		list(qualified_name, { separator: ',' }),
		optional(drop_option_list),
	)
);

export const drop_object_kind = rule(() =>
	choice(
		sequence(optional(k.TEMPORARY), choice(k.TABLE, k.TABLES)),
		k.VIEW,
		k.DATABASE,
		k.SCHEMA,
		sequence(optional(k.UNDO), k.TABLESPACE),
		sequence(k.LOGFILE, k.GROUP),
		sequence(k.RESOURCE, k.GROUP),
	)
);

export const drop_option_list = rule(() => list(choice(k.RESTRICT, k.CASCADE, k.FORCE, definition_option)));

export const drop_index_statement = rule(() =>
	sequence(k.DROP, k.INDEX, identifier, k.ON, qualified_name, optional(definition_option_list))
);

export const rename_table_statement = rule(() =>
	sequence(
		k.RENAME,
		choice(k.TABLE, k.TABLES),
		list(sequence(qualified_name, k.TO, qualified_name), { separator: ',' }),
	)
);

export const truncate_statement = rule(() => sequence(k.TRUNCATE, optional(k.TABLE), qualified_name));

export const duality_functions = continueRule(function_call, () => duality_object);

/**
 * `JSON_DUALITY_OBJECT([WITH (annotations)] 'key': value, ...)` of a JSON duality view in 9.x, from the manual page of
 * CREATE JSON DUALITY VIEW. The name is not a keyword, so a grammar check rejects any other function name.
 */
export const duality_object = rule(() =>
	sequence(
		function_name,
		'(',
		choice(
			duality_pair_list,
			sequence(k.WITH, '(', list(duality_annotation, { separator: ',' }), ')', duality_pair_list),
			sequence(k.WITH, duality_annotation_list, duality_pair_list),
		),
		')',
	)
);
export const duality_pair_list = rule(() => list(duality_pair, { separator: ',' }));
export const duality_pair = rule(() => sequence(t.STRING_LITERAL, ':', expression));
/** Without parentheses, the annotations stand without commas. */
export const duality_annotation_list = rule(() => list(duality_annotation));
export const duality_annotation = rule(() => sequence(optional(k.NO), choice(k.INSERT, k.UPDATE, k.DELETE)));

/**
 * The options of tables, partitions, databases, tablespaces and log file groups, as `name [=] value`. A grammar check
 * decides which statement takes which names and which values each name takes. Two options can follow each other
 * with or without a comma.
 */
export const definition_option_list = rule(() =>
	choice(
		definition_option,
		sequence(definition_option_list, definition_option),
		sequence(definition_option_list, ',', definition_option),
	)
);

export const definition_option = rule(() =>
	choice(
		sequence(option_name, optional(equals_sign), option_value),
		sequence(k.STORAGE, choice(k.DISK, k.MEMORY)),
		sequence(k.START, k.TRANSACTION),
		k.WAIT,
		sequence(k.FILE_FORMAT, optional(equals_sign), '(', optional(file_format_option_list), ')'),
		sequence(k.FILES, optional(equals_sign), '(', list(file_specification, { separator: ',' }), ')'),
	)
);

/**
 * The format of the files of an external table in 9.x, from the HeatWave page "Lakehouse External Table SQL Syntax". The
 * options stand without commas.
 */
export const file_format_option_list = rule(() => list(file_format_option));
export const file_format_option = rule(() =>
	choice(
		sequence(choice(k.FORMAT, k.COMPRESSION), choice(identifier, t.STRING_LITERAL)),
		sequence(choice(sequence(choice(k.CHARACTER, k.CHAR), k.SET), k.CHARSET), encoding_name),
		sequence(k.HEADER, choice(k.ON, k.OFF)),
		sequence(
			choice(k.FIELDS, k.COLUMNS),
			list(choice(export_option, sequence(choice(k.DATE, k.TIME, k.DATETIME), k.FORMAT, t.STRING_LITERAL))),
		),
		sequence(k.LINES, k.TERMINATED, k.BY, t.STRING_LITERAL),
		sequence(k.IGNORE, t.NUM, choice(k.LINES, k.ROWS)),
	)
);

/** The files of an external table: a list of attributes for each, without commas between the attributes. */
export const file_specification = rule(() => list(file_attribute));
export const file_attribute = rule(() =>
	choice(
		sequence(choice(k.URI, k.URL, k.FILE_NAME, k.FILE_PATTERN, k.FILE_PREFIX), optional(equals_sign), t.STRING_LITERAL),
		sequence(choice(k.ALLOW_MISSING_FILES, k.STRICT_LOAD), optional(equals_sign), choice(t.NUM, k.DEFAULT)),
	)
);

export const leading_database_option = rule(() => sequence(reserved_option_name, optional(equals_sign), option_value));

/** The names that start with a reserved word. */
export const reserved_option_name = rule(() =>
	choice(
		sequence(k.DEFAULT, choice(sequence(choice(k.CHARACTER, k.CHAR), k.SET), k.CHARSET, k.COLLATE, k.ENCRYPTION)),
		sequence(choice(k.CHARACTER, k.CHAR), k.SET),
		k.COLLATE,
		sequence(k.INDEX, k.DIRECTORY),
		k.UNION,
		sequence(k.READ, k.ONLY),
	)
);

export const option_name = rule(() =>
	choice(
		reserved_option_name,
		k.AUTOEXTEND_SIZE,
		k.AUTO_INCREMENT,
		k.AVG_ROW_LENGTH,
		k.CHARSET,
		k.ENCRYPTION,
		k.CHECKSUM,
		k.TABLE_CHECKSUM,
		k.COMMENT,
		k.COMPRESSION,
		k.CONNECTION,
		sequence(k.DATA, k.DIRECTORY),
		k.DELAY_KEY_WRITE,
		sequence(optional(k.STORAGE), k.ENGINE),
		k.ENGINE_ATTRIBUTE,
		k.SECONDARY_ENGINE,
		k.SECONDARY_ENGINE_ATTRIBUTE,
		k.INSERT_METHOD,
		k.KEY_BLOCK_SIZE,
		k.MAX_ROWS,
		k.MIN_ROWS,
		k.PACK_KEYS,
		k.PASSWORD,
		k.ROW_FORMAT,
		k.STATS_AUTO_RECALC,
		k.STATS_PERSISTENT,
		k.STATS_SAMPLE_PAGES,
		k.TABLESPACE,
		k.ALGORITHM,
		k.LOCK,
		k.FILE_BLOCK_SIZE,
		k.EXTENT_SIZE,
		k.INITIAL_SIZE,
		k.MAX_SIZE,
		k.NODEGROUP,
		k.UNDO_BUFFER_SIZE,
		k.REDO_BUFFER_SIZE,
		k.ALLOW_MISSING_FILES,
		k.STRICT_LOAD,
		k.VERIFY_KEY_CONSTRAINTS,
		k.AUTO_REFRESH,
		k.AUTO_REFRESH_SOURCE,
	)
);

/**
 * A value: a name, a string, a number, DEFAULT, NULL, or a list of tables for UNION. A grammar check decides which
 * kinds each option takes, and rejects a signed number and ON, which no option takes, at the name of the option.
 */
export const option_value = rule(() =>
	choice(
		identifier,
		string_constant,
		t.NUM,
		t.DECIMAL_NUMBER,
		t.FLOAT_NUMBER,
		t.HEX_NUMBER,
		sequence(choice('-', '+'), choice(t.NUM, t.DECIMAL_NUMBER, t.FLOAT_NUMBER)),
		k.ON,
		k.DEFAULT,
		k.NULL,
		k.BINARY,
		sequence('(', optional(list(qualified_name, { separator: ',' })), ')'),
	)
);
