// Accounts, roles, privileges and masking policies, from the manual pages of CREATE USER, ALTER USER, DROP USER,
// RENAME USER, CREATE ROLE, DROP ROLE, GRANT, REVOKE, SET ROLE, SET DEFAULT ROLE, SET RESOURCE GROUP and CREATE and
// DROP MASKING POLICY.
import { choice, continueRule, left, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { account_name } from './accounts.ts';
import { expression, string_constant } from './expressions.ts';
import * as k from './keywords.ts';
import { identifier, name_list_in_parentheses, qualified_name } from './names.ts';
import { if_exists, if_not_exists } from './programs.ts';
import { set_statement } from './sessions.ts';
import { statement } from './statements.ts';
import * as t from './tokens.ts';

export const security_statements = continueRule(statement, () =>
	choice(
		create_user,
		alter_user,
		sequence(k.DROP, k.USER, optional(if_exists), account_list),
		sequence(k.RENAME, k.USER, list(sequence(account_name, k.TO, account_name), { separator: ',' })),
		sequence(k.CREATE, k.ROLE, optional(if_not_exists), account_list),
		sequence(k.DROP, k.ROLE, optional(if_exists), account_list),
		grant_statement,
		revoke_statement,
		sequence(k.CREATE, k.MASKING, k.POLICY, optional(if_not_exists), qualified_name, '(', identifier, ')', expression),
		sequence(k.DROP, k.MASKING, k.POLICY, optional(if_exists), qualified_name),
	));

export const security_set_statements = continueRule(set_statement, () =>
	choice(
		sequence(k.SET, k.ROLE, role_choice),
		sequence(k.SET, k.DEFAULT, k.ROLE, choice(k.ALL, account_list), k.TO, account_list),
		sequence(k.SET, k.RESOURCE, k.GROUP, identifier, optional(sequence(k.FOR, list(t.NUM, { separator: ',' })))),
	));

export const account_list = rule(() => list(account_name, { separator: ',' }));

/** DEFAULT, ALL, ALL EXCEPT roles, or roles. NONE is a role name for the grammar. */
export const role_choice = rule(() => choice(k.DEFAULT, k.ALL, sequence(k.ALL, k.EXCEPT, account_list), account_list));

export const create_user = rule(() =>
	sequence(
		k.CREATE,
		k.USER,
		optional(if_not_exists),
		list(user_specification, { separator: ',' }),
		optional(sequence(k.DEFAULT, k.ROLE, account_list)),
		optional(account_options),
	)
);

/** A grammar check rejects the forms of ALTER USER in CREATE USER, and the order of the parts that the servers reject. */
export const alter_user = rule(() =>
	sequence(
		k.ALTER,
		k.USER,
		optional(if_exists),
		choice(
			sequence(list(user_specification, { separator: ',' }), optional(account_options)),
			sequence(k.USER, '(', ')', authentication_list),
			sequence(account_name, k.DEFAULT, k.ROLE, choice(k.ALL, account_list)),
		),
	)
);

export const user_specification = rule(() => sequence(account_name, optional(authentication_list)));

export const authentication_list = rule(() => list(authentication_part));
export const authentication_part = rule(() =>
	choice(
		identification,
		sequence(k.AND, identification),
		sequence(k.INITIAL, k.AUTHENTICATION, identification),
		sequence(k.REPLACE, string_constant),
		sequence(k.RETAIN, k.CURRENT, k.PASSWORD),
		sequence(k.DISCARD, k.OLD, k.PASSWORD),
		sequence(choice(k.ADD, k.MODIFY), t.NUM, k.FACTOR, identification),
		sequence(k.DROP, t.NUM, k.FACTOR),
		sequence(
			t.NUM,
			k.FACTOR,
			choice(
				sequence(k.INITIATE, k.REGISTRATION),
				sequence(k.FINISH, k.REGISTRATION, k.SET, k.CHALLENGE_RESPONSE, k.AS, string_constant),
				k.UNREGISTER,
			),
		),
	)
);

export const identification = rule(() =>
	sequence(
		k.IDENTIFIED,
		choice(
			sequence(k.BY, password_value),
			sequence(k.WITH, authentication_plugin),
			sequence(k.WITH, authentication_plugin, k.BY, password_value),
			sequence(k.WITH, authentication_plugin, k.AS, choice(string_constant, t.HEX_NUMBER)),
		),
	)
);
export const password_value = rule(() => choice(string_constant, sequence(k.RANDOM, k.PASSWORD)));
export const authentication_plugin = rule(() => choice(identifier, t.STRING_LITERAL));

/** REQUIRE, WITH, the password and lock options, and COMMENT or ATTRIBUTE, in this order. */
export const account_options = rule(() =>
	choice(
		sequence(require_clause, optional(resource_clause), optional(password_options), optional(account_attribute)),
		sequence(resource_clause, optional(password_options), optional(account_attribute)),
		sequence(password_options, optional(account_attribute)),
		account_attribute,
	)
);
/** SSL and X509 stand alone. CIPHER, ISSUER and SUBJECT can follow each other, with or without AND. */
export const require_clause = rule(() =>
	sequence(k.REQUIRE, choice(k.NONE, k.SSL, k.X509, list(tls_option, { separator: optional(k.AND) })))
);
export const tls_option = rule(() => sequence(choice(k.CIPHER, k.ISSUER, k.SUBJECT), string_constant));
export const resource_clause = rule(() =>
	sequence(
		k.WITH,
		list(
			sequence(
				choice(k.MAX_QUERIES_PER_HOUR, k.MAX_UPDATES_PER_HOUR, k.MAX_CONNECTIONS_PER_HOUR, k.MAX_USER_CONNECTIONS),
				t.NUM,
			),
		),
	)
);
export const password_options = rule(() => list(password_option));
export const password_option = rule(() =>
	choice(
		sequence(k.PASSWORD, k.EXPIRE, optional(choice(k.DEFAULT, k.NEVER, sequence(k.INTERVAL, t.NUM, k.DAY)))),
		sequence(k.PASSWORD, k.HISTORY, choice(k.DEFAULT, t.NUM)),
		sequence(k.PASSWORD, k.REUSE, k.INTERVAL, choice(k.DEFAULT, sequence(t.NUM, k.DAY))),
		sequence(k.PASSWORD, k.REQUIRE, k.CURRENT, optional(current_password_requirement)),
		sequence(k.FAILED_LOGIN_ATTEMPTS, t.NUM),
		sequence(k.PASSWORD_LOCK_TIME, choice(t.NUM, k.UNBOUNDED)),
		sequence(k.ACCOUNT, choice(k.LOCK, k.UNLOCK)),
	)
);
export const current_password_requirement = rule(() => choice(k.DEFAULT, k.OPTIONAL));
export const account_attribute = rule(() => sequence(choice(k.COMMENT, k.ATTRIBUTE), string_constant));

/**
 * GRANT of privileges ON an object, of PROXY ON an account, or of roles. A privilege whose word is not reserved, such
 * as SUPER or a dynamic privilege, reads like a role, and a grammar check tells them apart.
 */
export const grant_statement = rule(() =>
	choice(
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
	)
);

/** Gives PROXY before ON the reading of GRANT PROXY ON an account, and not of a privilege named PROXY. */
export const securityPrecedence = [left(k.PROXY)];
export const grant_as = rule(() => sequence(k.AS, account_name, optional(sequence(k.WITH, k.ROLE, role_choice))));

export const revoke_statement = rule(() =>
	sequence(
		k.REVOKE,
		optional(if_exists),
		choice(sequence(k.PROXY, k.ON, account_name), sequence(grant_item_list, optional(sequence(k.ON, grant_target)))),
		k.FROM,
		account_list,
		optional(sequence(k.IGNORE, k.UNKNOWN, k.USER)),
	)
);

export const grant_item_list = rule(() => list(grant_item, { separator: ',' }));
export const grant_item = rule(() => choice(sequence(privilege, optional(name_list_in_parentheses)), account_name));

/** The privileges whose first word is reserved, and REPLICATION CLIENT and REPLICATION SLAVE. */
export const privilege = rule(() =>
	choice(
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
	)
);

/** The object of a privilege: all objects, a schema, or a table or routine with or without its schema. */
export const grant_target = rule(() => choice(privilege_level, sequence(grant_object_type, privilege_level)));
export const privilege_level = rule(() =>
	choice(
		'*',
		sequence('*', '.', '*'),
		sequence(identifier, '.', '*'),
		identifier,
		sequence(identifier, '.', identifier),
	)
);
export const grant_object_type = rule(() => choice(k.TABLE, k.FUNCTION, k.PROCEDURE, k.EVENT, k.LIBRARY));
