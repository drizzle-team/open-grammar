import type { CstElement, CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import type { QualifiedName } from '../../../../../shared/ast/node.ts';
import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import { childOf, childrenOfKind, createNode, withRange, createNodeAt, findChild, findFilledChild, hasToken, isFilled, nodeAt, productionOf, tokenAt, unexpectedNode, valueOf, wordOf, type BuildContext } from '../cst.ts';
import type {
	AllColumns,
	Expression,
	FieldAccess,
	FunctionCall,
	IntervalUnit,
	RowConstructor,
	Slice,
	StarRename,
	StarReplace,
	StringLiteral,
	Subscript,
	TypeName,
	WhenClause,
} from '../types/expressions.ts';
import { attributeNames, buildQualifiedName } from './names.ts';
import { buildFunctionArguments, buildFunctionCall, callOf } from './functions.ts';
import { buildSelectStatement } from './queries.ts';
import { buildType, buildTypeList, keywordTypeName } from './types.ts';

/** The operator of a token, as DuckDB names it: `==` is `=`, and `!=` is `<>`. */
function operatorOf(ctx: BuildContext, element: CstElement): QualifiedName {
	if (element.type === 'node') {
		if (element.kind === 'qual_Op' || element.kind === 'qual_all_Op' || element.kind === 'subquery_Op' || element.kind === 'all_Op' || element.kind === 'MathOp') {
			const any = findChild(element, 'any_operator');
			if (any !== null) return anyOperatorOf(ctx, any);
			return operatorOf(ctx, element.children[0]);
		}
		throw unexpectedNode(element);
	}
	if (element.kind === 'NOT_EQUALS') return ['<>'];
	if (element.kind === 'DOUBLE_EQUALS') return ['='];
	return [ctx.source.slice(element.start, element.end)];
}

/** `any_operator`: `schema.op`, as in `OPERATOR(main.+)`. The list rule gives its names and the operator flat. */
function anyOperatorOf(ctx: BuildContext, node: CstNode): QualifiedName {
	return [...childrenOfKind(node, 'ColId').map((part) => wordOf(ctx, part)), ...operatorOf(ctx, childOf(node, 'all_Op'))];
}

/** A number literal from its digits. An integer that JavaScript cannot hold exactly is a `numericLiteral`. */
export function numberLiteral(ctx: BuildContext, cst: CstElement, text: string): Expression {
	const digits = text.replaceAll('_', '');
	if (/^-?\d+$/.test(digits) && Number.isSafeInteger(Number(digits))) return createNode(cst, 'integerLiteral', { value: Number(digits) });
	return createNode(cst, 'numericLiteral', { value: digits });
}

function tokenNumber(ctx: BuildContext, element: CstElement): Expression {
	return numberLiteral(ctx, element, ctx.source.slice(element.start, element.end));
}

/** `Sconst` and `SCONST` as a string literal. */
export function buildString(ctx: BuildContext, element: CstElement): StringLiteral {
	const token = element.type === 'token' ? element : tokenAt(element, 0);
	return createNode(element, 'stringLiteral', { value: valueOf(ctx.source, token) });
}

/** `Iconst`, `SignedIconst`, `NumericOnly` and `I_or_F_const`, with a sign before the number. */
export function buildSignedNumber(ctx: BuildContext, node: CstNode): Expression {
	const sign = node.children[0].type === 'token' && (node.children[0].kind === '-' || node.children[0].kind === '+') ? node.children[0].kind : '';
	let element: CstElement = node.children[node.children.length - 1];
	while (element.type === 'node') element = element.children[element.children.length - 1];
	const digits = ctx.source.slice(element.start, element.end);
	return numberLiteral(ctx, node, sign === '-' ? `-${digits}` : digits);
}

/** The negation of a number literal, or null for another expression. */
function negated(node: CstNode, operand: Expression): Expression | null {
	if (operand.kind === 'integerLiteral') return createNode(node, 'integerLiteral', { value: -operand.value });
	if (operand.kind === 'numericLiteral') return createNode(node, 'numericLiteral', { value: operand.value.startsWith('-') ? operand.value.slice(1) : `-${operand.value}` });
	return null;
}

const comparisonKinds = new Set(['<', '>', '=', 'LESS_EQUALS', 'GREATER_EQUALS', 'NOT_EQUALS', 'DOUBLE_EQUALS']);
const arithmeticKinds = new Set(['+', '-', '*', '/', '%', '^', 'INTEGER_DIVISION', 'POWER_OF', 'SINGLE_ARROW', 'DOUBLE_ARROW', 'BITWISE_OPERATOR', 'MATCH_OPERATOR', ...comparisonKinds]);

/**
 * The productions whose last operand an arrow after them takes in DuckDB 2.0: the operators that bind weaker than the
 * arrow on its left side. The CST groups `a = b -> c` as `(a = b) -> c`, as the legacy parser does, and DuckDB 2.0 as
 * `a = (b -> c)`.
 */
const weakerThanArrow = new Set([
	'a_expr OR a_expr',
	'a_expr AND a_expr',
	'NOT a_expr',
	'NOT_LA a_expr',
	'a_expr IS DISTINCT FROM a_expr',
	'a_expr IS NOT DISTINCT FROM a_expr',
	...[...comparisonKinds, 'MATCH_OPERATOR', 'GLOB', 'LIKE', 'ILIKE', 'SIMILAR TO'].map((operator) => `a_expr ${operator} a_expr`),
	...['NOT_LA GLOB', 'NOT_LA LIKE', 'NOT_LA ILIKE', 'NOT_LA SIMILAR TO', 'NOT_LA MATCH_OPERATOR'].map((operator) => `a_expr ${operator} a_expr`),
	...['LIKE', 'ILIKE', 'SIMILAR TO', 'NOT_LA LIKE', 'NOT_LA ILIKE', 'NOT_LA SIMILAR TO'].map((operator) => `a_expr ${operator} a_expr ESCAPE a_expr`),
	'a_expr BETWEEN opt_asymmetric b_expr AND a_expr',
	'a_expr NOT_LA BETWEEN opt_asymmetric b_expr AND a_expr',
	'a_expr BETWEEN SYMMETRIC b_expr AND a_expr',
	'a_expr NOT_LA BETWEEN SYMMETRIC b_expr AND a_expr',
]);

/** A copy of the node with another end, for a node that takes the arrow after it. */
function extendedTo<T extends Expression>(node: T, end: number): T {
	return withRange(node, node.start, end);
}

/** A copy of the node that starts at the offset, with the same change down its first operands, which start with it. */
function startingAt(node: Expression, start: number, stop: Expression): Expression {
	if (node === stop || node.start === start) return node;
	let copy: Expression;
	switch (node.kind) {
		case 'binaryExpression':
		case 'distinctFrom':
			copy = { ...node, left: startingAt(node.left, start, stop) };
			break;
		case 'like':
		case 'patternMatch':
		case 'between':
		case 'inList':
		case 'inExpression':
		case 'nullTest':
			copy = { ...node, expression: startingAt(node.expression, start, stop) };
			break;
		case 'and':
		case 'or':
			copy = { ...node, operands: [startingAt(node.operands[0], start, stop), ...node.operands.slice(1)] };
			break;
		default:
			copy = { ...node };
	}
	const result = { ...copy, start };
	Object.defineProperty(result, 'cst', { value: node.cst, enumerable: false, writable: false, configurable: false });
	return result;
}

/** True for an operator whose first operand is an expression of its rule, such as `a_expr = a_expr` or `a_expr IS NULL`. */
function hasFirstOperand(node: CstNode): boolean {
	const first = node.children[0];
	return node.kind === 'a_expr' && node.children.length > 1 && first.type === 'node' && first.kind === 'a_expr';
}

/** The deepest `->>` on the path of the first operands of a node, or null. */
function deepestDoubleArrow(ctx: BuildContext, node: CstNode): CstNode | null {
	let deepest: CstNode | null = null;
	for (let current = node; hasFirstOperand(current); current = nodeAt(current, 0)) {
		if (productionOf(ctx, current) === 'a_expr DOUBLE_ARROW a_expr') deepest = current;
	}
	return deepest;
}

/** Builds a node with an expression in place of one of its CST nodes. */
function buildWith(ctx: BuildContext, node: CstNode, replaced: CstElement, expression: Expression): Expression {
	ctx.overrides.set(replaced, expression);
	try {
		return buildExpression(ctx, node);
	} finally {
		ctx.overrides.delete(replaced);
	}
}

/**
 * The parts of a chain of arrows from the index on, with the grouping of DuckDB 2.0. The CST groups arrows as the legacy
 * parser does: `->` binds weakest and chains to the left. In DuckDB 2.0 the arrow takes the last operand of the
 * operators on its left that bind weaker, so `a = b -> c` is `a = (b -> c)`. Its body takes the rest of the chain, so
 * `a -> b AND c -> d` is `a -> (b AND (c -> d))`, but `a -> b -> c` is `(a -> b) -> c`, unless `->>` stands on the path of the first operands of the next
 * part: then the arrow binds as an operator, so `a -> b ->> c AND d -> e` is `((a -> b) ->> c) AND (d -> e)`.
 */
function buildArrowChain(ctx: BuildContext, parts: readonly CstNode[], index: number, leftExpression: Expression | null = null): Expression {
	const left = parts[index];
	if (index === parts.length - 1) return leftExpression ?? buildExpression(ctx, left);
	const weaker: CstNode[] = [];
	let operand = left;
	while (leftExpression === null && weakerThanArrow.has(productionOf(ctx, operand))) {
		weaker.push(operand);
		operand = nodeAt(operand, operand.children.length - 1);
	}
	const start = leftExpression?.start ?? operand.start;
	const operandExpression = (): Expression => leftExpression ?? buildExpression(ctx, operand);
	const next = parts[index + 1];
	const deepest = deepestDoubleArrow(ctx, next);
	let result: Expression;
	if (deepest !== null) {
		const first = nodeAt(deepest, 0);
		const lambda = createNodeAt(next, start, first.end, 'binaryExpression', { operator: ['->'], left: operandExpression(), right: buildExpression(ctx, first) });
		ctx.overrides.set(first, lambda);
		try {
			result = startingAt(buildArrowChain(ctx, parts, index + 1), start, lambda);
		} finally {
			ctx.overrides.delete(first);
		}
	} else if (index + 2 < parts.length && !weakerThanArrow.has(productionOf(ctx, next))) {
		// A body without a weaker operator ends at the next arrow, which takes the lambda as its left side: `a -> b -> c` is `(a -> b) -> c`.
		const lambda = createNodeAt(next, start, next.end, 'binaryExpression', { operator: ['->'], left: operandExpression(), right: buildExpression(ctx, next) });
		result = buildArrowChain(ctx, parts, index + 1, lambda);
	} else {
		const body = buildArrowChain(ctx, parts, index + 1);
		result = createNodeAt(next, start, body.end, 'binaryExpression', { operator: ['->'], left: operandExpression(), right: body });
	}
	for (let level = weaker.length - 1; level >= 0; level--) {
		const outer = weaker[level];
		result = extendedTo(buildWith(ctx, outer, outer.children[outer.children.length - 1], result), result.end);
	}
	return result;
}

/** A chain of arrows `a -> b -> c`, which the CST nests on the left, as its parts. */
function buildArrow(ctx: BuildContext, node: CstNode): Expression {
	const parts: CstNode[] = [];
	let current = node;
	while (productionOf(ctx, current) === 'a_expr SINGLE_ARROW a_expr' && !ctx.overrides.has(current)) {
		parts.unshift(nodeAt(current, 2));
		current = nodeAt(current, 0);
	}
	parts.unshift(current);
	return buildArrowChain(ctx, parts, 0);
}

/** The node under a chain of nodes with one child and of parentheses without indirection. */
function innerExpressionNode(ctx: BuildContext, node: CstNode): CstNode {
	let current = node;
	for (;;) {
		if (ctx.overrides.has(current)) return current;
		const text = productionOf(ctx, current);
		if ((current.kind === 'a_expr' || current.kind === 'b_expr') && text === 'c_expr') current = nodeAt(current, 0);
		else if (current.kind === 'c_expr' && text === 'd_expr') current = nodeAt(current, 0);
		else if (current.kind === 'c_expr' && text === 'indirection_expr_or_a_expr opt_extended_indirection' && current.children[1].end === current.children[1].start) current = nodeAt(current, 0);
		else if (current.kind === 'indirection_expr_or_a_expr' && text === '( a_expr )') current = nodeAt(current, 1);
		else if (current.kind === 'indirection_expr_or_a_expr' && text !== 'row') current = nodeAt(current, 0);
		else return current;
	}
}

/**
 * Builds an expression rule: `a_expr`, `b_expr`, `c_expr` and the rules below them. A chain of operators that the parser
 * nests on the left, such as `a + b + c`, AND, OR and casts, is a loop, so it builds at any length.
 */
export function buildExpression(ctx: BuildContext, element: CstElement): Expression {
	if (element.type === 'token') throw unexpectedNode(element);
	const node = innerExpressionNode(ctx, element);
	const override = ctx.overrides.get(node);
	if (override !== undefined) return override;
	const text = productionOf(ctx, node);
	if (text === 'a_expr SINGLE_ARROW a_expr') return buildArrow(ctx, node);
	if (isChainStep(node)) return buildLeftChain(ctx, node);
	if (text === 'a_expr AND a_expr' || text === 'a_expr OR a_expr') return buildLogicalChain(ctx, node, text === 'a_expr AND a_expr' ? 'and' : 'or');
	switch (node.kind) {
		case 'a_expr':
		case 'b_expr':
			return buildOperatorExpression(ctx, node, text);
		case 'c_expr':
			return buildIndirection(ctx, nodeAt(node, 0), node, childOf(node, 'opt_extended_indirection'));
		case 'd_expr':
			return buildPrimary(ctx, node, text);
		case 'indirection_expr_or_a_expr':
			return buildRow(ctx, nodeAt(node, 0));
		case 'indirection_expr':
			return buildIndirectionExpression(ctx, node, text);
		case 'AexprConst':
			return buildConstant(ctx, node, text);
		case 'columnref_opt_indirection':
			return buildColumnReference(ctx, node);
		case 'func_expr':
			return buildFunctionCall(ctx, node);
		case 'row':
		case 'qualified_row':
			return buildRow(ctx, node);
		case 'param_expr':
			return buildParameter(ctx, node);
		default:
			throw unexpectedNode(node);
	}
}

/** True for a node of a left chain: a binary operator other than the arrow, a cast or COLLATE. */
function isChainStep(node: CstNode): boolean {
	if ((node.kind !== 'a_expr' && node.kind !== 'b_expr') || node.children.length !== 3) return false;
	const [first, operator] = node.children;
	if (first.type !== 'node' || first.kind !== node.kind || operator.type !== 'token') return false;
	return (arithmeticKinds.has(operator.kind) && operator.kind !== 'SINGLE_ARROW') || operator.kind === 'TYPECAST' || operator.kind === 'COLLATE';
}

/**
 * A left-deep chain of binary operators, casts and COLLATE, in a loop: the parser nests `a + b + c` as `(a + b) + c`, which
 * can be 100,000 levels deep.
 */
function buildLeftChain(ctx: BuildContext, node: CstNode): Expression {
	const spine = [node];
	let base: Expression;
	for (;;) {
		const left = innerExpressionNode(ctx, nodeAt(spine[spine.length - 1], 0));
		if (ctx.overrides.has(left) || !isChainStep(left)) {
			base = buildExpression(ctx, left);
			break;
		}
		spine.push(left);
	}
	let result = base;
	for (let index = spine.length - 1; index >= 0; index--) result = buildChainStep(ctx, spine[index], result);
	return result;
}

/** One step of a left chain: the operator of the node with the operand already built. */
function buildChainStep(ctx: BuildContext, node: CstNode, left: Expression): Expression {
	const operator = tokenAt(node, 1);
	if (operator.kind === 'TYPECAST') return createNode(node, 'cast', { expression: left, type: buildType(ctx, nodeAt(node, 2)), isTry: false });
	if (operator.kind === 'COLLATE') return createNode(node, 'collate', { expression: left, collation: buildQualifiedName(ctx, nodeAt(node, 2)) });
	return createNode(node, 'binaryExpression', { operator: operatorOf(ctx, operator), left, right: buildExpression(ctx, nodeAt(node, 2)) });
}

/** A chain of AND or OR, flattened into one list, also through parentheses, as DuckDB does. The chain nests on the left, so the walk is a loop. */
function buildLogicalChain(ctx: BuildContext, node: CstNode, kind: 'and' | 'or'): Expression {
	const text = kind === 'and' ? 'a_expr AND a_expr' : 'a_expr OR a_expr';
	const rights: CstNode[] = [];
	let current = node;
	for (;;) {
		rights.push(nodeAt(current, 2));
		const left = innerExpressionNode(ctx, nodeAt(current, 0));
		if (left.kind !== 'a_expr' || productionOf(ctx, left) !== text || ctx.overrides.has(left)) {
			rights.push(nodeAt(current, 0));
			break;
		}
		current = left;
	}
	const operands: Expression[] = [];
	for (let index = rights.length - 1; index >= 0; index--) {
		const operand = buildExpression(ctx, rights[index]);
		if (operand.kind === kind) operands.push(...operand.operands);
		else operands.push(operand);
	}
	return createNode(node, kind, { operands });
}

function isNegated(node: CstNode): boolean {
	return hasToken(node, 'NOT_LA') || (hasToken(node, 'NOT') && node.children[0].type !== 'token');
}

/** The operators of a_expr and b_expr apart from the chains. */
function buildOperatorExpression(ctx: BuildContext, node: CstNode, text: string): Expression {
	const operand = (index: number): Expression => buildExpression(ctx, nodeAt(node, index));
	const expressions = node.children.filter((child): child is CstNode => child.type === 'node' && (child.kind === 'a_expr' || child.kind === 'b_expr'));
	switch (text) {
		case 'a_expr AT TIME ZONE a_expr':
			return createNode(node, 'atTimeZone', { expression: operand(0), zone: operand(4) });
		case '+ a_expr':
		case '+ b_expr':
		case '- a_expr':
		case '- b_expr': {
			const inner = operand(1);
			const isMinus = tokenAt(node, 0).kind === '-';
			if (isMinus) {
				const folded = negated(node, inner);
				if (folded !== null) return folded;
			}
			return createNode(node, 'unaryExpression', { operator: [isMinus ? '-' : '+'], operand: inner });
		}
		case 'qual_Op a_expr':
		case 'qual_Op b_expr':
		case 'BITWISE_OPERATOR a_expr':
		case 'BITWISE_OPERATOR b_expr':
		case 'DOUBLE_EQUALS a_expr':
		case 'DOUBLE_EQUALS b_expr':
		case 'FACTORIAL a_expr':
		case 'FACTORIAL b_expr':
		case 'MATCH_OPERATOR a_expr':
		case 'MATCH_OPERATOR b_expr':
			return createNode(node, 'unaryExpression', { operator: operatorOf(ctx, node.children[0]), operand: operand(1) });
		case 'a_expr qual_Op':
		case 'b_expr qual_Op':
		case 'a_expr BITWISE_OPERATOR':
		case 'b_expr BITWISE_OPERATOR':
		case 'a_expr FACTORIAL':
		case 'b_expr FACTORIAL':
		case 'a_expr MATCH_OPERATOR':
		case 'b_expr MATCH_OPERATOR':
			return createNode(node, 'postfixExpression', { operator: operatorOf(ctx, node.children[1]), operand: operand(0) });
		case 'a_expr qual_Op a_expr':
		case 'b_expr qual_Op b_expr':
			return createNode(node, 'binaryExpression', { operator: operatorOf(ctx, node.children[1]), left: operand(0), right: operand(2) });
		case 'NOT a_expr':
		case 'NOT_LA a_expr':
			return createNode(node, 'not', { operand: operand(1) });
		case 'a_expr GLOB a_expr':
		case 'a_expr NOT_LA GLOB a_expr':
			return createNode(node, 'patternMatch', { operator: 'glob', expression: buildExpression(ctx, expressions[0]), pattern: buildExpression(ctx, expressions[1]), escape: null, isNegated: isNegated(node) });
		case 'a_expr SIMILAR TO a_expr':
		case 'a_expr SIMILAR TO a_expr ESCAPE a_expr':
		case 'a_expr NOT_LA SIMILAR TO a_expr':
		case 'a_expr NOT_LA SIMILAR TO a_expr ESCAPE a_expr':
			return createNode(node, 'patternMatch', {
				operator: 'similarTo',
				expression: buildExpression(ctx, expressions[0]),
				pattern: buildExpression(ctx, expressions[1]),
				escape: expressions[2] === undefined ? null : buildExpression(ctx, expressions[2]),
				isNegated: isNegated(node),
			});
		case 'a_expr NOT_LA MATCH_OPERATOR a_expr':
			return createNode(node, 'not', { operand: createNodeAt(node, node.start, node.end, 'binaryExpression', { operator: operatorOf(ctx, node.children[2]), left: operand(0), right: operand(3) }) });
		case 'a_expr IS NULL_P':
		case 'a_expr ISNULL':
		case 'a_expr IS NOT NULL_P':
		case 'a_expr NOT NULL_P':
		case 'a_expr NOTNULL':
			return createNode(node, 'nullTest', { expression: operand(0), isNegated: hasToken(node, 'NOT', 'NOTNULL') });
		case 'a_expr IS TRUE_P':
		case 'a_expr IS NOT TRUE_P':
		case 'a_expr IS FALSE_P':
		case 'a_expr IS NOT FALSE_P':
		case 'a_expr IS UNKNOWN':
		case 'a_expr IS NOT UNKNOWN':
			return createNode(node, 'booleanTest', { expression: operand(0), value: hasToken(node, 'TRUE_P') ? 'true' : hasToken(node, 'FALSE_P') ? 'false' : 'unknown', isNegated: hasToken(node, 'NOT') });
		case 'a_expr IS DISTINCT FROM a_expr':
		case 'a_expr IS NOT DISTINCT FROM a_expr':
		case 'b_expr IS DISTINCT FROM b_expr':
		case 'b_expr IS NOT DISTINCT FROM b_expr':
			return createNode(node, 'distinctFrom', { left: operand(0), right: buildExpression(ctx, expressions[1]), isNegated: hasToken(node, 'NOT') });
		case 'a_expr IS OF ( type_list )':
		case 'a_expr IS NOT OF ( type_list )':
		case 'b_expr IS OF ( type_list )':
		case 'b_expr IS NOT OF ( type_list )':
			return createNode(node, 'isOfType', { expression: operand(0), types: buildTypeList(ctx, childOf(node, 'type_list')), isNegated: hasToken(node, 'NOT') });
		case 'row OVERLAPS row':
			return createNode(node, 'overlaps', { left: buildRow(ctx, nodeAt(node, 0)) as RowConstructor, right: buildRow(ctx, nodeAt(node, 2)) as RowConstructor });
		case 'LAMBDA name_list SINGLE_COLON a_expr':
			return createNode(node, 'lambda', { parameters: childrenOfKind(childOf(node, 'name_list'), 'name').map((name) => wordOf(ctx, name)), body: operand(3) });
		case 'DEFAULT':
			return createNode(node, 'default', {});
		case 'COLUMNS ( a_expr )':
			return createNode(node, 'columns', { expression: operand(2) });
		case 'UNPACK ( a_expr )':
			return createNode(node, 'unpack', { expression: operand(2) });
		case '* COLUMNS ( a_expr )':
			return createNode(node, 'unpack', { expression: createNodeAt(node, node.children[1].start, node.end, 'columns', { expression: operand(3) }) });
		case '* opt_except_list opt_replace_list opt_rename_list':
		case 'ColId . * opt_except_list opt_replace_list opt_rename_list':
			return buildStar(ctx, node);
	}
	if (text.includes('LIKE')) {
		return createNode(node, 'like', {
			expression: buildExpression(ctx, expressions[0]),
			pattern: buildExpression(ctx, expressions[1]),
			escape: expressions[2] === undefined ? null : buildExpression(ctx, expressions[2]),
			isNegated: isNegated(node),
			isCaseInsensitive: hasToken(node, 'ILIKE'),
		});
	}
	if (text.includes('BETWEEN')) {
		return createNode(node, 'between', {
			expression: buildExpression(ctx, expressions[0]),
			lower: buildExpression(ctx, expressions[1]),
			upper: buildExpression(ctx, expressions[2]),
			isNegated: isNegated(node),
			isSymmetric: hasToken(node, 'SYMMETRIC'),
		});
	}
	if (text === 'a_expr IN_P in_expr' || text === 'a_expr NOT_LA IN_P in_expr') return buildIn(ctx, node, operand(0), hasToken(node, 'NOT_LA'));
	if (text.startsWith('a_expr subquery_Op sub_type')) return buildQuantified(ctx, node, operand(0));
	throw unexpectedNode(node);
}

/** `x [NOT] IN ...`. */
function buildIn(ctx: BuildContext, node: CstNode, expression: Expression, isNegatedIn: boolean): Expression {
	const list = childOf(node, 'in_expr');
	const text = productionOf(ctx, list);
	switch (text) {
		case 'select_with_parens':
			return createNode(node, 'inSubquery', { expression, query: buildSelectStatement(ctx, nodeAt(list, 0)), isNegated: isNegatedIn });
		case '( expr_list_opt_comma )':
			return createNode(node, 'inList', { expression, values: buildExpressionList(ctx, childOf(list, 'expr_list_opt_comma')), isNegated: isNegatedIn });
		case '( )':
			return createNode(node, 'inList', { expression, values: [], isNegated: isNegatedIn });
		default:
			return createNode(node, 'inExpression', { expression, list: buildExpression(ctx, nodeAt(list, 0)), isNegated: isNegatedIn });
	}
}

const likeOperators: Readonly<Record<string, string>> = { LIKE: '~~', ILIKE: '~~*', GLOB: '~~~' };

/** `x op ANY (...)` and `x op ALL (...)`. */
function buildQuantified(ctx: BuildContext, node: CstNode, expression: Expression): Expression {
	const operatorNode = childOf(node, 'subquery_Op');
	const words = operatorNode.children.filter((child): child is CstToken => child.type === 'token');
	let operator: QualifiedName;
	if (words.length > 0 && likeOperators[words[words.length - 1].kind] !== undefined) {
		const base = likeOperators[words[words.length - 1].kind];
		operator = [words[0].kind === 'NOT_LA' ? `!${base}` : base];
	} else {
		operator = operatorOf(ctx, operatorNode);
	}
	const quantifier = hasToken(childOf(node, 'sub_type'), 'ALL') ? 'all' : 'any';
	const query = findChild(node, 'select_with_parens');
	return createNode(node, 'quantifiedComparison', {
		expression,
		operator,
		quantifier,
		query: query === null ? null : buildSelectStatement(ctx, query),
		list: query === null ? buildExpression(ctx, nodeAt(node, 4)) : null,
	});
}

/** The names of `except_name`, `a.b.c`. */
function exceptName(ctx: BuildContext, node: CstNode): QualifiedName {
	return childrenOfKind(node, 'ColIdOrString').map((part) => wordOf(ctx, part));
}

/** `*` and `t.*` with EXCLUDE, REPLACE and RENAME. */
function buildStar(ctx: BuildContext, node: CstNode): AllColumns {
	const qualifier = findChild(node, 'ColId');
	const except = findFilledChild(node, 'opt_except_list');
	const exclude: QualifiedName[] = [];
	if (except !== null) {
		const list = childOf(except, 'except_list');
		const names = findChild(list, 'except_name_list_opt_comma');
		const items = names === null ? [childOf(list, 'except_name')] : childrenOfKind(childOf(names, 'except_name_list'), 'except_name');
		for (const item of items) exclude.push(exceptName(ctx, item));
	}
	const replace: StarReplace[] = [];
	const replaceList = findFilledChild(node, 'opt_replace_list');
	if (replaceList !== null) {
		const list = findChild(replaceList, 'replace_list_opt_comma');
		const items = list === null ? [childOf(replaceList, 'replace_list_el')] : childrenOfKind(childOf(list, 'replace_list'), 'replace_list_el');
		for (const item of items) replace.push(createNode(item, 'starReplace', { expression: buildExpression(ctx, nodeAt(item, 0)), name: wordOf(ctx, childOf(item, 'ColId')) }));
	}
	const rename: StarRename[] = [];
	const renameList = findFilledChild(node, 'opt_rename_list');
	if (renameList !== null) {
		const list = findChild(renameList, 'rename_list_opt_comma');
		const items = list === null ? [childOf(renameList, 'rename_list_el')] : childrenOfKind(childOf(list, 'rename_list'), 'rename_list_el');
		for (const item of items) rename.push(createNode(item, 'starRename', { column: exceptName(ctx, childOf(item, 'except_name')), name: wordOf(ctx, childOf(item, 'ColId')) }));
	}
	return createNode(node, 'allColumns', { qualifier: qualifier === null ? [] : [wordOf(ctx, qualifier)], exclude, replace, rename });
}

/** `d_expr`. */
function buildPrimary(ctx: BuildContext, node: CstNode, text: string): Expression {
	switch (text) {
		case 'select_with_parens':
			return createNode(node, 'scalarSubquery', { query: buildSelectStatement(ctx, nodeAt(node, 0)) });
		case 'select_with_parens indirection': {
			const query = nodeAt(node, 0);
			const base: Expression = createNode(query, 'scalarSubquery', { query: buildSelectStatement(ctx, query) });
			return applySteps(ctx, base, childOf(node, 'indirection'), 'indirection_el');
		}
		case 'EXISTS select_with_parens':
			return createNode(node, 'exists', { query: buildSelectStatement(ctx, nodeAt(node, 1)) });
		case 'grouping_or_grouping_id ( expr_list_opt_comma )':
			return createNode(node, 'grouping', { arguments: buildExpressionList(ctx, childOf(node, 'expr_list_opt_comma')) });
		case 'grouping_or_grouping_id ( )':
			return createNode(node, 'grouping', { arguments: [] });
		default:
			return buildExpression(ctx, nodeAt(node, 0));
	}
}

/** `ColId` and `ColId indirection`: the names up to the first subscript are the column, and the steps after it apply to it. */
function buildColumnReference(ctx: BuildContext, node: CstNode): Expression {
	const name: string[] = [wordOf(ctx, nodeAt(node, 0))];
	const indirection = findChild(node, 'indirection');
	if (indirection === null) return createNode(node, 'columnReference', { name });
	const steps = childrenOfKind(indirection, 'indirection_el');
	let index = 0;
	for (; index < steps.length; index++) {
		const attribute = findChild(steps[index], 'attr_name');
		if (attribute === null) break;
		name.push(wordOf(ctx, attribute));
	}
	const end = index === 0 ? node.children[0].end : steps[index - 1].end;
	let result: Expression = createNodeAt(node, node.start, end, 'columnReference', { name });
	for (; index < steps.length; index++) result = applyStep(ctx, result, steps[index], node.start);
	return result;
}

/** The steps of an `indirection` or `opt_extended_indirection` after a built expression. */
function applySteps(ctx: BuildContext, base: Expression, list: CstNode, itemKind: string): Expression {
	let result = base;
	for (const step of childrenOfKind(list, itemKind)) result = applyStep(ctx, result, step, base.start);
	return result;
}

function optionalBound(ctx: BuildContext, node: CstNode | undefined): Expression | null {
	return node === undefined || node.children.length === 0 ? null : buildExpression(ctx, nodeAt(node, 0));
}

/**
 * One step of an indirection: `.name` is a field, `.name(arguments)` a method call, which is a call with the expression as
 * its first argument, `[i]` a subscript and `[a:b]` or `[a:b:c]` a slice.
 */
function applyStep(ctx: BuildContext, base: Expression, step: CstNode, start: number): Expression {
	const attribute = findChild(step, 'attr_name');
	if (attribute !== null) {
		const argumentsNode = findChild(step, 'opt_func_arguments');
		if (argumentsNode === null || argumentsNode.children.length === 0) return createNodeAt(step, start, step.end, 'fieldAccess', { expression: base, field: wordOf(ctx, attribute) });
		return createNodeAt(step, start, step.end, 'functionCall', callOf(ctx, argumentsNode, [wordOf(ctx, attribute)], [base]));
	}
	const bounds = step.children.filter((child): child is CstNode => child.type === 'node');
	if (bounds.length === 1 && bounds[0].kind === 'a_expr') return createNodeAt(step, start, step.end, 'subscript', { expression: base, index: buildExpression(ctx, bounds[0]) });
	const hasDashStep = hasToken(step, '-');
	return createNodeAt(step, start, step.end, 'slice', {
		expression: base,
		lower: optionalBound(ctx, bounds[0]),
		upper: hasDashStep ? null : optionalBound(ctx, bounds[1]),
		step: optionalBound(ctx, hasDashStep ? bounds[1] : bounds[2]),
	});
}

/** `c_expr` with its extended indirection. */
function buildIndirection(ctx: BuildContext, head: CstNode, node: CstNode, steps: CstNode): Expression {
	const base = buildExpression(ctx, head);
	return applySteps(ctx, base, steps, 'extended_indirection_el');
}

/** `row`, `qualified_row` and `( a_expr )`. */
function buildRow(ctx: BuildContext, node: CstNode): Expression {
	const text = productionOf(ctx, node);
	switch (text) {
		case 'qualified_row':
			return buildRow(ctx, nodeAt(node, 0));
		case 'ROW ( expr_list_opt_comma )':
			return createNode(node, 'row', { items: buildExpressionList(ctx, childOf(node, 'expr_list_opt_comma')) });
		case 'ROW ( )':
			return createNode(node, 'row', { items: [] });
		case '( expr_list , a_expr )':
			return createNode(node, 'row', { items: [...buildExpressionList(ctx, childOf(node, 'expr_list')), buildExpression(ctx, childOf(node, 'a_expr'))] });
		case '( expr_list , )':
			return createNode(node, 'row', { items: buildExpressionList(ctx, childOf(node, 'expr_list')) });
		default:
			return buildExpression(ctx, node);
	}
}

/** `indirection_expr`. */
function buildIndirectionExpression(ctx: BuildContext, node: CstNode, text: string): Expression {
	switch (text) {
		case 'param_expr':
			return buildParameter(ctx, nodeAt(node, 0));
		case 'struct_expr': {
			const struct = nodeAt(node, 0);
			const list = findChild(struct, 'dict_arguments_opt_comma');
			const items = list === null ? [] : childrenOfKind(childOf(list, 'dict_arguments'), 'dict_arg');
			return createNode(struct, 'structLiteral', {
				fields: items.map((item) => createNode(item, 'structField', { name: wordOf(ctx, childOf(item, 'ColIdOrString')), value: buildExpression(ctx, childOf(item, 'a_expr')) })),
			});
		}
		case 'map_expr': {
			const map = nodeAt(node, 0);
			const list = findFilledChild(childOf(map, 'opt_map_arguments_opt_comma'), 'map_arguments_opt_comma');
			const items = list === null ? [] : childrenOfKind(childOf(list, 'map_arguments'), 'map_arg');
			return createNode(map, 'mapLiteral', {
				entries: items.map((item) => createNode(item, 'mapEntry', { key: buildExpression(ctx, nodeAt(item, 0)), value: buildExpression(ctx, nodeAt(item, 2)) })),
			});
		}
		case 'func_expr':
			return buildFunctionCall(ctx, nodeAt(node, 0));
		case 'case_expr':
			return buildCase(ctx, nodeAt(node, 0));
		case 'list_expr':
			return createNode(nodeAt(node, 0), 'listLiteral', { items: buildOptionalExpressionList(ctx, childOf(nodeAt(node, 0), 'opt_expr_list_opt_comma')) });
		case 'list_comprehension': {
			const comprehension = nodeAt(node, 0);
			const expressions = comprehension.children.filter((child): child is CstNode => child.type === 'node' && (child.kind === 'a_expr' || child.kind === 'c_expr'));
			return createNode(comprehension, 'listComprehension', {
				expression: buildExpression(ctx, expressions[0]),
				variables: childrenOfKind(childOf(comprehension, 'name_list'), 'name').map((name) => wordOf(ctx, name)),
				list: buildExpression(ctx, expressions[1]),
				condition: expressions[2] === undefined ? null : buildExpression(ctx, expressions[2]),
			});
		}
		case 'ARRAY select_with_parens':
			return createNode(node, 'arraySubquery', { query: buildSelectStatement(ctx, nodeAt(node, 1)) });
		case 'ARRAY [ opt_expr_list_opt_comma ]':
			return createNode(node, 'arrayConstructor', { elements: buildOptionalExpressionList(ctx, childOf(node, 'opt_expr_list_opt_comma')) });
		case '# ICONST':
			return createNode(node, 'positionalReference', { index: Number(ctx.source.slice(node.children[1].start, node.children[1].end)) });
		default:
			throw unexpectedNode(node);
	}
}

/** `?`, `?2`, `$2` and `$name`. */
function buildParameter(ctx: BuildContext, node: CstNode): Expression {
	const parameter = ctx.parameters.get(node.start);
	if (parameter === undefined) throw unexpectedNode(node);
	return createNode(node, 'parameter', { number: parameter.number, name: parameter.name });
}

function buildCase(ctx: BuildContext, node: CstNode): Expression {
	const argument = childOf(node, 'case_arg');
	const fallback = childOf(node, 'case_default');
	return createNode(node, 'case', {
		argument: argument.children.length === 0 ? null : buildExpression(ctx, nodeAt(argument, 0)),
		whenClauses: childrenOfKind(childOf(node, 'when_clause_list'), 'when_clause').map((clause) =>
			createNode(clause, 'whenClause', { condition: buildExpression(ctx, nodeAt(clause, 1)), result: buildExpression(ctx, nodeAt(clause, 3)) }),
		),
		defaultResult: fallback.children.length === 0 ? null : buildExpression(ctx, nodeAt(fallback, 1)),
	});
}

const intervalUnits: Readonly<Record<string, IntervalUnit>> = {
	year_keyword: 'year',
	month_keyword: 'month',
	day_keyword: 'day',
	hour_keyword: 'hour',
	minute_keyword: 'minute',
	second_keyword: 'second',
	millisecond_keyword: 'millisecond',
	microsecond_keyword: 'microsecond',
	week_keyword: 'week',
	quarter_keyword: 'quarter',
	decade_keyword: 'decade',
	century_keyword: 'century',
	millennium_keyword: 'millennium',
};

/** The unit of `opt_interval`, such as `dayToSecond` for `DAY TO SECOND`, or null for an empty node. */
export function intervalUnitOf(node: CstNode): IntervalUnit | null {
	const units = node.children.filter((child): child is CstNode => child.type === 'node').map((child) => intervalUnits[child.kind]);
	if (units.length === 0) return null;
	if (units.length === 1) return units[0];
	return `${units[0]}To${units[1][0].toUpperCase()}${units[1].slice(1)}` as IntervalUnit;
}

/** A cast of a string to a type, for a typed literal such as `DATE 'x'`. */
function typedLiteral(ctx: BuildContext, node: CstNode, value: CstNode, type: TypeName): Expression {
	return createNode(node, 'cast', { expression: buildString(ctx, value), type, isTry: false });
}

/** `AexprConst`. */
function buildConstant(ctx: BuildContext, node: CstNode, text: string): Expression {
	switch (text) {
		case 'Iconst':
		case 'FCONST':
			return tokenNumber(ctx, node);
		case 'Sconst opt_indirection': {
			const value = childOf(node, 'Sconst');
			const literal = buildString(ctx, value);
			return applySteps(ctx, literal, childOf(node, 'opt_indirection'), 'indirection_el');
		}
		case 'BCONST':
			return createNode(node, 'bitStringLiteral', { value: valueOf(ctx.source, tokenAt(node, 0)) });
		case 'XCONST':
			return createNode(node, 'hexStringLiteral', { value: valueOf(ctx.source, tokenAt(node, 0)) });
		case 'TRUE_P':
		case 'FALSE_P':
			return createNode(node, 'booleanLiteral', { value: text === 'TRUE_P' });
		case 'NULL_P':
			return createNode(node, 'nullLiteral', {});
		case 'func_name Sconst': {
			const name = childOf(node, 'func_name');
			return typedLiteral(ctx, node, childOf(node, 'Sconst'), createNode(name, 'typeName', { name: buildFunctionName(ctx, name), modifiers: [] }));
		}
		case 'func_name ( func_arg_list opt_sort_clause opt_ignore_nulls ) Sconst': {
			const name = childOf(node, 'func_name');
			const modifiers = buildFunctionArguments(ctx, childOf(node, 'func_arg_list')).map((argument) => {
				if (argument.kind === 'namedArgument') throw new AstBuildError('A modifier of a type has no name.');
				return argument;
			});
			const type = createNodeAt(name, name.start, node.children[node.children.length - 2].end, 'typeName', { name: buildFunctionName(ctx, name), modifiers });
			return typedLiteral(ctx, node, childOf(node, 'Sconst'), type);
		}
		case 'ConstTypename Sconst':
			return typedLiteral(ctx, node, childOf(node, 'Sconst'), keywordTypeName(ctx, nodeAt(childOf(node, 'ConstTypename'), 0)));
		case 'ConstInterval Sconst opt_interval':
		case 'ConstInterval Iconst opt_interval':
		case 'ConstInterval ( a_expr ) opt_interval': {
			const unit = intervalUnitOf(childOf(node, 'opt_interval'));
			const valueNode = findChild(node, 'Sconst') ?? findChild(node, 'Iconst') ?? childOf(node, 'a_expr');
			const value = valueNode.kind === 'Sconst' ? buildString(ctx, valueNode) : valueNode.kind === 'Iconst' ? tokenNumber(ctx, valueNode) : buildExpression(ctx, valueNode);
			if (unit !== null) return createNode(node, 'interval', { value, unit });
			const interval = childOf(node, 'ConstInterval');
			return createNode(node, 'cast', { expression: value, type: createNode(interval, 'typeName', { name: ['INTERVAL'], modifiers: [] }), isTry: false });
		}
		default:
			throw unexpectedNode(node);
	}
}

/** `func_name`: a word, or a name with an indirection, as in `main.f` or `x.f`. */
export function buildFunctionName(ctx: BuildContext, node: CstNode): QualifiedName {
	const indirection = findChild(node, 'indirection');
	return indirection === null ? [wordOf(ctx, node)] : [wordOf(ctx, nodeAt(node, 0)), ...attributeNames(ctx, indirection)];
}

/** `func_name` of a call whose indirection holds a subscript: `a.b[1].f` is the method `f` of the expression `a.b[1]`. */
export function methodTargetOf(ctx: BuildContext, node: CstNode): { readonly target: Expression; readonly name: string } | null {
	const indirection = findChild(node, 'indirection');
	if (indirection === null) return null;
	const steps = childrenOfKind(indirection, 'indirection_el');
	if (steps.every((step) => findChild(step, 'attr_name') !== null)) return null;
	const last = steps[steps.length - 1];
	const attribute = findChild(last, 'attr_name');
	if (attribute === null) throw new AstBuildError('A function name cannot end with a subscript.');
	const name: string[] = [wordOf(ctx, nodeAt(node, 0))];
	let index = 0;
	for (; index < steps.length - 1; index++) {
		const part = findChild(steps[index], 'attr_name');
		if (part === null) break;
		name.push(wordOf(ctx, part));
	}
	let target: Expression = createNodeAt(node, node.start, index === 0 ? node.children[0].end : steps[index - 1].end, 'columnReference', { name });
	for (; index < steps.length - 1; index++) target = applyStep(ctx, target, steps[index], node.start);
	return { target, name: wordOf(ctx, attribute) };
}

/** `expr_list` and `expr_list_opt_comma`. */
export function buildExpressionList(ctx: BuildContext, node: CstNode): Expression[] {
	const list = node.kind === 'expr_list' ? node : childOf(node, 'expr_list');
	return childrenOfKind(list, 'a_expr').map((item) => buildExpression(ctx, item));
}

/** `opt_expr_list_opt_comma`. */
export function buildOptionalExpressionList(ctx: BuildContext, node: CstNode): Expression[] {
	return isFilled(node) ? buildExpressionList(ctx, nodeAt(node, 0)) : [];
}

/** The expression of a node with an optional expression, such as `where_clause` or `DROP DEFAULT`, or null when it has none. */
export function buildOptionalExpression(ctx: BuildContext, node: CstNode | null): Expression | null {
	if (node === null || node.children.length === 0) return null;
	const expression = node.children.find((child): child is CstNode => child.type === 'node' && (child.kind === 'a_expr' || child.kind === 'b_expr' || child.kind === 'c_expr'));
	return expression === undefined ? null : buildExpression(ctx, expression);
}

