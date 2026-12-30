import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import { isProduction, matchProduction, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	createNodeOf,
	createNodeOfAt,
	descendantsOf,
	findNode,
	isNodePart,
	isTokenPart,
	nodeOf,
	nodePartsOf,
	partsOf,
	tokenPartsOf,
	wordsOf,
} from '../cst.ts';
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
import { buildDelete, buildInsert, buildUpdate } from './dml.ts';
import { buildExpression, buildNumber, buildUserVariable } from './expressions.ts';
import { buildStringConstant, buildStringToken, nameListOf, nameOf, qualifiedNameOf, stringOf } from './names.ts';
import { buildLimit, buildSelectStatement } from './queries.ts';
import { buildAccountName, camelCaseOf, hasIfExistsOf, hasIfNotExistsOf } from './security.ts';
import { buildSetAssignments, buildSettingName } from './sessions.ts';

/** The channel of `channel_clause`, or null. */
function channelOf(ctx: BuildContext, node: CstNodes['channel_clause'] | null): string | null {
	if (node === null) return null;
	const name = node.children[2];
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
function limitOf(
	ctx: BuildContext,
	node: CstNodes['show_statement'],
): { limit: ReturnType<typeof buildLimit>['limit'] | null; offset: ReturnType<typeof buildLimit>['offset'] } {
	const limit = findNode(node, 'select_limit');
	return limit === null ? { limit: null, offset: null } : buildLimit(ctx, limit);
}

function buildShowListing(ctx: BuildContext, node: CstNodes['show_statement']): Show {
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
	const scope = modifierWords.includes('GLOBAL')
		? 'global'
		: modifierWords.includes('SESSION') || modifierWords.includes('LOCAL')
		? 'session'
		: null;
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

const createObjectTypes: Readonly<
	Record<string, Extract<AdministrationStatement, { kind: 'showCreate' }>['objectType']>
> = {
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

function buildShow(ctx: BuildContext, node: CstNodes['show_statement']): AdministrationStatement {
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
			position: position === undefined ? null : Number(textOf(ctx.source, position)),
			...limitOf(ctx, node),
			channel: channelOf(ctx, findNode(node, 'channel_clause')),
		});
	}
	if (second === 'ENGINE') {
		const engine = findNode(node, 'identifier');
		return createNodeOf(node, {
			kind: 'showEngine',
			engine: engine === null ? null : nameOf(ctx, engine),
			information: words[words.length - 1].toLowerCase() as 'status' | 'mutex' | 'logs',
		});
	}
	if (second === 'ERRORS' || second === 'WARNINGS' || second === 'COUNT') {
		const word = words.includes('ERRORS') ? 'errors' : 'warnings';
		return createNodeOf(node, {
			kind: 'showDiagnostics',
			diagnostics: word,
			isCount: second === 'COUNT',
			...limitOf(ctx, node),
		});
	}
	if (second === 'GRANTS') {
		const accounts = nodePartsOf(node, 'account_name');
		return createNodeOf(node, {
			kind: 'showGrants',
			account: accounts[0] === undefined ? null : buildAccountName(ctx, accounts[0]),
			roles: accounts.slice(1).map((item) => buildAccountName(ctx, item)),
		});
	}
	if (second === 'PROFILE') {
		const query = parts.find((part, index) => isTokenPart(part, 'NUM') && isTokenPart(parts[index - 1], 'QUERY'));
		return createNodeOf(node, {
			kind: 'showProfile',
			types: nodePartsOf(node, 'profile_type').map((type) => camelCaseOf(wordsOf(type))),
			queryId: query === undefined ? null : Number(textOf(ctx.source, query)),
			...limitOf(ctx, node),
		});
	}
	throw unexpectedNode(node);
}

function buildExplainable(ctx: BuildContext, node: CstNodes['explainable_statement']): ExplainableStatement {
	const child = node.children[0];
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
		case 'FOR':
			throw unexpectedNode(node);
	}
}

function buildExplain(ctx: BuildContext, node: CstNodes['explain_statement']): AdministrationStatement {
	const table = findNode(node, 'qualified_name');
	if (table !== null && findNode(node, 'explainable_statement') === null) {
		const column = partsOf(node).find((part) => isNodePart(part, 'identifier') || isNodePart(part, 'string_constant'));
		let columnName: string | null = null;
		if (column !== undefined && column.type === 'node') {
			columnName = column.kind === 'string_constant'
				? buildStringConstant(ctx, column).value
				: nameOf(ctx, column);
		}
		return createNodeOf(node, { kind: 'describe', table: qualifiedNameOf(ctx, table), column: columnName });
	}
	let isAnalyze = false;
	let format: string | null = null;
	let into: ReturnType<typeof buildUserVariable> | null = null;
	let schema: string | null = null;
	for (const option of nodePartsOf(node, 'explain_option')) {
		const { text, matched } = matchProduction(ctx, option);
		switch (text) {
			case 'ANALYZE':
				isAnalyze = true;
				break;
			case 'FORMAT = identifier':
				format = nameOf(ctx, matched.children[2]);
				break;
			case 'FORMAT = STRING_LITERAL':
				format = stringOf(ctx, matched.children[2]);
				break;
			case 'INTO USER_VARIABLE':
				into = buildUserVariable(ctx, matched.children[1]);
				break;
			case 'FOR SCHEMA identifier':
			case 'FOR DATABASE identifier':
				schema = nameOf(ctx, matched.children[2]);
				break;
		}
	}
	const explainable = nodeOf(node, 'explainable_statement');
	if (isProduction(ctx, explainable, 'FOR CONNECTION NUM')) {
		return createNodeOf(node, {
			kind: 'explainConnection',
			format,
			schema,
			connectionId: Number(textOf(ctx.source, explainable.children[2])),
		});
	}
	return createNodeOf(node, {
		kind: 'explain',
		statement: buildExplainable(ctx, explainable),
		isAnalyze,
		format,
		into,
		schema,
	});
}

/** A value of an item of a list of `replication_value`. */
function buildListItem(ctx: BuildContext, node: CstNodes['option_list_item']): ReplicationList['items'][number] {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'NUM':
			return buildNumber(ctx, node, matched.children[0], false) as ReplicationList['items'][number];
		case 'string_constant':
			return buildStringConstant(ctx, matched.children[0]);
		case 'qualified_name':
			return createNodeOf(node, { kind: 'objectName', name: qualifiedNameOf(ctx, matched.children[0]) });
		case '( identifier , identifier )':
			return createNodeOf(node, {
				kind: 'databasePair',
				from: nameOf(ctx, matched.children[1]),
				to: nameOf(ctx, matched.children[3]),
			});
	}
}

function buildReplicationValue(ctx: BuildContext, node: CstNodes['replication_value']): ReplicationOption['value'] {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'account_name': {
			const account = matched.children[0];
			if (partsOf(account).length > 1) return buildAccountName(ctx, account);
			const word = account.children[0];
			if (word.kind === 'STRING_LITERAL') return buildStringToken(ctx, word);
			return createNodeOf(node, {
				kind: 'optionWord',
				word: word.type === 'token' ? textOf(ctx.source, word) : nameOf(ctx, word),
			});
		}
		case 'NUM':
		case 'DECIMAL_NUMBER':
		case 'FLOAT_NUMBER':
			return buildNumber(ctx, node, matched.children[0], false);
		case 'NULL':
			return createNodeOf(node, { kind: 'nullLiteral' });
		case 'ON':
			return createNodeOf(node, { kind: 'optionWord', word: 'ON' });
		case '( replication_value_optional_list )':
			return createNodeOf(node, {
				kind: 'replicationList',
				items: nodePartsOf(matched, 'option_list_item').map((item) => buildListItem(ctx, item)),
			});
	}
}

/** The `option_setting` items among the parts, with the names in upper case. */
function buildReplicationOptions(
	ctx: BuildContext,
	node: CstNodes['change_replication' | 'replica_start_tail' | 'replica_connection' | 'statement'],
): ReplicationOption[] {
	return partsOf(node).flatMap((part): ReplicationOption[] => {
		if (isTokenPart(part, 'SQL_AFTER_MTS_GAPS')) {
			return [createNodeOf(part, { kind: 'replicationOption', name: 'SQL_AFTER_MTS_GAPS', value: null })];
		}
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

function buildChangeReplication(ctx: BuildContext, node: CstNodes['change_replication']): ChangeReplication {
	return createNodeOf(node, {
		kind: 'changeReplication',
		target: wordsOf(node).includes('FILTER') ? 'filter' : 'source',
		options: buildReplicationOptions(ctx, node),
		channel: channelOf(ctx, findNode(node, 'channel_clause')),
	});
}

function threadsOf(node: CstNodes['replication_threads'] | null): ('ioThread' | 'sqlThread')[] {
	return node === null
		? []
		: wordsOf(node).flatMap((
			word,
		) => (word === 'IO_THREAD' ? ['ioThread' as const] : word === 'SQL_THREAD' ? ['sqlThread' as const] : []));
}

function buildStartReplica(ctx: BuildContext, node: CstNodes['start_replica']): AdministrationStatement {
	const tail = descendantsOf(node, 'replica_start_tail')[0];
	const connection = descendantsOf(node, 'replica_connection')[0];
	const until = tail === undefined ? [] : buildReplicationOptions(ctx, tail);
	return createNodeOf(node, {
		kind: 'startReplica',
		threads: threadsOf(descendantsOf(node, 'replication_threads')[0] ?? null),
		until,
		connectionOptions: connection === undefined ? [] : buildReplicationOptions(ctx, connection),
		channel: channelOf(ctx, descendantsOf(node, 'channel_clause')[0] ?? null),
	});
}

function buildReset(ctx: BuildContext, node: CstNodes['reset_statement']): AdministrationStatement {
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
			binaryLogIndex: number === undefined
				? null
				: number.kind === 'HEX_NUMBER'
				? Number.parseInt(textOf(ctx.source, number), 16)
				: Number(textOf(ctx.source, number)),
		});
	});
	return createNodeOf(node, { kind: 'resetReplication', targets });
}

function buildFlush(ctx: BuildContext, node: CstNodes['flush_statement']): AdministrationStatement {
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
			return createNodeOf(option, {
				kind: 'flushOption',
				option: camelCaseOf(words),
				channel: channelOf(ctx, findNode(option, 'channel_clause')),
			});
		}),
	});
}

function buildKeyCacheTable(
	ctx: BuildContext,
	node: CstNodes['key_cache_table'],
	isIgnoringLeaves: boolean,
	end: number,
): KeyCacheTable {
	const parts = partsOf(node);
	const words = wordsOf(node);
	const partitionIndex = words.indexOf('PARTITION');
	const keyIndex = parts.findIndex((part) => isTokenPart(part, 'INDEX', 'KEY'));
	const partitions = findNode(node, 'name_list');
	const indexes = keyIndex < 0
		? []
		: parts.slice(keyIndex).flatMap((part) => (isNodePart(part, 'identifier')
			? [nameOf(ctx, part)]
			: isTokenPart(part, 'PRIMARY')
			? [textOf(ctx.source, part)]
			: [])
		);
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

function buildKeyCacheTables(ctx: BuildContext, node: CstNodes['statement']): KeyCacheTable[] {
	const parts = partsOf(node);
	return parts.flatMap((part, index) => {
		if (!isNodePart(part, 'key_cache_table')) return [];
		// IGNORE LEAVES follows the table in a helper node of the item, which is empty without the words.
		const next = parts[index + 1];
		const leaves =
			next?.kind === 'statement_key_cache_table_optional_list_optional_IGNORE_LEAVES' && next.children.length > 0
				? next
				: null;
		return [buildKeyCacheTable(ctx, part, leaves !== null, (leaves ?? part).end)];
	});
}

const maintenanceOperations = {
	ANALYZE: 'analyze',
	CHECK: 'check',
	CHECKSUM: 'checksum',
	OPTIMIZE: 'optimize',
	REPAIR: 'repair',
} as const;

function buildMaintenance(ctx: BuildContext, node: CstNodes['maintenance_statement']): AdministrationStatement {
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
			buckets: buckets === undefined ? null : Number(textOf(ctx.source, buckets)),
			updateMode: words.includes('MANUAL') ? 'manual' : words.includes('AUTO') ? 'auto' : null,
			data: data === null ? null : buildStringConstant(ctx, data),
		});
	}
	return createNodeOf(node, {
		kind: 'maintenance',
		operation: maintenanceOperations[node.children[0].kind],
		isLocal: findNode(node, 'no_binlog') !== null,
		tables: nodePartsOf(node, 'qualified_name').map((name) => qualifiedNameOf(ctx, name)),
		options: nodePartsOf(node, 'maintenance_option').map((option) => camelCaseOf(wordsOf(option))),
		histogram: histogramNode,
	});
}

function buildAlterInstance(ctx: BuildContext, node: CstNodes['alter_instance']): AdministrationStatement {
	const words = wordsOf(node);
	const names = nodePartsOf(node, 'identifier').map((part) => nameOf(ctx, part));
	const action = words[2];
	if (action === 'ENABLE' || action === 'DISABLE') {
		return createNodeOf(node, {
			kind: 'alterInstance',
			action: action === 'ENABLE' ? 'enable' : 'disable',
			component: names[0],
			feature: names[1],
			channel: null,
			hasRollbackOnError: true,
		});
	}
	if (action === 'ROTATE') {
		return createNodeOf(node, {
			kind: 'alterInstance',
			action: 'rotateMasterKey',
			component: names[0],
			feature: null,
			channel: null,
			hasRollbackOnError: true,
		});
	}
	if (words.includes('KEYRING')) {
		return createNodeOf(node, {
			kind: 'alterInstance',
			action: 'reloadKeyring',
			component: null,
			feature: null,
			channel: null,
			hasRollbackOnError: true,
		});
	}
	return createNodeOf(node, {
		kind: 'alterInstance',
		action: 'reloadTls',
		component: null,
		feature: null,
		channel: names[0] ?? null,
		hasRollbackOnError: !words.includes('NO'),
	});
}

/** The statements of `administration_statements` without a rule of their own, by their first words. */
export function buildInlineAdministrationStatement(
	ctx: BuildContext,
	node: CstNodes['statement'],
): AdministrationStatement | null {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'STOP GROUP_REPLICATION':
			return createNodeOf(node, { kind: 'groupReplication', action: 'stop', options: [] });
		case 'STOP REPLICA statement_optional_replication_threads statement_optional_channel_clause':
		case 'STOP SLAVE statement_optional_replication_threads statement_optional_channel_clause':
			return createNodeOf(node, {
				kind: 'stopReplica',
				threads: threadsOf(findNode(matched, 'replication_threads')),
				channel: channelOf(ctx, findNode(matched, 'channel_clause')),
			});
		case 'START GROUP_REPLICATION statement_optional_list':
			return createNodeOf(node, {
				kind: 'groupReplication',
				action: 'start',
				options: buildReplicationOptions(ctx, node),
			});
		case 'PURGE BINARY LOGS TO string_constant':
		case 'PURGE MASTER LOGS TO string_constant':
			return createNodeOf(node, {
				kind: 'purgeBinaryLogs',
				to: buildStringConstant(ctx, matched.children[4]),
				before: null,
			});
		case 'PURGE BINARY LOGS BEFORE expression':
		case 'PURGE MASTER LOGS BEFORE expression':
			return createNodeOf(node, {
				kind: 'purgeBinaryLogs',
				to: null,
				before: buildExpression(ctx, matched.children[4]),
			});
		case 'KILL expression':
			return createNodeOf(node, { kind: 'kill', target: 'connection', id: buildExpression(ctx, matched.children[1]) });
		case 'KILL CONNECTION expression':
			return createNodeOf(node, { kind: 'kill', target: 'connection', id: buildExpression(ctx, matched.children[2]) });
		case 'KILL QUERY expression':
			return createNodeOf(node, { kind: 'kill', target: 'query', id: buildExpression(ctx, matched.children[2]) });
		case 'CACHE INDEX statement_key_cache_table_list IN identifier':
			return createNodeOf(node, {
				kind: 'cacheIndex',
				tables: buildKeyCacheTables(ctx, node),
				keyCache: nameOf(ctx, matched.children[4]),
			});
		case 'CACHE INDEX statement_key_cache_table_list IN DEFAULT':
			return createNodeOf(node, { kind: 'cacheIndex', tables: buildKeyCacheTables(ctx, node), keyCache: null });
		case 'LOAD INDEX INTO CACHE statement_key_cache_table_optional_list':
			return createNodeOf(node, { kind: 'loadIndex', tables: buildKeyCacheTables(ctx, node) });
		case 'SHUTDOWN':
			return createNodeOf(node, { kind: 'serverCommand', command: 'shutdown' });
		case 'RESTART':
			return createNodeOf(node, { kind: 'serverCommand', command: 'restart' });
		case 'INSTALL PLUGIN identifier SONAME string_constant':
			return createNodeOf(node, {
				kind: 'install',
				objectType: 'plugin',
				names: [nameOf(ctx, matched.children[2])],
				library: buildStringConstant(ctx, matched.children[4]),
				settings: [],
			});
		case 'INSTALL COMPONENT statement_string_constant_list statement_optional_SET_list':
			return createNodeOf(node, {
				kind: 'install',
				objectType: 'component',
				names: componentNamesOf(ctx, matched),
				library: null,
				settings: buildSetAssignments(ctx, node).filter((setting) => setting.kind === 'variableSetting'),
			});
		case 'UNINSTALL PLUGIN identifier':
			return createNodeOf(node, { kind: 'uninstall', objectType: 'plugin', names: [nameOf(ctx, matched.children[2])] });
		case 'UNINSTALL COMPONENT statement_string_constant_list':
			return createNodeOf(node, { kind: 'uninstall', objectType: 'component', names: componentNamesOf(ctx, matched) });
		default:
			return null;
	}
}

function componentNamesOf(ctx: BuildContext, node: CstNodes['statement']): string[] {
	return nodePartsOf(node, 'string_constant').map((item) => buildStringConstant(ctx, item).value);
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
