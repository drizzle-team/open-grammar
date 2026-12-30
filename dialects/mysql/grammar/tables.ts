// CREATE TABLE, ALTER TABLE and CREATE INDEX, from the manual pages of these statements, "FOREIGN KEY Constraints",
// "CHECK Constraints", "CREATE TABLE and Generated Columns", "Data Type Default Values", "Automatic Initialization and
// Updating for TIMESTAMP and DATETIME" and "ALTER TABLE Partition Operations".
import {
	bindsLike,
	choice,
	continueRule,
	left,
	list,
	nothing,
	optional,
	precedenceName,
	rule,
	sequence,
} from '../../../generator/rules.ts';
import { definition_option, definition_option_list, equals_sign, if_not_exists_clause } from './definitions.ts';
import { bounded_expression, constant, expression, not_keyword, string_constant } from './expressions.ts';
import * as k from './keywords.ts';
import { column_ref, encoding_name, identifier, name_list, name_list_in_parentheses, qualified_name } from './names.ts';
import { select_statement } from './queries.ts';
import { statement } from './statements.ts';
import * as t from './tokens.ts';
import { data_type, type_size } from './types.ts';

/** Gives UNIQUE without KEY a weaker binding than KEY, so that `UNIQUE KEY` is one attribute and not UNIQUE and KEY. */
export const UNIQUE_WITHOUT_KEY = precedenceName('UNIQUE_WITHOUT_KEY');
/** Gives a partition clause without definitions a weaker binding than `(`, so that `(` after it starts the definitions. */
export const PARTITION_DEFINITIONS_OMITTED = precedenceName('PARTITION_DEFINITIONS_OMITTED');

/** These levels come before the levels of the expressions, which give `(` its binding. */
export const tablePrecedence = [left(UNIQUE_WITHOUT_KEY), left(k.KEY), left(PARTITION_DEFINITIONS_OMITTED)];

export const table_statements = continueRule(
	statement,
	() => choice(create_table_statement, alter_table_statement, create_index_statement),
);

export const create_table_statement = rule(() =>
	sequence(
		k.CREATE,
		choice(k.TABLE, sequence(k.TEMPORARY, k.TABLE), sequence(k.EXTERNAL, k.TABLE)),
		optional(if_not_exists_clause),
		qualified_name,
		create_table_body,
	)
);

/**
 * The forms without elements start with their first part, because `(` after the name can start the elements or a
 * query in parentheses. A grammar check reports a table without columns, as the servers do.
 */
export const create_table_body = rule(() =>
	choice(
		sequence(k.LIKE, qualified_name),
		sequence('(', k.LIKE, qualified_name, ')'),
		sequence(table_element_list, optional(definition_option_list), optional(partition_clause), optional(table_query)),
		sequence(definition_option_list, optional(partition_clause), optional(table_query)),
		sequence(partition_clause, optional(table_query)),
		table_query,
		nothing,
	)
);

/** The query of CREATE TABLE ... SELECT. IGNORE and REPLACE decide what a duplicate key does. */
export const table_query = rule(() =>
	choice(
		select_statement,
		sequence(k.AS, select_statement),
		sequence(choice(k.IGNORE, k.REPLACE), optional(k.AS), select_statement),
	)
);

export const table_element_list = rule(() => sequence('(', list(table_element, { separator: ',' }), ')'));
export const table_element = rule(() => choice(column_definition, table_constraint));

export const column_definition = rule(() => sequence(identifier, data_type, optional(column_attribute_list)));

/**
 * The attributes after the type of a column. A grammar check decides which attributes a column takes together. The
 * actions of a foreign key and `ON UPDATE CURRENT_TIMESTAMP` are one attribute, and so are `[NOT] ENFORCED` and the
 * CHECK before it: after `REFERENCES t (a)` or `CHECK (a)`, one token cannot tell them from the next attribute.
 */
export const column_attribute_list = rule(() => list(column_attribute));
export const column_attribute = rule(() =>
	choice(
		sequence(not_keyword, choice(k.NULL, k.ENFORCED, k.SECONDARY)),
		k.NULL,
		k.ENFORCED,
		sequence(k.DEFAULT, default_value),
		on_action_clause,
		k.AUTO_INCREMENT,
		sequence(k.SERIAL, k.DEFAULT, k.VALUE),
		sequence(k.UNIQUE, choice(bindsLike(UNIQUE_WITHOUT_KEY, nothing), k.KEY)),
		sequence(optional(k.PRIMARY), k.KEY),
		sequence(k.COMMENT, string_constant),
		sequence(k.COLLATE, encoding_name),
		sequence(k.COLUMN_FORMAT, choice(k.FIXED, k.DYNAMIC, k.DEFAULT)),
		sequence(choice(k.ENGINE_ATTRIBUTE, k.SECONDARY_ENGINE_ATTRIBUTE), optional(equals_sign), string_constant),
		sequence(k.STORAGE, choice(k.DISK, k.MEMORY, k.DEFAULT)),
		k.VISIBLE,
		k.INVISIBLE,
		references_clause,
		sequence(optional(constraint_name), k.CHECK, '(', expression, ')'),
		sequence(optional(sequence(k.GENERATED, k.ALWAYS)), k.AS, '(', expression, ')'),
		k.VIRTUAL,
		k.STORED,
		sequence(k.SRID, choice(t.NUM, t.HEX_NUMBER)),
		sequence(k.MASKING, k.POLICY, identifier),
	)
);

/** A literal, an expression in parentheses, or the current time. */
export const default_value = rule(() => choice(literal_default, current_time_value));

/** The default of ALTER COLUMN ... SET DEFAULT, which cannot be the current time. */
export const literal_default = rule(() =>
	choice(
		constant,
		sequence(choice('-', '+'), choice(t.NUM, t.DECIMAL_NUMBER, t.FLOAT_NUMBER)),
		sequence('(', expression, ')'),
		t.PARAM_MARKER,
	)
);

/** CURRENT_TIMESTAMP and its synonyms, with the precision of the fractional seconds. */
export const current_time_value = rule(() =>
	choice(
		sequence(choice(k.CURRENT_TIMESTAMP, k.LOCALTIME, k.LOCALTIMESTAMP), optional(sequence('(', optional(t.NUM), ')'))),
		sequence(t.NOW, '(', optional(t.NUM), ')'),
	)
);

export const constraint_name = rule(() => sequence(k.CONSTRAINT, optional(identifier)));

export const references_clause = rule(() =>
	sequence(
		k.REFERENCES,
		qualified_name,
		optional(key_part_list),
		optional(sequence(k.MATCH, choice(k.FULL, k.PARTIAL, k.SIMPLE))),
	)
);

/** `ON DELETE` or `ON UPDATE` of a foreign key, or `ON UPDATE CURRENT_TIMESTAMP` of a column. */
export const on_action_clause = rule(() =>
	sequence(
		k.ON,
		choice(k.DELETE, k.UPDATE),
		choice(
			k.RESTRICT,
			k.CASCADE,
			sequence(k.SET, choice(k.NULL, k.DEFAULT)),
			sequence(k.NO, k.ACTION),
			current_time_value,
		),
	)
);

export const table_constraint = rule(() =>
	choice(
		sequence(choice(k.INDEX, k.KEY), optional(index_name_and_type), key_part_list, optional(index_option_list)),
		sequence(
			choice(k.FULLTEXT, k.SPATIAL),
			optional(choice(k.INDEX, k.KEY)),
			optional(identifier),
			key_part_list,
			optional(index_option_list),
		),
		sequence(
			optional(constraint_name),
			k.PRIMARY,
			k.KEY,
			optional(index_name_and_type),
			key_part_list,
			optional(index_option_list),
		),
		sequence(
			optional(constraint_name),
			k.UNIQUE,
			optional(choice(k.INDEX, k.KEY)),
			optional(index_name_and_type),
			key_part_list,
			optional(index_option_list),
		),
		sequence(
			optional(constraint_name),
			k.FOREIGN,
			k.KEY,
			optional(identifier),
			key_part_list,
			references_clause,
			optional(list(on_action_clause)),
		),
		sequence(
			optional(constraint_name),
			k.CHECK,
			'(',
			expression,
			')',
			optional(sequence(optional(not_keyword), k.ENFORCED)),
		),
	)
);

/** A column with an optional prefix length, or an expression in parentheses. */
export const key_part_list = rule(() => sequence('(', list(key_part, { separator: ',' }), ')'));
export const key_part = rule(() =>
	sequence(
		choice(sequence(identifier, optional(type_size)), sequence('(', expression, ')')),
		optional(choice(k.ASC, k.DESC)),
	)
);

/**
 * The name of an index and its type. The servers read TYPE directly after INDEX, KEY or PRIMARY KEY as the name, so
 * the form without a name takes only USING. The name after PRIMARY KEY is ignored.
 */
export const index_name_and_type = rule(() =>
	choice(identifier, sequence(identifier, index_type), sequence(k.USING, index_method))
);

/** `TYPE` is a synonym of `USING`. */
export const index_type = rule(() => sequence(choice(k.USING, k.TYPE), index_method));
export const index_method = rule(() => choice(k.BTREE, k.HASH, k.RTREE));

export const index_option_list = rule(() => list(index_option));
export const index_option = rule(() =>
	choice(definition_option, index_type, sequence(k.WITH, k.PARSER, identifier), k.VISIBLE, k.INVISIBLE)
);

/** A FULLTEXT or SPATIAL index has no type after its name. */
export const create_index_statement = rule(() =>
	sequence(
		k.CREATE,
		choice(
			sequence(optional(k.UNIQUE), k.INDEX, identifier, optional(index_type)),
			sequence(choice(k.FULLTEXT, k.SPATIAL), k.INDEX, identifier),
		),
		k.ON,
		qualified_name,
		key_part_list,
		optional(index_option_list),
	)
);

export const partition_clause = rule(() =>
	sequence(
		k.PARTITION,
		k.BY,
		partition_method,
		optional(sequence(k.PARTITIONS, t.NUM)),
		optional(sequence(k.SUBPARTITION, k.BY, hash_partition_method, optional(sequence(k.SUBPARTITIONS, t.NUM)))),
		choice(bindsLike(PARTITION_DEFINITIONS_OMITTED, nothing), partition_definition_list),
	)
);

/**
 * The expression of a partition holds only the operators of numbers and bits, as the servers reject a comparison, IS or
 * NOT there. `FIELDS` is a synonym of `COLUMNS`. A grammar check decides the number of ALGORITHM.
 */
export const partition_method = rule(() =>
	choice(
		hash_partition_method,
		sequence(
			choice(k.RANGE, k.LIST),
			choice(sequence('(', bounded_expression, ')'), sequence(choice(k.COLUMNS, k.FIELDS), name_list_in_parentheses)),
		),
	)
);

/** The methods of a subpartition. */
export const hash_partition_method = rule(() =>
	choice(
		sequence(optional(k.LINEAR), k.HASH, '(', bounded_expression, ')'),
		sequence(optional(k.LINEAR), k.KEY, optional(sequence(k.ALGORITHM, '=', t.NUM)), '(', optional(name_list), ')'),
	)
);

export const partition_definition_list = rule(() => sequence('(', list(partition_definition, { separator: ',' }), ')'));
export const partition_definition = rule(() =>
	sequence(
		k.PARTITION,
		identifier,
		optional(partition_values),
		optional(partition_option_list),
		optional(sequence('(', list(subpartition_definition, { separator: ',' }), ')')),
	)
);
export const subpartition_definition = rule(() =>
	sequence(k.SUBPARTITION, identifier, optional(partition_option_list))
);

/** The options of a partition, without commas between them, because a comma separates the partitions. */
export const partition_option_list = rule(() => list(definition_option));

export const partition_values = rule(() =>
	sequence(
		k.VALUES,
		choice(
			sequence(k.LESS, k.THAN, choice(k.MAXVALUE, sequence('(', list(partition_value, { separator: ',' }), ')'))),
			sequence(k.IN, '(', list(partition_value, { separator: ',' }), ')'),
		),
	)
);
export const partition_value = rule(() => choice(bounded_expression, k.MAXVALUE));

export const alter_table_statement = rule(() =>
	sequence(k.ALTER, k.TABLE, qualified_name, optional(alter_table_actions))
);

/**
 * The commands of ALTER TABLE. A partition operation and DISCARD or IMPORT TABLESPACE stand alone, after options and a
 * comma at most, and a grammar check decides which options. PARTITION BY and REMOVE PARTITIONING end the commands
 * without a comma.
 */
export const alter_table_actions = rule(() =>
	choice(
		sequence(alter_table_command_list, optional(partition_change)),
		sequence(alter_order_items, optional(partition_change)),
		partition_change,
		alter_table_single_command,
		sequence(alter_table_command_list, ',', alter_table_single_command),
	)
);

export const partition_change = rule(() => choice(partition_clause, sequence(k.REMOVE, k.PARTITIONING)));

/**
 * The commands of ALTER TABLE, separated by commas. Table options can follow each other without a comma, so the list
 * keeps apart a list that ends with an option from one that ends with another command: after a command, an option
 * without a comma would be ambiguous with an attribute of a column, such as COMMENT.
 */
export const alter_table_command_list = rule(() => choice(alter_command_items, alter_option_items));
export const alter_command_items = rule(() =>
	choice(alter_table_command, sequence(alter_table_command_list, ',', alter_table_command))
);
export const alter_option_items = rule(() =>
	choice(
		definition_option,
		sequence(alter_table_command_list, ',', definition_option),
		sequence(alter_option_items, definition_option),
	)
);

/** ORDER BY comes last, because the servers read a comma after it as a part of its list. */
export const alter_order_items = rule(() =>
	choice(order_by_command, sequence(alter_table_command_list, ',', order_by_command))
);
export const order_by_command = rule(() =>
	sequence(k.ORDER, k.BY, list(sequence(column_ref, optional(choice(k.ASC, k.DESC))), { separator: ',' }))
);

export const alter_table_command = rule(() =>
	choice(
		sequence(k.ADD, optional(k.COLUMN), column_definition, optional(column_position)),
		sequence(k.ADD, optional(k.COLUMN), '(', list(table_element, { separator: ',' }), ')'),
		sequence(k.ADD, table_constraint),
		sequence(k.DROP, choice(k.CHECK, k.CONSTRAINT), identifier),
		sequence(k.ALTER, choice(k.CHECK, k.CONSTRAINT), identifier, optional(not_keyword), k.ENFORCED),
		sequence(
			k.ALTER,
			optional(k.COLUMN),
			identifier,
			choice(
				sequence(k.SET, k.DEFAULT, literal_default),
				sequence(k.SET, choice(k.VISIBLE, k.INVISIBLE)),
				sequence(k.DROP, k.DEFAULT),
				sequence(k.SET, k.MASKING, k.POLICY, identifier),
				sequence(k.DROP, k.MASKING, k.POLICY),
			),
		),
		sequence(k.ALTER, k.INDEX, identifier, choice(k.VISIBLE, k.INVISIBLE)),
		sequence(k.CHANGE, optional(k.COLUMN), identifier, column_definition, optional(column_position)),
		sequence(k.MODIFY, optional(k.COLUMN), column_definition, optional(column_position)),
		sequence(
			k.CONVERT,
			k.TO,
			choice(sequence(choice(k.CHARACTER, k.CHAR), k.SET), k.CHARSET),
			choice(encoding_name, k.DEFAULT),
			optional(sequence(k.COLLATE, encoding_name)),
		),
		sequence(choice(k.DISABLE, k.ENABLE), k.KEYS),
		sequence(k.DROP, optional(k.COLUMN), identifier, optional(drop_behavior)),
		sequence(k.DROP, choice(k.INDEX, k.KEY), identifier),
		sequence(k.DROP, k.PRIMARY, k.KEY),
		sequence(k.DROP, k.FOREIGN, k.KEY, identifier),
		k.FORCE,
		sequence(k.RENAME, k.COLUMN, identifier, k.TO, identifier),
		sequence(k.RENAME, choice(k.INDEX, k.KEY), identifier, k.TO, identifier),
		sequence(k.RENAME, optional(choice(k.TO, k.AS, '=')), qualified_name),
		sequence(choice(k.WITH, k.WITHOUT), k.VALIDATION),
	)
);

/** The commands that stand alone. LOCAL and NO_WRITE_TO_BINLOG keep the operation out of the binary log. */
export const alter_table_single_command = rule(() =>
	choice(
		sequence(
			k.ADD,
			k.PARTITION,
			optional(binlog_modifier),
			optional(choice(partition_definition_list, sequence(k.PARTITIONS, t.NUM))),
		),
		sequence(k.DROP, k.PARTITION, name_list),
		sequence(choice(k.DISCARD, k.IMPORT), k.PARTITION, partition_names, k.TABLESPACE),
		sequence(choice(k.DISCARD, k.IMPORT), k.TABLESPACE),
		sequence(choice(k.TRUNCATE, k.CHECK), k.PARTITION, partition_names),
		sequence(choice(k.ANALYZE, k.OPTIMIZE, k.REBUILD, k.REPAIR), k.PARTITION, partition_target),
		sequence(k.COALESCE, k.PARTITION, optional(binlog_modifier), t.NUM),
		sequence(
			k.REORGANIZE,
			k.PARTITION,
			choice(
				nothing,
				binlog_modifier,
				sequence(name_list, k.INTO, partition_definition_list),
				sequence(binlog_modifier, name_list, k.INTO, partition_definition_list),
			),
		),
		sequence(
			k.EXCHANGE,
			k.PARTITION,
			identifier,
			k.WITH,
			k.TABLE,
			qualified_name,
			optional(sequence(choice(k.WITH, k.WITHOUT), k.VALIDATION)),
		),
		sequence(choice(k.SECONDARY_LOAD, k.SECONDARY_UNLOAD), optional(sequence(k.PARTITION, name_list_in_parentheses))),
	)
);

export const drop_behavior = rule(() => choice(k.RESTRICT, k.CASCADE));

export const binlog_modifier = rule(() => choice(k.LOCAL, k.NO_WRITE_TO_BINLOG));

/**
 * A grammar check rejects LOCAL as the first name without a modifier, because the servers read it as the modifier. The
 * modifiers are not `binlog_modifier` here, so that the state after LOCAL differs from the one of ADD PARTITION LOCAL.
 */
export const partition_target = rule(() =>
	choice(partition_names, sequence(k.LOCAL, partition_names), sequence(k.NO_WRITE_TO_BINLOG, partition_names))
);
export const partition_names = rule(() => choice(k.ALL, name_list));

export const column_position = rule(() => choice(k.FIRST, sequence(k.AFTER, identifier)));
