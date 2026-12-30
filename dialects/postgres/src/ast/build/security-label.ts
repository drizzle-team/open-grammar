import { childOf, createNode, findChild, productionOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, wordOf } from '../cst.ts';
import type { SecurityLabel, SecurityLabelObject } from '../types/access.ts';
import type { ObjectType } from '../types/utility.ts';
import { buildObjectTypeAnyName, buildObjectTypeName } from './object-types.ts';
import { buildAggregateSignature, buildFunctionSignature } from './signatures.ts';
import { buildTypeName } from './type-names.ts';
import { buildLargeObjectReference, buildObjectName } from './utility-objects.ts';

const routineTypes: Record<string, ObjectType> = { FUNCTION: 'function', PROCEDURE: 'procedure', ROUTINE: 'routine' };

/** The object type and the object of a SecLabelStmt. */
function buildLabeledObject(
	ctx: BuildContext,
	node: CstNodes['SecLabelStmt'],
): { objectType: ObjectType; object: SecurityLabelObject } {
	const production = productionOf(ctx, node);
	const keyword = production.split(' ')[4];
	if (keyword === 'object_type_any_name') {
		return {
			objectType: buildObjectTypeAnyName(ctx, childOf(node, 'object_type_any_name')),
			object: buildObjectName(ctx, childOf(node, 'any_name')),
		};
	}
	if (keyword === 'object_type_name') {
		return {
			objectType: buildObjectTypeName(ctx, childOf(node, 'object_type_name')),
			object: buildObjectName(ctx, childOf(node, 'name')),
		};
	}
	switch (keyword) {
		case 'COLUMN':
			return { objectType: 'column', object: buildObjectName(ctx, childOf(node, 'any_name')) };
		case 'TYPE_P':
			return { objectType: 'type', object: buildTypeName(ctx, childOf(node, 'Typename')) };
		case 'DOMAIN_P':
			return { objectType: 'domain', object: buildTypeName(ctx, childOf(node, 'Typename')) };
		case 'AGGREGATE':
			return {
				objectType: 'aggregate',
				object: buildAggregateSignature(ctx, childOf(node, 'aggregate_with_argtypes')),
			};
		case 'LARGE_P':
			return { objectType: 'largeObject', object: buildLargeObjectReference(ctx, childOf(node, 'NumericOnly')) };
	}
	const routineType = routineTypes[keyword];
	if (routineType === undefined) throw unexpectedNode(node);
	return { objectType: routineType, object: buildFunctionSignature(ctx, childOf(node, 'function_with_argtypes')) };
}

/** Builds a SecLabelStmt. `IS NULL` gives the label null, which removes the label. */
export function buildSecurityLabel(ctx: BuildContext, node: CstNodes['SecLabelStmt']): SecurityLabel {
	const provider = findChild(childOf(node, 'opt_provider'), 'NonReservedWord_or_Sconst');
	const label = findChild(childOf(node, 'security_label'), 'Sconst');
	return createNode<SecurityLabel>(node, {
		kind: 'securityLabel',
		provider: provider === null ? null : wordOf(ctx.source, provider),
		...buildLabeledObject(ctx, node),
		label: label === null ? null : wordOf(ctx.source, label),
	});
}
