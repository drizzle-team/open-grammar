// SET, USE and the settings of a query.
import { choice, continueRule, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { constant, expression } from './expressions.ts';
import * as k from './keywords.ts';
import { name, name_or_parameter } from './names.ts';
import { non_query_statement } from './statements.ts';
import { LEFT_BRACE, NUMBER, RIGHT_BRACE, STRING } from './tokens.ts';

/** `name = value, ...`, the settings of SET and of a SETTINGS clause. */
export const setting_list = rule(() => list(setting, { separator: ',' }));
export const setting = rule(() =>
	choice(name, sequence(name, '=', expression), sequence(name, '=', k.DEFAULT), sequence(name, '=', map_literal))
);
/** `{'key': value, ...}`, a map, which only the value of a setting can be. */
export const map_literal = rule(() =>
	sequence(
		LEFT_BRACE,
		optional(list(sequence(constant, ':', choice(expression, map_literal)), { separator: ',' })),
		RIGHT_BRACE,
	)
);

export const set_statement = rule(() =>
	choice(sequence(k.SET, setting_list), sequence(k.SET, k.TIME, k.ZONE, optional('='), STRING))
);
export const use_statement = rule(() => sequence(k.USE, name_or_parameter));

/** BEGIN, START TRANSACTION, COMMIT, ROLLBACK and SET TRANSACTION SNAPSHOT. */
export const transaction_statement = rule(() =>
	choice(
		sequence(k.BEGIN, k.TRANSACTION),
		sequence(k.START, k.TRANSACTION),
		k.COMMIT,
		k.ROLLBACK,
		sequence(k.SET, k.TRANSACTION, k.SNAPSHOT, NUMBER),
	)
);

export const sessionStatements = continueRule(
	non_query_statement,
	() => choice(set_statement, use_statement, transaction_statement),
);
