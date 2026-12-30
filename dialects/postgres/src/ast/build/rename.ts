import {
	childOf,
	createNode,
	createNodeAt,
	findChild,
	hasToken,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstElement, CstNode } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, wordOf } from '../cst.ts';
import type {
	AlterObjectDepends,
	AlterObjectSchema,
	AlterOwner,
	DomainConstraintReference,
	ObjectReference,
	ObjectType,
	Rename,
} from '../types/utility.ts';
import { buildQualifiedName } from './names.ts';
import { buildDropBehavior } from './object-types.ts';
import { buildRoleSpecification } from './roles.ts';
import { buildAlterTarget, buildObjectMember } from './utility-objects.ts';

/** The children before the first child that starts the action, such as the token RENAME. */
function splitAt(
	node: CstNodes['RenameStmt' | 'AlterOwnerStmt' | 'AlterObjectSchemaStmt' | 'AlterObjectDependsStmt'],
	isAction: (child: CstElement) => boolean,
): { target: CstElement[]; action: CstElement[] } {
	const index = node.children.findIndex(isAction);
	if (index < 0) throw unexpectedNode(node);
	return { target: node.children.slice(0, index), action: node.children.slice(index) };
}

/** The last child node of one of the kinds, such as the new name at the end of a RENAME. */
function lastNodeOf(
	node: CstNodes['RenameStmt' | 'AlterObjectSchemaStmt' | 'AlterObjectDependsStmt'],
	...kinds: string[]
): CstNode {
	for (let index = node.children.length - 1; index >= 0; index--) {
		const child = node.children[index];
		if (child.type === 'node' && kinds.includes(child.kind)) return child;
	}
	throw unexpectedNode(node);
}

const isToken = (kind: string) => (child: CstElement) => child.type === 'token' && child.kind === kind;

/** Builds a RenameStmt. */
export function buildRename(ctx: BuildContext, node: CstNodes['RenameStmt']): Rename {
	const { target, action } = splitAt(node, isToken('RENAME'));
	const alter = buildAlterTarget(ctx, node, target);
	const newName = wordOf(ctx.source, lastNodeOf(node, 'name', 'RoleId'));
	let objectType = alter.objectType;
	let relationType: ObjectType | null = null;
	let object: ObjectReference = alter.object;
	const actionNodes = action.filter((child): child is CstNode => child.type === 'node');
	const oldName = actionNodes.find((child): child is CstNodes['name'] => child.kind === 'name');
	const isMember = actionNodes.length > 1 && oldName !== undefined;
	if (isMember) {
		// A form with an old name of a member has the relation or the domain of the member as its object.
		const relation = alter.nodes[0] as CstNodes['relation_expr' | 'any_name' | 'qualified_name'];
		if (hasToken(node, 'ATTRIBUTE')) {
			objectType = 'attribute';
			relationType = alter.objectType;
			object = buildObjectMember(ctx, oldName, relation);
		} else if (hasToken(node, 'CONSTRAINT')) {
			objectType = alter.objectType === 'domain' ? 'domainConstraint' : 'tableConstraint';
			object = alter.objectType === 'domain'
				? buildDomainConstraint(ctx, oldName, relation as CstNodes['any_name'])
				: buildObjectMember(ctx, oldName, relation);
		} else {
			objectType = 'column';
			relationType = alter.objectType;
			object = buildObjectMember(ctx, oldName, relation);
		}
	}
	const behavior = findChild(node, 'opt_drop_behavior');
	return createNode<Rename>(node, {
		kind: 'rename',
		objectType,
		relationType,
		object,
		newName,
		hasIfExists: alter.hasIfExists,
		behavior: behavior === null ? 'restrict' : buildDropBehavior(ctx, behavior),
	});
}

function buildDomainConstraint(
	ctx: BuildContext,
	name: CstNodes['name'],
	domain: CstNodes['any_name'],
): DomainConstraintReference {
	return createNodeAt<DomainConstraintReference>(name, domain.start, name.end, {
		kind: 'domainConstraintReference',
		name: wordOf(ctx.source, name),
		domain: buildQualifiedName(ctx, domain),
	});
}

/** Builds an AlterObjectSchemaStmt: `ALTER type object SET SCHEMA schema`. */
export function buildAlterObjectSchema(ctx: BuildContext, node: CstNodes['AlterObjectSchemaStmt']): AlterObjectSchema {
	const alter = buildAlterTarget(ctx, node, splitAt(node, isToken('SET')).target);
	return createNode<AlterObjectSchema>(node, {
		kind: 'alterObjectSchema',
		objectType: alter.objectType,
		object: alter.object,
		newSchema: wordOf(ctx.source, lastNodeOf(node, 'name')),
		hasIfExists: alter.hasIfExists,
	});
}

/** Builds an AlterOwnerStmt: `ALTER type object OWNER TO role`. */
export function buildAlterOwner(ctx: BuildContext, node: CstNodes['AlterOwnerStmt']): AlterOwner {
	const alter = buildAlterTarget(ctx, node, splitAt(node, isToken('OWNER')).target);
	if (alter.hasIfExists) throw unexpectedNode(node);
	return createNode<AlterOwner>(node, {
		kind: 'alterOwner',
		objectType: alter.objectType,
		object: alter.object,
		newOwner: buildRoleSpecification(ctx, childOf(node, 'RoleSpec')),
	});
}

/** Builds an AlterObjectDependsStmt: `ALTER type object [NO] DEPENDS ON EXTENSION name`. */
export function buildAlterObjectDepends(
	ctx: BuildContext,
	node: CstNodes['AlterObjectDependsStmt'],
): AlterObjectDepends {
	const { target } = splitAt(node, (child) => child.type === 'node' && child.kind === 'opt_no');
	const alter = buildAlterTarget(ctx, node, target);
	if (alter.hasIfExists) throw unexpectedNode(node);
	return createNode<AlterObjectDepends>(node, {
		kind: 'alterObjectDepends',
		objectType: alter.objectType,
		object: alter.object,
		extension: wordOf(ctx.source, lastNodeOf(node, 'name')),
		removesDependency: hasToken(childOf(node, 'opt_no'), 'NO'),
	});
}
