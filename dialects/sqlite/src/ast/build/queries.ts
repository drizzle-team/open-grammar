import {
	childOf,
	createImpliedNode,
	findChild,
	findFilledChild,
	hasToken,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, createNodeOf, createNodeOfAt } from '../cst.ts';
import type {
	Expression,
	FrameBound,
	SortItem,
	WindowDefinition,
	WindowFrame,
	WindowSpecification,
} from '../types/expressions.ts';
import type {
	Alias,
	CommonTableExpression,
	FromItem,
	IndexElement,
	Join,
	SelectStatement,
	Target,
	WithClause,
} from '../types/queries.ts';
import { buildExpression, buildExpressionList } from './expressions.ts';
import {
	childNodes,
	firstToken,
	levelsOf,
	nameOf,
	namesOf,
	nestedLevels,
	optionalEidList,
	qualifiedName,
	tokenOf,
	valueOfToken,
} from './names.ts';

/** The end of the last child before the index that holds a token. An empty node has the offset of the next token, so it does not count. */
function endBefore(node: CstNodes['seltablist' | 'sortlist' | 'oneselect'], index: number): number {
	for (let current = index - 1; current >= 0; current--) {
		const child = node.children[current];
		if (child.type === 'token' || child.children.length > 0) return child.end;
	}
	return node.start;
}

/** The WITH clause of a `select` node or of a `with` node: `WITH [RECURSIVE] wqlist`. */
export function buildWithClause(ctx: BuildContext, node: CstNodes['select' | 'with']): WithClause {
	const list = childOf(node, 'wqlist');
	const queries = childNodes(list, 'wqitem').map((item) => {
		const as = childOf(item, 'wqas');
		return createNodeOf(item, {
			kind: 'commonTableExpression',
			name: nameOf(ctx, childOf(item, 'withnm')),
			columns: optionalEidList(ctx, childOf(item, 'eidlist_opt')),
			materialized: hasToken(as, 'MATERIALIZED') ? (hasToken(as, 'NOT') ? 'notMaterialized' : 'materialized') : null,
			query: buildSelectStatement(ctx, childOf(item, 'select')),
		}) satisfies CommonTableExpression;
	});
	return createNodeOfAt(node, tokenOf(node, 'WITH').start, list.end, {
		kind: 'with',
		isRecursive: hasToken(node, 'RECURSIVE'),
		queries,
	});
}

/** The `with` rule of INSERT, UPDATE and DELETE, or null when it is empty. */
export function buildOptionalWithClause(ctx: BuildContext, node: CstNodes['with']): WithClause | null {
	return node.children.length === 0 ? null : buildWithClause(ctx, node);
}

/** A `select` node. The WITH clause goes into the statement, which then covers the whole node. */
export function buildSelectStatement(ctx: BuildContext, node: CstNodes['select']): SelectStatement {
	const body = childOf(node, 'selectnowith');
	const withClause = findChild(node, 'wqlist') === null ? null : buildWithClause(ctx, node);
	return buildCompound(ctx, body, withClause, withClause === null ? body : node);
}

interface Tail {
	readonly orderBy: readonly SortItem[];
	readonly limit: Expression | null;
	readonly offset: Expression | null;
}

const emptyTail: Tail = { orderBy: [], limit: null, offset: null };

/**
 * A compound select. The parser nests it on the left, so a long chain is a loop. SQLite writes ORDER BY and LIMIT in the
 * last simple select, and they belong to the whole compound.
 */
function buildCompound(
	ctx: BuildContext,
	node: CstNodes['selectnowith'],
	withClause: WithClause | null,
	outer: CstNodes['selectnowith' | 'select'],
): SelectStatement {
	const levels = levelsOf(node);
	const last = levels.length - 1;
	if (last === 0) return buildSimpleSelect(ctx, childOf(node, 'oneselect'), withClause, outer, null);
	let result = buildSimpleSelect(ctx, childOf(levels[0], 'oneselect'), null, null, null);
	for (let index = 1; index <= last; index++) {
		const level = levels[index];
		const operator = childOf(level, 'multiselect_op');
		const simple = childOf(level, 'oneselect');
		const tailHolder = index === last ? simple : null;
		const right = buildSimpleSelect(ctx, simple, null, null, tailHolder === null ? null : emptyTail);
		const word = firstToken(operator).kind;
		result = createNodeOf(index === last ? outer : level, {
			kind: 'setOperation',
			operator: word === 'UNION' ? 'union' : word === 'INTERSECT' ? 'intersect' : 'except',
			isAll: hasToken(operator, 'ALL'),
			left: result,
			right,
			with: index === last ? withClause : null,
			...(tailHolder === null ? emptyTail : buildTail(ctx, tailHolder)),
		});
	}
	return result;
}

function buildTail(ctx: BuildContext, node: CstNodes['oneselect']): Tail {
	const orderBy = findFilledChild(node, 'orderby_opt');
	const limit = findChild(node, 'limit_opt');
	const values = limit === null ? [] : childNodes(limit, 'expr').map((item) => buildExpression(ctx, item));
	const isComma = limit !== null && hasToken(limit, 'COMMA');
	return {
		orderBy: orderBy === null ? [] : buildSortList(ctx, childOf(orderBy, 'sortlist')),
		// `LIMIT a, b` is `LIMIT b OFFSET a`.
		limit: values.length === 0 ? null : isComma ? values[1] : values[0],
		offset: values.length < 2 ? null : isComma ? values[0] : values[1],
	};
}

/**
 * A `oneselect` node. `tail` replaces the ORDER BY and LIMIT of the node, for the last select of a compound,
 * and the node then ends before them. `outer` gives the range when a WITH clause comes before the select.
 */
function buildSimpleSelect(
	ctx: BuildContext,
	node: CstNodes['oneselect'],
	withClause: WithClause | null,
	outer: CstNodes['selectnowith' | 'select'] | null,
	tail: Tail | null,
): SelectStatement {
	const values = findChild(node, 'mvalues') ?? findChild(node, 'values');
	const cst = outer ?? node;
	if (values !== null) {
		const rows = nestedLevels(values, (level) => findChild(level, 'mvalues') ?? findChild(level, 'values')).map((
			level,
		) => buildExpressionList(ctx, childOf(level, 'nexprlist')));
		return createNodeOf(cst, { kind: 'values', rows, with: withClause });
	}
	const where = findFilledChild(node, 'where_opt');
	const groupBy = findFilledChild(node, 'groupby_opt');
	const having = findFilledChild(node, 'having_opt');
	const windowClause = findChild(node, 'window_clause');
	const fields = {
		kind: 'select',
		targets: buildTargetList(ctx, childOf(node, 'selcollist')),
		from: buildFrom(ctx, childOf(node, 'from')),
		where: where === null ? null : buildExpression(ctx, childOf(where, 'expr')),
		groupBy: groupBy === null ? [] : buildExpressionList(ctx, childOf(groupBy, 'nexprlist')),
		having: having === null ? null : buildExpression(ctx, childOf(having, 'expr')),
		windows: windowClause === null
			? []
			: childNodes(childOf(windowClause, 'windowdefn_list'), 'windowdefn').map((item) =>
				buildWindowDefinition(ctx, item)
			),
		with: withClause,
		...(tail ?? buildTail(ctx, node)),
		isDistinct: hasToken(childOf(node, 'distinct'), 'DISTINCT'),
	} as const;
	if (tail === null) return createNodeOf(cst, fields);
	const orderIndex = node.children.findIndex((child) => child.type === 'node' && child.kind === 'orderby_opt');
	return createNodeOfAt(cst, cst.start, endBefore(node, orderIndex), fields);
}

/** The items of a select list or a RETURNING list. The list nests once per item through `sclp`. */
export function buildTargetList(ctx: BuildContext, node: CstNodes['selcollist']): Target[] {
	const levels = nestedLevels(node, (level) => {
		const prefix = findChild(level, 'sclp');
		return prefix === null ? null : findChild(prefix, 'selcollist');
	});
	return levels.map((level) => {
		const production = productionOf(ctx, level);
		if (production.endsWith('STAR')) {
			const qualifier = findChild(level, 'nm');
			const star = tokenOf(level, 'STAR');
			const start = qualifier?.start ?? star.start;
			const expression = createNodeOfAt(level, start, star.end, {
				kind: 'allColumns',
				qualifier: qualifier === null ? [] : [nameOf(ctx, qualifier)],
			});
			return createNodeOfAt(level, start, star.end, { kind: 'target', expression, alias: null });
		}
		const value = childOf(level, 'expr');
		const as = childOf(level, 'as');
		return createNodeOfAt(level, value.start, as.children.length === 0 ? value.end : as.end, {
			kind: 'target',
			expression: buildExpression(ctx, value),
			alias: aliasNameOf(ctx, as),
		});
	});
}

/** The name of `as`: `AS nm` or a name alone, or null. */
function aliasNameOf(ctx: BuildContext, node: CstNodes['as']): string | null {
	if (node.children.length === 0) return null;
	const name = findChild(node, 'nm');
	return name === null ? valueOfToken(ctx, firstToken(node)) : nameOf(ctx, name);
}

function buildAlias(ctx: BuildContext, node: CstNodes['as']): Alias | null {
	const name = aliasNameOf(ctx, node);
	return name === null ? null : createNodeOf(node, { kind: 'alias', name });
}

/** The FROM clause. A comma is a join of the chain, so the list has one item at most. */
export function buildFrom(ctx: BuildContext, node: CstNodes['from']): FromItem[] {
	const list = findChild(node, 'seltablist');
	return list === null ? [] : [buildJoinChain(ctx, list).item];
}

/** The levels of `seltablist`, which nests on the left through `stl_prefix`. */
function fromLevels(node: CstNodes['seltablist']): CstNodes['seltablist'][] {
	return nestedLevels(node, (level) => findChild(childOf(level, 'stl_prefix'), 'seltablist'));
}

/** The items of FROM in a loop, joined from the left. `count` is the number of items of the chain. */
function buildJoinChain(
	ctx: BuildContext,
	node: CstNodes['seltablist'],
): { readonly item: FromItem; readonly count: number } {
	const levels = fromLevels(node);
	let result: FromItem | null = null;
	for (const level of levels) {
		const item = buildFromItem(ctx, level, result === null);
		const onUsing = childOf(level, 'on_using');
		const using = findChild(onUsing, 'idlist');
		const on = findChild(onUsing, 'expr');
		if (result === null) {
			result = item;
			continue;
		}
		const { joinType, isNatural } = joinTypeOf(ctx, childOf(childOf(level, 'stl_prefix'), 'joinop'));
		result = createNodeOfAt(level, result.start, level.end, {
			kind: 'join',
			joinType,
			isNatural,
			left: result,
			right: item,
			on: on === null ? null : buildExpression(ctx, on),
			using: using === null ? [] : namesOf(ctx, using),
			alias: null,
		}) satisfies Join;
	}
	if (result === null) throw unexpectedNode(node);
	return { item: result, count: levels.length };
}

/** The words of `sqlite3JoinType`. A comma and JOIN alone are an inner join. */
function joinTypeOf(
	ctx: BuildContext,
	node: CstNodes['joinop'],
): { readonly joinType: Join['joinType']; readonly isNatural: boolean } {
	const words = new Set(
		node.children.slice(0, -1).map((child) => ctx.source.slice(child.start, child.end).toLowerCase()),
	);
	const isLeft = words.has('left') || words.has('full');
	const isRight = words.has('right') || words.has('full');
	const joinType = isLeft && isRight
		? 'full'
		: isLeft
		? 'left'
		: isRight
		? 'right'
		: words.has('cross')
		? 'cross'
		: 'inner';
	return { joinType, isNatural: words.has('natural') };
}

/** One item of FROM, without its join. */
function buildFromItem(ctx: BuildContext, level: CstNodes['seltablist'], isFirst: boolean): FromItem {
	const production = productionOf(ctx, level).replace(/^stl_prefix /, '');
	const start = level.children[1].start;
	const end = endBefore(level, level.children.length - 1);
	const as = childOf(level, 'as');
	const alias = buildAlias(ctx, as);
	switch (production) {
		case 'nm dbnm as on_using':
		case 'nm dbnm as indexed_by on_using': {
			const index = findChild(level, 'indexed_by');
			return createNodeOfAt(level, start, end, {
				kind: 'relation',
				name: qualifiedName(ctx, childOf(level, 'nm'), childOf(level, 'dbnm')),
				alias,
				indexedBy: index !== null && hasToken(index, 'BY') ? nameOf(ctx, childOf(index, 'nm')) : null,
				canUseIndex: index === null || !hasToken(index, 'NOT'),
			});
		}
		case 'nm dbnm LP exprlist RP as on_using': {
			const call = createNodeOfAt(level, start, tokenOf(level, 'RP').end, {
				kind: 'functionCall',
				name: qualifiedName(ctx, childOf(level, 'nm'), childOf(level, 'dbnm')),
				arguments: buildExpressionList(ctx, childOf(level, 'exprlist')),
				hasStar: false,
				isDistinct: false,
				orderBy: [],
				filter: null,
				over: null,
			});
			return createNodeOfAt(level, start, end, { kind: 'functionSource', function: call, alias });
		}
		case 'LP select RP as on_using':
			return createNodeOfAt(level, start, end, {
				kind: 'subquerySource',
				query: buildSelectStatement(ctx, childOf(level, 'select')),
				alias,
			});
		case 'LP seltablist RP as on_using': {
			const inner = buildJoinChain(ctx, childOf(level, 'seltablist'));
			if (isFirst && alias === null && childOf(level, 'on_using').children.length === 0) return inner.item;
			if (inner.count > 1) return createNodeOfAt(level, start, end, { ...(inner.item as Join), alias });
			// SQLite moves the one item out of the parentheses with the alias after them, and drops its own alias and index.
			const item = inner.item;
			if (item.kind === 'relation') {
				return createNodeOfAt(level, start, end, { ...item, alias, indexedBy: null, canUseIndex: true });
			}
			return createNodeOfAt(level, start, end, { ...item, alias });
		}
	}
	throw unexpectedNode(level);
}

/** The items of `sortlist`, which nests once per item. */
export function buildSortList(ctx: BuildContext, node: CstNodes['sortlist']): SortItem[] {
	return levelsOf(node).map((level) => {
		const value = childOf(level, 'expr');
		const order = childOf(level, 'sortorder');
		const nulls = childOf(level, 'nulls');
		return createNodeOfAt(level, value.start, endBefore(level, level.children.length), {
			kind: 'sortItem',
			expression: buildExpression(ctx, value),
			nulls: nulls.children.length === 0 ? null : hasToken(nulls, 'FIRST') ? 'first' : 'last',
			direction: hasToken(order, 'DESC') ? 'desc' : 'asc',
		});
	});
}

/**
 * The items of a `sortlist` that names columns: ON CONFLICT and the keys of a table. `(a)` and `a COLLATE x` are the column `a`.
 * In the keys of a table, SQLite also reads a string as a column name (`sqlite3StringToId` in build.c), so `areStringsNames` is true there.
 */
export function buildIndexElements(
	ctx: BuildContext,
	node: CstNodes['sortlist'],
	areStringsNames: boolean,
): IndexElement[] {
	return levelsOf(node).map((level) => {
		const order = childOf(level, 'sortorder');
		const nulls = childOf(level, 'nulls');
		let value = buildExpression(ctx, childOf(level, 'expr'));
		let collation: readonly string[] | null = null;
		if (value.kind === 'collate') {
			collation = value.collation;
			value = value.expression;
		}
		const column = value.kind === 'columnReference' && value.name.length === 1
			? value.name[0]
			: areStringsNames && value.kind === 'stringLiteral'
			? value.value
			: null;
		return createNodeOfAt(level, childOf(level, 'expr').start, endBefore(level, level.children.length), {
			kind: 'indexElement',
			column,
			expression: column === null ? value : null,
			collation,
			direction: hasToken(order, 'DESC') ? 'desc' : hasToken(order, 'ASC') ? 'asc' : null,
			nulls: nulls.children.length === 0 ? null : hasToken(nulls, 'FIRST') ? 'first' : 'last',
		});
	});
}

function buildWindowDefinition(ctx: BuildContext, node: CstNodes['windowdefn']): WindowDefinition {
	return createNodeOf(node, {
		kind: 'windowDefinition',
		name: nameOf(ctx, childOf(node, 'nm')),
		specification: buildWindowSpecification(ctx, childOf(node, 'window'), node),
	});
}

/** The `window` rule of `OVER (...)` or of a WINDOW item. The specification covers the parentheses of the parent. */
export function buildWindowSpecification(
	ctx: BuildContext,
	node: CstNodes['window'],
	parent: CstNodes['windowdefn' | 'over_clause'],
): WindowSpecification {
	const base = findChild(node, 'nm');
	const partition = findChild(node, 'nexprlist');
	const orderBy = findFilledChild(node, 'orderby_opt');
	const sorting = findChild(node, 'sortlist') ?? (orderBy === null ? null : childOf(orderBy, 'sortlist'));
	const frame = findFilledChild(node, 'frame_opt');
	return createNodeOfAt(parent, tokenOf(parent, 'LP').start, tokenOf(parent, 'RP').end, {
		kind: 'windowSpecification',
		referenceName: base === null ? null : nameOf(ctx, base),
		partitionBy: partition === null ? [] : buildExpressionList(ctx, partition),
		orderBy: sorting === null ? [] : buildSortList(ctx, sorting),
		frame: frame === null ? null : buildWindowFrame(ctx, frame),
	});
}

/** A frame with one bound has the implied end CURRENT ROW. `EXCLUDE NO OTHERS` is no exclusion. */
function buildWindowFrame(ctx: BuildContext, node: CstNodes['frame_opt']): WindowFrame {
	const unit = firstToken(childOf(node, 'range_or_rows')).kind;
	const end = findChild(node, 'frame_bound_e');
	const exclusion = findFilledChild(node, 'frame_exclude_opt');
	const excluded = exclusion === null ? null : childOf(exclusion, 'frame_exclude');
	return createNodeOf(node, {
		kind: 'windowFrame',
		unit: unit === 'RANGE' ? 'range' : unit === 'ROWS' ? 'rows' : 'groups',
		startBound: buildFrameBound(ctx, childOf(node, 'frame_bound_s')),
		endBound: end === null
			? createImpliedNode<FrameBound>(node, { kind: 'frameBound', boundType: 'currentRow', offset: null })
			: buildFrameBound(ctx, end),
		exclusion: excluded === null || hasToken(excluded, 'NO')
			? null
			: hasToken(excluded, 'CURRENT')
			? 'currentRow'
			: hasToken(excluded, 'GROUP')
			? 'group'
			: 'ties',
	});
}

function buildFrameBound(ctx: BuildContext, node: CstNodes['frame_bound_s' | 'frame_bound_e']): FrameBound {
	const bound = findChild(node, 'frame_bound') ?? node;
	if (hasToken(bound, 'UNBOUNDED')) {
		return createNodeOf(bound, {
			kind: 'frameBound',
			boundType: hasToken(bound, 'PRECEDING') ? 'unboundedPreceding' : 'unboundedFollowing',
			offset: null,
		});
	}
	if (hasToken(bound, 'CURRENT')) {
		return createNodeOf(bound, { kind: 'frameBound', boundType: 'currentRow', offset: null });
	}
	return createNodeOf(bound, {
		kind: 'frameBound',
		boundType: hasToken(bound, 'PRECEDING') ? 'preceding' : 'following',
		offset: buildExpression(ctx, childOf(bound, 'expr')),
	});
}
