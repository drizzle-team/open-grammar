// The account of a DEFINER clause, from the manual pages "Specifying Account Names" and "Stored Object Access Control".
import { choice, optional, rule, sequence } from '../../generator/rules.ts';
import * as k from './keywords.ts';
import { identifier } from './names.ts';
import * as t from './tokens.ts';

/** `DEFINER = account`. */
export const definer_clause = rule(() => sequence(k.DEFINER, '=', account_name));

/**
 * `user`, `user@host` or `CURRENT_USER [()]`. The lexer gives `@host` directly after the user as one token. The servers
 * reject white space before or after the `@`.
 */
export const account_name = rule(() =>
	choice(sequence(choice(identifier, t.TEXT_STRING), optional(t.USER_VARIABLE)), sequence(k.CURRENT_USER, optional(sequence('(', ')')))),
);
