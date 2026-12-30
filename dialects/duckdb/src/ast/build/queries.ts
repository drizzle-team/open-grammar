import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	childOf,
	childrenOfKind,
	createImpliedNode,
	createNode,
	createNodeAt,
	findChild,
	findFilledChild,
	hasToken,
	isFilled,
	isProduction,
	matchProduction,
	nodeAt,
	productionOf,
	unexpectedNode,
	withRange,
	wordOf,
} from '../cst.ts';
import type { AllColumns, Expression } from '../types/expressions.ts';
import type { FunctionCall } from '../types/expressions.ts';
import type {
	Alias,
	AtClause,
	ColumnDefinitionItem,
	CommonTableExpression,
	FromItem,
	FunctionSource,
	GroupingElement,
	Join,
	LockingClause,
	Nearest,
	Pivot,
	PivotValue,
	PreparableStatement,
	QueryTail,
	Relation,
	Sample,
	Select,
	SelectStatement,
	ShowSource,
	Target,
	Unpivot,
	UnpivotValue,
	Values,
	WithClause,
} from '../types/queries.ts';
import { buildDelete, buildInsert, buildUpdate } from './dml.ts';
import {
	buildExpression,
	buildExpressionList,
	buildOptionalExpression,
	buildSignedNumber,
	numberLiteral,
} from './expressions.ts';
import { buildFunctionCall, buildSortClause, buildWindowSpecification } from './functions.ts';
import { buildNames, buildQualifiedName } from './names.ts';
import { buildType } from './types.ts';
import { buildCopy } from './utility.ts';

const emptyTail: Omit<QueryTail, 'with'> = {
	orderBy: [],
	limit: null,
	isLimitPercent: false,
	offset: null,
	locking: [],
};

function impliedStar(
	cst: CstNodes['from_list' | 'VariableShowStmt' | 'simple_select' | 'select_no_parens'],
): AllColumns {
	return createImpliedNode(cst, 'allColumns', { qualifier: [], exclude: [], replace: [], rename: [] });
}

/** A select of `*` from one item, as DuckDB reads `TABLE t`, the PIVOT statements and SHOW. */
function selectAllFrom(
	cst: CstNodes['VariableShowStmt' | 'simple_select' | 'select_no_parens'],
	item: FromItem,
): Select {
	return createNode(cst, 'select', {
		targets: [createImpliedNode(cst, 'target', { expression: impliedStar(cst), alias: null })],
		from: [item],
		where: null,
		groupBy: [],
		having: null,
		windows: [],
		with: null,
		...emptyTail,
		isDistinct: false,
		distinctOn: [],
		into: null,
		isGroupByAll: false,
		qualify: null,
		sample: null,
	});
}

/**
 * `SelectStmt`, `select_with_parens`, `select_no_parens`, `select_clause` and `simple_select`. Parentheses around a query
 * add nothing. A chain of set operations nests on the left, so it builds in a loop.
 */
export function buildSelectStatement(
	ctx: BuildContext,
	element: CstNodes['SelectStmt' | 'simple_select' | 'select_with_parens' | 'select_clause' | 'select_no_parens'],
): SelectStatement {
	let node = element;
	for (;;) {
		if (node.kind === 'SelectStmt' || node.kind === 'select_clause') node = nodeAt(node, 0);
		else if (node.kind === 'select_with_parens') {
			const inner = nodeAt(node, 1);
			if (inner.kind === 'VariableShowStmt') return buildShow(ctx, inner);
			node = inner;
		} else break;
	}
	if (node.kind === 'select_no_parens') return buildSelectNoParens(ctx, node);
	if (node.kind === 'simple_select') return buildSimpleSelect(ctx, node);
	throw unexpectedNode(node);
}

/** `select_no_parens`: a body with WITH, ORDER BY, LIMIT and locking around it. */
function buildSelectNoParens(ctx: BuildContext, node: CstNodes['select_no_parens']): SelectStatement {
	const body = findChild(node, 'select_clause') ?? childOf(node, 'simple_select');
	const inner = buildSelectStatement(ctx, body);
	const withNode = findChild(node, 'with_clause');
	const sort = findChild(node, 'sort_clause') ?? findFilledChild(node, 'opt_sort_clause');
	const limit = findChild(node, 'select_limit') ?? findFilledChild(node, 'opt_select_limit');
	const locking = findChild(node, 'for_locking_clause') ?? findFilledChild(node, 'opt_for_locking_clause');
	const tail: QueryTail = {
		with: withNode === null ? null : buildWithClause(ctx, withNode),
		orderBy: sort === null ? [] : buildSortClause(ctx, sort.kind === 'sort_clause' ? sort : nodeAt(sort, 0)),
		...buildLimit(ctx, limit === null ? null : limit.kind === 'select_limit' ? limit : nodeAt(limit, 0)),
		locking: locking === null
			? []
			: buildLocking(ctx, locking.kind === 'for_locking_clause' ? locking : nodeAt(locking, 0)),
	};
	return withTail(node, inner, tail);
}

/**
 * The query with the clauses of an outer tail. A query in parentheses takes the clauses that it lacks. When it has one of
 * them already, the outer clauses apply to its result, so the query becomes a subquery of a select of `*`.
 */
function withTail(node: CstNodes['select_no_parens'], inner: SelectStatement, tail: QueryTail): SelectStatement {
	const hasOuter = tail.with !== null || tail.orderBy.length > 0 || tail.limit !== null || tail.offset !== null
		|| tail.locking.length > 0;
	if (!hasOuter) return inner;
	const isFree = (tail.with === null || inner.with === null)
		&& (tail.orderBy.length === 0 || inner.orderBy.length === 0) && (tail.limit === null || inner.limit === null)
		&& (tail.offset === null || inner.offset === null) && (tail.locking.length === 0 || inner.locking.length === 0);
	const base = isFree
		? inner
		: selectAllFrom(
			node,
			createNodeAt(inner.cst, inner.start, inner.end, 'subquerySource', {
				query: inner,
				alias: null,
				isLateral: false,
				sample: null,
			}),
		);
	const merged: QueryTail = {
		with: tail.with ?? base.with,
		orderBy: tail.orderBy.length > 0 ? tail.orderBy : base.orderBy,
		limit: tail.limit ?? base.limit,
		isLimitPercent: tail.limit !== null ? tail.isLimitPercent : base.isLimitPercent,
		offset: tail.offset ?? base.offset,
		locking: tail.locking.length > 0 ? tail.locking : base.locking,
	};
	const result = { ...base, ...merged, start: node.start, end: node.end };
	Object.defineProperty(result, 'cst', { value: node, enumerable: false, writable: false, configurable: false });
	return result;
}

/** `select_limit`: LIMIT and OFFSET in either order. `LIMIT a, b` is `LIMIT b OFFSET a`, and `LIMIT ALL` has no limit. */
function buildLimit(
	ctx: BuildContext,
	node: CstNodes['select_limit'] | null,
): Pick<QueryTail, 'limit' | 'isLimitPercent' | 'offset'> {
	let limit: Expression | null = null;
	let isLimitPercent = false;
	let offset: Expression | null = null;
	if (node === null) return { limit, isLimitPercent, offset };
	const limitNode = findChild(node, 'limit_clause');
	const offsetNode = findChild(node, 'offset_clause');
	if (limitNode !== null) {
		const value = findChild(limitNode, 'select_limit_value');
		if (value !== null) {
			const text = productionOf(ctx, value);
			isLimitPercent = text !== 'a_expr' && text !== 'ALL';
			if (text === 'FCONST PERCENT' || text === 'ICONST PERCENT') {
				limit = numberLiteral(ctx, value.children[0], ctx.source.slice(value.children[0].start, value.children[0].end));
			} else if (text !== 'ALL') limit = buildExpression(ctx, nodeAt(value, 0));
			const second = findChild(limitNode, 'select_offset_value');
			if (second !== null) offset = limit;
			if (second !== null) limit = buildExpression(ctx, nodeAt(second, 0));
		} else {
			const fetch = findChild(limitNode, 'select_fetch_first_value');
			limit = fetch === null
				? createImpliedNode(limitNode, 'integerLiteral', { value: 1 })
				: buildFetchValue(ctx, fetch);
		}
	}
	if (offsetNode !== null) {
		const value = findChild(offsetNode, 'select_offset_value');
		offset = value !== null
			? buildExpression(ctx, nodeAt(value, 0))
			: buildFetchValue(ctx, childOf(offsetNode, 'select_fetch_first_value'));
	}
	return { limit, isLimitPercent, offset };
}

function buildFetchValue(ctx: BuildContext, node: CstNodes['select_fetch_first_value']): Expression {
	return node.children.length === 1 ? buildExpression(ctx, nodeAt(node, 0)) : buildSignedNumber(ctx, node);
}

/** `for_locking_clause`. `FOR READ ONLY` takes no lock. */
function buildLocking(ctx: BuildContext, node: CstNodes['for_locking_clause']): LockingClause[] {
	const items = findChild(node, 'for_locking_items');
	if (items === null) return [];
	return childrenOfKind(items, 'for_locking_item').map((item) => {
		const strength = childOf(item, 'for_locking_strength');
		const tables = childOf(item, 'locked_rels_list');
		const wait = childOf(item, 'opt_nowait_or_skip');
		return createNode(item, 'lockingClause', {
			strength: hasToken(strength, 'NO')
				? 'noKeyUpdate'
				: hasToken(strength, 'KEY')
				? 'keyShare'
				: hasToken(strength, 'SHARE')
				? 'share'
				: 'update',
			tables: tables.children.length === 0
				? []
				: childrenOfKind(childOf(tables, 'qualified_name_list'), 'qualified_name').map((name) =>
					buildQualifiedName(ctx, name)
				),
			waitPolicy: wait.children.length === 0 ? null : hasToken(wait, 'NOWAIT') ? 'noWait' : 'skipLocked',
		});
	});
}

/** `with_clause`. */
export function buildWithClause(ctx: BuildContext, node: CstNodes['with_clause']): WithClause {
	return createNode(node, 'with', {
		isRecursive: hasToken(node, 'RECURSIVE'),
		queries: childrenOfKind(childOf(node, 'cte_list'), 'common_table_expr').map((item) =>
			buildCommonTableExpression(ctx, item)
		),
	});
}

/** `opt_with_clause`, or null. */
export function buildOptionalWith(ctx: BuildContext, node: CstNodes['opt_with_clause'] | null): WithClause | null {
	return node === null || node.children.length === 0 ? null : buildWithClause(ctx, nodeAt(node, 0));
}

function buildCommonTableExpression(ctx: BuildContext, node: CstNodes['common_table_expr']): CommonTableExpression {
	const materialized = childOf(node, 'opt_materialized');
	const key = childOf(node, 'opt_on_key');
	const names = findFilledChild(node, 'opt_name_list');
	return createNode(node, 'commonTableExpression', {
		name: wordOf(ctx, childOf(node, 'name')),
		columns: names === null ? [] : buildNames(ctx, childOf(names, 'name_list_opt_comma')),
		query: buildPreparable(ctx, findChild(node, 'PreparableStmt') ?? childOf(node, 'CteStatement')),
		materialized: materialized.children.length === 0
			? null
			: hasToken(materialized, 'NOT')
			? 'notMaterialized'
			: 'materialized',
		usingKey: key.children.length === 0 ? [] : buildTargetList(ctx, childOf(key, 'target_list_opt_comma')),
	});
}

/** `PreparableStmt` of a WITH query. DDL in a WITH query parses, but DuckDB rejects it. */
function buildPreparable(ctx: BuildContext, node: CstNodes['PreparableStmt' | 'CteStatement']): PreparableStatement {
	const statement = nodeAt(node, 0);
	switch (statement.kind) {
		case 'SelectStmt':
			return buildSelectStatement(ctx, statement);
		case 'VariableShowStmt':
			return buildShow(ctx, statement);
		case 'InsertStmt':
			return buildInsert(ctx, statement);
		case 'UpdateStmt':
			return buildUpdate(ctx, statement);
		case 'DeleteStmt':
			return buildDelete(ctx, statement);
		case 'CopyStmt':
			return buildCopy(ctx, statement);
		default:
			throw new AstBuildError(`DuckDB does not take ${statement.kind} in a WITH query.`);
	}
}

/** `target_list` and `target_list_opt_comma`. */
export function buildTargetList(ctx: BuildContext, node: CstNodes['target_list_opt_comma' | 'target_list']): Target[] {
	const list = node.kind === 'target_list' ? node : childOf(node, 'target_list');
	return childrenOfKind(list, 'target_el').map((item) => buildTarget(ctx, item));
}

/** `target_el`. `name: expression` is `expression AS name`. */
function buildTarget(ctx: BuildContext, node: CstNodes['target_el']): Target {
	if (isProduction(ctx, node, 'ColId SINGLE_COLON a_expr')) {
		return createNode(node, 'target', {
			expression: buildExpression(ctx, node.children[2]),
			alias: wordOf(ctx, node.children[0]),
		});
	}
	const expression = buildExpression(ctx, nodeAt(node, 0));
	return createNode(node, 'target', {
		expression,
		alias: node.children.length > 1 ? wordOf(ctx, node.children[node.children.length - 1]) : null,
	});
}

/** The parts of a select that every form of `simple_select` with a select list has. */
function buildSelectBody(
	ctx: BuildContext,
	node: CstNodes['simple_select'],
	targets: readonly Target[],
	from: readonly FromItem[],
): Select {
	const distinct = findChild(node, 'distinct_clause');
	const group = childOf(node, 'group_clause');
	const groupItems = buildGroupByItems(ctx, group);
	const isAll = isGroupByAll(groupItems, group);
	const windows = childOf(node, 'window_clause');
	const into = childOf(node, 'into_clause');
	const sample = childOf(node, 'sample_clause');
	return createNode(node, 'select', {
		targets,
		from,
		where: buildOptionalExpression(ctx, childOf(node, 'where_clause')),
		groupBy: isAll ? [] : groupItems,
		having: buildOptionalExpression(ctx, childOf(node, 'having_clause')),
		windows: windows.children.length === 0
			? []
			: childrenOfKind(childOf(windows, 'window_definition_list'), 'window_definition').map((item) =>
				createNode(item, 'windowDefinition', {
					name: wordOf(ctx, childOf(item, 'ColId')),
					specification: buildWindowSpecification(ctx, childOf(item, 'window_specification')),
				})
			),
		with: null,
		...emptyTail,
		isDistinct: distinct !== null,
		distinctOn: distinct === null || distinct.children.length === 1
			? []
			: buildExpressionList(ctx, childOf(distinct, 'expr_list_opt_comma')),
		into: into.children.length === 0 ? null : buildInto(ctx, childOf(into, 'OptTempTableName')),
		isGroupByAll: isAll,
		qualify: buildOptionalExpression(ctx, childOf(node, 'qualify_clause')),
		sample: sample.children.length === 0 ? null : buildSample(ctx, childOf(sample, 'tablesample_entry')),
	});
}

function buildInto(ctx: BuildContext, node: CstNodes['OptTempTableName']): Select['into'] {
	return createNode(node, 'into', {
		name: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		isTemporary: hasToken(node, 'TEMPORARY', 'TEMP'),
		isUnlogged: hasToken(node, 'UNLOGGED'),
	});
}

/** True for `GROUP BY ALL`, and for `GROUP BY *` and `GROUP BY t.*`, which DuckDB reads as GROUP BY ALL. */
function isGroupByAll(groupBy: readonly GroupingElement[], node: CstNodes['group_clause']): boolean {
	if (hasToken(node, 'ALL')) return true;
	const [item] = groupBy;
	return groupBy.length === 1 && item.kind === 'allColumns' && item.exclude.length === 0 && item.replace.length === 0
		&& item.rename.length === 0;
}

function buildGroupByItems(ctx: BuildContext, node: CstNodes['group_clause']): GroupingElement[] {
	const list = findChild(node, 'group_by_list_opt_comma');
	return list === null ? [] : buildGroupingList(ctx, childOf(list, 'group_by_list'));
}

function buildGroupingList(ctx: BuildContext, list: CstNodes['group_by_list']): GroupingElement[] {
	return childrenOfKind(list, 'group_by_item').map((item) => {
		const inner = nodeAt(item, 0);
		switch (inner.kind) {
			case 'empty_grouping_set':
				return createNode(inner, 'emptyGroupingSet', {});
			case 'rollup_clause':
			case 'cube_clause': {
				const items = findChild(inner, 'expr_list_opt_comma');
				if (items === null) return createNode(inner, 'emptyGroupingSet', {});
				const expressions = buildExpressionList(ctx, items);
				return inner.kind === 'rollup_clause'
					? createNode(inner, 'rollup', { items: expressions })
					: createNode(inner, 'cube', { items: expressions });
			}
			case 'grouping_sets_clause':
				return createNode(inner, 'groupingSets', {
					items: buildGroupingList(ctx, childOf(childOf(inner, 'group_by_list_opt_comma'), 'group_by_list')),
				});
			default:
				return buildExpression(ctx, inner);
		}
	});
}

/** `from_list` and `from_list_opt_comma`. */
export function buildFromList(ctx: BuildContext, node: CstNodes['from_list_opt_comma' | 'from_list']): FromItem[] {
	const list = node.kind === 'from_list' ? node : childOf(node, 'from_list');
	return childrenOfKind(list, 'table_ref').map((item) => buildTableReference(ctx, item));
}

/** The optional FROM of a select. */
function buildFrom(ctx: BuildContext, node: CstNodes['from_clause'] | null): FromItem[] {
	return node === null || node.children.length === 0 ? [] : buildFromList(ctx, childOf(node, 'from_list_opt_comma'));
}

/** `simple_select`. */
function buildSimpleSelect(ctx: BuildContext, node: CstNodes['simple_select']): SelectStatement {
	const { text, matched } = matchProduction(ctx, node);
	if (text.startsWith('select_clause')) return buildSetOperations(ctx, node);
	if (text.startsWith('pivot_keyword')) return selectAllFrom(node, buildPivotStatement(ctx, node));
	if (text.startsWith('unpivot_keyword')) return selectAllFrom(node, buildUnpivotStatement(ctx, node));
	switch (text) {
		case 'values_clause_opt_comma':
			return buildValues(ctx, nodeAt(matched, 0));
		case 'TABLE relation_expr':
			return selectAllFrom(
				node,
				buildRelationExpression(ctx, childOf(matched, 'relation_expr'), null, null, null, node),
			);
	}
	if (text.startsWith('FROM')) {
		const from = buildFromList(ctx, childOf(node, 'from_list'));
		const optional = findChild(node, 'opt_select');
		let targets: Target[];
		if (optional === null) targets = buildTargetList(ctx, childOf(node, 'target_list_opt_comma'));
		else {
			const list = findFilledChild(optional, 'opt_target_list_opt_comma');
			targets = list === null
				? [
					createImpliedNode(childOf(node, 'from_list'), 'target', {
						expression: impliedStar(childOf(node, 'from_list')),
						alias: null,
					}),
				]
				: buildTargetList(ctx, nodeAt(list, 0));
		}
		return buildSelectBody(ctx, node, targets, from);
	}
	const list = findChild(node, 'target_list_opt_comma')
		?? findFilledChild(childOf(node, 'opt_target_list_opt_comma'), 'target_list_opt_comma');
	return buildSelectBody(
		ctx,
		node,
		list === null ? [] : buildTargetList(ctx, list),
		buildFrom(ctx, childOf(node, 'from_clause')),
	);
}

/** A left-deep chain of UNION, INTERSECT and EXCEPT, in a loop. */
function buildSetOperations(ctx: BuildContext, node: CstNodes['simple_select']): SelectStatement {
	const spine: CstNodes['simple_select'][] = [];
	let current = node;
	for (;;) {
		spine.push(current);
		const left = nodeAt(childOf(current, 'select_clause'), 0);
		if (left.kind !== 'simple_select' || !productionOf(ctx, left).startsWith('select_clause')) break;
		current = left;
	}
	let result = buildSelectStatement(ctx, childOf(spine[spine.length - 1], 'select_clause'));
	for (let index = spine.length - 1; index >= 0; index--) {
		const step = spine[index];
		const quantifier = childOf(step, 'all_or_distinct');
		result = createNode(step, 'setOperation', {
			operator: hasToken(step, 'UNION') ? 'union' : hasToken(step, 'INTERSECT') ? 'intersect' : 'except',
			isAll: hasToken(quantifier, 'ALL'),
			isByName: findChild(step, 'by_name') !== null,
			left: result,
			right: buildSelectStatement(ctx, childrenOfKind(step, 'select_clause')[1]),
			with: null,
			...emptyTail,
		});
	}
	return result;
}

/** `values_clause_opt_comma`, whose `values_clause` nests once per row. */
function buildValues(ctx: BuildContext, node: CstNodes['values_clause_opt_comma']): Values {
	return createNode(node, 'values', {
		rows: childrenOfKind(childOf(node, 'values_clause'), 'expr_list_opt_comma').map((row) =>
			buildExpressionList(ctx, row)
		),
		with: null,
		...emptyTail,
	});
}

/** `alias_clause` and `opt_alias_clause`, or the alias of `name:` before an item. */
function buildAlias(
	ctx: BuildContext,
	node: CstNodes['opt_alias_clause' | 'alias_clause' | 'alias_prefix_colon_clause'] | null,
): Alias | null {
	if (node === null || node.children.length === 0) return null;
	if (node.kind === 'opt_alias_clause') return buildAlias(ctx, nodeAt(node, 0));
	if (node.kind === 'alias_prefix_colon_clause') {
		return createNode(node, 'alias', { name: wordOf(ctx, childOf(node, 'ColIdOrString')), columns: [] });
	}
	const name = findChild(node, 'ColIdOrString') ?? childOf(node, 'ColId');
	return createNode(node, 'alias', {
		name: wordOf(ctx, name),
		columns: buildNames(ctx, findChild(node, 'name_list_opt_comma')),
	});
}

/** `opt_at_clause`. */
function buildAt(ctx: BuildContext, node: CstNodes['opt_at_clause'] | null): AtClause | null {
	if (node === null || node.children.length === 0) return null;
	const specifier = childOf(node, 'at_specifier');
	return createNode(node, 'atClause', {
		unit: hasToken(childOf(specifier, 'at_unit'), 'VERSION_P') ? 'version' : 'timestamp',
		value: buildExpression(ctx, childOf(specifier, 'a_expr')),
	});
}

/** `tablesample_entry`. */
export function buildSample(ctx: BuildContext, node: CstNodes['tablesample_entry']): Sample {
	const count = childOf(node, 'sample_count');
	const value = childOf(count, 'sample_value');
	const valueElement = value.children[0];
	const size = valueElement.type === 'node'
		? buildExpression(ctx, valueElement)
		: numberLiteral(ctx, valueElement, ctx.source.slice(valueElement.start, valueElement.end));
	const method = findChild(node, 'opt_sample_func') ?? findChild(node, 'ColId');
	const repeatable = findFilledChild(node, 'opt_repeatable_clause');
	const seed = repeatable !== null
		? repeatable.children[2]
		: node.children.find((child) => child.type === 'token' && child.kind === 'ICONST');
	return createNode(node, 'sample', {
		method: method === null || method.children.length === 0 ? null : wordOf(ctx, method),
		size,
		unit: hasToken(count, '%', 'PERCENT') ? 'percent' : hasToken(count, 'ROWS') ? 'rows' : null,
		seed: seed === undefined ? null : numberLiteral(ctx, seed, ctx.source.slice(seed.start, seed.end)),
	});
}

function buildOptionalSample(ctx: BuildContext, node: CstNodes['opt_tablesample_clause'] | null): Sample | null {
	if (node === null || node.children.length === 0) return null;
	return buildSample(ctx, childOf(childOf(node, 'tablesample_clause'), 'tablesample_entry'));
}

/** `relation_expr`. `ONLY` and `t *` add nothing. */
function buildRelationExpression(
	ctx: BuildContext,
	node: CstNodes['relation_expr'],
	alias: Alias | null,
	at: AtClause | null,
	sample: Sample | null,
	cst: CstNodes['table_ref' | 'relation_expr_opt_alias' | 'simple_select'],
): Relation {
	return createNode(cst, 'relation', {
		name: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		alias,
		at,
		sample,
	});
}

/** `relation_expr_opt_alias` of UPDATE, DELETE and MERGE. */
export function buildRelationWithAlias(ctx: BuildContext, node: CstNodes['relation_expr_opt_alias']): Relation {
	const alias = findChild(node, 'ColId');
	const relation = childOf(node, 'relation_expr');
	const aliasNode: Alias | null = alias === null
		? null
		: createNodeAt(node, node.children[1]!.start, alias.end, 'alias', { name: wordOf(ctx, alias), columns: [] });
	return buildRelationExpression(ctx, relation, aliasNode, null, null, node);
}

function buildColumnDefinitions(ctx: BuildContext, node: CstNodes['TableFuncElementList']): ColumnDefinitionItem[] {
	return childrenOfKind(node, 'TableFuncElement').map((item) => {
		const collation = childOf(item, 'opt_collate_clause');
		return createNode(item, 'columnDefinitionItem', {
			name: wordOf(ctx, childOf(item, 'ColIdOrString')),
			type: buildType(ctx, childOf(item, 'Typename')),
			collation: collation.children.length === 0 ? null : buildQualifiedName(ctx, childOf(collation, 'any_name')),
		});
	});
}

/** `func_table` with its alias: a table function, or `ROWS FROM (...)`. */
function buildFunctionTable(
	ctx: BuildContext,
	cst: CstNodes['table_ref'],
	table: CstNodes['func_table'],
	aliasNode: CstNodes['func_alias_clause' | 'alias_prefix_colon_clause'] | null,
	isLateral: boolean,
	sample: Sample | null,
): FunctionSource {
	const rows = findChild(table, 'rowsfrom_list');
	const calls: FunctionCall[] = [];
	const definitions: ColumnDefinitionItem[] = [];
	const asCall = (expression: Expression): FunctionCall => {
		if (expression.kind !== 'functionCall') throw new AstBuildError('A table function in FROM must be a call.');
		return expression;
	};
	if (rows === null) calls.push(asCall(buildFunctionCall(ctx, childOf(table, 'func_expr_windowless'))));
	else {
		for (const item of childrenOfKind(rows, 'rowsfrom_item')) {
			calls.push(asCall(buildFunctionCall(ctx, childOf(item, 'func_expr_windowless'))));
			const columns = findFilledChild(item, 'opt_col_def_list');
			if (columns !== null) definitions.push(...buildColumnDefinitions(ctx, childOf(columns, 'TableFuncElementList')));
		}
	}
	let alias: Alias | null = null;
	if (aliasNode !== null && aliasNode.children.length > 0) {
		if (aliasNode.kind === 'alias_prefix_colon_clause') alias = buildAlias(ctx, aliasNode);
		else {
			const elements = findChild(aliasNode, 'TableFuncElementList');
			if (elements === null) alias = buildAlias(ctx, childOf(aliasNode, 'alias_clause'));
			else {
				definitions.push(...buildColumnDefinitions(ctx, elements));
				const name = findChild(aliasNode, 'ColIdOrString') ?? findChild(aliasNode, 'ColId');
				alias = name === null ? null : createNode(aliasNode, 'alias', { name: wordOf(ctx, name), columns: [] });
			}
		}
	}
	return createNode(cst, 'functionSource', {
		function: calls[0],
		alias,
		isLateral,
		hasOrdinality: isFilled(childOf(table, 'opt_ordinality')),
		otherFunctions: calls.slice(1),
		columnDefinitions: definitions,
		sample,
	});
}

/** `table_ref`. A chain of joins nests on the left, so it builds in a loop. */
export function buildTableReference(ctx: BuildContext, node: CstNodes['table_ref']): FromItem {
	const { text, matched } = matchProduction(ctx, node);
	const prefix = findChild(node, 'alias_prefix_colon_clause');
	const sample = buildOptionalSample(ctx, findChild(node, 'opt_tablesample_clause'));
	switch (text) {
		case 'relation_expr opt_alias_clause opt_at_clause opt_tablesample_clause':
		case 'alias_prefix_colon_clause relation_expr opt_at_clause opt_tablesample_clause':
			return buildRelationExpression(
				ctx,
				childOf(matched, 'relation_expr'),
				buildAlias(ctx, prefix ?? childOf(matched, 'opt_alias_clause')),
				buildAt(ctx, childOf(matched, 'opt_at_clause')),
				sample,
				node,
			);
		case 'func_table func_alias_clause opt_tablesample_clause':
		case 'alias_prefix_colon_clause func_table opt_tablesample_clause':
		case 'LATERAL_P func_table func_alias_clause opt_tablesample_clause':
			return buildFunctionTable(
				ctx,
				node,
				childOf(matched, 'func_table'),
				prefix ?? childOf(matched, 'func_alias_clause'),
				hasToken(matched, 'LATERAL_P'),
				sample,
			);
		case 'values_clause_opt_comma alias_clause opt_tablesample_clause': {
			const alias = buildAlias(ctx, childOf(matched, 'alias_clause'));
			if (alias === null) throw unexpectedNode(node);
			return createNode(node, 'subquerySource', {
				query: buildValues(ctx, childOf(matched, 'values_clause_opt_comma')),
				alias,
				isLateral: false,
				sample,
			});
		}
		case 'select_with_parens opt_alias_clause opt_tablesample_clause':
		case 'alias_prefix_colon_clause select_with_parens opt_tablesample_clause':
		case 'LATERAL_P select_with_parens opt_alias_clause opt_tablesample_clause':
			return createNode(node, 'subquerySource', {
				query: buildSelectStatement(ctx, childOf(matched, 'select_with_parens')),
				alias: buildAlias(ctx, prefix ?? childOf(matched, 'opt_alias_clause')),
				isLateral: hasToken(matched, 'LATERAL_P'),
				sample,
			});
		case 'joined_table':
			return buildJoinedTable(ctx, nodeAt(matched, 0), null);
		case '( joined_table ) alias_clause':
		case 'alias_prefix_colon_clause ( joined_table )':
			return withRange(
				buildJoinedTable(
					ctx,
					childOf(matched, 'joined_table'),
					buildAlias(ctx, prefix ?? childOf(matched, 'alias_clause')),
				),
				node.start,
				node.end,
			);
		case 'table_ref PIVOT ( target_list_opt_comma FOR pivot_value_list opt_pivot_group_by ) opt_alias_clause':
			return buildPivot(ctx, node);
		case 'table_ref UNPIVOT opt_include_nulls ( unpivot_header FOR unpivot_value_list ) opt_alias_clause':
			return buildUnpivot(ctx, node);
		default:
			throw unexpectedNode(node);
	}
}

const joinTypes: Readonly<Record<string, Join['joinType']>> = {
	FULL: 'full',
	LEFT: 'left',
	RIGHT: 'right',
	SEMI: 'semi',
	ANTI: 'anti',
	INNER_P: 'inner',
	CROSS: 'cross',
	POSITIONAL: 'positional',
};

/** The join types of `JOIN BY (TYPE name)`, which names the join types of DuckDB. `OUTER` is a full join. */
const namedJoinTypes: Readonly<Record<string, Join['joinType']>> = {
	INNER: 'inner',
	LEFT: 'left',
	RIGHT: 'right',
	OUTER: 'full',
	FULL: 'full',
	SEMI: 'semi',
	ANTI: 'anti',
	MARK: 'mark',
	SINGLE: 'single',
	RIGHT_SEMI: 'rightSemi',
	RIGHT_ANTI: 'rightAnti',
};

/** `joined_table` with the alias of the parentheses around it. Parentheses add nothing, and a left-deep chain of joins is a loop. */
function buildJoinedTable(ctx: BuildContext, node: CstNodes['joined_table'], alias: Alias | null): FromItem {
	let top = node;
	while (productionOf(ctx, top) === '( joined_table )') top = childOf(top, 'joined_table');
	const spine = [top];
	for (;;) {
		const left = nodeAt(spine[spine.length - 1], 0);
		if (!isProduction(ctx, left, 'joined_table')) break;
		const inner = left.children[0];
		if (productionOf(ctx, inner) === '( joined_table )') break;
		spine.push(inner);
	}
	let result: FromItem = buildTableReference(ctx, nodeAt(spine[spine.length - 1], 0));
	for (let index = spine.length - 1; index >= 0; index--) {
		result = buildJoinStep(ctx, spine[index], result, index === 0 ? alias : null);
	}
	return result;
}

function buildJoinStep(ctx: BuildContext, node: CstNodes['joined_table'], left: FromItem, alias: Alias | null): Join {
	const tables = childrenOfKind(node, 'table_ref');
	const right = buildTableReference(ctx, tables[tables.length - 1]);
	const qualifier = findChild(node, 'join_qual');
	const typeNode = findChild(node, 'join_type');
	const label = findChild(node, 'ColLabel');
	let joinType: Join['joinType'] = 'inner';
	const typeWord = typeNode?.children[0];
	if (typeWord !== undefined && typeWord.type === 'token') joinType = joinTypes[typeWord.kind] ?? 'inner';
	else if (hasToken(node, 'CROSS')) joinType = 'cross';
	else if (hasToken(node, 'POSITIONAL')) joinType = 'positional';
	else if (hasToken(node, 'SEMI')) joinType = 'semi';
	else if (hasToken(node, 'ANTI')) joinType = 'anti';
	if (label !== null) {
		const word = wordOf(ctx, label).toUpperCase();
		const named = namedJoinTypes[word];
		if (named === undefined) throw new AstBuildError(`DuckDB has no join type ${word}.`);
		joinType = named;
	}
	const nearestNode = findChild(node, 'NearestClause');
	let nearest: Nearest | null = null;
	if (nearestNode !== null) {
		const method = childOf(nearestNode, 'NearestMethod');
		const count = childOf(nearestNode, 'NearestCount');
		nearest = createNode(nearestNode, 'nearest', {
			method: method.children.length === 0 ? null : hasToken(method, 'APPROX_LA') ? 'approx' : 'exact',
			count: count.children.length === 0 ? null : numberLiteral(ctx, count, ctx.source.slice(count.start, count.end)),
			measure: hasToken(nearestNode, 'DISTANCE') ? 'distance' : 'similarity',
			expression: buildExpression(ctx, childOf(nearestNode, 'a_expr')),
		});
	}
	const usingNames = qualifier === null ? null : findChild(qualifier, 'name_list_opt_comma');
	return createNode(node, 'join', {
		isNatural: hasToken(node, 'NATURAL'),
		left,
		right,
		on: qualifier === null || usingNames !== null ? null : buildExpression(ctx, childOf(qualifier, 'a_expr')),
		using: usingNames === null ? [] : buildNames(ctx, usingNames),
		joinType,
		isAsof: hasToken(node, 'ASOF'),
		nearest,
		alias,
	});
}

/** `pivot_header`: one expression, or several in parentheses. */
function buildPivotHeader(ctx: BuildContext, node: CstNodes['pivot_header']): Expression[] {
	const list = findChild(node, 'c_expr_list_opt_comma');
	if (list === null) return [buildExpression(ctx, nodeAt(node, 0))];
	return childrenOfKind(childOf(list, 'c_expr_list'), 'c_expr').map((item) => buildExpression(ctx, item));
}

/** The values of `IN (targets)` or `IN name`. */
function pivotValues(
	ctx: BuildContext,
	node: CstNodes['single_pivot_value' | 'pivot_value'],
): Pick<PivotValue, 'values' | 'enumName'> {
	const targets = findChild(node, 'target_list_opt_comma');
	return {
		values: targets === null ? [] : buildTargetList(ctx, targets),
		enumName: targets === null ? wordOf(ctx, childOf(node, 'ColIdOrString')) : null,
	};
}

function buildPivot(ctx: BuildContext, node: CstNodes['table_ref']): Pivot {
	const group = childOf(node, 'opt_pivot_group_by');
	return createNode(node, 'pivot', {
		source: buildTableReference(ctx, childOf(node, 'table_ref')),
		aggregates: buildTargetList(ctx, childOf(node, 'target_list_opt_comma')),
		values: childrenOfKind(childOf(node, 'pivot_value_list'), 'pivot_value').map((item) =>
			createNode(item, 'pivotValue', {
				columns: buildPivotHeader(ctx, childOf(item, 'pivot_header')),
				...pivotValues(ctx, item),
				query: null,
			})
		),
		groupBy: group.children.length === 0 ? [] : buildNames(ctx, childOf(group, 'name_list_opt_comma')),
		alias: buildAlias(ctx, childOf(node, 'opt_alias_clause')),
	});
}

function unpivotNames(ctx: BuildContext, node: CstNodes['unpivot_header']): string[] {
	const list = findChild(node, 'name_list_opt_comma');
	return list === null ? [wordOf(ctx, childOf(node, 'ColIdOrString'))] : buildNames(ctx, list);
}

function buildUnpivot(ctx: BuildContext, node: CstNodes['table_ref']): Unpivot {
	const nulls = childOf(node, 'opt_include_nulls');
	return createNode(node, 'unpivot', {
		source: buildTableReference(ctx, childOf(node, 'table_ref')),
		isIncludeNulls: hasToken(nulls, 'INCLUDE_P'),
		valueColumns: unpivotNames(ctx, childOf(node, 'unpivot_header')),
		values: childrenOfKind(childOf(node, 'unpivot_value_list'), 'unpivot_value').map((item) =>
			createNode(item, 'unpivotValue', {
				names: unpivotNames(ctx, childOf(item, 'unpivot_header')),
				columns: buildTargetList(ctx, childOf(item, 'target_list_opt_comma')),
			})
		),
		alias: buildAlias(ctx, childOf(node, 'opt_alias_clause')),
	});
}

/** The PIVOT statement: `PIVOT source ON values USING aggregates GROUP BY names`. */
function buildPivotStatement(ctx: BuildContext, node: CstNodes['simple_select']): Pivot {
	const columns = findChild(node, 'pivot_column_list');
	const using = findChild(node, 'target_list_opt_comma');
	const group = findChild(node, 'name_list_opt_comma_opt_bracket');
	const entries = columns === null
		? []
		: childrenOfKind(childOf(columns, 'pivot_column_list_internal'), 'pivot_column_entry');
	return createNode(node, 'pivot', {
		source: buildTableReference(ctx, childOf(node, 'table_ref')),
		aggregates: using === null ? [] : buildTargetList(ctx, using),
		values: entries.map((entry) => {
			const single = findChild(entry, 'single_pivot_value');
			const query = findChild(entry, 'select_no_parens');
			const column = buildExpression(ctx, childOf(single ?? entry, 'b_expr'));
			if (single !== null) {
				return createNode(entry, 'pivotValue', { columns: [column], ...pivotValues(ctx, single), query: null });
			}
			return createNode(entry, 'pivotValue', {
				columns: [column],
				values: [],
				enumName: null,
				query: query === null ? null : buildSelectStatement(ctx, query),
			});
		}),
		groupBy: group === null ? [] : buildNames(ctx, group),
		alias: null,
	});
}

/** The UNPIVOT statement: `UNPIVOT source ON columns INTO NAME name VALUE values`. */
function buildUnpivotStatement(ctx: BuildContext, node: CstNodes['simple_select']): Unpivot {
	const name = findChild(node, 'name');
	const values = findChild(node, 'name_list_opt_comma_opt_bracket');
	const targets = childOf(node, 'target_list_opt_comma');
	const value: UnpivotValue = createNodeAt(
		node,
		targets.start,
		name === null ? targets.end : name.end,
		'unpivotValue',
		{ names: name === null ? [] : [wordOf(ctx, name)], columns: buildTargetList(ctx, targets) },
	);
	return createNode(node, 'unpivot', {
		source: buildTableReference(ctx, childOf(node, 'table_ref')),
		isIncludeNulls: false,
		valueColumns: values === null ? [] : buildNames(ctx, values),
		values: [value],
		alias: null,
	});
}

/** SHOW, DESCRIBE and SUMMARIZE: a select of `*` from a `showSource`, as DuckDB reads them. */
export function buildShow(ctx: BuildContext, node: CstNodes['VariableShowStmt']): Select {
	const text = productionOf(ctx, node);
	const command: ShowSource['command'] = hasToken(node, 'SUMMARIZE')
		? 'summarize'
		: hasToken(childOf(node, 'show_or_describe'), 'SHOW')
		? 'show'
		: 'describe';
	const query = findChild(node, 'SelectStmt');
	const name = findChild(node, 'qualified_name');
	const typeNode = findChild(node, 'VariableShowStmt_optional_WITH_TYPE_ExternalResourceType');
	let object: ShowSource['object'];
	if (query !== null) object = 'query';
	else if (text.includes('TABLES FROM')) object = 'tablesFrom';
	else if (name !== null) object = 'relation';
	else if (text.includes('TIME ZONE')) object = 'timeZone';
	else if (text.includes('ISOLATION')) object = 'transactionIsolationLevel';
	else if (text.includes('ALL EXTERNAL')) object = 'allExternalResources';
	else if (text.includes('RESOURCE TYPES_P')) object = 'externalResourceTypes';
	else if (text.includes('EXTERNAL RESOURCES')) object = 'externalResources';
	else if (text.includes('ALL')) object = hasToken(childOf(node, 'opt_tables'), 'TABLES') ? 'allTables' : 'all';
	else object = 'all';
	const typeValue = typeNode === null ? null : findChild(typeNode, 'ExternalResourceType');
	const dotted = typeValue === null ? null : findChild(typeValue, 'DottedName');
	const resourceType = typeValue === null
		? null
		: dotted !== null
		? ctx.source.slice(dotted.start, dotted.end)
		: wordOf(ctx, typeValue);
	const source = createNode(node, 'showSource', {
		command,
		object,
		name: name === null ? null : buildQualifiedName(ctx, name),
		query: query === null ? null : buildSelectStatement(ctx, query),
		resourceType,
	});
	return selectAllFrom(node, source);
}
