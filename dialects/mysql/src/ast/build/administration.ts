import type { CstElement, CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { createNodeOf, createNodeOfAt, descendantsOf, findNode, isNodePart, isTokenPart, nodeOf, nodePartsOf, partsOf, tokenPartsOf, wordsOf, type BuildContext } from '../cst.ts';
import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import type {
	AdministrationStatement,
	ChangeReplication,
	FlushOption,
	KeyCacheTable,
	ReplicationList,
	ReplicationOption,
	ResetTarget,
	Show,
	ShowObject,
} from '../types/administration.ts';
import type { ExplainableStatement } from '../types/statement.ts';
import { buildExpression, buildNumber, buildUserVariable } from './expressions.ts';
import { buildDelete, buildInsert, buildUpdate } from './dml.ts';
import { buildStringConstant, buildStringToken, nameListOf, nameOf, qualifiedNameOf, stringOf } from './names.ts';
import { buildLimit, buildSelectStatement } from './queries.ts';
import { buildAccountList, buildAccountName, camelCaseOf, hasIfExistsOf, hasIfNotExistsOf } from './security.ts';
import { buildSetAssignments, buildSettingName } from './sessions.ts';

/** The channel of `channel_clause`, or null. */
function channelOf(ctx: BuildContext, node: CstNode | null): string | null {
	if (node === null) return null;
	const name = partsOf(node)[2];
	return isTokenPart(name, 'STRING_LITERAL') ? stringOf(ctx, name) : nameOf(ctx, name);
}

/** The listings of SHOW by their words. */
const showObjects: Readonly<Record<string, ShowObject>> = {
	STATUS: 'status',
	VARIABLES: 'variables',
	TABLES: 'tables',
	'TABLE STATUS': 'tableStatus',
	'OPEN TABLES': 'openTables',
	DATABASES: 'databases',
	SCHEMAS: 'databases',
	'CHARACTER SET': 'characterSet',
	CHARSET: 'characterSet',
	COLLATION: 'collation',
	EVENTS: 'events',
	TRIGGERS: 'triggers',
	'FUNCTION STATUS': 'functionStatus',
	'PROCEDURE STATUS': 'procedureStatus',
	'LIBRARY STATUS': 'libraryStatus',
	PLUGINS: 'plugins',
	PRIVILEGES: 'privileges',
	PROCESSLIST: 'processlist',
	ENGINES: 'engines',
	PROFILES: 'profiles',
	COLUMNS: 'columns',
	FIELDS: 'columns',
	INDEX: 'indexes',
	INDEXES: 'indexes',
	KEYS: 'indexes',
	'BINARY LOGS': 'binaryLogs',
	'MASTER LOGS': 'binaryLogs',
	'BINARY LOG STATUS': 'binaryLogStatus',
	'MASTER STATUS': 'masterStatus',
	'REPLICA STATUS': 'replicaStatus',
	'SLAVE STATUS': 'replicaStatus',
	REPLICAS: 'replicas',
	'SLAVE HOSTS': 'replicas',
	'FUNCTION CODE': 'functionCode',
	'PROCEDURE CODE': 'procedureCode',
};

/** The limit and the offset of a `select_limit` among the parts, or nulls. */
function limitOf(ctx: BuildContext, node: CstNode): { limit: ReturnType<typeof buildLimit>['limit'] | null; offset: ReturnType<typeof buildLimit>['offset'] } {
	const limit = findNode(node, 'select_limit');
	return limit === null ? { limit: null, offset: null } : buildLimit(ctx, limit);
}

function buildShowListing(ctx: BuildContext, node: CstNode): Show {
	const listing = nodeOf(node, 'show_listing');
	const listingWords = wordsOf(listing);
	const words = listingWords.filter((word) => word !== 'FROM' && word !== 'IN');
	const modifiers = findNode(node, 'show_modifier_list');
	const modifierWords = modifiers === null ? [] : wordsOf(modifiers);
	const source = findNode(node, 'show_source');
	const filter = findNode(node, 'show_filter');
	const table = findNode(listing, 'qualified_name');
	const database = source === null ? null : nameOf(ctx, nodeOf(source, 'identifier'));
	const tableName = table === null ? null : qualifiedNameOf(ctx, table);
	// The manual page "SHOW COLUMNS Statement": `FROM t FROM db` is `FROM db.t`.
	const isColumnsOrIndexes = tableName !== null && database !== null && tableName.length === 1;
	const likeString = filter === null ? null : findNode(filter, 'string_constant');
	const where = filter === null ? null : findNode(filter, 'expression');
	const scope = modifierWords.includes('GLOBAL') ? 'global' : modifierWords.includes('SESSION') || modifierWords.includes('LOCAL') ? 'session' : null;
	const object = showObjects[words.join(' ')] ?? showObjects[words.slice(0, 2).join(' ')];
	if (object === undefined) throw unexpectedNode(node);
	return createNodeOf(node, {
		kind: 'show',
		object,
		scope,
		isFull: modifierWords.includes('FULL'),
		isExtended: modifierWords.includes('EXTENDED'),
		name: isColumnsOrIndexes ? [database, ...tableName] : tableName,
		database: isColumnsOrIndexes ? null : database,
		like: likeString === null ? null : buildStringConstant(ctx, likeString),
		where: where === null ? null : buildExpression(ctx, where),
		channel: channelOf(ctx, findNode(listing, 'channel_clause')),
	});
}

const createObjectTypes: Readonly<Record<string, Extract<AdministrationStatement, { kind: 'showCreate' }>['objectType']>> = {
	DATABASE: 'database',
	SCHEMA: 'database',
	TABLE: 'table',
	VIEW: 'view',
	EVENT: 'event',
	FUNCTION: 'function',
	PROCEDURE: 'procedure',
	TRIGGER: 'trigger',
	LIBRARY: 'library',
	MASKING: 'maskingPolicy',
	USER: 'user',
};

function buildShow(ctx: BuildContext, node: CstNode): AdministrationStatement {
	if (findNode(node, 'show_listing') !== null) return buildShowListing(ctx, node);
	const parts = partsOf(node);
	const words = wordsOf(node);
	const second = words[1];
	if (second === 'CREATE') {
		const name = findNode(node, 'qualified_name') ?? findNode(node, 'identifier');
		const account = findNode(node, 'account_name');
		return createNodeOf(node, {
			kind: 'showCreate',
			objectType: createObjectTypes[words[2]],
			hasIfNotExists: hasIfNotExistsOf(node),
			name: name === null ? null : name.kind === 'identifier' ? [nameOf(ctx, name)] : qualifiedNameOf(ctx, name),
			account: account === null ? null : buildAccountName(ctx, account),
		});
	}
	if ((second === 'FUNCTION' || second === 'PROCEDURE') && words[2] === 'CODE') {
		return createNodeOf(node, {
			kind: 'show',
			object: second === 'FUNCTION' ? 'functionCode' : 'procedureCode',
			scope: null,
			isFull: false,
			isExtended: false,
			name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
			database: null,
			like: null,
			where: null,
			channel: null,
		});
	}
	if (second === 'BINLOG' || second === 'RELAYLOG') {
		const file = findNode(node, 'string_constant');
		const position = parts.find((part, index) => isTokenPart(part, 'NUM') && isTokenPart(parts[index - 1], 'FROM'));
		return createNodeOf(node, {
			kind: 'showLogEvents',
			log: second === 'BINLOG' ? 'binary' : 'relay',
			file: file === null ? null : buildStringConstant(ctx, file),
			position: position === undefined ? null : Number(textOf(ctx.source, position as CstToken)),
			...limitOf(ctx, node),
			channel: channelOf(ctx, findNode(node, 'channel_clause')),
		});
	}
	if (second === 'ENGINE') {
		const engine = findNode(node, 'identifier');
		return createNodeOf(node, { kind: 'showEngine', engine: engine === null ? null : nameOf(ctx, engine), information: words[words.length - 1].toLowerCase() as 'status' | 'mutex' | 'logs' });
	}
	if (second === 'ERRORS' || second === 'WARNINGS' || second === 'COUNT') {
		const word = words.includes('ERRORS') ? 'errors' : 'warnings';
		return createNodeOf(node, { kind: 'showDiagnostics', diagnostics: word, isCount: second === 'COUNT', ...limitOf(ctx, node) });
	}
	if (second === 'GRANTS') {
		const accounts = nodePartsOf(node, 'account_name');
		return createNodeOf(node, { kind: 'showGrants', account: accounts[0] === undefined ? null : buildAccountName(ctx, accounts[0]), roles: buildAccountList(ctx, findNode(node, 'account_list')).concat(accounts.slice(1).map((item) => buildAccountName(ctx, item))) });
	}
	if (second === 'PROFILE') {
		const query = parts.find((part, index) => isTokenPart(part, 'NUM') && isTokenPart(parts[index - 1], 'QUERY'));
		return createNodeOf(node, {
			kind: 'showProfile',
			types: nodePartsOf(node, 'profile_type').map((type) => camelCaseOf(wordsOf(type))),
			queryId: query === undefined ? null : Number(textOf(ctx.source, query as CstToken)),
			...limitOf(ctx, node),
		});
	}
	throw unexpectedNode(node);
}

function buildExplainable(ctx: BuildContext, node: CstNode): ExplainableStatement {
	const child = node.children[0];
	if (child.type !== 'node') throw unexpectedNode(node);
	switch (child.kind) {
		case 'select_statement':
			return buildSelectStatement(ctx, child);
		case 'insert_statement':
		case 'replace_statement':
			return buildInsert(ctx, child);
		case 'update_statement':
			return buildUpdate(ctx, child);
		case 'delete_statement':
			return buildDelete(ctx, child);
	}
	throw unexpectedNode(node);
}

function buildExplain(ctx: BuildContext, node: CstNode): AdministrationStatement {
	const table = findNode(node, 'qualified_name');
	if (table !== null && findNode(node, 'explainable_statement') === null) {
		const column = partsOf(node).find((part) => isNodePart(part, 'identifier') || isNodePart(part, 'string_constant'));
		let columnName: string | null = null;
		if (column !== undefined && column.type === 'node') columnName = column.kind === 'string_constant' ? buildStringConstant(ctx, column).value : nameOf(ctx, column);
		return createNodeOf(node, { kind: 'describe', table: qualifiedNameOf(ctx, table), column: columnName });
	}
	let isAnalyze = false;
	let format: string | null = null;
	let into: ReturnType<typeof buildUserVariable> | null = null;
	let schema: string | null = null;
	for (const option of nodePartsOf(node, 'explain_option')) {
		const parts = partsOf(option);
		const first = parts[0] as CstToken;
		if (first.kind === 'ANALYZE') isAnalyze = true;
		else if (first.kind === 'FORMAT') {
			const value = parts[2];
			format = isTokenPart(value, 'STRING_LITERAL') ? stringOf(ctx, value) : nameOf(ctx, value);
		} else if (first.kind === 'INTO') into = buildUserVariable(ctx, parts[1] as CstToken);
		else schema = nameOf(ctx, nodeOf(option, 'identifier'));
	}
	const explainable = nodeOf(node, 'explainable_statement');
	if (isTokenPart(explainable.children[0], 'FOR')) {
		const id = tokenPartsOf(explainable).find((token) => token.kind === 'NUM') as CstToken;
		return createNodeOf(node, { kind: 'explainConnection', format, schema, connectionId: Number(textOf(ctx.source, id)) });
	}
	return createNodeOf(node, { kind: 'explain', statement: buildExplainable(ctx, explainable), isAnalyze, format, into, schema });
}

/** A value of an item of a list of `replication_value`. */
function buildListItem(ctx: BuildContext, node: CstNode): ReplicationList['items'][number] {
	const part = partsOf(node)[0];
	if (isTokenPart(part, 'NUM')) return buildNumber(ctx, node, part, false) as ReplicationList['items'][number];
	if (isNodePart(part, 'string_constant')) return buildStringConstant(ctx, part);
	if (isNodePart(part, 'qualified_name')) return createNodeOf(node, { kind: 'objectName', name: qualifiedNameOf(ctx, part) });
	const names = nodePartsOf(node, 'identifier').map((name) => nameOf(ctx, name));
	return createNodeOf(node, { kind: 'databasePair', from: names[0], to: names[1] });
}

function buildReplicationValue(ctx: BuildContext, node: CstNode): ReplicationOption['value'] {
	const part = partsOf(node)[0];
	if (isNodePart(part, 'account_name')) {
		const accountParts = partsOf(part);
		if (accountParts.length > 1) return buildAccountName(ctx, part);
		const word = accountParts[0];
		if (isTokenPart(word, 'STRING_LITERAL')) return buildStringToken(ctx, word);
		return createNodeOf(node, { kind: 'optionWord', word: word.type === 'token' ? textOf(ctx.source, word) : nameOf(ctx, word) });
	}
	if (isTokenPart(part, 'NUM', 'DECIMAL_NUMBER', 'FLOAT_NUMBER')) return buildNumber(ctx, node, part, false);
	if (isTokenPart(part, 'NULL')) return createNodeOf(node, { kind: 'nullLiteral' });
	if (isTokenPart(part, 'ON')) return createNodeOf(node, { kind: 'optionWord', word: part.kind });
	if (isTokenPart(part, '(')) return createNodeOf(node, { kind: 'replicationList', items: nodePartsOf(node, 'option_list_item').map((item) => buildListItem(ctx, item)) });
	throw unexpectedNode(node);
}

/** The `option_setting` items among the parts, with the names in upper case. */
function buildReplicationOptions(ctx: BuildContext, parts: readonly CstElement[]): ReplicationOption[] {
	return parts.flatMap((part): ReplicationOption[] => {
		if (isTokenPart(part, 'SQL_AFTER_MTS_GAPS')) return [createNodeOf(part, { kind: 'replicationOption', name: 'SQL_AFTER_MTS_GAPS', value: null })];
		if (!isNodePart(part, 'option_setting')) return [];
		return [
			createNodeOf(part, {
				kind: 'replicationOption',
				name: nameOf(ctx, nodeOf(part, 'identifier')).toUpperCase(),
				value: buildReplicationValue(ctx, nodeOf(part, 'replication_value')),
			}),
		];
	});
}

function buildChangeReplication(ctx: BuildContext, node: CstNode): ChangeReplication {
	return createNodeOf(node, {
		kind: 'changeReplication',
		target: wordsOf(node).includes('FILTER') ? 'filter' : 'source',
		options: buildReplicationOptions(ctx, partsOf(node)),
		channel: channelOf(ctx, findNode(node, 'channel_clause')),
	});
}

function threadsOf(node: CstNode | null): ('ioThread' | 'sqlThread')[] {
	return node === null ? [] : wordsOf(node).flatMap((word) => (word === 'IO_THREAD' ? ['ioThread' as const] : word === 'SQL_THREAD' ? ['sqlThread' as const] : []));
}

function buildStartReplica(ctx: BuildContext, node: CstNode): AdministrationStatement {
	const tail = descendantsOf(node, 'replica_start_tail')[0];
	const connection = descendantsOf(node, 'replica_connection')[0];
	const until = tail === undefined ? [] : buildReplicationOptions(ctx, partsOf(tail));
	return createNodeOf(node, {
		kind: 'startReplica',
		threads: threadsOf(descendantsOf(node, 'replication_threads')[0] ?? null),
		until,
		connectionOptions: connection === undefined ? [] : buildReplicationOptions(ctx, partsOf(connection)),
		channel: channelOf(ctx, descendantsOf(node, 'channel_clause')[0] ?? null),
	});
}

function buildReset(ctx: BuildContext, node: CstNode): AdministrationStatement {
	if (wordsOf(node).includes('PERSIST')) {
		const name = findNode(node, 'variable_name');
		return createNodeOf(node, {
			kind: 'resetPersist',
			hasIfExists: hasIfExistsOf(node),
			variable: name === null ? null : buildSettingName(ctx, name),
		});
	}
	const targets = nodePartsOf(node, 'reset_target').map((target): ResetTarget => {
		const words = wordsOf(target);
		const index = findNode(target, 'reset_index');
		const number = index === null ? undefined : tokenPartsOf(index)[1];
		return createNodeOf(target, {
			kind: 'resetTarget',
			target: words[0] === 'MASTER' ? 'master' : words[0] === 'BINARY' ? 'binaryLogsAndGtids' : 'replica',
			isAll: words.includes('ALL'),
			channel: channelOf(ctx, findNode(target, 'channel_clause')),
			binaryLogIndex: number === undefined ? null : number.kind === 'HEX_NUMBER' ? Number.parseInt(textOf(ctx.source, number), 16) : Number(textOf(ctx.source, number)),
		});
	});
	return createNodeOf(node, { kind: 'resetReplication', targets });
}

function buildFlush(ctx: BuildContext, node: CstNode): AdministrationStatement {
	const isLocal = findNode(node, 'no_binlog') !== null;
	const options = nodePartsOf(node, 'flush_option');
	if (options.length === 0) {
		const mode = findNode(node, 'flush_tables_mode');
		return createNodeOf(node, {
			kind: 'flushTables',
			isLocal,
			tables: nodePartsOf(node, 'qualified_name').map((name) => qualifiedNameOf(ctx, name)),
			mode: mode === null ? null : wordsOf(mode).includes('LOCK') ? 'withReadLock' : 'forExport',
		});
	}
	return createNodeOf(node, {
		kind: 'flush',
		isLocal,
		options: options.map((option): FlushOption => {
			const words = wordsOf(option);
			return createNodeOf(option, { kind: 'flushOption', option: camelCaseOf(words), channel: channelOf(ctx, findNode(option, 'channel_clause')) });
		}),
	});
}

function buildKeyCacheTable(ctx: BuildContext, node: CstNode, isIgnoringLeaves: boolean, end: number): KeyCacheTable {
	const parts = partsOf(node);
	const words = parts.filter((part): part is CstToken => part.type === 'token').map((token) => token.kind);
	const partitionIndex = words.indexOf('PARTITION');
	const keyIndex = parts.findIndex((part) => isTokenPart(part, 'INDEX', 'KEY'));
	const partitions = findNode(node, 'name_list');
	const indexes = keyIndex < 0 ? [] : parts.slice(keyIndex).flatMap((part) => (isNodePart(part, 'identifier') ? [nameOf(ctx, part)] : isTokenPart(part, 'PRIMARY') ? [textOf(ctx.source, part)] : []));
	return createNodeOfAt(node, node.start, end, {
		kind: 'keyCacheTable',
		table: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		partitions: partitions === null ? [] : nameListOf(ctx, partitions),
		isAllPartitions: partitionIndex >= 0 && words.includes('ALL'),
		indexes,
		hasIndexList: keyIndex >= 0,
		isIgnoringLeaves,
	});
}

function buildKeyCacheTables(ctx: BuildContext, node: CstNode): KeyCacheTable[] {
	const parts = partsOf(node);
	return parts.flatMap((part, index) => {
		if (!isNodePart(part, 'key_cache_table')) return [];
		// IGNORE LEAVES follows the table, as tokens of the list or in a helper node of the item.
		const next = parts[index + 1];
		const leaves = isTokenPart(next, 'IGNORE') ? parts[index + 2] : next?.type === 'node' && wordsOf(next).includes('LEAVES') ? next : null;
		return [buildKeyCacheTable(ctx, part, leaves !== null, leaves?.end ?? part.end)];
	});
}

const maintenanceOperations: Readonly<Record<string, 'analyze' | 'check' | 'checksum' | 'optimize' | 'repair'>> = {
	ANALYZE: 'analyze',
	CHECK: 'check',
	CHECKSUM: 'checksum',
	OPTIMIZE: 'optimize',
	REPAIR: 'repair',
};

function buildMaintenance(ctx: BuildContext, node: CstNode): AdministrationStatement {
	const histogram = findNode(node, 'histogram_clause');
	let histogramNode: Extract<AdministrationStatement, { kind: 'maintenance' }>['histogram'] = null;
	if (histogram !== null) {
		const parts = partsOf(histogram);
		const words = wordsOf(histogram);
		const buckets = parts.find((part, index) => isTokenPart(part, 'NUM') && isTokenPart(parts[index - 1], 'WITH'));
		const data = findNode(histogram, 'string_constant');
		histogramNode = createNodeOf(histogram, {
			kind: 'histogram',
			action: words[0] === 'DROP' ? 'drop' : 'update',
			columns: nameListOf(ctx, nodeOf(histogram, 'name_list')),
			buckets: buckets === undefined ? null : Number(textOf(ctx.source, buckets as CstToken)),
			updateMode: words.includes('MANUAL') ? 'manual' : words.includes('AUTO') ? 'auto' : null,
			data: data === null ? null : buildStringConstant(ctx, data),
		});
	}
	return createNodeOf(node, {
		kind: 'maintenance',
		operation: maintenanceOperations[(partsOf(node)[0] as CstToken).kind],
		isLocal: findNode(node, 'no_binlog') !== null,
		tables: nodePartsOf(node, 'qualified_name').map((name) => qualifiedNameOf(ctx, name)),
		options: nodePartsOf(node, 'maintenance_option').map((option) => camelCaseOf(wordsOf(option))),
		histogram: histogramNode,
	});
}

function buildAlterInstance(ctx: BuildContext, node: CstNode): AdministrationStatement {
	const words = wordsOf(node);
	const names = nodePartsOf(node, 'identifier').map((part) => nameOf(ctx, part));
	const action = words[2];
	if (action === 'ENABLE' || action === 'DISABLE') {
		return createNodeOf(node, { kind: 'alterInstance', action: action === 'ENABLE' ? 'enable' : 'disable', component: names[0], feature: names[1], channel: null, hasRollbackOnError: true });
	}
	if (action === 'ROTATE') return createNodeOf(node, { kind: 'alterInstance', action: 'rotateMasterKey', component: names[0], feature: null, channel: null, hasRollbackOnError: true });
	if (words.includes('KEYRING')) return createNodeOf(node, { kind: 'alterInstance', action: 'reloadKeyring', component: null, feature: null, channel: null, hasRollbackOnError: true });
	return createNodeOf(node, { kind: 'alterInstance', action: 'reloadTls', component: null, feature: null, channel: names[0] ?? null, hasRollbackOnError: !words.includes('NO') });
}

/** The statements of `administration_statements` without a rule of their own, by their first words. */
export function buildInlineAdministrationStatement(ctx: BuildContext, node: CstNode): AdministrationStatement | null {
	const parts = partsOf(node);
	const words = parts.filter((part): part is CstToken => part.type === 'token').map((token) => token.kind);
	switch (words[0]) {
		case 'STOP':
			if (words[1] === 'GROUP_REPLICATION') return createNodeOf(node, { kind: 'groupReplication', action: 'stop', options: [] });
			return createNodeOf(node, {
				kind: 'stopReplica',
				threads: threadsOf(descendantsOf(node, 'replication_threads')[0] ?? null),
				channel: channelOf(ctx, descendantsOf(node, 'channel_clause')[0] ?? null),
			});
		case 'START':
			return words[1] === 'GROUP_REPLICATION' ? createNodeOf(node, { kind: 'groupReplication', action: 'start', options: buildReplicationOptions(ctx, parts) }) : null;
		case 'PURGE': {
			const to = findNode(node, 'string_constant');
			const before = findNode(node, 'expression');
			return createNodeOf(node, { kind: 'purgeBinaryLogs', to: to === null ? null : buildStringConstant(ctx, to), before: before === null ? null : buildExpression(ctx, before) });
		}
		case 'KILL':
			return createNodeOf(node, { kind: 'kill', target: words[1] === 'QUERY' ? 'query' : 'connection', id: buildExpression(ctx, nodeOf(node, 'expression')) });
		case 'CACHE': {
			const cache = parts[parts.length - 1];
			return createNodeOf(node, { kind: 'cacheIndex', tables: buildKeyCacheTables(ctx, node), keyCache: isNodePart(cache, 'identifier') ? nameOf(ctx, cache) : null });
		}
		case 'LOAD':
			return words[1] === 'INDEX' ? createNodeOf(node, { kind: 'loadIndex', tables: buildKeyCacheTables(ctx, node) }) : null;
		case 'SHUTDOWN':
			return createNodeOf(node, { kind: 'serverCommand', command: 'shutdown' });
		case 'RESTART':
			return createNodeOf(node, { kind: 'serverCommand', command: 'restart' });
		case 'INSTALL':
		case 'UNINSTALL': {
			const objectType = words[1] === 'PLUGIN' ? 'plugin' : 'component';
			const library = findNode(node, 'string_constant');
			const names = objectType === 'plugin' ? [nameOf(ctx, nodeOf(node, 'identifier'))] : nodePartsOf(node, 'string_constant').map((item) => buildStringConstant(ctx, item).value);
			if (words[0] === 'UNINSTALL') return createNodeOf(node, { kind: 'uninstall', objectType, names });
			return createNodeOf(node, {
				kind: 'install',
				objectType,
				names,
				library: objectType === 'plugin' && library !== null ? buildStringConstant(ctx, library) : null,
				settings: buildSetAssignments(ctx, node).filter((setting) => setting.kind === 'variableSetting'),
			});
		}
	}
	return null;
}

export const administrationBuilders = {
	show_statement: buildShow,
	explain_statement: buildExplain,
	change_replication: buildChangeReplication,
	start_replica: buildStartReplica,
	reset_statement: buildReset,
	flush_statement: buildFlush,
	maintenance_statement: buildMaintenance,
	alter_instance: buildAlterInstance,
};

