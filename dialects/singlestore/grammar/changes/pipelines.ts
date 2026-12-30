// LOAD DATA and the pipelines, from the pages LOAD DATA, CREATE PIPELINE, ALTER PIPELINE, START PIPELINE, STOP
// PIPELINE, TEST PIPELINE, PROFILE PIPELINE, DETACH PIPELINE, SHOW PIPELINES and SHOW CREATE PIPELINE
// (dialects/singlestore/sources.md).
import { addAlternatives, choice, list, optional, replaceRule, rule, sequence } from '../../../../generator/rules.ts';
import { if_exists_clause, if_not_exists_clause } from '../../../mysql/grammar/definitions.ts';
import { expression, string_constant } from '../../../mysql/grammar/expressions.ts';
import * as k from '../../../mysql/grammar/keywords.ts';
import {
	column_ref,
	encoding_name,
	identifier,
	name_list_in_parentheses,
	qualified_name,
} from '../../../mysql/grammar/names.ts';
import { export_option } from '../../../mysql/grammar/queries.ts';
import {
	bulk_load_setting,
	load_duplicates,
	load_priority,
	load_source,
	load_statement,
} from '../../../mysql/grammar/sessions.ts';
import { statement } from '../../../mysql/grammar/statements.ts';
import * as t from '../../../mysql/grammar/tokens.ts';
import { set_clause_list } from '../../../mysql/grammar/writes.ts';
import { JSON_EXTRACT_PATH_OPERATOR } from './expressions.ts';
import * as s from './keywords.ts';
import { store_setting } from './tables.ts';

/**
 * `col <- path` of FORMAT JSON, AVRO, PARQUET and ICEBERG. The path is `%`, or keys after `::`, as `%::a::b` or `a::b`.
 * The lexer reads `<-` as `<` and `-`.
 */
export const subvalue_mapping = rule(() => sequence('(', list(subvalue_item, { separator: ',' }), ')'));
export const subvalue_item = rule(() =>
	sequence(choice(column_ref, t.USER_VARIABLE), '<', '-', subvalue_path, optional(sequence(k.DEFAULT, expression)))
);
export const subvalue_path = rule(() =>
	choice(
		'%',
		list(identifier, { separator: JSON_EXTRACT_PATH_OPERATOR }),
		sequence('%', JSON_EXTRACT_PATH_OPERATOR, list(identifier, { separator: JSON_EXTRACT_PATH_OPERATOR })),
	)
);

/** The format of the data and its mapping to the columns. */
export const load_format = rule(() =>
	choice(
		sequence(k.FORMAT, choice(k.JSON, s.BSON, s.PARQUET, s.ICEBERG), subvalue_mapping, optional(list(format_part))),
		sequence(
			k.FORMAT,
			s.AVRO,
			optional(sequence(k.SCHEMA, s.REGISTRY, string_constant)),
			subvalue_mapping,
			optional(list(format_part)),
		),
		sequence(k.FORMAT, s.CSV),
	)
);
export const format_part = rule(() =>
	choice(
		sequence(k.SCHEMA, string_constant),
		sequence(s.KAFKA, k.KEY, subvalue_mapping),
		sequence(s.TIMEZONE, string_constant),
	)
);

export const csv_fields = rule(() => sequence(choice(k.FIELDS, k.COLUMNS), list(export_option)));
export const csv_lines = rule(() => sequence(k.LINES, list(export_option)));

/**
 * The parts after the format, in the order of the page LOAD DATA: the parts of CSV, the columns, then SET, WHERE, the
 * errors and ON DUPLICATE KEY. The parts of each group stand in any order. The page CREATE PIPELINE puts NULL DEFINED BY
 * last, and this rule takes it only among the parts of CSV, because a part with an expression before it would be
 * ambiguous with a call of a function.
 */
export const load_parts = rule(() =>
	choice(
		sequence(list(csv_part), optional(load_columns), optional(list(load_tail_part))),
		sequence(load_columns, optional(list(load_tail_part))),
		list(load_tail_part),
	)
);
export const csv_part = rule(() =>
	choice(
		csv_fields,
		csv_lines,
		sequence(k.IGNORE, t.NUM, choice(k.LINES, k.ROWS)),
		sequence(k.TRAILING, s.NULLCOLS),
		sequence(k.NULL, s.DEFINED, k.BY, string_constant, optional(sequence(k.OPTIONALLY, k.ENCLOSED))),
	)
);
export const load_columns = rule(() =>
	sequence('(', optional(list(choice(column_ref, t.USER_VARIABLE), { separator: ',' })), ')')
);
export const load_tail_part = rule(() =>
	choice(
		sequence(k.SET, set_clause_list),
		sequence(k.WHERE, expression),
		sequence(s.MAX_ERRORS, t.NUM),
		sequence(k.ERRORS, s.HANDLE, string_constant),
		sequence(k.ON, k.DUPLICATE, k.KEY, k.UPDATE, set_clause_list),
		sequence(k.ON, k.DUPLICATE, k.KEY, k.DELETE, k.WHEN, expression, k.ELSE, k.UPDATE, set_clause_list),
	)
);

/** A source of a pipeline. */
export const pipeline_source = rule(() =>
	choice(
		sequence(
			choice(s.KAFKA, k.S3, s.FS, s.AZURE, s.HDFS, s.GCS, s.MONGODB, s.MYSQL, s.CONNECTOR),
			string_constant,
			optional(list(store_setting)),
		),
		sequence(s.LINK, qualified_name, string_constant),
	)
);

/** The settings of a pipeline between its source and INTO. */
export const pipeline_option = rule(() =>
	choice(
		sequence(
			choice(
				s.BATCH_INTERVAL,
				s.MAX_PARTITIONS_PER_BATCH,
				s.MAX_RETRIES_PER_BATCH_PARTITION,
				s.MAX_OFFSETS_PER_BATCH_PARTITION,
			),
			t.NUM,
		),
		sequence(k.RESOURCE, s.POOL, identifier),
		sequence(choice(k.ENABLE, k.DISABLE), s.OUT_OF_ORDER, s.OPTIMIZATION),
		sequence(optional(k.WITH), s.TRANSFORM, '(', list(string_constant, { separator: ',' }), ')'),
		sequence(s.RETRY_OPTIONS, string_constant),
	)
);

/** REPLACE, IGNORE and SKIP ... ERRORS, before INTO. */
export const load_errors = rule(() =>
	choice(
		load_duplicates,
		sequence(k.SKIP, choice(k.ALL, k.CONSTRAINT, sequence(k.DUPLICATE, k.KEY), k.PARSER), k.ERRORS),
	)
);

export const create_pipeline_statement = rule(() =>
	sequence(
		k.CREATE,
		optional(sequence(k.OR, k.REPLACE)),
		optional(s.AGGREGATOR),
		s.PIPELINE,
		optional(if_not_exists_clause),
		qualified_name,
		k.AS,
		k.LOAD,
		k.DATA,
		pipeline_source,
		optional(list(pipeline_option)),
		optional(load_errors),
		optional(sequence(s.STOP_ON_ERROR, choice(k.ON, k.OFF))),
		k.INTO,
		choice(k.TABLE, k.PROCEDURE),
		qualified_name,
		optional(load_format),
		optional(load_parts),
	)
);

/** The changes of ALTER PIPELINE, in any order. */
export const alter_pipeline_statement = rule(() =>
	sequence(k.ALTER, s.PIPELINE, qualified_name, list(alter_pipeline_part))
);
export const alter_pipeline_part = rule(() =>
	choice(
		sequence(k.SET, list(pipeline_setting)),
		sequence(
			choice(k.ENABLE, k.DISABLE),
			choice(sequence(s.OUT_OF_ORDER, s.OPTIMIZATION), sequence(s.OFFSETS, s.METADATA, s.GC)),
		),
		sequence(s.STOP_ON_ERROR, choice(k.ON, k.OFF, k.NONE)),
		sequence(k.RELOAD, s.TRANSFORM),
		sequence(
			k.DROP,
			choice(
				sequence(k.FILE, string_constant),
				sequence(k.PARTITION, string_constant),
				sequence(s.ORPHAN, choice(k.FILES, k.PARTITIONS)),
			),
		),
		csv_fields,
		csv_lines,
	)
);
export const pipeline_setting = rule(() =>
	choice(
		sequence(s.OFFSETS, choice(s.EARLIEST, s.LATEST, string_constant)),
		sequence(k.OFFSET, k.CURSOR, identifier),
		sequence(
			choice(s.CONFIG, s.CREDENTIALS, s.RETRY_OPTIONS),
			choice(string_constant, sequence(JSON_EXTRACT_PATH_OPERATOR, column_ref, '=', string_constant)),
		),
		sequence(
			choice(
				s.BATCH_INTERVAL,
				s.MAX_PARTITIONS_PER_BATCH,
				s.MAX_OFFSETS_PER_BATCH_PARTITION,
				s.MAX_RETRIES_PER_BATCH_PARTITION,
			),
			t.NUM,
		),
		sequence(s.BATCH_MATCHES_SNAPSHOT, choice(k.ON, k.OFF, k.NONE)),
		sequence(s.LINK, identifier),
		sequence(k.RESOURCE, s.POOL, identifier),
		sequence(s.TRANSFORM, '(', list(string_constant, { separator: ',' }), ')'),
	)
);

export const pipeline_statement = rule(() =>
	choice(
		create_pipeline_statement,
		alter_pipeline_statement,
		sequence(
			k.START,
			s.PIPELINE,
			optional(sequence(k.IF, k.NOT, s.RUNNING)),
			qualified_name,
			optional(sequence(s.FOREGROUND, optional(sequence(k.LIMIT, t.NUM, s.BATCHES)))),
		),
		sequence(k.START, choice(k.ALL, s.FAILED), s.PIPELINES),
		sequence(k.STOP, s.PIPELINE, optional(sequence(k.IF, s.RUNNING)), qualified_name, optional(s.DETACH)),
		sequence(k.STOP, k.ALL, s.PIPELINES),
		sequence(s.TEST, s.PIPELINE, qualified_name, optional(sequence(k.LIMIT, t.NUM))),
		sequence(k.PROFILE, s.PIPELINE, qualified_name),
		sequence(s.DETACH, s.PIPELINE, optional(if_exists_clause), qualified_name),
	)
);

/**
 * LOAD DATA with SKIP ... ERRORS, FORMAT and the parts after the columns. The parts of MySQL stay in their place: the
 * partitions, the character set, ROWS IDENTIFIED BY and the settings of a bulk load.
 */
export const loadStatement = replaceRule(load_statement, {
	expected: sequence(
		k.LOAD,
		choice(k.DATA, k.XML),
		optional(load_priority),
		optional(k.LOCAL),
		load_source,
		optional(load_duplicates),
		k.INTO,
		k.TABLE,
		qualified_name,
		optional(sequence(k.PARTITION, name_list_in_parentheses)),
		optional(sequence(choice(sequence(k.CHARACTER, k.SET), k.CHARSET), encoding_name)),
		optional(sequence(k.ROWS, k.IDENTIFIED, k.BY, string_constant)),
		optional(sequence(choice(k.FIELDS, k.COLUMNS), list(export_option))),
		optional(sequence(k.LINES, list(export_option))),
		optional(sequence(k.IGNORE, t.NUM, choice(k.LINES, k.ROWS))),
		optional(sequence('(', optional(list(choice(column_ref, t.USER_VARIABLE), { separator: ',' })), ')')),
		optional(sequence(k.SET, set_clause_list)),
		optional(list(bulk_load_setting)),
	),
	replacement: sequence(
		k.LOAD,
		choice(k.DATA, k.XML),
		optional(load_priority),
		optional(k.LOCAL),
		load_source,
		optional(load_errors),
		k.INTO,
		k.TABLE,
		qualified_name,
		optional(sequence(k.PARTITION, name_list_in_parentheses)),
		optional(sequence(choice(sequence(k.CHARACTER, k.SET), k.CHARSET), encoding_name)),
		optional(sequence(k.ROWS, k.IDENTIFIED, k.BY, string_constant)),
		optional(load_format),
		optional(load_parts),
		optional(list(bulk_load_setting)),
	),
});

export const pipelineStatements = addAlternatives(statement, pipeline_statement);
