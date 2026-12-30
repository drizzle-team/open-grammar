import {
	childOf,
	createImpliedNode,
	createNode,
	findChild,
	findFilledChild,
	hasToken,
	isProduction,
	productionOf,
	tokenAt,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { ProductionText } from '../../../../../shared/ast/typed-cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, integerOf, nodeAt, wordOf } from '../cst.ts';
import type {
	CastExpression,
	CoalesceExpression,
	CollationFor,
	Expression,
	ExtractExpression,
	FrameBound,
	FunctionArgument,
	FunctionCall,
	FunctionExpression,
	GreatestExpression,
	JsonArgument,
	JsonArrayAggregate,
	JsonArrayConstructor,
	JsonArrayQuery,
	JsonBehavior,
	JsonExists,
	JsonFormat,
	JsonInput,
	JsonKeyValue,
	JsonObjectAggregate,
	JsonObjectConstructor,
	JsonParse,
	JsonQuery,
	JsonQuotes,
	JsonReturning,
	JsonScalar,
	JsonSerialize,
	JsonValue,
	JsonWrapper,
	LabeledExpression,
	LeastExpression,
	MergeActionFunction,
	NamedArgument,
	NormalizeExpression,
	NullIfExpression,
	OverlayExpression,
	PositionExpression,
	SortItem,
	SqlValueFunction,
	SqlValueFunctionName,
	SubstringExpression,
	SubstringSimilarExpression,
	TreatExpression,
	TrimExpression,
	WindowDefinition,
	WindowFrame,
	WindowReference,
	WindowSpecification,
	XmlConcat,
	XmlElement,
	XmlExists,
	XmlForest,
	XmlParse,
	XmlProcessingInstruction,
	XmlRoot,
	XmlSerialize,
} from '../types/expressions.ts';
import { buildExpression, buildExpressionList, buildHasUniqueKeys, buildNormalForm } from './expressions.ts';
import { buildOperatorName, buildQualifiedName } from './names.ts';
import { buildSelectStatement } from './queries.ts';
import { buildSimpleTypeName, buildTypeName } from './type-names.ts';

/** Builds func_expr, func_expr_windowless, func_application, func_expr_common_subexpr or json_aggregate_func. */
export function buildFunctionExpression(
	ctx: BuildContext,
	node: CstNodes[
		'func_expr' | 'func_expr_windowless' | 'func_application' | 'func_expr_common_subexpr' | 'json_aggregate_func'
	],
): FunctionExpression {
	switch (node.kind) {
		case 'func_expr': {
			const first = nodeAt(node, 0);
			if (first.kind === 'func_application') {
				return buildFunctionApplication(ctx, first, node);
			}
			if (first.kind === 'json_aggregate_func') {
				return buildJsonAggregate(
					ctx,
					first,
					node,
					buildFilter(ctx, childOf(node, 'filter_clause')),
					buildOver(ctx, childOf(node, 'over_clause')),
				);
			}
			return buildSpecialFunction(ctx, first);
		}
		case 'func_expr_windowless':
			return buildFunctionExpression(ctx, nodeAt(node, 0));
		case 'func_application':
			return buildFunctionApplication(ctx, node, null);
		case 'json_aggregate_func':
			return buildJsonAggregate(ctx, node, node, null, null);
		case 'func_expr_common_subexpr':
			return buildSpecialFunction(ctx, node);
	}
	throw unexpectedNode(node);
}

/** Builds a func_application, with the clauses of func_expr when it has them. */
function buildFunctionApplication(
	ctx: BuildContext,
	node: CstNodes['func_application'],
	outer: CstNodes['func_expr'] | null,
): FunctionCall {
	const argumentNodes: CstNodes['func_arg_expr'][] = [];
	for (const child of node.children) {
		if (child.type !== 'node') continue;
		if (child.kind === 'func_arg_list') argumentNodes.push(...childrenOfKind(child, 'func_arg_expr'));
		else if (child.kind === 'func_arg_expr') argumentNodes.push(child);
	}
	const sort = findFilledChild(node, 'opt_sort_clause');
	const withinGroup = outer === null ? null : findFilledChild(outer, 'within_group_clause');
	const nullTreatment = outer === null ? null : findFilledChild(outer, 'null_treatment');
	return createNode<FunctionCall>(outer ?? node, {
		kind: 'functionCall',
		name: buildQualifiedName(ctx, childOf(node, 'func_name')),
		arguments: argumentNodes.map((argument) => buildFunctionArgument(ctx, argument)),
		hasStar: hasToken(node, '*'),
		isDistinct: hasToken(node, 'DISTINCT'),
		isVariadic: hasToken(node, 'VARIADIC'),
		orderBy: sort === null ? [] : buildSortClause(ctx, nodeAt(sort, 0)),
		withinGroup: withinGroup === null ? [] : buildSortClause(ctx, childOf(withinGroup, 'sort_clause')),
		filter: outer === null ? null : buildFilter(ctx, childOf(outer, 'filter_clause')),
		nullTreatment: nullTreatment === null ? null : hasToken(nullTreatment, 'IGNORE_P') ? 'ignoreNulls' : 'respectNulls',
		over: outer === null ? null : buildOver(ctx, childOf(outer, 'over_clause')),
	});
}

/** Builds a func_arg_expr: an expression or a named argument. */
export function buildFunctionArgument(ctx: BuildContext, node: CstNodes['func_arg_expr']): FunctionArgument {
	const value = buildExpression(ctx, childOf(node, 'a_expr'));
	const name = findChild(node, 'param_name');
	if (name === null) return value;
	return createNode<NamedArgument>(node, { kind: 'namedArgument', name: wordOf(ctx.source, name), value });
}

function buildFilter(ctx: BuildContext, node: CstNodes['filter_clause']): Expression | null {
	const condition = findChild(node, 'a_expr');
	return condition === null ? null : buildExpression(ctx, condition);
}

/** Builds an over_clause. An empty clause gives null. */
export function buildOver(
	ctx: BuildContext,
	node: CstNodes['over_clause'],
): WindowSpecification | WindowReference | null {
	if (node.children.length === 0) return null;
	const specification = findChild(node, 'window_specification');
	if (specification !== null) return buildWindowSpecification(ctx, specification);
	return createNode<WindowReference>(node, {
		kind: 'windowReference',
		name: wordOf(ctx.source, childOf(node, 'ColId')),
	});
}

/** Builds a window_specification. */
export function buildWindowSpecification(
	ctx: BuildContext,
	node: CstNodes['window_specification'],
): WindowSpecification {
	const existing = findFilledChild(node, 'opt_existing_window_name');
	const partition = findFilledChild(node, 'opt_partition_clause');
	const sort = findFilledChild(node, 'opt_sort_clause');
	const frame = findFilledChild(node, 'opt_frame_clause');
	return createNode<WindowSpecification>(node, {
		kind: 'windowSpecification',
		referenceName: existing === null ? null : wordOf(ctx.source, existing),
		partitionBy: partition === null ? [] : buildExpressionList(ctx, childOf(partition, 'expr_list')),
		orderBy: sort === null ? [] : buildSortClause(ctx, nodeAt(sort, 0)),
		frame: frame === null ? null : buildWindowFrame(ctx, frame),
	});
}

/** Builds a window_definition of the WINDOW clause. */
export function buildWindowDefinition(ctx: BuildContext, node: CstNodes['window_definition']): WindowDefinition {
	return createNode<WindowDefinition>(node, {
		kind: 'windowDefinition',
		name: wordOf(ctx.source, childOf(node, 'ColId')),
		specification: buildWindowSpecification(ctx, childOf(node, 'window_specification')),
	});
}

/** Builds an opt_frame_clause that has text. */
export function buildWindowFrame(ctx: BuildContext, node: CstNodes['opt_frame_clause']): WindowFrame {
	const unit = hasToken(node, 'RANGE') ? 'range' : hasToken(node, 'ROWS') ? 'rows' : 'groups';
	const extent = childOf(node, 'frame_extent');
	const bounds = childrenOfKind(extent, 'frame_bound').map((bound) => buildFrameBound(ctx, bound));
	const end = bounds[1]
		?? createImpliedNode<FrameBound>(extent, { kind: 'frameBound', boundType: 'currentRow', offset: null });
	const exclusion = childOf(node, 'opt_window_exclusion_clause');
	const exclusionProduction = productionOf(ctx, exclusion);
	return createNode<WindowFrame>(node, {
		kind: 'windowFrame',
		unit,
		startBound: bounds[0],
		endBound: end,
		exclusion: exclusionProduction === 'EXCLUDE CURRENT_P ROW'
			? 'currentRow'
			: exclusionProduction === 'EXCLUDE GROUP_P'
			? 'group'
			: exclusionProduction === 'EXCLUDE TIES'
			? 'ties'
			: null,
	});
}

/** Builds a frame_bound. */
export function buildFrameBound(ctx: BuildContext, node: CstNodes['frame_bound']): FrameBound {
	const offset = findChild(node, 'a_expr');
	const isPreceding = hasToken(node, 'PRECEDING');
	let boundType: FrameBound['boundType'];
	if (hasToken(node, 'CURRENT_P')) boundType = 'currentRow';
	else if (hasToken(node, 'UNBOUNDED')) boundType = isPreceding ? 'unboundedPreceding' : 'unboundedFollowing';
	else boundType = isPreceding ? 'preceding' : 'following';
	return createNode<FrameBound>(node, {
		kind: 'frameBound',
		boundType,
		offset: offset === null ? null : buildExpression(ctx, offset),
	});
}

/** Builds a sort_clause: `ORDER BY sortby_list`. */
export function buildSortClause(ctx: BuildContext, node: CstNodes['sort_clause']): SortItem[] {
	return buildSortList(ctx, childOf(node, 'sortby_list'));
}

/** Builds the items of a sortby_list. */
export function buildSortList(ctx: BuildContext, list: CstNodes['sortby_list']): SortItem[] {
	return childrenOfKind(list, 'sortby').map((item) => {
		const using = findChild(item, 'qual_all_Op');
		const direction = findChild(item, 'opt_asc_desc');
		return createNode<SortItem>(item, {
			kind: 'sortItem',
			expression: buildExpression(ctx, childOf(item, 'a_expr')),
			direction: using !== null ? 'using' : direction !== null && hasToken(direction, 'DESC') ? 'desc' : 'asc',
			usingOperator: using === null ? null : buildOperatorName(ctx, using),
			nulls: buildNullsOrder(childOf(item, 'opt_nulls_order')),
		});
	});
}

/** Builds opt_nulls_order. */
export function buildNullsOrder(node: CstNodes['opt_nulls_order']): 'first' | 'last' | null {
	if (node.children.length === 0) return null;
	return hasToken(node, 'FIRST_P') ? 'first' : 'last';
}

const sqlValueFunctions: Record<string, SqlValueFunctionName> = {
	CURRENT_DATE: 'currentDate',
	CURRENT_TIME: 'currentTime',
	CURRENT_TIMESTAMP: 'currentTimestamp',
	LOCALTIME: 'localTime',
	LOCALTIMESTAMP: 'localTimestamp',
	CURRENT_ROLE: 'currentRole',
	CURRENT_USER: 'currentUser',
	USER: 'user',
	SESSION_USER: 'sessionUser',
	SYSTEM_USER: 'systemUser',
	CURRENT_CATALOG: 'currentCatalog',
	CURRENT_SCHEMA: 'currentSchema',
};

/** A call of a function in pg_catalog, for the forms of OVERLAY, SUBSTRING and JSON_OBJECT with commas. */
function buildSystemFunctionCall(
	ctx: BuildContext,
	node: CstNodes['func_expr_common_subexpr'],
	name: string,
	argumentList: CstNodes['func_arg_list'] | null,
): FunctionCall {
	return createNode<FunctionCall>(node, {
		kind: 'functionCall',
		name: ['pg_catalog', name],
		arguments: argumentList === null
			? []
			: childrenOfKind(argumentList, 'func_arg_expr').map((argument) => buildFunctionArgument(ctx, argument)),
		hasStar: false,
		isDistinct: false,
		isVariadic: false,
		orderBy: [],
		withinGroup: [],
		filter: null,
		nullTreatment: null,
		over: null,
	});
}

function argumentListOf(node: CstNodes['func_expr_common_subexpr']): CstNodes['func_arg_list'] | null {
	const optional = findChild(node, 'func_arg_list_opt');
	if (optional !== null) return findChild(optional, 'func_arg_list');
	return findChild(node, 'func_arg_list');
}

function buildSpecialFunction(ctx: BuildContext, node: CstNodes['func_expr_common_subexpr']): FunctionExpression {
	const keyword = tokenAt(node, 0).kind;
	const expressions = childrenOfKind(node, 'a_expr');
	const expressionList = (): Expression[] => buildExpressionList(ctx, childOf(node, 'expr_list'));
	const sqlValueFunction = sqlValueFunctions[keyword];
	if (sqlValueFunction !== undefined) {
		const precision = findChild(node, 'Iconst');
		return createNode<SqlValueFunction>(node, {
			kind: 'sqlValueFunction',
			function: sqlValueFunction,
			precision: precision === null ? null : integerOf(ctx.source, precision),
		});
	}
	switch (keyword) {
		case 'COLLATION':
			return createNode<CollationFor>(node, { kind: 'collationFor', expression: buildExpression(ctx, expressions[0]) });
		case 'CAST':
			return createNode<CastExpression>(node, {
				kind: 'cast',
				expression: buildExpression(ctx, expressions[0]),
				type: buildTypeName(ctx, childOf(node, 'Typename')),
			});
		case 'TREAT':
			return createNode<TreatExpression>(node, {
				kind: 'treat',
				expression: buildExpression(ctx, expressions[0]),
				type: buildTypeName(ctx, childOf(node, 'Typename')),
			});
		case 'EXTRACT': {
			const list = childOf(node, 'extract_list');
			return createNode<ExtractExpression>(node, {
				kind: 'extract',
				field: wordOf(ctx.source, childOf(list, 'extract_arg')).toLowerCase(),
				source: buildExpression(ctx, childOf(list, 'a_expr')),
			});
		}
		case 'NORMALIZE': {
			const form = findChild(node, 'unicode_normal_form');
			return createNode<NormalizeExpression>(node, {
				kind: 'normalize',
				expression: buildExpression(ctx, expressions[0]),
				form: form === null ? 'nfc' : buildNormalForm(ctx, form),
			});
		}
		case 'OVERLAY': {
			const list = findChild(node, 'overlay_list');
			if (list === null) return buildSystemFunctionCall(ctx, node, 'overlay', argumentListOf(node));
			const parts = childrenOfKind(list, 'a_expr').map((part) => buildExpression(ctx, part));
			return createNode<OverlayExpression>(node, {
				kind: 'overlay',
				expression: parts[0],
				placing: parts[1],
				from: parts[2],
				for: parts[3] ?? null,
			});
		}
		case 'POSITION': {
			const [substring, string] = childrenOfKind(childOf(node, 'position_list'), 'b_expr');
			return createNode<PositionExpression>(node, {
				kind: 'position',
				substring: buildExpression(ctx, substring),
				string: buildExpression(ctx, string),
			});
		}
		case 'SUBSTRING':
			return buildSubstring(ctx, node);
		case 'TRIM': {
			const list = childOf(node, 'trim_list');
			const side = hasToken(node, 'LEADING') ? 'leading' : hasToken(node, 'TRAILING') ? 'trailing' : 'both';
			const characters = isProduction(ctx, list, 'a_expr FROM expr_list')
				? buildExpression(ctx, list.children[0])
				: null;
			return createNode<TrimExpression>(node, {
				kind: 'trim',
				side,
				characters,
				arguments: buildExpressionList(ctx, childOf(list, 'expr_list')),
			});
		}
		case 'NULLIF':
			return createNode<NullIfExpression>(node, {
				kind: 'nullIf',
				left: buildExpression(ctx, expressions[0]),
				right: buildExpression(ctx, expressions[1]),
			});
		case 'COALESCE':
			return createNode<CoalesceExpression>(node, { kind: 'coalesce', arguments: expressionList() });
		case 'GREATEST':
			return createNode<GreatestExpression>(node, { kind: 'greatest', arguments: expressionList() });
		case 'LEAST':
			return createNode<LeastExpression>(node, { kind: 'least', arguments: expressionList() });
		case 'MERGE_ACTION':
			return createNode<MergeActionFunction>(node, { kind: 'mergeAction' });
		case 'XMLCONCAT':
			return createNode<XmlConcat>(node, { kind: 'xmlConcat', arguments: expressionList() });
		case 'XMLELEMENT': {
			const attributes = findChild(node, 'xml_attributes');
			const content = findChild(node, 'expr_list');
			return createNode<XmlElement>(node, {
				kind: 'xmlElement',
				name: wordOf(ctx.source, childOf(node, 'ColLabel')),
				attributes: attributes === null ? [] : buildLabeledExpressions(ctx, childOf(attributes, 'labeled_expr_list')),
				content: content === null ? [] : buildExpressionList(ctx, content),
			});
		}
		case 'XMLEXISTS':
			return createNode<XmlExists>(node, {
				kind: 'xmlExists',
				query: buildExpression(ctx, childOf(node, 'c_expr')),
				document: buildXmlPassing(ctx, childOf(node, 'xmlexists_argument')),
			});
		case 'XMLFOREST':
			return createNode<XmlForest>(node, {
				kind: 'xmlForest',
				elements: buildLabeledExpressions(ctx, childOf(node, 'labeled_expr_list')),
			});
		case 'XMLPARSE':
			return createNode<XmlParse>(node, {
				kind: 'xmlParse',
				isDocument: hasToken(childOf(node, 'document_or_content'), 'DOCUMENT_P'),
				expression: buildExpression(ctx, expressions[0]),
				isWhitespacePreserved: hasToken(childOf(node, 'xml_whitespace_option'), 'PRESERVE'),
			});
		case 'XMLPI':
			return createNode<XmlProcessingInstruction>(node, {
				kind: 'xmlProcessingInstruction',
				name: wordOf(ctx.source, childOf(node, 'ColLabel')),
				content: expressions.length > 0 ? buildExpression(ctx, expressions[0]) : null,
			});
		case 'XMLROOT': {
			const version = childOf(node, 'xml_root_version');
			const versionExpression = findChild(version, 'a_expr');
			const standalone = childOf(node, 'opt_xml_root_standalone');
			const standaloneProduction = productionOf(ctx, standalone);
			return createNode<XmlRoot>(node, {
				kind: 'xmlRoot',
				expression: buildExpression(ctx, expressions[0]),
				version: versionExpression === null ? null : buildExpression(ctx, versionExpression),
				standalone: standaloneProduction === ', STANDALONE_P YES_P'
					? 'yes'
					: standaloneProduction === ', STANDALONE_P NO'
					? 'no'
					: standaloneProduction === ', STANDALONE_P NO VALUE_P'
					? 'noValue'
					: null,
			});
		}
		case 'XMLSERIALIZE': {
			const simple = childOf(node, 'SimpleTypename');
			return createNode<XmlSerialize>(node, {
				kind: 'xmlSerialize',
				isDocument: hasToken(childOf(node, 'document_or_content'), 'DOCUMENT_P'),
				expression: buildExpression(ctx, expressions[0]),
				type: buildSimpleTypeName(ctx, simple),
				isIndented: productionOf(ctx, childOf(node, 'xml_indent_option')) === 'INDENT',
			});
		}
		case 'JSON_OBJECT': {
			const entries = findChild(node, 'json_name_and_value_list');
			if (entries === null && findChild(node, 'func_arg_list') !== null) {
				return buildSystemFunctionCall(ctx, node, 'json_object', findChild(node, 'func_arg_list'));
			}
			const nullClause = findChild(node, 'json_object_constructor_null_clause_opt');
			const uniqueness = findChild(node, 'json_key_uniqueness_constraint_opt');
			return createNode<JsonObjectConstructor>(node, {
				kind: 'jsonObject',
				entries: entries === null
					? []
					: childrenOfKind(entries, 'json_name_and_value').map((entry) => buildJsonKeyValue(ctx, entry)),
				isAbsentOnNull: nullClause !== null && hasToken(nullClause, 'ABSENT'),
				hasUniqueKeys: uniqueness !== null && buildHasUniqueKeys(uniqueness),
				returning: buildJsonReturning(ctx, childOf(node, 'json_returning_clause_opt')),
			});
		}
		case 'JSON_ARRAY': {
			const query = findChild(node, 'select_no_parens');
			if (query !== null) {
				return createNode<JsonArrayQuery>(node, {
					kind: 'jsonArrayQuery',
					query: buildSelectStatement(ctx, query),
					format: buildOptionalJsonFormat(ctx, childOf(node, 'json_format_clause_opt')),
					returning: buildJsonReturning(ctx, childOf(node, 'json_returning_clause_opt')),
				});
			}
			const elements = findChild(node, 'json_value_expr_list');
			const nullClause = findChild(node, 'json_array_constructor_null_clause_opt');
			return createNode<JsonArrayConstructor>(node, {
				kind: 'jsonArray',
				elements: elements === null
					? []
					: childrenOfKind(elements, 'json_value_expr').map((element) => buildJsonInput(ctx, element)),
				isAbsentOnNull: nullClause === null || productionOf(ctx, nullClause) !== 'NULL_P ON NULL_P',
				returning: buildJsonReturning(ctx, childOf(node, 'json_returning_clause_opt')),
			});
		}
		case 'JSON':
			return createNode<JsonParse>(node, {
				kind: 'jsonParse',
				input: buildJsonInput(ctx, childOf(node, 'json_value_expr')),
				hasUniqueKeys: buildHasUniqueKeys(childOf(node, 'json_key_uniqueness_constraint_opt')),
			});
		case 'JSON_SCALAR':
			return createNode<JsonScalar>(node, { kind: 'jsonScalar', expression: buildExpression(ctx, expressions[0]) });
		case 'JSON_SERIALIZE':
			return createNode<JsonSerialize>(node, {
				kind: 'jsonSerialize',
				input: buildJsonInput(ctx, childOf(node, 'json_value_expr')),
				returning: buildJsonReturning(ctx, childOf(node, 'json_returning_clause_opt')),
			});
		case 'JSON_QUERY': {
			const behaviors = buildJsonBehaviorClause(ctx, childOf(node, 'json_behavior_clause_opt'));
			return createNode<JsonQuery>(node, {
				kind: 'jsonQuery',
				context: buildJsonInput(ctx, childOf(node, 'json_value_expr')),
				path: buildExpression(ctx, expressions[0]),
				passing: buildJsonPassing(ctx, childOf(node, 'json_passing_clause_opt')),
				returning: buildJsonReturning(ctx, childOf(node, 'json_returning_clause_opt')),
				wrapper: buildJsonWrapper(childOf(node, 'json_wrapper_behavior')),
				quotes: buildJsonQuotes(childOf(node, 'json_quotes_clause_opt')),
				onEmpty: behaviors.onEmpty,
				onError: behaviors.onError,
			});
		}
		case 'JSON_VALUE': {
			const behaviors = buildJsonBehaviorClause(ctx, childOf(node, 'json_behavior_clause_opt'));
			return createNode<JsonValue>(node, {
				kind: 'jsonValue',
				context: buildJsonInput(ctx, childOf(node, 'json_value_expr')),
				path: buildExpression(ctx, expressions[0]),
				passing: buildJsonPassing(ctx, childOf(node, 'json_passing_clause_opt')),
				returning: buildJsonReturning(ctx, childOf(node, 'json_returning_clause_opt')),
				onEmpty: behaviors.onEmpty,
				onError: behaviors.onError,
			});
		}
		case 'JSON_EXISTS':
			return createNode<JsonExists>(node, {
				kind: 'jsonExists',
				context: buildJsonInput(ctx, childOf(node, 'json_value_expr')),
				path: buildExpression(ctx, expressions[0]),
				passing: buildJsonPassing(ctx, childOf(node, 'json_passing_clause_opt')),
				onError: buildJsonOnError(ctx, childOf(node, 'json_on_error_clause_opt')),
			});
	}
	throw unexpectedNode(node);
}

function buildSubstring(
	ctx: BuildContext,
	node: CstNodes['func_expr_common_subexpr'],
): SubstringExpression | SubstringSimilarExpression | FunctionCall {
	const list = findChild(node, 'substr_list');
	if (list === null) return buildSystemFunctionCall(ctx, node, 'substring', argumentListOf(node));
	const parts = childrenOfKind(list, 'a_expr').map((part) => buildExpression(ctx, part));
	switch (productionOf(ctx, list)) {
		case 'a_expr FROM a_expr FOR a_expr':
			return createNode<SubstringExpression>(node, {
				kind: 'substring',
				expression: parts[0],
				from: parts[1],
				for: parts[2],
			});
		case 'a_expr FOR a_expr FROM a_expr':
			return createNode<SubstringExpression>(node, {
				kind: 'substring',
				expression: parts[0],
				from: parts[2],
				for: parts[1],
			});
		case 'a_expr FROM a_expr':
			return createNode<SubstringExpression>(node, {
				kind: 'substring',
				expression: parts[0],
				from: parts[1],
				for: null,
			});
		case 'a_expr FOR a_expr':
			return createNode<SubstringExpression>(node, {
				kind: 'substring',
				expression: parts[0],
				from: null,
				for: parts[1],
			});
		case 'a_expr SIMILAR a_expr ESCAPE a_expr':
			return createNode<SubstringSimilarExpression>(node, {
				kind: 'substringSimilar',
				expression: parts[0],
				pattern: parts[1],
				escape: parts[2],
			});
	}
	throw unexpectedNode(list);
}

/** Builds a labeled_expr_list of XMLATTRIBUTES or XMLFOREST. */
export function buildLabeledExpressions(ctx: BuildContext, list: CstNodes['labeled_expr_list']): LabeledExpression[] {
	return childrenOfKind(list, 'labeled_expr').map((item) => {
		const label = findChild(item, 'ColLabel');
		return createNode<LabeledExpression>(item, {
			kind: 'labeledExpression',
			value: buildExpression(ctx, childOf(item, 'a_expr')),
			name: label === null ? null : wordOf(ctx.source, label),
		});
	});
}

/** The document of an xmlexists_argument: `PASSING [BY REF | BY VALUE] document [BY REF | BY VALUE]`. */
export function buildXmlPassing(ctx: BuildContext, node: CstNodes['xmlexists_argument']): Expression {
	return buildExpression(ctx, childOf(node, 'c_expr'));
}

/** Builds a json_format_clause. */
export function buildJsonFormat(ctx: BuildContext, node: CstNodes['json_format_clause']): JsonFormat {
	const encoding = findChild(node, 'name');
	return createNode<JsonFormat>(node, {
		kind: 'jsonFormat',
		encoding: encoding === null ? null : wordOf(ctx.source, encoding).toLowerCase(),
	});
}

/** Builds a json_format_clause_opt. */
export function buildOptionalJsonFormat(
	ctx: BuildContext,
	node: CstNodes['json_format_clause_opt'],
): JsonFormat | null {
	const clause = findChild(node, 'json_format_clause');
	return clause === null ? null : buildJsonFormat(ctx, clause);
}

/** Builds a json_value_expr: an expression with an optional FORMAT clause. */
export function buildJsonInput(ctx: BuildContext, node: CstNodes['json_value_expr']): JsonInput {
	return createNode<JsonInput>(node, {
		kind: 'jsonInput',
		expression: buildExpression(ctx, childOf(node, 'a_expr')),
		format: buildOptionalJsonFormat(ctx, childOf(node, 'json_format_clause_opt')),
	});
}

/** Builds a json_returning_clause_opt. */
export function buildJsonReturning(
	ctx: BuildContext,
	node: CstNodes['json_returning_clause_opt'],
): JsonReturning | null {
	if (node.children.length === 0) return null;
	return createNode<JsonReturning>(node, {
		kind: 'jsonReturning',
		type: buildTypeName(ctx, childOf(node, 'Typename')),
		format: buildOptionalJsonFormat(ctx, childOf(node, 'json_format_clause_opt')),
	});
}

/** Builds a json_name_and_value. */
export function buildJsonKeyValue(ctx: BuildContext, node: CstNodes['json_name_and_value']): JsonKeyValue {
	const key = nodeAt(node, 0);
	return createNode<JsonKeyValue>(node, {
		kind: 'jsonKeyValue',
		key: buildExpression(ctx, key),
		value: buildJsonInput(ctx, childOf(node, 'json_value_expr')),
	});
}

/** Builds a json_passing_clause_opt. */
export function buildJsonPassing(ctx: BuildContext, node: CstNodes['json_passing_clause_opt']): JsonArgument[] {
	const list = findChild(node, 'json_arguments');
	if (list === null) return [];
	return childrenOfKind(list, 'json_argument').map((argument) =>
		createNode<JsonArgument>(argument, {
			kind: 'jsonArgument',
			value: buildJsonInput(ctx, childOf(argument, 'json_value_expr')),
			name: wordOf(ctx.source, childOf(argument, 'ColLabel')),
		})
	);
}

/** Builds a json_wrapper_behavior. */
export function buildJsonWrapper(node: CstNodes['json_wrapper_behavior']): JsonWrapper | null {
	if (node.children.length === 0) return null;
	if (hasToken(node, 'WITHOUT')) return 'none';
	return hasToken(node, 'CONDITIONAL') ? 'conditional' : 'unconditional';
}

/** Builds a json_quotes_clause_opt. */
export function buildJsonQuotes(node: CstNodes['json_quotes_clause_opt']): JsonQuotes | null {
	if (node.children.length === 0) return null;
	return hasToken(node, 'OMIT') ? 'omit' : 'keep';
}

function buildJsonBehavior(ctx: BuildContext, node: CstNodes['json_behavior']): JsonBehavior {
	const expression = findChild(node, 'a_expr');
	if (expression !== null) {
		return createNode<JsonBehavior>(node, {
			kind: 'jsonBehavior',
			behavior: 'default',
			expression: buildExpression(ctx, expression),
		});
	}
	const type = childOf(node, 'json_behavior_type');
	const behaviors: Partial<Record<ProductionText<CstNodes['json_behavior_type']>, JsonBehavior['behavior']>> = {
		ERROR_P: 'error',
		NULL_P: 'null',
		TRUE_P: 'true',
		FALSE_P: 'false',
		UNKNOWN: 'unknown',
		'EMPTY_P ARRAY': 'emptyArray',
		'EMPTY_P OBJECT_P': 'emptyObject',
		EMPTY_P: 'emptyArray',
	};
	const behavior = behaviors[productionOf(ctx, type)];
	if (behavior === undefined) throw unexpectedNode(type);
	return createNode<JsonBehavior>(node, { kind: 'jsonBehavior', behavior, expression: null });
}

/** Builds a json_behavior_clause_opt: `behavior ON EMPTY`, `behavior ON ERROR` or both. */
export function buildJsonBehaviorClause(
	ctx: BuildContext,
	node: CstNodes['json_behavior_clause_opt'],
): { onEmpty: JsonBehavior | null; onError: JsonBehavior | null } {
	const behaviors = childrenOfKind(node, 'json_behavior').map((behavior) => buildJsonBehavior(ctx, behavior));
	switch (productionOf(ctx, node)) {
		case '':
			return { onEmpty: null, onError: null };
		case 'json_behavior ON EMPTY_P':
			return { onEmpty: behaviors[0], onError: null };
		case 'json_behavior ON ERROR_P':
			return { onEmpty: null, onError: behaviors[0] };
		case 'json_behavior ON EMPTY_P json_behavior ON ERROR_P':
			return { onEmpty: behaviors[0], onError: behaviors[1] };
	}
	throw unexpectedNode(node);
}

/** Builds a json_on_error_clause_opt. */
export function buildJsonOnError(ctx: BuildContext, node: CstNodes['json_on_error_clause_opt']): JsonBehavior | null {
	const behavior = findChild(node, 'json_behavior');
	return behavior === null ? null : buildJsonBehavior(ctx, behavior);
}

function buildJsonAggregate(
	ctx: BuildContext,
	node: CstNodes['json_aggregate_func'],
	cst: CstNodes['func_expr' | 'json_aggregate_func'],
	filter: Expression | null,
	over: WindowSpecification | WindowReference | null,
): JsonObjectAggregate | JsonArrayAggregate {
	const returning = buildJsonReturning(ctx, childOf(node, 'json_returning_clause_opt'));
	if (hasToken(node, 'JSON_OBJECTAGG')) {
		return createNode<JsonObjectAggregate>(cst, {
			kind: 'jsonObjectAggregate',
			entry: buildJsonKeyValue(ctx, childOf(node, 'json_name_and_value')),
			isAbsentOnNull: hasToken(childOf(node, 'json_object_constructor_null_clause_opt'), 'ABSENT'),
			hasUniqueKeys: buildHasUniqueKeys(childOf(node, 'json_key_uniqueness_constraint_opt')),
			returning,
			filter,
			over,
		});
	}
	const order = childOf(node, 'json_array_aggregate_order_by_clause_opt');
	const nullClause = childOf(node, 'json_array_constructor_null_clause_opt');
	return createNode<JsonArrayAggregate>(cst, {
		kind: 'jsonArrayAggregate',
		element: buildJsonInput(ctx, childOf(node, 'json_value_expr')),
		orderBy: order.children.length === 0 ? [] : buildSortList(ctx, childOf(order, 'sortby_list')),
		isAbsentOnNull: productionOf(ctx, nullClause) !== 'NULL_P ON NULL_P',
		returning,
		filter,
		over,
	});
}
