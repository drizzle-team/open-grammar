import type { CstElement, CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { createNodeOf, createNodeOfAt, findNode, isNodePart, isTokenPart, nodeOf, nodePartsOf, partsOf, tokenPartsOf, wordsOf, type BuildContext } from '../cst.ts';
import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import type { ColumnReference, Expression, UserVariable } from '../types/expressions.ts';
import type { Target } from '../types/queries.ts';
import type {
	BeginTransaction,
	BulkLoadSetting,
	CloneInstance,
	CloneLocal,
	LoadData,
	SessionStatement,
	SetAssignment,
	SetTransaction,
	SetValue,
	SettingVariable,
	TableLock,
	VariableSetting,
	Xid,
} from '../types/sessions.ts';
import type { Statement } from '../types/statement.ts';
import { aliasOf, buildBinaryValue, buildColumnReference, buildExpression, buildExpressionList, buildNumber, buildUserVariable } from './expressions.ts';
import { buildSetClauses } from './dml.ts';
import { buildStringConstant, buildStringToken, encodingNameOf, nameListOf, nameOf, qualifiedNameOf } from './names.ts';
import { buildAlias, buildExportOptions, buildLimit } from './queries.ts';
import { buildAccountName, buildSecuritySet } from './security.ts';

/** The completion of COMMIT and ROLLBACK: `AND [NO] CHAIN` and `[NO] RELEASE`. */
function completionOf(node: CstNode): { chain: 'chain' | 'noChain' | null; release: 'release' | 'noRelease' | null } {
	const chain = findNode(node, 'transaction_chain');
	const release = findNode(node, 'transaction_release');
	return {
		chain: chain === null ? null : wordsOf(chain).includes('NO') ? 'noChain' : 'chain',
		release: release === null ? null : wordsOf(release).includes('NO') ? 'noRelease' : 'release',
	};
}

function buildStartTransaction(ctx: BuildContext, node: CstNode): BeginTransaction {
	let accessMode: BeginTransaction['accessMode'] = null;
	let hasConsistentSnapshot = false;
	for (const characteristic of nodePartsOf(node, 'transaction_characteristic')) {
		const mode = findNode(characteristic, 'transaction_access_mode');
		if (mode === null) hasConsistentSnapshot = true;
		else accessMode = wordsOf(mode).includes('ONLY') ? 'readOnly' : 'readWrite';
	}
	return createNodeOf(node, { kind: 'beginTransaction', hasConsistentSnapshot, accessMode });
}

function buildRollback(ctx: BuildContext, node: CstNode): SessionStatement {
	const savepoint = findNode(node, 'identifier');
	if (savepoint !== null) return createNodeOf(node, { kind: 'rollbackToSavepoint', name: nameOf(ctx, savepoint) });
	return createNodeOf(node, { kind: 'rollbackTransaction', ...completionOf(node) });
}

const lockKinds: Readonly<Record<string, TableLock['lock']>> = { READ: 'read', WRITE: 'write' };

function buildLock(ctx: BuildContext, node: CstNode): SessionStatement {
	if (wordsOf(node).includes('INSTANCE')) return createNodeOf(node, { kind: 'lockInstance' });
	const tables = nodePartsOf(node, 'table_lock').map((item): TableLock => {
		const words = wordsOf(item);
		const lock = words.includes('LOCAL') ? 'readLocal' : words.includes('LOW_PRIORITY') ? 'lowPriorityWrite' : lockKinds[words.find((word) => word in lockKinds) as string];
		return createNodeOf(item, { kind: 'tableLock', table: qualifiedNameOf(ctx, nodeOf(item, 'qualified_name')), alias: buildAlias(ctx, findNode(item, 'alias_clause')), lock });
	});
	return createNodeOf(node, { kind: 'lockTables', tables });
}

function buildXidPart(ctx: BuildContext, node: CstNode): Xid['globalId'] {
	const part = partsOf(node)[0];
	if (isNodePart(part, 'string_constant')) return buildStringConstant(ctx, part);
	return buildBinaryValue(ctx, node, [part]);
}

function buildXid(ctx: BuildContext, node: CstNode): Xid {
	const parts = nodePartsOf(node, 'xid_part');
	const format = tokenPartsOf(node).find((token) => token.kind === 'NUM' || token.kind === 'HEX_NUMBER');
	let formatId: Xid['formatId'] = null;
	if (format !== undefined) formatId = format.kind === 'NUM' ? (buildNumber(ctx, format, format, false) as Xid['formatId']) : buildBinaryValue(ctx, format, [format]) as Xid['formatId'];
	return createNodeOf(node, { kind: 'xid', globalId: buildXidPart(ctx, parts[0]), branch: parts[1] === undefined ? null : buildXidPart(ctx, parts[1]), formatId });
}

const xaActions: Readonly<Record<string, 'start' | 'end' | 'prepare' | 'commit' | 'rollback' | 'recover'>> = {
	START: 'start',
	BEGIN: 'start',
	END: 'end',
	PREPARE: 'prepare',
	COMMIT: 'commit',
	ROLLBACK: 'rollback',
	RECOVER: 'recover',
};

function buildXa(ctx: BuildContext, node: CstNode): SessionStatement {
	const words = wordsOf(node);
	const xid = findNode(node, 'xid');
	let option: 'join' | 'resume' | 'suspend' | 'suspendForMigrate' | 'onePhase' | 'convertXid' | null = null;
	if (words.includes('JOIN')) option = 'join';
	else if (words.includes('RESUME')) option = 'resume';
	else if (words.includes('MIGRATE')) option = 'suspendForMigrate';
	else if (words.includes('SUSPEND')) option = 'suspend';
	else if (words.includes('PHASE')) option = 'onePhase';
	else if (words.includes('CONVERT')) option = 'convertXid';
	return createNodeOf(node, { kind: 'xa', action: xaActions[words[1]], xid: xid === null ? null : buildXid(ctx, xid), option });
}

function buildPrepare(ctx: BuildContext, node: CstNode): SessionStatement {
	const parts = partsOf(node);
	const text = parts[3];
	let value: Extract<SessionStatement, { kind: 'prepare' }>['text'];
	if (isNodePart(text, 'string_constant')) value = buildStringConstant(ctx, text);
	else if (isTokenPart(text, 'USER_VARIABLE')) value = buildUserVariable(ctx, text);
	else if (isTokenPart(text, 'PARAM_MARKER')) value = createNodeOf(text, { kind: 'parameter', number: ctx.parameters.get(text.start) ?? 0 });
	else throw unexpectedNode(node);
	return createNodeOf(node, { kind: 'prepare', name: nameOf(ctx, nodeOf(node, 'identifier')), text: value });
}

function buildExecute(ctx: BuildContext, node: CstNode): SessionStatement {
	return createNodeOf(node, {
		kind: 'execute',
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		variables: tokenPartsOf(node)
			.filter((token) => token.kind === 'USER_VARIABLE')
			.map((token) => buildUserVariable(ctx, token)),
	});
}

const scopes: Readonly<Record<string, SettingVariable['scope']>> = { GLOBAL: 'global', SESSION: 'session', LOCAL: 'session', PERSIST: 'persist', PERSIST_ONLY: 'persistOnly' };

/** The value of SET: an expression, DEFAULT, or a reserved word such as ON, which is a name there. */
function buildSetValue(ctx: BuildContext, node: CstNode): SetValue {
	if (node.kind === 'expression') return buildExpression(ctx, node);
	const part = partsOf(node)[0];
	if (isNodePart(part, 'expression')) return buildExpression(ctx, part);
	if (isTokenPart(part, 'DEFAULT')) return createNodeOf(node, { kind: 'default' });
	// A reserved word as the value is a keyword, so its case adds nothing.
	if (part.type === 'token') return createNodeOf(node, { kind: 'columnReference', name: [part.kind] });
	throw unexpectedNode(node);
}

export function buildSettingName(ctx: BuildContext, node: CstNode): string[] {
	const names = nodePartsOf(node, 'identifier').map((part) => nameOf(ctx, part));
	if (names.length > 0) return names;
	return [textOf(ctx.source, tokenPartsOf(node)[0])];
}

/** One `set_assignment`. */
function buildSetAssignment(ctx: BuildContext, node: CstNode): SetAssignment {
	const parts = partsOf(node);
	const first = parts[0];
	const value = parts[parts.length - 1];
	if (isTokenPart(first, 'NAMES')) {
		const names = nodePartsOf(node, 'encoding_name');
		return createNodeOf(node, { kind: 'setNames', characterSet: names[0] === undefined ? null : encodingNameOf(ctx, names[0]), collation: names[1] === undefined ? null : encodingNameOf(ctx, names[1]) });
	}
	if (isTokenPart(first, 'CHARACTER', 'CHAR', 'CHARSET')) {
		const name = findNode(node, 'encoding_name');
		return createNodeOf(node, { kind: 'setCharacterSet', characterSet: name === null ? null : encodingNameOf(ctx, name) });
	}
	if (value.type !== 'node') throw unexpectedNode(node);
	const setValue = buildSetValue(ctx, value);
	let variable: VariableSetting['variable'];
	if (isTokenPart(first, 'USER_VARIABLE')) variable = buildUserVariable(ctx, first);
	else if (isTokenPart(first, 'AT_SIGN')) variable = createNodeOf(first, { kind: 'userVariable', name: '' });
	else if (isTokenPart(first, 'AT_AT')) {
		const name = nodeOf(node, 'column_ref');
		const parts = qualifiedNameOf(ctx, name);
		const scope = parts.length > 1 ? scopes[parts[0].toUpperCase()] : undefined;
		variable = createNodeOfAt(node, first.start, name.end, { kind: 'settingVariable', scope: scope ?? null, name: scope === undefined ? parts : parts.slice(1) });
	} else {
		const scopeNode = findNode(node, 'variable_scope');
		const nameNode = nodeOf(node, 'variable_name');
		const name = buildSettingName(ctx, nameNode);
		const start = scopeNode?.start ?? nameNode.start;
		if (scopeNode === null && name.length === 1 && ctx.localNames.has(name[0].toLowerCase())) variable = createNodeOf(nameNode, { kind: 'localVariable', name: name[0] });
		// The manual page "Trigger Syntax and Examples": SET NEW.col = value changes the new row, and NEW and OLD ignore the case.
		else if (scopeNode === null && name.length === 2 && ctx.isTriggerBody && /^(new|old)$/i.test(name[0])) variable = createNodeOf(nameNode, { kind: 'columnReference', name });
		else variable = createNodeOfAt(node, start, nameNode.end, { kind: 'settingVariable', scope: scopeNode === null ? null : scopes[tokenPartsOf(scopeNode)[0].kind], name });
	}
	return createNodeOf(node, { kind: 'variableSetting', variable, value: setValue });
}

/** The assignments of `set_assignment` among the parts of a node, such as SET or INSTALL COMPONENT ... SET. */
export function buildSetAssignments(ctx: BuildContext, node: CstNode): SetAssignment[] {
	return nodePartsOf(node, 'set_assignment').map((item) => buildSetAssignment(ctx, item));
}

const isolationLevels: Readonly<Record<string, SetTransaction['isolationLevel']>> = {
	REPEATABLE: 'repeatableRead',
	COMMITTED: 'readCommitted',
	UNCOMMITTED: 'readUncommitted',
	SERIALIZABLE: 'serializable',
};

function buildSet(ctx: BuildContext, node: CstNode): Statement {
	const security = buildSecuritySet(ctx, node);
	if (security !== null) return security;
	const parts = partsOf(node);
	const words = wordsOf(node);
	if (words.includes('TRANSACTION')) {
		const scope = findNode(node, 'variable_scope');
		let isolationLevel: SetTransaction['isolationLevel'] = null;
		let accessMode: SetTransaction['accessMode'] = null;
		for (const property of nodePartsOf(node, 'transaction_property')) {
			const mode = findNode(property, 'transaction_access_mode');
			if (mode !== null) accessMode = wordsOf(mode).includes('ONLY') ? 'readOnly' : 'readWrite';
			else isolationLevel = isolationLevels[wordsOf(property).find((word) => word in isolationLevels) as string];
		}
		return createNodeOf(node, { kind: 'setTransaction', scope: scope === null ? null : scopes[tokenPartsOf(scope)[0].kind], isolationLevel, accessMode });
	}
	if (isTokenPart(parts[1], 'PASSWORD')) {
		const password = nodeOf(node, 'new_password');
		const account = findNode(node, 'account_name');
		const change = findNode(password, 'password_change');
		const strings = nodePartsOf(password, 'string_constant');
		const current = change === null ? null : findNode(change, 'string_constant');
		return createNodeOf(node, {
			kind: 'setPassword',
			account: account === null ? null : buildAccountName(ctx, account),
			password: strings[0] === undefined ? null : buildStringConstant(ctx, strings[0]),
			isRandom: wordsOf(password).includes('RANDOM'),
			currentPassword: current === null ? null : buildStringConstant(ctx, current),
			isRetainingCurrent: findNode(password, 'retain_password') !== null || (change !== null && findNode(change, 'retain_password') !== null),
		});
	}
	return createNodeOf(node, { kind: 'setVariables', assignments: buildSetAssignments(ctx, node) });
}

function buildCall(ctx: BuildContext, node: CstNode): SessionStatement {
	const list = findNode(node, 'expression_list');
	return createNodeOf(node, { kind: 'call', name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')), arguments: list === null ? [] : buildExpressionList(ctx, list) });
}

const comparisonPositions: Readonly<Record<string, '=' | '<=' | '>=' | '<' | '>'>> = { '=': '=', LESS_OR_EQUAL: '<=', GREATER_OR_EQUAL: '>=', '<': '<', '>': '>' };

function buildHandler(ctx: BuildContext, node: CstNode): SessionStatement {
	const table = qualifiedNameOf(ctx, nodeOf(node, 'qualified_name'));
	const words = wordsOf(node);
	if (words.includes('OPEN')) return createNodeOf(node, { kind: 'handlerOpen', table, alias: buildAlias(ctx, findNode(node, 'alias_clause')) });
	if (words.includes('CLOSE')) return createNodeOf(node, { kind: 'handlerClose', table });
	const position = nodeOf(node, 'handler_position');
	const index = findNode(position, 'identifier');
	const token = tokenPartsOf(position).find((item) => item.kind !== '(' && item.kind !== ')' && item.kind !== ',') as CstToken;
	const values = findNode(position, 'expression_list');
	const where = findNode(node, 'where_clause');
	const limit = findNode(node, 'select_limit');
	const range = limit === null ? null : buildLimit(ctx, limit);
	return createNodeOf(node, {
		kind: 'handlerRead',
		table,
		index: index === null ? null : nameOf(ctx, index),
		position: comparisonPositions[token.kind] ?? (token.kind.toLowerCase() as 'first' | 'next' | 'prev' | 'last'),
		values: values === null ? [] : buildExpressionList(ctx, values),
		where: where === null ? null : optionalExpression(ctx, where),
		limit: range?.limit ?? null,
		offset: range?.offset ?? null,
	});
}

function buildLoad(ctx: BuildContext, node: CstNode): LoadData {
	const parts = partsOf(node);
	const words = wordsOf(node);
	const priority = findNode(node, 'load_priority');
	const duplicates = findNode(node, 'load_duplicates');
	const source = nodeOf(node, 'load_source');
	const location = nodeOf(source, 'load_location');
	const locationParts = partsOf(location);
	const file = locationParts[0];
	let sourceValue: LoadData['source'];
	if (isNodePart(file, 'string_constant')) sourceValue = buildStringConstant(ctx, file);
	else {
		const list = findNode(location, 'expression_list');
		const close = locationParts.find((part) => isTokenPart(part, ')')) as CstToken;
		sourceValue = createNodeOfAt(location, file.start, close.end, {
			kind: 'functionCall',
			name: [textOf(ctx.source, file as CstToken)],
			arguments: list === null ? [] : buildExpressionList(ctx, list),
			hasStar: false,
			isDistinct: false,
			orderBy: [],
			over: null,
			separator: null,
			characterSet: null,
			nullTreatment: null,
			isAbsentOnNull: false,
			isFromLast: false,
		});
	}
	const count = locationParts.find((part, index) => isTokenPart(part, 'NUM') && isTokenPart(locationParts[index - 1], 'COUNT'));
	const partitions = findNode(node, 'name_list_in_parentheses');
	const encoding = findNode(node, 'encoding_name');
	const rowTagIndex = parts.findIndex((part) => isTokenPart(part, 'IDENTIFIED'));
	const ignoreIndex = parts.findIndex((part) => isTokenPart(part, 'IGNORE'));
	const set = findNode(node, 'set_clause_list');
	return createNodeOf(node, {
		kind: 'loadData',
		format: words.includes('XML') ? 'xml' : 'data',
		priority: priority === null ? null : wordsOf(priority).includes('CONCURRENT') ? 'concurrent' : 'lowPriority',
		isLocal: words.includes('LOCAL'),
		sourceType: tokenPartsOf(nodeOf(source, 'load_source_kind'))[0].kind.toLowerCase() as LoadData['sourceType'],
		source: sourceValue,
		fileCount: count === undefined ? null : Number(textOf(ctx.source, count as CstToken)),
		isInPrimaryKeyOrder: wordsOf(location).includes('ORDER'),
		duplicates: duplicates === null ? null : wordsOf(duplicates).includes('REPLACE') ? 'replace' : 'ignore',
		table: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		partitions: partitions === null ? [] : nameListOf(ctx, partitions),
		characterSet: encoding === null ? null : encodingNameOf(ctx, encoding),
		rowTag: rowTagIndex < 0 ? null : buildStringConstant(ctx, parts[rowTagIndex + 2] as CstNode),
		options: buildExportOptions(ctx, node),
		ignoreLines:
			ignoreIndex < 0
				? null
				: createNodeOfAt(node, parts[ignoreIndex].start, parts[ignoreIndex + 2].end, {
						kind: 'ignoreLines',
						count: Number(textOf(ctx.source, parts[ignoreIndex + 1] as CstToken)),
						unit: isTokenPart(parts[ignoreIndex + 2], 'ROWS') ? 'rows' : 'lines',
					}),
		columns: parts.flatMap((part): (ColumnReference | UserVariable)[] => {
			if (isNodePart(part, 'column_ref')) return [buildColumnReference(ctx, part) as ColumnReference];
			if (isTokenPart(part, 'USER_VARIABLE')) return [buildUserVariable(ctx, part)];
			return [];
		}),
		assignments: set === null ? [] : buildSetClauses(ctx, set),
		settings: nodePartsOf(node, 'bulk_load_setting').map((setting): BulkLoadSetting => {
			const value = nodeOf(setting, 'replication_value');
			return createNodeOf(setting, { kind: 'bulkLoadSetting', name: tokenPartsOf(setting)[0].kind.toLowerCase() as BulkLoadSetting['name'], value: buildReplicationScalar(ctx, value) });
		}),
	});
}

/** A number or a word of `replication_value`, as the value of a setting of a bulk load. */
function buildReplicationScalar(ctx: BuildContext, node: CstNode): Expression {
	const part = partsOf(node)[0];
	if (isTokenPart(part, 'NUM', 'DECIMAL_NUMBER', 'FLOAT_NUMBER')) return buildNumber(ctx, node, part, false);
	if (isTokenPart(part, 'NULL')) return createNodeOf(node, { kind: 'nullLiteral' });
	if (isNodePart(part, 'account_name')) {
		const account = partsOf(part)[0];
		if (isTokenPart(account, 'STRING_LITERAL')) return buildStringToken(ctx, account);
		return createNodeOf(node, { kind: 'columnReference', name: [account.type === 'token' ? textOf(ctx.source, account) : nameOf(ctx, account)] });
	}
	if (part.type === 'token') return createNodeOf(node, { kind: 'columnReference', name: [textOf(ctx.source, part)] });
	throw unexpectedNode(node);
}

function buildClone(ctx: BuildContext, node: CstNode): CloneLocal | CloneInstance {
	const strings = nodePartsOf(node, 'string_constant').map((item) => buildStringConstant(ctx, item));
	const words = wordsOf(node);
	if (words.includes('LOCAL')) return createNodeOf(node, { kind: 'cloneLocal', directory: strings[0] });
	const port = tokenPartsOf(node).find((token) => token.kind === 'NUM') as CstToken;
	return createNodeOf(node, {
		kind: 'cloneInstance',
		account: buildAccountName(ctx, nodeOf(node, 'account_name')),
		port: Number(textOf(ctx.source, port)),
		password: strings[0],
		directory: strings[1] ?? null,
		isSslRequired: words.includes('SSL') ? !words.includes('NO') : null,
	});
}

/** The statements of `session_statements` without a rule of their own, by their first words. */
export function buildInlineSessionStatement(ctx: BuildContext, node: CstNode): SessionStatement | null {
	const parts = partsOf(node);
	const first = (parts[0] as CstToken).kind;
	const second = parts[1];
	switch (first) {
		case 'SAVEPOINT':
			return createNodeOf(node, { kind: 'savepoint', name: nameOf(ctx, nodeOf(node, 'identifier')) });
		case 'RELEASE':
			return createNodeOf(node, { kind: 'releaseSavepoint', name: nameOf(ctx, nodeOf(node, 'identifier')) });
		case 'DEALLOCATE':
		case 'DROP':
			return isTokenPart(second, 'PREPARE') ? createNodeOf(node, { kind: 'deallocate', name: nameOf(ctx, nodeOf(node, 'identifier')) }) : null;
		case 'DO':
			return createNodeOf(node, { kind: 'doExpressions', expressions: buildDoItems(ctx, node) });
		case 'IMPORT':
			return createNodeOf(node, { kind: 'importTable', files: nodePartsOf(node, 'string_constant').map((item) => buildStringConstant(ctx, item)) });
		case 'USE':
			return createNodeOf(node, { kind: 'use', database: nameOf(ctx, nodeOf(node, 'identifier')) });
		case 'HELP': {
			const topic = parts[1];
			return createNodeOf(node, { kind: 'help', topic: isNodePart(topic, 'string_constant') ? buildStringConstant(ctx, topic).value : nameOf(ctx, topic) });
		}
		case 'BINLOG':
			return createNodeOf(node, { kind: 'binlog', event: buildStringConstant(ctx, nodeOf(node, 'string_constant')) });
	}
	return null;
}

function optionalExpression(ctx: BuildContext, node: CstNode): Expression | null {
	const expression = findNode(node, 'expression');
	return expression === null ? null : buildExpression(ctx, expression);
}

/** The items of DO: each expression with the alias that follows it. */
function buildDoItems(ctx: BuildContext, node: CstNode): Target[] {
	const items: { expression: CstNode; alias: CstNode | null }[] = [];
	const pending: CstElement[] = [...node.children].reverse();
	while (pending.length > 0) {
		const current = pending.pop() as CstElement;
		if (current.type !== 'node') continue;
		if (current.kind === 'expression') items.push({ expression: current, alias: null });
		else if (current.kind === 'target_alias') items[items.length - 1].alias = current;
		else if (current.kind.startsWith('statement_')) for (let index = current.children.length - 1; index >= 0; index--) pending.push(current.children[index]);
	}
	return items.map(({ expression, alias }) =>
		createNodeOfAt(expression, expression.start, alias?.end ?? expression.end, { kind: 'target', expression: buildExpression(ctx, expression), alias: alias === null ? null : aliasOf(ctx, alias) }),
	);
}

export const sessionBuilders = {
	start_transaction: buildStartTransaction,
	commit_statement: (ctx: BuildContext, node: CstNode) => createNodeOf(node, { kind: 'commitTransaction', ...completionOf(node) }),
	rollback_statement: buildRollback,
	lock_statement: buildLock,
	unlock_statement: (ctx: BuildContext, node: CstNode) => createNodeOf(node, { kind: 'unlock', target: wordsOf(node).includes('INSTANCE') ? 'instance' : 'tables' }),
	xa_statement: buildXa,
	prepare_statement: buildPrepare,
	execute_statement: buildExecute,
	set_statement: buildSet,
	call_statement: buildCall,
	handler_statement: buildHandler,
	load_statement: buildLoad,
	clone_statement: buildClone,
};
