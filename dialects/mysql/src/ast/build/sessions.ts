import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import { matchProduction } from '../../../../../shared/ast/cst.ts';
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
	SettingVariable,
	SetTransaction,
	SetValue,
	TableLock,
	VariableSetting,
	Xid,
} from '../types/sessions.ts';
import type { Statement } from '../types/statement.ts';
import { buildSetClauses } from './dml.ts';
import {
	aliasOf,
	buildBinaryValue,
	buildColumnReference,
	buildExpression,
	buildExpressionList,
	buildNumber,
	buildUserVariable,
} from './expressions.ts';
import { buildStringConstant, buildStringToken, encodingNameOf, nameListOf, nameOf, qualifiedNameOf } from './names.ts';
import { buildAlias, buildExportOptions, buildLimit } from './queries.ts';
import { buildAccountName, buildSecuritySet } from './security.ts';

/** The completion of COMMIT and ROLLBACK: `AND [NO] CHAIN` and `[NO] RELEASE`. */
function completionOf(
	node: CstNodes['rollback_statement' | 'commit_statement'],
): { isChained: boolean | null; hasRelease: boolean | null } {
	const chain = findNode(node, 'transaction_chain');
	const release = findNode(node, 'transaction_release');
	return {
		isChained: chain === null ? null : !wordsOf(chain).includes('NO'),
		hasRelease: release === null ? null : !wordsOf(release).includes('NO'),
	};
}

function buildStartTransaction(ctx: BuildContext, node: CstNodes['start_transaction']): BeginTransaction {
	let isReadOnly: BeginTransaction['isReadOnly'] = null;
	let hasConsistentSnapshot = false;
	for (const characteristic of nodePartsOf(node, 'transaction_characteristic')) {
		const mode = findNode(characteristic, 'transaction_access_mode');
		if (mode === null) hasConsistentSnapshot = true;
		else isReadOnly = wordsOf(mode).includes('ONLY');
	}
	return createNodeOf(node, { kind: 'beginTransaction', hasConsistentSnapshot, isReadOnly });
}

function buildRollback(ctx: BuildContext, node: CstNodes['rollback_statement']): SessionStatement {
	const savepoint = findNode(node, 'identifier');
	if (savepoint !== null) return createNodeOf(node, { kind: 'rollbackToSavepoint', name: nameOf(ctx, savepoint) });
	return createNodeOf(node, { kind: 'rollbackTransaction', ...completionOf(node) });
}

const lockKinds: Readonly<Record<string, TableLock['lock']>> = { READ: 'read', WRITE: 'write' };

function buildLock(ctx: BuildContext, node: CstNodes['lock_statement']): SessionStatement {
	if (wordsOf(node).includes('INSTANCE')) return createNodeOf(node, { kind: 'lockInstance' });
	const tables = nodePartsOf(node, 'table_lock').map((item): TableLock => {
		const words = wordsOf(item);
		const lock = words.includes('LOCAL')
			? 'readLocal'
			: words.includes('LOW_PRIORITY')
			? 'lowPriorityWrite'
			: lockKinds[words.find((word) => word in lockKinds) as string];
		return createNodeOf(item, {
			kind: 'tableLock',
			table: qualifiedNameOf(ctx, nodeOf(item, 'qualified_name')),
			alias: buildAlias(ctx, findNode(item, 'alias_clause')),
			lock,
		});
	});
	return createNodeOf(node, { kind: 'lockTables', tables });
}

function buildXidPart(ctx: BuildContext, node: CstNodes['xid_part']): Xid['globalId'] {
	const part = partsOf(node)[0];
	if (isNodePart(part, 'string_constant')) return buildStringConstant(ctx, part);
	return buildBinaryValue(ctx, node, [part]);
}

function buildXid(ctx: BuildContext, node: CstNodes['xid']): Xid {
	const parts = nodePartsOf(node, 'xid_part');
	const format = tokenPartsOf(node).find((token) => token.kind === 'NUM' || token.kind === 'HEX_NUMBER');
	let formatId: Xid['formatId'] = null;
	if (format !== undefined) {
		formatId = format.kind === 'NUM'
			? (buildNumber(ctx, format, format, false) as Xid['formatId'])
			: buildBinaryValue(ctx, format, [format]) as Xid['formatId'];
	}
	return createNodeOf(node, {
		kind: 'xid',
		globalId: buildXidPart(ctx, parts[0]),
		branch: parts[1] === undefined ? null : buildXidPart(ctx, parts[1]),
		formatId,
	});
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

function buildXa(ctx: BuildContext, node: CstNodes['xa_statement']): SessionStatement {
	const words = wordsOf(node);
	const xid = findNode(node, 'xid');
	let option: 'join' | 'resume' | 'suspend' | 'suspendForMigrate' | 'onePhase' | 'convertXid' | null = null;
	if (words.includes('JOIN')) option = 'join';
	else if (words.includes('RESUME')) option = 'resume';
	else if (words.includes('MIGRATE')) option = 'suspendForMigrate';
	else if (words.includes('SUSPEND')) option = 'suspend';
	else if (words.includes('PHASE')) option = 'onePhase';
	else if (words.includes('CONVERT')) option = 'convertXid';
	return createNodeOf(node, {
		kind: 'xa',
		action: xaActions[words[1]],
		xid: xid === null ? null : buildXid(ctx, xid),
		option,
	});
}

function buildPrepare(ctx: BuildContext, node: CstNodes['prepare_statement']): SessionStatement {
	const name = nameOf(ctx, node.children[1]);
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'PREPARE identifier FROM string_constant':
			return createNodeOf(node, { kind: 'prepare', name, text: buildStringConstant(ctx, matched.children[3]) });
		case 'PREPARE identifier FROM USER_VARIABLE':
			return createNodeOf(node, { kind: 'prepare', name, text: buildUserVariable(ctx, matched.children[3]) });
		case 'PREPARE identifier FROM PARAM_MARKER': {
			const parameter = matched.children[3];
			return createNodeOf(node, {
				kind: 'prepare',
				name,
				text: createNodeOf(parameter, { kind: 'parameter', number: ctx.parameters.get(parameter.start) ?? 0 }),
			});
		}
	}
}

function buildExecute(ctx: BuildContext, node: CstNodes['execute_statement']): SessionStatement {
	return createNodeOf(node, {
		kind: 'execute',
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		parameters: tokenPartsOf(node)
			.filter((token) => token.kind === 'USER_VARIABLE')
			.map((token) => buildUserVariable(ctx, token)),
	});
}

const scopes: Readonly<Record<string, SettingVariable['scope']>> = {
	GLOBAL: 'global',
	SESSION: 'session',
	LOCAL: 'session',
	PERSIST: 'persist',
	PERSIST_ONLY: 'persistOnly',
};

/** The value of SET: an expression, DEFAULT, or a reserved word such as ON, which is a name there. */
function buildSetValue(ctx: BuildContext, node: CstNodes['expression' | 'set_value']): SetValue {
	if (node.kind === 'expression') return buildExpression(ctx, node);
	const child = node.children[0];
	if (child.type === 'node') return buildExpression(ctx, child);
	if (child.kind === 'DEFAULT') return createNodeOf(node, { kind: 'default' });
	// A reserved word as the value is a keyword, so its case adds nothing.
	return createNodeOf(node, { kind: 'columnReference', name: [child.kind] });
}

export function buildSettingName(ctx: BuildContext, node: CstNodes['variable_name']): string[] {
	const names = nodePartsOf(node, 'identifier').map((part) => nameOf(ctx, part));
	if (names.length > 0) return names;
	return [textOf(ctx.source, tokenPartsOf(node)[0])];
}

/** The setting or the variable that `variable_name` names after an optional scope. */
function buildNamedVariable(
	ctx: BuildContext,
	node: CstNodes['set_assignment'],
	scope: CstNodes['variable_scope'] | null,
	nameNode: CstNodes['variable_name'],
): VariableSetting['variable'] {
	const name = buildSettingName(ctx, nameNode);
	if (scope !== null) {
		return createNodeOfAt(node, scope.start, nameNode.end, {
			kind: 'settingVariable',
			scope: scopes[scope.children[0].kind],
			name,
		});
	}
	if (name.length === 1 && ctx.localNames.has(name[0].toLowerCase())) {
		return createNodeOf(nameNode, { kind: 'localVariable', name: name[0] });
	}
	// The manual page "Trigger Syntax and Examples": SET NEW.col = value changes the new row, and NEW and OLD ignore the case.
	if (name.length === 2 && ctx.isTriggerBody && /^(new|old)$/i.test(name[0])) {
		return createNodeOf(nameNode, { kind: 'columnReference', name });
	}
	return createNodeOfAt(node, nameNode.start, nameNode.end, { kind: 'settingVariable', scope: null, name });
}

/** One `set_assignment`. */
function buildSetAssignment(ctx: BuildContext, node: CstNodes['set_assignment']): SetAssignment {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'NAMES DEFAULT':
			return createNodeOf(node, { kind: 'setNames', characterSet: null, collation: null });
		case 'NAMES encoding_name set_assignment_optional_COLLATE_encoding_name': {
			const collation = matched.children[2].children[1];
			return createNodeOf(node, {
				kind: 'setNames',
				characterSet: encodingNameOf(ctx, matched.children[1]),
				collation: collation === undefined ? null : encodingNameOf(ctx, collation),
			});
		}
		case 'CHARACTER SET DEFAULT':
		case 'CHAR SET DEFAULT':
		case 'CHARSET DEFAULT':
			return createNodeOf(node, { kind: 'setCharacterSet', characterSet: null });
		case 'CHARACTER SET encoding_name':
		case 'CHAR SET encoding_name':
			return createNodeOf(node, { kind: 'setCharacterSet', characterSet: encodingNameOf(ctx, matched.children[2]) });
		case 'CHARSET encoding_name':
			return createNodeOf(node, { kind: 'setCharacterSet', characterSet: encodingNameOf(ctx, matched.children[1]) });
		case 'USER_VARIABLE = expression':
		case 'USER_VARIABLE ASSIGN expression':
			return createNodeOf(node, {
				kind: 'variableSetting',
				variable: buildUserVariable(ctx, matched.children[0]),
				value: buildSetValue(ctx, matched.children[2]),
			});
		case 'AT_SIGN = expression':
		case 'AT_SIGN ASSIGN expression':
			return createNodeOf(node, {
				kind: 'variableSetting',
				variable: createNodeOf(matched.children[0], { kind: 'userVariable', name: '' }),
				value: buildSetValue(ctx, matched.children[2]),
			});
		case 'AT_AT column_ref = set_value':
		case 'AT_AT column_ref ASSIGN set_value': {
			const [sign, name, , value] = matched.children;
			const parts = qualifiedNameOf(ctx, name);
			const scope = parts.length > 1 ? scopes[parts[0].toUpperCase()] : undefined;
			const variable = createNodeOfAt(node, sign.start, name.end, {
				kind: 'settingVariable',
				scope: scope ?? null,
				name: scope === undefined ? parts : parts.slice(1),
			});
			return createNodeOf(node, { kind: 'variableSetting', variable, value: buildSetValue(ctx, value) });
		}
		case 'variable_name = set_value':
		case 'variable_name ASSIGN set_value':
			return createNodeOf(node, {
				kind: 'variableSetting',
				variable: buildNamedVariable(ctx, node, null, matched.children[0]),
				value: buildSetValue(ctx, matched.children[2]),
			});
		case 'variable_scope variable_name = set_value':
		case 'variable_scope variable_name ASSIGN set_value':
			return createNodeOf(node, {
				kind: 'variableSetting',
				variable: buildNamedVariable(ctx, node, matched.children[0], matched.children[1]),
				value: buildSetValue(ctx, matched.children[3]),
			});
	}
}

/** The assignments of `set_assignment` among the parts of a node, such as SET or INSTALL COMPONENT ... SET. */
export function buildSetAssignments(ctx: BuildContext, node: CstNodes['set_statement' | 'statement']): SetAssignment[] {
	return nodePartsOf(node, 'set_assignment').map((item) => buildSetAssignment(ctx, item));
}

const isolationLevels: Readonly<Record<string, SetTransaction['isolationLevel']>> = {
	REPEATABLE: 'repeatableRead',
	COMMITTED: 'readCommitted',
	UNCOMMITTED: 'readUncommitted',
	SERIALIZABLE: 'serializable',
};

function buildSet(ctx: BuildContext, node: CstNodes['set_statement']): Statement {
	const security = buildSecuritySet(ctx, node);
	if (security !== null) return security;
	const parts = partsOf(node);
	const words = wordsOf(node);
	if (words.includes('TRANSACTION')) {
		const scope = findNode(node, 'variable_scope');
		let isolationLevel: SetTransaction['isolationLevel'] = null;
		let isReadOnly: SetTransaction['isReadOnly'] = null;
		for (const property of nodePartsOf(node, 'transaction_property')) {
			const mode = findNode(property, 'transaction_access_mode');
			if (mode !== null) isReadOnly = wordsOf(mode).includes('ONLY');
			else isolationLevel = isolationLevels[wordsOf(property).find((word) => word in isolationLevels) as string];
		}
		return createNodeOf(node, {
			kind: 'setTransaction',
			scope: scope === null ? null : scopes[tokenPartsOf(scope)[0].kind],
			isolationLevel,
			isReadOnly,
		});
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
			isRetainingCurrent: change !== null && findNode(change, 'retain_password') !== null,
		});
	}
	return createNodeOf(node, { kind: 'setVariables', assignments: buildSetAssignments(ctx, node) });
}

function buildCall(ctx: BuildContext, node: CstNodes['call_statement']): SessionStatement {
	const list = findNode(node, 'expression_list');
	return createNodeOf(node, {
		kind: 'call',
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		arguments: list === null ? [] : buildExpressionList(ctx, list),
	});
}

const comparisonPositions: Readonly<Record<string, '=' | '<=' | '>=' | '<' | '>'>> = {
	'=': '=',
	LESS_OR_EQUAL: '<=',
	GREATER_OR_EQUAL: '>=',
	'<': '<',
	'>': '>',
};

function buildHandler(ctx: BuildContext, node: CstNodes['handler_statement']): SessionStatement {
	const table = qualifiedNameOf(ctx, nodeOf(node, 'qualified_name'));
	const words = wordsOf(node);
	if (words.includes('OPEN')) {
		return createNodeOf(node, { kind: 'handlerOpen', table, alias: buildAlias(ctx, findNode(node, 'alias_clause')) });
	}
	if (words.includes('CLOSE')) return createNodeOf(node, { kind: 'handlerClose', table });
	const position = nodeOf(node, 'handler_position');
	const index = findNode(position, 'identifier');
	const token = tokenPartsOf(position)[0];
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

function buildLoad(ctx: BuildContext, node: CstNodes['load_statement']): LoadData {
	const parts = partsOf(node);
	const words = wordsOf(node);
	const priority = findNode(node, 'load_priority');
	const duplicates = findNode(node, 'load_duplicates');
	const source = nodeOf(node, 'load_source');
	const location = nodeOf(source, 'load_location');
	const file = location.children[0];
	let sourceValue: LoadData['source'];
	if (file.type === 'node') sourceValue = buildStringConstant(ctx, file);
	else {
		const list = findNode(location, 'expression_list');
		sourceValue = createNodeOfAt(location, file.start, tokenOf(location, ')').end, {
			kind: 'functionCall',
			name: [textOf(ctx.source, file)],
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
	const count = tokenPartsOf(location).find((token) => token.kind === 'NUM');
	const partitions = findNode(node, 'name_list_in_parentheses');
	const encoding = findNode(node, 'encoding_name');
	const rowTag = findNode(node, 'string_constant');
	const ignoreIndex = parts.findIndex((part) => isTokenPart(part, 'IGNORE'));
	const set = findNode(node, 'set_clause_list');
	return createNodeOf(node, {
		kind: 'loadData',
		format: words.includes('XML') ? 'xml' : 'data',
		priority: priority === null ? null : wordsOf(priority).includes('CONCURRENT') ? 'concurrent' : 'lowPriority',
		isLocal: words.includes('LOCAL'),
		sourceType: tokenPartsOf(nodeOf(source, 'load_source_kind'))[0].kind.toLowerCase() as LoadData['sourceType'],
		source: sourceValue,
		fileCount: count === undefined ? null : Number(textOf(ctx.source, count)),
		isInPrimaryKeyOrder: wordsOf(location).includes('ORDER'),
		duplicates: duplicates === null ? null : wordsOf(duplicates).includes('REPLACE') ? 'replace' : 'ignore',
		table: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		partitions: partitions === null ? [] : nameListOf(ctx, partitions),
		characterSet: encoding === null ? null : encodingNameOf(ctx, encoding),
		rowTag: rowTag === null ? null : buildStringConstant(ctx, rowTag),
		options: buildExportOptions(ctx, node),
		ignoreLines: ignoreIndex < 0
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
			return createNodeOf(setting, {
				kind: 'bulkLoadSetting',
				name: tokenPartsOf(setting)[0].kind.toLowerCase() as BulkLoadSetting['name'],
				value: buildReplicationScalar(ctx, value),
			});
		}),
	});
}

/** A number or a word of `replication_value`, as the value of a setting of a bulk load. */
function buildReplicationScalar(ctx: BuildContext, node: CstNodes['replication_value']): Expression {
	const part = partsOf(node)[0];
	if (isTokenPart(part, 'NUM', 'DECIMAL_NUMBER', 'FLOAT_NUMBER')) return buildNumber(ctx, node, part, false);
	if (isTokenPart(part, 'NULL')) return createNodeOf(node, { kind: 'nullLiteral' });
	if (isNodePart(part, 'account_name')) {
		const account = partsOf(part)[0];
		if (isTokenPart(account, 'STRING_LITERAL')) return buildStringToken(ctx, account);
		return createNodeOf(node, {
			kind: 'columnReference',
			name: [account.type === 'token' ? textOf(ctx.source, account) : nameOf(ctx, account)],
		});
	}
	return createNodeOf(node, { kind: 'columnReference', name: [textOf(ctx.source, part)] });
}

function buildClone(ctx: BuildContext, node: CstNodes['clone_statement']): CloneLocal | CloneInstance {
	const strings = nodePartsOf(node, 'string_constant').map((item) => buildStringConstant(ctx, item));
	const words = wordsOf(node);
	if (words.includes('LOCAL')) return createNodeOf(node, { kind: 'cloneLocal', directory: strings[0] });
	return createNodeOf(node, {
		kind: 'cloneInstance',
		account: buildAccountName(ctx, nodeOf(node, 'account_name')),
		port: Number(textOf(ctx.source, tokenOf(node, 'NUM'))),
		password: strings[0],
		directory: strings[1] ?? null,
		isSslRequired: words.includes('SSL') ? !words.includes('NO') : null,
	});
}

/** The statements of `session_statements` without a rule of their own. */
export function buildInlineSessionStatement(ctx: BuildContext, node: CstNodes['statement']): SessionStatement | null {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'SAVEPOINT identifier':
			return createNodeOf(node, { kind: 'savepoint', name: nameOf(ctx, matched.children[1]) });
		case 'RELEASE SAVEPOINT identifier':
			return createNodeOf(node, { kind: 'releaseSavepoint', name: nameOf(ctx, matched.children[2]) });
		case 'DEALLOCATE PREPARE identifier':
		case 'DROP PREPARE identifier':
			return createNodeOf(node, { kind: 'deallocate', name: nameOf(ctx, matched.children[2]) });
		case 'DO statement_expression_optional_list':
			return createNodeOf(node, { kind: 'doExpressions', expressions: buildDoItems(ctx, matched) });
		case 'IMPORT TABLE FROM statement_string_constant_list':
			return createNodeOf(node, {
				kind: 'importTable',
				files: nodePartsOf(matched, 'string_constant').map((item) => buildStringConstant(ctx, item)),
			});
		case 'USE identifier':
			return createNodeOf(node, { kind: 'use', database: nameOf(ctx, matched.children[1]) });
		case 'HELP string_constant':
			return createNodeOf(node, { kind: 'help', topic: buildStringConstant(ctx, matched.children[1]).value });
		case 'HELP identifier':
			return createNodeOf(node, { kind: 'help', topic: nameOf(ctx, matched.children[1]) });
		case 'BINLOG string_constant':
			return createNodeOf(node, { kind: 'binlog', event: buildStringConstant(ctx, matched.children[1]) });
		default:
			return null;
	}
}

function optionalExpression(ctx: BuildContext, node: CstNodes['where_clause']): Expression | null {
	const expression = findNode(node, 'expression');
	return expression === null ? null : buildExpression(ctx, expression);
}

/** The items of DO: each expression with the alias that follows it. */
function buildDoItems(ctx: BuildContext, node: CstNodes['statement']): Target[] {
	const items: { expression: CstNodes['expression']; alias: CstNodes['target_alias'] | null }[] = [];
	for (const part of partsOf(node)) {
		if (isNodePart(part, 'expression')) items.push({ expression: part, alias: null });
		else if (isNodePart(part, 'statement_expression_optional_list_optional_target_alias')) {
			items[items.length - 1].alias = part.children[0] ?? null;
		}
	}
	return items.map(({ expression, alias }) =>
		createNodeOfAt(expression, expression.start, alias?.end ?? expression.end, {
			kind: 'target',
			expression: buildExpression(ctx, expression),
			alias: alias === null ? null : aliasOf(ctx, alias),
		})
	);
}

export const sessionBuilders = {
	start_transaction: buildStartTransaction,
	commit_statement: (ctx: BuildContext, node: CstNodes['commit_statement']) =>
		createNodeOf(node, { kind: 'commitTransaction', ...completionOf(node) }),
	rollback_statement: buildRollback,
	lock_statement: buildLock,
	unlock_statement: (ctx: BuildContext, node: CstNodes['unlock_statement']) =>
		createNodeOf(node, { kind: 'unlock', target: wordsOf(node).includes('INSTANCE') ? 'instance' : 'tables' }),
	xa_statement: buildXa,
	prepare_statement: buildPrepare,
	execute_statement: buildExecute,
	set_statement: buildSet,
	call_statement: buildCall,
	handler_statement: buildHandler,
	load_statement: buildLoad,
	clone_statement: buildClone,
};
