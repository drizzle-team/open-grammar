import {
	childOf,
	createImpliedNode,
	findChild,
	isProduction,
	matchProduction,
	sourceText,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstElement, CstToken } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	chainOf,
	createNodeOf,
	createNodeOfAt,
	findNode,
	findToken,
	hasPart,
	isNodePart,
	isTokenPart,
	itemsOf,
	nodeAfter,
	nodeOf,
	nodePartsOf,
	partsOf,
	tokenPartsOf,
} from '../cst.ts';
import type { AllColumns, Expression, FunctionCall, StringLiteral, WindowDefinition } from '../types/expressions.ts';
import type {
	Alias,
	Assignment,
	CommonTableExpression,
	FromItem,
	GroupingElement,
	InterpolateItem,
	IntoOutfile,
	Join,
	LimitBy,
	LimitRange,
	MapLiteral,
	PipeStep,
	QueryOutput,
	SampleClause,
	SampleRatio,
	Select,
	SelectStatement,
	SetOperation,
	Setting,
	SortAll,
	StreamClause,
	Target,
	Top,
	WithClause,
	WithExpression,
} from '../types/queries.ts';
import type { OutputStatement, Statement } from '../types/statement.ts';
import {
	buildElementExpression,
	buildElementList,
	buildExpression,
	buildExpressionElements,
	buildSortItems,
	buildWindowSpecification,
	directionOf,
} from './expressions.ts';
import { buildNumber, nameListOf, nameOf, qualifiedNameOf, stringOfToken } from './names.ts';

/** Builds a `select_statement`: a query with or without brackets. A query in brackets is the query. */
export function buildSelectStatement(ctx: BuildContext, node: CstNodes['select_statement']): SelectStatement {
	return buildQueryInBrackets(ctx, node.children[0]);
}

/** A query in brackets, also in more brackets, or `(EXPLAIN ...)`. */
export function buildQueryInBrackets(
	ctx: BuildContext,
	node: CstNodes['select_with_parens' | 'leading_select' | 'select_no_parens'],
): SelectStatement {
	let current = node;
	for (;;) {
		if (current.kind === 'leading_select') return buildLeadingSelect(ctx, current);
		if (current.kind === 'select_no_parens') return buildSelectNoParens(ctx, current);
		const inner = current.children[1];
		if (inner.kind === 'explain_statement') return buildExplainQuery(ctx, current, inner);
		current = inner;
	}
}

/**
 * `(EXPLAIN [kind] [settings] query)`, which the parser of ClickHouse reads as
 * `SELECT * FROM viewExplain('EXPLAIN kind', 'settings', (query))`.
 */
function buildExplainQuery(
	ctx: BuildContext,
	brackets: CstNodes['select_with_parens'],
	node: CstNodes['explain_statement'],
): Select {
	const kind = findNode(node, 'explain_kind');
	const settings = findNode(node, 'setting_list');
	const explainWord = node.children[0];
	// The kind is EXPLAIN with the words of the kind, and EXPLAIN PLAN is EXPLAIN. The settings are `name = value, ...`.
	const ownWords = tokenPartsOf(node).filter((token) => token.kind === 'CURRENT' || token.kind === 'TRANSACTION');
	const words = [explainWord, ...(kind === null ? ownWords : tokenPartsOf(kind))];
	const kindEnd = words[words.length - 1].end;
	const kindWords = words.map((word) => ctx.source.slice(word.start, word.end).toUpperCase());
	const kindText = createNodeOfAt(node, explainWord.start, kindEnd, {
		kind: 'stringLiteral',
		value: kindWords.join(' ') === 'EXPLAIN PLAN' ? 'EXPLAIN' : kindWords.join(' '),
	});
	const settingsText = settings === null
		? createImpliedNode<StringLiteral>(kind ?? explainWord, { kind: 'stringLiteral', value: '' })
		: createNodeOf(settings, {
			kind: 'stringLiteral',
			value: itemsOf(settings, 'setting')
				.map((setting) => {
					const value = setting.children[2];
					return value === undefined
						? ctx.source.slice(setting.start, setting.end)
						: `${ctx.source.slice(setting.children[0].start, setting.children[0].end)} = ${
							ctx.source.slice(value.start, value.end)
						}`;
				})
				.join(', '),
		});
	const body = findNode(node, 'query_body');
	const query = body === null ? null : findNode(body, 'select_statement');
	const queryArguments = query === null
		? []
		: [createNodeOf(brackets, { kind: 'scalarSubquery', query: buildSelectStatement(ctx, query) } as const)];
	const call: FunctionCall = createNodeOf(brackets, {
		kind: 'functionCall',
		name: ['viewExplain'],
		arguments: [kindText, settingsText, ...queryArguments],
		hasStar: false,
		isDistinct: false,
		over: null,
		parameters: null,
		filter: null,
		nullTreatment: null,
	});
	const source = createNodeOf(brackets, {
		kind: 'functionSource',
		function: call,
		alias: null,
		isFinal: false,
		sample: null,
		stream: null,
	});
	const star = createNodeOfAt(explainWord, explainWord.start, explainWord.start, {
		kind: 'allColumns',
		qualifier: [],
		transformers: [],
	});
	return createNodeOf(brackets, {
		kind: 'select',
		with: null,
		isDistinct: false,
		distinctOn: [],
		top: null,
		targets: [
			createNodeOfAt(explainWord, explainWord.start, explainWord.start, {
				kind: 'target',
				expression: star,
				alias: null,
			}),
		],
		from: [source],
		prewhere: null,
		where: null,
		groupBy: [],
		isGroupByAll: false,
		groupByModifiers: [],
		having: null,
		windows: [],
		qualify: null,
		orderBy: [],
		orderByAll: null,
		isShuffled: false,
		interpolate: null,
		limitBy: null,
		limit: null,
		offset: null,
		hasTies: false,
		limitRange: null,
		settings: [],
		pipeSteps: [],
	});
}

function buildSelectNoParens(ctx: BuildContext, node: CstNodes['select_no_parens']): SelectStatement {
	const child = node.children[0];
	return child.kind === 'simple_select' ? buildSimpleSelect(ctx, child) : buildSetOperation(ctx, child);
}

/** An operand of a set operation. */
function buildSelectOperand(ctx: BuildContext, node: CstNodes['select_operand']): SelectStatement {
	const child = node.children[0];
	switch (child.kind) {
		case 'simple_select':
			return buildSimpleSelect(ctx, child);
		case 'select_with_parens':
			return buildQueryInBrackets(ctx, child);
		case 'set_operation':
			return buildSetOperation(ctx, child);
	}
}

/** A chain of set operations, which the parser nests on the left. The walk goes down the chain in a loop. */
function buildSetOperation(ctx: BuildContext, node: CstNodes['set_operation']): SelectStatement {
	const links = [node];
	let first = node.children[0];
	while (isProduction(ctx, first, 'set_operation')) {
		const link = first.children[0];
		links.push(link);
		first = link.children[0];
	}
	let result = buildSelectOperand(ctx, first);
	for (let index = links.length - 1; index >= 0; index--) {
		const link = links[index];
		result = createNodeOf(link, setOperationFields(ctx, link.children[1], link.children[2], result, link.children[3]));
	}
	return result;
}

/**
 * A query of a table function such as `view(SELECT ...)`, which starts with SELECT, WITH or FROM. The CST holds a chain of
 * set operations here as one flat node.
 */
function buildLeadingSelect(ctx: BuildContext, node: CstNodes['leading_select']): SelectStatement {
	const children = chainOf(node);
	const first = children[0];
	if (!isNodePart(first, 'simple_select')) throw unexpectedNode(node);
	let result: SelectStatement = buildSimpleSelect(ctx, first);
	for (let index = 1; index < children.length; index += 3) {
		const operatorToken = children[index];
		const quantifier = children[index + 1];
		const operand = children[index + 2];
		if (
			!isTokenPart(operatorToken, 'UNION', 'EXCEPT', 'INTERSECT') || !isNodePart(quantifier, 'set_quantifier')
			|| !isNodePart(operand, 'select_operand')
		) throw unexpectedNode(node);
		result = createNodeOfAt(
			node,
			node.start,
			operand.end,
			setOperationFields(ctx, operatorToken, quantifier, result, operand),
		);
	}
	return result;
}

function setOperatorOf(token: CstToken): SetOperation['operator'] {
	return token.kind === 'UNION' ? 'union' : token.kind === 'EXCEPT' ? 'except' : 'intersect';
}

function setOperationFields(
	ctx: BuildContext,
	operatorToken: CstToken,
	quantifier: CstNodes['set_quantifier'],
	left: SelectStatement,
	operand: CstNodes['select_operand'],
) {
	return {
		kind: 'setOperation',
		operator: setOperatorOf(operatorToken),
		isAll: hasPart(quantifier, 'ALL'),
		isDistinct: hasPart(quantifier, 'DISTINCT'),
		left,
		right: buildSelectOperand(ctx, operand),
	} as const;
}

/** A SELECT with its SETTINGS and its pipe steps. */
function buildSimpleSelect(ctx: BuildContext, node: CstNodes['simple_select']): Select {
	const core = nodeOf(node, 'select_core');
	const settings = nodePartsOf(node, 'setting_list').flatMap((list) => buildSettingList(ctx, list));
	const steps = nodePartsOf(node, 'pipe_step').map((step) => buildPipeStep(ctx, step));
	return buildSelectCore(ctx, core, node, settings, steps);
}

function buildSelectCore(
	ctx: BuildContext,
	core: CstNodes['select_core'],
	node: CstNodes['simple_select'],
	settings: Setting[],
	pipeSteps: PipeStep[],
): Select {
	const withNode = findNode(core, 'with_clause');
	const modifier = findNode(core, 'select_modifier');
	const list = findNode(core, 'select_list');
	const from = findNode(core, 'from_clause');
	const tail = nodeOf(core, 'select_tail');
	const targets: Target[] = list === null
		? [impliedStar(core, nodeOf(core, 'from_clause'))]
		: buildSelectList(ctx, list);
	const distinctOn = modifier === null ? [] : buildExpressionElements(ctx, findNode(modifier, 'element_list'));
	const top = modifier === null ? null : findNode(modifier, 'top_clause');
	const groupBy = findNode(tail, 'group_by_clause');
	const order = findNode(tail, 'order_by_clause');
	const orderList = order === null ? null : nodeOf(order, 'order_by_list');
	const limit = findNode(tail, 'limit_section');
	const limits = limit === null ? emptyLimits : buildLimitSection(ctx, limit);
	const windowClause = findNode(tail, 'window_clause');
	const elementIn = (
		clause: CstNodes[`select_tail_optional_${'PREWHERE' | 'WHERE' | 'HAVING' | 'QUALIFY'}_element`],
	): Expression | null => {
		const element = findChild(clause, 'element');
		return element === null ? null : buildElementExpression(ctx, element);
	};
	const modifierWords = modifier === null ? [] : tokenPartsOf(modifier).map((token) => token.kind);
	return createNodeOf(node, {
		kind: 'select',
		with: withNode === null ? null : buildWithClause(ctx, withNode),
		isDistinct: modifierWords.includes('DISTINCT'),
		distinctOn,
		top: top === null ? null : buildTop(ctx, top),
		targets,
		from: from === null ? [] : [buildTables(ctx, nodeOf(from, 'tables'))],
		prewhere: elementIn(childOf(tail, 'select_tail_optional_PREWHERE_element')),
		where: elementIn(childOf(tail, 'select_tail_optional_WHERE_element')),
		groupBy: groupBy === null ? [] : buildGroupBy(ctx, groupBy),
		isGroupByAll: groupBy !== null && hasPart(groupBy, 'ALL'),
		groupByModifiers: groupByModifiersOf(tail, groupBy),
		having: elementIn(childOf(tail, 'select_tail_optional_HAVING_element')),
		windows: windowClause === null ? [] : buildWindowClause(ctx, windowClause),
		qualify: elementIn(childOf(tail, 'select_tail_optional_QUALIFY_element')),
		orderBy: orderList === null || isOrderByAll(orderList) ? [] : buildSortItems(ctx, orderList),
		orderByAll: orderList === null || !isOrderByAll(orderList) ? null : buildSortAll(ctx, orderList),
		isShuffled: hasPart(tail, 'SHUFFLE'),
		interpolate: order === null ? null : buildInterpolate(ctx, findNode(order, 'interpolate_clause')),
		limitBy: limits.limitBy,
		limit: limits.limit,
		offset: limits.offset,
		hasTies: limits.hasTies,
		limitRange: limits.range,
		settings,
		pipeSteps,
	});
}

/** The target `*` of a query that starts with FROM and has no SELECT, such as `FROM t WHERE a`. */
function impliedStar(core: CstNodes['select_core'], from: CstNodes['from_clause']): Target {
	const star = createImpliedNode<AllColumns>(from, { kind: 'allColumns', qualifier: [], transformers: [] });
	return createNodeOfAt(core, from.end, from.end, { kind: 'target', expression: star, alias: null });
}

/** WITH ROLLUP, WITH CUBE and WITH TOTALS, and ROLLUP and CUBE of GROUP BY, which ClickHouse reads as WITH ROLLUP and WITH CUBE. */
function groupByModifiersOf(
	tail: CstNodes['select_tail'],
	groupBy: CstNodes['group_by_clause'] | null,
): ('rollup' | 'cube' | 'totals')[] {
	const modifiers: ('rollup' | 'cube' | 'totals')[] = [];
	const parts = partsOf(tail);
	for (let index = 0; index < parts.length; index++) {
		const part = parts[index];
		if (!isTokenPart(part, 'WITH')) continue;
		const word = parts[index + 1];
		if (isTokenPart(word, 'ROLLUP', 'CUBE', 'TOTALS')) {
			modifiers.push(word.kind.toLowerCase() as 'rollup' | 'cube' | 'totals');
		}
	}
	if (groupBy !== null) {
		const word = partsOf(groupBy).find((part) => isTokenPart(part, 'ROLLUP', 'CUBE'));
		if (isTokenPart(word, 'ROLLUP', 'CUBE')) modifiers.unshift(word.kind.toLowerCase() as 'rollup' | 'cube');
	}
	return modifiers;
}

export function buildSelectList(ctx: BuildContext, node: CstNodes['select_list']): Target[] {
	return itemsOf(findNode(node, 'select_items') ?? node, 'aliased_expression').map((item) => buildTarget(ctx, item));
}

export function buildTarget(ctx: BuildContext, node: CstNodes['aliased_expression']): Target {
	const expression = buildExpression(ctx, nodeOf(node, 'expression'));
	const alias = findNode(node, 'alias');
	return createNodeOf(node, { kind: 'target', expression, alias: alias === null ? null : aliasNameOf(ctx, alias) });
}

/** The name of an `alias`: `name` or `AS name`. */
export function aliasNameOf(ctx: BuildContext, node: CstNodes['alias']): string {
	const name = node.children[node.children.length - 1];
	return nameOf(ctx, name);
}

function buildTop(ctx: BuildContext, node: CstNodes['top_clause']): Top {
	const number = findToken(node, 'NUMBER');
	if (number === null) throw unexpectedNode(node);
	return createNodeOf(node, { kind: 'top', count: buildNumber(ctx, number, false), hasTies: hasPart(node, 'TIES') });
}

function buildGroupBy(ctx: BuildContext, node: CstNodes['group_by_clause']): GroupingElement[] {
	const list = findNode(node, 'element_list');
	if (list === null) return [];
	const items = buildExpressionElements(ctx, list);
	if (hasPart(node, 'GROUPING')) {
		return [createNodeOfAt(node, node.children[2].start, node.end, { kind: 'groupingSets', sets: items })];
	}
	return items;
}

function buildWindowClause(ctx: BuildContext, node: CstNodes['window_clause']): WindowDefinition[] {
	const names = nodePartsOf(node, 'name');
	const specifications = nodePartsOf(node, 'window_specification');
	return names.map((name, index) => {
		const specification = specifications[index];
		const end = partsOf(node).find((part) => part.start >= specification.end && isTokenPart(part, ')'))?.end
			?? specification.end;
		return createNodeOfAt(name, name.start, end, {
			kind: 'windowDefinition',
			name: nameOf(ctx, name),
			specification: buildWindowSpecification(ctx, specification),
		});
	});
}

function isOrderByAll(node: CstNodes['order_by_list']): boolean {
	return isTokenPart(partsOf(node)[0], 'ALL');
}

function buildSortAll(ctx: BuildContext, node: CstNodes['order_by_list']): SortAll {
	const nulls = partsOf(node).find((part) => isTokenPart(part, 'FIRST', 'LAST'));
	return createNodeOf(node, {
		kind: 'sortAll',
		direction: directionOf(findNode(node, 'sort_direction')),
		nulls: nulls === undefined ? null : isTokenPart(nulls, 'FIRST') ? 'first' : 'last',
	});
}

function buildInterpolate(ctx: BuildContext, node: CstNodes['interpolate_clause'] | null): InterpolateItem[] | null {
	if (node === null) return null;
	return nodePartsOf(node, 'interpolate_element').map((item) => {
		const value = nodeAfter(item, 'AS');
		return createNodeOf(item, {
			kind: 'interpolateItem',
			column: nameOf(ctx, nodeOf(item, 'name')),
			expression: value === null ? null : buildExpression(ctx, value),
		});
	});
}

interface Limits {
	readonly limitBy: LimitBy | null;
	readonly limit: Expression | null;
	readonly offset: Expression | null;
	readonly hasTies: boolean;
	readonly range: LimitRange | null;
}

const emptyLimits: Limits = { limitBy: null, limit: null, offset: null, hasTies: false, range: null };

/** The count and the offset of `limit_values`: `LIMIT n`, `LIMIT m, n` and `LIMIT n OFFSET m`. */
function limitValuesOf(
	ctx: BuildContext,
	node: CstNodes['limit_values'],
): { limit: Expression | null; offset: Expression | null; range: LimitRange | null } {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'LIMIT expression':
			return { limit: buildExpression(ctx, matched.children[1]), offset: null, range: null };
		case 'LIMIT expression OFFSET expression':
			return {
				limit: buildExpression(ctx, matched.children[1]),
				offset: buildExpression(ctx, matched.children[3]),
				range: null,
			};
		case 'LIMIT expression , expression':
			return {
				limit: buildExpression(ctx, matched.children[3]),
				offset: buildExpression(ctx, matched.children[1]),
				range: null,
			};
		default: {
			const limit = findNode(matched, 'expression');
			const [first, second] = nodePartsOf(matched, 'element').map((item) => buildElementExpression(ctx, item));
			const range = createNodeOf(node, {
				kind: 'limitRange',
				after: hasPart(matched, 'AFTER') ? first : null,
				isAfterAll: hasPart(matched, 'ALL'),
				until: hasPart(matched, 'AFTER') ? (second ?? null) : first,
			});
			return { limit: limit === null ? null : buildExpression(ctx, limit), offset: null, range };
		}
	}
}

function buildLimitSection(ctx: BuildContext, node: CstNodes['limit_section']): Limits {
	const values = findNode(node, 'limit_values');
	const clause = findNode(node, 'limit_clause');
	let limitBy: LimitBy | null = null;
	if (values !== null) {
		const { limit, offset } = limitValuesOf(ctx, values);
		const list = nodeOf(node, 'element_list');
		const expressions = buildExpressionElements(ctx, list);
		const [only] = expressions;
		const isByAll = expressions.length === 1 && only.kind === 'columnReference' && only.name.length === 1
			&& /^all$/i.test(ctx.source.slice(only.start, only.end));
		limitBy = createNodeOfAt(node, values.start, list.end, {
			kind: 'limitBy',
			limit: limit as Expression,
			offset,
			expressions: isByAll ? [] : expressions,
			isByAll,
		});
	}
	if (clause === null) return { ...emptyLimits, limitBy };
	return { ...buildLimitClause(ctx, clause), limitBy };
}

function buildLimitClause(ctx: BuildContext, node: CstNodes['limit_clause']): Limits {
	const values = findNode(node, 'limit_values');
	const fetch = findNode(node, 'fetch_clause');
	if (values !== null) {
		const { limit, offset, range } = limitValuesOf(ctx, values);
		return { limitBy: null, limit, offset, hasTies: hasPart(node, 'TIES'), range };
	}
	const offsetNode = findNode(node, 'expression');
	const offset = offsetNode === null ? null : buildExpression(ctx, offsetNode);
	if (fetch === null) return { ...emptyLimits, offset };
	return {
		limitBy: null,
		limit: buildExpression(ctx, nodeOf(fetch, 'expression')),
		offset,
		hasTies: hasPart(fetch, 'TIES'),
		range: null,
	};
}

/** `WITH [RECURSIVE] element, ...`. */
export function buildWithClause(ctx: BuildContext, node: CstNodes['with_clause']): WithClause {
	const elements = nodePartsOf(node, 'with_element').map((element) => buildWithElement(ctx, element));
	const queries = elements.filter((element) => element.kind === 'commonTableExpression');
	const expressions = elements.filter((element) => element.kind === 'withExpression');
	return createNodeOf(node, { kind: 'with', isRecursive: hasPart(node, 'RECURSIVE'), queries, expressions });
}

/** `expr`, `expr AS name`, or `name [(columns)] AS [MATERIALIZED] (query)`. */
function buildWithElement(ctx: BuildContext, node: CstNodes['with_element']): CommonTableExpression | WithExpression {
	const query = findNode(node, 'select_with_parens');
	const head = node.children[0];
	if (query === null) {
		const name = findNode(node, 'name');
		return createNodeOf(node, {
			kind: 'withExpression',
			expression: buildExpression(ctx, head),
			alias: name === null ? null : nameOf(ctx, name),
		});
	}
	const { name, columns } = commonTableNameOf(ctx, head);
	return createNodeOf(node, {
		kind: 'commonTableExpression',
		name,
		columns,
		query: buildQueryInBrackets(ctx, query),
		isMaterialized: hasPart(node, 'MATERIALIZED'),
	});
}

/** The name of a common table expression, `t` or `t(a, b)`, from the expression that the cover rule reads. */
function commonTableNameOf(ctx: BuildContext, node: CstNodes['expression']): { name: string; columns: string[] } {
	const operand = isProduction(ctx, node, 'operand') ? node.children[0] : null;
	if (operand !== null && isProduction(ctx, operand, 'name')) {
		return { name: nameOf(ctx, operand.children[0]), columns: [] };
	}
	if (operand !== null && isProduction(ctx, operand, 'function_call')) {
		const head = nodeOf(operand.children[0], 'function_head');
		const columns = itemsOf(findNode(nodeOf(head, 'function_arguments'), 'element_list'), 'element').map((element) => {
			let inner: CstElement = element;
			while (inner.type === 'node' && inner.kind !== 'name') {
				if (inner.children.length !== 1) throw unexpectedNode(inner);
				inner = inner.children[0];
			}
			return nameOf(ctx, inner);
		});
		return { name: nameOf(ctx, nodeOf(head, 'name')), columns };
	}
	throw unexpectedNode(node);
}

/**
 * The tables of FROM. A comma is a join of the chain, as ClickHouse reads it, so the chain is a left-deep tree of joins and
 * ARRAY JOIN. The CST holds the chain as one flat node, which the loop reads from left to right.
 */
export function buildTables(ctx: BuildContext, node: CstNodes['tables']): FromItem {
	const children = chainOf(node);
	const first = children[0];
	if (!isNodePart(first, 'table_expression')) throw unexpectedNode(node);
	let result = buildTableExpression(ctx, first);
	for (let index = 1; index < children.length; index++) {
		const child = children[index];
		if (isTokenPart(child, ',')) {
			const rightNode = children[++index];
			if (!isNodePart(rightNode, 'table_expression')) throw unexpectedNode(node);
			const right = buildTableExpression(ctx, rightNode);
			result = createNodeOfAt(node, node.start, rightNode.end, {
				kind: 'join',
				joinType: 'comma',
				strictness: null,
				locality: null,
				isNatural: false,
				left: result,
				right,
				on: null,
				using: [],
				usingExpressions: [],
			});
		} else if (isNodePart(child, 'join_clause')) result = buildJoin(ctx, child, node.start, result);
		else if (isNodePart(child, 'array_join_clause')) result = buildArrayJoin(ctx, child, node.start, result);
		else throw unexpectedNode(node);
	}
	return result;
}

/** A join on the left part of a chain. */
function buildJoin(ctx: BuildContext, clause: CstNodes['join_clause'], start: number, left: FromItem): FromItem {
	return createNodeOfAt(clause, start, clause.end, { kind: 'join', left, ...joinPartsOf(ctx, clause) });
}

/** The parts of a join besides its left side: the words before JOIN, the table and the condition. ONLY is ANTI. */
function joinPartsOf(ctx: BuildContext, clause: CstNodes['join_clause']) {
	const words = itemsOf(findNode(clause, 'join_words'), 'join_word').map((word): string => word.children[0].kind);
	const joinType: Join['joinType'] = words.includes('LEFT')
		? 'left'
		: words.includes('RIGHT')
		? 'right'
		: words.includes('FULL')
		? 'full'
		: words.includes('CROSS')
		? 'cross'
		: words.includes('PASTE')
		? 'paste'
		: 'inner';
	const strictnessWord = words.find((word) => ['ANY', 'ALL', 'ASOF', 'SEMI', 'ANTI', 'ONLY'].includes(word));
	const strictnessValue: Join['strictness'] = strictnessWord === undefined
		? null
		: strictnessWord === 'ONLY'
		? 'anti'
		: (strictnessWord.toLowerCase() as 'any' | 'all' | 'asof' | 'semi' | 'anti');
	const strictness = strictnessValue;
	// SEMI and ANTI without a kind join on the left.
	const kind: Join['joinType'] =
		joinType === 'inner' && !words.includes('INNER') && (strictness === 'semi' || strictness === 'anti')
			? 'left'
			: joinType;
	const locality: Join['locality'] = words.includes('GLOBAL') ? 'global' : words.includes('LOCAL') ? 'local' : null;
	const on = findNode(clause, 'expression');
	const using = usingItemsOf(ctx, findNode(clause, 'element_list_in_using'));
	return {
		joinType: kind,
		strictness,
		locality,
		isNatural: words.includes('NATURAL'),
		right: buildTableExpression(ctx, nodeOf(clause, 'table_expression')),
		on: on === null ? null : buildExpression(ctx, on),
		using: using.names,
		usingExpressions: using.expressions,
	} as const;
}

/** The items of USING: names, or names in brackets, and other expressions, such as `USING (a AS b)` and `USING *`. */
function usingItemsOf(
	ctx: BuildContext,
	node: CstNodes['element_list_in_using'] | null,
): { names: string[]; expressions: Expression[] } {
	const names: string[] = [];
	const expressions: Expression[] = [];
	for (const element of itemsOf(node, 'element')) {
		const expression = buildElementExpression(ctx, element);
		for (const item of expression.kind === 'row' ? expression.items : [expression]) {
			if (item.kind === 'columnReference' && item.name.length === 1) names.push(item.name[0]);
			else expressions.push(item);
		}
	}
	return { names, expressions };
}

function buildArrayJoin(
	ctx: BuildContext,
	clause: CstNodes['array_join_clause'],
	start: number,
	left: FromItem,
): FromItem {
	return createNodeOfAt(clause, start, clause.end, {
		kind: 'arrayJoin',
		left,
		isLeft: hasPart(clause, 'LEFT'),
		targets: nodePartsOf(clause, 'aliased_expression').map((item) => buildTarget(ctx, item)),
	});
}

/** A table, a table function or a subquery, with an alias, FINAL, SAMPLE and STREAM. */
export function buildTableExpression(ctx: BuildContext, node: CstNodes['table_expression']): FromItem {
	const source = nodeOf(node, 'table_source');
	const aliasNode = findNode(node, 'table_alias');
	const alias = aliasNode === null ? null : buildTableAlias(ctx, aliasNode);
	const sampleNode = findNode(node, 'sample_clause');
	const modifiers = {
		isFinal: hasPart(node, 'FINAL'),
		sample: sampleNode === null ? null : buildSample(ctx, sampleNode),
		stream: hasPart(node, 'STREAM') ? buildStream(ctx, node) : null,
	};
	const { text, matched } = matchProduction(ctx, source);
	switch (text) {
		case 'qualified_name':
			return createNodeOf(node, {
				kind: 'relation',
				name: qualifiedNameOf(ctx, matched.children[0]),
				alias,
				uuid: null,
				...modifiers,
			});
		case 'qualified_name UUID STRING':
			return createNodeOf(node, {
				kind: 'relation',
				name: qualifiedNameOf(ctx, matched.children[0]),
				alias,
				uuid: stringOfToken(ctx, matched.children[2]),
				...modifiers,
			});
		case 'table_function':
			return createNodeOf(node, {
				kind: 'functionSource',
				function: buildTableFunction(ctx, matched.children[0]),
				alias,
				...modifiers,
			});
		case 'select_with_parens':
			return createNodeOf(node, {
				kind: 'subquerySource',
				query: buildQueryInBrackets(ctx, matched.children[0]),
				alias,
				isLateral: false,
				...modifiers,
			});
		case 'LATERAL select_with_parens':
			return createNodeOf(node, {
				kind: 'subquerySource',
				query: buildQueryInBrackets(ctx, matched.children[1]),
				alias,
				isLateral: true,
				...modifiers,
			});
		case '( VALUES element_list )': {
			// `(VALUES ...)` is the table function values.
			const call: FunctionCall = createNodeOf(source, {
				kind: 'functionCall',
				name: [sourceText(ctx, matched.children[1])],
				arguments: buildElementList(ctx, matched.children[2]),
				hasStar: false,
				isDistinct: false,
				over: null,
				parameters: null,
				filter: null,
				nullTreatment: null,
			});
			return createNodeOf(node, { kind: 'functionSource', function: call, alias, ...modifiers });
		}
		case '( tables )': {
			const tables = buildTables(ctx, matched.children[1]);
			if (alias === null && !modifiers.isFinal && modifiers.sample === null && modifiers.stream === null) return tables;
			return createNodeOf(node, { kind: 'nestedTables', tables, alias, ...modifiers });
		}
	}
}

/** A table function: `name(args)` or `name(query)`. */
export function buildTableFunction(
	ctx: BuildContext,
	node: CstNodes['table_function' | 'insert_target'],
): FunctionCall {
	const query = findNode(node, 'leading_select');
	const list = findNode(node, 'function_arguments');
	const args = query !== null
		? [createNodeOf(query, { kind: 'scalarSubquery', query: buildQueryInBrackets(ctx, query) })]
		: buildElementList(ctx, list === null ? null : findNode(list, 'element_list'));
	return createNodeOf(node, {
		kind: 'functionCall',
		name: [nameOf(ctx, nodeOf(node, 'name'))],
		arguments: args,
		hasStar: false,
		isDistinct: list !== null && hasPart(list, 'DISTINCT'),
		over: null,
		parameters: null,
		filter: null,
		nullTreatment: null,
	});
}

function buildTableAlias(ctx: BuildContext, node: CstNodes['table_alias']): Alias {
	const alias = nodeOf(node, 'alias');
	return createNodeOf(node, {
		kind: 'alias',
		name: aliasNameOf(ctx, alias),
		columns: nameListOf(ctx, findNode(node, 'name_list')),
	});
}

function buildSample(ctx: BuildContext, node: CstNodes['sample_clause']): SampleClause {
	const ratios = nodePartsOf(node, 'sample_ratio').map((ratio): SampleRatio => {
		const numbers = tokenPartsOf(ratio).filter((token) => token.kind === 'NUMBER');
		const text = (token: CstToken) => ctx.source.slice(token.start, token.end);
		return createNodeOf(ratio, {
			kind: 'sampleRatio',
			numerator: text(numbers[0]),
			denominator: numbers[1] === undefined ? null : text(numbers[1]),
		});
	});
	return createNodeOf(node, { kind: 'sampleClause', ratio: ratios[0], offset: ratios[1] ?? null });
}

function buildStream(ctx: BuildContext, node: CstNodes['table_expression']): StreamClause {
	const parts = partsOf(node);
	const start = parts.findIndex((part) => isTokenPart(part, 'STREAM'));
	const options = nodePartsOf(node, 'stream_option');
	const end = options.length > 0 ? options[options.length - 1].end : parts[start].end;
	const cursor = options.map((option) => findNode(option, 'map_literal')).find((item) => item !== null) ?? null;
	const watermark = options.find((option) => hasPart(option, 'WATERMARK')) ?? null;
	return createNodeOfAt(node, parts[start].start, end, {
		kind: 'streamClause',
		isBounded: options.some((option) => hasPart(option, 'BOUNDED')),
		isUnordered: options.some((option) => hasPart(option, 'UNORDERED')),
		cursor: cursor === null ? null : buildMapLiteral(ctx, cursor),
		watermark: watermark === null
			? null
			: createNodeOf(watermark, {
				kind: 'watermark',
				column: buildExpression(ctx, nodePartsOf(watermark, 'expression')[0]),
				expression: buildExpression(ctx, nodePartsOf(watermark, 'expression')[1]),
			}),
	});
}

/** The settings of a `setting_list`. */
export function buildSettingList(ctx: BuildContext, node: CstNodes['setting_list'] | null): Setting[] {
	return itemsOf(node, 'setting').map((item) => buildSetting(ctx, item));
}

function buildSetting(ctx: BuildContext, node: CstNodes['setting']): Setting {
	const { text, matched } = matchProduction(ctx, node);
	const name = nameOf(ctx, matched.children[0]);
	switch (text) {
		case 'name':
			return createNodeOf(node, { kind: 'setting', name, value: null });
		case 'name = DEFAULT':
			return createNodeOf(node, {
				kind: 'setting',
				name,
				value: createNodeOf(matched.children[2], { kind: 'settingDefault' }),
			});
		case 'name = map_literal':
			return createNodeOf(node, { kind: 'setting', name, value: buildMapLiteral(ctx, matched.children[2]) });
		case 'name = expression':
			return createNodeOf(node, { kind: 'setting', name, value: buildExpression(ctx, matched.children[2]) });
	}
}

/** `{'key': value, ...}`. */
export function buildMapLiteral(ctx: BuildContext, node: CstNodes['map_literal']): MapLiteral {
	const parts = partsOf(node);
	const entries = [];
	for (let index = 0; index < parts.length; index++) {
		const part = parts[index];
		if (!isNodePart(part, 'constant')) continue;
		const value = parts[index + 2];
		if (!isNodePart(value, 'expression') && !isNodePart(value, 'map_literal')) throw unexpectedNode(node);
		entries.push(
			createNodeOfAt(part, part.start, value.end, {
				kind: 'mapEntry',
				key: buildExpression(ctx, part),
				value: value.kind === 'map_literal' ? buildMapLiteral(ctx, value) : buildExpression(ctx, value),
			}),
		);
		index += 2;
	}
	return createNodeOf(node, { kind: 'mapLiteral', entries });
}

export function buildAssignments(
	ctx: BuildContext,
	node: CstNodes['assignments' | 'assignment_list' | 'pipe_step_name_equals_expression_list'],
): Assignment[] {
	const parts = chainOf(node);
	const assignments: Assignment[] = [];
	for (let index = 0; index < parts.length; index++) {
		const part = parts[index];
		if (!isNodePart(part, 'name')) continue;
		const value = parts[index + 2];
		if (!isNodePart(value, 'expression')) throw unexpectedNode(node);
		const target = createNodeOf(part, { kind: 'assignmentTarget', name: nameOf(ctx, part) });
		assignments.push(
			createNodeOfAt(part, part.start, value.end, { kind: 'assignment', target, value: buildExpression(ctx, value) }),
		);
		index += 2;
	}
	return assignments;
}

/** An operator of the pipe syntax. */
function buildPipeStep(ctx: BuildContext, node: CstNodes['pipe_step']): PipeStep {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'PIPE_OPERATOR WHERE element':
			return createNodeOf(node, { kind: 'pipeWhere', condition: buildElementExpression(ctx, matched.children[2]) });
		case 'PIPE_OPERATOR SELECT pipe_step_optional_DISTINCT select_list':
			return createNodeOf(node, {
				kind: 'pipeSelect',
				operation: 'select',
				isDistinct: hasPart(matched, 'DISTINCT'),
				targets: buildSelectList(ctx, matched.children[3]),
				groupBy: [],
			});
		case 'PIPE_OPERATOR EXTEND select_list':
			return createNodeOf(node, {
				kind: 'pipeSelect',
				operation: 'extend',
				isDistinct: false,
				targets: buildSelectList(ctx, matched.children[2]),
				groupBy: [],
			});
		case 'PIPE_OPERATOR AGGREGATE select_list pipe_step_optional_GROUP_BY_element_list':
			return createNodeOf(node, {
				kind: 'pipeSelect',
				operation: 'aggregate',
				isDistinct: false,
				targets: buildSelectList(ctx, matched.children[2]),
				groupBy: buildExpressionElements(ctx, findNode(matched, 'element_list')),
			});
		case 'PIPE_OPERATOR DISTINCT':
			return createNodeOf(node, { kind: 'pipeDistinct' });
		case 'PIPE_OPERATOR SET pipe_step_name_equals_expression_list':
			return createNodeOf(node, { kind: 'pipeSet', assignments: buildAssignments(ctx, matched.children[2]) });
		case 'PIPE_OPERATOR DROP name_list':
			return createNodeOf(node, { kind: 'pipeDrop', columns: nameListOf(ctx, matched.children[2]) });
		case 'PIPE_OPERATOR AS name':
			return createNodeOf(node, { kind: 'pipeAlias', name: nameOf(ctx, matched.children[2]) });
		case 'PIPE_OPERATOR ORDER BY order_by_list pipe_step_optional_interpolate_clause': {
			const order = matched.children[3];
			return createNodeOf(node, {
				kind: 'pipeOrderBy',
				orderBy: isOrderByAll(order) ? [] : buildSortItems(ctx, order),
				orderByAll: isOrderByAll(order) ? buildSortAll(ctx, order) : null,
				interpolate: buildInterpolate(ctx, findNode(matched, 'interpolate_clause')),
			});
		}
		case 'PIPE_OPERATOR LIMIT expression pipe_step_optional_OFFSET_expression': {
			const [limit, offset] = nodePartsOf(matched, 'expression').map((item) => buildExpression(ctx, item));
			return createNodeOf(node, { kind: 'pipeLimit', limit, offset: offset ?? null });
		}
		case 'PIPE_OPERATOR OFFSET expression':
			return createNodeOf(node, { kind: 'pipeLimit', limit: null, offset: buildExpression(ctx, matched.children[2]) });
		case 'PIPE_OPERATOR , pipe_step_table_expression_list':
			return createNodeOf(node, {
				kind: 'pipeTables',
				tables: nodePartsOf(matched, 'table_expression').map((item) => buildTableExpression(ctx, item)),
			});
		case 'PIPE_OPERATOR UNION set_quantifier select_operand':
		case 'PIPE_OPERATOR INTERSECT set_quantifier select_operand':
		case 'PIPE_OPERATOR EXCEPT set_quantifier select_operand': {
			const [, operator, quantifier, query] = matched.children;
			return createNodeOf(node, {
				kind: 'pipeSetOperation',
				operator: setOperatorOf(operator),
				isAll: hasPart(quantifier, 'ALL'),
				isDistinct: hasPart(quantifier, 'DISTINCT'),
				query: buildSelectOperand(ctx, query),
			});
		}
		case 'PIPE_OPERATOR array_join_clause': {
			const clause = matched.children[1];
			return createNodeOf(node, {
				kind: 'pipeArrayJoin',
				isLeft: hasPart(clause, 'LEFT'),
				targets: nodePartsOf(clause, 'aliased_expression').map((item) => buildTarget(ctx, item)),
			});
		}
		case 'PIPE_OPERATOR join_clause':
			return createNodeOf(node, { kind: 'pipeJoin', ...joinPartsOf(ctx, matched.children[1]) });
	}
}

/** INTO OUTFILE, FORMAT and SETTINGS after a statement with output. Without them, the statement is itself. */
export function withOutput(ctx: BuildContext, node: CstNodes['query_statement'], statement: Statement): Statement {
	const output = findNode(node, 'output_clauses');
	if (output === null || output.children.every((child) => child.type === 'node' && child.children.length === 0)) {
		return statement;
	}
	const outfile = findNode(output, 'into_outfile');
	const format = findNode(output, 'format_clause');
	const result: QueryOutput = createNodeOf(node, {
		kind: 'queryOutput',
		statement: statement as OutputStatement,
		outfile: outfile === null ? null : buildIntoOutfile(ctx, outfile),
		format: format === null ? null : nameOf(ctx, nodeOf(format, 'name')),
		settings: buildSettingList(ctx, findNode(output, 'setting_list')),
	});
	return result;
}

function buildIntoOutfile(ctx: BuildContext, node: CstNodes['into_outfile']): IntoOutfile {
	const strings = tokenPartsOf(node).filter((token) => token.kind === 'STRING');
	const level = findToken(node, 'NUMBER');
	return createNodeOf(node, {
		kind: 'intoOutfile',
		file: stringOfToken(ctx, strings[0]),
		hasStdout: hasPart(node, 'STDOUT'),
		mode: hasPart(node, 'APPEND') ? 'append' : hasPart(node, 'TRUNCATE') ? 'truncate' : null,
		compression: strings[1] === undefined ? null : stringOfToken(ctx, strings[1]),
		compressionLevel: level === null ? null : Number(ctx.source.slice(level.start, level.end)),
	});
}
