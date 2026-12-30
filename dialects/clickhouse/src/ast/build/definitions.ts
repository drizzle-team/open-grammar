import { isProduction, matchProduction, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	createNodeOf,
	createNodeOfAt,
	descendantsOf,
	findNode,
	findToken,
	hasPart,
	isNodePart,
	isTokenPart,
	nodeAfter,
	nodeOf,
	nodePartsOf,
	partsOf,
	tokenPartsOf,
} from '../cst.ts';
import type {
	CreateMode,
	DefinitionStatement,
	DictionaryAttribute,
	KeyValueFunction,
	KeyValuePair,
	NamedObjectType,
	RefreshClause,
	RefreshInterval,
	SqlSecurity,
	WordClause,
} from '../types/definitions.ts';
import type { TypeArgument, TypeName } from '../types/expressions.ts';
import type { Storage } from '../types/tables.ts';
import {
	buildElementExpression,
	buildExpression,
	buildExpressionElements,
	buildFunctionCall,
	directionOf,
} from './expressions.ts';
import { buildNumber, clusterOf, nameOf, nameOrParameterOf, qualifiedNameOf, stringOfToken } from './names.ts';
import { buildSelectStatement, buildSettingList, buildTableFunction } from './queries.ts';
import { buildProjectionQuery, buildStorage, buildTableElementLists, buildTableElements } from './tables.ts';
import { buildDataType } from './types.ts';
import { clausesOf, isName, nameOfItem, parseOneAt, type Phrases, stringOfItem, wordItemsOf } from './words.ts';

/** The mode of a `create_head`. */
export function createModeOf(
	node: CstNodes[
		| 'create_table_statement'
		| 'create_view_statement'
		| 'create_dictionary_statement'
		| 'access_statement'
		| 'create_database_statement'
		| 'create_function_statement'
		| 'named_object_statement'
	],
): CreateMode {
	const head = findNode(node, 'create_head');
	if (head === null) throw unexpectedNode(node);
	const words = tokenPartsOf(head).map((token) => token.kind);
	if (words[0] === 'ATTACH') return 'attach';
	if (words[0] === 'REPLACE') return 'replace';
	return words.includes('OR') ? 'createOrReplace' : 'create';
}

/** The value of the first `UUID 'uuid'` among the parts of the node, or null. */
function uuidOf(
	ctx: BuildContext,
	node: CstNodes[
		| 'create_table_statement'
		| 'create_view_statement'
		| 'create_dictionary_statement'
		| 'create_database_statement'
		| 'undrop_statement'
	],
): string | null {
	const parts = partsOf(node);
	const index = parts.findIndex((part) => isTokenPart(part, 'UUID'));
	const value = parts[index + 1];
	return index >= 0 && isTokenPart(value, 'STRING') ? stringOfToken(ctx, value) : null;
}

/** The text of the first COMMENT clause below the node outside a query, or null. */
function commentOf(
	ctx: BuildContext,
	node: CstNodes['table_definition' | 'create_dictionary_statement' | 'create_database_statement'],
): string | null {
	const comment = descendantsOf(node, 'comment_clause').find((clause) => !isInsideQuery(node, clause));
	return comment === undefined ? null : stringOfToken(ctx, comment.children[1]);
}

function isInsideQuery(
	root: CstNodes['table_definition' | 'storage_part' | 'create_database_statement' | 'create_dictionary_statement'],
	node: CstNodes['storage' | 'comment_clause'],
): boolean {
	return descendantsOf(root, 'select_statement').some((query) => query.start <= node.start && node.end <= query.end);
}

const securities = { DEFINER: 'definer', INVOKER: 'invoker', NONE: 'none' } as const;

export function buildSqlSecurity(ctx: BuildContext, node: CstNodes['sql_security']): SqlSecurity {
	const definer = findNode(node, 'name');
	const security = hasPart(node, 'SECURITY') ? node.children[node.children.length - 1] : undefined;
	return createNodeOf(node, {
		kind: 'sqlSecurity',
		definer: definer === null ? null : nameOf(ctx, definer),
		isDefinerCurrentUser: hasPart(node, 'CURRENT_USER'),
		security: isTokenPart(security, 'DEFINER', 'INVOKER', 'NONE') ? securities[security.kind] : null,
	});
}

function buildIntervals(ctx: BuildContext, node: CstNodes['refresh_interval'] | null): RefreshInterval[] {
	if (node === null) return [];
	const parts = partsOf(node);
	const intervals: RefreshInterval[] = [];
	for (let index = 0; index < parts.length; index += 2) {
		const number = parts[index] as CstToken;
		const unit = parts[index + 1] as CstNode;
		intervals.push(
			createNodeOfAt(number, number.start, unit.end, {
				kind: 'refreshInterval',
				count: Number(ctx.source.slice(number.start, number.end)),
				unit: nameOf(ctx, unit),
			}),
		);
	}
	return intervals;
}

export function buildRefresh(ctx: BuildContext, node: CstNodes['refresh_clause']): RefreshClause {
	const intervals = nodePartsOf(node, 'refresh_interval');
	const parts = partsOf(node);
	const intervalAfter = (kind: 'OFFSET' | 'RANDOMIZE') => {
		const index = parts.findIndex((part) => isTokenPart(part, kind));
		const value = parts.slice(index + 1).find((part) => isNodePart(part, 'refresh_interval'));
		return index < 0 || value === undefined ? [] : buildIntervals(ctx, value);
	};
	const depends = findNode(node, 'depends_on');
	const settings = findNode(node, 'refresh_settings');
	return createNodeOf(node, {
		kind: 'refreshClause',
		schedule: hasPart(node, 'EVERY') ? 'every' : 'after',
		interval: buildIntervals(ctx, intervals[0] ?? null),
		offset: intervalAfter('OFFSET'),
		randomize: intervalAfter('RANDOMIZE'),
		dependsOn: depends === null
			? []
			: nodePartsOf(nodeOf(depends, 'qualified_name_list'), 'qualified_name').map((name) => qualifiedNameOf(ctx, name)),
		settings: settings === null ? [] : buildSettingList(ctx, findNode(settings, 'setting_list')),
		isAppend: hasPart(node, 'APPEND'),
		isIncremental: hasPart(node, 'INCREMENTAL'),
	});
}

/** The storage below the node outside a query, or null. */
function storageOf(ctx: BuildContext, node: CstNodes['table_definition' | 'storage_part']): Storage | null {
	const storage = descendantsOf(node, 'storage').find((item) => !isInsideQuery(node, item));
	return storage === undefined ? null : buildStorage(ctx, storage);
}

/** CREATE TABLE in all its forms: with columns, with a query, or as another table or a table function. */
export function buildCreateTable(ctx: BuildContext, node: CstNodes['create_table_statement']): DefinitionStatement {
	const definition = nodeOf(node, 'table_definition');
	const sources = descendantsOf(definition, 'create_source');
	const source = sources[0] ?? null;
	const elements = buildTableElementLists(ctx, descendantsOf(definition, 'table_elements')[0] ?? null);
	const security = descendantsOf(definition, 'sql_security')[0];
	const common = {
		mode: createModeOf(node),
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		hasIfNotExists: findNode(node, 'if_not_exists') !== null,
		isTemporary: hasPart(node, 'TEMPORARY'),
		uuid: uuidOf(ctx, node),
		cluster: clusterOf(ctx, node),
		storage: storageOf(ctx, definition),
		sqlSecurity: security === undefined ? null : buildSqlSecurity(ctx, security),
		comment: commentOf(ctx, definition),
	};
	const query = source === null ? null : findNode(source, 'select_statement');
	if (source !== null && query !== null) {
		return createNodeOf(node, {
			kind: 'createTableAs',
			...common,
			...elements,
			query: buildSelectStatement(ctx, query),
			isEmpty: hasPart(source, 'EMPTY'),
		});
	}
	const like = source === null ? null : findNode(source, 'qualified_name');
	const tableFunction = source === null ? null : findNode(source, 'table_function');
	const path = isProduction(
			ctx,
			definition,
			'FROM STRING table_definition_optional_left_parenthesis_table_elements_right_parenthesis storage_part',
		)
		? stringOfToken(ctx, definition.children[1])
		: null;
	return createNodeOf(node, {
		kind: 'createTable',
		...common,
		...elements,
		likeTable: like === null ? null : qualifiedNameOf(ctx, like),
		function: tableFunction === null ? null : buildTableFunction(ctx, tableFunction),
		isClone: source !== null && hasPart(source, 'CLONE'),
		path,
	});
}

export function buildCreateView(ctx: BuildContext, node: CstNodes['create_view_statement']): DefinitionStatement {
	const parts = partsOf(node);
	const names = nodePartsOf(node, 'qualified_name');
	const toIndex = parts.findIndex((part) => isTokenPart(part, 'TO'));
	const prefix = findNode(node, 'view_prefix');
	const kindNode = prefix === null
		? null
		: (findNode(prefix, 'view_kind') ?? (prefix.children[0].kind === 'view_kind' ? prefix.children[0] : null));
	const kindWord = kindNode === null ? null : kindNode.children[0].kind;
	const elementsNode = findNode(node, 'table_elements');
	const elements = buildTableElements(ctx, elementsNode);
	const securityNodes = [
		...(prefix === null ? [] : descendantsOf(prefix, 'sql_security')),
		...(prefix !== null && prefix.children[0].kind === 'sql_security' ? [prefix.children[0]] : []),
		...nodePartsOf(node, 'sql_security'),
	];
	const refresh = findNode(node, 'refresh_clause');
	const population = findNode(node, 'view_population');
	const innerUuid = parts[parts.findIndex((part) => isTokenPart(part, 'INNER')) + 2];
	const comments = nodePartsOf(node, 'comment_clause');
	return createNodeOf(node, {
		kind: 'createView',
		mode: createModeOf(node),
		name: qualifiedNameOf(ctx, names[0]),
		isMaterialized: kindWord === 'MATERIALIZED',
		isTemporary: kindWord === 'TEMPORARY',
		hasIfNotExists: findNode(node, 'if_not_exists') !== null,
		uuid: uuidOf(ctx, node),
		cluster: clusterOf(ctx, node),
		refresh: refresh === null ? null : buildRefresh(ctx, refresh),
		to: toIndex >= 0 && names[1] !== undefined ? qualifiedNameOf(ctx, names[1]) : null,
		innerUuid: hasPart(node, 'INNER') && isTokenPart(innerUuid, 'STRING') ? stringOfToken(ctx, innerUuid) : null,
		columns: elements.filter((element) => element.kind === 'columnDefinition').map((element) => element.name),
		elements,
		storage: storageOf(ctx, nodeOf(node, 'storage_part')),
		population: population === null ? null : hasPart(population, 'POPULATE') ? 'populate' : 'empty',
		sqlSecurity: securityNodes.length === 0 ? null : buildSqlSecurity(ctx, securityNodes[0]),
		comment: comments.length === 0 ? null : stringOfToken(ctx, comments[0].children[1]),
		query: buildSelectStatement(ctx, nodeOf(node, 'select_statement')),
	});
}

export function buildCreateDatabase(
	ctx: BuildContext,
	node: CstNodes['create_database_statement'],
): DefinitionStatement {
	const engineWord = findToken(node, 'ENGINE');
	let engine = null;
	if (engineWord !== null) {
		const name = nodeOf(node, 'name');
		const close = findToken(node, ')');
		engine = createNodeOfAt(node, engineWord.start, (close ?? name).end, {
			kind: 'engine',
			name: nameOf(ctx, name),
			arguments: close === null ? null : buildExpressionElements(ctx, findNode(node, 'element_list')),
		});
	}
	const settings = findNode(node, 'settings_clause');
	return createNodeOf(node, {
		kind: 'createDatabase',
		mode: createModeOf(node),
		name: nameOrParameterOf(ctx, nodeOf(node, 'name_or_parameter')),
		hasIfNotExists: findNode(node, 'if_not_exists') !== null,
		uuid: uuidOf(ctx, node),
		cluster: clusterOf(ctx, node),
		engine,
		settings: settings === null ? [] : buildSettingList(ctx, findNode(settings, 'setting_list')),
		comment: commentOf(ctx, node),
	});
}

function buildDictionaryAttribute(ctx: BuildContext, node: CstNodes['dictionary_attribute']): DictionaryAttribute {
	const words = tokenPartsOf(node).map((token) => token.kind);
	const defaultValue = nodeAfter(node, 'DEFAULT', 'expression');
	const expression = nodeAfter(node, 'EXPRESSION', 'expression');
	return createNodeOf(node, {
		kind: 'dictionaryAttribute',
		name: nameOf(ctx, nodeOf(node, 'name')),
		type: buildDataType(ctx, nodeOf(node, 'data_type')),
		default: defaultValue === null ? null : buildExpression(ctx, defaultValue),
		expression: expression === null ? null : buildExpression(ctx, expression),
		isHierarchical: words.includes('HIERARCHICAL'),
		isBidirectional: words.includes('BIDIRECTIONAL'),
		isInjective: words.includes('INJECTIVE'),
		isObjectId: words.includes('IS_OBJECT_ID'),
	});
}

function buildKeyValueFunction(ctx: BuildContext, node: CstNodes['key_value_function']): KeyValueFunction {
	const hasList = hasPart(node, '(');
	return createNodeOf(node, {
		kind: 'keyValueFunction',
		name: nameOf(ctx, nodeOf(node, 'name')),
		pairs: hasList ? nodePartsOf(node, 'key_value_pair').map((pair) => buildKeyValuePair(ctx, pair)) : null,
	});
}

function buildKeyValuePair(ctx: BuildContext, node: CstNodes['key_value_pair']): KeyValuePair {
	return createNodeOf(node, {
		kind: 'keyValuePair',
		key: nameOf(ctx, node.children[0]),
		value: buildKeyValue(ctx, node),
	});
}

function buildKeyValue(ctx: BuildContext, node: CstNodes['key_value_pair']): KeyValuePair['value'] {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'name constant':
			return buildExpression(ctx, matched.children[1]);
		case 'name - NUMBER':
			return buildNumber(ctx, matched.children[2], true, matched.children[1].start);
		case 'name name':
			return createNodeOf(matched.children[1], { kind: 'columnReference', name: [nameOf(ctx, matched.children[1])] });
		case 'name name ( key_value_pair_optional_element_list )':
			return createNodeOfAt(node, matched.children[1].start, node.end, {
				kind: 'functionCall',
				name: [nameOf(ctx, matched.children[1])],
				arguments: buildExpressionElements(ctx, findNode(matched, 'element_list')),
				hasStar: false,
				isDistinct: false,
				over: null,
				parameters: null,
				filter: null,
				nullTreatment: null,
			});
		case 'name ( key_value_pair_optional_list )':
			return createNodeOfAt(node, matched.children[1].start, node.end, {
				kind: 'keyValueList',
				pairs: nodePartsOf(matched, 'key_value_pair').map((pair) => buildKeyValuePair(ctx, pair)),
			});
		case 'name [ key_value_pair_optional_element_list ]':
			return createNodeOfAt(node, matched.children[1].start, node.end, {
				kind: 'arrayLiteral',
				elements: buildExpressionElements(ctx, findNode(matched, 'element_list')),
			});
	}
}

export function buildCreateDictionary(
	ctx: BuildContext,
	node: CstNodes['create_dictionary_statement'],
): DefinitionStatement {
	const clauses = nodePartsOf(findNode(node, 'dictionary_clauses') ?? node, 'dictionary_clause');
	const clause = (kind: CstNodes['dictionary_clause']['children'][0]['kind']) =>
		clauses.find((item) => item.children[0].kind === kind) ?? null;
	const primary = clause('PRIMARY');
	const source = clause('SOURCE');
	const layout = clause('LAYOUT');
	const lifetime = clause('LIFETIME');
	const range = clause('RANGE');
	const settings = clause('SETTINGS_BRACKET');
	const numberOf = (token: CstToken) => Number(ctx.source.slice(token.start, token.end));
	let lifetimeNode = null;
	if (lifetime !== null) {
		const numbers = tokenPartsOf(lifetime).filter((token) => token.kind === 'NUMBER');
		const names = nodePartsOf(lifetime, 'name').map((name) => nameOf(ctx, name).toUpperCase());
		const minIndex = names.indexOf('MIN');
		const maxIndex = names.indexOf('MAX');
		lifetimeNode = createNodeOf(lifetime, {
			kind: 'dictionaryLifetime',
			min: names.length === 0 ? null : minIndex < 0 ? null : numberOf(numbers[minIndex]),
			max: names.length === 0 ? numberOf(numbers[0]) : numberOf(numbers[maxIndex < 0 ? 0 : maxIndex]),
		});
	}
	let rangeNode = null;
	if (range !== null) {
		const names = nodePartsOf(range, 'name');
		const valueOf = (word: string) => {
			const index = names.findIndex((name, position) => position % 2 === 0 && nameOf(ctx, name).toUpperCase() === word);
			return index < 0 ? '' : nameOf(ctx, names[index + 1]);
		};
		rangeNode = createNodeOf(range, { kind: 'dictionaryRange', min: valueOf('MIN'), max: valueOf('MAX') });
	}
	return createNodeOf(node, {
		kind: 'createDictionary',
		mode: createModeOf(node),
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		hasIfNotExists: findNode(node, 'if_not_exists') !== null,
		uuid: uuidOf(ctx, node),
		cluster: clusterOf(ctx, node),
		attributes: nodePartsOf(node, 'dictionary_attribute').map((attribute) => buildDictionaryAttribute(ctx, attribute)),
		primaryKey: primary === null ? [] : buildExpressionElements(ctx, findNode(primary, 'element_list')),
		source: source === null ? null : buildKeyValueFunction(ctx, nodeOf(source, 'key_value_function')),
		layout: layout === null ? null : buildKeyValueFunction(ctx, nodeOf(layout, 'key_value_function')),
		lifetime: lifetimeNode,
		range: rangeNode,
		settings: settings === null ? [] : buildSettingList(ctx, findNode(settings, 'setting_list')),
		comment: commentOf(ctx, node),
	});
}

/** The phrases of CREATE FUNCTION ... LANGUAGE. */
const wasmPhrases: Phrases = [['FROM'], ['ARGUMENTS'], ['RETURNS'], ['ABI'], ['SHA256_HASH'], ['SETTINGS'], [
	'DETERMINISTIC',
], ['NOT', 'DETERMINISTIC']];

/** CREATE FUNCTION with a lambda or with a LANGUAGE, and DROP FUNCTION. */
export function buildFunctionStatement(
	ctx: BuildContext,
	node: CstNodes['create_function_statement'],
): DefinitionStatement {
	const name = nameOf(ctx, nodeOf(node, 'name'));
	const cluster = clusterOf(ctx, node);
	if (isTokenPart(node.children[0], 'DROP')) {
		const nameNode = nodeOf(node, 'name');
		return createNodeOf(node, {
			kind: 'drop',
			objectType: 'function',
			objects: [createNodeOf(nameNode, { kind: 'objectName', name: [name] })],
			hasIfExists: findNode(node, 'if_exists') !== null,
			isTemporary: false,
			hasIfEmpty: false,
			cluster,
			isSync: false,
		});
	}
	const mode = createModeOf(node);
	const hasIfNotExists = findNode(node, 'if_not_exists') !== null;
	const words = findNode(node, 'word_list');
	if (words === null) {
		return createNodeOf(node, {
			kind: 'createSqlFunction',
			mode,
			name,
			hasIfNotExists,
			cluster,
			body: buildExpression(ctx, nodeOf(node, 'expression')),
		});
	}
	const items = wordItemsOf(ctx, words);
	const clauses = clausesOf(ctx, items.slice(1), wasmPhrases);
	const clause = (clauseName: string) => clauses.find((item) => item.name === clauseName) ?? null;
	const from = clause('FROM');
	const fromValues = from?.values ?? [];
	const textOf = (
		value: (typeof fromValues)[number] | undefined,
	) => (value !== undefined && value.kind === 'stringLiteral'
		? value.value
		: value !== undefined && value.kind === 'columnReference'
		? value.name.join('.')
		: null);
	const returns = clause('RETURNS');
	const returnType = returns === null ? null : returnsTypeOf(ctx, returns.start, returns.end);
	const abi = clause('ABI');
	const hash = clause('SHA256_HASH');
	const deterministic = clauses.find((item) => item.name.endsWith('DETERMINISTIC')) ?? null;
	const settings = clause('SETTINGS');
	return createNodeOf(node, {
		kind: 'createWasmFunction',
		mode,
		name,
		hasIfNotExists,
		cluster,
		module: textOf(fromValues[0]),
		sourceFunction: textOf(
			fromValues.find((value, index) =>
				index > 0 && (value.kind === 'stringLiteral' || value.kind === 'columnReference')
			),
		),
		arguments: argumentsOf(ctx, clause('ARGUMENTS')),
		returns: returnType,
		abi: abi === null ? null : textOf(abi.values[0]),
		hash: hash === null
			? null
			: (stringOfItem(ctx, items.find((item) => item.node.start > hash.start)) ?? textOf(hash.values[0])),
		settings: (settings?.values ?? []).filter((value) => value.kind === 'setting'),
		isDeterministic: deterministic === null ? null : !deterministic.name.startsWith('NOT'),
	});
}

/** The arguments of `ARGUMENTS (name Type, ...)`, read again as the elements of a Tuple. */
function argumentsOf(ctx: BuildContext, clause: WordClause | null): readonly TypeArgument[] {
	const list = clause?.values[0];
	if (list === undefined || list.kind !== 'row') return [];
	return castTypeAt(ctx, list.start, list.end, 'SELECT CAST(NULL AS Tuple')?.arguments ?? [];
}

/** The type after RETURNS, read again as a type. */
function returnsTypeOf(
	ctx: BuildContext,
	start: number,
	end: number,
): TypeName | null {
	const text = ctx.source.slice(start, end).replace(/^RETURNS/i, '');
	const offset = start + ctx.source.slice(start, end).length - text.length;
	const prefix = 'SELECT CAST(NULL AS ';
	if (offset < prefix.length) return null;
	return castTypeAt(ctx, offset, end, prefix);
}

function castTypeAt(
	ctx: BuildContext,
	start: number,
	end: number,
	prefix: string,
): TypeName | null {
	const source = ' '.repeat(start - prefix.length) + prefix + ctx.source.slice(start, end) + ')';
	const built = parseOneAt(ctx, source);
	if (built === null) return null;
	if (built.kind !== 'select') return null;
	const target = built.targets[0]?.expression;
	return target !== undefined && target.kind === 'cast' ? target.type : null;
}

const dropObjects: Readonly<Record<string, 'database' | 'table' | 'view' | 'dictionary'>> = {
	DATABASE: 'database',
	TABLE: 'table',
	VIEW: 'view',
	DICTIONARY: 'dictionary',
};

/** DROP, DETACH and TRUNCATE. */
export function buildDropStatement(ctx: BuildContext, node: CstNodes['drop_statement']): DefinitionStatement {
	const parts = partsOf(node);
	const verb = node.children[0].kind;
	const words = tokenPartsOf(node).map((token) => token.kind);
	const objectWord = words.find((word) => Object.hasOwn(dropObjects, word));
	const conditions = findNode(node, 'drop_conditions');
	const hasIfExists = findNode(node, 'if_exists') !== null
		|| (conditions !== null && findNode(conditions, 'if_exists') !== null);
	const hasIfEmpty = conditions !== null && hasPart(conditions, 'EMPTY');
	const tail = nodeOf(node, 'drop_tail');
	const cluster = clusterOf(ctx, tail);
	const isSync = hasPart(tail, 'SYNC') || hasPart(tail, 'DELAY');
	const list = findNode(node, 'qualified_name_list');
	const database = findNode(node, 'name_or_parameter');
	const objects = list !== null
		? nodePartsOf(list, 'qualified_name').map((name) =>
			createNodeOf(name, { kind: 'objectName', name: qualifiedNameOf(ctx, name) })
		)
		: database !== null
		? [createNodeOf(database, { kind: 'objectName', name: [nameOrParameterOf(ctx, database)] })]
		: [];
	const isTemporary = words.includes('TEMPORARY');
	if (verb === 'TRUNCATE') {
		const isAllTables = words.includes('TABLES');
		const like = parts.find((part) => isTokenPart(part, 'LIKE', 'ILIKE'));
		const pattern = parts.find((part) => isTokenPart(part, 'STRING'));
		return createNodeOf(node, {
			kind: 'truncate',
			objectType: isAllTables ? 'allTables' : (dropObjects[objectWord as string] ?? 'table'),
			name: objects[0].name,
			isTemporary,
			hasIfExists,
			like: like === undefined || pattern === undefined
				? null
				: createNodeOfAt(node, (parts.find((part) => isTokenPart(part, 'NOT_LA')) ?? like).start, pattern.end, {
					kind: 'namePattern',
					pattern: stringOfToken(ctx, pattern),
					isNegated: parts.some((part) => isTokenPart(part, 'NOT_LA')),
					isCaseInsensitive: isTokenPart(like, 'ILIKE'),
				}),
			cluster,
			isSync,
		});
	}
	const objectType = dropObjects[objectWord as string];
	if (verb === 'DETACH') {
		return createNodeOf(node, {
			kind: 'detach',
			objectType,
			objects,
			isTemporary,
			hasIfExists,
			hasIfEmpty,
			cluster,
			isPermanent: hasPart(tail, 'PERMANENTLY'),
			isSync,
		});
	}
	return createNodeOf(node, {
		kind: 'drop',
		objectType,
		objects,
		hasIfExists,
		isTemporary,
		hasIfEmpty,
		cluster,
		isSync,
	});
}

export function buildUndrop(ctx: BuildContext, node: CstNodes['undrop_statement']): DefinitionStatement {
	return createNodeOf(node, {
		kind: 'undrop',
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		uuid: uuidOf(ctx, node),
		cluster: clusterOf(ctx, node),
	});
}

export function buildRename(ctx: BuildContext, node: CstNodes['rename_statement']): DefinitionStatement {
	const names = nodePartsOf(node, 'qualified_name');
	const words = tokenPartsOf(node).map((token) => token.kind);
	if (words[0] === 'EXCHANGE') {
		return createNodeOf(node, {
			kind: 'exchange',
			objectType: words.includes('TABLES') ? 'table' : 'dictionary',
			left: qualifiedNameOf(ctx, names[0]),
			right: qualifiedNameOf(ctx, names[1]),
			cluster: clusterOf(ctx, node),
		});
	}
	const pairs = [];
	for (let index = 0; index + 1 < names.length; index += 2) {
		pairs.push(
			createNodeOfAt(names[index], names[index].start, names[index + 1].end, {
				kind: 'renamePair',
				from: qualifiedNameOf(ctx, names[index]),
				to: qualifiedNameOf(ctx, names[index + 1]),
			}),
		);
	}
	const objectType = words.includes('DICTIONARY') ? 'dictionary' : words.includes('DATABASE') ? 'database' : 'table';
	return createNodeOf(node, {
		kind: 'renameObjects',
		objectType,
		hasIfExists: findNode(node, 'if_exists') !== null,
		pairs,
		cluster: clusterOf(ctx, node),
	});
}

/** CREATE INDEX, DROP INDEX and DROP PROJECTION, and CREATE HYPOTHETICAL PROJECTION. */
export function buildIndexStatement(ctx: BuildContext, node: CstNodes['index_statement']): DefinitionStatement {
	const words = tokenPartsOf(node).map((token) => token.kind);
	const name = nameOf(ctx, nodeOf(node, 'name'));
	const table = qualifiedNameOf(ctx, nodeOf(node, 'qualified_name'));
	if (words[0] === 'DROP') {
		return createNodeOf(node, {
			kind: 'dropIndex',
			objectType: words.includes('PROJECTION') ? 'projection' : 'index',
			isHypothetical: words.includes('HYPOTHETICAL'),
			hasIfExists: findNode(node, 'if_exists') !== null,
			name,
			table,
		});
	}
	const hasIfNotExists = findNode(node, 'if_not_exists') !== null;
	if (words.includes('PROJECTION')) {
		return createNodeOf(node, {
			kind: 'createProjection',
			hasIfNotExists,
			name,
			table,
			query: buildProjectionQuery(ctx, nodeOf(node, 'projection_select')),
			settings: buildSettingList(ctx, findNode(node, 'setting_list')),
		});
	}
	const expression = nodeOf(node, 'index_expression');
	const [first] = expression.children;
	const elements = first.kind === '('
		? nodePartsOf(expression, 'order_by_element').map((element) => {
			const value = buildElementExpression(ctx, nodeOf(element, 'element'));
			const isColumn = value.kind === 'columnReference' && value.name.length === 1;
			return createNodeOf(element, {
				kind: 'indexElement',
				column: isColumn ? value.name[0] : null,
				expression: isColumn ? null : value,
				direction: directionOf(findNode(element, 'sort_direction')),
			});
		})
		: [
			first.kind === 'function_call'
				? createNodeOf(expression, {
					kind: 'indexElement',
					column: null,
					expression: buildFunctionCall(ctx, first),
					direction: null,
				})
				: createNodeOf(expression, {
					kind: 'indexElement',
					column: nameOf(ctx, first),
					expression: null,
					direction: null,
				}),
		];
	const type = findNode(node, 'data_type');
	const granularity = findToken(node, 'NUMBER');
	return createNodeOf(node, {
		kind: 'createIndex',
		isUnique: words.includes('UNIQUE'),
		isHypothetical: words.includes('HYPOTHETICAL'),
		hasIfNotExists,
		name,
		table,
		elements,
		type: type === null ? null : buildDataType(ctx, type),
		granularity: granularity === null ? null : Number(ctx.source.slice(granularity.start, granularity.end)),
	});
}

const namedObjects: Readonly<Record<string, NamedObjectType>> = {
	NAMED: 'namedCollection',
	WORKLOAD: 'workload',
	RESOURCE: 'resource',
	HANDLER: 'handler',
};

/** The phrases of the clauses of the named objects. */
const namedObjectPhrases: Readonly<Record<NamedObjectType, Phrases>> = {
	namedCollection: [['AS'], ['SET'], ['DELETE'], ['OVERRIDABLE'], ['NOT', 'OVERRIDABLE']],
	workload: [['IN'], ['SETTINGS'], ['FOR']],
	resource: [],
	handler: [['URL'], ['URL', 'REGEXP'], ['METHODS'], ['PROTOCOL'], ['AS'], ['SETTINGS']],
};

/**
 * CREATE, ALTER and DROP of named collections, workloads, resources and handlers. The words are `[IF [NOT] EXISTS] name
 * [ON CLUSTER c]` and the clauses. The query of a handler after AS is its statement.
 */
export function buildNamedObjectStatement(
	ctx: BuildContext,
	node: CstNodes['named_object_statement'],
): DefinitionStatement {
	const verb = node.children[0].kind;
	const objectType = namedObjects[nodeOf(node, 'named_object').children[0].kind];
	const items = wordItemsOf(ctx, nodeOf(node, 'word_list'));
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
	const nameItem = items[index++];
	const name = isName(nameItem) ? nameOfItem(ctx, nameItem) : ctx.source.slice(nameItem.node.start, nameItem.node.end);
	let cluster: string | null = null;
	if (items[index]?.word === 'ON' && items[index + 1]?.word === 'CLUSTER' && items[index + 2] !== undefined) {
		const clusterItem = items[index + 2];
		cluster = stringOfItem(ctx, clusterItem) ?? nameOfItem(ctx, clusterItem);
		index += 3;
	}
	const rest = items.slice(index);
	if (verb === 'DROP') return createNodeOf(node, { kind: 'dropNamedObject', objectType, name, hasIfExists, cluster });
	const clauses = clausesOf(
		ctx,
		rest,
		namedObjectPhrases[objectType],
		objectType === 'handler' ? new Set(['AS']) : new Set(),
	);
	if (verb === 'ALTER') {
		return createNodeOf(node, { kind: 'alterNamedObject', objectType, name, hasIfExists, cluster, clauses });
	}
	return createNodeOf(node, {
		kind: 'createNamedObject',
		mode: createModeOf(node),
		objectType,
		name,
		hasIfNotExists,
		cluster,
		clauses,
	});
}
