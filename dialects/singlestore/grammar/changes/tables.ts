// CREATE TABLE, ALTER TABLE, CREATE INDEX, CREATE PROJECTION, the data types and the data definition of databases and
// views, from the SingleStore pages CREATE TABLE, ALTER TABLE, CREATE PROJECTION, DROP PROJECTION, CREATE DATABASE,
// ALTER DATABASE, CREATE VIEW, OPTIMIZE TABLE, Vector Type, Geospatial Types and BSON Type
// (dialects/singlestore/sources.md).
import {
	addAlternatives,
	addPrecedence,
	bindsLike,
	choice,
	left,
	list,
	optional,
	precedenceName,
	removeAlternatives,
	replaceRule,
	rule,
	sequence,
} from '../../../../generator/rules.ts';
import { maintenance_option } from '../../../mysql/grammar/administration.ts';
import {
	create_database_statement,
	definition_option_list,
	drop_object_kind,
	equals_sign,
	if_exists_clause,
	if_not_exists_clause,
	option_name,
	option_value,
	view_modifier_list,
} from '../../../mysql/grammar/definitions.ts';
import { expression, string_constant } from '../../../mysql/grammar/expressions.ts';
import * as k from '../../../mysql/grammar/keywords.ts';
import { identifier, name_list, qualified_name } from '../../../mysql/grammar/names.ts';
import { type_name } from '../../../mysql/grammar/programs.ts';
import { select_statement } from '../../../mysql/grammar/queries.ts';
import { statement } from '../../../mysql/grammar/statements.ts';
import {
	alter_table_actions,
	alter_table_command,
	alter_table_command_list,
	alter_table_statement,
	column_attribute,
	column_definition,
	column_position,
	create_table_body,
	create_table_statement,
	index_method,
	index_option,
	index_option_list,
	index_type,
	key_part_list,
	table_constraint,
} from '../../../mysql/grammar/tables.ts';
import * as t from '../../../mysql/grammar/tokens.ts';
import { data_type } from '../../../mysql/grammar/types.ts';
import * as s from './keywords.ts';

/** Gives AUTO_INCREMENT without AS SEQUENCE a weaker binding than AS, so that AS after it starts AS SEQUENCE. */
export const AUTO_INCREMENT_ALONE = precedenceName('AUTO_INCREMENT_ALONE');
export const tablePrecedence = addPrecedence(left(AUTO_INCREMENT_ALONE), left(k.AS));

/** The words before TABLE that SingleStore adds: `[ROWSTORE] [REFERENCE | TEMPORARY | GLOBAL TEMPORARY]`. */
export const table_kind = rule(() =>
	choice(
		s.ROWSTORE,
		k.REFERENCE,
		sequence(k.GLOBAL, k.TEMPORARY),
		sequence(s.ROWSTORE, choice(k.REFERENCE, k.TEMPORARY, sequence(k.GLOBAL, k.TEMPORARY))),
	)
);

/** ROWSTORE and the kinds of a table before TABLE. */
export const tableStatement = replaceRule(create_table_statement, {
	expected: sequence(
		k.CREATE,
		choice(k.TABLE, sequence(k.TEMPORARY, k.TABLE), sequence(k.EXTERNAL, k.TABLE)),
		optional(if_not_exists_clause),
		qualified_name,
		create_table_body,
	),
	replacement: sequence(
		k.CREATE,
		choice(k.TABLE, sequence(k.TEMPORARY, k.TABLE), sequence(k.EXTERNAL, k.TABLE), sequence(table_kind, k.TABLE)),
		optional(if_not_exists_clause),
		qualified_name,
		create_table_body,
	),
});

/** `LIKE t WITH DEEP COPY` and `WITH SHALLOW COPY`. */
export const table_copy = rule(() => sequence(k.WITH, choice(s.DEEP, s.SHALLOW), s.COPY));
export const tableBodies = addAlternatives(
	create_table_body,
	sequence(k.LIKE, qualified_name, table_copy),
	sequence('(', k.LIKE, qualified_name, ')', table_copy),
);

/** A computed column: `name AS expression PERSISTED [type | AUTO]`. */
export const columnDefinitions = addAlternatives(
	column_definition,
	sequence(identifier, k.AS, expression, s.PERSISTED, optional(choice(data_type, k.AUTO))),
);

/** SHARD KEY and SORT KEY can have no columns, and so can KEY in `KEY () USING CLUSTERED COLUMNSTORE`. */
export const keyParts = addAlternatives(key_part_list, sequence('(', ')'));

export const tableConstraints = addAlternatives(
	table_constraint,
	sequence(s.SHARD, k.KEY, optional(index_type), key_part_list, optional(s.METADATA_ONLY), optional(index_option_list)),
	sequence(
		k.CONSTRAINT,
		s.SHARD,
		k.KEY,
		optional(index_type),
		key_part_list,
		optional(s.METADATA_ONLY),
		optional(index_option_list),
	),
	sequence(
		k.CONSTRAINT,
		identifier,
		s.SHARD,
		k.KEY,
		optional(index_type),
		key_part_list,
		optional(s.METADATA_ONLY),
		optional(index_option_list),
	),
	sequence(s.SORT, k.KEY, key_part_list),
	sequence(k.COLUMN, k.GROUP, optional(identifier), '(', '*', ')'),
	sequence(k.FULLTEXT, k.USING, s.VERSION, t.NUM, optional(identifier), key_part_list, optional(index_option_list)),
	sequence(k.VECTOR, choice(k.INDEX, k.KEY), optional(identifier), key_part_list, optional(index_option_list)),
	sequence(s.MULTI, k.VALUE, k.INDEX, optional(identifier), key_part_list, optional(index_option_list)),
);

export const indexMethods = addAlternatives(index_method, sequence(s.CLUSTERED, s.COLUMNSTORE));

/** `WITH (RESOLUTION = 8, ...)`, the settings of an index. */
export const index_settings = rule(() =>
	sequence(
		k.WITH,
		'(',
		list(sequence(identifier, '=', choice(t.NUM, t.DECIMAL_NUMBER, identifier, string_constant)), { separator: ',' }),
		')',
	)
);

/** The options of an index that SingleStore adds. */
export const indexOptions = addAlternatives(
	index_option,
	sequence(s.BUCKET_COUNT, optional(equals_sign), t.NUM),
	index_settings,
	sequence(s.UNENFORCED, optional(choice(s.RELY, s.NORELY))),
	sequence(s.INDEX_OPTIONS, optional('='), string_constant),
);

/** SPARSE, SERIES TIMESTAMP and `AUTO_INCREMENT AS SEQUENCE`. */
export const columnAttributes = addAlternatives(
	column_attribute,
	s.SPARSE,
	sequence(s.SERIES, k.TIMESTAMP),
	sequence(k.AUTO_INCREMENT, k.AS, s.SEQUENCE),
	bindsLike(AUTO_INCREMENT_ALONE, k.AUTO_INCREMENT),
);
export const autoIncrement = removeAlternatives(column_attribute, k.AUTO_INCREMENT);

export const dataTypes = addAlternatives(
	data_type,
	s.GEOGRAPHY,
	s.GEOGRAPHYPOINT,
	s.BSON,
	sequence(k.VECTOR, '(', t.NUM, ',', identifier, ')'),
);
export const typeNames = addAlternatives(type_name, s.GEOGRAPHY, s.GEOGRAPHYPOINT, s.BSON);

/**
 * The table options of SingleStore, `name = value`. The grammar check of the options holds their values, and COMPRESSION,
 * a name of MySQL, takes NONE and SPARSE there.
 */
export const optionNames = addAlternatives(
	option_name,
	s.AUTOSTATS_ENABLED,
	s.AUTOSTATS_CARDINALITY_MODE,
	s.AUTOSTATS_HISTOGRAM_MODE,
	s.AUTOSTATS_SAMPLING,
	s.BACKGROUND_MERGER,
);
export const optionValues = addAlternatives(option_value, k.TRUE, k.FALSE, k.CREATE, k.UPDATE);

/** `ALTER ONLINE TABLE`, and `TIMEOUT n` after the commands. A partition operation takes no TIMEOUT, because it can end with a name. */
export const alterTable = replaceRule(alter_table_statement, {
	expected: sequence(k.ALTER, k.TABLE, qualified_name, optional(alter_table_actions)),
	replacement: sequence(
		k.ALTER,
		optional(s.ONLINE),
		k.TABLE,
		qualified_name,
		optional(choice(alter_table_actions, sequence(alter_table_command_list, s.TIMEOUT, t.NUM))),
	),
});

/**
 * DROP COLUMN GROUP, MODIFY INDEX SET and UNDO POPULATION. ADD takes the new keys of a table as constraints. ADD of a
 * column has a form with COLUMN and one without it, so that no empty part comes before a new keyword such as SHARD,
 * which can also name a column.
 */
export const alterAddColumn = removeAlternatives(
	alter_table_command,
	sequence(k.ADD, optional(k.COLUMN), column_definition, optional(column_position)),
);
export const alterTableCommands = addAlternatives(
	alter_table_command,
	sequence(k.ADD, k.COLUMN, column_definition, optional(column_position)),
	sequence(k.ADD, column_definition, optional(column_position)),
	sequence(k.DROP, k.COLUMN, k.GROUP, identifier),
	// `CHANGE old new` renames a column without its definition.
	sequence(k.CHANGE, optional(k.COLUMN), identifier, identifier),
	sequence(
		k.MODIFY,
		choice(k.INDEX, k.KEY),
		identifier,
		k.SET,
		'(',
		list(sequence(identifier, '=', choice(t.NUM, identifier)), { separator: ',' }),
		')',
	),
	sequence(k.UNDO, s.POPULATION),
);

/** CREATE PROJECTION and DROP PROJECTION. The keys of a projection are SHARD KEY, SORT KEY and KEY. */
export const create_projection_statement = rule(() =>
	sequence(
		k.CREATE,
		s.PROJECTION,
		optional(if_not_exists_clause),
		identifier,
		'(',
		list(projection_key, { separator: ',' }),
		')',
		k.AS,
		select_statement,
	)
);
export const projection_key = rule(() =>
	choice(
		sequence(s.SHARD, k.KEY, key_part_list),
		sequence(s.SORT, k.KEY, key_part_list),
		sequence(k.KEY, key_part_list),
	)
);
export const drop_projection_statement = rule(() =>
	sequence(k.DROP, s.PROJECTION, optional(if_exists_clause), identifier, k.ON, qualified_name)
);

/** The options of OPTIMIZE TABLE in SingleStore. */
export const maintenanceOptions = addAlternatives(
	maintenance_option,
	k.FULL,
	k.FLUSH,
	s.FIX_ALTER,
	k.INDEX,
	sequence(s.VECTOR_INDEX, identifier),
	s.FIX_FULLTEXT,
	sequence(s.WARM, k.BLOB, k.CACHE, k.FOR, k.COLUMN, name_list),
);

export const database_part_list = rule(() => list(database_part));
export const database_part = rule(() =>
	choice(
		sequence(k.WITH, choice(s.SYNC, s.ASYNC), choice(s.DURABILITY, k.REPLICATION)),
		sequence(k.WITH, choice(s.SYNC, s.ASYNC), s.DURABILITY, choice(s.SYNC, s.ASYNC), k.REPLICATION),
		sequence(k.PARTITIONS, t.NUM, optional(definition_option_list)),
		sequence(s.SUB_PARTITIONS, t.NUM),
		sequence(choice(k.FOR, k.INTO, k.ON), object_store),
	)
);

/**
 * The parts of CREATE DATABASE after the name: the durability and replication, PARTITIONS, SUB_PARTITIONS, the object
 * store of a bottomless database, and the options of MySQL, such as the character set.
 */
export const createDatabase = replaceRule(create_database_statement, {
	expected: sequence(
		k.CREATE,
		choice(k.DATABASE, k.SCHEMA),
		optional(if_not_exists_clause),
		identifier,
		optional(definition_option_list),
	),
	replacement: sequence(
		k.CREATE,
		choice(k.DATABASE, k.SCHEMA),
		optional(if_not_exists_clause),
		identifier,
		optional(definition_option_list),
		optional(database_part_list),
	),
});

/** An object store of S3, Azure or Google Cloud Storage with its configuration and credentials. */
export const object_store = rule(() =>
	sequence(choice(k.S3, s.AZURE, s.GCS), string_constant, optional(list(store_setting)))
);
export const store_setting = rule(() =>
	choice(sequence(s.CONFIG, string_constant), sequence(s.CREDENTIALS, string_constant))
);

export const alter_database_singlestore = rule(() =>
	sequence(k.ALTER, k.DATABASE, identifier, choice(k.SET, k.WITH), choice(s.SYNC, s.ASYNC), k.REPLICATION)
);

/** SCHEMA_BINDING before VIEW. The list rule takes it as its first item and after another item. */
export const schema_binding = rule(() => sequence(s.SCHEMA_BINDING, '=', choice(k.ON, k.OFF)));
export const viewModifiers = addAlternatives(
	view_modifier_list,
	schema_binding,
	sequence(view_modifier_list, schema_binding),
);

/** DROP PIPELINE, DROP RESOURCE POOL and DROP LINK take the form of the other DROP statements. */
export const dropKinds = addAlternatives(drop_object_kind, s.PIPELINE, sequence(k.RESOURCE, s.POOL), s.LINK);

export const tableStatements = addAlternatives(
	statement,
	create_projection_statement,
	drop_projection_statement,
	alter_database_singlestore,
);
