// GRANT, REVOKE and DENY of MariaDB, from the manual pages "GRANT", "REVOKE" and "DENY" and the answers of the servers.
import {
	addPrecedence,
	choice,
	left,
	list,
	optional,
	replaceRule,
	rule,
	sequence,
} from '../../../../generator/rules.ts';
import { account_name } from '../../../mysql/grammar/accounts.ts';
import * as k from '../../../mysql/grammar/keywords.ts';
import { if_exists } from '../../../mysql/grammar/programs.ts';
import {
	account_list,
	grant_as,
	grant_item_list,
	grant_object_type,
	grant_statement,
	grant_target,
	privilege,
	require_clause,
	revoke_statement,
	user_specification,
} from '../../../mysql/grammar/security.ts';
import * as t from '../../../mysql/grammar/tokens.ts';
import { BODY, DENY, FEDERATED, MAX_STATEMENT_TIME, MONITOR, PACKAGE, REPLAY } from './keywords.ts';

/**
 * The privileges whose first word is reserved, and the privileges of more than one word. A privilege of one word that is
 * not reserved, such as SUPER, reads like a role, and a grammar check tells them apart.
 */
export const mariadbPrivileges = replaceRule(privilege, {
	expected: choice(
		sequence(k.ALL, optional(k.PRIVILEGES)),
		sequence(k.ALTER, optional(k.ROUTINE)),
		sequence(
			k.CREATE,
			optional(choice(k.ROUTINE, k.TABLESPACE, sequence(k.TEMPORARY, k.TABLES), k.USER, k.VIEW, k.ROLE)),
		),
		sequence(k.DROP, optional(k.ROLE)),
		sequence(k.GRANT, k.OPTION),
		sequence(k.LOCK, k.TABLES),
		sequence(k.REPLICATION, choice(k.CLIENT, k.SLAVE)),
		sequence(k.SHOW, choice(k.DATABASES, k.VIEW)),
		k.DELETE,
		k.INDEX,
		k.INSERT,
		k.REFERENCES,
		k.SELECT,
		k.TRIGGER,
		k.UPDATE,
		k.USAGE,
	),
	replacement: choice(
		sequence(k.ALL, optional(k.PRIVILEGES)),
		sequence(k.ALTER, optional(k.ROUTINE)),
		sequence(k.CREATE, optional(choice(k.ROUTINE, k.TABLESPACE, sequence(k.TEMPORARY, k.TABLES), k.USER, k.VIEW))),
		k.DROP,
		sequence(k.DELETE, optional(k.HISTORY)),
		sequence(k.GRANT, k.OPTION),
		sequence(k.LOCK, k.TABLES),
		sequence(
			k.REPLICATION,
			choice(k.CLIENT, k.SLAVE, sequence(k.SLAVE, k.ADMIN), sequence(k.MASTER, k.ADMIN), k.REPLICA),
		),
		sequence(k.SHOW, choice(k.DATABASES, k.VIEW, sequence(k.CREATE, k.ROUTINE))),
		sequence(k.BINLOG, choice(k.ADMIN, MONITOR, REPLAY)),
		sequence(choice(k.CONNECTION, FEDERATED), k.ADMIN),
		sequence(choice(k.REPLICA, k.SLAVE), MONITOR),
		sequence(k.READ, k.ONLY, k.ADMIN),
		sequence(k.READ_ONLY, k.ADMIN),
		sequence(k.SET, k.USER),
		k.INDEX,
		k.INSERT,
		k.REFERENCES,
		k.SELECT,
		k.TRIGGER,
		k.UPDATE,
		k.USAGE,
	),
});

/** BODY after PACKAGE is the word of PACKAGE BODY, and not a package named body. */
export const packageBodyPrecedence = addPrecedence(left(PACKAGE), left(BODY));

export const mariadbObjectTypes = replaceRule(grant_object_type, {
	expected: choice(k.TABLE, k.FUNCTION, k.PROCEDURE, k.EVENT, k.LIBRARY),
	replacement: choice(k.TABLE, k.FUNCTION, k.PROCEDURE, PACKAGE, sequence(PACKAGE, BODY)),
});

/** The accounts after TO: an account with its authentication, PUBLIC or CURRENT_ROLE, which are names here. */
export const grantee_list = rule(() => list(user_specification, { separator: ',' }));

/** GRANT OPTION and the limits of the account, without commas. */
export const grant_options = rule(() =>
	sequence(
		k.WITH,
		list(
			choice(
				sequence(k.GRANT, k.OPTION),
				sequence(
					choice(
						k.MAX_QUERIES_PER_HOUR,
						k.MAX_UPDATES_PER_HOUR,
						k.MAX_CONNECTIONS_PER_HOUR,
						k.MAX_USER_CONNECTIONS,
						MAX_STATEMENT_TIME,
					),
					t.NUM,
				),
			),
		),
	)
);

export const mariadbGrant = replaceRule(grant_statement, {
	expected: choice(
		sequence(k.GRANT, k.PROXY, k.ON, account_name, k.TO, account_list, optional(sequence(k.WITH, k.GRANT, k.OPTION))),
		sequence(
			k.GRANT,
			grant_item_list,
			choice(
				sequence(
					k.ON,
					grant_target,
					k.TO,
					account_list,
					optional(sequence(k.WITH, k.GRANT, k.OPTION)),
					optional(grant_as),
				),
				sequence(k.TO, account_list, optional(sequence(k.WITH, k.ADMIN, k.OPTION))),
			),
		),
	),
	replacement: choice(
		sequence(k.GRANT, k.PROXY, k.ON, account_name, k.TO, grantee_list, optional(sequence(k.WITH, k.GRANT, k.OPTION))),
		sequence(
			k.GRANT,
			grant_item_list,
			choice(
				sequence(k.ON, grant_target, k.TO, grantee_list, optional(require_clause), optional(grant_options)),
				sequence(k.TO, grantee_list, optional(sequence(k.WITH, k.ADMIN, k.OPTION))),
			),
		),
		sequence(DENY, grant_item_list, k.ON, grant_target, k.TO, account_list),
	),
});

export const mariadbRevoke = replaceRule(revoke_statement, {
	expected: sequence(
		k.REVOKE,
		optional(if_exists),
		choice(sequence(k.PROXY, k.ON, account_name), sequence(grant_item_list, optional(sequence(k.ON, grant_target)))),
		k.FROM,
		account_list,
		optional(sequence(k.IGNORE, k.UNKNOWN, k.USER)),
	),
	replacement: sequence(
		k.REVOKE,
		choice(
			sequence(k.PROXY, k.ON, account_name),
			sequence(grant_item_list, optional(sequence(k.ON, grant_target))),
			sequence(k.ADMIN, k.OPTION, k.FOR, account_list),
			sequence(DENY, grant_item_list, k.ON, grant_target),
		),
		k.FROM,
		account_list,
	),
});
