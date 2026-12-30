import { setOnce } from '../../../../../shared/ast/clauses.ts';
import { childOf, createNode, findChild, hasToken, tokenAt, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, integerOf, wordOf } from '../cst.ts';
import type { AlterRole, AlterRoleSetting, CreateRole, DropOwned, DropRole, ReassignOwned } from '../types/access.ts';
import type { NullLiteral } from '../types/expressions.ts';
import type { NodeBase } from '../types/node.ts';
import { buildStringLiteral } from './expressions.ts';
import { buildDropBehavior } from './object-types.ts';
import { buildRoleList, buildRoleName, buildRoleSpecification } from './roles.ts';
import { buildSetResetClause } from './settings.ts';

/** The fields of the role options that Postgres reads from an identifier. The word can have `no` before it. */
const identifierFields: Record<
	string,
	| 'isSuperuser'
	| 'canCreateDatabase'
	| 'canCreateRole'
	| 'canInherit'
	| 'canLogin'
	| 'canReplicate'
	| 'canBypassRowLevelSecurity'
> = {
	superuser: 'isSuperuser',
	createdb: 'canCreateDatabase',
	createrole: 'canCreateRole',
	inherit: 'canInherit',
	login: 'canLogin',
	replication: 'canReplicate',
	bypassrls: 'canBypassRowLevelSecurity',
};

type RoleOptions = Omit<CreateRole, keyof NodeBase | 'kind' | 'name'>;

/** Builds an OptRoleList or AlterOptRoleList. Postgres rejects each repeated option apart from `SYSID`, which it ignores. */
function buildRoleOptions(ctx: BuildContext, node: CstNodes['OptRoleList' | 'AlterOptRoleList'] | null): RoleOptions {
	const fields: { -readonly [Name in keyof RoleOptions]: RoleOptions[Name] | null } = {
		isSuperuser: null,
		canCreateDatabase: null,
		canCreateRole: null,
		canInherit: null,
		canLogin: null,
		canReplicate: null,
		canBypassRowLevelSecurity: null,
		password: null,
		connectionLimit: null,
		validUntil: null,
		members: null,
		adminMembers: null,
		memberOf: null,
		systemId: null,
	};
	for (const child of node?.children ?? []) {
		if (child.type !== 'node') throw unexpectedNode(child);
		const item = child.kind === 'CreateOptRoleElem' ? (findChild(child, 'AlterOptRoleElem') ?? child) : child;
		const first = tokenAt(item, 0);
		switch (first.kind) {
			case 'PASSWORD':
			case 'ENCRYPTED': {
				const password = findChild(item, 'Sconst');
				setOnce(
					fields,
					'password',
					password === null
						? createNode<NullLiteral>(tokenAt(item, 1), { kind: 'nullLiteral' })
						: buildStringLiteral(ctx, password),
					'PASSWORD',
				);
				break;
			}
			case 'INHERIT':
				setOnce(fields, 'canInherit', true, 'INHERIT');
				break;
			case 'CONNECTION': {
				const limit = childOf(item, 'SignedIconst');
				const value = integerOf(ctx.source, childOf(limit, 'Iconst'));
				setOnce(fields, 'connectionLimit', hasToken(limit, '-') ? -value : value, 'CONNECTION LIMIT');
				break;
			}
			case 'VALID':
				setOnce(fields, 'validUntil', wordOf(ctx.source, childOf(item, 'Sconst')), 'VALID UNTIL');
				break;
			case 'USER':
			case 'ROLE':
				setOnce(fields, 'members', buildRoleList(ctx, childOf(item, 'role_list')), 'ROLE');
				break;
			case 'ADMIN':
				setOnce(fields, 'adminMembers', buildRoleList(ctx, childOf(item, 'role_list')), 'ADMIN');
				break;
			case 'IN_P':
				setOnce(fields, 'memberOf', buildRoleList(ctx, childOf(item, 'role_list')), 'IN ROLE');
				break;
			case 'SYSID':
				fields.systemId ??= integerOf(ctx.source, childOf(item, 'Iconst'));
				break;
			case 'IDENT': {
				const word = wordOf(ctx.source, first);
				const name = word.replace(/^no/, '');
				const field = identifierFields[name];
				if (field === undefined) throw unexpectedNode(item);
				setOnce(fields, field, word === name, name.toUpperCase());
				break;
			}
			default:
				throw unexpectedNode(item);
		}
	}
	return {
		...fields,
		members: fields.members ?? [],
		adminMembers: fields.adminMembers ?? [],
		memberOf: fields.memberOf ?? [],
	};
}

/** Builds a CreateRoleStmt, CreateUserStmt or CreateGroupStmt. */
export function buildCreateRole(
	ctx: BuildContext,
	node: CstNodes['CreateUserStmt' | 'CreateRoleStmt' | 'CreateGroupStmt'],
): CreateRole {
	const options = buildRoleOptions(ctx, childOf(node, 'OptRoleList'));
	return createNode<CreateRole>(node, {
		kind: 'createRole',
		name: buildRoleName(ctx, childOf(node, 'RoleId')),
		...options,
		canLogin: options.canLogin ?? (node.kind === 'CreateUserStmt' ? true : null),
	});
}

/** Builds an AlterRoleStmt or AlterGroupStmt. */
export function buildAlterRole(ctx: BuildContext, node: CstNodes['AlterRoleStmt' | 'AlterGroupStmt']): AlterRole {
	const addDrop = findChild(node, 'add_drop');
	const options = buildRoleOptions(ctx, findChild(node, 'AlterOptRoleList'));
	return createNode<AlterRole>(node, {
		kind: 'alterRole',
		role: buildRoleSpecification(ctx, childOf(node, 'RoleSpec')),
		memberAction: addDrop !== null && hasToken(addDrop, 'DROP') ? 'remove' : 'add',
		...options,
		members: addDrop === null ? options.members : buildRoleList(ctx, childOf(node, 'role_list')),
	});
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
	return createNode<DropRole>(node, {
		kind: 'dropRole',
		hasIfExists: hasToken(node, 'IF_P'),
		roles: buildRoleList(ctx, childOf(node, 'role_list')),
	});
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
