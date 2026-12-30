import {
	childOf,
	createImpliedNode,
	findChild,
	hasToken,
	isProduction,
	matchProduction,
	sourceText,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { NodeOfProduction } from '../../../../../shared/ast/typed-cst.ts';
import type { CstElement, CstToken } from '../../../../../shared/parser/types.ts';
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
	itemsOf,
	nodeAfter,
	nodeOf,
	nodePartsOf,
	onlyToken,
	partsOf,
	tokenPartsOf,
} from '../cst.ts';
import type {
	ColumnsMatcher,
	ColumnTransformer,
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

/** A node that `buildExpression` builds: an expression rule, an element of brackets, or a rule that is an operand alone. */
type ExpressionNode = CstNodes[
	| 'expression'
	| 'between_bound'
	| 'between_frame_value'
	| 'operand'
	| 'bracket_element'
	| 'special_element'
	| 'element'
	| 'constant'
	| 'name'
	| 'function_call'
	| 'special_function'
	| 'query_parameter'
	| 'case_expression'
	| 'interval_expression'
	| 'columns_matcher'
	| 'select_with_parens'
];

/** A node of the rules that nest a chain on the left. */
type ChainNode = CstNodes['expression' | 'between_bound' | 'operand'];

type MatchNode = NodeOfProduction<
	CstNodes['expression' | 'between_bound'],
	| 'expression match_operator expression'
	| 'expression match_operator expression ESCAPE STRING'
	| 'between_bound match_operator between_bound'
	| 'between_bound match_operator between_bound ESCAPE STRING'
>;

const arithmeticOperators: Readonly<Record<string, string>> = {
	'+': '+',
	'-': '-',
	'*': '*',
	'/': '/',
	'%': '%',
	MOD: '%',
	DIV: 'DIV',
	CONCAT: '||',
	PIPE: '|',
};

const comparisonOperators: Readonly<Record<string, string>> = {
	'=': '=',
	NOT_EQUALS: '<>',
	'<': '<',
	'>': '>',
	LESS_OR_EQUALS: '<=',
	GREATER_OR_EQUALS: '>=',
	SPACESHIP: '<=>',
};

const matchOperators: Readonly<Record<string, string>> = {
	REGEXP: '~',
	TILDE: '~',
	TILDE_ASTERISK: '~*',
	NOT_TILDE: '!~',
	NOT_TILDE_ASTERISK: '!~*',
};

/** The number token of an operand that is a number alone, which a minus before it folds into, or null. */
function numberOf(element: CstElement | undefined): CstToken | null {
	let current = element;
	while (current !== undefined && current.type === 'node' && current.children.length === 1) {
		current = current.children[0];
	}
	return current !== undefined && current.type === 'token' && current.kind === 'NUMBER' ? current : null;
}

/** The word inf, infinity or nan of an operand alone, in lower case, or null. */
function infinityOf(ctx: BuildContext, element: CstElement | undefined): string | null {
	let current = element;
	while (current !== undefined && current.type === 'node' && current.children.length === 1) {
		current = current.children[0];
	}
	if (current === undefined || current.type !== 'token' || current.kind === 'QUOTED_IDENT') return null;
	const text = ctx.source.slice(current.start, current.end);
	return /^(inf|infinity|nan)$/i.test(text) ? text.toLowerCase() : null;
}

/** A cast of a number, `1::Int8`, which a minus before it folds into: `-1::Int8` casts the number -1. */
function castOfNumber(
	ctx: BuildContext,
	node: CstNodes['expression' | 'between_bound'],
): NodeOfProduction<CstNodes['operand'], 'operand DOUBLE_COLON data_type'> | null {
	if (!isProduction(ctx, node, 'operand')) return null;
	const operand = node.children[0];
	return isProduction(ctx, operand, 'operand DOUBLE_COLON data_type') && numberOf(operand.children[0]) !== null
		? operand
		: null;
}

/** The child that a chain continues in, or null for a node that `buildLeaf` builds. */
function nextOfChain(ctx: BuildContext, node: ChainNode): ChainNode | null {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'expression ARROW expression':
			return null;
		case 'NOT expression':
		case '+ expression':
		case '+ between_bound':
			return matched.children[1];
		case '- expression':
		case '- between_bound': {
			const operand = matched.children[1];
			return numberOf(operand) !== null || castOfNumber(ctx, operand) !== null || infinityOf(ctx, operand) !== null
				? null
				: operand;
		}
		default: {
			const first = node.children[0];
			return first.type === 'node'
					&& (first.kind === 'expression' || first.kind === 'between_bound' || first.kind === 'operand')
				? first
				: null;
		}
	}
}

/** The expression of an element of brackets that holds an expression alone, without an alias or an order, or null. */
function plainElementOf(node: ExpressionNode): CstNodes['expression'] | null {
	if (node.kind !== 'bracket_element' && node.kind !== 'element' && node.kind !== 'special_element') return null;
	if (node.children.length !== 1) return null;
	const child = node.children[0];
	return child.kind === 'element' ? plainElementOf(child) : child;
}

/** The operator and the right operand of an AND or an OR, or null for another node. */
function logicalStepOf(
	ctx: BuildContext,
	node: ChainNode,
): { readonly kind: 'and' | 'or'; readonly right: CstNodes['expression'] } | null {
	if (isProduction(ctx, node, 'expression AND expression')) return { kind: 'and', right: node.children[2] };
	if (isProduction(ctx, node, 'expression OR expression')) return { kind: 'or', right: node.children[2] };
	return null;
}

/**
 * Builds an expression from `expression`, `between_bound`, `operand` and the elements of brackets. The parser nests a chain
 * of operators on the left, such as `a + b + c` or `a.b.c[1]::T`, and the chain can be very long. So the walk goes down
 * the chain and through redundant brackets in a loop, and builds the operators on the way back.
 */
export function buildExpression(ctx: BuildContext, node: ExpressionNode): Expression {
	const frames: ChainNode[] = [];
	let current = node;
	for (;;) {
		const plain = plainElementOf(current);
		if (plain !== null) {
			current = plain;
			continue;
		}
		if (current.kind === 'between_frame_value') {
			current = current.children[0];
			continue;
		}
		if (current.kind !== 'expression' && current.kind !== 'between_bound' && current.kind !== 'operand') break;
		if (current.kind !== 'operand' && isProduction(ctx, current, 'operand')) {
			current = current.children[0];
			continue;
		}
		if (isProduction(ctx, current, '( bracket_element )')) {
			const inner = plainElementOf(current.children[1]);
			if (inner !== null) {
				current = inner;
				continue;
			}
		}
		const next = nextOfChain(ctx, current);
		if (next === null) break;
		frames.push(current);
		current = next;
	}
	let result = buildLeaf(ctx, current);
	for (let index = frames.length - 1; index >= 0; index--) {
		let frame = frames[index];
		let step = logicalStepOf(ctx, frame);
		if (step === null) {
			result = buildFrame(ctx, frame, result);
			continue;
		}
		const kind = step.kind;
		const operands = [result];
		for (;;) {
			operands.push(buildExpression(ctx, step.right));
			const outer = index === 0 ? null : logicalStepOf(ctx, frames[index - 1]);
			if (outer === null || outer.kind !== kind) break;
			step = outer;
			frame = frames[--index];
		}
		result = createNodeOf(frame, { kind, operands });
	}
	return result;
}

/** The node of a chain whose first operand is already built. */
function buildFrame(ctx: BuildContext, node: ChainNode, operand: Expression): Expression {
	if (node.kind === 'operand') return buildPostfix(ctx, node, operand);
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'NOT expression':
			return createNodeOf(node, { kind: 'not', operand });
		case '+ expression':
		case '+ between_bound':
			return operand;
		case '- expression':
		case '- between_bound':
			return createNodeOf(node, { kind: 'unaryExpression', operator: ['-'], operand });
		case 'expression QUESTION expression : expression':
			return createNodeOf(node, {
				kind: 'conditional',
				condition: operand,
				result: buildExpression(ctx, matched.children[2]),
				alternative: buildExpression(ctx, matched.children[4]),
			});
		case 'expression IS expression_optional_NOT TRUE':
		case 'expression IS expression_optional_NOT FALSE':
			return createNodeOf(node, {
				kind: 'booleanTest',
				expression: operand,
				value: matched.children[3].kind === 'TRUE',
				isNegated: hasPart(matched, 'NOT'),
			});
		case 'expression IS expression_optional_NOT NULL':
		case 'expression IS expression_optional_NOT UNKNOWN':
			return createNodeOf(node, { kind: 'nullTest', expression: operand, isNegated: hasPart(matched, 'NOT') });
		case 'expression IS expression_optional_NOT DISTINCT FROM expression': {
			const isNegated = hasPart(matched, 'NOT');
			const right = buildExpression(ctx, matched.children[5]);
			const quantified = quantifiedArrayOf(right);
			if (quantified !== null) {
				return createNodeOf(node, {
					kind: 'arrayComparison',
					left: operand,
					operator: isNegated ? 'IS NOT DISTINCT FROM' : 'IS DISTINCT FROM',
					quantifier: quantified.quantifier,
					array: quantified.array,
					escape: null,
				});
			}
			return createNodeOf(node, { kind: 'distinctFrom', left: operand, right, isNegated });
		}
		case 'expression BETWEEN between_bound AND expression':
			return createNodeOf(node, {
				kind: 'between',
				expression: operand,
				lower: buildExpression(ctx, matched.children[2]),
				upper: buildExpression(ctx, matched.children[4]),
				isNegated: false,
			});
		case 'expression NOT_BETWEEN BETWEEN between_bound AND expression':
			return createNodeOf(node, {
				kind: 'between',
				expression: operand,
				lower: buildExpression(ctx, matched.children[3]),
				upper: buildExpression(ctx, matched.children[5]),
				isNegated: true,
			});
		case 'expression AT TIME ZONE expression':
		case 'between_bound AT TIME ZONE between_bound':
			return createNodeOf(node, {
				kind: 'atTimeZone',
				expression: operand,
				zone: buildExpression(ctx, matched.children[4]),
			});
		case 'expression AT LOCAL':
		case 'between_bound AT LOCAL':
			return createNodeOf(node, { kind: 'atTimeZone', expression: operand, zone: null });
		case 'expression match_operator expression':
		case 'expression match_operator expression ESCAPE STRING':
		case 'between_bound match_operator between_bound':
		case 'between_bound match_operator between_bound ESCAPE STRING':
			return buildMatch(ctx, matched, operand);
	}
	const comparison = findChild(node, 'comparison_operator');
	if (comparison !== null) return buildComparison(ctx, node, comparisonOperators[comparison.children[0].kind], operand);
	const operator = node.children[1];
	const right = node.children[2];
	if (
		operator !== undefined && Object.hasOwn(arithmeticOperators, operator.kind)
		&& (isNodePart(right, 'expression') || isNodePart(right, 'between_bound'))
	) {
		return createNodeOf(node, {
			kind: 'binaryExpression',
			operator: [arithmeticOperators[operator.kind]],
			left: operand,
			right: buildExpression(ctx, right),
		});
	}
	throw unexpectedNode(node);
}

function buildComparison(
	ctx: BuildContext,
	node: CstNodes['expression' | 'between_bound'],
	operator: string,
	left: Expression,
): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'expression comparison_operator expression':
		case 'between_bound comparison_operator between_bound': {
			const right = buildExpression(ctx, matched.children[2]);
			if (operator === '<=>') return createNodeOf(node, { kind: 'distinctFrom', left, right, isNegated: true });
			return createNodeOf(node, { kind: 'binaryExpression', operator: [operator], left, right });
		}
		case 'expression comparison_operator SOME ( expression )':
		case 'expression comparison_operator ALL ( expression )':
		case 'between_bound comparison_operator SOME ( expression )':
		case 'between_bound comparison_operator ALL ( expression )':
			return createNodeOf(node, {
				kind: 'arrayComparison',
				left,
				operator,
				quantifier: matched.children[2].kind === 'ALL' ? 'all' : 'any',
				array: buildExpression(ctx, matched.children[4]),
				escape: null,
			});
		default:
			return createNodeOf(node, {
				kind: 'subqueryComparison',
				left,
				operator,
				quantifier: hasToken(matched, 'ALL') ? 'all' : 'any',
				query: buildQueryInBrackets(ctx, childOf(matched, 'select_with_parens')),
			});
	}
}

/** The operand of an expression that is an operand alone, except for a name, a constant or a call. */
function innerOperand(ctx: BuildContext, node: CstNodes['expression' | 'between_bound']): CstNodes['operand'] | null {
	if (!isProduction(ctx, node, 'operand')) return null;
	const operand = node.children[0];
	return operand.children.length !== 1 || operand.children[0].kind === 'select_with_parens' ? operand : null;
}

function buildMatch(ctx: BuildContext, node: MatchNode, left: Expression): Expression {
	const words: string[] = tokenPartsOf(node.children[1]).map((token) => token.kind);
	const isNegated = words.includes('NOT_LA');
	const right = node.children[2];
	if (words.includes('IN')) {
		const isGlobal = words.includes('GLOBAL_LA');
		const operand = innerOperand(ctx, right);
		if (operand !== null) {
			if (isProduction(ctx, operand, 'select_with_parens')) {
				return createNodeOf(node, {
					kind: 'inSubquery',
					expression: left,
					query: buildQueryInBrackets(ctx, operand.children[0]),
					isNegated,
					isGlobal,
				});
			}
			if (hasToken(operand, '(')) {
				const values = nodePartsOf(operand, 'bracket_element').map((item) => buildBracketElement(ctx, item));
				return createNodeOf(node, { kind: 'inList', expression: left, values, isNegated, isGlobal });
			}
		}
		return createNodeOf(node, {
			kind: 'inExpression',
			expression: left,
			set: buildExpression(ctx, right),
			isNegated,
			isGlobal,
		});
	}
	const pattern = buildExpression(ctx, right);
	const quantified = quantifiedArrayOf(pattern);
	const escapeToken = findToken(node, 'STRING');
	const escape = escapeToken === null ? null : buildStringToken(ctx, escapeToken);
	if (quantified !== null) {
		const operator = words.map((word) => (word === 'NOT_LA' ? 'NOT' : (matchOperators[word] ?? word))).join(' ');
		return createNodeOf(node, {
			kind: 'arrayComparison',
			left,
			operator,
			quantifier: quantified.quantifier,
			array: quantified.array,
			escape,
		});
	}
	if (words.includes('LIKE') || words.includes('ILIKE')) {
		return createNodeOf(node, {
			kind: 'like',
			expression: left,
			pattern,
			escape,
			isNegated,
			isCaseInsensitive: words.includes('ILIKE'),
		});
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
	if (expression.kind !== 'functionCall' || expression.name.length !== 1 || expression.arguments.length !== 1) {
		return null;
	}
	const name = expression.name[0].toUpperCase();
	const [array] = expression.arguments;
	if (
		(name !== 'SOME' && name !== 'ALL') || array.kind === 'settingsArgument' || expression.isDistinct
		|| expression.parameters !== null || expression.over !== null || expression.filter !== null
	) return null;
	return { quantifier: name === 'ALL' ? 'all' : 'any', array };
}

/** The steps after an operand: `.name`, `.1`, `.*`, `[i]` and `::T`. */
function buildPostfix(ctx: BuildContext, node: CstNodes['operand'], base: Expression): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'operand DOUBLE_COLON data_type':
			return createNodeOf(node, {
				kind: 'cast',
				expression: base,
				type: buildDataType(ctx, matched.children[2]),
				isTry: false,
			});
		case 'operand [ ]':
			return createNodeOf(node, { kind: 'arrayElement', expression: base, index: null });
		case 'operand [ expression ]':
			return createNodeOf(node, {
				kind: 'arrayElement',
				expression: base,
				index: buildExpression(ctx, matched.children[2]),
			});
		case 'operand . name': {
			const name = nameOf(ctx, matched.children[2]);
			if (base.kind === 'queryParameter') {
				return createNodeOf(node, {
					kind: 'columnReference',
					name: [ctx.source.slice(base.start, base.end).replace(/\s+/g, ''), name],
				});
			}
			if (base.kind === 'columnReference') {
				return createNodeOf(node, { kind: 'columnReference', name: [...base.name, name] });
			}
			return createNodeOf(node, { kind: 'tupleElement', expression: base, index: null, name });
		}
		case 'operand . query_parameter': {
			const name = sourceText(ctx, matched.children[2]).replace(/\s+/g, '');
			if (base.kind === 'columnReference') {
				return createNodeOf(node, { kind: 'columnReference', name: [...base.name, name] });
			}
			return createNodeOf(node, { kind: 'tupleElement', expression: base, index: null, name });
		}
		case 'operand . NUMBER':
			return createNodeOf(node, {
				kind: 'tupleElement',
				expression: base,
				index: Number(sourceText(ctx, matched.children[2]).replaceAll('_', '')),
				name: null,
			});
		case 'operand . - NUMBER':
			return createNodeOf(node, {
				kind: 'tupleElement',
				expression: base,
				index: -Number(sourceText(ctx, matched.children[3])),
				name: null,
			});
		case 'operand . *':
		case 'operand . * column_transformers': {
			const transformers = buildTransformers(ctx, findNode(node, 'column_transformers'));
			if (base.kind !== 'columnReference') {
				return createNodeOf(node, { kind: 'tupleExpansion', expression: base, transformers });
			}
			return createNodeOf(node, { kind: 'allColumns', qualifier: base.name, transformers });
		}
		case 'operand . columns_matcher': {
			const matcher = buildColumnsMatcher(ctx, matched.children[2], base.kind === 'columnReference' ? base.name : []);
			return createNodeOfAt(node, node.start, node.end, { ...matcher, kind: 'columnsMatcher' });
		}
		case 'operand . : name':
			return createNodeOf(node, {
				kind: 'subcolumn',
				expression: base,
				operator: ':',
				name: nameOf(ctx, matched.children[3]),
			});
		case 'operand . ^ name':
			return createNodeOf(node, {
				kind: 'subcolumn',
				expression: base,
				operator: '^',
				name: nameOf(ctx, matched.children[3]),
			});
		case 'operand . AT_SIGN name':
			return createNodeOf(node, {
				kind: 'subcolumn',
				expression: base,
				operator: '@',
				name: nameOf(ctx, matched.children[3]),
			});
		default:
			throw unexpectedNode(node);
	}
}

/** The value of the node where no chain continues. */
function buildLeaf(ctx: BuildContext, node: ExpressionNode): Expression {
	switch (node.kind) {
		case 'expression':
		case 'between_bound':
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
			if (token.kind !== 'QUOTED_IDENT' && /^(inf|infinity|nan)$/i.test(text)) {
				return createNodeOf(node, { kind: 'numericLiteral', value: text.toLowerCase() });
			}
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
function buildPrefixLeaf(ctx: BuildContext, node: CstNodes['expression' | 'between_bound']): Expression {
	if (isProduction(ctx, node, 'expression ARROW expression')) return buildLambda(ctx, node);
	if (isProduction(ctx, node, '- expression') || isProduction(ctx, node, '- between_bound')) {
		const operand = node.children[1];
		const number = numberOf(operand);
		if (number !== null) return buildNumber(ctx, number, true, node.start);
		const word = infinityOf(ctx, operand);
		if (word !== null) return createNodeOf(node, { kind: 'numericLiteral', value: `-${word}` });
		const cast = castOfNumber(ctx, operand);
		if (cast !== null) {
			const value = buildNumber(ctx, numberOf(cast.children[0]) as CstToken, true, node.start);
			return createNodeOf(node, {
				kind: 'cast',
				expression: value,
				type: buildDataType(ctx, cast.children[2]),
				isTry: false,
			});
		}
	}
	throw unexpectedNode(node);
}

/** `x -> body` or `(x, y) -> body`. A grammar check accepts only names, each with an optional alias, on the left. */
function buildLambda(
	ctx: BuildContext,
	node: NodeOfProduction<CstNodes['expression'], 'expression ARROW expression'>,
): Lambda {
	const left = node.children[0];
	const operand = innerOperand(ctx, left);
	const items = operand !== null && operand.children[0].kind === '(' ? nodePartsOf(operand, 'bracket_element') : [left];
	const parameters = items.map((item): LambdaParameter => {
		const element = item.kind === 'bracket_element' ? item.children[0] : item;
		const aliased = element.kind === 'element' && isProduction(ctx, element, 'expression AS name') ? element : null;
		const value = buildExpression(ctx, aliased === null ? element : aliased.children[0]);
		if (value.kind !== 'columnReference') throw unexpectedNode(item);
		const name = value.name.join('.');
		return createNodeOf(item, {
			kind: 'lambdaParameter',
			name,
			alias: aliased === null ? null : nameOf(ctx, aliased.children[2]),
		});
	});
	return createNodeOf(node, { kind: 'lambda', parameters, body: buildExpression(ctx, node.children[2]) });
}

function buildConstant(ctx: BuildContext, node: CstNodes['constant']): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'string_constant':
			return buildStringToken(ctx, onlyToken(matched));
		case 'NUMBER':
			return buildNumber(ctx, matched.children[0], false);
		case 'NULL':
			return createNodeOf(node, { kind: 'nullLiteral' });
		case 'TRUE':
		case 'FALSE':
			return createNodeOf(node, { kind: 'booleanLiteral', value: text === 'TRUE' });
		case 'DATE STRING':
		case 'TIMESTAMP STRING':
			return createNodeOf(node, {
				kind: 'typedLiteral',
				type: text === 'DATE STRING' ? 'date' : 'timestamp',
				value: stringOfToken(ctx, matched.children[1]),
			});
	}
}

function buildOperand(ctx: BuildContext, node: CstNodes['operand']): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'constant':
		case 'name':
		case 'function_call':
		case 'special_function':
		case 'query_parameter':
		case 'columns_matcher':
		case 'select_with_parens':
		case 'case_expression':
		case 'interval_expression':
			return buildLeaf(ctx, matched.children[0]);
		case 'DOUBLE_AT name':
			return createNodeOf(node, { kind: 'systemVariable', name: nameOf(ctx, matched.children[1]) });
		case '*':
		case '* column_transformers':
			return createNodeOf(node, {
				kind: 'allColumns',
				qualifier: [],
				transformers: buildTransformers(ctx, findNode(node, 'column_transformers')),
			});
		case 'EXISTS select_with_parens':
			return createNodeOf(node, { kind: 'exists', query: buildQueryInBrackets(ctx, matched.children[1]) });
		case '( bracket_element )':
			return buildBracketElement(ctx, matched.children[1]);
		case '( )':
		case '( bracket_element , )':
		case '( bracket_element , operand_bracket_element_list operand_optional_comma )':
			return createNodeOf(node, {
				kind: 'row',
				items: nodePartsOf(node, 'bracket_element').map((item) => buildBracketElement(ctx, item)),
			});
		case '[ ]':
		case '[ element_list ]':
		case 'ARRAY [ operand_optional_element_list ]':
			return createNodeOf(node, {
				kind: 'arrayLiteral',
				elements: buildExpressionElements(ctx, findNode(node, 'element_list')),
			});
		default:
			throw unexpectedNode(node);
	}
}

/** An item in round brackets: an expression, an expression with an alias, or an order of the key of a table. */
function buildBracketElement(ctx: BuildContext, node: CstNodes['bracket_element']): Expression {
	if (isProduction(ctx, node, 'expression sort_direction')) {
		return createNodeOf(node, {
			kind: 'orderedKey',
			expression: buildExpression(ctx, node.children[0]),
			direction: directionOf(node.children[1]) ?? 'asc',
		});
	}
	return buildElementExpression(ctx, node);
}

/** An element that must be an expression: `expr` or `expr AS name`, and in the calls with keywords `expr name`. */
export function buildElementExpression(
	ctx: BuildContext,
	node: CstNodes['element' | 'bracket_element' | 'special_element'],
): Expression {
	const argument = buildElement(ctx, node);
	if (argument.kind === 'settingsArgument') throw unexpectedNode(node);
	return argument;
}

/** An `element`: an expression, `expr AS name`, or `SETTINGS ...` among the arguments of a table function. */
export function buildElement(
	ctx: BuildContext,
	node: CstNodes['element' | 'bracket_element' | 'special_element'],
): FunctionArgument {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'element':
			return buildElement(ctx, matched.children[0]);
		case 'SETTINGS setting_list':
			return createNodeOf(node, { kind: 'settingsArgument', settings: buildSettingList(ctx, matched.children[1]) });
		case 'expression':
			return buildExpression(ctx, matched.children[0]);
		default:
			return createNodeOf(node, {
				kind: 'aliasedExpression',
				expression: buildExpression(ctx, matched.children[0]),
				alias: nameOf(ctx, matched.children[matched.children.length - 1]),
			});
	}
}

/** The items of an `element_list` as arguments. */
export function buildElementList(ctx: BuildContext, node: CstNodes['element_list'] | null): FunctionArgument[] {
	return itemsOf(node, 'element').map((item) => buildElement(ctx, item));
}

/** The items of an `element_list` as expressions. */
export function buildExpressionElements(
	ctx: BuildContext,
	node: CstNodes['element_list' | 'element'] | null,
): Expression[] {
	return itemsOf(node, 'element').map((item) => buildElementExpression(ctx, item));
}

/** The items of an `expression_list`. */
export function buildExpressionList(ctx: BuildContext, node: CstNodes['expression_list'] | null): Expression[] {
	return itemsOf(node, 'expression').map((item) => buildExpression(ctx, item));
}

export function buildQueryParameter(ctx: BuildContext, node: CstNodes['query_parameter']): QueryParameter {
	return createNodeOf(node, {
		kind: 'queryParameter',
		name: nameOf(ctx, nodeOf(node, 'name')),
		type: buildDataType(ctx, nodeOf(node, 'data_type')),
	});
}

function buildColumnsMatcher(
	ctx: BuildContext,
	node: CstNodes['columns_matcher'],
	qualifier: readonly string[],
): ColumnsMatcher {
	const list = itemsOf(findNode(node, 'element_list'), 'element');
	const transformers = buildTransformers(ctx, findNode(node, 'column_transformers'));
	const only = list.length === 1 ? numberOrString(list[0]) : null;
	if (only !== null && only.kind === 'STRING') {
		return createNodeOf(node, {
			kind: 'columnsMatcher',
			qualifier,
			pattern: stringOfToken(ctx, only),
			columns: [],
			transformers,
		});
	}
	return createNodeOf(node, {
		kind: 'columnsMatcher',
		qualifier,
		pattern: null,
		columns: list.map((item) => buildElementExpression(ctx, item)),
		transformers,
	});
}

/** The string or number token of an element that is a literal alone, or null. */
function numberOrString(element: CstElement): CstToken | null {
	let current = element;
	while (current.type === 'node' && current.children.length === 1) current = current.children[0];
	return current.type === 'token' && (current.kind === 'STRING' || current.kind === 'NUMBER') ? current : null;
}

export function buildTransformers(
	ctx: BuildContext,
	node: CstNodes['column_transformers'] | null,
): ColumnTransformer[] {
	return itemsOf(node, 'column_transformer').map((item) => buildTransformer(ctx, item));
}

function buildTransformer(ctx: BuildContext, node: CstNodes['column_transformer']): ColumnTransformer {
	const { text, matched } = matchProduction(ctx, node);
	const isStrict = hasPart(node, 'STRICT');
	switch (text) {
		case 'APPLY ( element_list )': {
			const [item, prefix] = buildExpressionElements(ctx, matched.children[2]);
			return createNodeOf(node, { kind: 'columnsApply', function: item, prefix: prefix ?? null });
		}
		case 'APPLY name': {
			const name = matched.children[1];
			return createNodeOf(node, {
				kind: 'columnsApply',
				function: createNodeOf(name, { kind: 'columnReference', name: [nameOf(ctx, name)] }),
				prefix: null,
			});
		}
		case 'APPLY name ARROW expression': {
			const name = matched.children[1];
			const parameter = createNodeOf(name, { kind: 'lambdaParameter', name: nameOf(ctx, name), alias: null });
			const lambda = createNodeOfAt(node, name.start, node.end, {
				kind: 'lambda',
				parameters: [parameter],
				body: buildExpression(ctx, matched.children[3]),
			});
			return createNodeOf(node, { kind: 'columnsApply', function: lambda, prefix: null });
		}
		case 'APPLY name ( element_list )': {
			const name = matched.children[1];
			const call: FunctionCall = createNodeOfAt(node, name.start, node.end, {
				kind: 'functionCall',
				name: [nameOf(ctx, name)],
				arguments: [],
				hasStar: false,
				isDistinct: false,
				over: null,
				parameters: buildElementList(ctx, matched.children[3]),
				filter: null,
				nullTreatment: null,
			});
			return createNodeOf(node, { kind: 'columnsApply', function: call, prefix: null });
		}
		case 'EXCEPT column_transformer_optional_STRICT STRING':
			return createNodeOf(node, {
				kind: 'columnsExcept',
				isStrict,
				columns: [],
				pattern: stringOfToken(ctx, matched.children[2]),
			});
		case 'EXCEPT column_transformer_optional_STRICT name': {
			const name = matched.children[2];
			return createNodeOf(node, {
				kind: 'columnsExcept',
				isStrict,
				columns: [createNodeOf(name, { kind: 'columnReference', name: [nameOf(ctx, name)] })],
				pattern: null,
			});
		}
		case 'EXCEPT column_transformer_optional_STRICT ( element_list )':
			return createNodeOf(node, {
				kind: 'columnsExcept',
				isStrict,
				columns: buildExpressionElements(ctx, matched.children[3]),
				pattern: null,
			});
		case 'REPLACE column_transformer_optional_STRICT ( replace_list )': {
			const replacements = itemsOf(matched.children[3], 'replace_item').map((item) =>
				createNodeOf(item, {
					kind: 'columnReplacement',
					expression: buildExpression(ctx, item.children[0]),
					name: nameOf(ctx, item.children[2]),
				})
			);
			return createNodeOf(node, { kind: 'columnsReplace', isStrict, replacements });
		}
		case 'LIKE STRING':
		case 'ILIKE STRING':
			return createNodeOf(node, {
				kind: 'columnsLike',
				pattern: stringOfToken(ctx, matched.children[1]),
				isCaseInsensitive: text === 'ILIKE STRING',
			});
	}
}

/**
 * A call: `f(args)`, `f(params)(args)` or `f(query)`, with FILTER, RESPECT NULLS or IGNORE NULLS and OVER. `f(*)` has the
 * star and no arguments. ALL before the arguments adds nothing.
 */
export function buildFunctionCall(ctx: BuildContext, node: CstNodes['function_call']): FunctionCall {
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
function mergeLambdaParameters(
	elements: readonly CstNodes['element' | 'special_element'][],
	args: FunctionArgument[],
): FunctionArgument[] {
	// A lambda in brackets keeps the names before it as arguments.
	const index = args.findIndex((argument, position) =>
		argument.kind === 'lambda' && argument.start === elements[position].start
	);
	if (index <= 0) return args;
	const names = args.slice(0, index);
	if (!names.every((argument) => argument.kind === 'columnReference')) return args;
	const lambda = args[index] as Lambda;
	const parameters = names.map((argument) =>
		createNodeOf(argument.cst, {
			kind: 'lambdaParameter',
			name: (argument as { name: readonly string[] }).name.join('.'),
			alias: null,
		})
	);
	const merged = createNodeOfAt(lambda.cst, names[0].start, lambda.end, {
		kind: 'lambda',
		parameters: [...parameters, ...lambda.parameters],
		body: lambda.body,
	});
	return [merged, ...args.slice(index + 1)];
}

/** True for an element that is `*` alone, without a qualifier and transformers. */
function isBareStar(element: CstNodes['element']): boolean {
	let current: CstElement = element;
	while (current.type === 'node' && current.children.length === 1) current = current.children[0];
	return current.type === 'token' && current.kind === '*';
}

function buildOver(ctx: BuildContext, node: CstNodes['over_clause']): WindowSpecification | WindowReference {
	const name = findNode(node, 'name');
	if (name !== null && node.children.length === 2) {
		return createNodeOf(name, { kind: 'windowReference', name: nameOf(ctx, name) });
	}
	return buildWindowSpecification(ctx, nodeOf(node, 'window_specification'));
}

export function buildWindowSpecification(
	ctx: BuildContext,
	node: CstNodes['window_specification'],
): WindowSpecification {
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
function buildWindowFrame(ctx: BuildContext, node: CstNodes['window_frame']): WindowFrame {
	const unitToken = tokenPartsOf(node)[0];
	const unit = unitToken.kind === 'ROWS' ? 'rows' : unitToken.kind === 'RANGE' ? 'range' : 'groups';
	const bounds = nodePartsOf(node, 'frame_bound').map((bound) => buildFrameBound(ctx, bound));
	const endBound = bounds[1]
		?? createImpliedNode<FrameBound>(node, { kind: 'frameBound', boundType: 'currentRow', offset: null });
	return createNodeOf(node, { kind: 'windowFrame', unit, startBound: bounds[0], endBound });
}

function buildFrameBound(ctx: BuildContext, node: CstNodes['frame_bound']): FrameBound {
	const words = tokenPartsOf(node).map((token) => token.kind);
	const value = findNode(node, 'between_frame_value');
	if (words.includes('UNBOUNDED')) {
		return createNodeOf(node, {
			kind: 'frameBound',
			boundType: words.includes('PRECEDING') ? 'unboundedPreceding' : 'unboundedFollowing',
			offset: null,
		});
	}
	if (words.includes('CURRENT')) {
		return createNodeOf(node, { kind: 'frameBound', boundType: 'currentRow', offset: null });
	}
	return createNodeOf(node, {
		kind: 'frameBound',
		boundType: words.includes('PRECEDING') ? 'preceding' : 'following',
		offset: value === null ? null : buildExpression(ctx, value),
	});
}

export function directionOf(node: CstNodes['sort_direction'] | null): 'asc' | 'desc' | null {
	if (node === null) return null;
	const token = onlyToken(node);
	return token.kind === 'DESC' || token.kind === 'DESCENDING' ? 'desc' : 'asc';
}

/** The items of an `order_by_list` that is no ORDER BY ALL. */
export function buildSortItems(ctx: BuildContext, node: CstNodes['order_by_list']): SortItem[] {
	return itemsOf(node, 'order_by_element').map((item) => buildSortItem(ctx, item));
}

export function buildSortItem(ctx: BuildContext, node: CstNodes['order_by_element']): SortItem {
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

function buildWithFill(ctx: BuildContext, node: CstNodes['with_fill']): WithFill {
	const after = (kind: 'FROM' | 'TO' | 'STEP' | 'STALENESS') => {
		const part = nodeAfter(node, kind);
		return part === null ? null : buildExpression(ctx, part);
	};
	return createNodeOf(node, {
		kind: 'withFill',
		from: after('FROM'),
		to: after('TO'),
		step: after('STEP'),
		staleness: after('STALENESS'),
	});
}

/** The calls whose arguments have keywords. */
function buildSpecialFunction(ctx: BuildContext, node: CstNodes['special_function']): Expression {
	const [keyword] = node.children;
	const word = ctx.source.slice(keyword.start, keyword.end);
	const elements = nodePartsOf(node, 'special_element');
	const list = findNode(node, 'special_element_list');
	const call = (args: FunctionArgument[]): FunctionCall =>
		createNodeOf(node, {
			kind: 'functionCall',
			name: [word],
			arguments: args,
			hasStar: false,
			isDistinct: false,
			over: null,
			parameters: null,
			filter: null,
			nullTreatment: null,
		});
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
			const alias = findNode(node, 'bare_alias');
			if (alias !== null) {
				const aliased = createNodeOfAt(node, expression.start, alias.end, {
					kind: 'aliasedExpression',
					expression,
					alias: nameOf(ctx, alias),
				});
				return createNodeOf(node, { kind: 'cast', expression: aliased, type: buildDataType(ctx, types[0]), isTry });
			}
			if (types.length === 2) {
				// `CAST(x AS a AS T)`: the first AS names the value, because another AS follows.
				const [name] = types;
				const aliased = createNodeOfAt(node, expression.start, name.end, {
					kind: 'aliasedExpression',
					expression,
					alias: sourceText(ctx, name),
				});
				return createNodeOf(node, { kind: 'cast', expression: aliased, type: buildDataType(ctx, types[1]), isTry });
			}
			return createNodeOf(node, { kind: 'cast', expression, type: buildDataType(ctx, types[0]), isTry });
		}
		case 'EXTRACT_FUNCTION':
			if (list !== null) return call(listArguments());
			return createNodeOf(node, {
				kind: 'extract',
				unit: nameOf(ctx, nodeOf(node, 'name')),
				expression: buildElementExpression(ctx, elements[0]),
			});
		case 'SUBSTRING_FUNCTION':
		case 'OVERLAY_FUNCTION': {
			if (list !== null) return call(listArguments());
			const forPart = nodePartsOf(node, 'element');
			return call([
				...elements.map((item) => buildElement(ctx, item)),
				...forPart.map((item) => buildElement(ctx, item)),
			]);
		}
		case 'TRIM_FUNCTION': {
			if (list !== null) {
				const args = listArguments();
				const upper = word.toUpperCase();
				const [only] = args;
				// TRIM(x) trims the spaces of both sides, and LTRIM(x) and RTRIM(x) of one side.
				if (args.length === 1 && only.kind !== 'settingsArgument') {
					return createNodeOf(node, {
						kind: 'trim',
						side: upper === 'LTRIM' ? 'leading' : upper === 'RTRIM' ? 'trailing' : 'both',
						characters: null,
						expression: only,
					});
				}
				return call(args);
			}
			const sideToken = partsOf(node).find((part) => isTokenPart(part, 'BOTH', 'LEADING', 'TRAILING'));
			const upper = word.toUpperCase();
			const side = isTokenPart(sideToken, 'BOTH', 'LEADING', 'TRAILING')
				? (sideToken.kind.toLowerCase() as 'both' | 'leading' | 'trailing')
				: upper === 'LTRIM'
				? 'leading'
				: upper === 'RTRIM'
				? 'trailing'
				: 'both';
			const characters = elements.length === 2 ? buildElementExpression(ctx, elements[0]) : null;
			return createNodeOf(node, {
				kind: 'trim',
				side,
				characters,
				expression: buildElementExpression(ctx, elements[elements.length - 1]),
			});
		}
		case 'POSITION_FUNCTION': {
			// `POSITION(a IN b)` is `position(b, a)`.
			const args = listArguments();
			const [only] = args;
			if (args.length === 1 && only.kind === 'inExpression' && !only.isNegated && !only.isGlobal) {
				return call([only.set, only.expression]);
			}
			if (
				args.length === 1 && only.kind === 'inList' && only.values.length === 1 && !only.isNegated && !only.isGlobal
			) return call([only.values[0], only.expression]);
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
function buildDateFunction(
	ctx: BuildContext,
	node: CstNodes['special_function'],
	word: string,
	args: FunctionArgument[],
	call: (args: FunctionArgument[]) => FunctionCall,
): Expression {
	const operation = dateFunctions[word.toUpperCase()];
	const [first, second, third] = args;
	const unit = first !== undefined && first.kind === 'columnReference' && first.name.length === 1
		? intervalUnitOf(ctx.source.slice(first.start, first.end))
		: null;
	if (operation === 'difference') {
		if (unit === null) return call(args);
		return call([
			createNodeOfAt(node, first.start, first.end, { kind: 'stringLiteral', value: unit }),
			...args.slice(1),
		]);
	}
	const isExpression = (argument: FunctionArgument | undefined): argument is Expression =>
		argument !== undefined && argument.kind !== 'settingsArgument';
	if (unit !== null && args.length === 3 && isExpression(second) && isExpression(third)) {
		const interval = createNodeOfAt(node, first.start, second.end, {
			kind: 'interval',
			value: second,
			unit,
			endUnit: null,
		});
		return createNodeOf(node, { kind: 'binaryExpression', operator: [operation], left: third, right: interval });
	}
	if (unit === null && args.length === 2 && isExpression(first) && isExpression(second)) {
		return createNodeOf(node, { kind: 'binaryExpression', operator: [operation], left: first, right: second });
	}
	return call(args);
}

/** `CASE [x] WHEN a THEN b ... [ELSE c] END`. */
function buildCase(ctx: BuildContext, node: CstNodes['case_expression']): Expression {
	const parts = partsOf(node);
	const argument = isNodePart(parts[1], 'element') ? buildElementExpression(ctx, parts[1]) : null;
	const whenClauses = nodePartsOf(node, 'when_clause').map(
		(clause): WhenClause => {
			const [condition, result] = nodePartsOf(clause, 'element');
			return createNodeOf(clause, {
				kind: 'whenClause',
				condition: buildElementExpression(ctx, condition),
				result: buildElementExpression(ctx, result),
			});
		},
	);
	const elseNode = findNode(childOf(node, 'case_expression_optional_ELSE_element'), 'element');
	return createNodeOf(node, {
		kind: 'case',
		argument,
		whenClauses,
		defaultResult: elseNode === null ? null : buildElementExpression(ctx, elseNode),
	});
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

function unitOf(ctx: BuildContext, node: CstNodes['name']): IntervalUnit {
	const unit = intervalUnitOf(nameOf(ctx, node));
	if (unit === null) throw unexpectedNode(node);
	return unit;
}

/** `INTERVAL value unit`, `INTERVAL 'text'` and `INTERVAL 'text' unit TO unit`. */
function buildInterval(ctx: BuildContext, node: CstNodes['interval_expression']): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'INTERVAL_TEXT STRING':
			return createNodeOf(node, {
				kind: 'interval',
				value: buildStringToken(ctx, matched.children[1]),
				unit: null,
				endUnit: null,
			});
		case 'INTERVAL_RANGE STRING name TO name':
			return createNodeOf(node, {
				kind: 'interval',
				value: buildStringToken(ctx, matched.children[1]),
				unit: unitOf(ctx, matched.children[2]),
				endUnit: unitOf(ctx, matched.children[4]),
			});
		case 'INTERVAL expression name':
			return createNodeOf(node, {
				kind: 'interval',
				value: buildExpression(ctx, matched.children[1]),
				unit: unitOf(ctx, matched.children[2]),
				endUnit: null,
			});
	}
}
