import {
	childOf,
	createNode,
	createNodeAt,
	findChild,
	hasToken,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type {
	CastReference,
	Comment,
	DomainConstraintReference,
	ObjectReference,
	ObjectType,
	TransformReference,
} from '../types/utility.ts';
import { buildQualifiedName } from './names.ts';
import { buildObjectTypeAnyName, buildObjectTypeName, buildObjectTypeOnName } from './object-types.ts';
import { buildAggregateSignature, buildFunctionSignature, buildOperatorSignature } from './signatures.ts';
import { buildTypeName } from './type-names.ts';
import {
	buildLargeObjectReference,
	buildObjectMember,
	buildObjectName,
	buildOperatorClassReference,
} from './utility-objects.ts';

/** Builds a CommentStmt: `COMMENT ON type object IS 'text' | NULL`. */
export function buildComment(ctx: BuildContext, node: CstNodes['CommentStmt']): Comment {
	const { objectType, object } = buildCommentTarget(ctx, node);
	const text = childOf(node, 'comment_text');
	const value = findChild(text, 'Sconst');
	return createNode<Comment>(node, {
		kind: 'comment',
		objectType,
		object,
		comment: value === null ? null : wordOf(ctx.source, value),
	});
}

function buildCommentTarget(
	ctx: BuildContext,
	node: CstNodes['CommentStmt'],
): { objectType: ObjectType; object: ObjectReference } {
	const anyNameType = findChild(node, 'object_type_any_name');
	if (anyNameType !== null) {
		return {
			objectType: buildObjectTypeAnyName(ctx, anyNameType),
			object: buildObjectName(ctx, childOf(node, 'any_name')),
		};
	}
	const nameType = findChild(node, 'object_type_name');
	if (nameType !== null) {
		return { objectType: buildObjectTypeName(ctx, nameType), object: buildObjectName(ctx, childOf(node, 'name')) };
	}
	const memberType = findChild(node, 'object_type_name_on_any_name');
	if (memberType !== null) {
		return {
			objectType: buildObjectTypeOnName(ctx, memberType),
			object: buildObjectMember(ctx, childOf(node, 'name'), childOf(node, 'any_name')),
		};
	}
	const keyword = node.children[2];
	if (keyword.type !== 'token') throw unexpectedNode(node);
	switch (keyword.kind) {
		case 'COLUMN':
			return { objectType: 'column', object: buildObjectName(ctx, childOf(node, 'any_name')) };
		case 'TYPE_P':
		case 'DOMAIN_P':
			return {
				objectType: keyword.kind === 'TYPE_P' ? 'type' : 'domain',
				object: buildTypeName(ctx, childOf(node, 'Typename')),
			};
		case 'AGGREGATE':
			return {
				objectType: 'aggregate',
				object: buildAggregateSignature(ctx, childOf(node, 'aggregate_with_argtypes')),
			};
		case 'FUNCTION':
		case 'PROCEDURE':
		case 'ROUTINE':
			return {
				objectType: keyword.kind === 'FUNCTION' ? 'function' : keyword.kind === 'PROCEDURE' ? 'procedure' : 'routine',
				object: buildFunctionSignature(ctx, childOf(node, 'function_with_argtypes')),
			};
		case 'OPERATOR': {
			const signature = findChild(node, 'operator_with_argtypes');
			if (signature !== null) return { objectType: 'operator', object: buildOperatorSignature(ctx, signature) };
			return {
				objectType: hasToken(node, 'CLASS') ? 'operatorClass' : 'operatorFamily',
				object: buildOperatorClassReference(ctx, childOf(node, 'any_name'), childOf(node, 'name')),
			};
		}
		case 'CONSTRAINT': {
			const name = childOf(node, 'name');
			const parent = childOf(node, 'any_name');
			if (!hasToken(node, 'DOMAIN_P')) {
				return { objectType: 'tableConstraint', object: buildObjectMember(ctx, name, parent) };
			}
			const object = createNodeAt<DomainConstraintReference>(name, name.start, parent.end, {
				kind: 'domainConstraintReference',
				name: wordOf(ctx.source, name),
				domain: buildQualifiedName(ctx, parent),
			});
			return { objectType: 'domainConstraint', object };
		}
		case 'TRANSFORM': {
			const type = childOf(node, 'Typename');
			const language = childOf(node, 'name');
			const object = createNodeAt<TransformReference>(type, type.start, language.end, {
				kind: 'transformReference',
				type: buildTypeName(ctx, type),
				language: wordOf(ctx.source, language),
			});
			return { objectType: 'transform', object };
		}
		case 'LARGE_P':
			return { objectType: 'largeObject', object: buildLargeObjectReference(ctx, childOf(node, 'NumericOnly')) };
		case 'CAST': {
			const [source, target] = childrenOfKind(node, 'Typename');
			const object = createNodeAt<CastReference>(source, source.start, target.end, {
				kind: 'castReference',
				source: buildTypeName(ctx, source),
				target: buildTypeName(ctx, target),
			});
			return { objectType: 'cast', object };
		}
	}
	throw unexpectedNode(node);
}
