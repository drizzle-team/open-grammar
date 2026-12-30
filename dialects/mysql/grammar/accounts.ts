// Account names and DEFINER, from the manual pages "Specifying Account Names" and "Specifying Role Names".
import { choice, optional, rule, sequence } from '../../../generator/rules.ts';
import * as k from './keywords.ts';
import { identifier } from './names.ts';
import * as t from './tokens.ts';

/**
 * `user`, `user@host` or CURRENT_USER. Each part is a name or a string. The lexer reads `@host` as one token, also after
 * white space. A lone `@` is an empty host, also before white space and a name. SQL_BUFFER_RESULT and SQL_NO_CACHE are
 * no names elsewhere, and here they name a user or a role.
 */
export const account_name = rule(() =>
	choice(
		sequence(
			choice(identifier, t.STRING_LITERAL, k.SQL_BUFFER_RESULT, k.SQL_NO_CACHE),
			optional(choice(t.USER_VARIABLE, t.AT_SIGN)),
		),
		sequence(k.CURRENT_USER, optional(sequence('(', ')'))),
	)
);

export const definer_clause = rule(() => sequence(k.DEFINER, '=', account_name));
