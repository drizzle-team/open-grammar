import type { CstNodes } from '../../generated/cst.ts';
import { integerOf, wordOf, type BuildContext } from '../cst.ts';
import { childOf, createImpliedNode, createNode, findChild, hasToken, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type {
	AlterRole,
	AlterRoleSetting,
	CreateRole,
	DropOwned,
	DropRole,
	ReassignOwned,
	RoleConnectionLimit,
	RoleFlag,
	RoleMembership,
	RoleOption,
	RolePassword,
	RoleSystemId,
	RoleValidUntil,
} from '../types/access.ts';
import { buildDropBehavior } from './object-types.ts';
import { buildRoleList, buildRoleName, buildRoleSpecification } from './roles.ts';
import { buildSetResetClause } from './settings.ts';

/** The role options that Postgres reads from an identifier, with their flag and value. */
const identifierFlags: Record<string, [RoleFlag['flag'], boolean]> = {
	superuser: ['superuser', true],
	nosuperuser: ['superuser', false],
	createrole: ['createRole', true],
	nocreaterole: ['createRole', false],
	replication: ['replication', true],
	noreplication: ['replication', false],
	createdb: ['createDatabase', true],
	nocreatedb: ['createDatabase', false],
	login: ['login', true],
	nologin: ['login', false],
	bypassrls: ['bypassRowLevelSecurity', true],
	nobypassrls: ['bypassRowLevelSecurity', false],
	noinherit: ['inherit', false],
};

function buildMembership(ctx: BuildContext, node: CstNodes['CreateOptRoleElem' | 'AlterOptRoleElem'], relation: RoleMembership['relation']): RoleMembership {
	return createNode<RoleMembership>(node, { kind: 'roleMembership', relation, roles: buildRoleList(ctx, childOf(node, 'role_list')) });
}

/** Builds a CreateOptRoleElem or AlterOptRoleElem. */
function buildRoleOption(ctx: BuildContext, node: CstNodes['CreateOptRoleElem' | 'AlterOptRoleElem']): RoleOption {
	const first = node.children[0];
	if (first.type === 'node') {
		if (first.kind !== 'AlterOptRoleElem') throw unexpectedNode(node);
		return buildRoleOption(ctx, first);
	}
	switch (first.kind) {
		case 'PASSWORD':
		case 'ENCRYPTED': {
			const password = findChild(node, 'Sconst');
			return createNode<RolePassword>(node, { kind: 'rolePassword', password: password === null ? null : wordOf(ctx.source, password) });
		}
		case 'INHERIT':
			return createNode<RoleFlag>(node, { kind: 'roleFlag', flag: 'inherit', isEnabled: true });
		case 'CONNECTION': {
			const limit = childOf(node, 'SignedIconst');
			const value = integerOf(ctx.source, childOf(limit, 'Iconst'));
			return createNode<RoleConnectionLimit>(node, { kind: 'roleConnectionLimit', limit: hasToken(limit, '-') ? -value : value });
		}
		case 'VALID':
			return createNode<RoleValidUntil>(node, { kind: 'roleValidUntil', timestamp: wordOf(ctx.source, childOf(node, 'Sconst')) });
		case 'USER':
		case 'ROLE':
			return buildMembership(ctx, node, 'members');
		case 'ADMIN':
			return buildMembership(ctx, node, 'adminMembers');
		case 'IN_P':
			return buildMembership(ctx, node, 'memberOf');
		case 'SYSID':
			return createNode<RoleSystemId>(node, { kind: 'roleSystemId', id: integerOf(ctx.source, childOf(node, 'Iconst')) });
		case 'IDENT': {
			const flag = identifierFlags[wordOf(ctx.source, first)];
			if (flag === undefined) throw unexpectedNode(node);
			return createNode<RoleFlag>(node, { kind: 'roleFlag', flag: flag[0], isEnabled: flag[1] });
		}
	}
	throw unexpectedNode(node);
}

function buildRoleOptions(ctx: BuildContext, node: CstNodes['OptRoleList' | 'AlterOptRoleList']): RoleOption[] {
	return node.children.map((item) => {
		if (item.type !== 'node') throw unexpectedNode(node);
		return buildRoleOption(ctx, item);
	});
}

/** Builds a CreateRoleStmt, CreateUserStmt or CreateGroupStmt. */
export function buildCreateRole(ctx: BuildContext, node: CstNodes['CreateUserStmt' | 'CreateRoleStmt' | 'CreateGroupStmt']): CreateRole {
	const optionList = childOf(node, 'OptRoleList');
	const options = buildRoleOptions(ctx, optionList);
	const hasLoginFlag = options.some((option) => option.kind === 'roleFlag' && option.flag === 'login');
	if (node.kind === 'CreateUserStmt' && !hasLoginFlag) {
		options.unshift(createImpliedNode<RoleFlag>(childOf(node, 'RoleId'), { kind: 'roleFlag', flag: 'login', isEnabled: true }));
	}
	return createNode<CreateRole>(node, { kind: 'createRole', name: buildRoleName(ctx, childOf(node, 'RoleId')), options });
}

/** Builds an AlterRoleStmt or AlterGroupStmt. */
export function buildAlterRole(ctx: BuildContext, node: CstNodes['AlterRoleStmt' | 'AlterGroupStmt']): AlterRole {
	const role = buildRoleSpecification(ctx, childOf(node, 'RoleSpec'));
	const addDrop = findChild(node, 'add_drop');
	if (addDrop === null) {
		return createNode<AlterRole>(node, { kind: 'alterRole', role, memberAction: 'add', options: buildRoleOptions(ctx, childOf(node, 'AlterOptRoleList')) });
	}
	const list = childOf(node, 'role_list');
	// The members option of ALTER GROUP starts at its role list, as in Postgres.
	const members = createNode<RoleMembership>(list, { kind: 'roleMembership', relation: 'members', roles: buildRoleList(ctx, list) });
	return createNode<AlterRole>(node, { kind: 'alterRole', role, memberAction: hasToken(addDrop, 'DROP') ? 'remove' : 'add', options: [members] });
}

/** Builds an AlterRoleSetStmt. */
export function buildAlterRoleSetting(ctx: BuildContext, node: CstNodes['AlterRoleSetStmt']): AlterRoleSetting {
	const role = findChild(node, 'RoleSpec');
	const database = findChild(childOf(node, 'opt_in_database'), 'name');
	return createNode<AlterRoleSetting>(node, {
		kind: 'alterRoleSetting',
		role: role === null ? null : buildRoleSpecification(ctx, role),
		database: database === null ? null : wordOf(ctx.source, database),
		setting: buildSetResetClause(ctx, childOf(node, 'SetResetClause')),
	});
}

/** Builds a DropRoleStmt: DROP ROLE, DROP USER or DROP GROUP. */
export function buildDropRole(ctx: BuildContext, node: CstNodes['DropRoleStmt']): DropRole {
	return createNode<DropRole>(node, { kind: 'dropRole', hasIfExists: hasToken(node, 'IF_P'), roles: buildRoleList(ctx, childOf(node, 'role_list')) });
}

export function buildDropOwned(ctx: BuildContext, node: CstNodes['DropOwnedStmt']): DropOwned {
	return createNode<DropOwned>(node, {
		kind: 'dropOwned',
		roles: buildRoleList(ctx, childOf(node, 'role_list')),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}

export function buildReassignOwned(ctx: BuildContext, node: CstNodes['ReassignOwnedStmt']): ReassignOwned {
	return createNode<ReassignOwned>(node, {
		kind: 'reassignOwned',
		roles: buildRoleList(ctx, childOf(node, 'role_list')),
		newRole: buildRoleSpecification(ctx, childOf(node, 'RoleSpec')),
	});
}
