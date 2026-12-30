// Access management: users, roles, quotas, row policies, settings profiles and masking policies, GRANT and REVOKE,
// SET ROLE and SET DEFAULT ROLE, as the parsers of src/Parsers/Access read them. The statements of each kind take
// the words of their clauses, and a grammar check reads the clauses from data.
import { choice, continueRule, rule, sequence } from '../../../generator/rules.ts';
import { word_list } from './administration.ts';
import { create_head } from './definitions.ts';
import * as k from './keywords.ts';
import { non_query_statement } from './statements.ts';
import * as t from './tokens.ts';

/** The kinds of the objects of access management. */
export const access_object = rule(() =>
	choice(
		k.USER,
		k.ROLE,
		k.QUOTA,
		sequence(k.ROW, k.POLICY),
		k.POLICY,
		t.SETTINGS_PROFILE,
		k.PROFILE,
		sequence(k.MASKING, k.POLICY),
	)
);

export const access_statement = rule(() =>
	choice(
		sequence(create_head, access_object, word_list),
		sequence(k.ALTER, access_object, word_list),
		sequence(k.DROP, access_object, word_list),
		sequence(k.MOVE, access_object, word_list),
		sequence(k.GRANT, word_list),
		sequence(k.REVOKE, word_list),
		sequence(k.SET, k.ROLE, word_list),
		sequence(k.SET, k.DEFAULT, k.ROLE, word_list),
		sequence(k.CHECK, k.GRANT, word_list),
		sequence(k.EXECUTE, k.AS, word_list),
	)
);

export const securityStatements = continueRule(non_query_statement, () => access_statement);
