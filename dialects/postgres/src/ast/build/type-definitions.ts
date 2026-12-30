import { clausesOfKind, singleClause } from '../../../../../shared/ast/clauses.ts';
import {
	childOf,
	createNode,
	createNodeAt,
	findChild,
	findFilledChild,
	hasToken,
	matchProduction,
	tokenAt,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, valueOf, wordOf } from '../cst.ts';
import type { DefinitionElement } from '../types/options.ts';
import type {
	AddAttribute,
	AlterAttributeType,
	AlterCollationRefreshVersion,
	AlterCompositeType,
	AlterDomain,
	AlterEnumAddValue,
	AlterEnumRenameValue,
	AlterTypeOptions,
	CompositeTypeAction,
	CreateAggregate,
	CreateBaseType,
	CreateCollation,
	CreateCompositeType,
	CreateDomain,
	CreateEnumType,
	CreateRangeType,
	CreateShellType,
	CreateTextSearchConfiguration,
	CreateTextSearchDictionary,
	CreateTextSearchParser,
	CreateTextSearchTemplate,
	DomainAction,
	DomainAddConstraint,
	DomainDropConstraint,
	DomainDropDefault,
	DomainDropNotNull,
	DomainSetDefault,
	DomainSetNotNull,
	DomainValidateConstraint,
	DropAttribute,
	RoutineStatement,
} from '../types/routines.ts';
import type { CheckConstraint, ColumnClause, ColumnNotNull } from '../types/tables.ts';
import { buildColumnClauses, buildConstraintAttributes, buildNullability } from './columns.ts';
import { buildExpression, buildStringLiteral } from './expressions.ts';
import { buildQualifiedName } from './names.ts';
import { buildDropBehavior } from './object-types.ts';
import { buildCreateOperator, buildOperatorDefinitionList } from './operators.ts';
import { buildDefinition, buildDefinitionArgument } from './options.ts';
import { buildFunctionColumns } from './queries.ts';
import { buildAggregateArguments } from './signatures.ts';
import { buildTypeName } from './type-names.ts';

/** Builds a DefineStmt. Each construct of the rule has its own node kind. */
export function buildDefineStatement(ctx: BuildContext, node: CstNodes['DefineStmt']): RoutineStatement {
	const { text: production, matched } = matchProduction(ctx, node);
	const name = () => buildQualifiedName(ctx, childOf(node, 'any_name'));
	const options = () => buildDefinition(ctx, childOf(node, 'definition'));
	switch (production) {
		case 'CREATE opt_or_replace AGGREGATE func_name aggr_args definition':
			return createNode<CreateAggregate>(node, {
				kind: 'createAggregate',
				hasOrReplace: findFilledChild(matched, 'opt_or_replace') !== null,
				isOldStyle: false,
				name: buildQualifiedName(ctx, childOf(matched, 'func_name')),
				...buildAggregateArguments(ctx, childOf(matched, 'aggr_args')),
				options: options(),
			});
		case 'CREATE opt_or_replace AGGREGATE func_name old_aggr_definition':
			return createNode<CreateAggregate>(node, {
				kind: 'createAggregate',
				hasOrReplace: findFilledChild(matched, 'opt_or_replace') !== null,
				isOldStyle: true,
				name: buildQualifiedName(ctx, childOf(matched, 'func_name')),
				parameters: [],
				orderedParameters: [],
				options: buildOldAggregateDefinition(ctx, childOf(matched, 'old_aggr_definition')),
			});
		case 'CREATE OPERATOR any_operator definition':
			return buildCreateOperator(ctx, node);
		case 'CREATE TYPE_P any_name definition':
			return createNode<CreateBaseType>(node, { kind: 'createBaseType', name: name(), options: options() });
		case 'CREATE TYPE_P any_name':
			return createNode<CreateShellType>(node, { kind: 'createShellType', name: name() });
		case 'CREATE TYPE_P any_name AS ( OptTableFuncElementList )':
			return createNode<CreateCompositeType>(node, {
				kind: 'createCompositeType',
				name: name(),
				attributes: buildFunctionColumns(
					ctx,
					findChild(childOf(matched, 'OptTableFuncElementList'), 'TableFuncElementList'),
				),
			});
		case 'CREATE TYPE_P any_name AS ENUM_P ( opt_enum_val_list )': {
			const list = findChild(childOf(matched, 'opt_enum_val_list'), 'enum_val_list');
			return createNode<CreateEnumType>(node, {
				kind: 'createEnumType',
				name: name(),
				labels: list === null ? [] : childrenOfKind(list, 'Sconst').map((item) => buildStringLiteral(ctx, item).value),
			});
		}
		case 'CREATE TYPE_P any_name AS RANGE definition':
			return createNode<CreateRangeType>(node, { kind: 'createRangeType', name: name(), options: options() });
		case 'CREATE TEXT_P SEARCH PARSER any_name definition':
			return createNode<CreateTextSearchParser>(node, {
				kind: 'createTextSearchParser',
				name: name(),
				options: options(),
			});
		case 'CREATE TEXT_P SEARCH DICTIONARY any_name definition':
			return createNode<CreateTextSearchDictionary>(node, {
				kind: 'createTextSearchDictionary',
				name: name(),
				options: options(),
			});
		case 'CREATE TEXT_P SEARCH TEMPLATE any_name definition':
			return createNode<CreateTextSearchTemplate>(node, {
				kind: 'createTextSearchTemplate',
				name: name(),
				options: options(),
			});
		case 'CREATE TEXT_P SEARCH CONFIGURATION any_name definition':
			return createNode<CreateTextSearchConfiguration>(node, {
				kind: 'createTextSearchConfiguration',
				name: name(),
				options: options(),
			});
		case 'CREATE COLLATION any_name definition':
		case 'CREATE COLLATION IF_P NOT EXISTS any_name definition':
		case 'CREATE COLLATION any_name FROM any_name':
		case 'CREATE COLLATION IF_P NOT EXISTS any_name FROM any_name': {
			const names = childrenOfKind(matched, 'any_name');
			const definition = findChild(matched, 'definition');
			return createNode<CreateCollation>(node, {
				kind: 'createCollation',
				hasIfNotExists: hasToken(matched, 'IF_P'),
				name: buildQualifiedName(ctx, names[0]),
				options: definition === null ? [] : buildDefinition(ctx, definition),
				copiedFrom: names.length > 1 ? buildQualifiedName(ctx, names[1]) : null,
			});
		}
	}
	throw unexpectedNode(node);
}

/** Builds `( IDENT = def_arg, ... )` of the old CREATE AGGREGATE syntax. */
function buildOldAggregateDefinition(ctx: BuildContext, node: CstNodes['old_aggr_definition']): DefinitionElement[] {
	return childrenOfKind(childOf(node, 'old_aggr_list'), 'old_aggr_elem').map((item) =>
		createNode<DefinitionElement>(item, {
			kind: 'definitionElement',
			namespace: null,
			name: valueOf(ctx.source, tokenAt(item, 0)),
			value: buildDefinitionArgument(ctx, childOf(item, 'def_arg')),
		})
	);
}

/** Builds an AlterCompositeTypeStmt: `ALTER TYPE name` with attribute actions. */
export function buildAlterCompositeType(
	ctx: BuildContext,
	node: CstNodes['AlterCompositeTypeStmt'],
): AlterCompositeType {
	return createNode<AlterCompositeType>(node, {
		kind: 'alterCompositeType',
		name: buildQualifiedName(ctx, childOf(node, 'any_name')),
		actions: childrenOfKind(childOf(node, 'alter_type_cmds'), 'alter_type_cmd').map((item) =>
			buildCompositeTypeAction(ctx, item)
		),
	});
}

function buildCompositeTypeAction(ctx: BuildContext, node: CstNodes['alter_type_cmd']): CompositeTypeAction {
	const behavior = buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior'));
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'ADD_P ATTRIBUTE TableFuncElement opt_drop_behavior':
			return createNode<AddAttribute>(node, {
				kind: 'addAttribute',
				attribute: buildFunctionColumns(ctx, node)[0],
				behavior,
			});
		case 'DROP ATTRIBUTE IF_P EXISTS ColId opt_drop_behavior':
		case 'DROP ATTRIBUTE ColId opt_drop_behavior':
			return createNode<DropAttribute>(node, {
				kind: 'dropAttribute',
				hasIfExists: hasToken(matched, 'IF_P'),
				name: wordOf(ctx.source, childOf(matched, 'ColId')),
				behavior,
			});
		case 'ALTER ATTRIBUTE ColId opt_set_data TYPE_P Typename opt_collate_clause opt_drop_behavior': {
			const collation = findFilledChild(matched, 'opt_collate_clause');
			return createNode<AlterAttributeType>(node, {
				kind: 'alterAttributeType',
				name: wordOf(ctx.source, childOf(matched, 'ColId')),
				type: buildTypeName(ctx, childOf(matched, 'Typename')),
				collation: collation === null ? null : buildQualifiedName(ctx, childOf(collation, 'any_name')),
				behavior,
			});
		}
	}
	throw unexpectedNode(node);
}

/** Builds an AlterTypeStmt: `ALTER TYPE name SET (options)`. */
export function buildAlterTypeOptions(ctx: BuildContext, node: CstNodes['AlterTypeStmt']): AlterTypeOptions {
	return createNode<AlterTypeOptions>(node, {
		kind: 'alterTypeOptions',
		name: buildQualifiedName(ctx, childOf(node, 'any_name')),
		options: buildOperatorDefinitionList(ctx, childOf(node, 'operator_def_list')),
	});
}

/** Builds an AlterEnumStmt: `ADD VALUE` or `RENAME VALUE`. */
export function buildAlterEnum(
	ctx: BuildContext,
	node: CstNodes['AlterEnumStmt'],
): AlterEnumAddValue | AlterEnumRenameValue {
	const name = buildQualifiedName(ctx, childOf(node, 'any_name'));
	const labels = childrenOfKind(node, 'Sconst').map((item) => buildStringLiteral(ctx, item).value);
	const { text: production, matched } = matchProduction(ctx, node);
	switch (production) {
		case 'ALTER TYPE_P any_name ADD_P VALUE_P opt_if_not_exists Sconst':
		case 'ALTER TYPE_P any_name ADD_P VALUE_P opt_if_not_exists Sconst BEFORE Sconst':
		case 'ALTER TYPE_P any_name ADD_P VALUE_P opt_if_not_exists Sconst AFTER Sconst':
			return createNode<AlterEnumAddValue>(node, {
				kind: 'alterEnumAddValue',
				name,
				hasIfNotExists: findFilledChild(matched, 'opt_if_not_exists') !== null,
				label: labels[0],
				position: hasToken(matched, 'BEFORE') ? 'before' : hasToken(matched, 'AFTER') ? 'after' : null,
				neighbor: labels[1] ?? null,
			});
		case 'ALTER TYPE_P any_name RENAME VALUE_P Sconst TO Sconst':
			return createNode<AlterEnumRenameValue>(node, {
				kind: 'alterEnumRenameValue',
				name,
				oldLabel: labels[0],
				newLabel: labels[1],
			});
	}
	throw unexpectedNode(node);
}

/** Builds an AlterCollationStmt: `ALTER COLLATION name REFRESH VERSION`. */
export function buildAlterCollation(
	ctx: BuildContext,
	node: CstNodes['AlterCollationStmt'],
): AlterCollationRefreshVersion {
	return createNode<AlterCollationRefreshVersion>(node, {
		kind: 'alterCollationRefreshVersion',
		name: buildQualifiedName(ctx, childOf(node, 'any_name')),
	});
}

const domainClauses: ReadonlySet<ColumnClause['kind']> = new Set([
	'columnDefault',
	'columnNotNull',
	'columnNull',
	'columnCheck',
]);

/** Builds a CreateDomainStmt. `AS` before the type adds nothing. */
export function buildCreateDomain(ctx: BuildContext, node: CstNodes['CreateDomainStmt']): CreateDomain {
	const { clauses, collation } = buildColumnClauses(ctx, childOf(node, 'ColQualList'));
	if (clauses.some((clause) => !domainClauses.has(clause.kind))) {
		throw new AstBuildError('The statement gives a domain a clause that only a column can have, so it has no AST.');
	}
	return createNode<CreateDomain>(node, {
		kind: 'createDomain',
		name: buildQualifiedName(ctx, childOf(node, 'any_name')),
		type: buildTypeName(ctx, childOf(node, 'Typename')),
		collation,
		default: singleClause(clauses, 'columnDefault', 'DEFAULT'),
		...buildNullability(clauses),
		checks: clausesOfKind(clauses, 'columnCheck'),
	});
}

/** Builds an AlterDomainStmt. */
export function buildAlterDomain(ctx: BuildContext, node: CstNodes['AlterDomainStmt']): AlterDomain {
	return createNode<AlterDomain>(node, {
		kind: 'alterDomain',
		name: buildQualifiedName(ctx, childOf(node, 'any_name')),
		action: buildDomainAction(ctx, node),
	});
}

function buildDomainAction(ctx: BuildContext, node: CstNodes['AlterDomainStmt']): DomainAction {
	const constraintName = () => wordOf(ctx.source, childOf(node, 'name'));
	// The action starts after the domain name.
	const actionStart = node.children[3].start;
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'ALTER DOMAIN_P any_name alter_column_default': {
			const clause = childOf(matched, 'alter_column_default');
			const value = findChild(clause, 'a_expr');
			if (value === null) {
				return createNodeAt<DomainDropDefault>(node, actionStart, node.end, { kind: 'domainDropDefault' });
			}
			return createNodeAt<DomainSetDefault>(node, actionStart, node.end, {
				kind: 'domainSetDefault',
				expression: buildExpression(ctx, value),
			});
		}
		case 'ALTER DOMAIN_P any_name DROP NOT NULL_P':
			return createNodeAt<DomainDropNotNull>(node, actionStart, node.end, { kind: 'domainDropNotNull' });
		case 'ALTER DOMAIN_P any_name SET NOT NULL_P':
			return createNodeAt<DomainSetNotNull>(node, actionStart, node.end, { kind: 'domainSetNotNull' });
		case 'ALTER DOMAIN_P any_name ADD_P DomainConstraint': {
			const constraint = childOf(matched, 'DomainConstraint');
			return createNodeAt<DomainAddConstraint>(node, actionStart, node.end, {
				kind: 'domainAddConstraint',
				constraint: buildDomainConstraint(ctx, constraint),
			});
		}
		case 'ALTER DOMAIN_P any_name DROP CONSTRAINT name opt_drop_behavior':
		case 'ALTER DOMAIN_P any_name DROP CONSTRAINT IF_P EXISTS name opt_drop_behavior':
			return createNodeAt<DomainDropConstraint>(node, actionStart, node.end, {
				kind: 'domainDropConstraint',
				hasIfExists: hasToken(matched, 'IF_P'),
				name: constraintName(),
				behavior: buildDropBehavior(ctx, childOf(matched, 'opt_drop_behavior')),
			});
		case 'ALTER DOMAIN_P any_name VALIDATE CONSTRAINT name':
			return createNodeAt<DomainValidateConstraint>(node, actionStart, node.end, {
				kind: 'domainValidateConstraint',
				name: constraintName(),
			});
	}
	throw unexpectedNode(node);
}

/**
 * Builds a DomainConstraint: `[CONSTRAINT name] CHECK (expression) attributes` or `[CONSTRAINT name] NOT NULL attributes`.
 * Postgres rejects the attributes that a domain constraint cannot have, so only `NOT VALID` and `NO INHERIT` of CHECK remain.
 */
function buildDomainConstraint(ctx: BuildContext, node: CstNodes['DomainConstraint']): CheckConstraint | ColumnNotNull {
	const nameNode = findChild(node, 'name');
	const name = nameNode === null ? null : wordOf(ctx.source, nameNode);
	const element = childOf(node, 'DomainConstraintElem');
	const attributes = buildConstraintAttributes(childOf(element, 'ConstraintAttributeSpec'));
	const { text, matched } = matchProduction(ctx, element);
	switch (text) {
		case 'CHECK ( a_expr ) ConstraintAttributeSpec':
			return createNode<CheckConstraint>(node, {
				kind: 'checkConstraint',
				name,
				expression: buildExpression(ctx, childOf(matched, 'a_expr')),
				isInheritable: attributes.isInheritable,
				isEnforced: true,
				isValidated: attributes.isValidated,
			});
		case 'NOT NULL_P ConstraintAttributeSpec':
			return createNode<ColumnNotNull>(node, { kind: 'columnNotNull', name, isInheritable: true });
	}
	throw unexpectedNode(element);
}
