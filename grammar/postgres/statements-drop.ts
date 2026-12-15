// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { relation_expr_list } from './from-clause.ts';
import { ColId, RoleSpec, Sconst, attr_name, name, name_list, role_list } from './names.ts';
import { opt_table } from './queries.ts';
import { opt_drop_behavior } from './start.ts';
import { NumericOnly, opt_procedural } from './statements-create-objects.ts';
import { aggregate_with_argtypes, function_with_argtypes, operator_with_argtypes } from './statements-functions.ts';
import { NonReservedWord_or_Sconst } from './statements-settings.ts';
import { Typename } from './types.ts';
import {
	ACCESS, AGGREGATE, AS, BY, CAST, CLASS, COLLATION, COLUMN, COMMENT, CONCURRENTLY, CONFIGURATION, CONSTRAINT, CONTINUE,
	CONVERSION, DATA, DATABASE, DICTIONARY, DOMAIN, DROP, EVENT, EXISTS, EXTENSION, FAMILY, FOR, FOREIGN, FUNCTION,
	IDENTITY, IF, INDEX, IS, LABEL, LANGUAGE, LARGE, MATERIALIZED, METHOD, NULL, OBJECT, ON, OPERATOR, OWNED, PARSER,
	POLICY, PROCEDURE, PUBLICATION, REASSIGN, RESTART, ROLE, ROUTINE, RULE, SCHEMA, SEARCH, SECURITY, SEQUENCE, SERVER,
	STATISTICS, SUBSCRIPTION, TABLE, TABLESPACE, TEMPLATE, TEXT, TO, TRANSFORM, TRIGGER, TRUNCATE, TYPE, USING, VIEW,
	WRAPPER,
} from './tokens.ts';

/*****************************************************************************
 *
 *		QUERY:
 *
 *		DROP OWNED BY username [, username ...] [ RESTRICT | CASCADE ]
 *		REASSIGN OWNED BY username [, username ...] TO username
 *
 *****************************************************************************/
// gram.y line 6987
export const DropOwnedStmt = rule(() => sequence(DROP, OWNED, BY, role_list, opt_drop_behavior));

// gram.y line 6998
export const ReassignOwnedStmt = rule(() => sequence(REASSIGN, OWNED, BY, role_list, TO, RoleSpec));

// gram.y line 7018
export const DropStmt = rule(() => choice(
	sequence(DROP, object_type_any_name, IF, EXISTS, any_name_list, opt_drop_behavior),
	sequence(DROP, object_type_any_name, any_name_list, opt_drop_behavior),
	sequence(DROP, drop_type_name, IF, EXISTS, name_list, opt_drop_behavior),
	sequence(DROP, drop_type_name, name_list, opt_drop_behavior),
	sequence(DROP, object_type_name_on_any_name, name, ON, any_name, opt_drop_behavior),
	sequence(DROP, object_type_name_on_any_name, IF, EXISTS, name, ON, any_name, opt_drop_behavior),
	sequence(DROP, TYPE, type_name_list, opt_drop_behavior),
	sequence(DROP, TYPE, IF, EXISTS, type_name_list, opt_drop_behavior),
	sequence(DROP, DOMAIN, type_name_list, opt_drop_behavior),
	sequence(DROP, DOMAIN, IF, EXISTS, type_name_list, opt_drop_behavior),
	sequence(DROP, INDEX, CONCURRENTLY, any_name_list, opt_drop_behavior),
	sequence(DROP, INDEX, CONCURRENTLY, IF, EXISTS, any_name_list, opt_drop_behavior),
));

/* object types taking any_name/any_name_list */
// gram.y line 7153
export const object_type_any_name = rule(() => choice(
	TABLE,
	SEQUENCE,
	VIEW,
	sequence(MATERIALIZED, VIEW),
	INDEX,
	sequence(FOREIGN, TABLE),
	COLLATION,
	CONVERSION,
	STATISTICS,
	sequence(TEXT, SEARCH, PARSER),
	sequence(TEXT, SEARCH, DICTIONARY),
	sequence(TEXT, SEARCH, TEMPLATE),
	sequence(TEXT, SEARCH, CONFIGURATION),
));

// gram.y line 7175
export const object_type_name = rule(() => choice(drop_type_name, DATABASE, ROLE, SUBSCRIPTION, TABLESPACE));

// gram.y line 7183
export const drop_type_name = rule(() => choice(
	sequence(ACCESS, METHOD),
	sequence(EVENT, TRIGGER),
	EXTENSION,
	sequence(FOREIGN, DATA, WRAPPER),
	sequence(opt_procedural, LANGUAGE),
	PUBLICATION,
	SCHEMA,
	SERVER,
));

/* object types attached to a table */
// gram.y line 7195
export const object_type_name_on_any_name = rule(() => choice(POLICY, RULE, TRIGGER));

// gram.y line 7201
export const any_name_list = rule(() => list(any_name, { separator: ',' }));

// gram.y line 7206
export const any_name = rule(() => choice(ColId, sequence(ColId, attrs)));

// gram.y line 7210
export const attrs = rule(() => choice(sequence('.', attr_name), sequence(attrs, '.', attr_name)));

// gram.y line 7216
export const type_name_list = rule(() => list(Typename, { separator: ',' }));

// gram.y line 7228
export const TruncateStmt = rule(() => sequence(TRUNCATE, opt_table, relation_expr_list, opt_restart_seqs, opt_drop_behavior));

// gram.y line 7240
export const opt_restart_seqs = rule(() => optional(choice(sequence(CONTINUE, IDENTITY), sequence(RESTART, IDENTITY))));

// gram.y line 7252
export const CommentStmt = rule(() => choice(
	sequence(COMMENT, ON, object_type_any_name, any_name, IS, comment_text),
	sequence(COMMENT, ON, COLUMN, any_name, IS, comment_text),
	sequence(COMMENT, ON, object_type_name, name, IS, comment_text),
	sequence(COMMENT, ON, TYPE, Typename, IS, comment_text),
	sequence(COMMENT, ON, DOMAIN, Typename, IS, comment_text),
	sequence(COMMENT, ON, AGGREGATE, aggregate_with_argtypes, IS, comment_text),
	sequence(COMMENT, ON, FUNCTION, function_with_argtypes, IS, comment_text),
	sequence(COMMENT, ON, OPERATOR, operator_with_argtypes, IS, comment_text),
	sequence(COMMENT, ON, CONSTRAINT, name, ON, any_name, IS, comment_text),
	sequence(COMMENT, ON, CONSTRAINT, name, ON, DOMAIN, any_name, IS, comment_text),
	sequence(COMMENT, ON, object_type_name_on_any_name, name, ON, any_name, IS, comment_text),
	sequence(COMMENT, ON, PROCEDURE, function_with_argtypes, IS, comment_text),
	sequence(COMMENT, ON, ROUTINE, function_with_argtypes, IS, comment_text),
	sequence(COMMENT, ON, TRANSFORM, FOR, Typename, LANGUAGE, name, IS, comment_text),
	sequence(COMMENT, ON, OPERATOR, CLASS, any_name, USING, name, IS, comment_text),
	sequence(COMMENT, ON, OPERATOR, FAMILY, any_name, USING, name, IS, comment_text),
	sequence(COMMENT, ON, LARGE, OBJECT, NumericOnly, IS, comment_text),
	sequence(COMMENT, ON, CAST, '(', Typename, AS, Typename, ')', IS, comment_text),
));

// gram.y line 7422
export const comment_text = rule(() => choice(Sconst, NULL));

// gram.y line 7437
export const SecLabelStmt = rule(() => choice(
	sequence(SECURITY, LABEL, opt_provider, ON, object_type_any_name, any_name, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, COLUMN, any_name, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, object_type_name, name, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, TYPE, Typename, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, DOMAIN, Typename, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, AGGREGATE, aggregate_with_argtypes, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, FUNCTION, function_with_argtypes, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, LARGE, OBJECT, NumericOnly, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, PROCEDURE, function_with_argtypes, IS, security_label),
	sequence(SECURITY, LABEL, opt_provider, ON, ROUTINE, function_with_argtypes, IS, security_label),
));

// gram.y line 7550
export const opt_provider = rule(() => optional(sequence(FOR, NonReservedWord_or_Sconst)));

// gram.y line 7554
export const security_label = rule(() => choice(Sconst, NULL));
