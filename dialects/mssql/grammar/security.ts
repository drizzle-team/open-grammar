// GRANT, DENY and REVOKE, the statements that open and close keys, ENABLE and DISABLE TRIGGER, and the statements of
// Service Broker.
import { bindsLike, choice, list, optional, rule, sequence, type Token } from '../../../generator/rules.ts';
import { condition, expression } from './expressions.ts';
import * as k from './keywords.ts';
import { column_list, name, qualified_name } from './names.ts';
import { phrase } from './options.ts';
import { target_list } from './queries.ts';
import { STATEMENT_END } from './statements.ts';
import * as t from './tokens.ts';

/** The reserved words that a permission can name, such as SELECT, ALTER ANY DATABASE or CREATE TABLE. */
const permissionWords = (Object.values(k) as Token[]).filter(
	(token) =>
		token.keyword?.category === 'reserved'
		&& !['ON', 'TO', 'FROM', 'WITH', 'AS', 'CASCADE', 'PUBLIC', 'GRANT'].includes(token.name),
);

export const grant_statement = rule(() =>
	sequence(
		k.GRANT,
		permission_list,
		optional(securable_clause),
		k.TO,
		principal_list,
		optional(sequence(k.WITH, k.GRANT, k.OPTION)),
		optional(sequence(k.AS, principal)),
	)
);
export const deny_statement = rule(() =>
	sequence(
		k.DENY,
		permission_list,
		optional(securable_clause),
		k.TO,
		principal_list,
		optional(k.CASCADE),
		optional(sequence(k.AS, principal)),
	)
);
export const revoke_statement = rule(() =>
	sequence(
		k.REVOKE,
		optional(sequence(k.GRANT, k.OPTION, k.FOR)),
		permission_list,
		optional(securable_clause),
		choice(k.TO, k.FROM),
		principal_list,
		optional(k.CASCADE),
		optional(sequence(k.AS, principal)),
	)
);
export const permission_list = rule(() => list(permission, { separator: ',' }));
/** A permission of one or more words, with columns: `SELECT (a, b)`, `VIEW DEFINITION`, `ALTER ANY USER`, `ALL PRIVILEGES`. */
export const permission = rule(() => sequence(list(permission_word), optional(column_list)));
export const permission_word = rule(() => choice(name, ...permissionWords));
/** `ON [class ::] securable`, such as `ON SCHEMA::dbo` or `ON XML SCHEMA COLLECTION::c`. */
export const securable_clause = rule(() =>
	sequence(
		k.ON,
		choice(qualified_name, sequence(list(securable_class_word), t.DOUBLE_COLON, qualified_name)),
		optional(column_list),
	)
);
export const securable_class_word = rule(() => choice(name, k.SCHEMA, k.DATABASE, k.USER, k.KEY, k.EXTERNAL, k.GROUP));
export const principal_list = rule(() => list(principal, { separator: ',' }));
export const principal = rule(() => choice(name, k.PUBLIC, k.NULL));

export const key_statement = rule(() =>
	choice(
		bindsLike(STATEMENT_END, sequence(k.OPEN, k.SYMMETRIC, k.KEY, name, phrase)),
		bindsLike(STATEMENT_END, sequence(k.OPEN, k.MASTER, k.KEY, phrase)),
		sequence(k.CLOSE, k.SYMMETRIC, k.KEY, name),
		sequence(k.CLOSE, k.ALL, k.SYMMETRIC, k.KEYS),
		sequence(k.CLOSE, k.MASTER, k.KEY),
	)
);

export const trigger_state_statement = rule(() =>
	sequence(
		choice(k.ENABLE, k.DISABLE),
		k.TRIGGER,
		choice(k.ALL, list(qualified_name, { separator: ',' })),
		k.ON,
		choice(qualified_name, k.DATABASE, sequence(k.ALL, k.SERVER)),
	)
);

/** SEND, RECEIVE, BEGIN DIALOG, BEGIN CONVERSATION TIMER, END CONVERSATION, MOVE CONVERSATION and GET CONVERSATION GROUP. */
export const broker_statement = rule(() =>
	choice(
		sequence(
			k.SEND,
			k.ON,
			k.CONVERSATION,
			choice(t.VARIABLE, sequence('(', list(t.VARIABLE, { separator: ',' }), ')')),
			optional(sequence(k.MESSAGE, k.TYPE, choice(name, t.VARIABLE))),
			optional(sequence('(', expression, ')')),
		),
		sequence(
			k.RECEIVE,
			optional(sequence(k.TOP, '(', expression, ')')),
			target_list,
			k.FROM,
			qualified_name,
			optional(sequence(k.INTO, t.VARIABLE)),
			optional(sequence(k.WHERE, condition)),
		),
		bindsLike(STATEMENT_END, sequence(k.BEGIN, k.DIALOG, optional(k.CONVERSATION), t.VARIABLE, phrase)),
		sequence(k.BEGIN, k.CONVERSATION, k.TIMER, '(', t.VARIABLE, ')', k.TIMEOUT, '=', expression),
		bindsLike(STATEMENT_END, sequence(t.END_CONVERSATION, t.VARIABLE)),
		bindsLike(STATEMENT_END, sequence(t.END_CONVERSATION, t.VARIABLE, k.WITH, phrase)),
		sequence(k.MOVE, k.CONVERSATION, t.VARIABLE, k.TO, t.VARIABLE),
		sequence(k.GET, k.CONVERSATION, k.GROUP, t.VARIABLE, k.FROM, qualified_name),
	)
);
