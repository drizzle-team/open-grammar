// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, nothing, optional, rule, sequence } from '../../generator/rules.ts';
import { SignedIconst, name } from './names.ts';
import { SelectStmt } from './queries.ts';
import {
	ABSOLUTE, ALL, ASENSITIVE, BACKWARD, BINARY, CLOSE, CURSOR, DECLARE, FETCH, FIRST, FOR, FORWARD, FROM, HOLD, IN,
	INSENSITIVE, LAST, MOVE, NEXT, NO, PRIOR, RELATIVE, SCROLL, WITH, WITHOUT,
} from './tokens.ts';

// gram.y line 3414
export const ClosePortalStmt = rule(() => choice(sequence(CLOSE, cursor_name), sequence(CLOSE, ALL)));

// gram.y line 7565
export const FetchStmt = rule(() => choice(sequence(FETCH, fetch_args), sequence(MOVE, fetch_args)));

// gram.y line 7581
export const fetch_args = rule(() => choice(
	cursor_name,
	sequence(from_in, cursor_name),
	sequence(SignedIconst, opt_from_in, cursor_name),
	sequence(NEXT, opt_from_in, cursor_name),
	sequence(PRIOR, opt_from_in, cursor_name),
	sequence(FIRST, opt_from_in, cursor_name),
	sequence(LAST, opt_from_in, cursor_name),
	sequence(ABSOLUTE, SignedIconst, opt_from_in, cursor_name),
	sequence(RELATIVE, SignedIconst, opt_from_in, cursor_name),
	sequence(ALL, opt_from_in, cursor_name),
	sequence(FORWARD, opt_from_in, cursor_name),
	sequence(FORWARD, SignedIconst, opt_from_in, cursor_name),
	sequence(FORWARD, ALL, opt_from_in, cursor_name),
	sequence(BACKWARD, opt_from_in, cursor_name),
	sequence(BACKWARD, SignedIconst, opt_from_in, cursor_name),
	sequence(BACKWARD, ALL, opt_from_in, cursor_name),
));

// gram.y line 7759
export const from_in = rule(() => choice(FROM, IN));

// gram.y line 7763
export const opt_from_in = rule(() => optional(from_in));

/*****************************************************************************
 *
 *		QUERY:
 *				CURSOR STATEMENTS
 *
 *****************************************************************************/
// gram.y line 13015
export const DeclareCursorStmt = rule(() => sequence(DECLARE, cursor_name, cursor_options, CURSOR, opt_hold, FOR, SelectStmt));

// gram.y line 13027
export const cursor_name = rule(() => name);

// gram.y line 13030
export const cursor_options = rule(() => choice(
	nothing,
	sequence(cursor_options, NO, SCROLL),
	sequence(cursor_options, SCROLL),
	sequence(cursor_options, BINARY),
	sequence(cursor_options, ASENSITIVE),
	sequence(cursor_options, INSENSITIVE),
));

// gram.y line 13038
export const opt_hold = rule(() => choice(nothing, sequence(WITH, HOLD), sequence(WITHOUT, HOLD)));
