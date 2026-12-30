import { childOf, createNode, findChild, hasToken, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind } from '../cst.ts';
import type { Drop, ObjectReference, ObjectType } from '../types/utility.ts';
import {
	buildDropBehavior,
	buildObjectTypeAnyName,
	buildObjectTypeName,
	buildObjectTypeOnName,
} from './object-types.ts';
import { buildTypeName } from './type-names.ts';
import { buildObjectMember, buildObjectName } from './utility-objects.ts';

/** Builds a DropStmt. */
export function buildDrop(ctx: BuildContext, node: CstNodes['DropStmt']): Drop {
	let objectType: ObjectType;
	let objects: ObjectReference[];
	const anyNameType = findChild(node, 'object_type_any_name');
	const nameType = findChild(node, 'drop_type_name');
	const memberType = findChild(node, 'object_type_name_on_any_name');
	if (memberType !== null) {
		objectType = buildObjectTypeOnName(ctx, memberType);
		objects = [buildObjectMember(ctx, childOf(node, 'name'), childOf(node, 'any_name'))];
	} else if (nameType !== null) {
		objectType = buildObjectTypeName(ctx, nameType);
		objects = childrenOfKind(childOf(node, 'name_list'), 'name').map((item) => buildObjectName(ctx, item));
	} else {
		const typeList = findChild(node, 'type_name_list');
		if (typeList !== null) {
			objectType = hasToken(node, 'DOMAIN_P') ? 'domain' : 'type';
			objects = childrenOfKind(typeList, 'Typename').map((item) => buildTypeName(ctx, item));
		} else {
			if (anyNameType === null && !hasToken(node, 'INDEX')) throw unexpectedNode(node);
			objectType = anyNameType === null ? 'index' : buildObjectTypeAnyName(ctx, anyNameType);
			objects = childrenOfKind(childOf(node, 'any_name_list'), 'any_name').map((item) => buildObjectName(ctx, item));
		}
	}
	return createNode<Drop>(node, {
		kind: 'drop',
		objectType,
		objects,
		hasIfExists: hasToken(node, 'IF_P'),
		isConcurrent: hasToken(node, 'CONCURRENTLY'),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}
