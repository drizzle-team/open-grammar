import { unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { systemCommands } from '../../checks/phrases.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	createNodeOf,
	createNodeOfAt,
	findNode,
	findToken,
	hasPart,
	isNodePart,
	isTokenPart,
	nodeOf,
	nodePartsOf,
	tokenPartsOf,
} from '../cst.ts';
import type {
	Backup,
	BackupElement,
	Explain,
	ExplainTransaction,
	Show,
	SystemCommand,
} from '../types/administration.ts';
import type { NamePattern, WordClause } from '../types/definitions.ts';
import type { Statement } from '../types/statement.ts';
import { buildPartition } from './dml.ts';
import { buildExpression, buildExpressionElements } from './expressions.ts';
import { clusterOf, qualifiedNameOf, stringOfToken, upperWordsOf } from './names.ts';
import { buildQueryInBrackets, buildSettingList, buildTableExpression } from './queries.ts';
import {
	clausesOf,
	isName,
	nameOfItem,
	parseExpressionAt,
	phraseAt,
	type Phrases,
	stringOfItem,
	valuesOf,
	type WordItem,
	wordItemsOf,
} from './words.ts';

const explainTypes: Readonly<Record<string, Explain['explainType']>> = {
	AST: 'ast',
	SYNTAX: 'syntax',
	'QUERY TREE': 'queryTree',
	PIPELINE: 'pipeline',
	PLAN: 'plan',
	ESTIMATE: 'estimate',
	ANALYZE: 'analyze',
	WHATIF: 'whatIf',
};

/** `EXPLAIN [kind] [settings] statement`. A statement in brackets is the statement. */
export function buildExplain(ctx: BuildContext, node: CstNodes['explain_statement']): Explain {
	const kind = findNode(node, 'explain_kind');
	const settings = findNode(node, 'setting_list');
	const body = findNode(node, 'query_body') ?? findNode(node, 'non_query_statement');
	if (body === null) throw unexpectedNode(node);
	return createNodeOf(node, {
		kind: 'explain',
		explainType: kind === null ? 'plan' : explainTypes[upperWordsOf(ctx, tokenPartsOf(kind))],
		settings: settings === null ? [] : buildSettingList(ctx, settings),
		statement: explainedStatementOf(ctx, body),
	});
}

/** The statement of EXPLAIN. EXPLAIN in brackets after EXPLAIN is the statement, as `EXPLAIN AST (EXPLAIN SYNTAX ...)`. */
function explainedStatementOf(ctx: BuildContext, body: CstNodes['query_body' | 'non_query_statement']): Statement {
	const select = body.kind === 'query_body' ? findNode(body, 'select_statement') : null;
	let current = select === null ? null : findNode(select, 'select_with_parens');
	while (current !== null) {
		const inner: CstNodes['select_with_parens']['children'][1] = current.children[1];
		if (isNodePart(inner, 'explain_statement')) return buildExplainStatement(ctx, inner);
		current = isNodePart(inner, 'select_with_parens') ? inner : null;
	}
	return ctx.buildBody(ctx, body);
}

export function buildExplainStatement(
	ctx: BuildContext,
	node: CstNodes['explain_statement'],
): Explain | ExplainTransaction {
	if (findNode(node, 'query_body') === null && findNode(node, 'non_query_statement') === null) {
		return createNodeOf(node, { kind: 'explainTransaction' });
	}
	return buildExplain(ctx, node);
}

export function buildDescribe(ctx: BuildContext, node: CstNodes['describe_statement']): Statement {
	const table = findNode(node, 'table_expression');
	const query = findNode(node, 'select_no_parens');
	const settings = findNode(node, 'settings_clause');
	return createNodeOf(node, {
		kind: 'describe',
		isTemporary: hasPart(node, 'TEMPORARY'),
		table: table === null ? null : buildTableExpression(ctx, table),
		query: query === null ? null : buildQueryInBrackets(ctx, query),
		settings: settings === null ? [] : buildSettingList(ctx, findNode(settings, 'setting_list')),
	});
}

export function buildExists(ctx: BuildContext, node: CstNodes['exists_statement']): Statement {
	const words = tokenPartsOf(node).map((token) => token.kind);
	const objectType = words.includes('DATABASE')
		? 'database'
		: words.includes('DICTIONARY')
		? 'dictionary'
		: words.includes('VIEW')
		? 'view'
		: 'table';
	return createNodeOf(node, {
		kind: 'existsObject',
		objectType,
		isTemporary: words.includes('TEMPORARY'),
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
	});
}

export function buildCheck(ctx: BuildContext, node: CstNodes['check_statement']): Statement {
	const name = findNode(node, 'qualified_name');
	const partition = findNode(node, 'partition');
	const part = findToken(node, 'STRING');
	return createNodeOf(node, {
		kind: 'checkTable',
		name: name === null ? null : qualifiedNameOf(ctx, name),
		partition: partition === null ? null : buildPartition(ctx, partition),
		part: part === null ? null : stringOfToken(ctx, part),
	});
}

export function buildOptimize(ctx: BuildContext, node: CstNodes['optimize_statement']): Statement {
	const options = nodePartsOf(node, 'optimize_option');
	const option = (kind: CstNodes['optimize_option']['children'][0]['kind']) =>
		options.find((item) => item.children[0].kind === kind) ?? null;
	const deduplicate = option('DEDUPLICATE');
	const dryRun = option('DRY');
	const partition = findNode(node, 'partition');
	return createNodeOf(node, {
		kind: 'optimize',
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		cluster: clusterOf(ctx, node),
		partition: partition === null ? null : buildPartition(ctx, partition),
		isFinal: option('FINAL') !== null,
		isForce: option('FORCE') !== null,
		deduplicate: deduplicate === null
			? null
			: createNodeOf(deduplicate, {
				kind: 'deduplicate',
				columns: buildExpressionElements(ctx, findNode(deduplicate, 'element_list')),
			}),
		isCleanup: option('CLEANUP') !== null,
		dryRunParts: dryRun === null
			? null
			: tokenPartsOf(dryRun).filter((token) => token.kind === 'STRING').map((token) => stringOfToken(ctx, token)),
	});
}

export function buildKill(ctx: BuildContext, node: CstNodes['kill_statement']): Statement {
	const words = tokenPartsOf(node).map((token) => token.kind);
	const target = words.includes('MUTATION') ? 'mutation' : words.includes('TRANSACTION') ? 'transaction' : 'query';
	const modeWord = words.find((word) => word === 'SYNC' || word === 'ASYNC' || word === 'TEST');
	return createNodeOf(node, {
		kind: 'kill',
		target,
		cluster: clusterOf(ctx, node),
		where: buildExpression(ctx, nodeOf(node, 'expression')),
		mode: modeWord === undefined ? null : (modeWord.toLowerCase() as 'sync' | 'async' | 'test'),
	});
}

/** The words of SHOW that are synonyms of a form. */
const showSynonyms: Readonly<Record<string, string>> = {
	FIELDS: 'COLUMNS',
	INDEX: 'INDEXES',
	INDICES: 'INDEXES',
	KEYS: 'INDEXES',
	PROFILES: 'SETTINGS PROFILES',
	POLICIES: 'ROW POLICIES',
};

/** The phrases of the forms of SHOW, after FULL, EXTENDED, TEMPORARY and CHANGED. */
const showPhrases: Phrases = [
	['CREATE', 'TABLE'],
	['CREATE', 'TEMPORARY', 'TABLE'],
	['CREATE', 'VIEW'],
	['CREATE', 'DICTIONARY'],
	['CREATE', 'DATABASE'],
	['CREATE', 'USER'],
	['CREATE', 'ROLE'],
	['CREATE', 'QUOTA'],
	['CREATE', 'ROW', 'POLICY'],
	['CREATE', 'POLICY'],
	['CREATE', 'SETTINGS', 'PROFILE'],
	['CREATE', 'PROFILE'],
	['CREATE', 'MASKING', 'POLICY'],
	['CREATE', 'USERS'],
	['CREATE', 'ROLES'],
	['CREATE', 'QUOTAS'],
	['CREATE', 'ROW', 'POLICIES'],
	['CREATE', 'POLICIES'],
	['CREATE', 'SETTINGS', 'PROFILES'],
	['CREATE', 'PROFILES'],
	['CREATE'],
	['DATABASES'],
	['CLUSTERS'],
	['CLUSTER'],
	['MERGES'],
	['FILESYSTEM', 'CACHES'],
	['SETTINGS'],
	['SETTING'],
	['TABLES'],
	['DICTIONARIES'],
	['COLUMNS'],
	['FIELDS'],
	['ENGINES'],
	['FUNCTIONS'],
	['INDEX'],
	['INDEXES'],
	['INDICES'],
	['KEYS'],
	['DATABASE'],
	['DICTIONARY'],
	['VIEW'],
	['TABLE'],
	['PROCESSLIST'],
	['ACCESS'],
	['USERS'],
	['ROLES'],
	['SETTINGS', 'PROFILES'],
	['PROFILES'],
	['ROW', 'POLICIES'],
	['POLICIES'],
	['QUOTAS'],
	['MASKING', 'POLICIES'],
	['CURRENT', 'ROLES'],
	['ENABLED', 'ROLES'],
	['CURRENT', 'QUOTA'],
	['QUOTA'],
	['GRANTS'],
	['PRIVILEGES'],
];

/** The forms whose name after the phrase is the target. */
const showTargets: ReadonlySet<string> = new Set([
	'CLUSTER',
	'SETTING',
	'DATABASE',
	'DICTIONARY',
	'VIEW',
	'TABLE',
	'QUOTA',
]);

/** The clause words of SHOW after the form. */
const showClausePhrases: Phrases = [
	['FROM'],
	['IN'],
	['LIKE'],
	['ILIKE'],
	['NOT', 'LIKE'],
	['NOT', 'ILIKE'],
	['WHERE'],
	['LIMIT'],
	['FOR'],
	['ON'],
	['WITH', 'IMPLICIT'],
	['FINAL'],
	['EXCEPT'],
];

/** The upper case word of an item for SHOW, which reads NOT before LIKE as NOT_LA. */
function showWordOf(ctx: BuildContext, item: WordItem): string | null {
	if (item.word !== null) return item.word;
	if (item.symbol === 'NOT_LA') return 'NOT';
	if (item.symbol === 'SETTINGS_PROFILE') {
		return ctx.source.slice(item.node.start, item.node.end).toUpperCase().replace(/\s+/g, ' ');
	}
	return null;
}

/**
 * SHOW with its form, read from the words: the modifiers, the phrase of the form, the target, and FROM, LIKE, WHERE and
 * LIMIT. WHERE and LIMIT take an expression, which the builder reads again from the text.
 */
export function buildShow(ctx: BuildContext, node: CstNodes['show_statement']): Show {
	const raw = wordItemsOf(ctx, nodeOf(node, 'word_list'));
	const items = raw.flatMap((item): WordItem[] => {
		const word = showWordOf(ctx, item);
		if (word === null || !word.includes(' ')) return [{ ...item, word }];
		return word.split(' ').map((part) => ({ ...item, word: part }));
	});
	let index = 0;
	const flags = new Set<string>();
	while (
		['FULL', 'EXTENDED', 'TEMPORARY', 'CHANGED'].includes(items[index]?.word ?? '')
		&& phraseAt(items, index, showPhrases) === 0
	) flags.add(items[index++].word as string);
	const length = phraseAt(items, index, showPhrases);
	let words = items.slice(index, index + length).map((item) => item.word as string);
	index += length;
	if (words[1] === 'TEMPORARY') {
		flags.add('TEMPORARY');
		words = words.filter((word) => word !== 'TEMPORARY');
	}
	const form = words.map((
		word,
		position,
	) => (position === words.length - 1 || words.length === 1 ? (showSynonyms[word] ?? word) : word)).join(' ');
	let target = null;
	const isCreate = words[0] === 'CREATE';
	if ((showTargets.has(form) || isCreate) && index < items.length && phraseAt(items, index, showClausePhrases) === 0) {
		const parts: string[] = [];
		const start = items[index].node.start;
		let end = items[index].node.end;
		while (index < items.length && (isName(items[index]) || stringOfItem(ctx, items[index]) !== null)) {
			parts.push(stringOfItem(ctx, items[index]) ?? nameOfItem(ctx, items[index]));
			end = items[index].node.end;
			index++;
			if (items[index]?.symbol === '.' && items[index + 1] !== undefined) index++;
			else break;
		}
		if (parts.length > 0) target = { name: parts, start, end };
	}
	let rest = items.slice(index);
	let where = null;
	let limit = null;
	// WHERE takes an expression up to LIMIT or the end, also with the words of the clauses, such as LIKE.
	const whereIndex = rest.findIndex((item) => item.word === 'WHERE');
	if (whereIndex >= 0 && whereIndex + 1 < rest.length) {
		const limitIndex = rest.findIndex((item, position) => position > whereIndex && item.word === 'LIMIT');
		const end = limitIndex < 0 ? rest.length : limitIndex;
		where = parseExpressionAt(ctx, rest[whereIndex + 1].node.start, rest[end - 1].node.end);
		if (where !== null) {
			if (limitIndex >= 0 && limitIndex + 1 < rest.length) {
				limit = parseExpressionAt(ctx, rest[limitIndex + 1].node.start, rest[rest.length - 1].node.end);
			}
			rest = [...rest.slice(0, whereIndex), ...(limit === null ? rest.slice(end) : [])];
		}
	}
	const clauses = clausesOf(ctx, rest, showClausePhrases);
	let from: string | null = null;
	let like: NamePattern | null = null;
	const others: WordClause[] = [];
	for (const clause of clauses) {
		const [value] = clause.values;
		if (
			(clause.name === 'FROM' || clause.name === 'IN') && from === null && value !== undefined
			&& (value.kind === 'columnReference' || value.kind === 'stringLiteral')
		) {
			if (value.kind === 'stringLiteral') from = value.value;
			else if (value.name.length === 1 && clause.values.length === 1) from = value.name[0];
			else {
				others.push(clause);
				continue;
			}
			continue;
		}
		if (clause.name.endsWith('LIKE') && value !== undefined && value.kind === 'stringLiteral') {
			like = createNodeOfAt(clause.cst, clause.start, clause.end, {
				kind: 'namePattern',
				pattern: value.value,
				isNegated: clause.name.startsWith('NOT'),
				isCaseInsensitive: clause.name.endsWith('ILIKE'),
			});
			continue;
		}
		if (clause.name === 'LIMIT' && limit === null) {
			const first = rest.find((item) => item.node.start >= clause.start && item.node.start > clause.start);
			const expression = first === undefined ? null : parseExpressionAt(ctx, first.node.start, clause.end);
			if (expression !== null) {
				limit = expression;
				continue;
			}
		}
		others.push(clause);
	}
	return createNodeOf(node, {
		kind: 'show',
		form,
		isFull: flags.has('FULL'),
		isExtended: flags.has('EXTENDED'),
		isTemporary: flags.has('TEMPORARY'),
		target: target === null ? null : target.name,
		from,
		like,
		where,
		limit,
		clauses: others,
	});
}

const systemPhrases: Phrases = systemCommands.map((command) => command.split(' '));

/**
 * SYSTEM with its command: the phrase of the command, ON CLUSTER, and the clauses after it. DROP before a cache is the
 * older word of CLEAR, as the list of the commands has both.
 */
export function buildSystem(ctx: BuildContext, node: CstNodes['system_statement']): SystemCommand {
	const items = wordItemsOf(ctx, nodeOf(node, 'word_list'));
	const length = phraseAt(items, 0, systemPhrases);
	const words = items.slice(0, length).map((item) => item.word as string);
	const command = (words[0] === 'DROP' && words.at(-1)?.startsWith('CACHE') ? ['CLEAR', ...words.slice(1)] : words)
		.join(' ');
	let rest = items.slice(length);
	let cluster: string | null = null;
	const on = rest.findIndex((item, index) =>
		item.word === 'ON' && rest[index + 1]?.word === 'CLUSTER' && rest[index + 2] !== undefined
	);
	if (on >= 0) {
		const clusterItem = rest[on + 2];
		cluster = stringOfItem(ctx, clusterItem) ?? nameOfItem(ctx, clusterItem);
		rest = [...rest.slice(0, on), ...rest.slice(on + 3)];
	}
	const clauses = clausesOf(ctx, rest, [
		['FROM'],
		['ON'],
		['SETTINGS'],
		['WITH'],
		['FOR'],
		['LIKE'],
		['TO'],
		['ALL'],
		['RETURN'],
		['STRICT'],
		['LIGHTWEIGHT'],
		['PULL'],
		['IF', 'EXISTS'],
	]);
	return createNodeOf(node, { kind: 'system', command, cluster, clauses });
}

const backupObjects: Readonly<Record<string, BackupElement['objectType']>> = {
	TABLE: 'table',
	VIEW: 'view',
	DICTIONARY: 'dictionary',
	DATABASE: 'database',
	ALL: 'all',
};

/** BACKUP and RESTORE: the elements and ON CLUSTER before TO or FROM, the destination and ASYNC. SETTINGS belong to the output. */
export function buildBackup(ctx: BuildContext, node: CstNodes['backup_statement']): Backup {
	const operation = isTokenPart(node.children[0], 'RESTORE') ? 'restore' : 'backup';
	const items = wordItemsOf(ctx, nodeOf(node, 'word_list'));
	const directionWord = operation === 'backup' ? 'TO' : 'FROM';
	const elements: BackupElement[] = [];
	let index = 0;
	let cluster: string | null = null;
	while (index < items.length && items[index].word !== directionWord) {
		const start = index;
		let isTemporary = false;
		if (items[index].word === 'TEMPORARY') {
			isTemporary = true;
			index++;
		}
		const objectWord = items[index]?.word ?? '';
		const objectType = isTemporary ? 'temporaryTable' : backupObjects[objectWord];
		if (objectType === undefined) {
			if (items[index].word === 'ON' && items[index + 1]?.word === 'CLUSTER' && items[index + 2] !== undefined) {
				cluster = stringOfItem(ctx, items[index + 2]) ?? nameOfItem(ctx, items[index + 2]);
				index += 3;
				continue;
			}
			index++;
			continue;
		}
		index++;
		const readName = () => {
			const parts: string[] = [];
			while (index < items.length && isName(items[index]) && items[index].word !== directionWord) {
				parts.push(nameOfItem(ctx, items[index]));
				index++;
				if (items[index]?.symbol === '.') index++;
				else break;
			}
			return parts.length === 0 ? null : parts;
		};
		const name = objectType === 'all' ? null : readName();
		let alias = null;
		if (items[index]?.word === 'AS') {
			index++;
			alias = readName();
		}
		const clauseStart = index;
		const isCluster = (at: number) => items[at].word === 'ON' && items[at + 1]?.word === 'CLUSTER';
		while (
			index < items.length && items[index].word !== directionWord && items[index].symbol !== ',' && !isCluster(index)
		) index++;
		const clauses = clausesOf(ctx, items.slice(clauseStart, index), [
			['PARTITION'],
			['PARTITIONS'],
			['EXCEPT', 'TABLES'],
			['EXCEPT', 'TABLE'],
			['EXCEPT', 'DATABASES'],
			['EXCEPT', 'DATABASE'],
		]);
		const end = items[index - 1].node.end;
		elements.push(
			createNodeOfAt(items[start].node, items[start].node.start, end, {
				kind: 'backupElement',
				objectType,
				name,
				alias,
				clauses,
			}),
		);
		if (items[index]?.symbol === ',') index++;
	}
	index++;
	let destination = null;
	const destinationItem = items[index];
	if (destinationItem !== undefined && destinationItem.symbol === null) {
		// The destination is an engine of backups with its arguments, such as `Disk('backups', 'a.zip')` or `Null`.
		const list = items[index + 1];
		const hasList = list !== undefined && isTokenPart(list.node.children[0], '(');
		const expression = hasList ? parseExpressionAt(ctx, destinationItem.node.start, list.node.end) : null;
		const values = hasList
			? valuesOf(ctx, wordItemsOf(ctx, findNode(list.node, 'word_list'))).filter((value) =>
				value.kind !== 'wordPair' && value.kind !== 'typeName'
			)
			: [];
		destination = expression !== null && expression.kind === 'functionCall'
			? expression
			: createNodeOfAt(destinationItem.node, destinationItem.node.start, (hasList ? list : destinationItem).node.end, {
				kind: 'functionCall',
				name: [ctx.source.slice(destinationItem.node.start, destinationItem.node.end)],
				arguments: values,
				hasStar: false,
				isDistinct: false,
				over: null,
				parameters: null,
				filter: null,
				nullTreatment: null,
			});
		index += hasList ? 2 : 1;
	}
	const rest = items.slice(index);
	const clauses = clausesOf(ctx, rest, [['ASYNC'], ['SYNC']]);
	return createNodeOf(node, {
		kind: 'backup',
		operation,
		elements,
		cluster,
		destination,
		isAsync: clauses.some((clause) => clause.name === 'ASYNC'),
	});
}
