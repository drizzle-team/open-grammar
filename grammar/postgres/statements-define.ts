// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { qual_all_Op, type_list } from './expression-parts.ts';
import { OptTableFuncElementList } from './from-clause.ts';
import { reserved_keyword } from './keyword-categories.ts';
import { ColLabel, Iconst, Sconst, func_name, name, name_list } from './names.ts';
import { opt_drop_behavior } from './start.ts';
import { alter_column_default } from './statements-alter-table.ts';
import { NumericOnly } from './statements-create-objects.ts';
import { ColQualList, DomainConstraint } from './statements-create-table.ts';
import { any_name, any_name_list } from './statements-drop.ts';
import {
	aggr_args, any_operator, func_type, function_with_argtypes, operator_with_argtypes, opt_or_replace,
} from './statements-functions.ts';
import { Typename } from './types.ts';
import {
	ADD, AFTER, AGGREGATE, ALTER, AS, BEFORE, BY, CLASS, COLLATION, CONFIGURATION, CONSTRAINT, CONVERSION, CREATE, DEFAULT,
	DICTIONARY, DOMAIN, DROP, ENUM, EXISTS, FAMILY, FOR, FROM, FUNCTION, IDENTIFIER, IF, MAPPING, NONE, NOT, NULL,
	OPERATOR, ORDER, PARSER, RANGE, REFRESH, RENAME, REPLACE, SEARCH, SET, STORAGE, TEMPLATE, TEXT, TO, TYPE, USING,
	VALIDATE, VALUE, VERSION, WITH, WITH_BEFORE_TIME_OR_ORDINALITY,
} from './tokens.ts';

// gram.y line 6455
export const DefineStmt = rule(() => choice(
	sequence(CREATE, opt_or_replace, AGGREGATE, func_name, aggr_args, definition),
	sequence(CREATE, opt_or_replace, AGGREGATE, func_name, old_aggr_definition),
	sequence(CREATE, OPERATOR, any_operator, definition),
	sequence(CREATE, TYPE, any_name, definition),
	sequence(CREATE, TYPE, any_name),
	sequence(CREATE, TYPE, any_name, AS, '(', OptTableFuncElementList, ')'),
	sequence(CREATE, TYPE, any_name, AS, ENUM, '(', opt_enum_val_list, ')'),
	sequence(CREATE, TYPE, any_name, AS, RANGE, definition),
	sequence(CREATE, TEXT, SEARCH, PARSER, any_name, definition),
	sequence(CREATE, TEXT, SEARCH, DICTIONARY, any_name, definition),
	sequence(CREATE, TEXT, SEARCH, TEMPLATE, any_name, definition),
	sequence(CREATE, TEXT, SEARCH, CONFIGURATION, any_name, definition),
	sequence(CREATE, COLLATION, any_name, definition),
	sequence(CREATE, COLLATION, IF, NOT, EXISTS, any_name, definition),
	sequence(CREATE, COLLATION, any_name, FROM, any_name),
	sequence(CREATE, COLLATION, IF, NOT, EXISTS, any_name, FROM, any_name),
));

// gram.y line 6624
export const definition = rule(() => sequence('(', def_list, ')'));

// gram.y line 6627
export const def_list = rule(() => list(def_elem, { separator: ',' }));

// gram.y line 6631
export const def_elem = rule(() => choice(sequence(ColLabel, '=', def_arg), ColLabel));

/* Note: any simple identifier will be returned as a type name! */
// gram.y line 6642
export const def_arg = rule(() => choice(func_type, reserved_keyword, qual_all_Op, NumericOnly, Sconst, NONE));

// gram.y line 6650
export const old_aggr_definition = rule(() => sequence('(', old_aggr_list, ')'));

// gram.y line 6653
export const old_aggr_list = rule(() => list(old_aggr_elem, { separator: ',' }));

/*
 * Must use IDENT here to avoid reduce/reduce conflicts; fortunately none of
 * the item names needed in old aggregate definitions are likely to become
 * SQL keywords.
 */
// gram.y line 6662
export const old_aggr_elem = rule(() => sequence(IDENTIFIER, '=', def_arg));

// gram.y line 6668
export const opt_enum_val_list = rule(() => optional(enum_val_list));

// gram.y line 6673
export const enum_val_list = rule(() => list(Sconst, { separator: ',' }));

// gram.y line 6685
export const AlterEnumStmt = rule(() => choice(
	sequence(ALTER, TYPE, any_name, ADD, VALUE, opt_if_not_exists, Sconst),
	sequence(ALTER, TYPE, any_name, ADD, VALUE, opt_if_not_exists, Sconst, BEFORE, Sconst),
	sequence(ALTER, TYPE, any_name, ADD, VALUE, opt_if_not_exists, Sconst, AFTER, Sconst),
	sequence(ALTER, TYPE, any_name, RENAME, VALUE, Sconst, TO, Sconst),
	sequence(ALTER, TYPE, any_name, DROP, VALUE, Sconst),
));

// gram.y line 6763
export const opt_if_not_exists = rule(() => optional(sequence(IF, NOT, EXISTS)));

// gram.y line 6779
export const CreateOpClassStmt = rule(() => sequence(CREATE, OPERATOR, CLASS, any_name, opt_default, FOR, TYPE, Typename, USING, name, opt_opfamily, AS, opclass_item_list));

// gram.y line 6795
export const opclass_item_list = rule(() => list(opclass_item, { separator: ',' }));

// gram.y line 6800
export const opclass_item = rule(() => choice(
	sequence(OPERATOR, Iconst, any_operator, opclass_purpose),
	sequence(OPERATOR, Iconst, operator_with_argtypes, opclass_purpose),
	sequence(FUNCTION, Iconst, function_with_argtypes),
	sequence(FUNCTION, Iconst, '(', type_list, ')', function_with_argtypes),
	sequence(STORAGE, Typename),
));

// gram.y line 6853
export const opt_default = rule(() => optional(DEFAULT));

// gram.y line 6857
export const opt_opfamily = rule(() => optional(sequence(FAMILY, any_name)));

// gram.y line 6861
export const opclass_purpose = rule(() => optional(choice(sequence(FOR, SEARCH), sequence(FOR, ORDER, BY, any_name))));

// gram.y line 6867
export const CreateOpFamilyStmt = rule(() => sequence(CREATE, OPERATOR, FAMILY, any_name, USING, name));

// gram.y line 6878
export const AlterOpFamilyStmt = rule(() => choice(
	sequence(ALTER, OPERATOR, FAMILY, any_name, USING, name, ADD, opclass_item_list),
	sequence(ALTER, OPERATOR, FAMILY, any_name, USING, name, DROP, opclass_drop_list),
));

// gram.y line 6901
export const opclass_drop_list = rule(() => list(opclass_drop, { separator: ',' }));

// gram.y line 6906
export const opclass_drop = rule(() => choice(
	sequence(OPERATOR, Iconst, '(', type_list, ')'),
	sequence(FUNCTION, Iconst, '(', type_list, ')'),
));

// gram.y line 6928
export const DropOpClassStmt = rule(() => choice(
	sequence(DROP, OPERATOR, CLASS, any_name, USING, name, opt_drop_behavior),
	sequence(DROP, OPERATOR, CLASS, IF, EXISTS, any_name, USING, name, opt_drop_behavior),
));

// gram.y line 6953
export const DropOpFamilyStmt = rule(() => choice(
	sequence(DROP, OPERATOR, FAMILY, any_name, USING, name, opt_drop_behavior),
	sequence(DROP, OPERATOR, FAMILY, IF, EXISTS, any_name, USING, name, opt_drop_behavior),
));

// gram.y line 11816
export const AlterCollationStmt = rule(() => sequence(ALTER, COLLATION, any_name, REFRESH, VERSION));

// gram.y line 11857
export const CreateDomainStmt = rule(() => sequence(CREATE, DOMAIN, any_name, opt_as, Typename, ColQualList));

// gram.y line 11870
export const AlterDomainStmt = rule(() => choice(
	sequence(ALTER, DOMAIN, any_name, alter_column_default),
	sequence(ALTER, DOMAIN, any_name, DROP, NOT, NULL),
	sequence(ALTER, DOMAIN, any_name, SET, NOT, NULL),
	sequence(ALTER, DOMAIN, any_name, ADD, DomainConstraint),
	sequence(ALTER, DOMAIN, any_name, DROP, CONSTRAINT, name, opt_drop_behavior),
	sequence(ALTER, DOMAIN, any_name, DROP, CONSTRAINT, IF, EXISTS, name, opt_drop_behavior),
	sequence(ALTER, DOMAIN, any_name, VALIDATE, CONSTRAINT, name),
));

// gram.y line 11945
export const opt_as = rule(() => optional(AS));

// gram.y line 11956
export const AlterTSDictionaryStmt = rule(() => sequence(ALTER, TEXT, SEARCH, DICTIONARY, any_name, definition));

// gram.y line 11967
export const AlterTSConfigurationStmt = rule(() => choice(
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, ADD, MAPPING, FOR, name_list, any_with, any_name_list),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, ALTER, MAPPING, FOR, name_list, any_with, any_name_list),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, ALTER, MAPPING, REPLACE, any_name, any_with, any_name),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, ALTER, MAPPING, FOR, name_list, REPLACE, any_name, any_with, any_name),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, DROP, MAPPING, FOR, name_list),
	sequence(ALTER, TEXT, SEARCH, CONFIGURATION, any_name, DROP, MAPPING, IF, EXISTS, FOR, name_list),
));

/* Use this if TIME or ORDINALITY after WITH should be taken as an identifier */
// gram.y line 12039
export const any_with = rule(() => choice(WITH, WITH_BEFORE_TIME_OR_ORDINALITY));

// gram.y line 12053
export const CreateConversionStmt = rule(() => sequence(CREATE, opt_default, CONVERSION, any_name, FOR, Sconst, TO, Sconst, FROM, any_name));
