// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { qual_all_Op } from './expression-parts.ts';
import { relation_expr } from './from-clause.ts';
import { reserved_keyword } from './keyword-categories.ts';
import { ColLabel, RoleId, RoleSpec, Sconst, name, qualified_name } from './names.ts';
import { opt_drop_behavior } from './start.ts';
import { reloptions } from './statements-alter-table.ts';
import { NumericOnly, opt_procedural } from './statements-create-objects.ts';
import { any_name } from './statements-drop.ts';
import {
	aggregate_with_argtypes, func_type, function_with_argtypes, operator_with_argtypes,
} from './statements-functions.ts';
import {
	AGGREGATE, ALTER, ATTRIBUTE, CLASS, COLLATION, COLUMN, CONFIGURATION, CONSTRAINT, CONVERSION, DATA, DATABASE, DEPENDS,
	DICTIONARY, DOMAIN, EVENT, EXISTS, EXTENSION, FAMILY, FOREIGN, FUNCTION, GROUP, IF, INDEX, LANGUAGE, LARGE,
	MATERIALIZED, NO, NONE, OBJECT, ON, OPERATOR, OWNER, PARSER, POLICY, PROCEDURE, PUBLICATION, RENAME, RESET, ROLE,
	ROUTINE, RULE, SCHEMA, SEARCH, SEQUENCE, SERVER, SET, STATISTICS, SUBSCRIPTION, TABLE, TABLESPACE, TEMPLATE, TEXT, TO,
	TRIGGER, TYPE, USER, USING, VIEW, WRAPPER,
} from './tokens.ts';

// gram.y line 9492
export const AlterTblSpcStmt = rule(() => choice(
	sequence(ALTER, TABLESPACE, name, SET, reloptions),
	sequence(ALTER, TABLESPACE, name, RESET, reloptions),
));

// gram.y line 9521
export const RenameStmt = rule(() => choice(
	sequence(ALTER, AGGREGATE, aggregate_with_argtypes, RENAME, TO, name),
	sequence(ALTER, COLLATION, any_name, RENAME, TO, name),
	sequence(ALTER, CONVERSION, any_name, RENAME, TO, name),
	sequence(ALTER, DATABASE, name, RENAME, TO, name),
	sequence(ALTER, DOMAIN, any_name, RENAME, TO, name),
	sequence(ALTER, DOMAIN, any_name, RENAME, CONSTRAINT, name, TO, name),
	sequence(ALTER, FOREIGN, DATA, WRAPPER, name, RENAME, TO, name),
	sequence(ALTER, FUNCTION, function_with_argtypes, RENAME, TO, name),
	sequence(ALTER, GROUP, RoleId, RENAME, TO, RoleId),
	sequence(ALTER, opt_procedural, LANGUAGE, name, RENAME, TO, name),
	sequence(ALTER, OPERATOR, CLASS, any_name, USING, name, RENAME, TO, name),
	sequence(ALTER, OPERATOR, FAMILY, any_name, USING, name, RENAME, TO, name),
	sequence(ALTER, POLICY, name, ON, qualified_name, RENAME, TO, name),
	sequence(ALTER, POLICY, IF, EXISTS, name, ON, qualified_name, RENAME, TO, name),
	sequence(ALTER, PROCEDURE, function_with_argtypes, RENAME, TO, name),
	sequence(ALTER, PUBLICATION, name, RENAME, TO, name),
	sequence(ALTER, ROUTINE, function_with_argtypes, RENAME, TO, name),
	sequence(ALTER, SCHEMA, name, RENAME, TO, name),
	sequence(ALTER, SERVER, name, RENAME, TO, name),
	sequence(ALTER, SUBSCRIPTION, name, RENAME, TO, name),
	sequence(ALTER, TABLE, relation_expr, RENAME, TO, name),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, RENAME, TO, name),
	sequence(ALTER, SEQUENCE, qualified_name, RENAME, TO, name),
	sequence(ALTER, SEQUENCE, IF, EXISTS, qualified_name, RENAME, TO, name),
	sequence(ALTER, VIEW, qualified_name, RENAME, TO, name),
	sequence(ALTER, VIEW, IF, EXISTS, qualified_name, RENAME, TO, name),
	sequence(ALTER, MATERIALIZED, VIEW, qualified_name, RENAME, TO, name),
	sequence(ALTER, MATERIALIZED, VIEW, IF, EXISTS, qualified_name, RENAME, TO, name),
	sequence(ALTER, INDEX, qualified_name, RENAME, TO, name),
	sequence(ALTER, INDEX, IF, EXISTS, qualified_name, RENAME, TO, name),
	sequence(ALTER, FOREIGN, TABLE, relation_expr, RENAME, TO, name),
	sequence(ALTER, FOREIGN, TABLE, IF, EXISTS, relation_expr, RENAME, TO, name),
	sequence(ALTER, TABLE, relation_expr, RENAME, opt_column, name, TO, name),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, RENAME, opt_column, name, TO, name),
	sequence(ALTER, VIEW, qualified_name, RENAME, opt_column, name, TO, name),
	sequence(ALTER, VIEW, IF, EXISTS, qualified_name, RENAME, opt_column, name, TO, name),
	sequence(ALTER, MATERIALIZED, VIEW, qualified_name, RENAME, opt_column, name, TO, name),
	sequence(ALTER, MATERIALIZED, VIEW, IF, EXISTS, qualified_name, RENAME, opt_column, name, TO, name),
	sequence(ALTER, TABLE, relation_expr, RENAME, CONSTRAINT, name, TO, name),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, RENAME, CONSTRAINT, name, TO, name),
	sequence(ALTER, FOREIGN, TABLE, relation_expr, RENAME, opt_column, name, TO, name),
	sequence(ALTER, FOREIGN, TABLE, IF, EXISTS, relation_expr, RENAME, opt_column, name, TO, name),
	sequence(ALTER, RULE, name, ON, qualified_name, RENAME, TO, name),
	sequence(ALTER, TRIGGER, name, ON, qualified_name, RENAME, TO, name),
	sequence(ALTER, EVENT, TRIGGER, name, RENAME, TO, name),
	sequence(ALTER, ROLE, RoleId, RENAME, TO, RoleId),
	sequence(ALTER, USER, RoleId, RENAME, TO, RoleId),
	sequence(ALTER, TABLESPACE, name, RENAME, TO, name),
	sequence(ALTER, STATISTICS, any_name, RENAME, TO, name),
	sequence(ALTER, TEXT, SEARCH, PARSER, any_name, RENAME, TO, name),
	sequence(ALTER, TEXT, SEARCH, DICTIONARY, any_name, RENAME, TO, name),
	sequence(ALTER, TEXT, SEARCH, TEMPLATE, any_name, RENAME, TO, name),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, RENAME, TO, name),
	sequence(ALTER, TYPE, any_name, RENAME, TO, name),
	sequence(ALTER, TYPE, any_name, RENAME, ATTRIBUTE, name, TO, name, opt_drop_behavior),
));

// gram.y line 10109
export const opt_column = rule(() => optional(COLUMN));

// gram.y line 10113
export const opt_set_data = rule(() => optional(sequence(SET, DATA)));

// gram.y line 10123
export const AlterObjectDependsStmt = rule(() => choice(
	sequence(ALTER, FUNCTION, function_with_argtypes, opt_no, DEPENDS, ON, EXTENSION, name),
	sequence(ALTER, PROCEDURE, function_with_argtypes, opt_no, DEPENDS, ON, EXTENSION, name),
	sequence(ALTER, ROUTINE, function_with_argtypes, opt_no, DEPENDS, ON, EXTENSION, name),
	sequence(ALTER, TRIGGER, name, ON, qualified_name, opt_no, DEPENDS, ON, EXTENSION, name),
	sequence(ALTER, MATERIALIZED, VIEW, qualified_name, opt_no, DEPENDS, ON, EXTENSION, name),
	sequence(ALTER, INDEX, qualified_name, opt_no, DEPENDS, ON, EXTENSION, name),
));

// gram.y line 10187
export const opt_no = rule(() => optional(NO));

// gram.y line 10197
export const AlterObjectSchemaStmt = rule(() => choice(
	sequence(ALTER, AGGREGATE, aggregate_with_argtypes, SET, SCHEMA, name),
	sequence(ALTER, COLLATION, any_name, SET, SCHEMA, name),
	sequence(ALTER, CONVERSION, any_name, SET, SCHEMA, name),
	sequence(ALTER, DOMAIN, any_name, SET, SCHEMA, name),
	sequence(ALTER, EXTENSION, name, SET, SCHEMA, name),
	sequence(ALTER, FUNCTION, function_with_argtypes, SET, SCHEMA, name),
	sequence(ALTER, OPERATOR, operator_with_argtypes, SET, SCHEMA, name),
	sequence(ALTER, OPERATOR, CLASS, any_name, USING, name, SET, SCHEMA, name),
	sequence(ALTER, OPERATOR, FAMILY, any_name, USING, name, SET, SCHEMA, name),
	sequence(ALTER, PROCEDURE, function_with_argtypes, SET, SCHEMA, name),
	sequence(ALTER, ROUTINE, function_with_argtypes, SET, SCHEMA, name),
	sequence(ALTER, TABLE, relation_expr, SET, SCHEMA, name),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, SET, SCHEMA, name),
	sequence(ALTER, STATISTICS, any_name, SET, SCHEMA, name),
	sequence(ALTER, TEXT, SEARCH, PARSER, any_name, SET, SCHEMA, name),
	sequence(ALTER, TEXT, SEARCH, DICTIONARY, any_name, SET, SCHEMA, name),
	sequence(ALTER, TEXT, SEARCH, TEMPLATE, any_name, SET, SCHEMA, name),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, SET, SCHEMA, name),
	sequence(ALTER, SEQUENCE, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, SEQUENCE, IF, EXISTS, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, VIEW, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, VIEW, IF, EXISTS, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, MATERIALIZED, VIEW, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, MATERIALIZED, VIEW, IF, EXISTS, qualified_name, SET, SCHEMA, name),
	sequence(ALTER, FOREIGN, TABLE, relation_expr, SET, SCHEMA, name),
	sequence(ALTER, FOREIGN, TABLE, IF, EXISTS, relation_expr, SET, SCHEMA, name),
	sequence(ALTER, TYPE, any_name, SET, SCHEMA, name),
));

// gram.y line 10476
export const AlterOperatorStmt = rule(() => sequence(ALTER, OPERATOR, operator_with_argtypes, SET, '(', operator_def_list, ')'));

// gram.y line 10487
export const operator_def_list = rule(() => list(operator_def_elem, { separator: ',' }));

// gram.y line 10491
export const operator_def_elem = rule(() => choice(
	sequence(ColLabel, '=', NONE),
	sequence(ColLabel, '=', operator_def_arg),
	ColLabel,
));

/* must be similar enough to def_arg to avoid reduce/reduce conflicts */
// gram.y line 10500
export const operator_def_arg = rule(() => choice(func_type, reserved_keyword, qual_all_Op, NumericOnly, Sconst));

// gram.y line 10516
export const AlterTypeStmt = rule(() => sequence(ALTER, TYPE, any_name, SET, '(', operator_def_list, ')'));

// gram.y line 10533
export const AlterOwnerStmt = rule(() => choice(
	sequence(ALTER, AGGREGATE, aggregate_with_argtypes, OWNER, TO, RoleSpec),
	sequence(ALTER, COLLATION, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, CONVERSION, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, DATABASE, name, OWNER, TO, RoleSpec),
	sequence(ALTER, DOMAIN, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, FUNCTION, function_with_argtypes, OWNER, TO, RoleSpec),
	sequence(ALTER, opt_procedural, LANGUAGE, name, OWNER, TO, RoleSpec),
	sequence(ALTER, LARGE, OBJECT, NumericOnly, OWNER, TO, RoleSpec),
	sequence(ALTER, OPERATOR, operator_with_argtypes, OWNER, TO, RoleSpec),
	sequence(ALTER, OPERATOR, CLASS, any_name, USING, name, OWNER, TO, RoleSpec),
	sequence(ALTER, OPERATOR, FAMILY, any_name, USING, name, OWNER, TO, RoleSpec),
	sequence(ALTER, PROCEDURE, function_with_argtypes, OWNER, TO, RoleSpec),
	sequence(ALTER, ROUTINE, function_with_argtypes, OWNER, TO, RoleSpec),
	sequence(ALTER, SCHEMA, name, OWNER, TO, RoleSpec),
	sequence(ALTER, TYPE, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, TABLESPACE, name, OWNER, TO, RoleSpec),
	sequence(ALTER, STATISTICS, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, TEXT, SEARCH, DICTIONARY, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, OWNER, TO, RoleSpec),
	sequence(ALTER, FOREIGN, DATA, WRAPPER, name, OWNER, TO, RoleSpec),
	sequence(ALTER, SERVER, name, OWNER, TO, RoleSpec),
	sequence(ALTER, EVENT, TRIGGER, name, OWNER, TO, RoleSpec),
	sequence(ALTER, PUBLICATION, name, OWNER, TO, RoleSpec),
	sequence(ALTER, SUBSCRIPTION, name, OWNER, TO, RoleSpec),
));
