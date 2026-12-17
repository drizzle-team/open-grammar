import type { CstNode } from '../../../../../shared/parser/types.ts';
import { childrenOfKind, integerOf, wordOf, type BuildContext } from '../cst.ts';
import { childOf, createNode, findChild, hasToken, productionOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { TypeName } from '../types/expressions.ts';
import type { DefinitionElement } from '../types/options.ts';
import type {
	AlterOperator,
	AlterOperatorFamilyAdd,
	AlterOperatorFamilyDrop,
	CreateOperator,
	CreateOperatorClass,
	CreateOperatorFamily,
	DropOperator,
	DropOperatorClass,
	OperatorClassFunction,
	OperatorClassItem,
	OperatorClassOperator,
	OperatorClassStorage,
	OperatorFamilyDropItem,
} from '../types/routines.ts';
import type { OperatorClassReference } from '../types/utility.ts';
import { buildDropBehavior } from './object-types.ts';
import { buildOperatorName, buildQualifiedName } from './names.ts';
import { buildDefinition, buildDefinitionArgument } from './options.ts';
import { buildFunctionSignature, buildOperatorArgumentTypes, buildOperatorSignature, buildOperatorSignatureList } from './signatures.ts';
import { buildTypeName } from './type-names.ts';
import { buildOperatorClassReference } from './utility-objects.ts';

/** Builds `CREATE OPERATOR any_operator definition` of a DefineStmt. */
export function buildCreateOperator(ctx: BuildContext, node: CstNode): CreateOperator {
	return createNode<CreateOperator>(node, {
		kind: 'createOperator',
		name: buildOperatorName(ctx, childOf(node, 'any_operator')),
		options: buildDefinition(ctx, childOf(node, 'definition')),
	});
}

/** Builds a RemoveOperStmt: `DROP OPERATOR [IF EXISTS] signatures [CASCADE | RESTRICT]`. */
export function buildDropOperator(ctx: BuildContext, node: CstNode): DropOperator {
	return createNode<DropOperator>(node, {
		kind: 'dropOperator',
		hasIfExists: hasToken(node, 'IF_P'),
		operators: buildOperatorSignatureList(ctx, childOf(node, 'operator_with_argtypes_list')),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}

/** Builds an AlterOperatorStmt: `ALTER OPERATOR signature SET (options)`. */
export function buildAlterOperator(ctx: BuildContext, node: CstNode): AlterOperator {
	return createNode<AlterOperator>(node, {
		kind: 'alterOperator',
		operator: buildOperatorSignature(ctx, childOf(node, 'operator_with_argtypes')),
		options: buildOperatorDefinitionList(ctx, childOf(node, 'operator_def_list')),
	});
}

/** Builds an operator_def_list of ALTER OPERATOR and ALTER TYPE. `name = NONE` is an option without a value, as in Postgres. */
export function buildOperatorDefinitionList(ctx: BuildContext, node: CstNode): DefinitionElement[] {
	return childrenOfKind(node, 'operator_def_elem').map((item) => {
		const value = findChild(item, 'operator_def_arg');
		return createNode<DefinitionElement>(item, {
			kind: 'definitionElement',
			namespace: null,
			name: wordOf(ctx.source, childOf(item, 'ColLabel')),
			value: value === null ? null : buildDefinitionArgument(ctx, value),
		});
	});
}

/** Builds `any_name USING name` of a statement node that holds it. The access method is the last `name` child. */
export function buildStatementOperatorClass(ctx: BuildContext, node: CstNode): OperatorClassReference {
	const names = childrenOfKind(node, 'name');
	return buildOperatorClassReference(ctx, childOf(node, 'any_name'), names[names.length - 1]);
}

/** Builds a CreateOpClassStmt. */
export function buildCreateOperatorClass(ctx: BuildContext, node: CstNode): CreateOperatorClass {
	const family = childOf(node, 'opt_opfamily');
	return createNode<CreateOperatorClass>(node, {
		kind: 'createOperatorClass',
		name: buildQualifiedName(ctx, childOf(node, 'any_name')),
		isDefault: hasToken(childOf(node, 'opt_default'), 'DEFAULT'),
		type: buildTypeName(ctx, childOf(node, 'Typename')),
		accessMethod: wordOf(ctx.source, childOf(node, 'name')),
		family: family.children.length === 0 ? null : buildQualifiedName(ctx, childOf(family, 'any_name')),
		items: buildOperatorClassItems(ctx, childOf(node, 'opclass_item_list')),
	});
}

function buildOperatorClassItems(ctx: BuildContext, node: CstNode): OperatorClassItem[] {
	return childrenOfKind(node, 'opclass_item').map((item) => buildOperatorClassItem(ctx, item));
}

function buildOperatorClassItem(ctx: BuildContext, node: CstNode): OperatorClassItem {
	const number = () => integerOf(ctx.source, childOf(node, 'Iconst'));
	switch (productionOf(ctx, node)) {
		case 'OPERATOR Iconst any_operator opclass_purpose':
			return createNode<OperatorClassOperator>(node, {
				kind: 'operatorClassOperator',
				number: number(),
				operator: buildOperatorName(ctx, childOf(node, 'any_operator')),
				operandTypes: null,
				orderFamily: buildOrderFamily(ctx, childOf(node, 'opclass_purpose')),
			});
		case 'OPERATOR Iconst operator_with_argtypes opclass_purpose': {
			const signature = childOf(node, 'operator_with_argtypes');
			const operands = buildOperatorArgumentTypes(ctx, childOf(signature, 'oper_argtypes'));
			return createNode<OperatorClassOperator>(node, {
				kind: 'operatorClassOperator',
				number: number(),
				operator: buildOperatorName(ctx, childOf(signature, 'any_operator')),
				operandTypes: [operands.leftType, operands.rightType],
				orderFamily: buildOrderFamily(ctx, childOf(node, 'opclass_purpose')),
			});
		}
		case 'FUNCTION Iconst function_with_argtypes':
		case 'FUNCTION Iconst ( type_list ) function_with_argtypes': {
			const types = findChild(node, 'type_list');
			return createNode<OperatorClassFunction>(node, {
				kind: 'operatorClassFunction',
				number: number(),
				operandTypes: types === null ? [] : buildTypeList(ctx, types),
				function: buildFunctionSignature(ctx, childOf(node, 'function_with_argtypes')),
			});
		}
		case 'STORAGE Typename':
			return createNode<OperatorClassStorage>(node, { kind: 'operatorClassStorage', type: buildTypeName(ctx, childOf(node, 'Typename')) });
	}
	throw unexpectedNode(node);
}

/** The family of `FOR ORDER BY family`. `FOR SEARCH` and an empty clause give null. */
function buildOrderFamily(ctx: BuildContext, node: CstNode): OperatorClassOperator['orderFamily'] {
	const name = findChild(node, 'any_name');
	return name === null ? null : buildQualifiedName(ctx, name);
}

/** Builds a type_list. */
export function buildTypeList(ctx: BuildContext, node: CstNode): TypeName[] {
	return childrenOfKind(node, 'Typename').map((item) => buildTypeName(ctx, item));
}

/** Builds a CreateOpFamilyStmt. */
export function buildCreateOperatorFamily(ctx: BuildContext, node: CstNode): CreateOperatorFamily {
	return createNode<CreateOperatorFamily>(node, { kind: 'createOperatorFamily', operatorFamily: buildStatementOperatorClass(ctx, node) });
}

/** Builds an AlterOpFamilyStmt: `ADD items` or `DROP items`. */
export function buildAlterOperatorFamily(ctx: BuildContext, node: CstNode): AlterOperatorFamilyAdd | AlterOperatorFamilyDrop {
	const operatorFamily = buildStatementOperatorClass(ctx, node);
	const dropList = findChild(node, 'opclass_drop_list');
	if (dropList === null) {
		return createNode<AlterOperatorFamilyAdd>(node, { kind: 'alterOperatorFamilyAdd', operatorFamily, items: buildOperatorClassItems(ctx, childOf(node, 'opclass_item_list')) });
	}
	const items = childrenOfKind(dropList, 'opclass_drop').map((item) =>
		createNode<OperatorFamilyDropItem>(item, {
			kind: 'operatorFamilyDropItem',
			itemType: hasToken(item, 'OPERATOR') ? 'operator' : 'function',
			number: integerOf(ctx.source, childOf(item, 'Iconst')),
			operandTypes: buildTypeList(ctx, childOf(item, 'type_list')),
		}),
	);
	return createNode<AlterOperatorFamilyDrop>(node, { kind: 'alterOperatorFamilyDrop', operatorFamily, items });
}

/** Builds a DropOpClassStmt or DropOpFamilyStmt. */
export function buildDropOperatorClass(ctx: BuildContext, node: CstNode): DropOperatorClass {
	return createNode<DropOperatorClass>(node, {
		kind: 'dropOperatorClass',
		isFamily: node.kind === 'DropOpFamilyStmt',
		hasIfExists: hasToken(node, 'IF_P'),
		operatorClass: buildStatementOperatorClass(ctx, node),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}
