import type { CstElement, CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { createImpliedNode, productionOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { createNodeOf, createNodeOfAt, findNode, findToken, hasPart, isNodePart, isTokenPart, itemsOf, nodeAfter, nodeOf, nodePartsOf, onlyToken, partsOf, tokenPartsOf, type BuildContext } from '../cst.ts';
import type {
	ColumnTransformer,
	ColumnsMatcher,
	Expression,
	FrameBound,
	FunctionArgument,
	FunctionCall,
	IntervalUnit,
	Lambda,
	LambdaParameter,
	QueryParameter,
	SortItem,
	WhenClause,
	WindowFrame,
	WindowReference,
	WindowSpecification,
	WithFill,
} from '../types/expressions.ts';
import { buildNumber, buildStringToken, nameOf, stringOfToken } from './names.ts';
import { buildQueryInBrackets, buildSettingList } from './queries.ts';
import { buildDataType } from './types.ts';

/** A node of the expression rules, which the loop of `buildExpression` walks. */
const expressionRules: ReadonlySet<string> = new Set(['expression', 'between_bound', 'between_frame_value']);

const arithmeticOperators: Readonly<Record<string, string>> = { '+': '+', '-': '-', '*': '*', '/': '/', '%': '%', MOD: '%', DIV: 'DIV', CONCAT: '||', PIPE: '|' };

const comparisonOperators: Readonly<Record<string, string>> = { '=': '=', NOT_EQUALS: '<>', '<': '<', '>': '>', LESS_OR_EQUALS: '<=', GREATER_OR_EQUALS: '>=', SPACESHIP: '<=>' };

const matchOperators: Readonly<Record<string, string>> = { REGEXP: '~', TILDE: '~', TILDE_ASTERISK: '~*', NOT_TILDE: '!~', NOT_TILDE_ASTERISK: '!~*' };

/** The number token of an operand that is a number alone, which a minus before it folds into, or null. */
function numberOf(element: CstElement | undefined): CstToken | null {
	let current = element;
	while (current !== undefined && current.type === 'node' && current.children.length === 1) current = current.children[0];
	return current !== undefined && current.type === 'token' && current.kind === 'NUMBER' ? current : null;
}

/** The word inf, infinity or nan of an operand alone, in lower case, or null. */
function infinityOf(ctx: BuildContext, element: CstElement | undefined): string | null {
	let current = element;
	while (current !== undefined && current.type === 'node' && current.children.length === 1) current = current.children[0];
	if (current === undefined || current.type !== 'token' || current.kind === 'QUOTED_IDENT') return null;
	const text = ctx.source.slice(current.start, current.end);
	return /^(inf|infinity|nan)$/i.test(text) ? text.toLowerCase() : null;
}

/** A cast of a number, `1::Int8`, which a minus before it folds into: `-1::Int8` casts the number -1. */
function castOfNumber(element: CstElement | undefined): CstNode | null {
	let current = element;
	while (current !== undefined && current.type === 'node' && current.children.length === 1) current = current.children[0];
	if (!isNodePart(current, 'operand')) return null;
	const [base, cast] = current.children;
	return isTokenPart(cast, 'DOUBLE_COLON') && numberOf(base) !== null ? current : null;
}

interface Frame {
	readonly node: CstNode;
	readonly parts: readonly CstElement[];
}

/** The part that a chain continues in, or -1 for a node that `buildLeaf` builds. */
function spineOf(ctx: BuildContext, node: CstNode, parts: readonly CstElement[]): number {
	const [first, second] = parts;
	if (node.kind === 'operand') return isNodePart(first, 'operand') ? 0 : -1;
	if (isNodePart(first) && expressionRules.has(first.kind) && parts.length >= 2) return isTokenPart(second, 'ARROW') ? -1 : 0;
	if (parts.length === 2 && isTokenPart(first, 'NOT', '+')) return 1;
	if (parts.length === 2 && isTokenPart(first, '-')) return numberOf(second) !== null || castOfNumber(second) !== null || infinityOf(ctx, second) !== null ? -1 : 1;
	return -1;
}

/** The element of brackets that holds an expression alone, without an alias or an order, or null. */
function plainElementOf(node: CstNode): CstNode | null {
	if (node.kind !== 'bracket_element' && node.kind !== 'element' && node.kind !== 'special_element') return null;
	if (node.children.length !== 1) return null;
	const child = node.children[0];
	if (isNodePart(child, 'element')) return plainElementOf(child);
	return isNodePart(child, 'expression') ? child : null;
}

function logicalOperatorOf(frame: Frame): 'and' | 'or' | null {
	if (frame.parts.length !== 3 || !isNodePart(frame.parts[0])) return null;
	if (isTokenPart(frame.parts[1], 'AND')) return 'and';
	if (isTokenPart(frame.parts[1], 'OR')) return 'or';
	return null;
}

/**
 * Builds an expression from `expression`, `between_bound`, `operand` and the elements of brackets. The parser nests a chain
 * of operators on the left, such as `a + b + c` or `a.b.c[1]::T`, and the chain can be very long. So the walk goes down
 * the chain and through redundant brackets in a loop, and builds the operators on the way back.
 */
export function buildExpression(ctx: BuildContext, node: CstNode): Expression {
	const frames: Frame[] = [];
	let current = node;
	for (;;) {
		const plain = plainElementOf(current);
		if (plain !== null) {
			current = plain;
			continue;
		}
		if (!expressionRules.has(current.kind) && current.kind !== 'operand') break;
		const parts = partsOf(current);
		if (parts.length === 1 && isNodePart(parts[0]) && (expressionRules.has(parts[0].kind) || parts[0].kind === 'operand')) {
			current = parts[0];
			continue;
		}
		if (current.kind === 'operand' && parts.length === 3 && isTokenPart(parts[0], '(') && isNodePart(parts[1], 'bracket_element') && isTokenPart(parts[2], ')')) {
			const inner = plainElementOf(parts[1]);
			if (inner !== null) {
				current = inner;
				continue;
			}
		}
		const spine = spineOf(ctx, current, parts);
		if (spine < 0) break;
		frames.push({ node: current, parts });
		current = parts[spine] as CstNode;
	}
	let result = buildLeaf(ctx, current);
	for (let index = frames.length - 1; index >= 0; index--) {
		let frame = frames[index];
		const logical = logicalOperatorOf(frame);
		if (logical === null) {
			result = buildFrame(ctx, frame, result);
			continue;
		}
		const operands = [result];
		for (;;) {
			operands.push(buildExpression(ctx, frame.parts[2] as CstNode));
			if (index === 0 || logicalOperatorOf(frames[index - 1]) !== logical) break;
			frame = frames[--index];
		}
		result = createNodeOf(frame.node, { kind: logical, operands });
	}
	return result;
}

/** The node of a chain whose first operand is already built. */
function buildFrame(ctx: BuildContext, frame: Frame, operand: Expression): Expression {
	const { node, parts } = frame;
	if (node.kind === 'operand') return buildPostfix(ctx, node, parts, operand);
	const [first, second] = parts;
	const last = parts[parts.length - 1];
	if (isTokenPart(first, 'NOT')) return createNodeOf(node, { kind: 'not', operand });
	if (isTokenPart(first, '+')) return operand;
	if (isTokenPart(first, '-')) return createNodeOf(node, { kind: 'unaryExpression', operator: ['-'], operand });
	if (isTokenPart(second, 'QUESTION')) {
		return createNodeOf(node, { kind: 'conditional', condition: operand, result: buildExpression(ctx, parts[2] as CstNode), alternative: buildExpression(ctx, last as CstNode) });
	}
	if (isTokenPart(second, 'IS')) {
		const isNegated = parts.some((part) => isTokenPart(part, 'NOT'));
		if (isTokenPart(last, 'TRUE', 'FALSE')) return createNodeOf(node, { kind: 'booleanTest', expression: operand, value: last.kind === 'TRUE', isNegated });
		if (hasPart(node, 'DISTINCT')) {
			const right = buildExpression(ctx, last as CstNode);
			const quantified = quantifiedArrayOf(right);
			if (quantified !== null) return createNodeOf(node, { kind: 'arrayComparison', left: operand, operator: isNegated ? 'IS NOT DISTINCT FROM' : 'IS DISTINCT FROM', quantifier: quantified.quantifier, array: quantified.array, escape: null });
			return createNodeOf(node, { kind: 'distinctFrom', left: operand, right, isNegated });
		}
		return createNodeOf(node, { kind: 'nullTest', expression: operand, isNegated });
	}
	if (isTokenPart(second, 'BETWEEN', 'NOT_BETWEEN')) {
		const lower = buildExpression(ctx, nodeOf(node, 'between_bound'));
		return createNodeOf(node, { kind: 'between', expression: operand, lower, upper: buildExpression(ctx, last as CstNode), isNegated: second.kind === 'NOT_BETWEEN' });
	}
	if (isTokenPart(second, 'AT')) {
		const zone = isTokenPart(last, 'LOCAL') ? null : buildExpression(ctx, last as CstNode);
		return createNodeOf(node, { kind: 'atTimeZone', expression: operand, zone });
	}
	if (isNodePart(second, 'comparison_operator')) return buildComparison(ctx, node, parts, operand);
	if (isNodePart(second, 'match_operator')) return buildMatch(ctx, node, parts, operand);
	if (second.type === 'token' && Object.hasOwn(arithmeticOperators, second.kind)) {
		return createNodeOf(node, { kind: 'binaryExpression', operator: [arithmeticOperators[second.kind]], left: operand, right: buildExpression(ctx, parts[2] as CstNode) });
	}
	throw unexpectedNode(node);
}

function buildComparison(ctx: BuildContext, node: CstNode, parts: readonly CstElement[], left: Expression): Expression {
	const operator = comparisonOperators[onlyToken(parts[1]).kind];
	const right = parts[2];
	if (isTokenPart(right, 'ANY', 'ALL', 'SOME')) {
		const quantifier = right.kind === 'ALL' ? 'all' : 'any';
		const query = parts[3];
		if (isNodePart(query, 'select_with_parens')) return createNodeOf(node, { kind: 'subqueryComparison', left, operator, quantifier, query: buildQueryInBrackets(ctx, query) });
		return createNodeOf(node, { kind: 'arrayComparison', left, operator, quantifier, array: buildExpression(ctx, parts[4] as CstNode), escape: null });
	}
	const rightExpression = buildExpression(ctx, right as CstNode);
	if (operator === '<=>') return createNodeOf(node, { kind: 'distinctFrom', left, right: rightExpression, isNegated: true });
	return createNodeOf(node, { kind: 'binaryExpression', operator: [operator], left, right: rightExpression });
}

/** The operand of an expression below the chains of one child. */
function innerOperand(element: CstElement): CstNode | null {
	let current = element;
	for (;;) {
		if (current.type !== 'node') return null;
		if (current.kind === 'operand' && current.children.length !== 1) return current;
		const plain = plainElementOf(current);
		if (plain !== null) {
			current = plain;
			continue;
		}
		if (current.children.length !== 1) return null;
		current = current.children[0];
		if (current.type === 'node' && current.kind === 'operand' && current.children.length === 1 && isNodePart(current.children[0], 'select_with_parens')) return current;
	}
}

function buildMatch(ctx: BuildContext, node: CstNode, parts: readonly CstElement[], left: Expression): Expression {
	const words = tokenPartsOf(parts[1] as CstNode).map((token) => token.kind);
	const isNegated = words.includes('NOT_LA');
	const right = parts[2] as CstNode;
	if (words.includes('IN')) {
		const isGlobal = words.includes('GLOBAL_LA');
		const operand = innerOperand(right);
		if (operand !== null) {
			const children = operand.children;
			if (children.length === 1 && isNodePart(children[0], 'select_with_parens')) {
				return createNodeOf(node, { kind: 'inSubquery', expression: left, query: buildQueryInBrackets(ctx, children[0]), isNegated, isGlobal });
			}
			if (isTokenPart(children[0], '(')) {
				const values = bracketItemsOf(operand).map((item) => buildBracketElement(ctx, item));
				return createNodeOf(node, { kind: 'inList', expression: left, values, isNegated, isGlobal });
			}
		}
		return createNodeOf(node, { kind: 'inExpression', expression: left, set: buildExpression(ctx, right), isNegated, isGlobal });
	}
	const pattern = buildExpression(ctx, right);
	const quantified = quantifiedArrayOf(pattern);
	if (quantified !== null) {
		const operator = words.map((word) => (word === 'NOT_LA' ? 'NOT' : (matchOperators[word] ?? word))).join(' ');
		return createNodeOf(node, { kind: 'arrayComparison', left, operator, quantifier: quantified.quantifier, array: quantified.array, escape: escapeOf(ctx, parts) });
	}
	if (words.includes('LIKE') || words.includes('ILIKE')) {
		const escapeToken = parts[4];
		const escape = isTokenPart(escapeToken, 'STRING') ? buildStringToken(ctx, escapeToken) : null;
		return createNodeOf(node, { kind: 'like', expression: left, pattern, escape, isNegated, isCaseInsensitive: words.includes('ILIKE') });
	}
	if (words.includes('SIMILAR')) return createNodeOf(node, { kind: 'similarTo', expression: left, pattern, isNegated });
	const operator = matchOperators[words[0]];
	if (operator === undefined) throw unexpectedNode(node);
	return createNodeOf(node, { kind: 'binaryExpression', operator: [operator], left, right: pattern });
}

/**
 * `SOME(array)` and `ALL(array)` after a comparison or a match: ClickHouse reads them as quantifiers of the array, and
 * `x LIKE ALL(a)` is true when x matches each pattern of a. ANY there is the function any.
 */
function quantifiedArrayOf(expression: Expression): { quantifier: 'any' | 'all'; array: Expression } | null {
	if (expression.kind !== 'functionCall' || expression.name.length !== 1 || expression.arguments.length !== 1) return null;
	const name = expression.name[0].toUpperCase();
	const [array] = expression.arguments;
	if ((name !== 'SOME' && name !== 'ALL') || array.kind === 'settingsArgument' || expression.isDistinct || expression.parameters !== null || expression.over !== null || expression.filter !== null) return null;
	return { quantifier: name === 'ALL' ? 'all' : 'any', array };
}

function escapeOf(ctx: BuildContext, parts: readonly CstElement[]): Expression | null {
	const token = parts[4];
	return isTokenPart(token, 'STRING') ? buildStringToken(ctx, token) : null;
}

/** The `bracket_element` items of an operand in round brackets, in order. */
function bracketItemsOf(operand: CstNode): CstNode[] {
	const items: CstNode[] = [];
	for (const child of operand.children) {
		if (isNodePart(child, 'bracket_element')) items.push(child);
		else if (child.type === 'node') items.push(...nodePartsOf(child, 'bracket_element'));
	}
	return items;
}

/** The steps after an operand: `.name`, `.1`, `.*`, `[i]` and `::T`. */
function buildPostfix(ctx: BuildContext, node: CstNode, parts: readonly CstElement[], base: Expression): Expression {
	const second = parts[1];
	const third = parts[2];
	if (isTokenPart(second, 'DOUBLE_COLON')) return createNodeOf(node, { kind: 'cast', expression: base, type: buildDataType(ctx, third as CstNode), isTry: false });
	if (isTokenPart(second, '[')) {
		const index = isNodePart(third, 'expression') ? buildExpression(ctx, third) : null;
		return createNodeOf(node, { kind: 'arrayElement', expression: base, index });
	}
	if (!isTokenPart(second, '.')) throw unexpectedNode(node);
	if (isNodePart(third, 'name')) {
		const name = nameOf(ctx, third);
		if (base.kind === 'queryParameter') return createNodeOf(node, { kind: 'columnReference', name: [ctx.source.slice(base.start, base.end).replace(/\s+/g, ''), name] });
		if (base.kind === 'columnReference') return createNodeOf(node, { kind: 'columnReference', name: [...base.name, name] });
		return createNodeOf(node, { kind: 'tupleElement', expression: base, index: null, name });
	}
	if (isNodePart(third, 'query_parameter')) {
		const text = ctx.source.slice(third.start, third.end).replace(/\s+/g, '');
		if (base.kind === 'columnReference') return createNodeOf(node, { kind: 'columnReference', name: [...base.name, text] });
		return createNodeOf(node, { kind: 'tupleElement', expression: base, index: null, name: text });
	}
	if (isTokenPart(third, 'NUMBER')) return createNodeOf(node, { kind: 'tupleElement', expression: base, index: Number(ctx.source.slice(third.start, third.end).replaceAll('_', '')), name: null });
	if (isTokenPart(third, '-')) {
		const number = parts[3] as CstToken;
		return createNodeOf(node, { kind: 'tupleElement', expression: base, index: -Number(ctx.source.slice(number.start, number.end)), name: null });
	}
	if (isTokenPart(third, '*')) {
		const transformers = buildTransformers(ctx, findNode(node, 'column_transformers'));
		if (base.kind !== 'columnReference') return createNodeOf(node, { kind: 'tupleExpansion', expression: base, transformers });
		return createNodeOf(node, { kind: 'allColumns', qualifier: base.name, transformers });
	}
	if (isNodePart(third, 'columns_matcher')) {
		const matcher = buildColumnsMatcher(ctx, third, base.kind === 'columnReference' ? base.name : []);
		return createNodeOfAt(node, node.start, node.end, { ...matcher, kind: 'columnsMatcher' });
	}
	if (isTokenPart(third, ':', '^', 'AT_SIGN')) {
		const operator = third.kind === 'AT_SIGN' ? '@' : third.kind === ':' ? ':' : '^';
		return createNodeOf(node, { kind: 'subcolumn', expression: base, operator, name: nameOf(ctx, parts[3]) });
	}
	throw unexpectedNode(node);
}

/** The value of the node where no chain continues. */
function buildLeaf(ctx: BuildContext, node: CstNode): Expression {
	switch (node.kind) {
		case 'expression':
		case 'between_bound':
		case 'between_frame_value':
			return buildPrefixLeaf(ctx, node);
		case 'operand':
			return buildOperand(ctx, node);
		case 'bracket_element':
		case 'element':
		case 'special_element':
			return buildElementExpression(ctx, node);
		case 'constant':
			return buildConstant(ctx, node);
		case 'name': {
			const token = onlyToken(node);
			const text = ctx.source.slice(token.start, token.end);
			// The parser of ClickHouse reads the words inf, infinity and nan as numbers.
			if (token.kind !== 'QUOTED_IDENT' && /^(inf|infinity|nan)$/i.test(text)) return createNodeOf(node, { kind: 'numericLiteral', value: text.toLowerCase() });
			return createNodeOf(node, { kind: 'columnReference', name: [nameOf(ctx, node)] });
		}
		case 'function_call':
			return buildFunctionCall(ctx, node);
		case 'special_function':
			return buildSpecialFunction(ctx, node);
		case 'query_parameter':
			return buildQueryParameter(ctx, node);
		case 'case_expression':
			return buildCase(ctx, node);
		case 'interval_expression':
			return buildInterval(ctx, node);
		case 'columns_matcher':
			return buildColumnsMatcher(ctx, node, []);
		case 'select_with_parens':
			return createNodeOf(node, { kind: 'scalarSubquery', query: buildQueryInBrackets(ctx, node) });
	}
	throw unexpectedNode(node);
}

/** A lambda, or a minus folded into a number or the cast of a number. */
function buildPrefixLeaf(ctx: BuildContext, node: CstNode): Expression {
	const parts = partsOf(node);
	if (isTokenPart(parts[1], 'ARROW')) return buildLambda(ctx, node, parts);
	if (isTokenPart(parts[0], '-')) {
		const number = numberOf(parts[1]);
		if (number !== null) return buildNumber(ctx, number, true, node.start);
		const word = infinityOf(ctx, parts[1]);
		if (word !== null) return createNodeOf(node, { kind: 'numericLiteral', value: `-${word}` });
		const cast = castOfNumber(parts[1]);
		if (cast !== null) {
			const value = buildNumber(ctx, numberOf(cast.children[0]) as CstToken, true, node.start);
			return createNodeOf(node, { kind: 'cast', expression: value, type: buildDataType(ctx, cast.children[2] as CstNode), isTry: false });
		}
	}
	throw unexpectedNode(node);
}

/** `x -> body` or `(x, y) -> body`. A grammar check accepts only names, each with an optional alias, on the left. */
function buildLambda(ctx: BuildContext, node: CstNode, parts: readonly CstElement[]): Lambda {
	const left = parts[0] as CstNode;
	const operand = innerOperand(left);
	const items = operand !== null && isTokenPart(operand.children[0], '(') ? bracketItemsOf(operand) : [left];
	const parameters = items.map((item): LambdaParameter => {
		const element = item.kind === 'bracket_element' ? (item.children[0] as CstNode) : item;
		const asToken = element.kind === 'element' ? findToken(element, 'AS') : null;
		const value = buildExpression(ctx, asToken === null ? element : (element.children[0] as CstNode));
		if (value.kind !== 'columnReference') throw unexpectedNode(item);
		const name = value.name.join('.');
		return createNodeOf(item, { kind: 'lambdaParameter', name, alias: asToken === null ? null : nameOf(ctx, element.children[2]) });
	});
	return createNodeOf(node, { kind: 'lambda', parameters, body: buildExpression(ctx, parts[2] as CstNode) });
}

function buildConstant(ctx: BuildContext, node: CstNode): Expression {
	const [first, second] = node.children;
	if (isNodePart(first, 'string_constant')) return buildStringToken(ctx, onlyToken(first));
	if (first.type !== 'token') throw unexpectedNode(node);
	switch (first.kind) {
		case 'NUMBER':
			return buildNumber(ctx, first, false);
		case 'NULL':
			return createNodeOf(node, { kind: 'nullLiteral' });
		case 'TRUE':
		case 'FALSE':
			return createNodeOf(node, { kind: 'booleanLiteral', value: first.kind === 'TRUE' });
		case 'DATE':
		case 'TIMESTAMP':
			return createNodeOf(node, { kind: 'typedLiteral', type: first.kind === 'DATE' ? 'date' : 'timestamp', value: stringOfToken(ctx, second as CstToken) });
	}
	throw unexpectedNode(node);
}

function buildOperand(ctx: BuildContext, node: CstNode): Expression {
	const children = node.children;
	const [first, second] = children;
	if (children.length === 1 && first.type === 'node') return buildLeaf(ctx, first);
	if (isTokenPart(first, 'DOUBLE_AT')) return createNodeOf(node, { kind: 'systemVariable', name: nameOf(ctx, second) });
	if (isTokenPart(first, '*')) return createNodeOf(node, { kind: 'allColumns', qualifier: [], transformers: buildTransformers(ctx, findNode(node, 'column_transformers')) });
	if (isTokenPart(first, 'EXISTS')) return createNodeOf(node, { kind: 'exists', query: buildQueryInBrackets(ctx, second as CstNode) });
	if (isTokenPart(first, '(')) {
		const items = bracketItemsOf(node);
		const hasComma = children.some((child) => isTokenPart(child, ','));
		if (items.length === 1 && !hasComma) return buildBracketElement(ctx, items[0]);
		return createNodeOf(node, { kind: 'row', items: items.map((item) => buildBracketElement(ctx, item)) });
	}
	if (isTokenPart(first, '[') || isTokenPart(first, 'ARRAY')) {
		const list = findNode(node, 'element_list');
		return createNodeOf(node, { kind: 'arrayLiteral', elements: itemsOf(list, 'element').map((item) => buildElementExpression(ctx, item)) });
	}
	throw unexpectedNode(node);
}

/** An item in round brackets: an expression, an expression with an alias, or an order of the key of a table. */
function buildBracketElement(ctx: BuildContext, node: CstNode): Expression {
	const parts = partsOf(node);
	if (parts.length === 2 && isNodePart(parts[1], 'sort_direction')) {
		return createNodeOf(node, { kind: 'orderedKey', expression: buildExpression(ctx, parts[0] as CstNode), direction: directionOf(parts[1]) ?? 'asc' });
	}
	return buildElementExpression(ctx, node);
}

/** An element that must be an expression: `expr` or `expr AS name`, and in the calls with keywords `expr name`. */
export function buildElementExpression(ctx: BuildContext, node: CstNode): Expression {
	const argument = buildElement(ctx, node);
	if (argument.kind === 'settingsArgument') throw unexpectedNode(node);
	return argument;
}

/** An `element`: an expression, `expr AS name`, or `SETTINGS ...` among the arguments of a table function. */
export function buildElement(ctx: BuildContext, node: CstNode): FunctionArgument {
	const child = node.children[0];
	if (node.kind !== 'element' && isNodePart(child, 'element')) {
		if (node.children.length === 1) return buildElement(ctx, child);
	}
	if (isTokenPart(child, 'SETTINGS')) return createNodeOf(node, { kind: 'settingsArgument', settings: buildSettingList(ctx, nodeOf(node, 'setting_list')) });
	if (node.children.length === 1) return buildExpression(ctx, node);
	const parts = partsOf(node);
	const value = buildExpression(ctx, parts[0] as CstNode);
	const aliasPart = parts[parts.length - 1];
	return createNodeOf(node, { kind: 'aliasedExpression', expression: value, alias: nameOf(ctx, aliasPart) });
}

/** The items of an `element_list` as arguments. */
export function buildElementList(ctx: BuildContext, node: CstNode | null): FunctionArgument[] {
	return itemsOf(node, 'element').map((item) => buildElement(ctx, item));
}

/** The items of an `element_list` as expressions. */
export function buildExpressionElements(ctx: BuildContext, node: CstNode | null): Expression[] {
	return itemsOf(node, 'element').map((item) => buildElementExpression(ctx, item));
}

/** The items of an `expression_list`. */
export function buildExpressionList(ctx: BuildContext, node: CstNode | null): Expression[] {
	return itemsOf(node, 'expression').map((item) => buildExpression(ctx, item));
}

export function buildQueryParameter(ctx: BuildContext, node: CstNode): QueryParameter {
	return createNodeOf(node, { kind: 'queryParameter', name: nameOf(ctx, nodeOf(node, 'name')), type: buildDataType(ctx, nodeOf(node, 'data_type')) });
}

function buildColumnsMatcher(ctx: BuildContext, node: CstNode, qualifier: readonly string[]): ColumnsMatcher {
	const list = itemsOf(findNode(node, 'element_list'), 'element');
	const transformers = buildTransformers(ctx, findNode(node, 'column_transformers'));
	const only = list.length === 1 ? numberOrString(list[0]) : null;
	if (only !== null && only.kind === 'STRING') return createNodeOf(node, { kind: 'columnsMatcher', qualifier, pattern: stringOfToken(ctx, only), columns: [], transformers });
	return createNodeOf(node, { kind: 'columnsMatcher', qualifier, pattern: null, columns: list.map((item) => buildElementExpression(ctx, item)), transformers });
}

/** The string or number token of an element that is a literal alone, or null. */
function numberOrString(element: CstElement): CstToken | null {
	let current = element;
	while (current.type === 'node' && current.children.length === 1) current = current.children[0];
	return current.type === 'token' && (current.kind === 'STRING' || current.kind === 'NUMBER') ? current : null;
}

export function buildTransformers(ctx: BuildContext, node: CstNode | null): ColumnTransformer[] {
	return itemsOf(node, 'column_transformer').map((item) => buildTransformer(ctx, item));
}

function buildTransformer(ctx: BuildContext, node: CstNode): ColumnTransformer {
	const parts = partsOf(node);
	const [first, second] = parts;
	const isStrict = hasPart(node, 'STRICT');
	if (isTokenPart(first, 'APPLY')) {
		if (isTokenPart(second, '(')) {
			const [item, prefix] = itemsOf(findNode(node, 'element_list'), 'element').map((element) => buildElementExpression(ctx, element));
			return createNodeOf(node, { kind: 'columnsApply', function: item, prefix: prefix ?? null });
		}
		const name = second as CstNode;
		const third = parts[2];
		if (isTokenPart(third, 'ARROW')) {
			const parameter = createNodeOf(name, { kind: 'lambdaParameter', name: nameOf(ctx, name), alias: null });
			const lambda = createNodeOfAt(node, name.start, node.end, { kind: 'lambda', parameters: [parameter], body: buildExpression(ctx, parts[3] as CstNode) });
			return createNodeOf(node, { kind: 'columnsApply', function: lambda, prefix: null });
		}
		if (isTokenPart(third, '(')) {
			const call: FunctionCall = createNodeOfAt(node, name.start, node.end, {
				kind: 'functionCall',
				name: [nameOf(ctx, name)],
				arguments: [],
				hasStar: false,
				isDistinct: false,
				over: null,
				parameters: buildElementList(ctx, findNode(node, 'element_list')),
				filter: null,
				nullTreatment: null,
			});
			return createNodeOf(node, { kind: 'columnsApply', function: call, prefix: null });
		}
		return createNodeOf(node, { kind: 'columnsApply', function: createNodeOf(name, { kind: 'columnReference', name: [nameOf(ctx, name)] }), prefix: null });
	}
	if (isTokenPart(first, 'EXCEPT')) {
		const value = parts.find((part) => isNodePart(part, 'name') || isTokenPart(part, 'STRING'));
		if (isTokenPart(value, 'STRING')) return createNodeOf(node, { kind: 'columnsExcept', isStrict, columns: [], pattern: stringOfToken(ctx, value) });
		if (isNodePart(value, 'name')) return createNodeOf(node, { kind: 'columnsExcept', isStrict, columns: [createNodeOf(value, { kind: 'columnReference', name: [nameOf(ctx, value)] })], pattern: null });
		return createNodeOf(node, { kind: 'columnsExcept', isStrict, columns: buildExpressionElements(ctx, findNode(node, 'element_list')), pattern: null });
	}
	if (isTokenPart(first, 'REPLACE')) {
		const replacements = itemsOf(findNode(node, 'replace_list'), 'replace_item').map((item) =>
			createNodeOf(item, { kind: 'columnReplacement', expression: buildExpression(ctx, item.children[0] as CstNode), name: nameOf(ctx, item.children[2]) }),
		);
		return createNodeOf(node, { kind: 'columnsReplace', isStrict, replacements });
	}
	if (isTokenPart(first, 'LIKE', 'ILIKE')) return createNodeOf(node, { kind: 'columnsLike', pattern: stringOfToken(ctx, second as CstToken), isCaseInsensitive: first.kind === 'ILIKE' });
	throw unexpectedNode(node);
}

/**
 * A call: `f(args)`, `f(params)(args)` or `f(query)`, with FILTER, RESPECT NULLS or IGNORE NULLS and OVER. `f(*)` has the
 * star and no arguments. ALL before the arguments adds nothing.
 */
export function buildFunctionCall(ctx: BuildContext, node: CstNode): FunctionCall {
	const head = nodeOf(node, 'function_head');
	const name = [nameOf(ctx, nodeOf(head, 'name'))];
	const lists = nodePartsOf(head, 'function_arguments');
	const query = findNode(head, 'leading_select');
	const last = lists[lists.length - 1];
	let args: FunctionArgument[] = [];
	let hasStar = false;
	if (query !== null) {
		args = [createNodeOf(query, { kind: 'scalarSubquery', query: buildQueryInBrackets(ctx, query) })];
	} else {
		const items = itemsOf(findNode(last, 'element_list'), 'element');
		hasStar = items.length === 1 && isBareStar(items[0]);
		args = hasStar ? [] : mergeLambdaParameters(items, items.map((item) => buildElement(ctx, item)));
	}
	const filter = findNode(node, 'function_filter');
	const nulls = findNode(node, 'nulls_action');
	const over = findNode(node, 'over_clause');
	return createNodeOf(node, {
		kind: 'functionCall',
		name,
		arguments: args,
		hasStar,
		isDistinct: last !== undefined && hasPart(last, 'DISTINCT'),
		over: over === null ? null : buildOver(ctx, over),
		parameters: lists.length === 2 ? buildElementList(ctx, findNode(lists[0], 'element_list')) : null,
		filter: filter === null ? null : buildExpression(ctx, nodeOf(filter, 'expression')),
		nullTreatment: nulls === null ? null : hasPart(nulls, 'RESPECT') ? 'respect' : 'ignore',
	});
}

/**
 * The arguments with the names before a lambda as its parameters: ClickHouse reads `arrayMap(x, y -> x + y, a, b)` as a
 * lambda of x and y. The grammar reads `x` there as an argument.
 */
function mergeLambdaParameters(elements: readonly CstNode[], args: FunctionArgument[]): FunctionArgument[] {
	// A lambda in brackets keeps the names before it as arguments.
	const index = args.findIndex((argument, position) => argument.kind === 'lambda' && argument.start === elements[position].start);
	if (index <= 0) return args;
	const names = args.slice(0, index);
	if (!names.every((argument) => argument.kind === 'columnReference')) return args;
	const lambda = args[index] as Lambda;
	const parameters = names.map((argument) => createNodeOf(argument.cst, { kind: 'lambdaParameter', name: (argument as { name: readonly string[] }).name.join('.'), alias: null }));
	const merged = createNodeOfAt(lambda.cst, names[0].start, lambda.end, { kind: 'lambda', parameters: [...parameters, ...lambda.parameters], body: lambda.body });
	return [merged, ...args.slice(index + 1)];
}

/** True for an element that is `*` alone, without a qualifier and transformers. */
function isBareStar(element: CstNode): boolean {
	let current: CstElement = element;
	while (current.type === 'node' && current.children.length === 1) current = current.children[0];
	return current.type === 'token' && current.kind === '*';
}

function buildOver(ctx: BuildContext, node: CstNode): WindowSpecification | WindowReference {
	const name = findNode(node, 'name');
	if (name !== null && node.children.length === 2) return createNodeOf(name, { kind: 'windowReference', name: nameOf(ctx, name) });
	return buildWindowSpecification(ctx, nodeOf(node, 'window_specification'));
}

export function buildWindowSpecification(ctx: BuildContext, node: CstNode): WindowSpecification {
	const name = findNode(node, 'name');
	const partition = findNode(node, 'element_list');
	const order = findNode(node, 'order_by_list');
	const frame = findNode(node, 'window_frame');
	return createNodeOf(node, {
		kind: 'windowSpecification',
		referenceName: name === null ? null : nameOf(ctx, name),
		partitionBy: buildExpressionElements(ctx, partition),
		orderBy: order === null ? [] : buildSortItems(ctx, order),
		frame: frame === null ? null : buildWindowFrame(ctx, frame),
	});
}

/** A frame with one bound has the implied end CURRENT ROW. */
function buildWindowFrame(ctx: BuildContext, node: CstNode): WindowFrame {
	const unitToken = tokenPartsOf(node)[0];
	const unit = unitToken.kind === 'ROWS' ? 'rows' : unitToken.kind === 'RANGE' ? 'range' : 'groups';
	const bounds = nodePartsOf(node, 'frame_bound').map((bound) => buildFrameBound(ctx, bound));
	const endBound = bounds[1] ?? createImpliedNode<FrameBound>(node, { kind: 'frameBound', boundType: 'currentRow', offset: null });
	return createNodeOf(node, { kind: 'windowFrame', unit, startBound: bounds[0], endBound });
}

function buildFrameBound(ctx: BuildContext, node: CstNode): FrameBound {
	const words = tokenPartsOf(node).map((token) => token.kind);
	const value = findNode(node, 'between_frame_value');
	if (words.includes('UNBOUNDED')) return createNodeOf(node, { kind: 'frameBound', boundType: words.includes('PRECEDING') ? 'unboundedPreceding' : 'unboundedFollowing', offset: null });
	if (words.includes('CURRENT')) return createNodeOf(node, { kind: 'frameBound', boundType: 'currentRow', offset: null });
	return createNodeOf(node, { kind: 'frameBound', boundType: words.includes('PRECEDING') ? 'preceding' : 'following', offset: value === null ? null : buildExpression(ctx, value) });
}

export function directionOf(node: CstNode | null | CstElement): 'asc' | 'desc' | null {
	if (node === null) return null;
	const token = onlyToken(node);
	return token.kind === 'DESC' || token.kind === 'DESCENDING' ? 'desc' : 'asc';
}

/** The items of an `order_by_list` that is no ORDER BY ALL. */
export function buildSortItems(ctx: BuildContext, node: CstNode): SortItem[] {
	return itemsOf(node, 'order_by_element').map((item) => buildSortItem(ctx, item));
}

export function buildSortItem(ctx: BuildContext, node: CstNode): SortItem {
	const nulls = nodeAfter(node, 'NULLS');
	const nullsToken = partsOf(node).find((part) => isTokenPart(part, 'FIRST', 'LAST'));
	const collation = partsOf(node).find((part) => isTokenPart(part, 'STRING'));
	const fill = findNode(node, 'with_fill');
	return createNodeOf(node, {
		kind: 'sortItem',
		expression: buildElementExpression(ctx, nodeOf(node, 'element')),
		direction: directionOf(findNode(node, 'sort_direction')),
		nulls: nulls === null && nullsToken === undefined ? null : isTokenPart(nullsToken, 'FIRST') ? 'first' : 'last',
		collation: isTokenPart(collation, 'STRING') ? stringOfToken(ctx, collation) : null,
		fill: fill === null ? null : buildWithFill(ctx, fill),
	});
}

function buildWithFill(ctx: BuildContext, node: CstNode): WithFill {
	const after = (kind: string) => {
		const part = nodeAfter(node, kind);
		return part === null ? null : buildExpression(ctx, part);
	};
	return createNodeOf(node, { kind: 'withFill', from: after('FROM'), to: after('TO'), step: after('STEP'), staleness: after('STALENESS') });
}

/** The calls whose arguments have keywords. */
function buildSpecialFunction(ctx: BuildContext, node: CstNode): Expression {
	const production = productionOf(ctx, node);
	const keyword = node.children[0] as CstToken;
	const word = ctx.source.slice(keyword.start, keyword.end);
	const elements = nodePartsOf(node, 'special_element');
	const list = findNode(node, 'special_element_list');
	const call = (args: FunctionArgument[]): FunctionCall =>
		createNodeOf(node, { kind: 'functionCall', name: [word], arguments: args, hasStar: false, isDistinct: false, over: null, parameters: null, filter: null, nullTreatment: null });
	// The first argument of CAST with commas stands before the list.
	const listArguments = () => {
		const items = [...elements, ...itemsOf(list, 'special_element')];
		return mergeLambdaParameters(items, items.map((item) => buildElement(ctx, item)));
	};
	switch (keyword.kind) {
		case 'CAST_FUNCTION': {
			const isTry = word.toUpperCase() === 'TRY_CAST';
			if (list !== null) return call(listArguments());
			const types = nodePartsOf(node, 'data_type');
			const expression = buildExpression(ctx, nodeOf(node, 'expression'));
			if (production.includes('bare_alias')) {
				const alias = nodeOf(node, 'bare_alias');
				const aliased = createNodeOfAt(node, expression.start, alias.end, { kind: 'aliasedExpression', expression, alias: nameOf(ctx, alias) });
				return createNodeOf(node, { kind: 'cast', expression: aliased, type: buildDataType(ctx, types[0]), isTry });
			}
			if (types.length === 2) {
				// `CAST(x AS a AS T)`: the first AS names the value, because another AS follows.
				const alias = types[0];
				const aliased = createNodeOfAt(node, expression.start, alias.end, { kind: 'aliasedExpression', expression, alias: ctx.source.slice(alias.start, alias.end) });
				return createNodeOf(node, { kind: 'cast', expression: aliased, type: buildDataType(ctx, types[1]), isTry });
			}
			return createNodeOf(node, { kind: 'cast', expression, type: buildDataType(ctx, types[0]), isTry });
		}
		case 'EXTRACT_FUNCTION':
			if (list !== null) return call(listArguments());
			return createNodeOf(node, { kind: 'extract', unit: nameOf(ctx, nodeOf(node, 'name')), expression: buildElementExpression(ctx, elements[0]) });
		case 'SUBSTRING_FUNCTION':
		case 'OVERLAY_FUNCTION': {
			if (list !== null) return call(listArguments());
			const forPart = nodePartsOf(node, 'element');
			return call([...elements.map((item) => buildElement(ctx, item)), ...forPart.map((item) => buildElement(ctx, item))]);
		}
		case 'TRIM_FUNCTION': {
			if (list !== null) {
				const args = listArguments();
				const upper = word.toUpperCase();
				const [only] = args;
				// TRIM(x) trims the spaces of both sides, and LTRIM(x) and RTRIM(x) of one side.
				if (args.length === 1 && only.kind !== 'settingsArgument') return createNodeOf(node, { kind: 'trim', side: upper === 'LTRIM' ? 'leading' : upper === 'RTRIM' ? 'trailing' : 'both', characters: null, expression: only });
				return call(args);
			}
			const sideToken = partsOf(node).find((part) => isTokenPart(part, 'BOTH', 'LEADING', 'TRAILING'));
			const upper = word.toUpperCase();
			const side = isTokenPart(sideToken, 'BOTH', 'LEADING', 'TRAILING') ? (sideToken.kind.toLowerCase() as 'both' | 'leading' | 'trailing') : upper === 'LTRIM' ? 'leading' : upper === 'RTRIM' ? 'trailing' : 'both';
			const characters = elements.length === 2 ? buildElementExpression(ctx, elements[0]) : null;
			return createNodeOf(node, { kind: 'trim', side, characters, expression: buildElementExpression(ctx, elements[elements.length - 1]) });
		}
		case 'POSITION_FUNCTION': {
			// `POSITION(a IN b)` is `position(b, a)`.
			const args = listArguments();
			const [only] = args;
			if (args.length === 1 && only.kind === 'inExpression' && !only.isNegated && !only.isGlobal) return call([only.set, only.expression]);
			if (args.length === 1 && only.kind === 'inList' && only.values.length === 1 && !only.isNegated && !only.isGlobal) return call([only.values[0], only.expression]);
			return call(args);
		}
		case 'DATE_FUNCTION':
			return buildDateFunction(ctx, node, word, listArguments(), call);
	}
	throw unexpectedNode(node);
}

const dateFunctions: Readonly<Record<string, '+' | '-' | 'difference'>> = Object.fromEntries([
	...['DATEADD', 'DATE_ADD', 'TIMESTAMPADD', 'TIMESTAMP_ADD'].map((name) => [name, '+']),
	...['DATESUB', 'DATE_SUB', 'TIMESTAMPSUB', 'TIMESTAMP_SUB'].map((name) => [name, '-']),
	...['DATEDIFF', 'DATE_DIFF', 'TIMESTAMPDIFF', 'TIMESTAMP_DIFF'].map((name) => [name, 'difference']),
]);

/**
 * The calls of dates, as ClickHouse reads them: `DATE_ADD(unit, n, x)` is `x + INTERVAL n unit`, `DATE_ADD(x, y)` is
 * `x + y`, the calls of SUB are the same with `-`, and the unit word of DATEDIFF is a string with the interval kind.
 */
function buildDateFunction(ctx: BuildContext, node: CstNode, word: string, args: FunctionArgument[], call: (args: FunctionArgument[]) => FunctionCall): Expression {
	const operation = dateFunctions[word.toUpperCase()];
	const [first, second, third] = args;
	const unit = first !== undefined && first.kind === 'columnReference' && first.name.length === 1 ? intervalUnitOf(ctx.source.slice(first.start, first.end)) : null;
	if (operation === 'difference') {
		if (unit === null) return call(args);
		return call([createNodeOfAt(node, first.start, first.end, { kind: 'stringLiteral', value: unit }), ...args.slice(1)]);
	}
	const isExpression = (argument: FunctionArgument | undefined): argument is Expression => argument !== undefined && argument.kind !== 'settingsArgument';
	if (unit !== null && args.length === 3 && isExpression(second) && isExpression(third)) {
		const interval = createNodeOfAt(node, first.start, second.end, { kind: 'interval', value: second, unit, endUnit: null });
		return createNodeOf(node, { kind: 'binaryExpression', operator: [operation], left: third, right: interval });
	}
	if (unit === null && args.length === 2 && isExpression(first) && isExpression(second)) return createNodeOf(node, { kind: 'binaryExpression', operator: [operation], left: first, right: second });
	return call(args);
}

/** `CASE [x] WHEN a THEN b ... [ELSE c] END`. */
function buildCase(ctx: BuildContext, node: CstNode): Expression {
	const parts = partsOf(node);
	const argument = isNodePart(parts[1], 'element') ? buildElementExpression(ctx, parts[1]) : null;
	const whenClauses = nodePartsOf(node, 'when_clause').map(
		(clause): WhenClause => {
			const [condition, result] = nodePartsOf(clause, 'element');
			return createNodeOf(clause, { kind: 'whenClause', condition: buildElementExpression(ctx, condition), result: buildElementExpression(ctx, result) });
		},
	);
	const elseNode = nodeAfter(node, 'ELSE');
	return createNodeOf(node, { kind: 'case', argument, whenClauses, defaultResult: elseNode === null ? null : buildElementExpression(ctx, elseNode) });
}

const intervalUnits: Readonly<Record<string, IntervalUnit>> = Object.fromEntries(
	(
		[
			['nanosecond', ['NANOSECOND', 'NANOSECONDS', 'SQL_TSI_NANOSECOND', 'NS']],
			['microsecond', ['MICROSECOND', 'MICROSECONDS', 'SQL_TSI_MICROSECOND']],
			['millisecond', ['MILLISECOND', 'MILLISECONDS', 'SQL_TSI_MILLISECOND', 'MS']],
			['second', ['SECOND', 'SECONDS', 'SQL_TSI_SECOND', 'SS', 'S']],
			['minute', ['MINUTE', 'MINUTES', 'SQL_TSI_MINUTE', 'MI', 'N']],
			['hour', ['HOUR', 'HOURS', 'SQL_TSI_HOUR', 'HH', 'H']],
			['day', ['DAY', 'DAYS', 'SQL_TSI_DAY', 'DD', 'D']],
			['week', ['WEEK', 'WEEKS', 'SQL_TSI_WEEK', 'WK', 'WW']],
			['month', ['MONTH', 'MONTHS', 'SQL_TSI_MONTH', 'MM', 'M']],
			['quarter', ['QUARTER', 'QUARTERS', 'SQL_TSI_QUARTER', 'QQ', 'Q']],
			['year', ['YEAR', 'YEARS', 'SQL_TSI_YEAR', 'YYYY', 'YY']],
		] as const
	).flatMap(([unit, words]) => words.map((word) => [word, unit])),
);

/** The interval kind of a word, as parseIntervalKind reads it, or null. */
export function intervalUnitOf(word: string): IntervalUnit | null {
	return intervalUnits[word.toUpperCase()] ?? null;
}

function unitOf(ctx: BuildContext, node: CstNode): IntervalUnit {
	const unit = intervalUnitOf(nameOf(ctx, node));
	if (unit === null) throw unexpectedNode(node);
	return unit;
}

/** `INTERVAL value unit`, `INTERVAL 'text'` and `INTERVAL 'text' unit TO unit`. */
function buildInterval(ctx: BuildContext, node: CstNode): Expression {
	const [keyword, value] = node.children;
	const names = nodePartsOf(node, 'name');
	if (isTokenPart(keyword, 'INTERVAL_TEXT')) return createNodeOf(node, { kind: 'interval', value: buildStringToken(ctx, value as CstToken), unit: null, endUnit: null });
	if (isTokenPart(keyword, 'INTERVAL_RANGE')) return createNodeOf(node, { kind: 'interval', value: buildStringToken(ctx, value as CstToken), unit: unitOf(ctx, names[0]), endUnit: unitOf(ctx, names[1]) });
	return createNodeOf(node, { kind: 'interval', value: buildExpression(ctx, value as CstNode), unit: unitOf(ctx, names[0]), endUnit: null });
}

