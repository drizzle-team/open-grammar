import { childOf, createImpliedNode, createNode, findChild, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, wordOf } from '../cst.ts';
import type { AlterPolicy, CreatePolicy, RoleSpecification } from '../types/access.ts';
import type { Expression } from '../types/expressions.ts';
import { buildOptionalExpression } from './expressions.ts';
import { buildQualifiedName } from './names.ts';
import { buildRoleList } from './roles.ts';

const commands: Record<string, CreatePolicy['command']> = {
	ALL: 'all',
	SELECT: 'select',
	INSERT: 'insert',
	UPDATE: 'update',
	DELETE_P: 'delete',
};

function buildCommand(node: CstNodes['RowSecurityDefaultForCmd']): CreatePolicy['command'] {
	const command = findChild(node, 'row_security_cmd');
	if (command === null) return 'all';
	const token = command.children[0];
	const value = token.type === 'token' ? commands[token.kind] : undefined;
	if (value === undefined) throw unexpectedNode(command);
	return value;
}

function buildPolicyExpression(
	ctx: BuildContext,
	node: CstNodes['RowSecurityOptionalExpr' | 'RowSecurityOptionalWithCheck'],
): Expression | null {
	return buildOptionalExpression(ctx, findChild(node, 'a_expr'));
}

/** Builds a CreatePolicyStmt. A missing `TO` gives an implied PUBLIC, as in Postgres. */
export function buildCreatePolicy(ctx: BuildContext, node: CstNodes['CreatePolicyStmt']): CreatePolicy {
	const permissive = childOf(node, 'RowSecurityDefaultPermissive');
	const toRole = childOf(node, 'RowSecurityDefaultToRole');
	const roles = findChild(toRole, 'role_list');
	return createNode<CreatePolicy>(node, {
		kind: 'createPolicy',
		name: wordOf(ctx.source, childOf(node, 'name')),
		table: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		// The grammar check accepts only `permissive` and `restrictive` after AS.
		isPermissive: permissive.children.length === 0 || wordOf(ctx.source, permissive.children[1]) === 'permissive',
		command: buildCommand(childOf(node, 'RowSecurityDefaultForCmd')),
		roles: roles === null
			? [createImpliedNode<RoleSpecification>(toRole, { kind: 'roleSpecification', roleType: 'public', name: null })]
			: buildRoleList(ctx, roles),
		using: buildPolicyExpression(ctx, childOf(node, 'RowSecurityOptionalExpr')),
		withCheck: buildPolicyExpression(ctx, childOf(node, 'RowSecurityOptionalWithCheck')),
	});
}

/** Builds an AlterPolicyStmt. */
export function buildAlterPolicy(ctx: BuildContext, node: CstNodes['AlterPolicyStmt']): AlterPolicy {
	const roles = findChild(childOf(node, 'RowSecurityOptionalToRole'), 'role_list');
	return createNode<AlterPolicy>(node, {
		kind: 'alterPolicy',
		name: wordOf(ctx.source, childOf(node, 'name')),
		table: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		roles: roles === null ? [] : buildRoleList(ctx, roles),
		using: buildPolicyExpression(ctx, childOf(node, 'RowSecurityOptionalExpr')),
		withCheck: buildPolicyExpression(ctx, childOf(node, 'RowSecurityOptionalWithCheck')),
	});
}
