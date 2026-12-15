// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { expr_list } from './expression-parts.ts';
import { a_expr } from './expressions.ts';
import { TableFuncElement, relation_expr } from './from-clause.ts';
import {
	ColId, ColLabel, Iconst, NonReservedWord, RoleSpec, SignedIconst, name, qualified_name, role_list,
} from './names.ts';
import { opt_concurrently, opt_drop_behavior } from './start.ts';
import { opt_column, opt_set_data } from './statements-alter-objects.ts';
import { NumericOnly, OptParenthesizedSeqOptList, SeqOptElem } from './statements-create-objects.ts';
import {
	TableConstraint, columnDef, column_compression, column_storage, generated_when,
} from './statements-create-table.ts';
import { def_arg } from './statements-define.ts';
import { any_name } from './statements-drop.ts';
import { alter_generic_options } from './statements-foreign-data.ts';
import { opt_nowait } from './statements-modify.ts';
import { ConstraintAttributeSpec } from './statements-policies-triggers.ts';
import { opt_with } from './statements-roles.ts';
import { Typename } from './types.ts';
import {
	ACCESS, ADD, ALL, ALTER, ALWAYS, AS, ATTACH, ATTRIBUTE, BY, CLUSTER, COLLATE, COLUMN, CONSTRAINT, DEFAULT, DETACH,
	DISABLE, DROP, ENABLE, EXISTS, EXPRESSION, FINALIZE, FOR, FORCE, FOREIGN, FROM, FULL, GENERATED, IDENTITY, IF, IN,
	INDEX, INHERIT, LEVEL, LOGGED, MATERIALIZED, METHOD, NO, NOT, NOTHING, NULL, OF, OIDS, ON, OWNED, OWNER, PARTITION,
	REPLICA, RESET, RESTART, ROW, RULE, SECURITY, SEQUENCE, SET, STATISTICS, TABLE, TABLESPACE, TO, TRIGGER, TYPE,
	UNLOGGED, USER, USING, VALIDATE, VALUES, VIEW, WITH, WITHOUT,
} from './tokens.ts';

// gram.y line 2165
export const AlterTableStmt = rule(() => choice(
	sequence(ALTER, TABLE, relation_expr, alter_table_cmds),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, alter_table_cmds),
	sequence(ALTER, TABLE, relation_expr, partition_cmd),
	sequence(ALTER, TABLE, IF, EXISTS, relation_expr, partition_cmd),
	sequence(ALTER, TABLE, ALL, IN, TABLESPACE, name, SET, TABLESPACE, name, opt_nowait),
	sequence(ALTER, TABLE, ALL, IN, TABLESPACE, name, OWNED, BY, role_list, SET, TABLESPACE, name, opt_nowait),
	sequence(ALTER, INDEX, qualified_name, alter_table_cmds),
	sequence(ALTER, INDEX, IF, EXISTS, qualified_name, alter_table_cmds),
	sequence(ALTER, INDEX, qualified_name, index_partition_cmd),
	sequence(ALTER, INDEX, ALL, IN, TABLESPACE, name, SET, TABLESPACE, name, opt_nowait),
	sequence(ALTER, INDEX, ALL, IN, TABLESPACE, name, OWNED, BY, role_list, SET, TABLESPACE, name, opt_nowait),
	sequence(ALTER, SEQUENCE, qualified_name, alter_table_cmds),
	sequence(ALTER, SEQUENCE, IF, EXISTS, qualified_name, alter_table_cmds),
	sequence(ALTER, VIEW, qualified_name, alter_table_cmds),
	sequence(ALTER, VIEW, IF, EXISTS, qualified_name, alter_table_cmds),
	sequence(ALTER, MATERIALIZED, VIEW, qualified_name, alter_table_cmds),
	sequence(ALTER, MATERIALIZED, VIEW, IF, EXISTS, qualified_name, alter_table_cmds),
	sequence(ALTER, MATERIALIZED, VIEW, ALL, IN, TABLESPACE, name, SET, TABLESPACE, name, opt_nowait),
	sequence(ALTER, MATERIALIZED, VIEW, ALL, IN, TABLESPACE, name, OWNED, BY, role_list, SET, TABLESPACE, name, opt_nowait),
	sequence(ALTER, FOREIGN, TABLE, relation_expr, alter_table_cmds),
	sequence(ALTER, FOREIGN, TABLE, IF, EXISTS, relation_expr, alter_table_cmds),
));

// gram.y line 2390
export const alter_table_cmds = rule(() => list(alter_table_cmd, { separator: ',' }));

// gram.y line 2395
export const partition_cmd = rule(() => choice(
	sequence(ATTACH, PARTITION, qualified_name, PartitionBoundSpec),
	sequence(DETACH, PARTITION, qualified_name, opt_concurrently),
	sequence(DETACH, PARTITION, qualified_name, FINALIZE),
));

// gram.y line 2438
export const index_partition_cmd = rule(() => sequence(ATTACH, PARTITION, qualified_name));

// gram.y line 2455
export const alter_table_cmd = rule(() => choice(
	sequence(ADD, columnDef),
	sequence(ADD, IF, NOT, EXISTS, columnDef),
	sequence(ADD, COLUMN, columnDef),
	sequence(ADD, COLUMN, IF, NOT, EXISTS, columnDef),
	sequence(ALTER, opt_column, ColId, alter_column_default),
	sequence(ALTER, opt_column, ColId, DROP, NOT, NULL),
	sequence(ALTER, opt_column, ColId, SET, NOT, NULL),
	sequence(ALTER, opt_column, ColId, SET, EXPRESSION, AS, '(', a_expr, ')'),
	sequence(ALTER, opt_column, ColId, DROP, EXPRESSION),
	sequence(ALTER, opt_column, ColId, DROP, EXPRESSION, IF, EXISTS),
	sequence(ALTER, opt_column, ColId, SET, STATISTICS, set_statistics_value),
	sequence(ALTER, opt_column, Iconst, SET, STATISTICS, set_statistics_value),
	sequence(ALTER, opt_column, ColId, SET, reloptions),
	sequence(ALTER, opt_column, ColId, RESET, reloptions),
	sequence(ALTER, opt_column, ColId, SET, column_storage),
	sequence(ALTER, opt_column, ColId, SET, column_compression),
	sequence(ALTER, opt_column, ColId, ADD, GENERATED, generated_when, AS, IDENTITY, OptParenthesizedSeqOptList),
	sequence(ALTER, opt_column, ColId, alter_identity_column_option_list),
	sequence(ALTER, opt_column, ColId, DROP, IDENTITY),
	sequence(ALTER, opt_column, ColId, DROP, IDENTITY, IF, EXISTS),
	sequence(DROP, opt_column, IF, EXISTS, ColId, opt_drop_behavior),
	sequence(DROP, opt_column, ColId, opt_drop_behavior),
	sequence(ALTER, opt_column, ColId, opt_set_data, TYPE, Typename, opt_collate_clause, alter_using),
	sequence(ALTER, opt_column, ColId, alter_generic_options),
	sequence(ADD, TableConstraint),
	sequence(ALTER, CONSTRAINT, name, ConstraintAttributeSpec),
	sequence(ALTER, CONSTRAINT, name, INHERIT),
	sequence(VALIDATE, CONSTRAINT, name),
	sequence(DROP, CONSTRAINT, IF, EXISTS, name, opt_drop_behavior),
	sequence(DROP, CONSTRAINT, name, opt_drop_behavior),
	sequence(SET, WITHOUT, OIDS),
	sequence(CLUSTER, ON, name),
	sequence(SET, WITHOUT, CLUSTER),
	sequence(SET, LOGGED),
	sequence(SET, UNLOGGED),
	sequence(ENABLE, TRIGGER, name),
	sequence(ENABLE, ALWAYS, TRIGGER, name),
	sequence(ENABLE, REPLICA, TRIGGER, name),
	sequence(ENABLE, TRIGGER, ALL),
	sequence(ENABLE, TRIGGER, USER),
	sequence(DISABLE, TRIGGER, name),
	sequence(DISABLE, TRIGGER, ALL),
	sequence(DISABLE, TRIGGER, USER),
	sequence(ENABLE, RULE, name),
	sequence(ENABLE, ALWAYS, RULE, name),
	sequence(ENABLE, REPLICA, RULE, name),
	sequence(DISABLE, RULE, name),
	sequence(INHERIT, qualified_name),
	sequence(NO, INHERIT, qualified_name),
	sequence(OF, any_name),
	sequence(NOT, OF),
	sequence(OWNER, TO, RoleSpec),
	sequence(SET, ACCESS, METHOD, set_access_method_name),
	sequence(SET, TABLESPACE, name),
	sequence(SET, reloptions),
	sequence(RESET, reloptions),
	sequence(REPLICA, IDENTITY, replica_identity),
	sequence(ENABLE, ROW, LEVEL, SECURITY),
	sequence(DISABLE, ROW, LEVEL, SECURITY),
	sequence(FORCE, ROW, LEVEL, SECURITY),
	sequence(NO, FORCE, ROW, LEVEL, SECURITY),
	alter_generic_options,
));

// gram.y line 3081
export const alter_column_default = rule(() => choice(sequence(SET, DEFAULT, a_expr), sequence(DROP, DEFAULT)));

// gram.y line 3086
export const opt_collate_clause = rule(() => optional(sequence(COLLATE, any_name)));

// gram.y line 3099
export const alter_using = rule(() => optional(sequence(USING, a_expr)));

// gram.y line 3104
export const replica_identity = rule(() => choice(NOTHING, FULL, DEFAULT, sequence(USING, INDEX, name)));

// gram.y line 3139
export const reloptions = rule(() => sequence('(', reloption_list, ')'));

// gram.y line 3143
export const opt_reloptions = rule(() => optional(sequence(WITH, reloptions)));

// gram.y line 3147
export const reloption_list = rule(() => list(reloption_elem, { separator: ',' }));

/* This should match def_elem and also allow qualified names */
// gram.y line 3153
export const reloption_elem = rule(() => choice(
	sequence(ColLabel, '=', def_arg),
	ColLabel,
	sequence(ColLabel, '.', ColLabel, '=', def_arg),
	sequence(ColLabel, '.', ColLabel),
));

// gram.y line 3173
export const alter_identity_column_option_list = rule(() => list(alter_identity_column_option));

// gram.y line 3180
export const alter_identity_column_option = rule(() => choice(
	RESTART,
	sequence(RESTART, opt_with, NumericOnly),
	sequence(SET, SeqOptElem),
	sequence(SET, GENERATED, generated_when),
));

// gram.y line 3206
export const set_statistics_value = rule(() => choice(SignedIconst, DEFAULT));

// gram.y line 3211
export const set_access_method_name = rule(() => choice(ColId, DEFAULT));

// gram.y line 3216
export const PartitionBoundSpec = rule(() => choice(
	sequence(FOR, VALUES, WITH, '(', hash_partbound, ')'),
	sequence(FOR, VALUES, IN, '(', expr_list, ')'),
	sequence(FOR, VALUES, FROM, '(', expr_list, ')', TO, '(', expr_list, ')'),
	DEFAULT,
));

// gram.y line 3311
export const hash_partbound_elem = rule(() => sequence(NonReservedWord, Iconst));

// gram.y line 3318
export const hash_partbound = rule(() => list(hash_partbound_elem, { separator: ',' }));

// gram.y line 3336
export const AlterCompositeTypeStmt = rule(() => sequence(ALTER, TYPE, any_name, alter_type_cmds));

// gram.y line 3349
export const alter_type_cmds = rule(() => list(alter_type_cmd, { separator: ',' }));

// gram.y line 3354
export const alter_type_cmd = rule(() => choice(
	sequence(ADD, ATTRIBUTE, TableFuncElement, opt_drop_behavior),
	sequence(DROP, ATTRIBUTE, IF, EXISTS, ColId, opt_drop_behavior),
	sequence(DROP, ATTRIBUTE, ColId, opt_drop_behavior),
	sequence(ALTER, ATTRIBUTE, ColId, opt_set_data, TYPE, Typename, opt_collate_clause, opt_drop_behavior),
));
