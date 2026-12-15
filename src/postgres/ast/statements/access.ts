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
import { buildAlterDefaultPrivileges, buildGrant, buildGrantRole, buildRevoke, buildRevokeRole } from '../build/privileges.ts';
import { buildAlterPublication, buildCreatePublication } from '../build/publication-statements.ts';
import { buildAlterRole, buildAlterRoleSetting, buildCreateRole, buildDropOwned, buildDropRole, buildReassignOwned } from '../build/role-statements.ts';
import { buildCreateSchema } from '../build/schema-statements.ts';
import { buildSecurityLabel } from '../build/security-label.ts';
import { buildAlterSubscription, buildCreateSubscription, buildDropSubscription } from '../build/subscription-statements.ts';
import { registerStatementBuilder } from '../registry.ts';

registerStatementBuilder('GrantStmt', buildGrant);
registerStatementBuilder('RevokeStmt', buildRevoke);
registerStatementBuilder('GrantRoleStmt', buildGrantRole);
registerStatementBuilder('RevokeRoleStmt', buildRevokeRole);
registerStatementBuilder('AlterDefaultPrivilegesStmt', buildAlterDefaultPrivileges);

registerStatementBuilder('CreateRoleStmt', buildCreateRole);
registerStatementBuilder('CreateUserStmt', buildCreateRole);
registerStatementBuilder('CreateGroupStmt', buildCreateRole);
registerStatementBuilder('AlterRoleStmt', buildAlterRole);
registerStatementBuilder('AlterGroupStmt', buildAlterRole);
registerStatementBuilder('AlterRoleSetStmt', buildAlterRoleSetting);
registerStatementBuilder('DropRoleStmt', buildDropRole);
registerStatementBuilder('DropOwnedStmt', buildDropOwned);
registerStatementBuilder('ReassignOwnedStmt', buildReassignOwned);

registerStatementBuilder('CreateSchemaStmt', buildCreateSchema);
registerStatementBuilder('CreatePolicyStmt', buildCreatePolicy);
registerStatementBuilder('AlterPolicyStmt', buildAlterPolicy);
registerStatementBuilder('SecLabelStmt', buildSecurityLabel);

registerStatementBuilder('CreatedbStmt', buildCreateDatabase);
registerStatementBuilder('AlterDatabaseStmt', buildAlterDatabase);
registerStatementBuilder('AlterDatabaseSetStmt', buildAlterDatabaseSetting);
registerStatementBuilder('DropdbStmt', buildDropDatabase);
registerStatementBuilder('CreateTableSpaceStmt', buildCreateTablespace);
registerStatementBuilder('AlterTblSpcStmt', buildAlterTablespace);
registerStatementBuilder('DropTableSpaceStmt', buildDropTablespace);

registerStatementBuilder('CreatePublicationStmt', buildCreatePublication);
registerStatementBuilder('AlterPublicationStmt', buildAlterPublication);
registerStatementBuilder('CreateSubscriptionStmt', buildCreateSubscription);
registerStatementBuilder('AlterSubscriptionStmt', buildAlterSubscription);
registerStatementBuilder('DropSubscriptionStmt', buildDropSubscription);

registerStatementBuilder('CreateFdwStmt', buildCreateForeignDataWrapper);
registerStatementBuilder('AlterFdwStmt', buildAlterForeignDataWrapper);
registerStatementBuilder('CreateForeignServerStmt', buildCreateForeignServer);
registerStatementBuilder('AlterForeignServerStmt', buildAlterForeignServer);
registerStatementBuilder('CreateForeignTableStmt', buildCreateForeignTable);
registerStatementBuilder('ImportForeignSchemaStmt', buildImportForeignSchema);
registerStatementBuilder('CreateUserMappingStmt', buildCreateUserMapping);
registerStatementBuilder('AlterUserMappingStmt', buildAlterUserMapping);
registerStatementBuilder('DropUserMappingStmt', buildDropUserMapping);
