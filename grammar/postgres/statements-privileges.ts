// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { ColId, ColLabel, RoleSpec, name_list, qualified_name_list, role_list } from './names.ts';
import { opt_drop_behavior } from './start.ts';
import { NumericOnly_list } from './statements-create-objects.ts';
import { columnList, opt_column_list } from './statements-create-table.ts';
import { any_name_list } from './statements-drop.ts';
import { function_with_argtypes_list } from './statements-functions.ts';
import {
	ALL, ALTER, BY, CREATE, DATA, DATABASE, DEFAULT, DOMAIN, FALSE, FOR, FOREIGN, FROM, FUNCTION, FUNCTIONS, GRANT,
	GRANTED, GROUP, IN, LANGUAGE, LARGE, OBJECT, OBJECTS, ON, OPTION, PARAMETER, PRIVILEGES, PROCEDURE, PROCEDURES,
	REFERENCES, REVOKE, ROLE, ROUTINE, ROUTINES, SCHEMA, SCHEMAS, SELECT, SEQUENCE, SEQUENCES, SERVER, SYSTEM, TABLE,
	TABLES, TABLESPACE, TO, TRUE, TYPE, TYPES, USER, WITH, WRAPPER,
} from './tokens.ts';

// gram.y line 7774
export const GrantStmt = rule(() => sequence(GRANT, privileges, ON, privilege_target, TO, grantee_list, opt_grant_grant_option, opt_granted_by));

// gram.y line 7791
export const RevokeStmt = rule(() => choice(
	sequence(REVOKE, privileges, ON, privilege_target, FROM, grantee_list, opt_granted_by, opt_drop_behavior),
	sequence(REVOKE, GRANT, OPTION, FOR, privileges, ON, privilege_target, FROM, grantee_list, opt_granted_by, opt_drop_behavior),
));

/* either ALL [PRIVILEGES] or a list of individual privileges */
// gram.y line 7836
export const privileges = rule(() => choice(
	privilege_list,
	ALL,
	sequence(ALL, PRIVILEGES),
	sequence(ALL, '(', columnList, ')'),
	sequence(ALL, PRIVILEGES, '(', columnList, ')'),
));

// gram.y line 7860
export const privilege_list = rule(() => list(privilege, { separator: ',' }));

// gram.y line 7864
export const privilege = rule(() => choice(
	sequence(SELECT, opt_column_list),
	sequence(REFERENCES, opt_column_list),
	sequence(CREATE, opt_column_list),
	sequence(ALTER, SYSTEM),
	sequence(ColId, opt_column_list),
));

// gram.y line 7905
export const parameter_name_list = rule(() => list(parameter_name, { separator: ',' }));

// gram.y line 7916
export const parameter_name = rule(() => list(ColId, { separator: '.' }));

/* Don't bother trying to fold the first two rules into one using
 * opt_table.  You're going to get conflicts.
 */
// gram.y line 7931
export const privilege_target = rule(() => choice(
	qualified_name_list,
	sequence(TABLE, qualified_name_list),
	sequence(SEQUENCE, qualified_name_list),
	sequence(FOREIGN, DATA, WRAPPER, name_list),
	sequence(FOREIGN, SERVER, name_list),
	sequence(FUNCTION, function_with_argtypes_list),
	sequence(PROCEDURE, function_with_argtypes_list),
	sequence(ROUTINE, function_with_argtypes_list),
	sequence(DATABASE, name_list),
	sequence(DOMAIN, any_name_list),
	sequence(LANGUAGE, name_list),
	sequence(LARGE, OBJECT, NumericOnly_list),
	sequence(PARAMETER, parameter_name_list),
	sequence(SCHEMA, name_list),
	sequence(TABLESPACE, name_list),
	sequence(TYPE, any_name_list),
	sequence(ALL, TABLES, IN, SCHEMA, name_list),
	sequence(ALL, SEQUENCES, IN, SCHEMA, name_list),
	sequence(ALL, FUNCTIONS, IN, SCHEMA, name_list),
	sequence(ALL, PROCEDURES, IN, SCHEMA, name_list),
	sequence(ALL, ROUTINES, IN, SCHEMA, name_list),
));

// gram.y line 8123
export const grantee_list = rule(() => list(grantee, { separator: ',' }));

// gram.y line 8128
export const grantee = rule(() => choice(RoleSpec, sequence(GROUP, RoleSpec)));

// gram.y line 8134
export const opt_grant_grant_option = rule(() => optional(sequence(WITH, GRANT, OPTION)));

// gram.y line 8145
export const GrantRoleStmt = rule(() => choice(
	sequence(GRANT, privilege_list, TO, role_list, opt_granted_by),
	sequence(GRANT, privilege_list, TO, role_list, WITH, grant_role_opt_list, opt_granted_by),
));

// gram.y line 8170
export const RevokeRoleStmt = rule(() => choice(
	sequence(REVOKE, privilege_list, FROM, role_list, opt_granted_by, opt_drop_behavior),
	sequence(REVOKE, ColId, OPTION, FOR, privilege_list, FROM, role_list, opt_granted_by, opt_drop_behavior),
));

// gram.y line 8200
export const grant_role_opt_list = rule(() => choice(sequence(grant_role_opt_list, ',', grant_role_opt), grant_role_opt));

// gram.y line 8205
export const grant_role_opt = rule(() => sequence(ColLabel, grant_role_opt_value));

// gram.y line 8212
export const grant_role_opt_value = rule(() => choice(OPTION, TRUE, FALSE));

// gram.y line 8218
export const opt_granted_by = rule(() => optional(sequence(GRANTED, BY, RoleSpec)));

// gram.y line 8228
export const AlterDefaultPrivilegesStmt = rule(() => sequence(ALTER, DEFAULT, PRIVILEGES, DefACLOptionList, DefACLAction));

// gram.y line 8239
export const DefACLOptionList = rule(() => optional(sequence(DefACLOptionList, DefACLOption)));

// gram.y line 8244
export const DefACLOption = rule(() => choice(
	sequence(IN, SCHEMA, name_list),
	sequence(FOR, ROLE, role_list),
	sequence(FOR, USER, role_list),
));

/*
 * This should match GRANT/REVOKE, except that individual target objects
 * are not mentioned and we only allow a subset of object types.
 */
// gram.y line 8263
export const DefACLAction = rule(() => choice(
	sequence(GRANT, privileges, ON, defacl_privilege_target, TO, grantee_list, opt_grant_grant_option),
	sequence(REVOKE, privileges, ON, defacl_privilege_target, FROM, grantee_list, opt_drop_behavior),
	sequence(REVOKE, GRANT, OPTION, FOR, privileges, ON, defacl_privilege_target, FROM, grantee_list, opt_drop_behavior),
));

// gram.y line 8310
export const defacl_privilege_target = rule(() => choice(
	TABLES,
	FUNCTIONS,
	ROUTINES,
	SEQUENCES,
	TYPES,
	SCHEMAS,
	sequence(LARGE, OBJECTS),
));
