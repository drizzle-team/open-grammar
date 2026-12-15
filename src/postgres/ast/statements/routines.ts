import { buildAlterExtension, buildAlterExtensionMembers, buildCreateExtension } from '../build/extensions.ts';
import {
	buildAlterOperator,
	buildAlterOperatorFamily,
	buildCreateOperatorClass,
	buildCreateOperatorFamily,
	buildDropOperator,
	buildDropOperatorClass,
} from '../build/operators.ts';
import {
	buildCreateAccessMethod,
	buildCreateCast,
	buildCreateConversion,
	buildCreateLanguage,
	buildCreateTransform,
	buildDropCast,
	buildDropTransform,
} from '../build/routine-objects.ts';
import { buildAlterFunction, buildCreateFunction, buildDropAggregate, buildDropFunction } from '../build/routines.ts';
import { buildCreateRule } from '../build/rules.ts';
import { buildAlterTextSearchConfiguration, buildAlterTextSearchDictionary } from '../build/text-search.ts';
import { buildAlterEventTrigger, buildCreateEventTrigger, buildCreateTrigger } from '../build/triggers.ts';
import {
	buildAlterCollation,
	buildAlterCompositeType,
	buildAlterDomain,
	buildAlterEnum,
	buildAlterTypeOptions,
	buildCreateDomain,
	buildDefineStatement,
} from '../build/type-definitions.ts';
import { registerStatementBuilder } from '../registry.ts';

registerStatementBuilder('CreateFunctionStmt', buildCreateFunction);
registerStatementBuilder('AlterFunctionStmt', buildAlterFunction);
registerStatementBuilder('RemoveFuncStmt', buildDropFunction);
registerStatementBuilder('RemoveAggrStmt', buildDropAggregate);
registerStatementBuilder('RemoveOperStmt', buildDropOperator);
registerStatementBuilder('DefineStmt', buildDefineStatement);
registerStatementBuilder('AlterCompositeTypeStmt', buildAlterCompositeType);
registerStatementBuilder('AlterTypeStmt', buildAlterTypeOptions);
registerStatementBuilder('AlterEnumStmt', buildAlterEnum);
registerStatementBuilder('AlterCollationStmt', buildAlterCollation);
registerStatementBuilder('CreateDomainStmt', buildCreateDomain);
registerStatementBuilder('AlterDomainStmt', buildAlterDomain);
registerStatementBuilder('AlterOperatorStmt', buildAlterOperator);
registerStatementBuilder('CreateOpClassStmt', buildCreateOperatorClass);
registerStatementBuilder('CreateOpFamilyStmt', buildCreateOperatorFamily);
registerStatementBuilder('AlterOpFamilyStmt', buildAlterOperatorFamily);
registerStatementBuilder('DropOpClassStmt', buildDropOperatorClass);
registerStatementBuilder('DropOpFamilyStmt', buildDropOperatorClass);
registerStatementBuilder('CreateCastStmt', buildCreateCast);
registerStatementBuilder('DropCastStmt', buildDropCast);
registerStatementBuilder('CreateTransformStmt', buildCreateTransform);
registerStatementBuilder('DropTransformStmt', buildDropTransform);
registerStatementBuilder('CreatePLangStmt', buildCreateLanguage);
registerStatementBuilder('CreateConversionStmt', buildCreateConversion);
registerStatementBuilder('CreateAmStmt', buildCreateAccessMethod);
registerStatementBuilder('CreateExtensionStmt', buildCreateExtension);
registerStatementBuilder('AlterExtensionStmt', buildAlterExtension);
registerStatementBuilder('AlterExtensionContentsStmt', buildAlterExtensionMembers);
registerStatementBuilder('AlterTSDictionaryStmt', buildAlterTextSearchDictionary);
registerStatementBuilder('AlterTSConfigurationStmt', buildAlterTextSearchConfiguration);
registerStatementBuilder('CreateTrigStmt', buildCreateTrigger);
registerStatementBuilder('CreateEventTrigStmt', buildCreateEventTrigger);
registerStatementBuilder('AlterEventTrigStmt', buildAlterEventTrigger);
registerStatementBuilder('RuleStmt', buildCreateRule);
