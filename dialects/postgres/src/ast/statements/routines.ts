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
import type { BuildersByKind } from '../builder.ts';

export const routineBuilders: BuildersByKind = {
	CreateFunctionStmt: buildCreateFunction,
	AlterFunctionStmt: buildAlterFunction,
	RemoveFuncStmt: buildDropFunction,
	RemoveAggrStmt: buildDropAggregate,
	RemoveOperStmt: buildDropOperator,
	DefineStmt: buildDefineStatement,
	AlterCompositeTypeStmt: buildAlterCompositeType,
	AlterTypeStmt: buildAlterTypeOptions,
	AlterEnumStmt: buildAlterEnum,
	AlterCollationStmt: buildAlterCollation,
	CreateDomainStmt: buildCreateDomain,
	AlterDomainStmt: buildAlterDomain,
	AlterOperatorStmt: buildAlterOperator,
	CreateOpClassStmt: buildCreateOperatorClass,
	CreateOpFamilyStmt: buildCreateOperatorFamily,
	AlterOpFamilyStmt: buildAlterOperatorFamily,
	DropOpClassStmt: buildDropOperatorClass,
	DropOpFamilyStmt: buildDropOperatorClass,
	CreateCastStmt: buildCreateCast,
	DropCastStmt: buildDropCast,
	CreateTransformStmt: buildCreateTransform,
	DropTransformStmt: buildDropTransform,
	CreatePLangStmt: buildCreateLanguage,
	CreateConversionStmt: buildCreateConversion,
	CreateAmStmt: buildCreateAccessMethod,
	CreateExtensionStmt: buildCreateExtension,
	AlterExtensionStmt: buildAlterExtension,
	AlterExtensionContentsStmt: buildAlterExtensionMembers,
	AlterTSDictionaryStmt: buildAlterTextSearchDictionary,
	AlterTSConfigurationStmt: buildAlterTextSearchConfiguration,
	CreateTrigStmt: buildCreateTrigger,
	CreateEventTrigStmt: buildCreateEventTrigger,
	AlterEventTrigStmt: buildAlterEventTrigger,
	RuleStmt: buildCreateRule,
};
