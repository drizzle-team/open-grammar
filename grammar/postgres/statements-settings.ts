// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { document_or_content } from './expressions.ts';
import { ColId, Iconst, NonReservedWord, Sconst, qualified_name_list } from './names.ts';
import { opt_utility_option_list } from './start.ts';
import { NumericOnly } from './statements-create-objects.ts';
import { transaction_mode_list } from './statements-transactions.ts';
import { ConstInterval, opt_interval } from './types.ts';
import {
	ALL, ALTER, AS, AUTHORIZATION, CATALOG, CHARACTERISTICS, CHECKPOINT, COMMITTED, CONSTRAINTS, CURRENT, DEFAULT,
	DEFERRED, DISCARD, FALSE, FROM, IDENTIFIER, IMMEDIATE, ISOLATION, LEVEL, LOCAL, NAMES, NULL, ON, OPTION, PLANS, READ,
	REPEATABLE, RESET, ROLE, SCHEMA, SEQUENCES, SERIALIZABLE, SESSION, SET, SHOW, SNAPSHOT, SYSTEM, TEMP, TEMPORARY, TIME,
	TO, TRANSACTION, TRUE, UNCOMMITTED, XML, ZONE,
} from './tokens.ts';

// gram.y line 1656
export const VariableSetStmt = rule(() => choice(
	sequence(SET, set_rest),
	sequence(SET, LOCAL, set_rest),
	sequence(SET, SESSION, set_rest),
));

// gram.y line 1680
export const set_rest = rule(() => choice(
	sequence(TRANSACTION, transaction_mode_list),
	sequence(SESSION, CHARACTERISTICS, AS, TRANSACTION, transaction_mode_list),
	set_rest_more,
));

// gram.y line 1706
export const generic_set = rule(() => choice(
	sequence(var_name, TO, var_list),
	sequence(var_name, '=', var_list),
	sequence(var_name, TO, NULL),
	sequence(var_name, '=', NULL),
	sequence(var_name, TO, DEFAULT),
	sequence(var_name, '=', DEFAULT),
));

// gram.y line 1767
export const set_rest_more = rule(() => choice(
	generic_set,
	sequence(var_name, FROM, CURRENT),
	sequence(TIME, ZONE, zone_value),
	sequence(CATALOG, Sconst),
	sequence(SCHEMA, Sconst),
	sequence(NAMES, opt_encoding),
	sequence(ROLE, NonReservedWord_or_Sconst),
	sequence(SESSION, AUTHORIZATION, NonReservedWord_or_Sconst),
	sequence(SESSION, AUTHORIZATION, DEFAULT),
	sequence(XML, OPTION, document_or_content),
	sequence(TRANSACTION, SNAPSHOT, Sconst),
));

// gram.y line 1877
export const var_name = rule(() => list(ColId, { separator: '.' }));

// gram.y line 1882
export const var_list = rule(() => list(var_value, { separator: ',' }));

// gram.y line 1886
export const var_value = rule(() => choice(opt_boolean_or_string, NumericOnly));

// gram.y line 1892
export const iso_level = rule(() => choice(
	sequence(READ, UNCOMMITTED),
	sequence(READ, COMMITTED),
	sequence(REPEATABLE, READ),
	SERIALIZABLE,
));

// gram.y line 1898
export const opt_boolean_or_string = rule(() => choice(TRUE, FALSE, ON, NonReservedWord_or_Sconst));

/* Timezone values can be:
 * - a string such as 'pst8pdt'
 * - an identifier such as "pst8pdt"
 * - an integer or floating point number
 * - a time interval per SQL99
 * ColId gives reduce/reduce errors against ConstInterval and LOCAL,
 * so use IDENT (meaning we reject anything that is a key word).
 */
// gram.y line 1918
export const zone_value = rule(() => choice(
	Sconst,
	IDENTIFIER,
	sequence(ConstInterval, Sconst, opt_interval),
	sequence(ConstInterval, '(', Iconst, ')', Sconst),
	NumericOnly,
	DEFAULT,
	LOCAL,
));

// gram.y line 1957
export const opt_encoding = rule(() => optional(choice(Sconst, DEFAULT)));

// gram.y line 1963
export const NonReservedWord_or_Sconst = rule(() => choice(NonReservedWord, Sconst));

// gram.y line 1968
export const VariableResetStmt = rule(() => sequence(RESET, reset_rest));

// gram.y line 1972
export const reset_rest = rule(() => choice(
	generic_reset,
	sequence(TIME, ZONE),
	sequence(TRANSACTION, ISOLATION, LEVEL),
	sequence(SESSION, AUTHORIZATION),
));

// gram.y line 2003
export const generic_reset = rule(() => choice(var_name, ALL));

/* SetResetClause allows SET or RESET without LOCAL */
// gram.y line 2024
export const SetResetClause = rule(() => choice(sequence(SET, set_rest), VariableResetStmt));

/* SetResetClause allows SET or RESET without LOCAL */
// gram.y line 2030
export const FunctionSetResetClause = rule(() => choice(sequence(SET, set_rest_more), VariableResetStmt));

// gram.y line 2036
export const VariableShowStmt = rule(() => choice(
	sequence(SHOW, var_name),
	sequence(SHOW, TIME, ZONE),
	sequence(SHOW, TRANSACTION, ISOLATION, LEVEL),
	sequence(SHOW, SESSION, AUTHORIZATION),
	sequence(SHOW, ALL),
));

// gram.y line 2075
export const ConstraintsSetStmt = rule(() => sequence(SET, CONSTRAINTS, constraints_set_list, constraints_set_mode));

// gram.y line 2086
export const constraints_set_list = rule(() => choice(ALL, qualified_name_list));

// gram.y line 2091
export const constraints_set_mode = rule(() => choice(DEFERRED, IMMEDIATE));

/*
 * Checkpoint statement
 */
// gram.y line 2100
export const CheckPointStmt = rule(() => sequence(CHECKPOINT, opt_utility_option_list));

// gram.y line 2117
export const DiscardStmt = rule(() => choice(
	sequence(DISCARD, ALL),
	sequence(DISCARD, TEMP),
	sequence(DISCARD, TEMPORARY),
	sequence(DISCARD, PLANS),
	sequence(DISCARD, SEQUENCES),
));

// gram.y line 11833
export const AlterSystemStmt = rule(() => choice(
	sequence(ALTER, SYSTEM, SET, generic_set),
	sequence(ALTER, SYSTEM, RESET, generic_reset),
));
