import type { CstNode } from '../../../../../shared/parser/types.ts';
import type { QualifiedName } from '../../../../../shared/ast/node.ts';
import { childOf, childrenOfKind, createImpliedNode, createNode, createNodeAt, findChild, findFilledChild, hasToken, isFilled, nodeAt, productionOf, unexpectedNode, wordOf, type BuildContext } from '../cst.ts';
import type { AllColumns, Expression, FrameBound, FunctionArgument, FunctionCall, SortItem, WindowFrame, WindowSpecification } from '../types/expressions.ts';
import { buildExpression, buildExpressionList, buildFunctionName, buildString, methodTargetOf } from './expressions.ts';
import { buildQualifiedName } from './names.ts';
import { buildType } from './types.ts';

type CallFields = Omit<FunctionCall, 'kind' | 'start' | 'end' | 'cst'>;

/** `func_arg_expr`: an expression, or `name := value` and `name => value`. */
export function buildFunctionArgument(ctx: BuildContext, node: CstNode): FunctionArgument {
	const name = findChild(node, 'param_name');
	if (name === null) return buildExpression(ctx, nodeAt(node, 0));
	return createNode(node, 'namedArgument', { name: wordOf(ctx, name), value: buildExpression(ctx, childOf(node, 'a_expr')) });
}

export function buildFunctionArguments(ctx: BuildContext, list: CstNode): FunctionArgument[] {
	return childrenOfKind(list, 'func_arg_expr').map((item) => buildFunctionArgument(ctx, item));
}

function isPlainStar(argument: FunctionArgument): argument is AllColumns {
	return argument.kind === 'allColumns' && argument.qualifier.length === 0 && argument.exclude.length === 0 && argument.replace.length === 0 && argument.rename.length === 0;
}

/**
 * The fields of a call from the parts in its parentheses, as `func_application` and `opt_func_arguments` have them.
 * `leading` holds the arguments before the written ones, such as the expression of a method call.
 */
export function callOf(ctx: BuildContext, node: CstNode, name: QualifiedName, leading: readonly Expression[]): CallFields {
	const list = findChild(node, 'func_arg_list');
	const written = list === null ? [] : buildFunctionArguments(ctx, list);
	const variadic = findChild(node, 'func_arg_expr');
	const sort = findFilledChild(node, 'opt_sort_clause') ?? findChild(node, 'sort_clause');
	const ignore = findFilledChild(node, 'opt_ignore_nulls');
	const hasStar = leading.length === 0 && written.length === 1 && isPlainStar(written[0]);
	return {
		name,
		arguments: hasStar ? [] : [...leading, ...written],
		hasStar,
		isDistinct: hasToken(node, 'DISTINCT'),
		orderBy: sort === null ? [] : buildSortClause(ctx, sort.kind === 'sort_clause' ? sort : nodeAt(sort, 0)),
		over: null,
		filter: null,
		withinGroup: [],
		nullTreatment: ignore === null ? null : hasToken(ignore, 'IGNORE_P') ? 'ignoreNulls' : 'respectNulls',
		isExportState: false,
		variadic: variadic === null ? null : buildFunctionArgument(ctx, variadic),
	};
}

/** `func_application`: the name and the arguments. A name with a subscript before its last part is a method call. */
function buildApplication(ctx: BuildContext, node: CstNode): CallFields {
	const name = childOf(node, 'func_name');
	const method = methodTargetOf(ctx, name);
	if (method !== null) return callOf(ctx, node, [method.name], [method.target]);
	return callOf(ctx, node, buildFunctionName(ctx, name), []);
}

/** `func_expr` and `func_expr_windowless`. */
export function buildFunctionCall(ctx: BuildContext, node: CstNode): Expression {
	const common = findChild(node, 'func_expr_common_subexpr');
	if (common !== null) return buildFunctionCommon(ctx, common);
	const fields = buildApplication(ctx, childOf(node, 'func_application'));
	if (node.kind === 'func_expr_windowless') return createNode(node, 'functionCall', { ...fields });
	const within = childOf(node, 'within_group_clause');
	const filter = childOf(node, 'filter_clause');
	const over = childOf(node, 'over_clause');
	const filterExpression = findChild(filter, 'a_expr');
	return createNode(node, 'functionCall', {
		...fields,
		withinGroup: isFilled(within) ? buildSortClause(ctx, childOf(within, 'sort_clause')) : [],
		filter: filterExpression === null ? null : buildExpression(ctx, filterExpression),
		isExportState: isFilled(childOf(node, 'export_clause')),
		over: buildOver(ctx, over),
	});
}

function buildOver(ctx: BuildContext, node: CstNode): FunctionCall['over'] {
	if (node.children.length === 0) return null;
	const specification = findChild(node, 'window_specification');
	if (specification !== null) return buildWindowSpecification(ctx, specification);
	return createNode(node, 'windowReference', { name: wordOf(ctx, childOf(node, 'ColId')) });
}

/** A call that the SQL implies, such as `date_part` for EXTRACT, without the parts that only a written call has. */
function impliedCall(node: CstNode, name: string, argumentsList: readonly FunctionArgument[]): FunctionCall {
	return createNode(node, 'functionCall', {
		name: [name],
		arguments: argumentsList,
		hasStar: false,
		isDistinct: false,
		orderBy: [],
		over: null,
		filter: null,
		withinGroup: [],
		nullTreatment: null,
		isExportState: false,
		variadic: null,
	});
}

/** `substr_list`: the string and the FROM and FOR parts in the order of the call `substring(a, from, for)`. */
function substringArguments(ctx: BuildContext, node: CstNode): Expression[] {
	if (node.children.length === 0) return [];
	if (productionOf(ctx, node) === 'expr_list') return buildExpressionList(ctx, nodeAt(node, 0));
	const from = findChild(node, 'substr_from');
	const length = findChild(node, 'substr_for');
	const result = [buildExpression(ctx, nodeAt(node, 0))];
	if (from !== null) result.push(buildExpression(ctx, nodeAt(from, 1)));
	else if (length !== null) result.push(createImpliedNode(nodeAt(node, 0), 'integerLiteral', { value: 1 }));
	if (length !== null) result.push(buildExpression(ctx, nodeAt(length, 1)));
	return result;
}

/** `func_expr_common_subexpr`: the special forms of the SQL standard. */
export function buildFunctionCommon(ctx: BuildContext, node: CstNode): Expression {
	const text = productionOf(ctx, node);
	const expression = (index: number): Expression => buildExpression(ctx, nodeAt(node, index));
	switch (text) {
		case 'COLLATION FOR ( a_expr )':
			return createNode(node, 'collationFor', { expression: expression(3) });
		case 'CAST ( a_expr AS Typename )':
		case 'TRY_CAST ( a_expr AS Typename )':
			return createNode(node, 'cast', { expression: expression(2), type: buildType(ctx, childOf(node, 'Typename')), isTry: text.startsWith('TRY_CAST') });
		case 'TREAT ( a_expr AS Typename )':
			return createNode(node, 'treat', { expression: expression(2), type: buildType(ctx, childOf(node, 'Typename')) });
		case 'EXTRACT ( extract_list )': {
			const list = childOf(node, 'extract_list');
			if (list.children.length === 0) return impliedCall(node, 'date_part', []);
			const field = childOf(list, 'extract_arg');
			const fieldValue = field.children[0].type === 'node' && field.children[0].kind === 'Sconst' ? buildString(ctx, nodeAt(field, 0)) : createNode(field, 'stringLiteral', { value: wordOf(ctx, field).toLowerCase() });
			return impliedCall(node, 'date_part', [fieldValue, buildExpression(ctx, childOf(list, 'a_expr'))]);
		}
		case 'OVERLAY ( overlay_list )': {
			const list = childOf(node, 'overlay_list');
			const parts = [buildExpression(ctx, nodeAt(list, 0)), buildExpression(ctx, nodeAt(childOf(list, 'overlay_placing'), 1)), buildExpression(ctx, nodeAt(childOf(list, 'substr_from'), 1))];
			const length = findChild(list, 'substr_for');
			if (length !== null) parts.push(buildExpression(ctx, nodeAt(length, 1)));
			return impliedCall(node, 'overlay', parts);
		}
		case 'OVERLAY ( expr_list )':
			return impliedCall(node, 'overlay', buildExpressionList(ctx, childOf(node, 'expr_list')));
		case 'POSITION ( position_list )': {
			const list = childOf(node, 'position_list');
			return impliedCall(node, 'position', list.children.length === 0 ? [] : [buildExpression(ctx, nodeAt(list, 2)), buildExpression(ctx, nodeAt(list, 0))]);
		}
		case 'SUBSTRING ( substr_list )':
			return impliedCall(node, 'substring', substringArguments(ctx, childOf(node, 'substr_list')));
		case 'TRIM ( BOTH trim_list )':
		case 'TRIM ( LEADING trim_list )':
		case 'TRIM ( TRAILING trim_list )':
		case 'TRIM ( trim_list )': {
			const name = hasToken(node, 'LEADING') ? 'ltrim' : hasToken(node, 'TRAILING') ? 'rtrim' : 'trim';
			const list = childOf(node, 'trim_list');
			const values = buildExpressionList(ctx, childOf(list, 'expr_list_opt_comma'));
			const characters = findChild(list, 'a_expr');
			return impliedCall(node, name, characters === null ? values : [...values, buildExpression(ctx, characters)]);
		}
		case 'NULLIF ( a_expr , a_expr )':
			return impliedCall(node, 'nullif', [expression(2), expression(4)]);
		case 'COALESCE ( expr_list_opt_comma )':
			return createNode(node, 'coalesce', { arguments: buildExpressionList(ctx, childOf(node, 'expr_list_opt_comma')) });
		default:
			throw unexpectedNode(node);
	}
}

/** `sortby`. A missing direction and NULLS order are null, because settings of DuckDB decide them. */
function buildSortItem(ctx: BuildContext, node: CstNode): SortItem {
	const direction = findChild(node, 'opt_asc_desc');
	const nulls = childOf(node, 'opt_nulls_order');
	const operator = findChild(node, 'qual_all_Op');
	return createNode(node, 'sortItem', {
		expression: buildExpression(ctx, nodeAt(node, 0)),
		direction: direction === null || direction.children.length === 0 ? null : hasToken(direction, 'DESC_P') ? 'desc' : 'asc',
		nulls: nulls.children.length === 0 ? null : hasToken(nulls, 'FIRST_P') ? 'first' : 'last',
		usingOperator: operator === null ? null : operatorName(ctx, operator),
	});
}

function operatorName(ctx: BuildContext, node: CstNode): QualifiedName {
	const any = findChild(node, 'any_operator');
	if (any !== null) return buildQualifiedName(ctx, any);
	return [ctx.source.slice(node.start, node.end)];
}

/** `sort_clause`. `ORDER BY ALL` orders by `COLUMNS(*)`, as DuckDB reads it. */
export function buildSortClause(ctx: BuildContext, node: CstNode): SortItem[] {
	const list = findChild(node, 'sortby_list');
	if (list !== null) return buildSortList(ctx, list);
	const all = node.children[2];
	const star = createNodeAt(node, all.start, all.end, 'allColumns', { qualifier: [], exclude: [], replace: [], rename: [] });
	const direction = childOf(node, 'opt_asc_desc');
	const nulls = childOf(node, 'opt_nulls_order');
	return [
		createNodeAt(node, all.start, node.end, 'sortItem', {
			expression: createNodeAt(node, all.start, all.end, 'columns', { expression: star }),
			direction: direction.children.length === 0 ? null : hasToken(direction, 'DESC_P') ? 'desc' : 'asc',
			nulls: nulls.children.length === 0 ? null : hasToken(nulls, 'FIRST_P') ? 'first' : 'last',
			usingOperator: null,
		}),
	];
}

/** `sortby_list`. */
export function buildSortList(ctx: BuildContext, list: CstNode): SortItem[] {
	return childrenOfKind(list, 'sortby').map((item) => buildSortItem(ctx, item));
}

/** `opt_sort_clause`. */
export function buildOptionalSortClause(ctx: BuildContext, node: CstNode | null): SortItem[] {
	return node === null || node.children.length === 0 ? [] : buildSortClause(ctx, nodeAt(node, 0));
}

function buildFrameBound(ctx: BuildContext, node: CstNode): FrameBound {
	const text = productionOf(ctx, node);
	const boundType = text === 'UNBOUNDED PRECEDING' ? 'unboundedPreceding' : text === 'UNBOUNDED FOLLOWING' ? 'unboundedFollowing' : text === 'CURRENT_P ROW' ? 'currentRow' : text === 'a_expr PRECEDING' ? 'preceding' : 'following';
	return createNode(node, 'frameBound', { boundType, offset: text.startsWith('a_expr') ? buildExpression(ctx, nodeAt(node, 0)) : null });
}

/** `opt_frame_clause`. A frame with one bound has the implied end `CURRENT ROW`. */
function buildFrame(ctx: BuildContext, node: CstNode): WindowFrame | null {
	if (node.children.length === 0) return null;
	const extent = childOf(node, 'frame_extent');
	const bounds = childrenOfKind(extent, 'frame_bound');
	const exclusion = childOf(node, 'opt_window_exclusion_clause');
	return createNode(node, 'windowFrame', {
		unit: hasToken(node, 'ROWS') ? 'rows' : hasToken(node, 'GROUPS') ? 'groups' : 'range',
		startBound: buildFrameBound(ctx, bounds[0]),
		endBound: bounds.length > 1 ? buildFrameBound(ctx, bounds[1]) : createImpliedNode(extent, 'frameBound', { boundType: 'currentRow', offset: null }),
		exclusion: hasToken(exclusion, 'CURRENT_P') ? 'currentRow' : hasToken(exclusion, 'GROUP_P') ? 'group' : hasToken(exclusion, 'TIES') ? 'ties' : null,
	});
}

/** `window_specification`. */
export function buildWindowSpecification(ctx: BuildContext, node: CstNode): WindowSpecification {
	const name = childOf(node, 'opt_existing_window_name');
	const partition = childOf(node, 'opt_partition_clause');
	return createNode(node, 'windowSpecification', {
		referenceName: name.children.length === 0 ? null : wordOf(ctx, name),
		partitionBy: partition.children.length === 0 ? [] : buildExpressionList(ctx, childOf(partition, 'expr_list')),
		orderBy: buildOptionalSortClause(ctx, childOf(node, 'opt_sort_clause')),
		frame: buildFrame(ctx, childOf(node, 'opt_frame_clause')),
	});
}
