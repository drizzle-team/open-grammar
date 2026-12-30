import {
	childOf,
	createNode,
	createNodeAt,
	findChild,
	findFilledChild,
	hasToken,
	isProduction,
	matchProduction,
	productionOf,
	sourceText,
	tokenAt,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { MatchedProduction } from '../../../../../shared/ast/typed-cst.ts';
import type { CstElement, CstNode } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, integerOf, nodeAt, valueOf, wordOf } from '../cst.ts';
import type {
	AllColumns,
	AllFieldsSelection,
	AndExpression,
	ArrayComparison,
	ArrayConstructor,
	ArraySubquery,
	AtLocal,
	AtTimeZone,
	BetweenExpression,
	BinaryExpression,
	BitStringLiteral,
	BooleanLiteral,
	BooleanTest,
	CaseExpression,
	CastExpression,
	CollateExpression,
	ColumnReference,
	DefaultValue,
	DistinctFrom,
	DocumentTest,
	ExistsExpression,
	Expression,
	FieldSelection,
	GroupingExpression,
	Indirection,
	IndirectionStep,
	InList,
	InSubquery,
	IntegerLiteral,
	JsonTest,
	LikeExpression,
	NormalForm,
	NormalizedTest,
	NotExpression,
	NullLiteral,
	NullTest,
	NumericLiteral,
	OrExpression,
	OverlapsExpression,
	Parameter,
	RowConstructor,
	ScalarSubquery,
	SimilarToExpression,
	Slice,
	StringLiteral,
	SubqueryComparison,
	Subscript,
	UnaryExpression,
	WhenClause,
} from '../types/expressions.ts';
import type { QualifiedName } from '../types/node.ts';
import { buildFunctionExpression } from './functions.ts';
import { buildOperatorName, buildQualifiedName } from './names.ts';
import { buildSelectStatement } from './queries.ts';
import { buildConstantTypeName, buildInterval, buildTypeName, buildTypeNameFromParts } from './type-names.ts';

type OperatorNode = CstNodes['a_expr' | 'b_expr'];
type ExpressionNode = CstNodes[
	| 'a_expr'
	| 'b_expr'
	| 'c_expr'
	| 'func_expr'
	| 'case_expr'
	| 'explicit_row'
	| 'implicit_row'
	| 'case_arg'
	| 'case_default'
	| 'opt_slice_bound'
	| 'select_limit_value'
	| 'select_offset_value'
];

/**
 * Builds an expression from a_expr, b_expr, c_expr or one of the rules below them.
 * A chain of casts and parentheses such as `((a)::int)::text` can be 20,000 levels deep,
 * so the walk goes down the chain in a loop and adds the casts and indirections on the way back.
 */
export function buildExpression(ctx: BuildContext, node: ExpressionNode): Expression {
	let current: ExpressionNode = node;
	let wrappers: CstNodes['a_expr' | 'b_expr' | 'c_expr'][] | undefined;
	for (;;) {
		if (current.kind === 'a_expr' || current.kind === 'b_expr') {
			const { text, matched } = matchProduction(ctx, current);
			if (text !== 'c_expr') {
				if (text !== 'a_expr TYPECAST Typename' && text !== 'b_expr TYPECAST Typename') break;
				(wrappers ??= []).push(matched);
			}
			current = matched.children[0];
		} else {
			if (current.kind !== 'c_expr' || !isProduction(ctx, current, '( a_expr ) opt_indirection')) break;
			(wrappers ??= []).push(current);
			current = current.children[1];
		}
	}
	let result = buildUnwrappedExpression(ctx, current);
	if (wrappers === undefined) return result;
	for (let index = wrappers.length - 1; index >= 0; index--) {
		const wrapper = wrappers[index];
		result = wrapper.kind === 'c_expr'
			? withIndirection(ctx, wrapper, result, childOf(wrapper, 'opt_indirection'))
			: createNode<CastExpression>(wrapper, {
				kind: 'cast',
				expression: result,
				type: buildTypeName(ctx, childOf(wrapper, 'Typename')),
			});
	}
	return result;
}

/** The expression inside parentheses that add nothing, as in `((a))`, or the node itself. */
function skipParentheses(
	ctx: BuildContext,
	node: CstNodes['a_expr' | 'b_expr' | 'c_expr'],
): CstNodes['a_expr' | 'b_expr' | 'c_expr'] {
	let current = node;
	for (;;) {
		const primary = current.kind === 'c_expr'
			? current
			: current.children.length === 1
			? findChild(current, 'c_expr')
			: null;
		if (
			primary === null || !isProduction(ctx, primary, '( a_expr ) opt_indirection')
			|| primary.children[3].children.length > 0
		) return current;
		current = primary.children[1];
	}
}

/** Builds an expression that is no cast and no expression in parentheses. */
function buildUnwrappedExpression(ctx: BuildContext, node: ExpressionNode): Expression {
	switch (node.kind) {
		case 'a_expr':
		case 'b_expr':
			return buildOperatorExpression(ctx, node);
		case 'c_expr':
			return buildPrimaryExpression(ctx, node);
		case 'func_expr':
			return buildFunctionExpression(ctx, node);
		case 'case_expr':
			return buildCase(ctx, node);
		case 'explicit_row':
		case 'implicit_row':
			return buildRow(ctx, node);
		case 'select_limit_value':
		case 'select_offset_value':
		case 'opt_slice_bound':
		case 'case_arg':
		case 'case_default':
			return buildExpression(ctx, nodeAt(node, node.children.length - 1));
	}
	throw unexpectedNode(node);
}

/** Builds an optional expression rule. An empty node gives null. */
export function buildOptionalExpression(
	ctx: BuildContext,
	node: CstNodes['a_expr' | 'case_arg' | 'case_default' | 'opt_slice_bound' | 'b_expr'] | null,
): Expression | null {
	if (node === null || node.children.length === 0) return null;
	return buildExpression(ctx, node);
}

/** Builds the items of expr_list or a similar list of expressions. */
export function buildExpressionList(ctx: BuildContext, list: CstNodes['expr_list']): Expression[] {
	const items: Expression[] = [];
	for (const child of list.children) {
		if (child.type === 'node') items.push(buildExpression(ctx, child));
	}
	return items;
}

function isNegated(node: OperatorNode): boolean {
	return hasToken(node, 'NOT', 'NOT_LA');
}

/** The a_expr or b_expr children of an operator node, in order. */
function operandsOf(node: OperatorNode): OperatorNode[] {
	const operands: OperatorNode[] = [];
	for (const child of node.children) {
		if (child.type === 'node' && (child.kind === 'a_expr' || child.kind === 'b_expr')) operands.push(child);
	}
	return operands;
}

const mathOperators = new Set([
	'+',
	'-',
	'*',
	'/',
	'%',
	'^',
	'<',
	'>',
	'=',
	'LESS_EQUALS',
	'GREATER_EQUALS',
	'NOT_EQUALS',
]);

function buildOperatorExpression(ctx: BuildContext, node: OperatorNode): Expression {
	// Each production of b_expr is also one of a_expr, with b_expr operands, so the cases name the productions of a_expr only.
	const production = productionOf(ctx, node);
	const { text, matched } = {
		text: node.kind === 'b_expr' ? production.replaceAll('b_expr', 'a_expr') : production,
		matched: node,
	} as MatchedProduction<CstNodes['a_expr']>;
	const operands = operandsOf(node);
	switch (text) {
		case 'a_expr COLLATE any_name':
			return createNode<CollateExpression>(node, {
				kind: 'collate',
				expression: buildExpression(ctx, operands[0]),
				collation: buildQualifiedName(ctx, childOf(node, 'any_name')),
			});
		case 'a_expr AT TIME ZONE a_expr':
			return createNode<AtTimeZone>(node, {
				kind: 'atTimeZone',
				expression: buildExpression(ctx, operands[0]),
				zone: buildExpression(ctx, operands[1]),
			});
		case 'a_expr AT LOCAL':
			return createNode<AtLocal>(node, { kind: 'atLocal', expression: buildExpression(ctx, operands[0]) });
		case '+ a_expr':
			return createNode<UnaryExpression>(node, {
				kind: 'unaryExpression',
				operator: ['+'],
				operand: buildExpression(ctx, operands[0]),
			});
		case '- a_expr':
			return negate(node, buildExpression(ctx, operands[0]));
		case 'qual_Op a_expr':
			return createNode<UnaryExpression>(node, {
				kind: 'unaryExpression',
				operator: buildOperatorName(ctx, childOf(node, 'qual_Op')),
				operand: buildExpression(ctx, operands[0]),
			});
		case 'a_expr AND a_expr':
			return buildBooleanChain(ctx, matched, 'AND');
		case 'a_expr OR a_expr':
			return buildBooleanChain(ctx, matched, 'OR');
		case 'NOT a_expr':
		case 'NOT_LA a_expr':
			return createNode<NotExpression>(node, { kind: 'not', operand: buildExpression(ctx, operands[0]) });
		case 'a_expr IS NULL_P':
		case 'a_expr ISNULL':
		case 'a_expr IS NOT NULL_P':
		case 'a_expr NOTNULL':
			return createNode<NullTest>(node, {
				kind: 'nullTest',
				expression: buildExpression(ctx, operands[0]),
				isNegated: hasToken(node, 'NOT', 'NOTNULL'),
			});
		case 'a_expr IS TRUE_P':
		case 'a_expr IS NOT TRUE_P':
		case 'a_expr IS FALSE_P':
		case 'a_expr IS NOT FALSE_P':
		case 'a_expr IS UNKNOWN':
		case 'a_expr IS NOT UNKNOWN':
			return createNode<BooleanTest>(node, {
				kind: 'booleanTest',
				expression: buildExpression(ctx, operands[0]),
				value: hasToken(node, 'TRUE_P') ? 'true' : hasToken(node, 'FALSE_P') ? 'false' : 'unknown',
				isNegated: isNegated(node),
			});
		case 'a_expr IS DISTINCT FROM a_expr':
		case 'a_expr IS NOT DISTINCT FROM a_expr':
			return createNode<DistinctFrom>(node, {
				kind: 'distinctFrom',
				left: buildExpression(ctx, operands[0]),
				right: buildExpression(ctx, operands[1]),
				isNegated: isNegated(node),
			});
		case 'a_expr IS DOCUMENT_P':
		case 'a_expr IS NOT DOCUMENT_P':
			return createNode<DocumentTest>(node, {
				kind: 'documentTest',
				expression: buildExpression(ctx, operands[0]),
				isNegated: isNegated(node),
			});
		case 'a_expr IS NORMALIZED':
		case 'a_expr IS unicode_normal_form NORMALIZED':
		case 'a_expr IS NOT NORMALIZED':
		case 'a_expr IS NOT unicode_normal_form NORMALIZED': {
			const form = findChild(node, 'unicode_normal_form');
			return createNode<NormalizedTest>(node, {
				kind: 'normalizedTest',
				expression: buildExpression(ctx, operands[0]),
				form: form === null ? 'nfc' : buildNormalForm(ctx, form),
				isNegated: isNegated(node),
			});
		}
		case 'a_expr IS json_predicate_type_constraint json_key_uniqueness_constraint_opt':
		case 'a_expr IS NOT json_predicate_type_constraint json_key_uniqueness_constraint_opt': {
			const constraint = childOf(node, 'json_predicate_type_constraint');
			const type = constraint.children.length === 1
				? 'value'
				: (wordOf(ctx.source, constraint.children[1]) as 'value' | 'array' | 'object' | 'scalar');
			return createNode<JsonTest>(node, {
				kind: 'jsonTest',
				expression: buildExpression(ctx, operands[0]),
				type,
				hasUniqueKeys: buildHasUniqueKeys(childOf(node, 'json_key_uniqueness_constraint_opt')),
				isNegated: isNegated(node),
			});
		}
		case 'a_expr LIKE a_expr':
		case 'a_expr LIKE a_expr ESCAPE a_expr':
		case 'a_expr NOT_LA LIKE a_expr':
		case 'a_expr NOT_LA LIKE a_expr ESCAPE a_expr':
		case 'a_expr ILIKE a_expr':
		case 'a_expr ILIKE a_expr ESCAPE a_expr':
		case 'a_expr NOT_LA ILIKE a_expr':
		case 'a_expr NOT_LA ILIKE a_expr ESCAPE a_expr':
			return createNode<LikeExpression>(node, {
				kind: 'like',
				expression: buildExpression(ctx, operands[0]),
				pattern: buildExpression(ctx, operands[1]),
				escape: operands.length > 2 ? buildExpression(ctx, operands[2]) : null,
				isNegated: isNegated(node),
				isCaseInsensitive: hasToken(node, 'ILIKE'),
			});
		case 'a_expr SIMILAR TO a_expr':
		case 'a_expr SIMILAR TO a_expr ESCAPE a_expr':
		case 'a_expr NOT_LA SIMILAR TO a_expr':
		case 'a_expr NOT_LA SIMILAR TO a_expr ESCAPE a_expr':
			return createNode<SimilarToExpression>(node, {
				kind: 'similarTo',
				expression: buildExpression(ctx, operands[0]),
				pattern: buildExpression(ctx, operands[1]),
				escape: operands.length > 2 ? buildExpression(ctx, operands[2]) : null,
				isNegated: isNegated(node),
			});
		case 'row OVERLAPS row': {
			const [left, , right] = matched.children;
			return createNode<OverlapsExpression>(node, {
				kind: 'overlaps',
				left: buildRow(ctx, left),
				right: buildRow(ctx, right),
			});
		}
		case 'a_expr BETWEEN opt_asymmetric b_expr AND a_expr':
		case 'a_expr NOT_LA BETWEEN opt_asymmetric b_expr AND a_expr':
		case 'a_expr BETWEEN SYMMETRIC b_expr AND a_expr':
		case 'a_expr NOT_LA BETWEEN SYMMETRIC b_expr AND a_expr':
			return createNode<BetweenExpression>(node, {
				kind: 'between',
				expression: buildExpression(ctx, operands[0]),
				lower: buildExpression(ctx, operands[1]),
				upper: buildExpression(ctx, operands[2]),
				isNegated: isNegated(node),
				isSymmetric: hasToken(node, 'SYMMETRIC'),
			});
		case 'a_expr IN_P select_with_parens':
		case 'a_expr NOT_LA IN_P select_with_parens':
			return createNode<InSubquery>(node, {
				kind: 'inSubquery',
				expression: buildExpression(ctx, operands[0]),
				query: buildSelectStatement(ctx, childOf(node, 'select_with_parens')),
				isNegated: isNegated(node),
			});
		case 'a_expr IN_P ( expr_list )':
		case 'a_expr NOT_LA IN_P ( expr_list )':
			return createNode<InList>(node, {
				kind: 'inList',
				expression: buildExpression(ctx, operands[0]),
				values: buildExpressionList(ctx, childOf(node, 'expr_list')),
				isNegated: isNegated(node),
			});
		case 'a_expr subquery_Op sub_type select_with_parens':
			return createNode<SubqueryComparison>(node, {
				kind: 'subqueryComparison',
				expression: buildExpression(ctx, operands[0]),
				operator: buildOperatorName(ctx, childOf(node, 'subquery_Op')),
				quantifier: hasToken(childOf(node, 'sub_type'), 'ALL') ? 'all' : 'any',
				query: buildSelectStatement(ctx, childOf(node, 'select_with_parens')),
			});
		case 'a_expr subquery_Op sub_type ( a_expr )':
			return createNode<ArrayComparison>(node, {
				kind: 'arrayComparison',
				expression: buildExpression(ctx, operands[0]),
				operator: buildOperatorName(ctx, childOf(node, 'subquery_Op')),
				quantifier: hasToken(childOf(node, 'sub_type'), 'ALL') ? 'all' : 'any',
				array: buildExpression(ctx, operands[1]),
			});
		case 'DEFAULT':
			return createNode<DefaultValue>(node, { kind: 'default' });
	}
	if (binaryOperatorOf(ctx, node) !== null) return buildBinaryChain(ctx, node);
	throw unexpectedNode(node);
}

/** The operator of a node `a_expr op a_expr`, or null for any other node. */
function binaryOperatorOf(ctx: BuildContext, node: CstNodes['a_expr' | 'b_expr' | 'c_expr']): QualifiedName | null {
	if (node.children.length !== 3 || (node.kind !== 'a_expr' && node.kind !== 'b_expr')) return null;
	const [left, operator, right] = node.children;
	if (left.type !== 'node' || left.kind !== node.kind || right.type !== 'node' || right.kind !== node.kind) return null;
	if (operator.type === 'node') return operator.kind === 'qual_Op' ? buildOperatorName(ctx, operator) : null;
	if (!mathOperators.has(operator.kind)) return null;
	return [operator.kind === 'NOT_EQUALS' ? '<>' : sourceText(ctx, operator)];
}

/** Builds a chain of binary operators. The parser nests a chain such as `a || b || c` on the left, so the walk is a loop. */
function buildBinaryChain(ctx: BuildContext, node: OperatorNode): Expression {
	const chain: { node: CstNode; operator: QualifiedName; right: OperatorNode }[] = [];
	let current: CstNodes['a_expr' | 'b_expr' | 'c_expr'] = node;
	for (let operator = binaryOperatorOf(ctx, current); operator !== null; operator = binaryOperatorOf(ctx, current)) {
		// `binaryOperatorOf` checked that the first and the last child are operands.
		const [left, , right] = current.children as readonly [OperatorNode, CstElement, OperatorNode];
		chain.push({ node: current, operator, right });
		current = skipParentheses(ctx, left);
	}
	let result = buildExpression(ctx, current);
	for (let index = chain.length - 1; index >= 0; index--) {
		const link = chain[index];
		result = createNode<BinaryExpression>(link.node, {
			kind: 'binaryExpression',
			operator: link.operator,
			left: result,
			right: buildExpression(ctx, link.right),
		});
	}
	return result;
}

/**
 * Builds a chain of AND or OR into one node. The parser nests a chain on the left, so the walk
 * follows the left operands in a loop. An operand that is the same operation in parentheses is merged too.
 */
function buildBooleanChain(
	ctx: BuildContext,
	node: CstNodes['a_expr'],
	operator: 'AND' | 'OR',
): AndExpression | OrExpression {
	const production = `a_expr ${operator} a_expr` as const;
	const rights: OperatorNode[] = [];
	let current: CstNodes['a_expr' | 'b_expr' | 'c_expr'] = node;
	while (isProduction(ctx, current, production)) {
		rights.push(current.children[2]);
		current = skipParentheses(ctx, current.children[0]);
	}
	const kind = operator === 'AND' ? 'and' : 'or';
	const operands: Expression[] = [];
	const add = (operand: Expression): void => {
		if (operand.kind === kind) operands.push(...operand.operands);
		else operands.push(operand);
	};
	add(buildExpression(ctx, current));
	for (let index = rights.length - 1; index >= 0; index--) add(buildExpression(ctx, rights[index]));
	return createNode<AndExpression | OrExpression>(node, { kind, operands });
}

/** A minus before a numeric literal makes a negative literal, as in Postgres. */
function negate(node: OperatorNode, operand: Expression): Expression {
	if (operand.kind === 'integerLiteral') {
		return createNode<IntegerLiteral>(node, { kind: 'integerLiteral', value: -operand.value });
	}
	if (operand.kind === 'numericLiteral') {
		const value = operand.value.startsWith('-') ? operand.value.slice(1) : `-${operand.value}`;
		return createNode<NumericLiteral>(node, { kind: 'numericLiteral', value });
	}
	return createNode<UnaryExpression>(node, { kind: 'unaryExpression', operator: ['-'], operand });
}

export function buildNormalForm(ctx: BuildContext, node: CstNodes['unicode_normal_form']): NormalForm {
	return wordOf(ctx.source, node) as NormalForm;
}

/** True for `WITH UNIQUE [KEYS]` in json_key_uniqueness_constraint_opt. */
export function buildHasUniqueKeys(node: CstNodes['json_key_uniqueness_constraint_opt']): boolean {
	return hasToken(node, 'WITH');
}

function buildPrimaryExpression(ctx: BuildContext, node: CstNodes['c_expr']): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'columnref':
			return buildColumnReference(ctx, nodeAt(matched, 0));
		case 'AexprConst':
			return buildConstant(ctx, nodeAt(matched, 0));
		case 'PARAM opt_indirection': {
			const token = tokenAt(matched, 0);
			const parameter = createNode<Parameter>(token, { kind: 'parameter', number: Number(valueOf(ctx.source, token)) });
			return withIndirection(ctx, node, parameter, childOf(matched, 'opt_indirection'));
		}
		case 'case_expr':
		case 'func_expr':
		case 'explicit_row':
		case 'implicit_row':
			return buildExpression(ctx, nodeAt(matched, 0));
		case 'select_with_parens':
			return createNode<ScalarSubquery>(node, {
				kind: 'scalarSubquery',
				query: buildSelectStatement(ctx, nodeAt(matched, 0)),
			});
		case 'select_with_parens indirection': {
			const query = nodeAt(matched, 0);
			const subquery = createNode<ScalarSubquery>(query, {
				kind: 'scalarSubquery',
				query: buildSelectStatement(ctx, query),
			});
			return withIndirection(ctx, node, subquery, childOf(matched, 'indirection'));
		}
		case 'EXISTS select_with_parens':
			return createNode<ExistsExpression>(node, {
				kind: 'exists',
				query: buildSelectStatement(ctx, childOf(matched, 'select_with_parens')),
			});
		case 'ARRAY select_with_parens':
			return createNode<ArraySubquery>(node, {
				kind: 'arraySubquery',
				query: buildSelectStatement(ctx, childOf(matched, 'select_with_parens')),
			});
		case 'ARRAY array_expr':
			return buildArray(ctx, childOf(matched, 'array_expr'), node);
		case 'GROUPING ( expr_list )':
			return createNode<GroupingExpression>(node, {
				kind: 'grouping',
				arguments: buildExpressionList(ctx, childOf(matched, 'expr_list')),
			});
	}
	throw unexpectedNode(node);
}

function buildArray(
	ctx: BuildContext,
	node: CstNodes['array_expr'],
	cst: CstNodes['c_expr' | 'array_expr'],
): ArrayConstructor {
	const list = findChild(node, 'expr_list');
	if (list !== null) {
		return createNode<ArrayConstructor>(cst, { kind: 'arrayConstructor', elements: buildExpressionList(ctx, list) });
	}
	const nested = findChild(node, 'array_expr_list');
	const elements = nested === null
		? []
		: childrenOfKind(nested, 'array_expr').map((item) => buildArray(ctx, item, item));
	return createNode<ArrayConstructor>(cst, { kind: 'arrayConstructor', elements });
}

function buildRow(ctx: BuildContext, node: CstNodes['explicit_row' | 'implicit_row' | 'row']): RowConstructor {
	const items: Expression[] = [];
	const list = findChild(node, 'expr_list');
	if (list !== null) items.push(...buildExpressionList(ctx, list));
	const last = findChild(node, 'a_expr');
	if (last !== null) items.push(buildExpression(ctx, last));
	return createNode<RowConstructor>(node, { kind: 'row', items });
}

/** Builds a when_clause. */
export function buildWhenClause(ctx: BuildContext, node: CstNodes['when_clause']): WhenClause {
	const [condition, result] = childrenOfKind(node, 'a_expr');
	return createNode<WhenClause>(node, {
		kind: 'whenClause',
		condition: buildExpression(ctx, condition),
		result: buildExpression(ctx, result),
	});
}

function buildCase(ctx: BuildContext, node: CstNodes['case_expr']): CaseExpression {
	return createNode<CaseExpression>(node, {
		kind: 'case',
		argument: buildOptionalExpression(ctx, childOf(node, 'case_arg')),
		whenClauses: childrenOfKind(childOf(node, 'when_clause_list'), 'when_clause').map((clause) =>
			buildWhenClause(ctx, clause)
		),
		defaultResult: buildOptionalExpression(ctx, childOf(node, 'case_default')),
	});
}

/** Builds one indirection_el. */
export function buildIndirectionStep(ctx: BuildContext, node: CstNodes['indirection_el']): IndirectionStep {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case '. attr_name':
			return createNode<FieldSelection>(node, { kind: 'fieldSelection', name: wordOf(ctx.source, nodeAt(matched, 1)) });
		case '. *':
			return createNode<AllFieldsSelection>(node, { kind: 'allFieldsSelection' });
		case '[ a_expr ]':
			return createNode<Subscript>(node, {
				kind: 'subscript',
				index: buildExpression(ctx, childOf(matched, 'a_expr')),
			});
		case '[ opt_slice_bound : opt_slice_bound ]': {
			const [lower, upper] = childrenOfKind(matched, 'opt_slice_bound');
			return createNode<Slice>(node, {
				kind: 'slice',
				lower: buildOptionalExpression(ctx, lower),
				upper: buildOptionalExpression(ctx, upper),
			});
		}
	}
	throw unexpectedNode(node);
}

/** The steps of indirection or opt_indirection. */
export function buildIndirectionSteps(
	ctx: BuildContext,
	node: CstNodes['opt_indirection' | 'indirection'],
): IndirectionStep[] {
	return childrenOfKind(node, 'indirection_el').map((step) => buildIndirectionStep(ctx, step));
}

function withIndirection(
	ctx: BuildContext,
	cst: CstNodes['c_expr'],
	base: Expression,
	indirection: CstNodes['opt_indirection' | 'indirection'],
): Expression {
	const path = buildIndirectionSteps(ctx, indirection);
	if (path.length === 0) return base;
	return createNode<Indirection>(cst, { kind: 'indirection', base, path });
}

/**
 * Builds a columnref. The names up to the first subscript form the column reference.
 * A `*` at the end gives `allColumns`. Steps after a subscript make an `indirection` node.
 */
function buildColumnReference(ctx: BuildContext, node: CstNodes['columnref']): Expression {
	const name = [wordOf(ctx.source, nodeAt(node, 0))];
	const indirection = findChild(node, 'indirection');
	const steps = indirection === null ? [] : childrenOfKind(indirection, 'indirection_el');
	let index = 0;
	let end = node.children[0].end;
	while (index < steps.length && productionOf(ctx, steps[index]) === '. attr_name') {
		name.push(wordOf(ctx.source, nodeAt(steps[index], 1)));
		end = steps[index].end;
		index++;
	}
	if (index === steps.length - 1 && productionOf(ctx, steps[index]) === '. *') {
		return createNode<AllColumns>(node, { kind: 'allColumns', qualifier: name });
	}
	const reference = createNodeAt<ColumnReference>(node, node.start, end, { kind: 'columnReference', name });
	if (index === steps.length) return reference;
	const path = steps.slice(index).map((step) => buildIndirectionStep(ctx, step));
	return createNode<Indirection>(node, { kind: 'indirection', base: reference, path });
}

function hexadecimalToBinary(digits: string): string {
	let bits = '';
	for (const digit of digits) bits += parseInt(digit, 16).toString(2).padStart(4, '0');
	return bits;
}

/** Builds a string literal from an Sconst node. */
export function buildStringLiteral(ctx: BuildContext, node: CstNodes['Sconst']): StringLiteral {
	return createNode<StringLiteral>(node, { kind: 'stringLiteral', value: wordOf(ctx.source, node) });
}

/** Builds an integer literal from an Iconst node. */
export function buildIntegerLiteral(ctx: BuildContext, node: CstNodes['Iconst']): IntegerLiteral {
	return createNode<IntegerLiteral>(node, { kind: 'integerLiteral', value: integerOf(ctx.source, node) });
}

/** Builds a numeric literal from an FCONST token. */
export function buildNumericLiteral(ctx: BuildContext, element: CstElement): NumericLiteral {
	return createNode<NumericLiteral>(element, {
		kind: 'numericLiteral',
		value: sourceText(ctx, element).replaceAll('_', ''),
	});
}

/** Builds an AexprConst. A typed literal such as `date '2020-01-01'` is a cast of a string literal. */
export function buildConstant(ctx: BuildContext, node: CstNodes['AexprConst' | 'zone_value']): Expression {
	const { text: production, matched } = matchProduction(ctx, node);
	switch (production) {
		case 'Iconst':
			return buildIntegerLiteral(ctx, nodeAt(matched, 0));
		case 'FCONST':
			return buildNumericLiteral(ctx, matched.children[0]);
		case 'Sconst':
			return buildStringLiteral(ctx, nodeAt(matched, 0));
		case 'BCONST':
			return createNode<BitStringLiteral>(node, {
				kind: 'bitStringLiteral',
				value: valueOf(ctx.source, tokenAt(matched, 0)),
			});
		case 'XCONST':
			return createNode<BitStringLiteral>(node, {
				kind: 'bitStringLiteral',
				value: hexadecimalToBinary(valueOf(ctx.source, tokenAt(matched, 0))),
			});
		case 'TRUE_P':
		case 'FALSE_P':
			return createNode<BooleanLiteral>(node, { kind: 'booleanLiteral', value: production === 'TRUE_P' });
		case 'NULL_P':
			return createNode<NullLiteral>(node, { kind: 'nullLiteral' });
	}
	const literal = buildStringLiteral(ctx, childOf(node, 'Sconst'));
	switch (production) {
		case 'func_name Sconst': {
			const [typeNode] = matched.children;
			return castOf(
				node,
				literal,
				buildTypeNameFromParts(typeNode, typeNode.start, typeNode.end, buildQualifiedName(ctx, typeNode), []),
			);
		}
		case 'func_name ( func_arg_list opt_sort_clause ) Sconst': {
			if (findFilledChild(matched, 'opt_sort_clause') !== null) throw unexpectedNode(node);
			const modifiers = childrenOfKind(childOf(matched, 'func_arg_list'), 'func_arg_expr').map((argument) => {
				if (!isProduction(ctx, argument, 'a_expr')) throw unexpectedNode(argument);
				return buildExpression(ctx, argument.children[0]);
			});
			return castOf(
				node,
				literal,
				buildTypeNameFromParts(
					node,
					node.start,
					matched.children[4].end,
					buildQualifiedName(ctx, matched.children[0]),
					modifiers,
				),
			);
		}
		case 'ConstTypename Sconst':
			return castOf(node, literal, buildConstantTypeName(ctx, matched.children[0], matched.children[0], [], null));
		case 'ConstInterval Sconst opt_interval': {
			const interval = buildInterval(ctx, childOf(matched, 'opt_interval'));
			return castOf(
				node,
				literal,
				buildConstantTypeName(ctx, matched.children[0], node, interval.modifiers, interval.fields),
			);
		}
		case 'ConstInterval ( Iconst ) Sconst':
			return castOf(
				node,
				literal,
				buildConstantTypeName(
					ctx,
					matched.children[0],
					node,
					[buildIntegerLiteral(ctx, childOf(matched, 'Iconst'))],
					null,
				),
			);
	}
	throw unexpectedNode(node);
}

function castOf(
	node: CstNodes['AexprConst' | 'zone_value'],
	expression: Expression,
	type: CastExpression['type'],
): CastExpression {
	return createNode<CastExpression>(node, { kind: 'cast', expression, type });
}
