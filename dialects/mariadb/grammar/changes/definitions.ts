// Data definition of MariaDB, from the manual pages "CREATE SEQUENCE", "ALTER SEQUENCE", "DROP SEQUENCE", "SHOW
// CREATE SEQUENCE" and "CREATE PACKAGE". The servers reject the tablespaces, log file groups, spatial reference
// systems, resource groups, CLONE and IMPORT TABLE of MySQL.
import {
	addAlternatives,
	choice,
	list,
	optional,
	removeAlternatives,
	rule,
	sequence,
} from '../../../../generator/rules.ts';
import { show_statement } from '../../../mysql/grammar/administration.ts';
import {
	alter_resource_group_statement,
	alter_tablespace_statement,
	create_resource_group_statement,
	create_spatial_reference_system_statement,
	create_tablespace_statement,
	definition_option_list,
	drop_object_kind,
	drop_spatial_reference_system_statement,
	if_exists_clause,
	if_not_exists_clause,
	logfile_group_statement,
} from '../../../mysql/grammar/definitions.ts';
import { string_constant } from '../../../mysql/grammar/expressions.ts';
import * as k from '../../../mysql/grammar/keywords.ts';
import { qualified_name } from '../../../mysql/grammar/names.ts';
import { clone_statement } from '../../../mysql/grammar/sessions.ts';
import { statement } from '../../../mysql/grammar/statements.ts';
import * as t from '../../../mysql/grammar/tokens.ts';
import {
	BODY,
	CYCLE,
	INCREMENT,
	MINVALUE,
	NOCACHE,
	NOCYCLE,
	NOMAXVALUE,
	NOMINVALUE,
	PACKAGE,
	SEQUENCE,
} from './keywords.ts';

export const withoutMysqlObjects = removeAlternatives(
	statement,
	create_tablespace_statement,
	alter_tablespace_statement,
	logfile_group_statement,
	create_spatial_reference_system_statement,
	drop_spatial_reference_system_statement,
	create_resource_group_statement,
	alter_resource_group_statement,
	clone_statement,
	sequence(k.IMPORT, k.TABLE, k.FROM, list(string_constant, { separator: ',' })),
);

export const withoutMysqlDrops = removeAlternatives(
	drop_object_kind,
	sequence(optional(k.UNDO), k.TABLESPACE),
	sequence(k.LOGFILE, k.GROUP),
	sequence(k.RESOURCE, k.GROUP),
);

export const sequence_number = rule(() =>
	choice(t.NUM, t.DECIMAL_NUMBER, sequence(choice('-', '+'), choice(t.NUM, t.DECIMAL_NUMBER)))
);

export const sequence_signedness = rule(() => choice(k.SIGNED, k.UNSIGNED));
export const increment_word = rule(() => choice(k.BY, '='));
export const start_word = rule(() => choice(k.WITH, '='));

/** The options of CREATE SEQUENCE and ALTER SEQUENCE, in any order. A grammar check rejects RESTART in CREATE SEQUENCE. */
export const sequence_option = rule(() =>
	choice(
		sequence(
			k.AS,
			choice(k.TINYINT, k.SMALLINT, k.MEDIUMINT, k.INT, k.INTEGER, k.BIGINT),
			optional(sequence_signedness),
		),
		sequence(INCREMENT, optional(increment_word), sequence_number),
		sequence(choice(MINVALUE, k.MAXVALUE), optional('='), sequence_number),
		sequence(k.NO, choice(MINVALUE, k.MAXVALUE, CYCLE)),
		NOMINVALUE,
		NOMAXVALUE,
		sequence(k.START, optional(start_word), sequence_number),
		sequence(k.CACHE, optional('='), sequence_number),
		NOCACHE,
		CYCLE,
		NOCYCLE,
		k.RESTART,
		sequence(k.RESTART, optional(start_word), sequence_number),
	)
);
export const sequence_option_list = rule(() => list(sequence_option));
/** START after the name can start START WITH and the table option START TRANSACTION, so the options have no empty form. */
export const create_sequence_start = rule(() =>
	sequence(k.CREATE, optional(k.TEMPORARY), SEQUENCE, optional(if_not_exists_clause), qualified_name)
);

export const sequenceStatements = addAlternatives(
	statement,
	sequence(create_sequence_start, optional(definition_option_list)),
	sequence(create_sequence_start, sequence_option_list, optional(definition_option_list)),
	sequence(k.ALTER, SEQUENCE, optional(if_exists_clause), qualified_name, sequence_option_list),
	sequence(
		k.DROP,
		optional(k.TEMPORARY),
		SEQUENCE,
		optional(if_exists_clause),
		list(qualified_name, { separator: ',' }),
	),
);

export const showCreateObjects = addAlternatives(
	show_statement,
	sequence(k.SHOW, k.CREATE, choice(SEQUENCE, PACKAGE, sequence(PACKAGE, BODY)), qualified_name),
);
