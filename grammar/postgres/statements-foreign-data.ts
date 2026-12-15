// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { relation_expr_list } from './from-clause.ts';
import { ColLabel, RoleSpec, Sconst, name, qualified_name } from './names.ts';
import { PartitionBoundSpec } from './statements-alter-table.ts';
import { handler_name } from './statements-create-objects.ts';
import { OptInherit, OptTableElementList, OptTypedTableElementList } from './statements-create-table.ts';
import {
	ADD, ALTER, CONNECTION, CREATE, DATA, DROP, EXCEPT, EXISTS, FOR, FOREIGN, FROM, HANDLER, IF, IMPORT, INTO, LIMIT,
	MAPPING, NO, NOT, NULL, OF, OPTIONS, PARTITION, SCHEMA, SERVER, SET, TABLE, TO, TYPE, USER, VALIDATOR, VERSION,
	WRAPPER,
} from './tokens.ts';

// gram.y line 5530
export const CreateFdwStmt = rule(() => sequence(CREATE, FOREIGN, DATA, WRAPPER, name, opt_fdw_options, create_generic_options));

// gram.y line 5541
export const fdw_option = rule(() => choice(
	sequence(HANDLER, handler_name),
	sequence(NO, HANDLER),
	sequence(VALIDATOR, handler_name),
	sequence(NO, VALIDATOR),
	sequence(CONNECTION, handler_name),
	sequence(NO, CONNECTION),
));

// gram.y line 5550
export const fdw_options = rule(() => list(fdw_option));

// gram.y line 5555
export const opt_fdw_options = rule(() => optional(fdw_options));

// gram.y line 5567
export const AlterFdwStmt = rule(() => choice(
	sequence(ALTER, FOREIGN, DATA, WRAPPER, name, opt_fdw_options, alter_generic_options),
	sequence(ALTER, FOREIGN, DATA, WRAPPER, name, fdw_options),
));

/* Options definition for CREATE FDW, SERVER and USER MAPPING */
// gram.y line 5588
export const create_generic_options = rule(() => optional(sequence(OPTIONS, '(', generic_option_list, ')')));

// gram.y line 5593
export const generic_option_list = rule(() => list(generic_option_elem, { separator: ',' }));

/* Options definition for ALTER FDW, SERVER and USER MAPPING */
// gram.y line 5605
export const alter_generic_options = rule(() => sequence(OPTIONS, '(', alter_generic_option_list, ')'));

// gram.y line 5609
export const alter_generic_option_list = rule(() => list(alter_generic_option_elem, { separator: ',' }));

// gram.y line 5620
export const alter_generic_option_elem = rule(() => choice(
	generic_option_elem,
	sequence(SET, generic_option_elem),
	sequence(ADD, generic_option_elem),
	sequence(DROP, generic_option_name),
));

// gram.y line 5641
export const generic_option_elem = rule(() => sequence(generic_option_name, generic_option_arg));

// gram.y line 5648
export const generic_option_name = rule(() => ColLabel);

/* We could use def_arg here, but the spec only requires string literals */
// gram.y line 5653
export const generic_option_arg = rule(() => Sconst);

// gram.y line 5664
export const CreateForeignServerStmt = rule(() => choice(
	sequence(CREATE, SERVER, name, opt_type, opt_foreign_server_version, FOREIGN, DATA, WRAPPER, name, create_generic_options),
	sequence(CREATE, SERVER, IF, NOT, EXISTS, name, opt_type, opt_foreign_server_version, FOREIGN, DATA, WRAPPER, name, create_generic_options),
));

// gram.y line 5692
export const opt_type = rule(() => optional(sequence(TYPE, Sconst)));

// gram.y line 5698
export const foreign_server_version = rule(() => choice(sequence(VERSION, Sconst), sequence(VERSION, NULL)));

// gram.y line 5703
export const opt_foreign_server_version = rule(() => optional(foreign_server_version));

// gram.y line 5715
export const AlterForeignServerStmt = rule(() => choice(
	sequence(ALTER, SERVER, name, foreign_server_version, alter_generic_options),
	sequence(ALTER, SERVER, name, foreign_server_version),
	sequence(ALTER, SERVER, name, alter_generic_options),
));

// gram.y line 5751
export const CreateForeignTableStmt = rule(() => choice(
	sequence(CREATE, FOREIGN, TABLE, qualified_name, '(', OptTableElementList, ')', OptInherit, SERVER, name, create_generic_options),
	sequence(CREATE, FOREIGN, TABLE, IF, NOT, EXISTS, qualified_name, '(', OptTableElementList, ')', OptInherit, SERVER, name, create_generic_options),
	sequence(CREATE, FOREIGN, TABLE, qualified_name, PARTITION, OF, qualified_name, OptTypedTableElementList, PartitionBoundSpec, SERVER, name, create_generic_options),
	sequence(CREATE, FOREIGN, TABLE, IF, NOT, EXISTS, qualified_name, PARTITION, OF, qualified_name, OptTypedTableElementList, PartitionBoundSpec, SERVER, name, create_generic_options),
));

// gram.y line 5849
export const ImportForeignSchemaStmt = rule(() => sequence(IMPORT, FOREIGN, SCHEMA, name, import_qualification, FROM, SERVER, name, INTO, name, create_generic_options));

// gram.y line 5865
export const import_qualification_type = rule(() => choice(sequence(LIMIT, TO), EXCEPT));

// gram.y line 5870
export const import_qualification = rule(() => optional(sequence(import_qualification_type, '(', relation_expr_list, ')')));

// gram.y line 5895
export const CreateUserMappingStmt = rule(() => choice(
	sequence(CREATE, USER, MAPPING, FOR, auth_ident, SERVER, name, create_generic_options),
	sequence(CREATE, USER, MAPPING, IF, NOT, EXISTS, FOR, auth_ident, SERVER, name, create_generic_options),
));

/* User mapping authorization identifier */
// gram.y line 5918
export const auth_ident = rule(() => choice(RoleSpec, USER));

// gram.y line 5931
export const DropUserMappingStmt = rule(() => choice(
	sequence(DROP, USER, MAPPING, FOR, auth_ident, SERVER, name),
	sequence(DROP, USER, MAPPING, IF, EXISTS, FOR, auth_ident, SERVER, name),
));

// gram.y line 5958
export const AlterUserMappingStmt = rule(() => sequence(ALTER, USER, MAPPING, FOR, auth_ident, SERVER, name, alter_generic_options));
