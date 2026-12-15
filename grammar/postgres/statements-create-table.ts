// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { a_expr, b_expr, func_expr_windowless } from './expressions.ts';
import { ColId, name, qualified_name, qualified_name_list } from './names.ts';
import { opt_qualified_name } from './start.ts';
import { PartitionBoundSpec, reloptions } from './statements-alter-table.ts';
import { OptParenthesizedSeqOptList } from './statements-create-objects.ts';
import { any_name } from './statements-drop.ts';
import { create_generic_options } from './statements-foreign-data.ts';
import { any_operator, opt_definition } from './statements-functions.ts';
import { access_method_clause, index_elem, opt_collate } from './statements-indexes.ts';
import { ConstraintAttributeSpec } from './statements-policies-triggers.ts';
import { Typename } from './types.ts';
import {
	ACTION, ALL, ALWAYS, AS, BY, CASCADE, CHECK, COLLATE, COMMENTS, COMMIT, COMPRESSION, CONSTRAINT, CONSTRAINTS, CREATE,
	DEFAULT, DEFAULTS, DEFERRABLE, DEFERRED, DELETE, DISTINCT, DROP, ENFORCED, EXCLUDE, EXCLUDING, EXISTS, FOREIGN, FULL,
	GENERATED, GLOBAL, IDENTITY, IF, IMMEDIATE, INCLUDE, INCLUDING, INDEX, INDEXES, INHERIT, INHERITS, INITIALLY, KEY,
	LIKE, LOCAL, MATCH, NO, NOT, NULL, NULLS, OF, OIDS, ON, OPERATOR, OPTIONS, OVERLAPS, PARTIAL, PARTITION, PERIOD,
	PRESERVE, PRIMARY, REFERENCES, RESTRICT, ROWS, SET, SIMPLE, STATISTICS, STORAGE, STORED, TABLE, TABLESPACE, TEMP,
	TEMPORARY, UNIQUE, UNLOGGED, UPDATE, USING, VIRTUAL, WHERE, WITH, WITHOUT,
} from './tokens.ts';

// gram.y line 3692
export const CreateStmt = rule(() => choice(
	sequence(CREATE, OptTemp, TABLE, qualified_name, '(', OptTableElementList, ')', OptInherit, OptPartitionSpec, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, qualified_name, '(', OptTableElementList, ')', OptInherit, OptPartitionSpec, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace),
	sequence(CREATE, OptTemp, TABLE, qualified_name, OF, any_name, OptTypedTableElementList, OptPartitionSpec, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, qualified_name, OF, any_name, OptTypedTableElementList, OptPartitionSpec, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace),
	sequence(CREATE, OptTemp, TABLE, qualified_name, PARTITION, OF, qualified_name, OptTypedTableElementList, PartitionBoundSpec, OptPartitionSpec, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace),
	sequence(CREATE, OptTemp, TABLE, IF, NOT, EXISTS, qualified_name, PARTITION, OF, qualified_name, OptTypedTableElementList, PartitionBoundSpec, OptPartitionSpec, table_access_method_clause, OptWith, OnCommitOption, OptTableSpace),
));

/*
 * Redundancy here is needed to avoid shift/reduce conflicts,
 * since TEMP is not a reserved word.  See also OptTempTableName.
 *
 * NOTE: we accept both GLOBAL and LOCAL options.  They currently do nothing,
 * but future versions might consider GLOBAL to request SQL-spec-compliant
 * temp table behavior, so warn about that.  Since we have no modules the
 * LOCAL keyword is really meaningless; furthermore, some other products
 * implement LOCAL as meaning the same as our default temp table behavior,
 * so we'll probably continue to treat LOCAL as a noise word.
 */
// gram.y line 3829
export const OptTemp = rule(() => optional(choice(
	TEMPORARY,
	TEMP,
	sequence(LOCAL, TEMPORARY),
	sequence(LOCAL, TEMP),
	sequence(GLOBAL, TEMPORARY),
	sequence(GLOBAL, TEMP),
	UNLOGGED,
)));

// gram.y line 3851
export const OptTableElementList = rule(() => optional(TableElementList));

// gram.y line 3856
export const OptTypedTableElementList = rule(() => optional(sequence('(', TypedTableElementList, ')')));

// gram.y line 3861
export const TableElementList = rule(() => list(TableElement, { separator: ',' }));

// gram.y line 3872
export const TypedTableElementList = rule(() => list(TypedTableElement, { separator: ',' }));

// gram.y line 3883
export const TableElement = rule(() => choice(columnDef, TableLikeClause, TableConstraint));

// gram.y line 3889
export const TypedTableElement = rule(() => choice(columnOptions, TableConstraint));

// gram.y line 3894
export const columnDef = rule(() => sequence(ColId, Typename, opt_column_storage, opt_column_compression, create_generic_options, ColQualList));

// gram.y line 3918
export const columnOptions = rule(() => choice(
	sequence(ColId, ColQualList),
	sequence(ColId, WITH, OPTIONS, ColQualList),
));

// gram.y line 3958
export const column_compression = rule(() => choice(sequence(COMPRESSION, ColId), sequence(COMPRESSION, DEFAULT)));

// gram.y line 3963
export const opt_column_compression = rule(() => optional(column_compression));

// gram.y line 3968
export const column_storage = rule(() => choice(sequence(STORAGE, ColId), sequence(STORAGE, DEFAULT)));

// gram.y line 3973
export const opt_column_storage = rule(() => optional(column_storage));

// gram.y line 3978
export const ColQualList = rule(() => optional(sequence(ColQualList, ColConstraint)));

// gram.y line 3983
export const ColConstraint = rule(() => choice(
	sequence(CONSTRAINT, name, ColConstraintElem),
	ColConstraintElem,
	ConstraintAttr,
	sequence(COLLATE, any_name),
));

/* DEFAULT NULL is already the default for Postgres.
 * But define it here and carry it forward into the system
 * to make it explicit.
 * - thomas 1998-09-13
 *
 * WITH NULL and NULL are not SQL-standard syntax elements,
 * so leave them out. Use DEFAULT NULL to explicitly indicate
 * that a column may have that value. WITH NULL leads to
 * shift/reduce conflicts with WITH TIME ZONE anyway.
 * - thomas 1999-01-08
 *
 * DEFAULT expression must be b_expr not a_expr to prevent shift/reduce
 * conflict on NOT (since NOT might start a subsequent NOT NULL constraint,
 * or be part of a_expr NOT LIKE or similar constructs).
 */
// gram.y line 4025
export const ColConstraintElem = rule(() => choice(
	sequence(NOT, NULL, opt_no_inherit),
	NULL,
	sequence(UNIQUE, opt_unique_null_treatment, opt_definition, OptConsTableSpace),
	sequence(PRIMARY, KEY, opt_definition, OptConsTableSpace),
	sequence(CHECK, '(', a_expr, ')', opt_no_inherit),
	sequence(DEFAULT, b_expr),
	sequence(GENERATED, generated_when, AS, IDENTITY, OptParenthesizedSeqOptList),
	sequence(GENERATED, generated_when, AS, '(', a_expr, ')', opt_virtual_or_stored),
	sequence(REFERENCES, qualified_name, opt_column_list, key_match, key_actions),
));

// gram.y line 4150
export const opt_unique_null_treatment = rule(() => optional(choice(
	sequence(NULLS, DISTINCT),
	sequence(NULLS, NOT, DISTINCT),
)));

// gram.y line 4156
export const generated_when = rule(() => choice(ALWAYS, sequence(BY, DEFAULT)));

// gram.y line 4161
export const opt_virtual_or_stored = rule(() => optional(choice(STORED, VIRTUAL)));

/*
 * ConstraintAttr represents constraint attributes, which we parse as if
 * they were independent constraint clauses, in order to avoid shift/reduce
 * conflicts (since NOT might start either an independent NOT NULL clause
 * or an attribute).  parse_utilcmd.c is responsible for attaching the
 * attribute information to the preceding "real" constraint node, and for
 * complaining if attribute clauses appear in the wrong place or wrong
 * combinations.
 *
 * See also ConstraintAttributeSpec, which can be used in places where
 * there is no parsing conflict.  (Note: currently, NOT VALID and NO INHERIT
 * are allowed clauses in ConstraintAttributeSpec, but not here.  Someday we
 * might need to allow them here too, but for the moment it doesn't seem
 * useful in the statements that use ConstraintAttr.)
 */
// gram.y line 4182
export const ConstraintAttr = rule(() => choice(
	DEFERRABLE,
	sequence(NOT, DEFERRABLE),
	sequence(INITIALLY, DEFERRED),
	sequence(INITIALLY, IMMEDIATE),
	ENFORCED,
	sequence(NOT, ENFORCED),
));

// gram.y line 4234
export const TableLikeClause = rule(() => sequence(LIKE, qualified_name, TableLikeOptionList));

// gram.y line 4246
export const TableLikeOptionList = rule(() => optional(choice(
	sequence(TableLikeOptionList, INCLUDING, TableLikeOption),
	sequence(TableLikeOptionList, EXCLUDING, TableLikeOption),
)));

// gram.y line 4252
export const TableLikeOption = rule(() => choice(
	COMMENTS,
	COMPRESSION,
	CONSTRAINTS,
	DEFAULTS,
	IDENTITY,
	GENERATED,
	INDEXES,
	STATISTICS,
	STORAGE,
	ALL,
));

/* ConstraintElem specifies constraint syntax which is not embedded into
 *	a column definition. ColConstraintElem specifies the embedded form.
 * - thomas 1997-12-03
 */
// gram.y line 4270
export const TableConstraint = rule(() => choice(sequence(CONSTRAINT, name, ConstraintElem), ConstraintElem));

// gram.y line 4282
export const ConstraintElem = rule(() => choice(
	sequence(CHECK, '(', a_expr, ')', ConstraintAttributeSpec),
	sequence(NOT, NULL, ColId, ConstraintAttributeSpec),
	sequence(UNIQUE, opt_unique_null_treatment, '(', columnList, opt_without_overlaps, ')', opt_c_include, opt_definition, OptConsTableSpace, ConstraintAttributeSpec),
	sequence(UNIQUE, ExistingIndex, ConstraintAttributeSpec),
	sequence(PRIMARY, KEY, '(', columnList, opt_without_overlaps, ')', opt_c_include, opt_definition, OptConsTableSpace, ConstraintAttributeSpec),
	sequence(PRIMARY, KEY, ExistingIndex, ConstraintAttributeSpec),
	sequence(EXCLUDE, access_method_clause, '(', ExclusionConstraintList, ')', opt_c_include, opt_definition, OptConsTableSpace, OptWhereClause, ConstraintAttributeSpec),
	sequence(FOREIGN, KEY, '(', columnList, optionalPeriodName, ')', REFERENCES, qualified_name, opt_column_and_period_list, key_match, key_actions, ConstraintAttributeSpec),
));

/*
 * DomainConstraint is separate from TableConstraint because the syntax for
 * NOT NULL constraints is different.  For table constraints, we need to
 * accept a column name, but for domain constraints, we don't.  (We could
 * accept something like NOT NULL VALUE, but that seems weird.)  CREATE DOMAIN
 * (which uses ColQualList) has for a long time accepted NOT NULL without a
 * column name, so it makes sense that ALTER DOMAIN (which uses
 * DomainConstraint) does as well.  None of these syntaxes are per SQL
 * standard; we are just living with the bits of inconsistency that have built
 * up over time.
 */
// gram.y line 4443
export const DomainConstraint = rule(() => choice(
	sequence(CONSTRAINT, name, DomainConstraintElem),
	DomainConstraintElem,
));

// gram.y line 4455
export const DomainConstraintElem = rule(() => choice(
	sequence(CHECK, '(', a_expr, ')', ConstraintAttributeSpec),
	sequence(NOT, NULL, ConstraintAttributeSpec),
));

// gram.y line 4487
export const opt_no_inherit = rule(() => optional(sequence(NO, INHERIT)));

// gram.y line 4491
export const opt_without_overlaps = rule(() => optional(sequence(WITHOUT, OVERLAPS)));

// gram.y line 4496
export const opt_column_list = rule(() => optional(sequence('(', columnList, ')')));

// gram.y line 4501
export const columnList = rule(() => list(columnElem, { separator: ',' }));

// gram.y line 4506
export const optionalPeriodName = rule(() => optional(sequence(',', PERIOD, columnElem)));

// gram.y line 4511
export const opt_column_and_period_list = rule(() => optional(sequence('(', columnList, optionalPeriodName, ')')));

// gram.y line 4516
export const columnElem = rule(() => ColId);

// gram.y line 4522
export const opt_c_include = rule(() => optional(sequence(INCLUDE, '(', columnList, ')')));

// gram.y line 4526
export const key_match = rule(() => optional(choice(
	sequence(MATCH, FULL),
	sequence(MATCH, PARTIAL),
	sequence(MATCH, SIMPLE),
)));

// gram.y line 4548
export const ExclusionConstraintList = rule(() => list(ExclusionConstraintElem, { separator: ',' }));

// gram.y line 4554
export const ExclusionConstraintElem = rule(() => choice(
	sequence(index_elem, WITH, any_operator),
	sequence(index_elem, WITH, OPERATOR, '(', any_operator, ')'),
));

// gram.y line 4565
export const OptWhereClause = rule(() => optional(sequence(WHERE, '(', a_expr, ')')));

// gram.y line 4570
export const key_actions = rule(() => optional(choice(
	key_update,
	key_delete,
	sequence(key_update, key_delete),
	sequence(key_delete, key_update),
)));

// gram.y line 4621
export const key_update = rule(() => sequence(ON, UPDATE, key_action));

// gram.y line 4633
export const key_delete = rule(() => sequence(ON, DELETE, key_action));

// gram.y line 4639
export const key_action = rule(() => choice(
	sequence(NO, ACTION),
	RESTRICT,
	CASCADE,
	sequence(SET, NULL, opt_column_list),
	sequence(SET, DEFAULT, opt_column_list),
));

// gram.y line 4682
export const OptInherit = rule(() => optional(sequence(INHERITS, '(', qualified_name_list, ')')));

/* Optional partition key specification */
// gram.y line 4687
export const OptPartitionSpec = rule(() => optional(PartitionSpec));

// gram.y line 4691
export const PartitionSpec = rule(() => sequence(PARTITION, BY, ColId, '(', part_params, ')'));

// gram.y line 4703
export const part_params = rule(() => list(part_elem, { separator: ',' }));

// gram.y line 4707
export const part_elem = rule(() => choice(
	sequence(ColId, opt_collate, opt_qualified_name),
	sequence(func_expr_windowless, opt_collate, opt_qualified_name),
	sequence('(', a_expr, ')', opt_collate, opt_qualified_name),
));

// gram.y line 4742
export const table_access_method_clause = rule(() => optional(sequence(USING, name)));

/* WITHOUT OIDS is legacy only */
// gram.y line 4748
export const OptWith = rule(() => optional(choice(sequence(WITH, reloptions), sequence(WITHOUT, OIDS))));

// gram.y line 4754
export const OnCommitOption = rule(() => optional(choice(
	sequence(ON, COMMIT, DROP),
	sequence(ON, COMMIT, DELETE, ROWS),
	sequence(ON, COMMIT, PRESERVE, ROWS),
)));

// gram.y line 4760
export const OptTableSpace = rule(() => optional(sequence(TABLESPACE, name)));

// gram.y line 4764
export const OptConsTableSpace = rule(() => optional(sequence(USING, INDEX, TABLESPACE, name)));

// gram.y line 4768
export const ExistingIndex = rule(() => sequence(USING, INDEX, name));
