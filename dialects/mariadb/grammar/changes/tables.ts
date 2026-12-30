// Tables of MariaDB, from the manual pages "CREATE TABLE", "ALTER TABLE", "System-Versioned Tables" and "Application-Time
// Periods". The kinds of value of an option of a storage engine come from the answers of the servers.
import { addAlternatives, choice, optional, rule, sequence, token } from '../../../../generator/rules.ts';
import {
	definition_option_list,
	equals_sign,
	if_exists_clause,
	if_not_exists_clause,
} from '../../../mysql/grammar/definitions.ts';
import { string_constant } from '../../../mysql/grammar/expressions.ts';
import * as k from '../../../mysql/grammar/keywords.ts';
import { identifier } from '../../../mysql/grammar/names.ts';
import { alter_table_command, column_attribute, table_element } from '../../../mysql/grammar/tables.ts';
import * as t from '../../../mysql/grammar/tokens.ts';
import { PAGE_CHECKSUM, SEQUENCE, TRANSACTIONAL, VERSIONING } from './keywords.ts';

/**
 * An option that the storage engine defines: a name that is no keyword, `=`, and a string, an integer, a hexadecimal
 * number, a name or DEFAULT. The servers take any such name, and the engine decides later.
 */
export const engine_option = rule(() =>
	sequence(t.IDENT, choice('=', t.ASSIGN), choice(string_constant, t.NUM, t.HEX_NUMBER, identifier, k.DEFAULT))
);

export const engineOptions = addAlternatives(
	definition_option_list,
	engine_option,
	sequence(definition_option_list, engine_option),
	sequence(definition_option_list, ',', engine_option),
);

/** WITH before SYSTEM VERSIONING, which the token filter gives, because WITH can also start a query after a table. */
export const WITH_BEFORE_SYSTEM = token('WITH_BEFORE_SYSTEM');
/** PERIOD before FOR or IF, which the token filter gives, because PERIOD can also name a column. */
export const PERIOD_FOR = token('PERIOD_FOR');

/** The table options whose name is a keyword of MariaDB, and WITH SYSTEM VERSIONING, from the manual page "CREATE TABLE". */
export const mariadb_table_option = rule(() =>
	choice(
		sequence(choice(TRANSACTIONAL, PAGE_CHECKSUM, SEQUENCE), optional(equals_sign), t.NUM),
		sequence(WITH_BEFORE_SYSTEM, k.SYSTEM, VERSIONING),
	)
);
export const mariadbTableOptions = addAlternatives(
	definition_option_list,
	mariadb_table_option,
	sequence(definition_option_list, mariadb_table_option),
	sequence(definition_option_list, ',', mariadb_table_option),
);

/** The columns of a system-versioned table, from the manual page "System-Versioned Tables". */
export const versionedColumns = addAlternatives(
	column_attribute,
	sequence(choice(WITH_BEFORE_SYSTEM, k.WITHOUT), k.SYSTEM, VERSIONING),
	sequence(optional(sequence(k.GENERATED, k.ALWAYS)), k.AS, k.ROW, choice(k.START, k.END)),
);

/** A period of system time or of application time, where SYSTEM_TIME is a name, from the manual page "Application-Time Periods". */
export const period_definition = rule(() =>
	sequence(PERIOD_FOR, k.FOR, identifier, '(', identifier, ',', identifier, ')')
);
export const periods = addAlternatives(table_element, period_definition);

export const versioningCommands = addAlternatives(
	alter_table_command,
	sequence(choice(k.ADD, k.DROP), k.SYSTEM, VERSIONING),
	sequence(k.ADD, PERIOD_FOR, optional(if_not_exists_clause), k.FOR, identifier, '(', identifier, ',', identifier, ')'),
	sequence(k.DROP, PERIOD_FOR, optional(if_exists_clause), k.FOR, identifier),
);
