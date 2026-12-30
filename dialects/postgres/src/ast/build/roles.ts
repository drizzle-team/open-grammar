import { childOf, createNode, findChild, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type { RoleSpecification } from '../types/access.ts';

/** Builds a RoleSpec. The name `public` is the pseudo role PUBLIC, also when it is quoted, as in Postgres. */
export function buildRoleSpecification(ctx: BuildContext, node: CstNodes['RoleSpec']): RoleSpecification {
	const first = node.children[0];
	if (first.type === 'node') {
		const name = wordOf(ctx.source, first);
		if (name === 'public') {
			return createNode<RoleSpecification>(node, { kind: 'roleSpecification', roleType: 'public', name: null });
		}
		return createNode<RoleSpecification>(node, { kind: 'roleSpecification', roleType: 'name', name });
	}
	switch (first.kind) {
		case 'CURRENT_ROLE':
			return createNode<RoleSpecification>(node, { kind: 'roleSpecification', roleType: 'currentRole', name: null });
		case 'CURRENT_USER':
			return createNode<RoleSpecification>(node, { kind: 'roleSpecification', roleType: 'currentUser', name: null });
		case 'SESSION_USER':
			return createNode<RoleSpecification>(node, { kind: 'roleSpecification', roleType: 'sessionUser', name: null });
	}
	throw unexpectedNode(node);
}

/** Builds a role_list. */
export function buildRoleList(ctx: BuildContext, node: CstNodes['role_list']): RoleSpecification[] {
	return childrenOfKind(node, 'RoleSpec').map((item) => buildRoleSpecification(ctx, item));
}

/** Builds an auth_ident of a user mapping: a RoleSpec, or `USER`, which is CURRENT_USER. */
export function buildAuthorizationIdentifier(ctx: BuildContext, node: CstNodes['auth_ident']): RoleSpecification {
	const role = findChild(node, 'RoleSpec');
	if (role !== null) return buildRoleSpecification(ctx, role);
	return createNode<RoleSpecification>(node, { kind: 'roleSpecification', roleType: 'currentUser', name: null });
}

/** The role name of a RoleId. The grammar check rejects PUBLIC and the CURRENT_USER forms there. */
export function buildRoleName(ctx: BuildContext, node: CstNodes['RoleId']): string {
	return wordOf(ctx.source, childOf(node, 'RoleSpec'));
}
