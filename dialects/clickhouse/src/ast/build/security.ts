import type { CstNode } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	createNodeOf,
	createNodeOfAt,
	findNode,
	isNodePart,
	isTokenPart,
	nodeOf,
	partsOf,
	tokenPartsOf,
} from '../cst.ts';
import type { WordClause } from '../types/definitions.ts';
import type { AccessName, AccessObjectType, GrantObject, Privilege, RoleList } from '../types/security.ts';
import type { Statement } from '../types/statement.ts';
import { createModeOf } from './definitions.ts';
import { buildQueryParameter } from './expressions.ts';
import {
	clausesOf,
	isName,
	nameOfItem,
	parseExpressionAt,
	parseStatementAt,
	type Phrases,
	stringOfItem,
	type WordItem,
	wordItemsOf,
} from './words.ts';

/** The phrases of the clauses of users, roles, quotas, row policies, settings profiles and masking policies. */
const accessPhrases: Phrases = [
	['IDENTIFIED'],
	['NOT', 'IDENTIFIED'],
	['ADD', 'IDENTIFIED'],
	['RESET', 'AUTHENTICATION', 'METHODS', 'TO', 'NEW'],
	['HOST'],
	['ADD', 'HOST'],
	['DROP', 'HOST'],
	['VALID', 'UNTIL'],
	['IN'],
	['DEFAULT', 'ROLE'],
	['DEFAULT', 'DATABASE'],
	['SETTINGS'],
	['SETTINGS PROFILE'],
	['SETTINGS PROFILES'],
	['ADD', 'SETTINGS'],
	['MODIFY', 'SETTINGS'],
	['DROP', 'SETTINGS'],
	['DROP', 'ALL', 'SETTINGS'],
	['ADD', 'PROFILES'],
	['DROP', 'PROFILES'],
	['DROP', 'ALL', 'PROFILES'],
	['GRANTEES'],
	['RENAME', 'TO'],
	['KEYED', 'BY'],
	['NOT', 'KEYED'],
	['FOR'],
	['FOR', 'RANDOMIZED', 'INTERVAL'],
	['FOR', 'INTERVAL'],
	['TO'],
	['AS'],
	['USING'],
	['WITH', 'CHECK'],
	['INHERIT'],
	['PROFILE'],
	['UPDATE'],
	['PRIORITY'],
];

/** The clauses whose value is an expression. */
const expressionClauses: ReadonlySet<string> = new Set(['USING', 'WITH CHECK', 'UPDATE']);

const accessObjects: Readonly<Record<string, AccessObjectType>> = {
	USER: 'user',
	ROLE: 'role',
	QUOTA: 'quota',
	'ROW POLICY': 'rowPolicy',
	POLICY: 'rowPolicy',
	'SETTINGS PROFILE': 'settingsProfile',
	PROFILE: 'settingsProfile',
	'MASKING POLICY': 'maskingPolicy',
};

function objectTypeOf(ctx: BuildContext, node: CstNodes['access_statement']): AccessObjectType {
	const object = nodeOf(node, 'access_object');
	const words = tokenPartsOf(object).map((
		token,
	) => (token.kind === 'SETTINGS_PROFILE'
		? 'SETTINGS PROFILE'
		: ctx.source.slice(token.start, token.end).toUpperCase())
	);
	return accessObjects[words.join(' ')];
}

/** Reads an access name at the index: `name`, `name@host`, `'name'`, or a query parameter. */
function readAccessName(
	ctx: BuildContext,
	items: readonly WordItem[],
	index: number,
): { name: AccessName; next: number } | null {
	const item = items[index];
	if (item === undefined) return null;
	const child = item.node.children[0];
	let name: string | AccessName['name'];
	if (isNodePart(child, 'query_parameter')) name = buildQueryParameter(ctx, child);
	else if (isName(item)) name = nameOfItem(ctx, item);
	else {
		const value = stringOfItem(ctx, item);
		if (value === null) return null;
		name = value;
	}
	let next = index + 1;
	let host: string | null = null;
	let end = item.node.end;
	if (items[next]?.symbol === 'AT_SIGN' && items[next + 1] !== undefined) {
		const hostItem = items[next + 1];
		host = stringOfItem(ctx, hostItem)
			?? (isName(hostItem) ? nameOfItem(ctx, hostItem) : ctx.source.slice(hostItem.node.start, hostItem.node.end));
		end = hostItem.node.end;
		next += 2;
	} else if (items[next]?.symbol === 'AT_SIGN') {
		host = '';
		end = items[next].node.end;
		next++;
	}
	return { name: createNodeOfAt(item.node, item.node.start, end, { kind: 'accessName', name, host }), next };
}

/** Reads names separated by commas until a word of `stops`. */
function readAccessNames(
	ctx: BuildContext,
	items: readonly WordItem[],
	start: number,
	stops: ReadonlySet<string>,
): { names: AccessName[]; next: number } {
	const names: AccessName[] = [];
	let index = start;
	while (index < items.length && !stops.has(items[index].word ?? '')) {
		const read = readAccessName(ctx, items, index);
		if (read === null) break;
		names.push(read.name);
		index = read.next;
		if (items[index]?.symbol === ',') index++;
		else break;
	}
	return { names, next: index };
}

/** Reads a dotted name with `*` parts, such as `db.*`. */
function readObjectName(
	ctx: BuildContext,
	items: readonly WordItem[],
	start: number,
): { name: string[]; next: number } {
	const name: string[] = [];
	let index = start;
	for (;;) {
		const item = items[index];
		if (item === undefined) break;
		if (item.symbol === '*') name.push('*');
		else if (isName(item)) {
			let text = nameOfItem(ctx, item);
			// The server reads `db *` as the prefix `db*`, with the space or without it.
			if (items[index + 1]?.symbol === '*') {
				text += '*';
				index++;
			}
			name.push(text);
		} else break;
		index++;
		if (items[index]?.symbol === '.') index++;
		else break;
	}
	return { name, next: index };
}

/** The clauses of an access statement, with an expression for USING, WITH CHECK and UPDATE. */
function accessClausesOf(ctx: BuildContext, items: readonly WordItem[]): WordClause[] {
	return clausesOf(ctx, items, accessPhrases).map((clause) => {
		if (!expressionClauses.has(clause.name)) return clause;
		const first = items.find((item) =>
			item.node.start >= clause.start + clause.name.length && item.node.start > clause.start
		);
		const expression = first === undefined ? null : parseExpressionAt(ctx, first.node.start, clause.end);
		return expression === null ? clause : { ...clause, values: [expression] };
	});
}

/** The parts of CREATE, ALTER, DROP and MOVE of access management. */
function readAccessHead(ctx: BuildContext, items: readonly WordItem[], objectType: AccessObjectType) {
	let index = 0;
	let hasIfExists = false;
	let hasIfNotExists = false;
	if (items[0]?.word === 'IF' && items[1]?.word === 'NOT' && items[2]?.word === 'EXISTS') {
		hasIfNotExists = true;
		index = 3;
	} else if (items[0]?.word === 'IF' && items[1]?.word === 'EXISTS') {
		hasIfExists = true;
		index = 2;
	}
	const hasTables = objectType === 'rowPolicy' || objectType === 'maskingPolicy';
	const names: AccessName[] = [];
	const on: string[][] = [];
	let cluster: string | null = null;
	for (;;) {
		const read = readAccessNames(
			ctx,
			items,
			index,
			new Set([
				'ON',
				'IDENTIFIED',
				'NOT',
				'HOST',
				'IN',
				'SETTINGS',
				'DEFAULT',
				'GRANTEES',
				'RENAME',
				'KEYED',
				'FOR',
				'TO',
				'AS',
				'USING',
				'VALID',
			]),
		);
		names.push(...read.names);
		index = read.next;
		if (items[index]?.word === 'ON' && items[index + 1]?.word === 'CLUSTER' && items[index + 2] !== undefined) {
			cluster = stringOfItem(ctx, items[index + 2]) ?? nameOfItem(ctx, items[index + 2]);
			index += 3;
			continue;
		}
		if (hasTables && items[index]?.word === 'ON') {
			index++;
			for (;;) {
				const object = readObjectName(ctx, items, index);
				if (object.name.length === 0) break;
				on.push(object.name);
				index = object.next;
				if (items[index]?.symbol === ',' && isName(items[index + 1])) index++;
				else break;
			}
			if (items[index]?.symbol === ',') {
				index++;
				continue;
			}
			if (items[index]?.word === 'ON') continue;
		}
		break;
	}
	return { hasIfExists, hasIfNotExists, names, on, cluster, rest: items.slice(index) };
}

export function buildAccessStatement(ctx: BuildContext, node: CstNodes['access_statement']): Statement {
	const parts = partsOf(node);
	const first = parts[0];
	const items = wordItemsOf(ctx, nodeOf(node, 'word_list'));
	if (isNodePart(first, 'create_head') || isTokenPart(first, 'ALTER', 'DROP', 'MOVE')) {
		const objectType = objectTypeOf(ctx, node);
		const head = readAccessHead(ctx, items, objectType);
		const common = { objectType, names: head.names, on: head.on, cluster: head.cluster };
		if (isNodePart(first, 'create_head')) {
			return createNodeOf(node, {
				kind: 'createAccess',
				mode: createModeOf(node),
				hasIfNotExists: head.hasIfNotExists,
				...common,
				clauses: accessClausesOf(ctx, head.rest),
			});
		}
		if (isTokenPart(first, 'ALTER')) {
			return createNodeOf(node, {
				kind: 'alterAccess',
				hasIfExists: head.hasIfExists,
				...common,
				clauses: accessClausesOf(ctx, head.rest),
			});
		}
		const storageItem = head.rest[head.rest.length - 1];
		const storage = storageItem === undefined
			? null
			: (stringOfItem(ctx, storageItem) ?? (isName(storageItem) ? nameOfItem(ctx, storageItem) : null));
		if (isTokenPart(first, 'DROP')) {
			return createNodeOf(node, { kind: 'dropAccess', hasIfExists: head.hasIfExists, ...common, storage });
		}
		return createNodeOf(node, { kind: 'moveAccess', ...common, storage: storage ?? '' });
	}
	const words = tokenPartsOf(node)
		.filter((token) => !items.some((item) => item.node.start <= token.start && token.end <= item.node.end))
		.map((token) => token.kind);
	if (words[0] === 'GRANT' && words.length === 1) return buildGrant(ctx, node, items);
	if (words[0] === 'REVOKE') return buildRevoke(ctx, node, items);
	if (words[0] === 'CHECK') {
		return createNodeOf(node, { kind: 'checkGrant', privileges: readPrivileges(ctx, items, 0, new Set()).privileges });
	}
	if (words[0] === 'EXECUTE') {
		const read = readAccessName(ctx, items, 0);
		const user = read?.name
			?? createNodeOfAt(node, items[0].node.start, items[0].node.end, {
				kind: 'accessName',
				name: ctx.source.slice(items[0].node.start, items[0].node.end),
				host: null,
			});
		const next = read?.next ?? 1;
		const statement = next < items.length
			? parseStatementAt(ctx, items[next].node.start, items[items.length - 1].node.end)
			: null;
		return createNodeOf(node, { kind: 'executeAs', user, statement });
	}
	if (words.includes('DEFAULT')) {
		const { cluster, next } = clusterAt(ctx, items);
		const to = items.findIndex((item) => item.word === 'TO');
		const roles = readRoleList(ctx, items.slice(next, to < 0 ? items.length : to), node);
		const users = to < 0 ? [] : readAccessNames(ctx, items, to + 1, new Set()).names;
		return createNodeOf(node, { kind: 'setDefaultRole', cluster, roles, users });
	}
	if (items[0]?.word === 'DEFAULT' && items.length === 1) {
		return createNodeOf(node, { kind: 'setRole', roles: null, isDefault: true });
	}
	return createNodeOf(node, { kind: 'setRole', roles: readRoleList(ctx, items, node), isDefault: false });
}

/** `ALL`, `NONE`, `ALL EXCEPT roles` or `roles`. */
function readRoleList(ctx: BuildContext, items: readonly WordItem[], node: CstNodes['access_statement']): RoleList {
	const start = items[0]?.node.start ?? node.end;
	const end = items[items.length - 1]?.node.end ?? node.end;
	if (items[0]?.word === 'NONE' && items.length === 1) {
		return createNodeOfAt(node, start, end, { kind: 'roleList', names: [], isAll: false, isNone: true, except: [] });
	}
	const isAll = items[0]?.word === 'ALL';
	const read = isAll ? { names: [], next: 1 } : readAccessNames(ctx, items, 0, new Set(['EXCEPT']));
	const except = items[read.next]?.word === 'EXCEPT' ? readAccessNames(ctx, items, read.next + 1, new Set()).names : [];
	return createNodeOfAt(node, start, end, { kind: 'roleList', names: read.names, isAll, isNone: false, except });
}

/**
 * Reads the privileges up to TO or FROM: `priv[(columns)], ... ON object, ...`. A privilege without ON is a role. The
 * words of a privilege are in upper case, and ALL PRIVILEGES is ALL.
 */
function readPrivileges(
	ctx: BuildContext,
	items: readonly WordItem[],
	start: number,
	stops: ReadonlySet<string>,
): { privileges: Privilege[]; roles: AccessName[]; next: number } {
	const privileges: Privilege[] = [];
	const roles: AccessName[] = [];
	let pending: { words: string[]; columns: string[]; start: number; end: number; node: CstNode }[] = [];
	let index = start;
	const flush = (on: GrantObject | null) => {
		for (const item of pending) {
			if (on === null) {
				roles.push(
					createNodeOfAt(item.node, item.start, item.end, {
						kind: 'accessName',
						name: item.words.join(' '),
						host: null,
					}),
				);
				continue;
			}
			const name = item.words.join(' ').toUpperCase().replace(/^ALL PRIVILEGES$/, 'ALL');
			privileges.push(
				createNodeOfAt(item.node, item.start, on.end, { kind: 'privilege', name, columns: item.columns, on }),
			);
		}
		pending = [];
	};
	while (index < items.length && !stops.has(items[index].word ?? '')) {
		const item = items[index];
		if (item.symbol === ',') {
			index++;
			continue;
		}
		if (item.word === 'ON' && pending.length > 0) {
			const onStart = items[index + 1];
			let objectType: string | null = null;
			let cursor = index + 1;
			const typeWords: string[] = [];
			while (
				cursor < items.length && items[cursor].word !== null && !isObjectStart(items, cursor)
				&& !stops.has(items[cursor].word ?? '')
			) typeWords.push(items[cursor++].word as string);
			if (typeWords.length > 0) objectType = typeWords.join(' ');
			const bracket = items[cursor];
			const pattern = objectType !== null && bracket !== undefined && isTokenPart(bracket.node.children[0], '(')
				? stringOfItem(ctx, wordItemsOf(ctx, findNode(bracket.node, 'word_list'))[0])
				: null;
			if (pattern !== null) cursor++;
			const object = pattern === null ? readObjectName(ctx, items, cursor) : { name: [], next: cursor };
			const end = items[Math.max(object.next - 1, cursor - 1)]?.node.end ?? item.node.end;
			const on = createNodeOfAt(item.node, (onStart ?? item).node.start, end, {
				kind: 'grantObject',
				name: object.name,
				objectType,
				pattern,
			});
			flush(on);
			index = Math.max(object.next, cursor);
			continue;
		}
		const words: string[] = [];
		const itemStart = item.node.start;
		let itemEnd = item.node.end;
		while (
			index < items.length && (isName(items[index]) || stringOfItem(ctx, items[index]) !== null)
			&& items[index].word !== 'ON' && !stops.has(items[index].word ?? '')
		) {
			words.push(isName(items[index]) ? nameOfItem(ctx, items[index]) : (stringOfItem(ctx, items[index]) as string));
			itemEnd = items[index].node.end;
			index++;
		}
		const columns: string[] = [];
		const bracket = items[index];
		if (bracket !== undefined && isTokenPart(bracket.node.children[0], '(')) {
			const inner = wordItemsOf(ctx, findNode(bracket.node, 'word_list'));
			columns.push(...inner.filter((part) => isName(part)).map((part) => nameOfItem(ctx, part)));
			itemEnd = bracket.node.end;
			index++;
		}
		if (words.length === 0 && columns.length === 0) {
			const parameter = readAccessName(ctx, items, index);
			if (parameter !== null && isNodePart(item.node.children[0], 'query_parameter')) {
				roles.push(parameter.name);
				index = parameter.next;
				continue;
			}
			index++;
			continue;
		}
		pending.push({ words, columns, start: itemStart, end: itemEnd, node: item.node });
	}
	flush(null);
	return { privileges, roles, next: index };
}

/** True when the item starts the name of an object after ON: a name or `*` followed by `.`, `*`, a comma, TO, FROM or the end. */
function isObjectStart(items: readonly WordItem[], index: number): boolean {
	const item = items[index];
	if (item.symbol === '*') return true;
	const next = items[index + 1];
	return next === undefined || next.symbol === '.' || next.symbol === ',' || next.symbol === '*' || next.word === 'TO'
		|| next.word === 'FROM' || next.word === 'WITH';
}

function clusterAt(ctx: BuildContext, items: readonly WordItem[]): { cluster: string | null; next: number } {
	if (items[0]?.word === 'ON' && items[1]?.word === 'CLUSTER' && items[2] !== undefined) {
		return { cluster: stringOfItem(ctx, items[2]) ?? nameOfItem(ctx, items[2]), next: 3 };
	}
	return { cluster: null, next: 0 };
}

function buildGrant(ctx: BuildContext, node: CstNodes['access_statement'], items: readonly WordItem[]): Statement {
	const { cluster, next } = clusterAt(ctx, items);
	let index = next;
	let isCurrentGrants = false;
	if (items[index]?.word === 'CURRENT' && items[index + 1]?.word === 'GRANTS') {
		isCurrentGrants = true;
		index += 2;
	}
	const read = readPrivileges(ctx, items, index, new Set(['TO']));
	const to = items.findIndex((item, position) => position >= read.next && item.word === 'TO');
	const withIndex = items.findIndex((item, position) => position > to && item.word === 'WITH');
	const withStart = withIndex < 0 ? items.length : withIndex;
	const grantees = to < 0 ? null : readRoleList(ctx, items.slice(to + 1, withStart), node);
	const tail = withIndex < 0 ? [] : items.slice(withIndex).map((item) => item.word);
	const hasOption = (word: string) => tail.some((item, position) => item === 'WITH' && tail[position + 1] === word);
	return createNodeOf(node, {
		kind: 'grant',
		cluster,
		privileges: read.privileges,
		roles: read.roles,
		isCurrentGrants,
		grantees,
		withGrantOption: hasOption('GRANT'),
		withAdminOption: hasOption('ADMIN'),
		withReplaceOption: hasOption('REPLACE'),
	});
}

function buildRevoke(ctx: BuildContext, node: CstNodes['access_statement'], items: readonly WordItem[]): Statement {
	const { cluster, next } = clusterAt(ctx, items);
	let index = next;
	let isGrantOption = false;
	let isAdminOption = false;
	if (items[index]?.word === 'GRANT' && items[index + 1]?.word === 'OPTION' && items[index + 2]?.word === 'FOR') {
		isGrantOption = true;
		index += 3;
	} else if (
		items[index]?.word === 'ADMIN' && items[index + 1]?.word === 'OPTION' && items[index + 2]?.word === 'FOR'
	) {
		isAdminOption = true;
		index += 3;
	}
	const read = readPrivileges(ctx, items, index, new Set(['FROM']));
	const from = items.findIndex((item, position) => position >= read.next && item.word === 'FROM');
	const grantees = from < 0 ? null : readRoleList(ctx, items.slice(from + 1), node);
	return createNodeOf(node, {
		kind: 'revoke',
		cluster,
		privileges: read.privileges,
		roles: read.roles,
		grantees,
		isGrantOption,
		isAdminOption,
	});
}
