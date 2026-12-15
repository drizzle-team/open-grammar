// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, nothing, optional, rule, sequence } from '../../generator/rules.ts';
import { func_application } from './expressions.ts';
import { ColId, Iconst, RoleId, RoleSpec, Sconst, SignedIconst, name, role_list } from './names.ts';
import { opt_single_name } from './start.ts';
import { CreateSeqStmt, ViewStmt } from './statements-create-objects.ts';
import { CreateStmt } from './statements-create-table.ts';
import { IndexStmt } from './statements-indexes.ts';
import { CreateTrigStmt } from './statements-policies-triggers.ts';
import { GrantStmt } from './statements-privileges.ts';
import { SetResetClause } from './statements-settings.ts';
import {
	ADD, ADMIN, ALL, ALTER, AUTHORIZATION, CALL, CONNECTION, CREATE, DATABASE, DROP, ENCRYPTED, EXISTS, GROUP, IDENTIFIER,
	IF, IN, INHERIT, LIMIT, NOT, NULL, PASSWORD, ROLE, SCHEMA, SYSID, UNENCRYPTED, UNTIL, USER, VALID, WITH,
	WITH_BEFORE_TIME_OR_ORDINALITY,
} from './tokens.ts';

// gram.y line 1200
export const CallStmt = rule(() => sequence(CALL, func_application));

// gram.y line 1215
export const CreateRoleStmt = rule(() => sequence(CREATE, ROLE, RoleId, opt_with, OptRoleList));

// gram.y line 1228
export const opt_with = rule(() => optional(choice(WITH, WITH_BEFORE_TIME_OR_ORDINALITY)));

/*
 * Options for CREATE ROLE and ALTER ROLE (also used by CREATE/ALTER USER
 * for backwards compatibility).  Note: the only option required by SQL99
 * is "WITH ADMIN name".
 */
// gram.y line 1238
export const OptRoleList = rule(() => optional(sequence(OptRoleList, CreateOptRoleElem)));

// gram.y line 1243
export const AlterOptRoleList = rule(() => optional(sequence(AlterOptRoleList, AlterOptRoleElem)));

// gram.y line 1248
export const AlterOptRoleElem = rule(() => choice(
	sequence(PASSWORD, Sconst),
	sequence(PASSWORD, NULL),
	sequence(ENCRYPTED, PASSWORD, Sconst),
	sequence(UNENCRYPTED, PASSWORD, Sconst),
	INHERIT,
	sequence(CONNECTION, LIMIT, SignedIconst),
	sequence(VALID, UNTIL, Sconst),
	sequence(USER, role_list),
	IDENTIFIER,
));

// gram.y line 1340
export const CreateOptRoleElem = rule(() => choice(
	AlterOptRoleElem,
	sequence(SYSID, Iconst),
	sequence(ADMIN, role_list),
	sequence(ROLE, role_list),
	sequence(IN, ROLE, role_list),
	sequence(IN, GROUP, role_list),
));

// gram.y line 1372
export const CreateUserStmt = rule(() => sequence(CREATE, USER, RoleId, opt_with, OptRoleList));

// gram.y line 1391
export const AlterRoleStmt = rule(() => choice(
	sequence(ALTER, ROLE, RoleSpec, opt_with, AlterOptRoleList),
	sequence(ALTER, USER, RoleSpec, opt_with, AlterOptRoleList),
));

// gram.y line 1412
export const opt_in_database = rule(() => choice(nothing, sequence(IN, DATABASE, name)));

// gram.y line 1417
export const AlterRoleSetStmt = rule(() => choice(
	sequence(ALTER, ROLE, RoleSpec, opt_in_database, SetResetClause),
	sequence(ALTER, ROLE, ALL, opt_in_database, SetResetClause),
	sequence(ALTER, USER, RoleSpec, opt_in_database, SetResetClause),
	sequence(ALTER, USER, ALL, opt_in_database, SetResetClause),
));

// gram.y line 1466
export const DropRoleStmt = rule(() => choice(
	sequence(DROP, ROLE, role_list),
	sequence(DROP, ROLE, IF, EXISTS, role_list),
	sequence(DROP, USER, role_list),
	sequence(DROP, USER, IF, EXISTS, role_list),
	sequence(DROP, GROUP, role_list),
	sequence(DROP, GROUP, IF, EXISTS, role_list),
));

// gram.y line 1524
export const CreateGroupStmt = rule(() => sequence(CREATE, GROUP, RoleId, opt_with, OptRoleList));

// gram.y line 1543
export const AlterGroupStmt = rule(() => sequence(ALTER, GROUP, RoleSpec, add_drop, USER, role_list));

// gram.y line 1556
export const add_drop = rule(() => choice(ADD, DROP));

// gram.y line 1567
export const CreateSchemaStmt = rule(() => choice(
	sequence(CREATE, SCHEMA, opt_single_name, AUTHORIZATION, RoleSpec, OptSchemaEltList),
	sequence(CREATE, SCHEMA, ColId, OptSchemaEltList),
	sequence(CREATE, SCHEMA, IF, NOT, EXISTS, opt_single_name, AUTHORIZATION, RoleSpec, OptSchemaEltList),
	sequence(CREATE, SCHEMA, IF, NOT, EXISTS, ColId, OptSchemaEltList),
));

// gram.y line 1624
export const OptSchemaEltList = rule(() => optional(sequence(OptSchemaEltList, schema_stmt)));

/*
 *	schema_stmt are the ones that can show up inside a CREATE SCHEMA
 *	statement (in addition to by themselves).
 */
// gram.y line 1637
export const schema_stmt = rule(() => choice(CreateStmt, IndexStmt, CreateSeqStmt, CreateTrigStmt, GrantStmt, ViewStmt));
