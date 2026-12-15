// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, optional, rule, sequence } from '../../generator/rules.ts';
import { opt_indirection } from './expression-parts.ts';
import { from_clause, where_clause } from './from-clause.ts';
import { ColId, NonReservedWord } from './names.ts';
import {
	SelectStmt, group_clause, having_clause, opt_distinct_clause, opt_for_locking_clause, opt_select_limit,
	opt_sort_clause, opt_target_list,
} from './queries.ts';
import {
	AlterObjectDependsStmt, AlterObjectSchemaStmt, AlterOperatorStmt, AlterOwnerStmt, AlterTblSpcStmt, AlterTypeStmt,
	RenameStmt,
} from './statements-alter-objects.ts';
import { AlterCompositeTypeStmt, AlterTableStmt } from './statements-alter-table.ts';
import { CopyStmt } from './statements-copy.ts';
import {
	AlterExtensionContentsStmt, AlterExtensionStmt, AlterSeqStmt, AlterStatsStmt, CreateAsStmt, CreateExtensionStmt,
	CreateMatViewStmt, CreatePLangStmt, CreateSeqStmt, CreateStatsStmt, CreateTableSpaceStmt, DropTableSpaceStmt,
	NumericOnly, RefreshMatViewStmt, ViewStmt,
} from './statements-create-objects.ts';
import { CreateStmt } from './statements-create-table.ts';
import { ClosePortalStmt, DeclareCursorStmt, FetchStmt } from './statements-cursors.ts';
import { AlterDatabaseSetStmt, AlterDatabaseStmt, CreatedbStmt, DropdbStmt } from './statements-databases.ts';
import {
	AlterCollationStmt, AlterDomainStmt, AlterEnumStmt, AlterOpFamilyStmt, AlterTSConfigurationStmt, AlterTSDictionaryStmt,
	CreateConversionStmt, CreateDomainStmt, CreateOpClassStmt, CreateOpFamilyStmt, DefineStmt, DropOpClassStmt,
	DropOpFamilyStmt,
} from './statements-define.ts';
import {
	CommentStmt, DropOwnedStmt, DropStmt, ReassignOwnedStmt, SecLabelStmt, TruncateStmt, any_name,
} from './statements-drop.ts';
import { DeallocateStmt, ExecuteStmt, ExplainStmt, PrepareStmt } from './statements-explain-prepare.ts';
import {
	AlterFdwStmt, AlterForeignServerStmt, AlterUserMappingStmt, CreateFdwStmt, CreateForeignServerStmt,
	CreateForeignTableStmt, CreateUserMappingStmt, DropUserMappingStmt, ImportForeignSchemaStmt,
} from './statements-foreign-data.ts';
import {
	AlterFunctionStmt, CreateCastStmt, CreateFunctionStmt, CreateTransformStmt, DoStmt, DropCastStmt, DropTransformStmt,
	RemoveAggrStmt, RemoveFuncStmt, RemoveOperStmt,
} from './statements-functions.ts';
import { IndexStmt } from './statements-indexes.ts';
import {
	AnalyzeStmt, LoadStmt, ReindexStmt, RepackStmt, VacuumStmt, WaitStmt, analyze_keyword,
} from './statements-maintenance.ts';
import { DeleteStmt, InsertStmt, LockStmt, MergeStmt, UpdateStmt } from './statements-modify.ts';
import {
	AlterEventTrigStmt, AlterPolicyStmt, CreateAmStmt, CreateAssertionStmt, CreateEventTrigStmt, CreatePolicyStmt,
	CreateTrigStmt,
} from './statements-policies-triggers.ts';
import {
	AlterDefaultPrivilegesStmt, GrantRoleStmt, GrantStmt, RevokeRoleStmt, RevokeStmt,
} from './statements-privileges.ts';
import {
	AlterPublicationStmt, AlterSubscriptionStmt, CreatePublicationStmt, CreateSubscriptionStmt, DropSubscriptionStmt,
} from './statements-publications.ts';
import {
	AlterGroupStmt, AlterRoleSetStmt, AlterRoleStmt, CallStmt, CreateGroupStmt, CreateRoleStmt, CreateSchemaStmt,
	CreateUserStmt, DropRoleStmt,
} from './statements-roles.ts';
import { ListenStmt, NotifyStmt, RuleStmt, UnlistenStmt } from './statements-rules-notify.ts';
import {
	AlterSystemStmt, CheckPointStmt, ConstraintsSetStmt, DiscardStmt, VariableResetStmt, VariableSetStmt, VariableShowStmt,
	opt_boolean_or_string,
} from './statements-settings.ts';
import { TransactionStmt, TransactionStmtLegacy } from './statements-transactions.ts';
import { Typename } from './types.ts';
import { window_clause } from './windows.ts';
import {
	CASCADE, CONCURRENTLY, FORMAT_BEFORE_JSON, INDEX, MODE_PLPGSQL_ASSIGN1, MODE_PLPGSQL_ASSIGN2, MODE_PLPGSQL_ASSIGN3,
	MODE_PLPGSQL_EXPR, MODE_TYPE_NAME, PARAMETER_REFERENCE, RESTRICT, USING,
} from './tokens.ts';

/*
 *	The target production for the whole parse.
 *
 * Ordinarily we parse a list of statements, but if we see one of the
 * special MODE_XXX symbols as first token, we parse something else.
 * The options here correspond to enum RawParseMode, which see for details.
 */
// gram.y line 923
export const parse_toplevel = rule(() => choice(
	stmtmulti,
	sequence(MODE_TYPE_NAME, Typename),
	sequence(MODE_PLPGSQL_EXPR, PLpgSQL_Expr),
	sequence(MODE_PLPGSQL_ASSIGN1, PLAssignStmt),
	sequence(MODE_PLPGSQL_ASSIGN2, PLAssignStmt),
	sequence(MODE_PLPGSQL_ASSIGN3, PLAssignStmt),
));

/*
 * At top level, we wrap each stmt with a RawStmt node carrying start location
 * and length of the stmt's text.
 * We also take care to discard empty statements entirely (which among other
 * things dodges the problem of assigning them a location).
 */
// gram.y line 970
export const stmtmulti = rule(() => choice(sequence(stmtmulti, ';', toplevel_stmt), toplevel_stmt));

/*
 * toplevel_stmt includes BEGIN and END.  stmt does not include them, because
 * those words have different meanings in function bodies.
 */
// gram.y line 995
export const toplevel_stmt = rule(() => choice(stmt, TransactionStmtLegacy));

// gram.y line 1000
export const stmt = rule(() => optional(choice(
	AlterEventTrigStmt,
	AlterCollationStmt,
	AlterDatabaseStmt,
	AlterDatabaseSetStmt,
	AlterDefaultPrivilegesStmt,
	AlterDomainStmt,
	AlterEnumStmt,
	AlterExtensionStmt,
	AlterExtensionContentsStmt,
	AlterFdwStmt,
	AlterForeignServerStmt,
	AlterFunctionStmt,
	AlterGroupStmt,
	AlterObjectDependsStmt,
	AlterObjectSchemaStmt,
	AlterOwnerStmt,
	AlterOperatorStmt,
	AlterTypeStmt,
	AlterPolicyStmt,
	AlterSeqStmt,
	AlterSystemStmt,
	AlterTableStmt,
	AlterTblSpcStmt,
	AlterCompositeTypeStmt,
	AlterPublicationStmt,
	AlterRoleSetStmt,
	AlterRoleStmt,
	AlterSubscriptionStmt,
	AlterStatsStmt,
	AlterTSConfigurationStmt,
	AlterTSDictionaryStmt,
	AlterUserMappingStmt,
	AnalyzeStmt,
	CallStmt,
	CheckPointStmt,
	ClosePortalStmt,
	CommentStmt,
	ConstraintsSetStmt,
	CopyStmt,
	CreateAmStmt,
	CreateAsStmt,
	CreateAssertionStmt,
	CreateCastStmt,
	CreateConversionStmt,
	CreateDomainStmt,
	CreateExtensionStmt,
	CreateFdwStmt,
	CreateForeignServerStmt,
	CreateForeignTableStmt,
	CreateFunctionStmt,
	CreateGroupStmt,
	CreateMatViewStmt,
	CreateOpClassStmt,
	CreateOpFamilyStmt,
	CreatePublicationStmt,
	AlterOpFamilyStmt,
	CreatePolicyStmt,
	CreatePLangStmt,
	CreateSchemaStmt,
	CreateSeqStmt,
	CreateStmt,
	CreateSubscriptionStmt,
	CreateStatsStmt,
	CreateTableSpaceStmt,
	CreateTransformStmt,
	CreateTrigStmt,
	CreateEventTrigStmt,
	CreateRoleStmt,
	CreateUserStmt,
	CreateUserMappingStmt,
	CreatedbStmt,
	DeallocateStmt,
	DeclareCursorStmt,
	DefineStmt,
	DeleteStmt,
	DiscardStmt,
	DoStmt,
	DropCastStmt,
	DropOpClassStmt,
	DropOpFamilyStmt,
	DropOwnedStmt,
	DropStmt,
	DropSubscriptionStmt,
	DropTableSpaceStmt,
	DropTransformStmt,
	DropRoleStmt,
	DropUserMappingStmt,
	DropdbStmt,
	ExecuteStmt,
	ExplainStmt,
	FetchStmt,
	GrantStmt,
	GrantRoleStmt,
	ImportForeignSchemaStmt,
	IndexStmt,
	InsertStmt,
	ListenStmt,
	RefreshMatViewStmt,
	LoadStmt,
	LockStmt,
	MergeStmt,
	NotifyStmt,
	PrepareStmt,
	ReassignOwnedStmt,
	ReindexStmt,
	RemoveAggrStmt,
	RemoveFuncStmt,
	RemoveOperStmt,
	RenameStmt,
	RepackStmt,
	RevokeStmt,
	RevokeRoleStmt,
	RuleStmt,
	SecLabelStmt,
	SelectStmt,
	TransactionStmt,
	TruncateStmt,
	UnlistenStmt,
	UpdateStmt,
	VacuumStmt,
	VariableResetStmt,
	VariableSetStmt,
	VariableShowStmt,
	ViewStmt,
	WaitStmt,
)));

/*
 * Generic supporting productions for DDL
 */
// gram.y line 1133
export const opt_single_name = rule(() => optional(ColId));

// gram.y line 1138
export const opt_qualified_name = rule(() => optional(any_name));

// gram.y line 1143
export const opt_concurrently = rule(() => optional(CONCURRENTLY));

// gram.y line 1148
export const opt_usingindex = rule(() => optional(sequence(USING, INDEX)));

// gram.y line 1153
export const opt_drop_behavior = rule(() => optional(choice(CASCADE, RESTRICT)));

// gram.y line 1159
export const opt_utility_option_list = rule(() => optional(sequence('(', utility_option_list, ')')));

// gram.y line 1164
export const utility_option_list = rule(() => list(utility_option_elem, { separator: ',' }));

// gram.y line 1175
export const utility_option_elem = rule(() => sequence(utility_option_name, utility_option_arg));

// gram.y line 1182
export const utility_option_name = rule(() => choice(NonReservedWord, analyze_keyword, FORMAT_BEFORE_JSON));

// gram.y line 1188
export const utility_option_arg = rule(() => optional(choice(opt_boolean_or_string, NumericOnly)));

// gram.y line 17858
export const PLpgSQL_Expr = rule(() => sequence(opt_distinct_clause, opt_target_list, from_clause, where_clause, group_clause, having_clause, window_clause, opt_sort_clause, opt_select_limit, opt_for_locking_clause));

// gram.y line 17895
export const PLAssignStmt = rule(() => sequence(plassign_target, opt_indirection, plassign_equals, PLpgSQL_Expr));

// gram.y line 17908
export const plassign_target = rule(() => choice(ColId, PARAMETER_REFERENCE));

// gram.y line 17912
export const plassign_equals = rule(() => choice(':=', '='));
