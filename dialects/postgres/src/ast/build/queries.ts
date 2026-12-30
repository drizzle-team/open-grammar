import {
	childOf,
	createImpliedNode,
	createNode,
	createNodeAt,
	findChild,
	findFilledChild,
	hasToken,
	isProduction,
	matchProduction,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { NodeOfProduction } from '../../../../../shared/ast/typed-cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, integerOf, nodeAt, wordOf } from '../cst.ts';
import type { AllColumns, BooleanLiteral, Expression, IntegerLiteral, NumericLiteral } from '../types/expressions.ts';
import type {
	Alias,
	CommonTableExpression,
	Cube,
	CycleClause,
	Distinct,
	EmptyGroupingSet,
	FromItem,
	FunctionColumn,
	FunctionSource,
	GroupingElement,
	GroupingSets,
	IntoClause,
	Join,
	JsonTable,
	JsonTableColumn,
	JsonTableExistsColumn,
	JsonTableNestedColumns,
	JsonTableValueColumn,
	LockingClause,
	LockingStrength,
	OrdinalityColumn,
	PreparableStatement,
	Relation,
	Rollup,
	RowsFrom,
	RowsFromItem,
	SearchClause,
	Select,
	SelectStatement,
	SelectTail,
	SetOperation,
	SubquerySource,
	TableSample,
	Target,
	Values,
	WithClause,
	XmlNamespace,
	XmlTable,
	XmlTableColumn,
} from '../types/queries.ts';
import { buildDelete, buildInsert, buildMerge, buildUpdate } from './dml.ts';
import { buildConstant, buildExpression, buildExpressionList, buildOptionalExpression } from './expressions.ts';
import {
	buildFunctionExpression,
	buildJsonBehaviorClause,
	buildJsonFormat,
	buildJsonInput,
	buildJsonOnError,
	buildJsonPassing,
	buildJsonQuotes,
	buildJsonWrapper,
	buildSortClause,
	buildWindowDefinition,
	buildXmlPassing,
} from './functions.ts';
import { buildNameList, buildOptionalNameList, buildQualifiedName, buildQualifiedNameList } from './names.ts';
import { buildTypeName } from './type-names.ts';

type SelectNode =
	CstNodes['SelectStmt' | 'select_with_parens' | 'select_clause' | 'select_no_parens' | 'simple_select'];

type SetOperationNode = NodeOfProduction<
	CstNodes['simple_select'],
	| 'select_clause UNION set_quantifier select_clause'
	| 'select_clause INTERSECT set_quantifier select_clause'
	| 'select_clause EXCEPT set_quantifier select_clause'
>;

type SelectBody =
	| Omit<Select, 'start' | 'end' | 'cst'>
	| Omit<Values, 'start' | 'end' | 'cst'>
	| Omit<SetOperation, 'start' | 'end' | 'cst'>;

const emptyTail: SelectTail = { with: null, orderBy: [], limit: null, offset: null, hasTies: false, locking: [] };

/** Builds SelectStmt, select_with_parens, select_no_parens, select_clause or simple_select. */
export function buildSelectStatement(ctx: BuildContext, node: SelectNode): SelectStatement {
	let current: SelectNode = node;
	// Parentheses around a select add nothing, so the walk goes to the select inside them.
	while (current.kind === 'SelectStmt' || current.kind === 'select_with_parens' || current.kind === 'select_clause') {
		current = current.kind === 'select_with_parens' ? nodeAt(current, 1) : nodeAt(current, 0);
	}
	if (current.kind === 'simple_select') return buildSimpleSelect(ctx, current);
	if (current.kind !== 'select_no_parens') throw unexpectedNode(current);
	const body = findChild(current, 'simple_select') ?? childOf(current, 'select_clause');
	if (body.kind === 'simple_select' && current.children.length === 1) return buildSimpleSelect(ctx, body);
	const inner = buildSelectStatement(ctx, body);
	const tail = buildTail(ctx, current);
	return createNode<SelectStatement>(current, { ...inner, ...mergeTail(inner, tail) } as SelectBody);
}

/** The clauses of the outer select win over the empty clauses of the inner select. */
function mergeTail(inner: SelectTail, outer: SelectTail): SelectTail {
	return {
		with: outer.with ?? inner.with,
		orderBy: outer.orderBy.length > 0 ? outer.orderBy : inner.orderBy,
		limit: outer.limit ?? inner.limit,
		offset: outer.offset ?? inner.offset,
		hasTies: outer.hasTies || inner.hasTies,
		locking: outer.locking.length > 0 ? outer.locking : inner.locking,
	};
}

function buildTail(ctx: BuildContext, node: CstNodes['select_no_parens']): SelectTail {
	const withClause = findChild(node, 'with_clause');
	const sort = findChild(node, 'sort_clause') ?? findFilledChild(node, 'opt_sort_clause');
	const locking = findChild(node, 'for_locking_clause') ?? findFilledChild(node, 'opt_for_locking_clause');
	const limit = findChild(node, 'select_limit') ?? findFilledChild(node, 'opt_select_limit');
	const limits = limit === null
		? { limit: null, offset: null, hasTies: false }
		: buildSelectLimit(ctx, limit.kind === 'select_limit' ? limit : nodeAt(limit, 0));
	return {
		with: withClause === null ? null : buildWithClause(ctx, withClause),
		orderBy: sort === null ? [] : buildSortClause(ctx, sort.kind === 'sort_clause' ? sort : nodeAt(sort, 0)),
		...limits,
		locking: locking === null
			? []
			: buildLockingClause(ctx, locking.kind === 'for_locking_clause' ? locking : nodeAt(locking, 0)),
	};
}

function buildSimpleSelect(ctx: BuildContext, node: CstNodes['simple_select']): SelectStatement {
	const { text: production, matched } = matchProduction(ctx, node);
	switch (production) {
		case 'values_clause':
			return buildValues(ctx, nodeAt(matched, 0));
		case 'TABLE relation_expr': {
			const relation = buildRelationExpression(ctx, childOf(matched, 'relation_expr'), null, null);
			const star = createImpliedNode<AllColumns>(matched.children[0], { kind: 'allColumns', qualifier: [] });
			const target = createImpliedNode<Target>(matched.children[0], { kind: 'target', expression: star, alias: null });
			return createNode<Select>(node, {
				kind: 'select',
				distinct: null,
				targets: [target],
				into: null,
				from: [relation],
				where: null,
				groupBy: [],
				isGroupByDistinct: false,
				having: null,
				windows: [],
				...emptyTail,
			});
		}
	}
	if (isSetOperation(node)) return buildSetOperationChain(ctx, node);
	const distinctClause = findChild(node, 'distinct_clause');
	const targets = findChild(node, 'target_list') ?? findFilledChild(node, 'opt_target_list');
	const into = findFilledChild(node, 'into_clause');
	const from = findFilledChild(node, 'from_clause');
	const group = findFilledChild(node, 'group_clause');
	const windows = findFilledChild(node, 'window_clause');
	return createNode<Select>(node, {
		kind: 'select',
		distinct: distinctClause === null ? null : buildDistinct(ctx, distinctClause),
		targets: targets === null
			? []
			: buildTargetList(ctx, targets.kind === 'target_list' ? targets : nodeAt(targets, 0)),
		into: into === null ? null : buildInto(ctx, into),
		from: from === null ? [] : buildFromList(ctx, childOf(from, 'from_list')),
		where: buildWhere(ctx, childOf(node, 'where_clause')),
		groupBy: group === null ? [] : buildGroupingElements(ctx, childOf(group, 'group_by_list')),
		isGroupByDistinct: group !== null && hasToken(childOf(group, 'set_quantifier'), 'DISTINCT'),
		having: buildOptionalExpression(ctx, findChild(childOf(node, 'having_clause'), 'a_expr')),
		windows: windows === null
			? []
			: childrenOfKind(childOf(windows, 'window_definition_list'), 'window_definition').map((item) =>
				buildWindowDefinition(ctx, item)
			),
		...emptyTail,
	});
}

function isSetOperation(node: SelectNode): node is SetOperationNode {
	return node.kind === 'simple_select' && node.children.length === 4 && hasToken(node, 'UNION', 'INTERSECT', 'EXCEPT');
}

/** Builds a chain of set operations. The parser nests a chain such as `a UNION b UNION c` on the left, so the walk is a loop. */
function buildSetOperationChain(ctx: BuildContext, node: CstNodes['simple_select']): SetOperation {
	const chain: SetOperationNode[] = [];
	let current: SelectNode = node;
	while (isSetOperation(current)) {
		chain.push(current);
		const left: CstNodes['select_clause'] = current.children[0];
		const inner: CstNodes['simple_select' | 'select_with_parens'] = left.children[0];
		current = left.children.length === 1 && isSetOperation(inner) ? inner : left;
	}
	let result = buildSelectStatement(ctx, current);
	for (let index = chain.length - 1; index >= 0; index--) {
		const link = chain[index];
		result = createNode<SetOperation>(link, {
			kind: 'setOperation',
			operator: hasToken(link, 'UNION') ? 'union' : hasToken(link, 'INTERSECT') ? 'intersect' : 'except',
			isAll: hasToken(childOf(link, 'set_quantifier'), 'ALL'),
			left: result,
			right: buildSelectStatement(ctx, link.children[3]),
			...emptyTail,
		});
	}
	return result as SetOperation;
}

/** Builds a distinct_clause. */
export function buildDistinct(ctx: BuildContext, node: CstNodes['distinct_clause']): Distinct {
	const list = findChild(node, 'expr_list');
	return createNode<Distinct>(node, { kind: 'distinct', on: list === null ? [] : buildExpressionList(ctx, list) });
}

/** Builds a where_clause or the WHERE part of where_or_current_clause. An empty clause gives null. */
export function buildWhere(
	ctx: BuildContext,
	node: CstNodes['where_clause' | 'where_or_current_clause'],
): Expression | null {
	return buildOptionalExpression(ctx, findChild(node, 'a_expr'));
}

function buildValues(ctx: BuildContext, node: CstNodes['values_clause']): Values {
	const rows = childrenOfKind(node, 'expr_list').map((list) => buildExpressionList(ctx, list));
	return createNode<Values>(node, { kind: 'values', rows, ...emptyTail });
}

/** Builds a target_list of a select or a RETURNING clause. */
export function buildTargetList(ctx: BuildContext, list: CstNodes['target_list']): Target[] {
	return childrenOfKind(list, 'target_el').map((item) => {
		const expression = findChild(item, 'a_expr');
		if (expression === null) {
			return createNode<Target>(item, {
				kind: 'target',
				expression: createNode<AllColumns>(item, { kind: 'allColumns', qualifier: [] }),
				alias: null,
			});
		}
		const label = findChild(item, 'ColLabel') ?? findChild(item, 'BareColLabel');
		return createNode<Target>(item, {
			kind: 'target',
			expression: buildExpression(ctx, expression),
			alias: label === null ? null : wordOf(ctx.source, label),
		});
	});
}

/** Builds an into_clause that has text. */
export function buildInto(ctx: BuildContext, node: CstNodes['into_clause']): IntoClause {
	const name = childOf(node, 'OptTempTableName');
	const persistence = hasToken(name, 'TEMPORARY', 'TEMP')
		? 'temporary'
		: hasToken(name, 'UNLOGGED')
		? 'unlogged'
		: 'permanent';
	return createNode<IntoClause>(node, {
		kind: 'into',
		table: buildQualifiedName(ctx, childOf(name, 'qualified_name')),
		persistence,
	});
}

/** Builds a with_clause. */
export function buildWithClause(ctx: BuildContext, node: CstNodes['with_clause']): WithClause {
	return createNode<WithClause>(node, {
		kind: 'with',
		isRecursive: hasToken(node, 'RECURSIVE'),
		queries: childrenOfKind(childOf(node, 'cte_list'), 'common_table_expr').map((item) =>
			buildCommonTableExpression(ctx, item)
		),
	});
}

/** Builds an opt_with_clause. */
export function buildOptionalWithClause(ctx: BuildContext, node: CstNodes['opt_with_clause']): WithClause | null {
	const clause = findChild(node, 'with_clause');
	return clause === null ? null : buildWithClause(ctx, clause);
}

/** Builds a common_table_expr. */
export function buildCommonTableExpression(
	ctx: BuildContext,
	node: CstNodes['common_table_expr'],
): CommonTableExpression {
	const materialized = childOf(node, 'opt_materialized');
	const search = findFilledChild(node, 'opt_search_clause');
	const cycle = findFilledChild(node, 'opt_cycle_clause');
	return createNode<CommonTableExpression>(node, {
		kind: 'commonTableExpression',
		name: wordOf(ctx.source, childOf(node, 'name')),
		columns: buildOptionalNameList(ctx, childOf(node, 'opt_name_list')),
		materialized: materialized.children.length === 0
			? null
			: hasToken(materialized, 'NOT')
			? 'notMaterialized'
			: 'materialized',
		query: buildPreparableStatement(ctx, childOf(node, 'PreparableStmt')),
		search: search === null ? null : buildSearchClause(ctx, search),
		cycle: cycle === null ? null : buildCycleClause(ctx, cycle),
	});
}

/** Builds a PreparableStmt: SELECT, INSERT, UPDATE, DELETE or MERGE. */
export function buildPreparableStatement(ctx: BuildContext, node: CstNodes['PreparableStmt']): PreparableStatement {
	const statement = node.kind === 'PreparableStmt' ? nodeAt(node, 0) : node;
	switch (statement.kind) {
		case 'SelectStmt':
			return buildSelectStatement(ctx, statement);
		case 'InsertStmt':
			return buildInsert(ctx, statement);
		case 'UpdateStmt':
			return buildUpdate(ctx, statement);
		case 'DeleteStmt':
			return buildDelete(ctx, statement);
		case 'MergeStmt':
			return buildMerge(ctx, statement);
	}
	throw unexpectedNode(statement);
}

/** Builds an opt_search_clause that has text. */
export function buildSearchClause(ctx: BuildContext, node: CstNodes['opt_search_clause']): SearchClause {
	return createNode<SearchClause>(node, {
		kind: 'searchClause',
		isBreadthFirst: hasToken(node, 'BREADTH'),
		columns: buildNameList(ctx, childOf(node, 'columnList')),
		sequenceColumn: wordOf(ctx.source, childOf(node, 'ColId')),
	});
}

/** Builds an opt_cycle_clause that has text. */
export function buildCycleClause(ctx: BuildContext, node: CstNodes['opt_cycle_clause']): CycleClause {
	const [markColumn, pathColumn] = childrenOfKind(node, 'ColId').map((item) => wordOf(ctx.source, item));
	const values = childrenOfKind(node, 'AexprConst');
	const implied = (value: boolean): BooleanLiteral =>
		createImpliedNode<BooleanLiteral>(node, { kind: 'booleanLiteral', value });
	return createNode<CycleClause>(node, {
		kind: 'cycleClause',
		columns: buildNameList(ctx, childOf(node, 'columnList')),
		markColumn,
		markValue: values.length > 0 ? buildConstant(ctx, values[0]) : implied(true),
		markDefault: values.length > 0 ? buildConstant(ctx, values[1]) : implied(false),
		pathColumn,
	});
}

/** Builds select_limit: LIMIT, OFFSET and FETCH in one form. */
function buildSelectLimit(
	ctx: BuildContext,
	node: CstNodes['select_limit'],
): Pick<SelectTail, 'limit' | 'offset' | 'hasTies'> {
	const limitClause = findChild(node, 'limit_clause');
	const offsetClause = findChild(node, 'offset_clause');
	let limit: Expression | null = null;
	let hasTies = false;
	if (limitClause !== null) {
		const { text, matched } = matchProduction(ctx, limitClause);
		if (text === 'LIMIT select_limit_value') {
			const value = matched.children[1];
			limit = hasToken(value, 'ALL') ? null : buildExpression(ctx, value);
		} else if (text.startsWith('FETCH')) {
			const count = findChild(limitClause, 'select_fetch_first_value');
			limit = count === null
				? createImpliedNode<IntegerLiteral>(childOf(limitClause, 'first_or_next'), { kind: 'integerLiteral', value: 1 })
				: buildFetchValue(ctx, count);
			hasTies = hasToken(limitClause, 'TIES');
		} else {
			throw unexpectedNode(limitClause);
		}
	}
	let offset: Expression | null = null;
	if (offsetClause !== null) {
		const value = findChild(offsetClause, 'select_offset_value') ?? childOf(offsetClause, 'select_fetch_first_value');
		offset = value.kind === 'select_offset_value' ? buildExpression(ctx, value) : buildFetchValue(ctx, value);
	}
	return { limit, offset, hasTies };
}

/** Builds select_fetch_first_value: `c_expr`, `+ constant` or `- constant`. */
function buildFetchValue(ctx: BuildContext, node: CstNodes['select_fetch_first_value']): Expression {
	const expression = findChild(node, 'c_expr');
	if (expression !== null) return buildExpression(ctx, expression);
	const constant = childOf(node, 'I_or_F_const');
	const inner = constant.children[0];
	const isNegative = hasToken(node, '-');
	if (inner.type === 'node') {
		const value = integerOf(ctx.source, inner);
		return createNode<IntegerLiteral>(isNegative ? node : constant, {
			kind: 'integerLiteral',
			value: isNegative ? -value : value,
		});
	}
	const text = ctx.source.slice(inner.start, inner.end).replaceAll('_', '');
	return createNode<NumericLiteral>(isNegative ? node : constant, {
		kind: 'numericLiteral',
		value: isNegative ? `-${text}` : text,
	});
}

/** Builds a for_locking_strength. */
export function buildLockingStrength(node: CstNodes['for_locking_strength']): LockingStrength {
	if (hasToken(node, 'NO')) return 'noKeyUpdate';
	if (hasToken(node, 'KEY')) return 'keyShare';
	return hasToken(node, 'UPDATE') ? 'update' : 'share';
}

/** Builds a for_locking_clause. */
export function buildLockingClause(ctx: BuildContext, node: CstNodes['for_locking_clause']): LockingClause[] {
	const items = findChild(node, 'for_locking_items');
	if (items === null) return [];
	return childrenOfKind(items, 'for_locking_item').map((item) => {
		const tables = findChild(childOf(item, 'locked_rels_list'), 'qualified_name_list');
		const wait = childOf(item, 'opt_nowait_or_skip');
		return createNode<LockingClause>(item, {
			kind: 'lockingClause',
			strength: buildLockingStrength(childOf(item, 'for_locking_strength')),
			tables: tables === null ? [] : buildQualifiedNameList(ctx, tables),
			waitPolicy: hasToken(wait, 'NOWAIT') ? 'noWait' : hasToken(wait, 'SKIP') ? 'skipLocked' : 'wait',
		});
	});
}

/** Builds the items of a group_by_list. */
export function buildGroupingElements(ctx: BuildContext, list: CstNodes['group_by_list']): GroupingElement[] {
	return childrenOfKind(list, 'group_by_item').map((item) => {
		const child = nodeAt(item, 0);
		switch (child.kind) {
			case 'a_expr':
				return buildExpression(ctx, child);
			case 'empty_grouping_set':
				return createNode<EmptyGroupingSet>(child, { kind: 'emptyGroupingSet' });
			case 'rollup_clause':
				return createNode<Rollup>(child, {
					kind: 'rollup',
					items: buildExpressionList(ctx, childOf(child, 'expr_list')),
				});
			case 'cube_clause':
				return createNode<Cube>(child, { kind: 'cube', items: buildExpressionList(ctx, childOf(child, 'expr_list')) });
			case 'grouping_sets_clause':
				return createNode<GroupingSets>(child, {
					kind: 'groupingSets',
					items: buildGroupingElements(ctx, childOf(child, 'group_by_list')),
				});
		}
		throw unexpectedNode(child);
	});
}

/** Builds the items of a from_list. */
export function buildFromList(ctx: BuildContext, list: CstNodes['from_list']): FromItem[] {
	return childrenOfKind(list, 'table_ref').map((item) => buildTableReference(ctx, item));
}

/** Builds an alias_clause, opt_alias_clause or opt_alias_clause_for_join_using. An empty node gives null. */
export function buildAlias(
	ctx: BuildContext,
	node: CstNodes['opt_alias_clause' | 'alias_clause'] | null,
): Alias | null {
	if (node === null || node.children.length === 0) return null;
	const clause = node.kind === 'opt_alias_clause' ? nodeAt(node, 0) : node;
	const names = findChild(clause, 'name_list');
	return createNode<Alias>(clause, {
		kind: 'alias',
		name: wordOf(ctx.source, childOf(clause, 'ColId')),
		columns: names === null ? [] : buildNameList(ctx, names),
	});
}

/** Builds a table_ref. */
export function buildTableReference(ctx: BuildContext, node: CstNodes['table_ref']): FromItem {
	if (isProduction(ctx, node, '( joined_table ) alias_clause')) {
		return buildJoin(ctx, node.children[1], buildAlias(ctx, node.children[3]), node);
	}
	const isLateral = hasToken(node, 'LATERAL_P');
	const first = nodeAt(node, isLateral ? 1 : 0);
	switch (first.kind) {
		case 'relation_expr':
			return buildRelationExpression(
				ctx,
				first,
				findChild(node, 'opt_alias_clause'),
				findChild(node, 'tablesample_clause'),
				node,
			);
		case 'func_table':
			return buildFunctionTable(ctx, node, first, isLateral);
		case 'xmltable':
			return buildXmlTable(ctx, node, first, isLateral);
		case 'json_table':
			return buildJsonTable(ctx, node, first, isLateral);
		case 'select_with_parens':
			return createNode<SubquerySource>(node, {
				kind: 'subquerySource',
				query: buildSelectStatement(ctx, first),
				isLateral,
				alias: buildAlias(ctx, findChild(node, 'opt_alias_clause')),
			});
		case 'joined_table':
			return buildJoin(ctx, first, null, node);
	}
	throw unexpectedNode(node);
}

/** Builds a relation_expr or relation_expr_opt_alias, with the alias and TABLESAMPLE of the table_ref. */
export function buildRelationExpression(
	ctx: BuildContext,
	node: CstNodes['relation_expr' | 'relation_expr_opt_alias'],
	aliasNode: CstNodes['opt_alias_clause'] | null,
	sampleNode: CstNodes['tablesample_clause'] | null,
	cst: CstNodes['table_ref' | 'relation_expr' | 'relation_expr_opt_alias'] = node,
): Relation {
	let expression = node;
	let alias: Alias | null = buildAlias(ctx, aliasNode);
	if (node.kind === 'relation_expr_opt_alias') {
		expression = childOf(node, 'relation_expr');
		const name = findChild(node, 'ColId');
		if (name !== null) {
			alias = createNodeAt<Alias>(node, node.children[1]!.start, node.end, {
				kind: 'alias',
				name: wordOf(ctx.source, name),
				columns: [],
			});
		}
	}
	const extended = findChild(expression, 'extended_relation_expr');
	const holder = extended ?? expression;
	return createNode<Relation>(cst, {
		kind: 'relation',
		name: buildQualifiedName(ctx, childOf(holder, 'qualified_name')),
		isOnly: extended !== null && hasToken(extended, 'ONLY'),
		alias,
		tableSample: sampleNode === null ? null : buildTableSample(ctx, sampleNode),
	});
}

/** Builds a tablesample_clause. */
export function buildTableSample(ctx: BuildContext, node: CstNodes['tablesample_clause']): TableSample {
	const repeatable = childOf(node, 'opt_repeatable_clause');
	return createNode<TableSample>(node, {
		kind: 'tableSample',
		method: buildQualifiedName(ctx, childOf(node, 'func_name')),
		arguments: buildExpressionList(ctx, childOf(node, 'expr_list')),
		repeatable: buildOptionalExpression(ctx, findChild(repeatable, 'a_expr')),
	});
}

/** Builds a TableFuncElementList. */
export function buildFunctionColumns(
	ctx: BuildContext,
	list: CstNodes['TableFuncElementList' | 'alter_type_cmd'] | null,
): FunctionColumn[] {
	if (list === null) return [];
	return childrenOfKind(list, 'TableFuncElement').map((item) => {
		const collation = findFilledChild(item, 'opt_collate_clause');
		return createNode<FunctionColumn>(item, {
			kind: 'functionColumn',
			name: wordOf(ctx.source, childOf(item, 'ColId')),
			type: buildTypeName(ctx, childOf(item, 'Typename')),
			collation: collation === null ? null : buildQualifiedName(ctx, childOf(collation, 'any_name')),
		});
	});
}

function buildFunctionTable(
	ctx: BuildContext,
	node: CstNodes['table_ref'],
	table: CstNodes['func_table'],
	isLateral: boolean,
): FunctionSource | RowsFrom {
	const hasOrdinality = findFilledChild(table, 'opt_ordinality') !== null;
	const aliasClause = childOf(node, 'func_alias_clause');
	const innerAlias = findChild(aliasClause, 'alias_clause');
	const aliasName = findChild(aliasClause, 'ColId');
	const alias = innerAlias !== null
		? buildAlias(ctx, innerAlias)
		: aliasName !== null
		? createNodeAt<Alias>(aliasClause, aliasClause.start, aliasName.end, {
			kind: 'alias',
			name: wordOf(ctx.source, aliasName),
			columns: [],
		})
		: null;
	const columnDefinitions = buildFunctionColumns(ctx, findChild(aliasClause, 'TableFuncElementList'));
	const rowsFrom = findChild(table, 'rowsfrom_list');
	if (rowsFrom === null) {
		return createNode<FunctionSource>(node, {
			kind: 'functionSource',
			function: buildFunctionExpression(ctx, childOf(table, 'func_expr_windowless')),
			hasOrdinality,
			isLateral,
			alias,
			columnDefinitions,
		});
	}
	return createNode<RowsFrom>(node, {
		kind: 'rowsFrom',
		functions: childrenOfKind(rowsFrom, 'rowsfrom_item').map((item) => buildRowsFromItem(ctx, item)),
		hasOrdinality,
		isLateral,
		alias,
		columnDefinitions,
	});
}

/** Builds a rowsfrom_item. */
export function buildRowsFromItem(ctx: BuildContext, node: CstNodes['rowsfrom_item']): RowsFromItem {
	return createNode<RowsFromItem>(node, {
		kind: 'rowsFromItem',
		function: buildFunctionExpression(ctx, childOf(node, 'func_expr_windowless')),
		columnDefinitions: buildFunctionColumns(ctx, findChild(childOf(node, 'opt_col_def_list'), 'TableFuncElementList')),
	});
}

/** Builds an xml_namespace_el. */
export function buildXmlNamespace(ctx: BuildContext, node: CstNodes['xml_namespace_el']): XmlNamespace {
	const label = findChild(node, 'ColLabel');
	return createNode<XmlNamespace>(node, {
		kind: 'xmlNamespace',
		name: label === null ? null : wordOf(ctx.source, label),
		uri: buildExpression(ctx, childOf(node, 'b_expr')),
	});
}

function buildXmlTable(
	ctx: BuildContext,
	node: CstNodes['table_ref'],
	table: CstNodes['xmltable'],
	isLateral: boolean,
): XmlTable {
	const namespaces = findChild(table, 'xml_namespace_list');
	return createNode<XmlTable>(node, {
		kind: 'xmlTable',
		namespaces: namespaces === null
			? []
			: childrenOfKind(namespaces, 'xml_namespace_el').map((item) => buildXmlNamespace(ctx, item)),
		rowExpression: buildExpression(ctx, childOf(table, 'c_expr')),
		document: buildXmlPassing(ctx, childOf(table, 'xmlexists_argument')),
		columns: childrenOfKind(childOf(table, 'xmltable_column_list'), 'xmltable_column_el').map((item) =>
			buildXmlTableColumn(ctx, item)
		),
		isLateral,
		alias: buildAlias(ctx, findChild(node, 'opt_alias_clause')),
	});
}

/** Builds an xmltable_column_el. */
export function buildXmlTableColumn(
	ctx: BuildContext,
	node: CstNodes['xmltable_column_el'],
): XmlTableColumn | OrdinalityColumn {
	const name = wordOf(ctx.source, childOf(node, 'ColId'));
	if (hasToken(node, 'ORDINALITY')) return createNode<OrdinalityColumn>(node, { kind: 'ordinalityColumn', name });
	let path: Expression | null = null;
	let defaultValue: Expression | null = null;
	let isNotNull = false;
	const options = findChild(node, 'xmltable_column_option_list');
	for (const option of options === null ? [] : childrenOfKind(options, 'xmltable_column_option_el')) {
		const value = findChild(option, 'b_expr');
		const first = option.children[0];
		const optionName = first.type === 'token' && first.kind === 'IDENT' ? wordOf(ctx.source, first) : first.kind;
		if (optionName === 'NOT') isNotNull = true;
		else if (optionName === 'NULL_P') isNotNull = false;
		else if (optionName === 'DEFAULT' || optionName === 'default') defaultValue = buildOptionalExpression(ctx, value);
		else if (optionName === 'PATH' || optionName === 'path') path = buildOptionalExpression(ctx, value);
		else throw unexpectedNode(option);
	}
	return createNode<XmlTableColumn>(node, {
		kind: 'xmlTableColumn',
		name,
		type: buildTypeName(ctx, childOf(node, 'Typename')),
		path,
		defaultValue,
		isNotNull,
	});
}

function buildJsonTable(
	ctx: BuildContext,
	node: CstNodes['table_ref'],
	table: CstNodes['json_table'],
	isLateral: boolean,
): JsonTable {
	const pathName = findChild(childOf(table, 'json_table_path_name_opt'), 'name');
	return createNode<JsonTable>(node, {
		kind: 'jsonTable',
		context: buildJsonInput(ctx, childOf(table, 'json_value_expr')),
		path: buildExpression(ctx, childOf(table, 'a_expr')),
		pathName: pathName === null ? null : wordOf(ctx.source, pathName),
		passing: buildJsonPassing(ctx, childOf(table, 'json_passing_clause_opt')),
		columns: buildJsonTableColumns(ctx, childOf(table, 'json_table_column_definition_list')),
		onError: buildJsonOnError(ctx, childOf(table, 'json_on_error_clause_opt')),
		isLateral,
		alias: buildAlias(ctx, findChild(node, 'opt_alias_clause')),
	});
}

/** Builds the columns of a json_table_column_definition_list. */
export function buildJsonTableColumns(
	ctx: BuildContext,
	list: CstNodes['json_table_column_definition_list'],
): JsonTableColumn[] {
	return childrenOfKind(list, 'json_table_column_definition').map((item) => {
		if (hasToken(item, 'NESTED')) {
			const pathName = findChild(item, 'name');
			return createNode<JsonTableNestedColumns>(item, {
				kind: 'jsonTableNestedColumns',
				path: wordOf(ctx.source, childOf(item, 'Sconst')),
				pathName: pathName === null ? null : wordOf(ctx.source, pathName),
				columns: buildJsonTableColumns(ctx, childOf(item, 'json_table_column_definition_list')),
			});
		}
		const name = wordOf(ctx.source, childOf(item, 'ColId'));
		if (hasToken(item, 'ORDINALITY')) return createNode<OrdinalityColumn>(item, { kind: 'ordinalityColumn', name });
		const pathClause = findChild(childOf(item, 'json_table_column_path_clause_opt'), 'Sconst');
		const path = pathClause === null ? null : wordOf(ctx.source, pathClause);
		const type = buildTypeName(ctx, childOf(item, 'Typename'));
		if (hasToken(item, 'EXISTS')) {
			return createNode<JsonTableExistsColumn>(item, {
				kind: 'jsonTableExistsColumn',
				name,
				type,
				path,
				onError: buildJsonOnError(ctx, childOf(item, 'json_on_error_clause_opt')),
			});
		}
		const format = findChild(item, 'json_format_clause');
		const behaviors = buildJsonBehaviorClause(ctx, childOf(item, 'json_behavior_clause_opt'));
		return createNode<JsonTableValueColumn>(item, {
			kind: 'jsonTableValueColumn',
			name,
			type,
			format: format === null ? null : buildJsonFormat(ctx, format),
			path,
			wrapper: buildJsonWrapper(childOf(item, 'json_wrapper_behavior')),
			quotes: buildJsonQuotes(childOf(item, 'json_quotes_clause_opt')),
			onEmpty: behaviors.onEmpty,
			onError: behaviors.onError,
		});
	});
}

/** A joined_table without parentheses around it. */
type JoinNode = Exclude<CstNodes['joined_table'], NodeOfProduction<CstNodes['joined_table'], '( joined_table )'>>;

interface JoinLink {
	readonly node: JoinNode;
	readonly alias: Alias | null;
	readonly cst: CstNodes['table_ref'];
}

/** The joined_table inside the parentheses around it, which add nothing. */
function unwrapJoin(ctx: BuildContext, node: CstNodes['joined_table']): JoinNode {
	let current: CstNodes['joined_table'] = node;
	while (isProduction(ctx, current, '( joined_table )')) current = current.children[1];
	return current;
}

/**
 * Builds a joined_table. Parentheses around it are dropped.
 * The parser nests a chain such as `a JOIN b ON ... JOIN c ON ...` on the left, so the walk is a loop.
 */
function buildJoin(
	ctx: BuildContext,
	node: CstNodes['joined_table'],
	alias: Alias | null,
	cst: CstNodes['table_ref'],
): Join {
	const chain: JoinLink[] = [{ node: unwrapJoin(ctx, node), alias, cst }];
	for (;;) {
		const { text, matched } = matchProduction(ctx, chain[chain.length - 1].node.children[0]);
		if (text === 'joined_table') chain.push({ node: unwrapJoin(ctx, matched.children[0]), alias: null, cst: matched });
		else if (text === '( joined_table ) alias_clause') {
			chain.push({
				node: unwrapJoin(ctx, matched.children[1]),
				alias: buildAlias(ctx, matched.children[3]),
				cst: matched,
			});
		} else break;
	}
	let result: FromItem = buildTableReference(ctx, chain[chain.length - 1].node.children[0]);
	for (let index = chain.length - 1; index >= 0; index--) result = buildJoinLink(ctx, chain[index], result);
	return result as Join;
}

function buildJoinLink(ctx: BuildContext, link: JoinLink, left: FromItem): Join {
	const current = link.node;
	const right = buildTableReference(ctx, childrenOfKind(current, 'table_ref')[1]);
	const joinType = findChild(current, 'join_type');
	const qualifier = findChild(current, 'join_qual');
	const using = qualifier === null ? null : findChild(qualifier, 'name_list');
	const usingAliasClause = qualifier === null ? null : findChild(qualifier, 'opt_alias_clause_for_join_using');
	const usingAlias = usingAliasClause === null ? null : findChild(usingAliasClause, 'ColId');
	let type: Join['joinType'] = 'inner';
	if (hasToken(current, 'CROSS')) type = 'cross';
	else if (joinType !== null) {
		type = hasToken(joinType, 'LEFT')
			? 'left'
			: hasToken(joinType, 'RIGHT')
			? 'right'
			: hasToken(joinType, 'FULL')
			? 'full'
			: 'inner';
	}
	return createNode<Join>(link.cst, {
		kind: 'join',
		joinType: type,
		isNatural: hasToken(current, 'NATURAL'),
		left,
		right,
		on: qualifier === null || using !== null ? null : buildExpression(ctx, childOf(qualifier, 'a_expr')),
		using: using === null ? [] : buildNameList(ctx, using),
		usingAlias: usingAlias === null ? null : wordOf(ctx.source, usingAlias),
		alias: link.alias,
	});
}
