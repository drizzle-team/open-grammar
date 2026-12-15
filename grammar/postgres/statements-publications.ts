// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { indirection } from './expression-parts.ts';
import { extended_relation_expr, relation_expr } from './from-clause.ts';
import { ColId, Sconst, name, name_list } from './names.ts';
import { opt_table } from './queries.ts';
import { opt_drop_behavior } from './start.ts';
import { OptWhereClause, opt_column_list } from './statements-create-table.ts';
import { definition } from './statements-define.ts';
import { opt_definition } from './statements-functions.ts';
import {
	ADD, ALL, ALTER, CONNECTION, CREATE, CURRENT_SCHEMA, DISABLE, DROP, ENABLE, EXCEPT, EXISTS, FOR, IF, IN, PUBLICATION,
	REFRESH, SCHEMA, SEQUENCES, SERVER, SET, SKIP, SUBSCRIPTION, TABLE, TABLES,
} from './tokens.ts';

// gram.y line 10772
export const CreatePublicationStmt = rule(() => choice(
	sequence(CREATE, PUBLICATION, name, opt_definition),
	sequence(CREATE, PUBLICATION, name, FOR, pub_all_obj_type_list, opt_definition),
	sequence(CREATE, PUBLICATION, name, FOR, pub_obj_list, opt_definition),
));

/*
 * FOR TABLE and FOR TABLES IN SCHEMA specifications
 *
 * This rule parses publication objects with and without keyword prefixes.
 *
 * The actual type of the object without keyword prefix depends on the previous
 * one with keyword prefix. It will be preprocessed in preprocess_pubobj_list().
 *
 * For the object without keyword prefix, we cannot just use relation_expr here,
 * because some extended expressions in relation_expr cannot be used as a
 * schemaname and we cannot differentiate it. So, we extract the rules from
 * relation_expr here.
 */
// gram.y line 10818
export const PublicationObjSpec = rule(() => choice(
	sequence(TABLE, relation_expr, opt_column_list, OptWhereClause),
	sequence(TABLES, IN, SCHEMA, ColId),
	sequence(TABLES, IN, SCHEMA, CURRENT_SCHEMA),
	sequence(ColId, opt_column_list, OptWhereClause),
	sequence(ColId, indirection, opt_column_list, OptWhereClause),
	sequence(extended_relation_expr, opt_column_list, OptWhereClause),
	CURRENT_SCHEMA,
));

// gram.y line 10896
export const pub_obj_list = rule(() => list(PublicationObjSpec, { separator: ',' }));

// gram.y line 10902
export const opt_pub_except_clause = rule(() => optional(sequence(EXCEPT, '(', TABLE, pub_except_obj_list, ')')));

// gram.y line 10907
export const PublicationAllObjSpec = rule(() => choice(
	sequence(ALL, TABLES, opt_pub_except_clause),
	sequence(ALL, SEQUENCES),
));

// gram.y line 10923
export const pub_all_obj_type_list = rule(() => list(PublicationAllObjSpec, { separator: ',' }));

// gram.y line 10929
export const PublicationExceptObjSpec = rule(() => relation_expr);

// gram.y line 10941
export const pub_except_obj_list = rule(() => choice(
	PublicationExceptObjSpec,
	sequence(pub_except_obj_list, ',', opt_table, PublicationExceptObjSpec),
));

// gram.y line 10971
export const AlterPublicationStmt = rule(() => choice(
	sequence(ALTER, PUBLICATION, name, SET, definition),
	sequence(ALTER, PUBLICATION, name, ADD, pub_obj_list),
	sequence(ALTER, PUBLICATION, name, SET, pub_obj_list),
	sequence(ALTER, PUBLICATION, name, SET, pub_all_obj_type_list),
	sequence(ALTER, PUBLICATION, name, DROP, pub_obj_list),
));

// gram.y line 11034
export const CreateSubscriptionStmt = rule(() => choice(
	sequence(CREATE, SUBSCRIPTION, name, CONNECTION, Sconst, PUBLICATION, name_list, opt_definition),
	sequence(CREATE, SUBSCRIPTION, name, SERVER, name, PUBLICATION, name_list, opt_definition),
));

// gram.y line 11063
export const AlterSubscriptionStmt = rule(() => choice(
	sequence(ALTER, SUBSCRIPTION, name, SET, definition),
	sequence(ALTER, SUBSCRIPTION, name, CONNECTION, Sconst),
	sequence(ALTER, SUBSCRIPTION, name, SERVER, name),
	sequence(ALTER, SUBSCRIPTION, name, REFRESH, PUBLICATION, opt_definition),
	sequence(ALTER, SUBSCRIPTION, name, REFRESH, SEQUENCES),
	sequence(ALTER, SUBSCRIPTION, name, ADD, PUBLICATION, name_list, opt_definition),
	sequence(ALTER, SUBSCRIPTION, name, DROP, PUBLICATION, name_list, opt_definition),
	sequence(ALTER, SUBSCRIPTION, name, SET, PUBLICATION, name_list, opt_definition),
	sequence(ALTER, SUBSCRIPTION, name, ENABLE),
	sequence(ALTER, SUBSCRIPTION, name, DISABLE),
	sequence(ALTER, SUBSCRIPTION, name, SKIP, definition),
));

// gram.y line 11186
export const DropSubscriptionStmt = rule(() => choice(
	sequence(DROP, SUBSCRIPTION, name, opt_drop_behavior),
	sequence(DROP, SUBSCRIPTION, IF, EXISTS, name, opt_drop_behavior),
));
