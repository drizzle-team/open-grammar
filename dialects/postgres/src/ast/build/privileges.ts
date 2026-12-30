import { setOnce } from '../../../../../shared/ast/clauses.ts';
import {
	childOf,
	createNode,
	findChild,
	hasToken,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { ProductionText } from '../../../../../shared/ast/typed-cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type {
	AlterDefaultPrivileges,
	DefaultPrivilegesTarget,
	Grant,
	GrantAllInSchemas,
	GrantLargeObjects,
	GrantObjects,
	GrantObjectType,
	GrantRole,
	GrantRoutines,
	GrantTarget,
	Privilege,
	Revoke,
	RevokeRole,
	RoleGrantOption,
	RoleSpecification,
} from '../types/access.ts';
import type { QualifiedName } from '../types/node.ts';
import { buildNameList, buildQualifiedNameList } from './names.ts';
import { buildDropBehavior } from './object-types.ts';
import { buildNumericOnly } from './options.ts';
import { buildRoleList, buildRoleSpecification } from './roles.ts';
import { buildFunctionSignatureList } from './signatures.ts';

/** Builds a `privileges` rule. `ALL` and `ALL PRIVILEGES` give one privilege with the name null. */
export function buildPrivileges(ctx: BuildContext, node: CstNodes['privileges']): Privilege[] {
	const list = findChild(node, 'privilege_list');
	if (list !== null) return buildPrivilegeList(ctx, list);
	const columns = findChild(node, 'columnList');
	return [
		createNode<Privilege>(node, {
			kind: 'privilege',
			name: null,
			columns: columns === null ? [] : buildNameList(ctx, columns),
		}),
	];
}

/** Builds a privilege_list, also as the granted roles of a role grant. */
export function buildPrivilegeList(ctx: BuildContext, node: CstNodes['privilege_list']): Privilege[] {
	return childrenOfKind(node, 'privilege').map((item) => {
		const first = item.children[0];
		let name: string;
		if (first.type === 'node') name = wordOf(ctx.source, first);
		else if (first.kind === 'ALTER') name = 'alter system';
		else name = first.kind.toLowerCase();
		const columns = findChild(item, 'opt_column_list');
		const list = columns === null ? null : findChild(columns, 'columnList');
		return createNode<Privilege>(item, {
			kind: 'privilege',
			name,
			columns: list === null ? [] : buildNameList(ctx, list),
		});
	});
}

const objectTypes: Partial<Record<ProductionText<CstNodes['privilege_target']>, GrantObjectType>> = {
	qualified_name_list: 'table',
	'TABLE qualified_name_list': 'table',
	'SEQUENCE qualified_name_list': 'sequence',
	'FOREIGN DATA_P WRAPPER name_list': 'foreignDataWrapper',
	'FOREIGN SERVER name_list': 'foreignServer',
	'DATABASE name_list': 'database',
	'DOMAIN_P any_name_list': 'domain',
	'LANGUAGE name_list': 'language',
	'PARAMETER parameter_name_list': 'parameter',
	'SCHEMA name_list': 'schema',
	'TABLESPACE name_list': 'tablespace',
	'TYPE_P any_name_list': 'type',
};

const routineTypes: Record<string, GrantRoutines['routineType']> = {
	FUNCTION: 'function',
	PROCEDURE: 'procedure',
	ROUTINE: 'routine',
};

const schemaObjectTypes: Record<string, GrantAllInSchemas['objectType']> = {
	TABLES: 'table',
	SEQUENCES: 'sequence',
	FUNCTIONS: 'function',
	PROCEDURES: 'procedure',
	ROUTINES: 'routine',
};

/** Builds a privilege_target. A target without an object type is `table`, as `TABLE` adds nothing. */
export function buildGrantTarget(ctx: BuildContext, node: CstNodes['privilege_target']): GrantTarget {
	const production = productionOf(ctx, node);
	const objectType = objectTypes[production];
	if (objectType !== undefined) {
		return createNode<GrantObjects>(node, { kind: 'grantObjects', objectType, names: buildTargetNames(ctx, node) });
	}
	const first = node.children[0];
	if (first.type !== 'token') throw unexpectedNode(node);
	const routineType = routineTypes[first.kind];
	if (routineType !== undefined) {
		return createNode<GrantRoutines>(node, {
			kind: 'grantRoutines',
			routineType,
			routines: buildFunctionSignatureList(ctx, childOf(node, 'function_with_argtypes_list')),
		});
	}
	if (first.kind === 'LARGE_P') {
		return createNode<GrantLargeObjects>(node, {
			kind: 'grantLargeObjects',
			ids: childrenOfKind(childOf(node, 'NumericOnly_list'), 'NumericOnly').map((item) => buildNumericOnly(ctx, item)),
		});
	}
	const second = node.children[1];
	if (first.kind === 'ALL' && second?.type === 'token' && schemaObjectTypes[second.kind] !== undefined) {
		return createNode<GrantAllInSchemas>(node, {
			kind: 'grantAllInSchemas',
			objectType: schemaObjectTypes[second.kind],
			schemas: buildNameList(ctx, childOf(node, 'name_list')),
		});
	}
	throw unexpectedNode(node);
}

function buildTargetNames(ctx: BuildContext, node: CstNodes['privilege_target']): QualifiedName[] {
	const qualified = findChild(node, 'qualified_name_list') ?? findChild(node, 'any_name_list');
	if (qualified !== null) return buildQualifiedNameList(ctx, qualified);
	const parameters = findChild(node, 'parameter_name_list');
	if (parameters !== null) {
		return childrenOfKind(parameters, 'parameter_name').map((item) =>
			childrenOfKind(item, 'ColId').map((part) => wordOf(ctx.source, part))
		);
	}
	return buildNameList(ctx, childOf(node, 'name_list')).map((name) => [name]);
}

const defaultObjectTypes: Record<string, DefaultPrivilegesTarget['objectType']> = {
	TABLES: 'table',
	FUNCTIONS: 'function',
	ROUTINES: 'function',
	SEQUENCES: 'sequence',
	TYPES_P: 'type',
	SCHEMAS: 'schema',
	LARGE_P: 'largeObject',
};

/** Builds a defacl_privilege_target. `ROUTINES` is `function`, as in Postgres. */
function buildDefaultPrivilegesTarget(node: CstNodes['defacl_privilege_target']): DefaultPrivilegesTarget {
	const first = node.children[0];
	const objectType = first.type === 'token' ? defaultObjectTypes[first.kind] : undefined;
	if (objectType === undefined) throw unexpectedNode(node);
	return createNode<DefaultPrivilegesTarget>(node, { kind: 'defaultPrivilegesTarget', objectType });
}

/** Builds a grantee_list. `GROUP` before a role adds nothing. */
export function buildGranteeList(ctx: BuildContext, node: CstNodes['grantee_list']): RoleSpecification[] {
	return childrenOfKind(node, 'grantee').map((item) => buildRoleSpecification(ctx, childOf(item, 'RoleSpec')));
}

/** Builds an opt_granted_by. An empty clause gives null. */
export function buildGrantedBy(ctx: BuildContext, node: CstNodes['opt_granted_by']): RoleSpecification | null {
	const role = findChild(node, 'RoleSpec');
	return role === null ? null : buildRoleSpecification(ctx, role);
}

function buildTarget(ctx: BuildContext, node: CstNodes['GrantStmt' | 'RevokeStmt' | 'DefACLAction']): GrantTarget {
	const target = findChild(node, 'privilege_target');
	return target === null
		? buildDefaultPrivilegesTarget(childOf(node, 'defacl_privilege_target'))
		: buildGrantTarget(ctx, target);
}

/** Builds a GrantStmt, or the GRANT form of DefACLAction. */
export function buildGrant(ctx: BuildContext, node: CstNodes['GrantStmt' | 'DefACLAction']): Grant {
	const grantedBy = findChild(node, 'opt_granted_by');
	return createNode<Grant>(node, {
		kind: 'grant',
		privileges: buildPrivileges(ctx, childOf(node, 'privileges')),
		target: buildTarget(ctx, node),
		grantees: buildGranteeList(ctx, childOf(node, 'grantee_list')),
		hasGrantOption: hasToken(childOf(node, 'opt_grant_grant_option'), 'GRANT'),
		grantedBy: grantedBy === null ? null : buildGrantedBy(ctx, grantedBy),
	});
}

/** Builds a RevokeStmt, or a REVOKE form of DefACLAction. */
export function buildRevoke(ctx: BuildContext, node: CstNodes['RevokeStmt' | 'DefACLAction']): Revoke {
	const grantedBy = findChild(node, 'opt_granted_by');
	return createNode<Revoke>(node, {
		kind: 'revoke',
		isGrantOptionFor: hasToken(node, 'OPTION'),
		privileges: buildPrivileges(ctx, childOf(node, 'privileges')),
		target: buildTarget(ctx, node),
		grantees: buildGranteeList(ctx, childOf(node, 'grantee_list')),
		grantedBy: grantedBy === null ? null : buildGrantedBy(ctx, grantedBy),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}

/** Builds a GrantRoleStmt. `ADMIN OPTION` is `ADMIN TRUE`. */
export function buildGrantRole(ctx: BuildContext, node: CstNodes['GrantRoleStmt']): GrantRole {
	const options = findChild(node, 'grant_role_opt_list');
	return createNode<GrantRole>(node, {
		kind: 'grantRole',
		roles: buildPrivilegeList(ctx, childOf(node, 'privilege_list')),
		grantees: buildRoleList(ctx, childOf(node, 'role_list')),
		options: options === null
			? []
			: childrenOfKind(options, 'grant_role_opt').map((item) =>
				createNode<RoleGrantOption>(item, {
					kind: 'roleGrantOption',
					name: wordOf(ctx.source, childOf(item, 'ColLabel')),
					isEnabled: !hasToken(childOf(item, 'grant_role_opt_value'), 'FALSE_P'),
				})
			),
		grantedBy: buildGrantedBy(ctx, childOf(node, 'opt_granted_by')),
	});
}

/** Builds a RevokeRoleStmt. `REVOKE x OPTION FOR` is the option `x` with `isEnabled: false`, as in Postgres. */
export function buildRevokeRole(ctx: BuildContext, node: CstNodes['RevokeRoleStmt']): RevokeRole {
	const option = findChild(node, 'ColId');
	return createNode<RevokeRole>(node, {
		kind: 'revokeRole',
		roles: buildPrivilegeList(ctx, childOf(node, 'privilege_list')),
		grantees: buildRoleList(ctx, childOf(node, 'role_list')),
		options: option === null
			? []
			: [
				createNode<RoleGrantOption>(option, {
					kind: 'roleGrantOption',
					name: wordOf(ctx.source, option),
					isEnabled: false,
				}),
			],
		grantedBy: buildGrantedBy(ctx, childOf(node, 'opt_granted_by')),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}

/** Builds an AlterDefaultPrivilegesStmt. `FOR USER` is `FOR ROLE`. */
export function buildAlterDefaultPrivileges(
	ctx: BuildContext,
	node: CstNodes['AlterDefaultPrivilegesStmt'],
): AlterDefaultPrivileges {
	const action = childOf(node, 'DefACLAction');
	const fields: { roles: RoleSpecification[] | null; schemas: string[] | null } = { roles: null, schemas: null };
	for (const item of childrenOfKind(childOf(node, 'DefACLOptionList'), 'DefACLOption')) {
		const schemas = findChild(item, 'name_list');
		if (schemas === null) setOnce(fields, 'roles', buildRoleList(ctx, childOf(item, 'role_list')), 'FOR ROLE');
		else setOnce(fields, 'schemas', buildNameList(ctx, schemas), 'IN SCHEMA');
	}
	return createNode<AlterDefaultPrivileges>(node, {
		kind: 'alterDefaultPrivileges',
		roles: fields.roles ?? [],
		schemas: fields.schemas ?? [],
		action: hasToken(action, 'REVOKE') ? buildRevoke(ctx, action) : buildGrant(ctx, action),
	});
}
