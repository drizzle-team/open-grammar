// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { name } from './names.ts';
import { NumericOnly } from './statements-create-objects.ts';
import { opt_with } from './statements-roles.ts';
import { SetResetClause, opt_boolean_or_string } from './statements-settings.ts';
import {
	ALTER, COLLATION, CONNECTION, CREATE, DATABASE, DEFAULT, DROP, ENCODING, EXISTS, FORCE, IDENTIFIER, IF, LIMIT,
	LOCATION, OWNER, REFRESH, SET, TABLESPACE, TEMPLATE, VERSION, WITH,
} from './tokens.ts';

// gram.y line 11624
export const CreatedbStmt = rule(() => sequence(CREATE, DATABASE, name, opt_with, createdb_opt_list));

// gram.y line 11635
export const createdb_opt_list = rule(() => optional(createdb_opt_items));

// gram.y line 11640
export const createdb_opt_items = rule(() => list(createdb_opt_item));

// gram.y line 11645
export const createdb_opt_item = rule(() => choice(
	sequence(createdb_opt_name, opt_equal, NumericOnly),
	sequence(createdb_opt_name, opt_equal, opt_boolean_or_string),
	sequence(createdb_opt_name, opt_equal, DEFAULT),
));

/*
 * Ideally we'd use ColId here, but that causes shift/reduce conflicts against
 * the ALTER DATABASE SET/RESET syntaxes.  Instead call out specific keywords
 * we need, and allow IDENT so that database option names don't have to be
 * parser keywords unless they are already keywords for other reasons.
 *
 * XXX this coding technique is fragile since if someone makes a formerly
 * non-keyword option name into a keyword and forgets to add it here, the
 * option will silently break.  Best defense is to provide a regression test
 * exercising every such option, at least at the syntax level.
 */
// gram.y line 11671
export const createdb_opt_name = rule(() => choice(
	IDENTIFIER,
	sequence(CONNECTION, LIMIT),
	ENCODING,
	LOCATION,
	OWNER,
	TABLESPACE,
	TEMPLATE,
));

/*
 *	Though the equals sign doesn't match other WITH options, pg_dump uses
 *	equals for backward compatibility, and it doesn't seem worth removing it.
 */
// gram.y line 11685
export const opt_equal = rule(() => optional('='));

// gram.y line 11696
export const AlterDatabaseStmt = rule(() => choice(
	sequence(ALTER, DATABASE, name, WITH, createdb_opt_list),
	sequence(ALTER, DATABASE, name, createdb_opt_list),
	sequence(ALTER, DATABASE, name, SET, TABLESPACE, name),
	sequence(ALTER, DATABASE, name, REFRESH, COLLATION, VERSION),
));

// gram.y line 11731
export const AlterDatabaseSetStmt = rule(() => sequence(ALTER, DATABASE, name, SetResetClause));

// gram.y line 11750
export const DropdbStmt = rule(() => choice(
	sequence(DROP, DATABASE, name),
	sequence(DROP, DATABASE, IF, EXISTS, name),
	sequence(DROP, DATABASE, name, opt_with, '(', drop_option_list, ')'),
	sequence(DROP, DATABASE, IF, EXISTS, name, opt_with, '(', drop_option_list, ')'),
));

// gram.y line 11788
export const drop_option_list = rule(() => list(drop_option, { separator: ',' }));

/*
 * Currently only the FORCE option is supported, but the syntax is designed
 * to be extensible so that we can add more options in the future if required.
 */
// gram.y line 11803
export const drop_option = rule(() => FORCE);
