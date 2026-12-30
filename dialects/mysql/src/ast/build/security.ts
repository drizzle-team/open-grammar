import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import { matchProduction, tokensOf } from '../../../../../shared/ast/cst.ts';
import type { NodeBase } from '../../../../../shared/ast/node.ts';
import type { CstToken } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	createNodeOf,
	createNodeOfAt,
	findNode,
	isNodePart,
	isTokenPart,
	nodeOf,
	nodePartsOf,
	partsOf,
	tokenOf,
	tokenPartsOf,
	wordsOf,
} from '../cst.ts';
import type { Drop } from '../types/definitions.ts';
import type {
	AccountName,
	AccountOption,
	CreateUser,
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
export function buildAccountName(ctx: BuildContext, node: CstNodes['account_name']): AccountName {
	const parts = partsOf(node);
	const first = parts[0];
	if (isTokenPart(first, 'CURRENT_USER')) return createNodeOf(node, { kind: 'accountName', user: null, host: null });
	const user = first.type === 'token'
		? (first.kind === 'STRING_LITERAL' ? stringOf(ctx, first) : textOf(ctx.source, first))
		: nameOf(ctx, first);
	const host = parts[1];
	if (isTokenPart(host, 'USER_VARIABLE')) {
		return createNodeOf(node, { kind: 'accountName', user, host: buildUserVariable(ctx, host).name });
	}
	if (isTokenPart(host, 'AT_SIGN')) return createNodeOf(node, { kind: 'accountName', user, host: '' });
	return createNodeOf(node, { kind: 'accountName', user, host: null });
}

/** The accounts of an `account_list`. */
export function buildAccountList(ctx: BuildContext, node: CstNodes['account_list'] | null): AccountName[] {
	return node === null ? [] : nodePartsOf(node, 'account_name').map((item) => buildAccountName(ctx, item));
}

/** The DEFINER of `definer_clause`, or null. */
export function buildDefiner(ctx: BuildContext, node: CstNodes['definer_clause'] | null): AccountName | null {
	return node === null ? null : buildAccountName(ctx, nodeOf(node, 'account_name'));
}

/** A `role_choice`, or the words DEFAULT, ALL and ALL EXCEPT with roles among the parts of a statement. */
function buildRoleSelection(ctx: BuildContext, node: CstNodes['role_choice']): RoleSelection {
	const words = wordsOf(node);
	const roles = buildAccountList(ctx, findNode(node, 'account_list'));
	const selection = words.includes('EXCEPT')
		? 'allExcept'
		: words.includes('ALL')
		? 'all'
		: words.includes('DEFAULT') && roles.length === 0
		? 'default'
		: 'roles';
	return createNodeOf(node, { kind: 'roleSelection', selection, roles });
}

function buildIdentification(ctx: BuildContext, node: CstNodes['identification']): Identification {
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
		hash: hashPart === undefined
			? null
			: isNodePart(hashPart, 'string_constant')
			? buildStringConstant(ctx, hashPart)
			: buildBinaryValue(ctx, hashPart, [hashPart]),
	});
}

function numberOf(ctx: BuildContext, token: CstToken): number {
	return Number(textOf(ctx.source, token));
}

/** The authentication of an account. A grammar check rejects a repeat of the clauses that give one value. */
function buildAuthentication(
	ctx: BuildContext,
	list: CstNodes['authentication_list'] | null,
): Omit<UserSpecification, keyof NodeBase | 'kind' | 'account'> {
	let identification: Identification | null = null;
	const additionalFactors: Identification[] = [];
	let initialAuthentication: Identification | null = null;
	let currentPassword: UserSpecification['currentPassword'] = null;
	let secondaryPassword: UserSpecification['secondaryPassword'] = null;
	const factorActions: UserSpecification['factorActions'][number][] = [];
	for (const part of list === null ? [] : nodePartsOf(list, 'authentication_part')) {
		const { text, matched } = matchProduction(ctx, part);
		switch (text) {
			case 'identification':
				identification = buildIdentification(ctx, matched.children[0]);
				break;
			case 'AND identification':
				additionalFactors.push(buildIdentification(ctx, matched.children[1]));
				break;
			case 'INITIAL AUTHENTICATION identification':
				initialAuthentication = buildIdentification(ctx, matched.children[2]);
				break;
			case 'REPLACE string_constant':
				currentPassword = buildStringConstant(ctx, matched.children[1]);
				break;
			case 'RETAIN CURRENT PASSWORD':
				secondaryPassword = 'retainCurrent';
				break;
			case 'DISCARD OLD PASSWORD':
				secondaryPassword = 'discardOld';
				break;
			case 'ADD NUM FACTOR identification':
				factorActions.push(
					createNodeOf(part, {
						kind: 'factorChange',
						action: 'add',
						factor: numberOf(ctx, matched.children[1]),
						identification: buildIdentification(ctx, matched.children[3]),
					}),
				);
				break;
			case 'MODIFY NUM FACTOR identification':
				factorActions.push(
					createNodeOf(part, {
						kind: 'factorChange',
						action: 'modify',
						factor: numberOf(ctx, matched.children[1]),
						identification: buildIdentification(ctx, matched.children[3]),
					}),
				);
				break;
			case 'DROP NUM FACTOR':
				factorActions.push(
					createNodeOf(part, {
						kind: 'factorChange',
						action: 'drop',
						factor: numberOf(ctx, matched.children[1]),
						identification: null,
					}),
				);
				break;
			case 'NUM FACTOR INITIATE REGISTRATION':
				factorActions.push(
					createNodeOf(part, {
						kind: 'factorRegistration',
						factor: numberOf(ctx, matched.children[0]),
						action: 'initiate',
						challengeResponse: null,
					}),
				);
				break;
			case 'NUM FACTOR FINISH REGISTRATION SET CHALLENGE_RESPONSE AS string_constant':
				factorActions.push(
					createNodeOf(part, {
						kind: 'factorRegistration',
						factor: numberOf(ctx, matched.children[0]),
						action: 'finish',
						challengeResponse: buildStringConstant(ctx, matched.children[7]),
					}),
				);
				break;
			case 'NUM FACTOR UNREGISTER':
				factorActions.push(
					createNodeOf(part, {
						kind: 'factorRegistration',
						factor: numberOf(ctx, matched.children[0]),
						action: 'unregister',
						challengeResponse: null,
					}),
				);
				break;
		}
	}
	return {
		identification,
		additionalFactors,
		initialAuthentication,
		currentPassword,
		secondaryPassword,
		factorActions,
	};
}

function buildUserSpecification(ctx: BuildContext, node: CstNodes['user_specification']): UserSpecification {
	return createNodeOf(node, {
		kind: 'userSpecification',
		account: buildAccountName(ctx, nodeOf(node, 'account_name')),
		...buildAuthentication(ctx, findNode(node, 'authentication_list')),
	});
}

function buildTlsRequirement(ctx: BuildContext, node: CstNodes['require_clause'] | null): TlsRequirement | null {
	if (node === null) return null;
	const options = nodePartsOf(node, 'tls_option').map((option) =>
		createNodeOf(option, {
			kind: 'tlsOption',
			name: (tokenPartsOf(option)[0].kind.toLowerCase() as 'cipher' | 'issuer' | 'subject'),
			value: buildStringConstant(ctx, nodeOf(option, 'string_constant')),
		})
	);
	const word = tokenPartsOf(node)[1]?.kind;
	const requirement = options.length > 0 ? 'options' : word === 'NONE' ? 'none' : word === 'SSL' ? 'ssl' : 'x509';
	return createNodeOf(node, { kind: 'tlsRequirement', requirement, options });
}

/** The value words of the account options, in lower case. */
const optionWords: ReadonlySet<string> = new Set(['DEFAULT', 'NEVER', 'OPTIONAL', 'UNBOUNDED', 'LOCK', 'UNLOCK']);

function buildPasswordOption(ctx: BuildContext, node: CstNodes['password_option']): AccountOption {
	const tokens = tokensOf(node);
	const words = tokens.map((token) => token.kind);
	const number = tokens.find((token) => token.kind === 'NUM');
	const word = words.find((item, index) => index > 0 && optionWords.has(item));
	let name: string;
	if (words[0] === 'PASSWORD') {
		name = camelCaseOf([
			'PASSWORD',
			words[1] === 'REUSE' ? 'REUSE_INTERVAL' : words[1] === 'REQUIRE' ? 'REQUIRE_CURRENT' : words[1],
		]);
	} else name = camelCaseOf([words[0]]);
	const value = number !== undefined ? numberOf(ctx, number) : word !== undefined ? word.toLowerCase() : null;
	return createNodeOf(node, { kind: 'accountOption', name, value });
}

/** The options of `account_options` in the written order, and the REQUIRE clause. */
function buildAccountOptions(
	ctx: BuildContext,
	node: CstNodes['account_options'] | null,
): { tlsRequirement: TlsRequirement | null; options: AccountOption[] } {
	if (node === null) return { tlsRequirement: null, options: [] };
	const options: AccountOption[] = [];
	const resources = findNode(node, 'resource_clause');
	if (resources !== null) {
		const tokens = tokenPartsOf(resources);
		for (let index = 1; index + 1 < tokens.length; index += 2) {
			options.push(
				createNodeOfAt(resources, tokens[index].start, tokens[index + 1].end, {
					kind: 'accountOption',
					name: camelCaseOf([tokens[index].kind]),
					value: numberOf(ctx, tokens[index + 1]),
				}),
			);
		}
	}
	const passwordOptions = findNode(node, 'password_options');
	if (passwordOptions !== null) {
		for (const option of nodePartsOf(passwordOptions, 'password_option')) {
			options.push(buildPasswordOption(ctx, option));
		}
	}
	const attribute = findNode(node, 'account_attribute');
	if (attribute !== null) {
		options.push(
			createNodeOf(attribute, {
				kind: 'accountOption',
				name: tokenPartsOf(attribute)[0].kind.toLowerCase(),
				value: buildStringConstant(ctx, nodeOf(attribute, 'string_constant')),
			}),
		);
	}
	return { tlsRequirement: buildTlsRequirement(ctx, findNode(node, 'require_clause')), options };
}

function hasIfExistsOf(
	node: CstNodes[
		| 'drop_object_statement'
		| 'drop_program'
		| 'alter_user'
		| 'statement'
		| 'revoke_statement'
		| 'drop_spatial_reference_system_statement'
		| 'reset_statement'
		| 'drop_server_statement'
	],
): boolean {
	return findNode(node, 'if_exists') !== null || findNode(node, 'if_exists_clause') !== null;
}

function hasIfNotExistsOf(
	node: CstNodes[
		| 'create_view_statement'
		| 'create_trigger'
		| 'show_statement'
		| 'create_database_statement'
		| 'create_function'
		| 'create_procedure'
		| 'create_user'
		| 'statement'
		| 'create_event'
		| 'create_spatial_reference_system_statement'
		| 'create_library'
	],
): boolean {
	return findNode(node, 'if_not_exists') !== null || findNode(node, 'if_not_exists_clause') !== null;
}

export { hasIfExistsOf, hasIfNotExistsOf };

function buildCreateUser(ctx: BuildContext, node: CstNodes['create_user']): CreateUser {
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

function buildAlterUser(ctx: BuildContext, node: CstNodes['alter_user']): SecurityStatement {
	const hasIfExists = hasIfExistsOf(node);
	if (wordsOf(node).includes('ROLE')) {
		const account = nodeOf(node, 'account_name');
		const roles = findNode(node, 'account_list');
		const roleStart = tokenOf(node, 'DEFAULT');
		const selection = createNodeOfAt(node, roleStart.start, (roles ?? tokenOf(node, 'ALL')).end, {
			kind: 'roleSelection',
			selection: roles === null ? 'all' : 'roles',
			roles: buildAccountList(ctx, roles),
		});
		return createNodeOf(node, {
			kind: 'alterUserDefaultRole',
			hasIfExists,
			account: buildAccountName(ctx, account),
			roles: selection,
		});
	}
	const list = findNode(node, 'authentication_list');
	if (list !== null && findNode(node, 'user_specification') === null) {
		// `ALTER USER USER() ...` changes the account of the session.
		const user = tokenPartsOf(node)[2];
		const account = createNodeOf(user, { kind: 'accountName', user: null, host: null });
		const specification = createNodeOfAt(node, user.start, list.end, {
			kind: 'userSpecification',
			account,
			...buildAuthentication(ctx, list),
		});
		return createNodeOf(node, {
			kind: 'alterUser',
			hasIfExists,
			users: [specification],
			tlsRequirement: null,
			options: [],
		});
	}
	const { tlsRequirement, options } = buildAccountOptions(ctx, findNode(node, 'account_options'));
	return createNodeOf(node, {
		kind: 'alterUser',
		hasIfExists,
		users: nodePartsOf(node, 'user_specification').map((item) => buildUserSpecification(ctx, item)),
		tlsRequirement,
		options,
	});
}

/** The words of a `privilege` in upper case. `ALL PRIVILEGES` is `ALL`. */
function privilegeNameOf(ctx: BuildContext, item: CstNodes['grant_item']): string {
	const privilege = findNode(item, 'privilege');
	if (privilege === null) {
		const account = buildAccountName(ctx, nodeOf(item, 'account_name'));
		return (account.user ?? 'CURRENT_USER').toUpperCase();
	}
	const words = tokenPartsOf(privilege).map((token) => token.kind);
	return (words[0] === 'ALL' ? ['ALL'] : words).join(' ');
}

function buildPrivileges(ctx: BuildContext, node: CstNodes['grant_statement' | 'revoke_statement']): Privilege[] {
	return nodePartsOf(nodeOf(node, 'grant_item_list'), 'grant_item').map((item) => {
		const columns = findNode(item, 'name_list_in_parentheses');
		return createNodeOf(item, {
			kind: 'privilege',
			name: privilegeNameOf(ctx, item),
			columns: columns === null ? [] : nameListOf(ctx, columns),
		});
	});
}

function buildPrivilegeTarget(ctx: BuildContext, node: CstNodes['grant_target']): PrivilegeTarget {
	const type = findNode(node, 'grant_object_type');
	const level = nodeOf(node, 'privilege_level');
	const parts = partsOf(level);
	const names = nodePartsOf(level, 'identifier').map((part) => nameOf(ctx, part));
	const stars = parts.filter((part) => isTokenPart(part, '*')).length;
	const objectType = type === null ? null : (tokenPartsOf(type)[0].kind.toLowerCase() as PrivilegeTarget['objectType']);
	if (stars === 2) {
		return createNodeOf(node, { kind: 'privilegeTarget', objectType, level: 'global', database: null, name: null });
	}
	if (stars === 1) {
		return createNodeOf(node, {
			kind: 'privilegeTarget',
			objectType,
			level: 'database',
			database: names[0] ?? null,
			name: null,
		});
	}
	return createNodeOf(node, {
		kind: 'privilegeTarget',
		objectType,
		level: 'object',
		database: names.length === 2 ? names[0] : null,
		name: names[names.length - 1],
	});
}

function grantItemsAsRoles(ctx: BuildContext, node: CstNodes['grant_statement' | 'revoke_statement']): AccountName[] {
	return nodePartsOf(nodeOf(node, 'grant_item_list'), 'grant_item').map((item) =>
		buildAccountName(ctx, nodeOf(item, 'account_name'))
	);
}

function buildGrant(ctx: BuildContext, node: CstNodes['grant_statement']): SecurityStatement {
	const words = wordsOf(node);
	const grantees = buildAccountList(ctx, findNode(node, 'account_list'));
	const hasGrantOption = words.lastIndexOf('GRANT') > 0;
	if (words.includes('PROXY')) {
		return createNodeOf(node, {
			kind: 'grantProxy',
			account: buildAccountName(ctx, nodeOf(node, 'account_name')),
			grantees,
			hasGrantOption,
		});
	}
	const target = findNode(node, 'grant_target');
	if (target === null) {
		return createNodeOf(node, {
			kind: 'grantRoles',
			roles: grantItemsAsRoles(ctx, node),
			grantees,
			hasAdminOption: words.includes('ADMIN'),
		});
	}
	const grantAs = findNode(node, 'grant_as');
	const roleChoice = grantAs === null ? null : findNode(grantAs, 'role_choice');
	return createNodeOf(node, {
		kind: 'grantPrivileges',
		privileges: buildPrivileges(ctx, node),
		target: buildPrivilegeTarget(ctx, target),
		grantees,
		hasGrantOption,
		grantAs: grantAs === null
			? null
			: createNodeOf(grantAs, {
				kind: 'grantAs',
				account: buildAccountName(ctx, nodeOf(grantAs, 'account_name')),
				roles: roleChoice === null ? null : buildRoleSelection(ctx, roleChoice),
			}),
	});
}

function buildRevoke(ctx: BuildContext, node: CstNodes['revoke_statement']): SecurityStatement {
	const words = wordsOf(node);
	const fields = {
		hasIfExists: hasIfExistsOf(node),
		accounts: buildAccountList(ctx, findNode(node, 'account_list')),
		isIgnoringUnknownUser: words.includes('UNKNOWN'),
	};
	if (words.includes('PROXY')) {
		return createNodeOf(node, {
			kind: 'revokeProxy',
			...fields,
			account: buildAccountName(ctx, nodeOf(node, 'account_name')),
		});
	}
	const target = findNode(node, 'grant_target');
	const items = nodePartsOf(nodeOf(node, 'grant_item_list'), 'grant_item');
	// `REVOKE ALL [PRIVILEGES], GRANT OPTION FROM accounts` revokes every privilege, so it has no target.
	if (target === null && items.every((item) => findNode(item, 'account_name') !== null)) {
		return createNodeOf(node, { kind: 'revokeRoles', ...fields, roles: grantItemsAsRoles(ctx, node) });
	}
	return createNodeOf(node, {
		kind: 'revokePrivileges',
		...fields,
		privileges: buildPrivileges(ctx, node),
		target: target === null ? null : buildPrivilegeTarget(ctx, target),
	});
}

/** The statements that `security_statements` adds to `statement`, keyed by their production. */
export function buildSecurityStatement(
	ctx: BuildContext,
	node: CstNodes['statement'],
): SecurityStatement | Drop | null {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'DROP USER statement_optional_if_exists account_list':
			return createNodeOf(node, {
				kind: 'dropAccount',
				accountType: 'user',
				hasIfExists: hasIfExistsOf(matched),
				accounts: buildAccountList(ctx, matched.children[3]),
			});
		case 'DROP ROLE statement_optional_if_exists account_list':
			return createNodeOf(node, {
				kind: 'dropAccount',
				accountType: 'role',
				hasIfExists: hasIfExistsOf(matched),
				accounts: buildAccountList(ctx, matched.children[3]),
			});
		case 'CREATE ROLE statement_optional_if_not_exists account_list':
			return createNodeOf(node, {
				kind: 'createRole',
				hasIfNotExists: hasIfNotExistsOf(matched),
				roles: buildAccountList(ctx, matched.children[3]),
			});
		case 'RENAME USER statement_account_name_TO_account_name_list': {
			const accounts = nodePartsOf(matched, 'account_name');
			const renames: RenameUser['renames'][number][] = [];
			for (let index = 0; index + 1 < accounts.length; index += 2) {
				const account = buildAccountName(ctx, accounts[index]);
				const newAccount = buildAccountName(ctx, accounts[index + 1]);
				renames.push(
					createNodeOfAt(node, account.start, newAccount.end, { kind: 'accountRename', account, newAccount }),
				);
			}
			return createNodeOf(node, { kind: 'renameUser', renames });
		}
		case 'DROP MASKING POLICY statement_optional_if_exists qualified_name': {
			const name = matched.children[4];
			return createNodeOf(node, {
				kind: 'drop',
				objectType: 'maskingPolicy',
				hasIfExists: hasIfExistsOf(matched),
				isTemporary: false,
				objects: [createNodeOf(name, { kind: 'objectName', name: qualifiedNameOf(ctx, name) })],
				isForced: false,
				options: [],
			});
		}
		case 'CREATE MASKING POLICY statement_optional_if_not_exists qualified_name ( identifier ) expression':
			return createNodeOf(node, {
				kind: 'createMaskingPolicy',
				hasIfNotExists: hasIfNotExistsOf(matched),
				name: qualifiedNameOf(ctx, matched.children[4]),
				column: nameOf(ctx, matched.children[6]),
				expression: buildExpression(ctx, matched.children[8]),
			});
		default:
			return null;
	}
}

/** The forms of SET that `security_set_statements` adds: SET ROLE, SET DEFAULT ROLE and SET RESOURCE GROUP. */
export function buildSecuritySet(
	ctx: BuildContext,
	node: CstNodes['set_statement'],
): SetRole | SetDefaultRole | SetResourceGroup | null {
	const parts = partsOf(node);
	const second = parts[1];
	if (isTokenPart(second, 'ROLE')) {
		return createNodeOf(node, { kind: 'setRole', roles: buildRoleSelection(ctx, nodeOf(node, 'role_choice')) });
	}
	if (isTokenPart(second, 'DEFAULT') && isTokenPart(parts[2], 'ROLE')) {
		const lists = nodePartsOf(node, 'account_list');
		const isAll = isTokenPart(parts[3], 'ALL');
		const selection = createNodeOf(isAll ? parts[3] : lists[0], {
			kind: 'roleSelection',
			selection: isAll ? 'all' : 'roles',
			roles: isAll ? [] : buildAccountList(ctx, lists[0]),
		});
		return createNodeOf(node, {
			kind: 'setDefaultRole',
			roles: selection,
			accounts: buildAccountList(ctx, lists[isAll ? 0 : 1] ?? null),
		});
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
