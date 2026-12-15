// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, optional, rule, sequence } from '../../generator/rules.ts';
import { where_clause } from './from-clause.ts';
import { ColId, Sconst, name, qualified_name } from './names.ts';
import { SelectStmt } from './queries.ts';
import { opt_or_replace } from './statements-functions.ts';
import { DeleteStmt, InsertStmt, UpdateStmt } from './statements-modify.ts';
import {
	ALSO, AS, CREATE, DELETE, DO, INSERT, INSTEAD, LISTEN, NOTHING, NOTIFY, ON, RULE, SELECT, TO, UNLISTEN, UPDATE,
} from './tokens.ts';

// gram.y line 11212
export const RuleStmt = rule(() => sequence(CREATE, opt_or_replace, RULE, name, AS, ON, event, TO, qualified_name, where_clause, DO, opt_instead, RuleActionList));

// gram.y line 11229
export const RuleActionList = rule(() => choice(NOTHING, RuleActionStmt, sequence('(', RuleActionMulti, ')')));

/* the thrashing around here is to discard "empty" statements... */
// gram.y line 11236
export const RuleActionMulti = rule(() => choice(
	sequence(RuleActionMulti, ';', RuleActionStmtOrEmpty),
	RuleActionStmtOrEmpty,
));

// gram.y line 11251
export const RuleActionStmt = rule(() => choice(SelectStmt, InsertStmt, UpdateStmt, DeleteStmt, NotifyStmt));

// gram.y line 11259
export const RuleActionStmtOrEmpty = rule(() => optional(RuleActionStmt));

// gram.y line 11264
export const event = rule(() => choice(SELECT, UPDATE, DELETE, INSERT));

// gram.y line 11270
export const opt_instead = rule(() => optional(choice(INSTEAD, ALSO)));

// gram.y line 11285
export const NotifyStmt = rule(() => sequence(NOTIFY, ColId, notify_payload));

// gram.y line 11295
export const notify_payload = rule(() => optional(sequence(',', Sconst)));

// gram.y line 11300
export const ListenStmt = rule(() => sequence(LISTEN, ColId));

// gram.y line 11309
export const UnlistenStmt = rule(() => choice(sequence(UNLISTEN, ColId), sequence(UNLISTEN, '*')));
