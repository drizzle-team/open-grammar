// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { where_clause } from './from-clause.ts';
import { ColLabel, Sconst, qualified_name } from './names.ts';
import { NumericOnly } from './statements-create-objects.ts';
import { columnList, opt_column_list } from './statements-create-table.ts';
import { opt_as } from './statements-define.ts';
import { PreparableStmt } from './statements-explain-prepare.ts';
import { opt_with } from './statements-roles.ts';
import { opt_boolean_or_string } from './statements-settings.ts';
import {
	BINARY, COPY, CSV, DEFAULT, DELIMITER, DELIMITERS, ENCODING, ESCAPE, FORCE, FORMAT_BEFORE_JSON, FREEZE, FROM, HEADER,
	JSON, NOT, NULL, PROGRAM, QUOTE, STDIN, STDOUT, TO, USING,
} from './tokens.ts';

// gram.y line 3456
export const CopyStmt = rule(() => choice(
	sequence(COPY, opt_binary, qualified_name, opt_column_list, copy_from, opt_program, copy_file_name, copy_delimiter, opt_with, copy_options, where_clause),
	sequence(COPY, '(', PreparableStmt, ')', TO, opt_program, copy_file_name, opt_with, copy_options),
));

// gram.y line 3515
export const copy_from = rule(() => choice(FROM, TO));

// gram.y line 3520
export const opt_program = rule(() => optional(PROGRAM));

/*
 * copy_file_name NULL indicates stdio is used. Whether stdin or stdout is
 * used depends on the direction. (It really doesn't make sense to copy from
 * stdout. We silently correct the "typo".)		 - AY 9/94
 */
// gram.y line 3530
export const copy_file_name = rule(() => choice(Sconst, STDIN, STDOUT));

// gram.y line 3536
export const copy_options = rule(() => choice(copy_opt_list, sequence('(', copy_generic_opt_list, ')')));

/* old COPY option syntax */
// gram.y line 3541
export const copy_opt_list = rule(() => optional(sequence(copy_opt_list, copy_opt_item)));

// gram.y line 3546
export const copy_opt_item = rule(() => choice(
	BINARY,
	FREEZE,
	sequence(DELIMITER, opt_as, Sconst),
	sequence(NULL, opt_as, Sconst),
	CSV,
	JSON,
	HEADER,
	sequence(QUOTE, opt_as, Sconst),
	sequence(ESCAPE, opt_as, Sconst),
	sequence(FORCE, QUOTE, columnList),
	sequence(FORCE, QUOTE, '*'),
	sequence(FORCE, NOT, NULL, columnList),
	sequence(FORCE, NOT, NULL, '*'),
	sequence(FORCE, NULL, columnList),
	sequence(FORCE, NULL, '*'),
	sequence(ENCODING, Sconst),
));

// gram.y line 3615
export const opt_binary = rule(() => optional(BINARY));

// gram.y line 3623
export const copy_delimiter = rule(() => optional(sequence(opt_using, DELIMITERS, Sconst)));

// gram.y line 3631
export const opt_using = rule(() => optional(USING));

/* new COPY option syntax */
// gram.y line 3637
export const copy_generic_opt_list = rule(() => list(copy_generic_opt_elem, { separator: ',' }));

// gram.y line 3648
export const copy_generic_opt_elem = rule(() => choice(
	sequence(ColLabel, copy_generic_opt_arg),
	sequence(FORMAT_BEFORE_JSON, copy_generic_opt_arg),
));

// gram.y line 3659
export const copy_generic_opt_arg = rule(() => optional(choice(
	opt_boolean_or_string,
	NumericOnly,
	'*',
	DEFAULT,
	sequence('(', copy_generic_opt_arg_list, ')'),
)));

// gram.y line 3668
export const copy_generic_opt_arg_list = rule(() => list(copy_generic_opt_arg_list_item, { separator: ',' }));

/* beware of emitting non-string list elements here; see commands/define.c */
// gram.y line 3680
export const copy_generic_opt_arg_list_item = rule(() => opt_boolean_or_string);
