import type { CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { tokensOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { createNodeOf, createNodeOfAt, findNode, isNodePart, isTokenPart, nodeOf, nodePartsOf, partsOf, tokenPartsOf, wordsOf, type BuildContext } from '../cst.ts';
import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import type {
	AccountName,
	AccountOption,
	AuthenticationPart,
	CreateMaskingPolicy,
	CreateRole,
	CreateUser,
	DropAccount,
	Identification,
	Privilege,
	PrivilegeTarget,
	RenameUser,
	RoleSelection,
	SecurityStatement,
	SetDefaultRole,
	SetResourceGroup,
	SetRole,
	TlsRequirement,
	UserSpecification,
} from '../types/security.ts';
import type { Drop } from '../types/definitions.ts';
import { buildBinaryValue, buildExpression, buildUserVariable } from './expressions.ts';
import { buildStringConstant, nameListOf, nameOf, qualifiedNameOf, stringOf } from './names.ts';

/** The camelCase form of words such as `MAX_QUERIES_PER_HOUR` or `PASSWORD EXPIRE`. */
export function camelCaseOf(words: readonly string[]): string {
	return words
		.join('_')
		.toLowerCase()
		.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
}

/** An `account_name`: `user`, `user@host`, a lone `@` (the empty host) or CURRENT_USER. */
export function buildAccountName(ctx: BuildContext, node: CstNode): AccountName {
	const parts = partsOf(node);
	const first = parts[0];
	if (isTokenPart(first, 'CURRENT_USER')) return createNodeOf(node, { kind: 'accountName', user: null, host: null });
	const user = first.type === 'token' ? (first.kind === 'STRING_LITERAL' ? stringOf(ctx, first) : textOf(ctx.source, first)) : nameOf(ctx, first);
	const host = parts[1];
	if (isTokenPart(host, 'USER_VARIABLE')) return createNodeOf(node, { kind: 'accountName', user, host: buildUserVariable(ctx, host).name });
	if (isTokenPart(host, 'AT_SIGN')) return createNodeOf(node, { kind: 'accountName', user, host: '' });
	return createNodeOf(node, { kind: 'accountName', user, host: null });
}

/** The accounts of an `account_list`. */
export function buildAccountList(ctx: BuildContext, node: CstNode | null): AccountName[] {
	return node === null ? [] : nodePartsOf(node, 'account_name').map((item) => buildAccountName(ctx, item));
}

/** The DEFINER of `definer_clause`, or null. */
export function buildDefiner(ctx: BuildContext, node: CstNode | null): AccountName | null {
	return node === null ? null : buildAccountName(ctx, nodeOf(node, 'account_name'));
}

/** A `role_choice`, or the words DEFAULT, ALL and ALL EXCEPT with roles among the parts of a statement. */
function buildRoleSelection(ctx: BuildContext, node: CstNode): RoleSelection {
	const words = wordsOf(node);
	const roles = buildAccountList(ctx, findNode(node, 'account_list'));
	const selection = words.includes('EXCEPT') ? 'allExcept' : words.includes('ALL') ? 'all' : words.includes('DEFAULT') && roles.length === 0 ? 'default' : 'roles';
	return createNodeOf(node, { kind: 'roleSelection', selection, roles });
}

function buildIdentification(ctx: BuildContext, node: CstNode): Identification {
	const plugin = findNode(node, 'authentication_plugin');
	const password = findNode(node, 'password_value');
	const parts = partsOf(node);
	const asIndex = parts.findIndex((part) => isTokenPart(part, 'AS'));
	const hashPart = asIndex < 0 ? undefined : parts[asIndex + 1];
	let pluginName: string | null = null;
	if (plugin !== null) {
		const token = partsOf(plugin)[0];
		pluginName = isTokenPart(token, 'STRING_LITERAL') ? stringOf(ctx, token) : nameOf(ctx, token);
	}
	const passwordString = password === null ? null : findNode(password, 'string_constant');
	return createNodeOf(node, {
		kind: 'identification',
		plugin: pluginName,
		password: passwordString === null ? null : buildStringConstant(ctx, passwordString),
		isRandomPassword: password !== null && passwordString === null,
		hash: hashPart === undefined ? null : isNodePart(hashPart, 'string_constant') ? buildStringConstant(ctx, hashPart) : buildBinaryValue(ctx, hashPart, [hashPart]),
	});
}

function numberOf(ctx: BuildContext, token: CstToken): number {
	return Number(textOf(ctx.source, token));
}

function buildAuthenticationPart(ctx: BuildContext, node: CstNode): AuthenticationPart {
	const parts = partsOf(node);
	const first = parts[0];
	const identification = findNode(node, 'identification');
	if (isNodePart(first, 'identification')) return buildIdentification(ctx, first);
	if (first.type !== 'token') throw unexpectedNode(node);
	switch (first.kind) {
		case 'AND':
			return createNodeOf(node, { kind: 'additionalFactor', identification: buildIdentification(ctx, identification as CstNode) });
		case 'INITIAL':
			return createNodeOf(node, { kind: 'initialAuthentication', identification: buildIdentification(ctx, identification as CstNode) });
		case 'REPLACE':
			return createNodeOf(node, { kind: 'replacePassword', password: buildStringConstant(ctx, nodeOf(node, 'string_constant')) });
		case 'RETAIN':
			return createNodeOf(node, { kind: 'secondaryPassword', action: 'retainCurrent' });
		case 'DISCARD':
			return createNodeOf(node, { kind: 'secondaryPassword', action: 'discardOld' });
		case 'ADD':
		case 'MODIFY':
		case 'DROP':
			return createNodeOf(node, {
				kind: 'factorChange',
				action: first.kind === 'ADD' ? 'add' : first.kind === 'MODIFY' ? 'modify' : 'drop',
				factor: numberOf(ctx, parts[1] as CstToken),
				identification: identification === null ? null : buildIdentification(ctx, identification),
			});
		case 'NUM': {
			const words = wordsOf(node);
			const text = findNode(node, 'string_constant');
			return createNodeOf(node, {
				kind: 'factorRegistration',
				factor: numberOf(ctx, first),
				action: words.includes('INITIATE') ? 'initiate' : words.includes('FINISH') ? 'finish' : 'unregister',
				challengeResponse: text === null ? null : buildStringConstant(ctx, text),
			});
		}
	}
	throw unexpectedNode(node);
}

function buildUserSpecification(ctx: BuildContext, node: CstNode): UserSpecification {
	const list = findNode(node, 'authentication_list');
	return createNodeOf(node, {
		kind: 'userSpecification',
		account: buildAccountName(ctx, nodeOf(node, 'account_name')),
		authentication: list === null ? [] : nodePartsOf(list, 'authentication_part').map((part) => buildAuthenticationPart(ctx, part)),
	});
}

function buildTlsRequirement(ctx: BuildContext, node: CstNode | null): TlsRequirement | null {
	if (node === null) return null;
	const options = nodePartsOf(node, 'tls_option').map((option) =>
		createNodeOf(option, {
			kind: 'tlsOption',
			name: (tokenPartsOf(option)[0].kind.toLowerCase() as 'cipher' | 'issuer' | 'subject'),
			value: buildStringConstant(ctx, nodeOf(option, 'string_constant')),
		}),
	);
	const word = tokenPartsOf(node)[1]?.kind;
	const requirement = options.length > 0 ? 'options' : word === 'NONE' ? 'none' : word === 'SSL' ? 'ssl' : 'x509';
	return createNodeOf(node, { kind: 'tlsRequirement', requirement, options });
}

/** The value words of the account options, in lower case. */
const optionWords: ReadonlySet<string> = new Set(['DEFAULT', 'NEVER', 'OPTIONAL', 'UNBOUNDED', 'LOCK', 'UNLOCK']);

function buildPasswordOption(ctx: BuildContext, node: CstNode): AccountOption {
	const tokens = tokensOf(node);
	const words = tokens.map((token) => token.kind);
	const number = tokens.find((token) => token.kind === 'NUM');
	const word = words.find((item, index) => index > 0 && optionWords.has(item));
	let name: string;
	if (words[0] === 'PASSWORD') name = camelCaseOf(['PASSWORD', words[1] === 'REUSE' ? 'REUSE_INTERVAL' : words[1] === 'REQUIRE' ? 'REQUIRE_CURRENT' : words[1]]);
	else name = camelCaseOf([words[0]]);
	const value = number !== undefined ? numberOf(ctx, number) : word !== undefined ? word.toLowerCase() : null;
	return createNodeOf(node, { kind: 'accountOption', name, value });
}

/** The options of `account_options` in the written order, and the REQUIRE clause. */
function buildAccountOptions(ctx: BuildContext, node: CstNode | null): { tlsRequirement: TlsRequirement | null; options: AccountOption[] } {
	if (node === null) return { tlsRequirement: null, options: [] };
	const options: AccountOption[] = [];
	const resources = findNode(node, 'resource_clause');
	if (resources !== null) {
		const tokens = tokenPartsOf(resources);
		for (let index = 1; index + 1 < tokens.length; index += 2) {
			options.push(createNodeOfAt(resources, tokens[index].start, tokens[index + 1].end, { kind: 'accountOption', name: camelCaseOf([tokens[index].kind]), value: numberOf(ctx, tokens[index + 1]) }));
		}
	}
	const passwordOptions = findNode(node, 'password_options');
	if (passwordOptions !== null) for (const option of nodePartsOf(passwordOptions, 'password_option')) options.push(buildPasswordOption(ctx, option));
	const attribute = findNode(node, 'account_attribute');
	if (attribute !== null) {
		options.push(createNodeOf(attribute, { kind: 'accountOption', name: tokenPartsOf(attribute)[0].kind.toLowerCase(), value: buildStringConstant(ctx, nodeOf(attribute, 'string_constant')) }));
	}
	return { tlsRequirement: buildTlsRequirement(ctx, findNode(node, 'require_clause')), options };
}

function hasIfExistsOf(node: CstNode): boolean {
	return findNode(node, 'if_exists') !== null || findNode(node, 'if_exists_clause') !== null;
}

function hasIfNotExistsOf(node: CstNode): boolean {
	return findNode(node, 'if_not_exists') !== null || findNode(node, 'if_not_exists_clause') !== null;
}

export { hasIfExistsOf, hasIfNotExistsOf };

function buildCreateUser(ctx: BuildContext, node: CstNode): CreateUser {
	const { tlsRequirement, options } = buildAccountOptions(ctx, findNode(node, 'account_options'));
	return createNodeOf(node, {
		kind: 'createUser',
		hasIfNotExists: hasIfNotExistsOf(node),
		users: nodePartsOf(node, 'user_specification').map((item) => buildUserSpecification(ctx, item)),
		defaultRoles: buildAccountList(ctx, findNode(node, 'account_list')),
		tlsRequirement,
		options,
	});
}

function buildAlterUser(ctx: BuildContext, node: CstNode): SecurityStatement {
	const parts = partsOf(node);
	const hasIfExists = hasIfExistsOf(node);
	if (wordsOf(node).includes('ROLE')) {
		const account = nodeOf(node, 'account_name');
		const roles = findNode(node, 'account_list');
		const roleStart = parts.find((part) => isTokenPart(part, 'DEFAULT')) as CstToken;
		const roleEnd = (roles ?? (parts[parts.length - 1] as CstToken)).end;
		const selection = createNodeOfAt(node, roleStart.start, roleEnd, { kind: 'roleSelection', selection: roles === null ? 'all' : 'roles', roles: buildAccountList(ctx, roles) });
		return createNodeOf(node, { kind: 'alterUserDefaultRole', hasIfExists, account: buildAccountName(ctx, account), roles: selection });
	}
	const list = findNode(node, 'authentication_list');
	if (list !== null && findNode(node, 'user_specification') === null) {
		// `ALTER USER USER() ...` changes the account of the session.
		const user = parts.find((part) => isTokenPart(part, 'USER') && part !== parts[1]) as CstToken;
		const account = createNodeOf(user, { kind: 'accountName', user: null, host: null });
		const specification = createNodeOfAt(node, user.start, list.end, { kind: 'userSpecification', account, authentication: nodePartsOf(list, 'authentication_part').map((part) => buildAuthenticationPart(ctx, part)) });
		return createNodeOf(node, { kind: 'alterUser', hasIfExists, users: [specification], tlsRequirement: null, options: [] });
	}
	const { tlsRequirement, options } = buildAccountOptions(ctx, findNode(node, 'account_options'));
	return createNodeOf(node, { kind: 'alterUser', hasIfExists, users: nodePartsOf(node, 'user_specification').map((item) => buildUserSpecification(ctx, item)), tlsRequirement, options });
}

/** The words of a `privilege` in upper case. `ALL PRIVILEGES` is `ALL`. */
function privilegeNameOf(ctx: BuildContext, item: CstNode): string {
	const privilege = findNode(item, 'privilege');
	if (privilege === null) {
		const account = buildAccountName(ctx, nodeOf(item, 'account_name'));
		return (account.user ?? 'CURRENT_USER').toUpperCase();
	}
	const words = tokenPartsOf(privilege).map((token) => token.kind);
	return (words[0] === 'ALL' ? ['ALL'] : words).join(' ');
}

function buildPrivileges(ctx: BuildContext, node: CstNode): Privilege[] {
	return nodePartsOf(nodeOf(node, 'grant_item_list'), 'grant_item').map((item) => {
		const columns = findNode(item, 'name_list_in_parentheses');
		return createNodeOf(item, { kind: 'privilege', name: privilegeNameOf(ctx, item), columns: columns === null ? [] : nameListOf(ctx, columns) });
	});
}

function buildPrivilegeTarget(ctx: BuildContext, node: CstNode): PrivilegeTarget {
	const type = findNode(node, 'grant_object_type');
	const level = nodeOf(node, 'privilege_level');
	const parts = partsOf(level);
	const names = nodePartsOf(level, 'identifier').map((part) => nameOf(ctx, part));
	const stars = parts.filter((part) => isTokenPart(part, '*')).length;
	const objectType = type === null ? null : (tokenPartsOf(type)[0].kind.toLowerCase() as PrivilegeTarget['objectType']);
	if (stars === 2) return createNodeOf(node, { kind: 'privilegeTarget', objectType, level: 'global', database: null, name: null });
	if (stars === 1) return createNodeOf(node, { kind: 'privilegeTarget', objectType, level: 'database', database: names[0] ?? null, name: null });
	return createNodeOf(node, { kind: 'privilegeTarget', objectType, level: 'object', database: names.length === 2 ? names[0] : null, name: names[names.length - 1] });
}

function grantItemsAsRoles(ctx: BuildContext, node: CstNode): AccountName[] {
	return nodePartsOf(nodeOf(node, 'grant_item_list'), 'grant_item').map((item) => buildAccountName(ctx, nodeOf(item, 'account_name')));
}

function buildGrant(ctx: BuildContext, node: CstNode): SecurityStatement {
	const words = wordsOf(node);
	const grantees = buildAccountList(ctx, findNode(node, 'account_list'));
	const hasGrantOption = words.lastIndexOf('GRANT') > 0;
	if (words.includes('PROXY')) {
		return createNodeOf(node, { kind: 'grantProxy', account: buildAccountName(ctx, nodeOf(node, 'account_name')), grantees, hasGrantOption });
	}
	const target = findNode(node, 'grant_target');
	if (target === null) return createNodeOf(node, { kind: 'grantRoles', roles: grantItemsAsRoles(ctx, node), grantees, hasAdminOption: words.includes('ADMIN') });
	const grantAs = findNode(node, 'grant_as');
	const roleChoice = grantAs === null ? null : findNode(grantAs, 'role_choice');
	return createNodeOf(node, {
		kind: 'grantPrivileges',
		privileges: buildPrivileges(ctx, node),
		target: buildPrivilegeTarget(ctx, target),
		grantees,
		hasGrantOption,
		grantAs:
			grantAs === null
				? null
				: createNodeOf(grantAs, { kind: 'grantAs', account: buildAccountName(ctx, nodeOf(grantAs, 'account_name')), roles: roleChoice === null ? null : buildRoleSelection(ctx, roleChoice) }),
	});
}

function buildRevoke(ctx: BuildContext, node: CstNode): SecurityStatement {
	const words = wordsOf(node);
	const fields = { hasIfExists: hasIfExistsOf(node), accounts: buildAccountList(ctx, findNode(node, 'account_list')), isIgnoringUnknownUser: words.includes('UNKNOWN') };
	if (words.includes('PROXY')) return createNodeOf(node, { kind: 'revokeProxy', ...fields, account: buildAccountName(ctx, nodeOf(node, 'account_name')) });
	const target = findNode(node, 'grant_target');
	const items = nodePartsOf(nodeOf(node, 'grant_item_list'), 'grant_item');
	// `REVOKE ALL [PRIVILEGES], GRANT OPTION FROM accounts` revokes every privilege, so it has no target.
	if (target === null && items.every((item) => findNode(item, 'account_name') !== null)) return createNodeOf(node, { kind: 'revokeRoles', ...fields, roles: grantItemsAsRoles(ctx, node) });
	return createNodeOf(node, { kind: 'revokePrivileges', ...fields, privileges: buildPrivileges(ctx, node), target: target === null ? null : buildPrivilegeTarget(ctx, target) });
}

/** The statements that `security_statements` adds to `statement`, keyed by their production. */
export function buildSecurityStatement(ctx: BuildContext, node: CstNode): SecurityStatement | Drop | null {
	const parts = partsOf(node);
	const words = parts.filter((part): part is CstToken => part.type === 'token').map((token) => token.kind);
	if (words[0] === 'DROP' && (words[1] === 'USER' || words[1] === 'ROLE')) {
		const drop: DropAccount = createNodeOf(node, { kind: 'dropAccount', accountType: words[1] === 'USER' ? 'user' : 'role', hasIfExists: hasIfExistsOf(node), accounts: buildAccountList(ctx, findNode(node, 'account_list')) });
		return drop;
	}
	if (words[0] === 'CREATE' && words[1] === 'ROLE') {
		const create: CreateRole = createNodeOf(node, { kind: 'createRole', hasIfNotExists: hasIfNotExistsOf(node), roles: buildAccountList(ctx, findNode(node, 'account_list')) });
		return create;
	}
	if (words[0] === 'RENAME' && words[1] === 'USER') {
		const accounts = nodePartsOf(node, 'account_name');
		const renames = [];
		for (let index = 0; index + 1 < accounts.length; index += 2) {
			const account = buildAccountName(ctx, accounts[index]);
			const newAccount = buildAccountName(ctx, accounts[index + 1]);
			renames.push(createNodeOfAt(node, account.start, newAccount.end, { kind: 'accountRename', account, newAccount }));
		}
		const rename: RenameUser = createNodeOf(node, { kind: 'renameUser', renames });
		return rename;
	}
	if (words.includes('MASKING')) {
		if (words[0] === 'DROP') {
			const name = nodeOf(node, 'qualified_name');
			const drop: Drop = createNodeOf(node, {
				kind: 'drop',
				objectType: 'maskingPolicy',
				hasIfExists: hasIfExistsOf(node),
				isTemporary: false,
				objects: [createNodeOf(name, { kind: 'objectName', name: qualifiedNameOf(ctx, name) })],
				isForced: false,
				options: [],
			});
			return drop;
		}
		const policy: CreateMaskingPolicy = createNodeOf(node, {
			kind: 'createMaskingPolicy',
			hasIfNotExists: hasIfNotExistsOf(node),
			name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
			column: nameOf(ctx, nodeOf(node, 'identifier')),
			expression: buildExpression(ctx, nodeOf(node, 'expression')),
		});
		return policy;
	}
	return null;
}

/** The forms of SET that `security_set_statements` adds: SET ROLE, SET DEFAULT ROLE and SET RESOURCE GROUP. */
export function buildSecuritySet(ctx: BuildContext, node: CstNode): SetRole | SetDefaultRole | SetResourceGroup | null {
	const parts = partsOf(node);
	const second = parts[1];
	if (isTokenPart(second, 'ROLE')) return createNodeOf(node, { kind: 'setRole', roles: buildRoleSelection(ctx, nodeOf(node, 'role_choice')) });
	if (isTokenPart(second, 'DEFAULT') && isTokenPart(parts[2], 'ROLE')) {
		const lists = nodePartsOf(node, 'account_list');
		const isAll = isTokenPart(parts[3], 'ALL');
		const selection = createNodeOf(isAll ? parts[3] : lists[0], { kind: 'roleSelection', selection: isAll ? 'all' : 'roles', roles: isAll ? [] : buildAccountList(ctx, lists[0]) });
		return createNodeOf(node, { kind: 'setDefaultRole', roles: selection, accounts: buildAccountList(ctx, lists[isAll ? 0 : 1] ?? null) });
	}
	if (isTokenPart(second, 'RESOURCE')) {
		return createNodeOf(node, {
			kind: 'setResourceGroup',
			name: nameOf(ctx, nodeOf(node, 'identifier')),
			threads: tokenPartsOf(node)
				.filter((token) => token.kind === 'NUM')
				.map((token) => numberOf(ctx, token)),
		});
	}
	return null;
}

export const securityBuilders = {
	create_user: buildCreateUser,
	alter_user: buildAlterUser,
	grant_statement: buildGrant,
	revoke_statement: buildRevoke,
};

