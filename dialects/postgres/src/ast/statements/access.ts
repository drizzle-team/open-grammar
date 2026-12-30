// Builders for the statements of family C: roles, privileges, policies, security labels, databases, tablespaces,
// schemas, publications, subscriptions and foreign data.
import {
	buildAlterDatabase,
	buildAlterDatabaseSetting,
	buildAlterTablespace,
	buildCreateDatabase,
	buildCreateTablespace,
	buildDropDatabase,
	buildDropTablespace,
} from '../build/database-statements.ts';
import {
	buildAlterForeignDataWrapper,
	buildAlterForeignServer,
	buildAlterUserMapping,
	buildCreateForeignDataWrapper,
	buildCreateForeignServer,
	buildCreateForeignTable,
	buildCreateUserMapping,
	buildDropUserMapping,
	buildImportForeignSchema,
} from '../build/foreign-data.ts';
import { buildAlterPolicy, buildCreatePolicy } from '../build/policy-statements.ts';
import {
	buildAlterDefaultPrivileges,
	buildGrant,
	buildGrantRole,
	buildRevoke,
	buildRevokeRole,
} from '../build/privileges.ts';
import { buildAlterPublication, buildCreatePublication } from '../build/publication-statements.ts';
import {
	buildAlterRole,
	buildAlterRoleSetting,
	buildCreateRole,
	buildDropOwned,
	buildDropRole,
	buildReassignOwned,
} from '../build/role-statements.ts';
import { buildCreateSchema } from '../build/schema-statements.ts';
import { buildSecurityLabel } from '../build/security-label.ts';
import {
	buildAlterSubscription,
	buildCreateSubscription,
	buildDropSubscription,
} from '../build/subscription-statements.ts';
import type { BuildersByKind } from '../builder.ts';

export const accessBuilders: BuildersByKind = {
	GrantStmt: buildGrant,
	RevokeStmt: buildRevoke,
	GrantRoleStmt: buildGrantRole,
	RevokeRoleStmt: buildRevokeRole,
	AlterDefaultPrivilegesStmt: buildAlterDefaultPrivileges,
	CreateRoleStmt: buildCreateRole,
	CreateUserStmt: buildCreateRole,
	CreateGroupStmt: buildCreateRole,
	AlterRoleStmt: buildAlterRole,
	AlterGroupStmt: buildAlterRole,
	AlterRoleSetStmt: buildAlterRoleSetting,
	DropRoleStmt: buildDropRole,
	DropOwnedStmt: buildDropOwned,
	ReassignOwnedStmt: buildReassignOwned,
	CreateSchemaStmt: buildCreateSchema,
	CreatePolicyStmt: buildCreatePolicy,
	AlterPolicyStmt: buildAlterPolicy,
	SecLabelStmt: buildSecurityLabel,
	CreatedbStmt: buildCreateDatabase,
	AlterDatabaseStmt: buildAlterDatabase,
	AlterDatabaseSetStmt: buildAlterDatabaseSetting,
	DropdbStmt: buildDropDatabase,
	CreateTableSpaceStmt: buildCreateTablespace,
	AlterTblSpcStmt: buildAlterTablespace,
	DropTableSpaceStmt: buildDropTablespace,
	CreatePublicationStmt: buildCreatePublication,
	AlterPublicationStmt: buildAlterPublication,
	CreateSubscriptionStmt: buildCreateSubscription,
	AlterSubscriptionStmt: buildAlterSubscription,
	DropSubscriptionStmt: buildDropSubscription,
	CreateFdwStmt: buildCreateForeignDataWrapper,
	AlterFdwStmt: buildAlterForeignDataWrapper,
	CreateForeignServerStmt: buildCreateForeignServer,
	AlterForeignServerStmt: buildAlterForeignServer,
	CreateForeignTableStmt: buildCreateForeignTable,
	ImportForeignSchemaStmt: buildImportForeignSchema,
	CreateUserMappingStmt: buildCreateUserMapping,
	AlterUserMappingStmt: buildAlterUserMapping,
	DropUserMappingStmt: buildDropUserMapping,
};
