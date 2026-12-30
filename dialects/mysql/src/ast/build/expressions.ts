import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import { createImpliedNode, isProduction, matchProduction, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstElement, CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	createNodeOf,
	createNodeOfAt,
	descendantsOf,
	endOfParts,
	findNode,
	hasPart,
	isNodePart,
	isTokenPart,
	nodeOf,
	nodePartsOf,
	onlyToken,
	partsOf,
	tokenPartsOf,
} from '../cst.ts';
import type {
	BitValueLiteral,
	CaseExpression,
	ColumnReference,
	Expression,
	FrameBound,
	FunctionArgument,
	FunctionCall,
	HexadecimalLiteral,
	IntegerLiteral,
	Interval,
	IntervalUnit,
	JsonBehavior,
	JsonDualityObject,
	LocalVariable,
	NumericLiteral,
	SortItem,
	TypeName,
	WhenClause,
	WindowFrame,
	WindowReference,
	WindowSpecification,
} from '../types/expressions.ts';
import {
	buildStringConstant,
	buildStringToken,
	encodingNameOf,
	introducerOf,
	nameOf,
	nameOfToken,
	qualifiedNameOf,
	stringOf,
} from './names.ts';
import { buildSelectWithParens } from './queries.ts';
import { buildCastTarget, buildTypeLength } from './types.ts';

/** A node that a chain of operators can continue in. */
type ChainNode = CstNodes['expression' | 'bounded_expression' | 'operand'];

/** The nodes of the values that stand alone in an operand. */
type ValueNode =
	CstNodes['constant' | 'column_ref' | 'function_call' | 'variable' | 'case_expression' | 'select_with_parens'];

function isChainNode(element: CstElement | undefined): element is ChainNode {
	return element !== undefined
		&& (element.kind === 'expression' || element.kind === 'bounded_expression' || element.kind === 'operand');
}

/** The number token of an operand that is a number alone, which a minus before it folds into, or null. */
function numberOfOperand(node: CstNodes['operand']): CstToken | null {
	const [constant] = node.children;
	if (node.children.length !== 1 || constant.kind !== 'constant') return null;
	const [token] = constant.children;
	return token.kind === 'NUM' || token.kind === 'DECIMAL_NUMBER' || token.kind === 'FLOAT_NUMBER' ? token : null;
}

/**
 * The child that a chain continues in: the left operand, the upper bound of BETWEEN, the operand of a prefix operator, the
 * value of `:=` or the right operand of `INTERVAL ... + x`. Null for a node that `buildLeaf` builds.
 */
function nextOfChain(ctx: BuildContext, node: ChainNode): ChainNode | null {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'NOT expression':
		case '+ operand':
		case 'TILDE operand':
		case 'NOT_OPERATOR operand':
		case 'NOT_HIGH_PRECEDENCE operand':
		case 'BINARY operand':
			return matched.children[1];
		case '- operand':
			return numberOfOperand(matched.children[1]) === null ? matched.children[1] : null;
		case 'interval_value + expression':
		case 'interval_value + bounded_expression':
		case 'USER_VARIABLE ASSIGN expression':
			return matched.children[2];
		case 'expression BETWEEN bounded_expression AND expression':
			return matched.children[4];
		case 'expression NOT_PREDICATE BETWEEN bounded_expression AND expression':
			return matched.children[5];
		default: {
			const first = node.children[0];
			return isChainNode(first) ? first : null;
		}
	}
}

/** The operator and the right operand of an AND or an OR, or null for another node. */
function logicalStepOf(
	ctx: BuildContext,
	node: ChainNode,
): { readonly kind: 'and' | 'or'; readonly right: CstNodes['expression'] } | null {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'expression AND expression':
		case 'expression AND_OPERATOR expression':
			return { kind: 'and', right: matched.children[2] };
		case 'expression OR expression':
		case 'expression OR_OPERATOR expression':
			return { kind: 'or', right: matched.children[2] };
		default:
			return null;
	}
}

/**
 * Builds an expression from `expression`, `bounded_expression` or `operand`. The parser nests a chain of operators on one
 * side, such as `a + b + c`, `NOT NOT a` or `@a := @b := 1`, and the chain can be very long. So the walk goes down the
 * chain and through redundant parentheses in a loop, and builds the operators on the way back.
 */
export function buildExpression(ctx: BuildContext, node: ChainNode): Expression {
	const frames: ChainNode[] = [];
	let current: ChainNode | ValueNode = node;
	for (;;) {
		if (!isChainNode(current)) break;
		if (current.kind !== 'operand' && isProduction(ctx, current, 'operand')) {
			current = current.children[0];
			continue;
		}
		if (current.kind === 'operand') {
			if (isProduction(ctx, current, '( expression )')) {
				current = current.children[1];
				continue;
			}
			const children: CstNodes['operand']['children'] = current.children;
			if (children.length === 1 && children[0].type === 'node') {
				current = children[0];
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

/** The operator of each kind of `comparison_operator`. `!=` is `<>`. */
const comparisonOperators = {
	'=': '=',
	'<': '<',
	'>': '>',
	LESS_OR_EQUAL: '<=',
	GREATER_OR_EQUAL: '>=',
	NOT_EQUAL: '<>',
} as const;

const arithmeticOperators: Readonly<Record<string, string>> = {
	VERTICAL_BAR: '|',
	AMPERSAND: '&',
	SHIFT_LEFT: '<<',
	SHIFT_RIGHT: '>>',
	'+': '+',
	'-': '-',
	'*': '*',
	'/': '/',
	'%': '%',
	MOD: '%',
	DIV: 'DIV',
	NULL_SAFE_EQUAL: '<=>',
	'^': '^',
	XOR: 'XOR',
	CONCAT_OPERATOR: '||',
};

/** An operand of an operator, which can be an interval value after `+` and `-`. */
function buildOperandPart(ctx: BuildContext, node: ChainNode | CstNodes['interval_value']): Expression {
	return node.kind === 'interval_value' ? buildInterval(ctx, node) : buildExpression(ctx, node);
}

/** A node of a chain whose child from `nextOfChain` is already built. */
function buildFrame(ctx: BuildContext, node: ChainNode, spine: Expression): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'interval_value + expression':
		case 'interval_value + bounded_expression':
			return createNodeOf(node, {
				kind: 'binaryExpression',
				operator: ['+'],
				left: buildInterval(ctx, matched.children[0]),
				right: spine,
			});
		case 'NOT expression':
		case 'NOT_OPERATOR operand':
		case 'NOT_HIGH_PRECEDENCE operand':
			return createNodeOf(node, { kind: 'not', operand: spine });
		case '+ operand':
			return createNodeOf(node, { kind: 'unaryExpression', operator: ['+'], operand: spine });
		case '- operand':
			return createNodeOf(node, { kind: 'unaryExpression', operator: ['-'], operand: spine });
		case 'TILDE operand':
			return createNodeOf(node, { kind: 'unaryExpression', operator: ['~'], operand: spine });
		case 'BINARY operand':
			// The manual gives BINARY expr and CAST(expr AS BINARY) as equivalent.
			return createNodeOf(node, {
				kind: 'cast',
				expression: spine,
				type: simpleType(matched.children[0], 'binary'),
				timeZone: null,
			});
		case 'USER_VARIABLE ASSIGN expression':
			return createNodeOf(node, {
				kind: 'variableAssignment',
				variable: buildUserVariable(ctx, matched.children[0]),
				value: spine,
			});
		case 'expression comparison_operator ALL select_with_parens':
		case 'expression comparison_operator ANY select_with_parens':
		case 'expression comparison_operator SOME select_with_parens':
			return createNodeOf(node, {
				kind: 'subqueryComparison',
				expression: spine,
				operator: [comparisonOperators[matched.children[1].children[0].kind]],
				quantifier: matched.children[2].kind === 'ALL' ? 'all' : 'any',
				query: buildSelectWithParens(ctx, matched.children[3]),
			});
		case 'expression comparison_operator expression':
			return createNodeOf(node, {
				kind: 'binaryExpression',
				operator: [comparisonOperators[matched.children[1].children[0].kind]],
				left: spine,
				right: buildExpression(ctx, matched.children[2]),
			});
		case 'expression IS expression_optional_not_keyword NULL':
			return createNodeOf(node, {
				kind: 'nullTest',
				expression: spine,
				isNegated: findNode(matched, 'not_keyword') !== null,
			});
		case 'expression IS expression_optional_not_keyword TRUE':
			return createNodeOf(node, {
				kind: 'booleanTest',
				expression: spine,
				value: 'true',
				isNegated: findNode(matched, 'not_keyword') !== null,
			});
		case 'expression IS expression_optional_not_keyword FALSE':
			return createNodeOf(node, {
				kind: 'booleanTest',
				expression: spine,
				value: 'false',
				isNegated: findNode(matched, 'not_keyword') !== null,
			});
		case 'expression IS expression_optional_not_keyword UNKNOWN':
			return createNodeOf(node, {
				kind: 'booleanTest',
				expression: spine,
				value: 'unknown',
				isNegated: findNode(matched, 'not_keyword') !== null,
			});
		case 'expression IN select_with_parens':
			return createNodeOf(node, {
				kind: 'inSubquery',
				expression: spine,
				query: buildSelectWithParens(ctx, matched.children[2]),
				isNegated: false,
			});
		case 'expression NOT_PREDICATE IN select_with_parens':
			return createNodeOf(node, {
				kind: 'inSubquery',
				expression: spine,
				query: buildSelectWithParens(ctx, matched.children[3]),
				isNegated: true,
			});
		case 'expression IN ( expression_list )':
			return createNodeOf(node, {
				kind: 'inList',
				expression: spine,
				values: buildExpressionList(ctx, matched.children[3]),
				isNegated: false,
			});
		case 'expression NOT_PREDICATE IN ( expression_list )':
			return createNodeOf(node, {
				kind: 'inList',
				expression: spine,
				values: buildExpressionList(ctx, matched.children[4]),
				isNegated: true,
			});
		case 'expression BETWEEN bounded_expression AND expression':
			return createNodeOf(node, {
				kind: 'between',
				expression: buildExpression(ctx, matched.children[0]),
				lower: buildExpression(ctx, matched.children[2]),
				upper: spine,
				isNegated: false,
			});
		case 'expression NOT_PREDICATE BETWEEN bounded_expression AND expression':
			return createNodeOf(node, {
				kind: 'between',
				expression: buildExpression(ctx, matched.children[0]),
				lower: buildExpression(ctx, matched.children[3]),
				upper: spine,
				isNegated: true,
			});
		case 'expression LIKE operand':
			return createNodeOf(node, {
				kind: 'like',
				expression: spine,
				pattern: buildExpression(ctx, matched.children[2]),
				escape: null,
				isNegated: false,
			});
		case 'expression LIKE operand ESCAPE operand':
			return createNodeOf(node, {
				kind: 'like',
				expression: spine,
				pattern: buildExpression(ctx, matched.children[2]),
				escape: buildExpression(ctx, matched.children[4]),
				isNegated: false,
			});
		case 'expression NOT_PREDICATE LIKE operand':
			return createNodeOf(node, {
				kind: 'like',
				expression: spine,
				pattern: buildExpression(ctx, matched.children[3]),
				escape: null,
				isNegated: true,
			});
		case 'expression NOT_PREDICATE LIKE operand ESCAPE operand':
			return createNodeOf(node, {
				kind: 'like',
				expression: spine,
				pattern: buildExpression(ctx, matched.children[3]),
				escape: buildExpression(ctx, matched.children[5]),
				isNegated: true,
			});
		case 'expression REGEXP expression':
		case 'expression RLIKE expression':
			return createNodeOf(node, {
				kind: 'regexpMatch',
				expression: spine,
				pattern: buildExpression(ctx, matched.children[2]),
				isNegated: false,
			});
		case 'expression NOT_PREDICATE REGEXP expression':
		case 'expression NOT_PREDICATE RLIKE expression':
			return createNodeOf(node, {
				kind: 'regexpMatch',
				expression: spine,
				pattern: buildExpression(ctx, matched.children[3]),
				isNegated: true,
			});
		case 'expression SOUNDS LIKE expression':
			return createNodeOf(node, { kind: 'soundsLike', left: spine, right: buildExpression(ctx, matched.children[3]) });
		case 'expression MEMBER expression_optional_OF ( operand )':
			return createNodeOf(node, { kind: 'memberOf', value: spine, array: buildExpression(ctx, matched.children[4]) });
		case 'operand COLLATE encoding_name':
			return createNodeOf(node, {
				kind: 'collate',
				expression: spine,
				collation: [encodingNameOf(ctx, matched.children[2])],
			});
	}
	const operator = node.children[1];
	const right = node.children[2];
	if (
		operator === undefined || !Object.hasOwn(arithmeticOperators, operator.kind)
		|| !(isChainNode(right) || isNodePart(right, 'interval_value'))
	) throw unexpectedNode(node);
	return createNodeOf(node, {
		kind: 'binaryExpression',
		operator: [arithmeticOperators[operator.kind]],
		left: spine,
		right: buildOperandPart(ctx, right),
	});
}

/**
 * A `column_ref`. In a program body, a name of one part that a parameter or a local variable has is the variable, as the
 * manual page "Local Variable Scope and Resolution" says: the servers read such a name as the variable, also when a
 * column has it.
 */
export function buildColumnReference(
	ctx: BuildContext,
	node: CstNodes['column_ref' | 'simple_value'],
): ColumnReference | LocalVariable {
	const name = qualifiedNameOf(ctx, node);
	if (name.length === 1 && ctx.localNames.has(name[0].toLowerCase())) {
		return createNodeOf(node, { kind: 'localVariable', name: name[0] });
	}
	return createNodeOf(node, { kind: 'columnReference', name });
}

/** The node of a value that the chain of `buildExpression` ends in. */
function buildLeaf(ctx: BuildContext, node: ChainNode | ValueNode): Expression {
	switch (node.kind) {
		case 'constant':
			return buildConstant(ctx, node);
		case 'column_ref':
			return buildColumnReference(ctx, node);
		case 'function_call':
			return buildFunctionCall(ctx, node);
		case 'variable':
			return buildVariable(ctx, node);
		case 'case_expression':
			return buildCase(ctx, node);
		case 'select_with_parens':
			return createNodeOf(node, { kind: 'scalarSubquery', query: buildSelectWithParens(ctx, node) });
	}
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'PARAM_MARKER':
			return buildParameter(ctx, node, matched.children[0]);
		case '- operand': {
			const token = numberOfOperand(matched.children[1]);
			if (token === null) throw unexpectedNode(node);
			return buildNumber(ctx, node, token, true);
		}
		case 'column_ref JSON_EXTRACT_OPERATOR STRING_LITERAL':
		case 'column_ref JSON_UNQUOTE_OPERATOR STRING_LITERAL':
			return createNodeOf(node, {
				kind: 'binaryExpression',
				operator: [textOf(ctx.source, matched.children[1])],
				left: buildColumnReference(ctx, matched.children[0]),
				right: buildStringToken(ctx, matched.children[2]),
			});
		case '( expression , expression_list )':
			return createNodeOf(node, {
				kind: 'row',
				items: [buildExpression(ctx, matched.children[1]), ...buildExpressionList(ctx, matched.children[3])],
			});
		case 'ROW ( expression , expression_list )':
			return createNodeOf(node, {
				kind: 'row',
				items: [buildExpression(ctx, matched.children[2]), ...buildExpressionList(ctx, matched.children[4])],
			});
		case 'EXISTS select_with_parens':
			return createNodeOf(node, { kind: 'exists', query: buildSelectWithParens(ctx, matched.children[1]) });
		case 'LEFT_BRACE identifier expression RIGHT_BRACE':
			return createNodeOf(node, {
				kind: 'odbcEscape',
				type: nameOf(ctx, matched.children[1]),
				expression: buildExpression(ctx, matched.children[2]),
			});
		default:
			throw unexpectedNode(node);
	}
}

/** A `?` with its number in the statement. */
function buildParameter(ctx: BuildContext, node: ChainNode | CstNodes['frame_offset'], marker: CstToken): Expression {
	const number = ctx.parameters.get(marker.start);
	if (number === undefined) throw unexpectedNode(node);
	return createNodeOf(node, { kind: 'parameter', number });
}

/** The items of `expression_list`. */
export function buildExpressionList(ctx: BuildContext, node: CstNodes['expression_list']): Expression[] {
	return nodePartsOf(node, 'expression').map((item) => buildExpression(ctx, item));
}

/** The items of `value_list`: expressions and DEFAULT. */
export function buildValueList(ctx: BuildContext, node: CstNodes['value_list']): Expression[] {
	return partsOf(node).flatMap((part): Expression[] => {
		if (isNodePart(part, 'expression')) return [buildExpression(ctx, part)];
		if (isTokenPart(part, 'DEFAULT')) return [createNodeOf(part, { kind: 'default' })];
		return [];
	});
}

/** A typed name without attributes, such as the BINARY of `BINARY x`. */
function simpleType(cst: CstElement, name: string): TypeName {
	return createNodeOf(cst, {
		kind: 'typeName',
		name,
		length: null,
		scale: null,
		isUnsigned: false,
		isZerofill: false,
		characterSet: null,
		isBinary: false,
		values: [],
		isArray: false,
	});
}

/** An integer that JavaScript holds exactly, or a numeric literal with its digits. */
function integerOrNumeric(cst: CstElement, start: number, end: number, value: bigint): IntegerLiteral | NumericLiteral {
	const number = Number(value);
	if (Number.isSafeInteger(number)) return createNodeOfAt(cst, start, end, { kind: 'integerLiteral', value: number });
	return createNodeOfAt(cst, start, end, { kind: 'numericLiteral', value: value.toString() });
}

/** A number token, with a minus before it when `isNegative`. A number with a point or an exponent keeps its digits. */
export function buildNumber(
	ctx: BuildContext,
	cst: CstElement,
	token: CstToken,
	isNegative: boolean,
): IntegerLiteral | NumericLiteral {
	const text = textOf(ctx.source, token);
	if (token.kind === 'NUM') return integerOrNumeric(cst, cst.start, cst.end, isNegative ? -BigInt(text) : BigInt(text));
	return createNodeOfAt(cst, cst.start, cst.end, { kind: 'numericLiteral', value: isNegative ? `-${text}` : text });
}

/** `constant`: strings, numbers, hexadecimal and bit values, NULL, TRUE, FALSE and the temporal literals. */
export function buildConstant(ctx: BuildContext, node: CstNodes['constant']): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'string_constant':
			return buildStringConstant(ctx, matched.children[0]);
		case 'NUM':
		case 'DECIMAL_NUMBER':
		case 'FLOAT_NUMBER':
			return buildNumber(ctx, node, matched.children[0], false);
		case 'NULL':
			return createNodeOf(node, { kind: 'nullLiteral' });
		case 'TRUE':
			return createNodeOf(node, { kind: 'booleanLiteral', value: true });
		case 'FALSE':
			return createNodeOf(node, { kind: 'booleanLiteral', value: false });
		case 'DATE STRING_LITERAL':
			return createNodeOf(node, { kind: 'temporalLiteral', type: 'date', value: stringOf(ctx, matched.children[1]) });
		case 'TIME STRING_LITERAL':
			return createNodeOf(node, { kind: 'temporalLiteral', type: 'time', value: stringOf(ctx, matched.children[1]) });
		case 'TIMESTAMP STRING_LITERAL':
			return createNodeOf(node, {
				kind: 'temporalLiteral',
				type: 'timestamp',
				value: stringOf(ctx, matched.children[1]),
			});
		case 'constant_optional_CHARSET_INTRODUCER HEX_NUMBER':
		case 'constant_optional_CHARSET_INTRODUCER BIN_NUMBER':
			return buildBinaryValue(ctx, node, partsOf(matched));
	}
}

/** A hexadecimal or bit value, with the character set of an introducer before it. */
export function buildBinaryValue(
	ctx: BuildContext,
	cst: CstElement,
	parts: readonly CstElement[],
): HexadecimalLiteral | BitValueLiteral {
	const introducer = parts.length === 2 ? (parts[0] as CstToken) : null;
	const token = parts[parts.length - 1] as CstToken;
	const characterSet = introducer === null ? null : introducerOf(ctx, introducer);
	const text = textOf(ctx.source, token);
	const digits = text.startsWith('0') ? text.slice(2) : text.slice(2, -1);
	if (token.kind === 'HEX_NUMBER') {
		const value = digits.toLowerCase();
		// The manual: `0xaaa` is interpreted as `0x0aaa`.
		return createNodeOf(cst, {
			kind: 'hexadecimalLiteral',
			value: value.length % 2 === 1 ? `0${value}` : value,
			characterSet,
		});
	}
	return createNodeOf(cst, { kind: 'bitValueLiteral', value: digits, characterSet });
}

/** The value of a token USER_VARIABLE: the name after `@`, without quotes. */
export function buildUserVariable(ctx: BuildContext, token: CstToken): Expression & { readonly kind: 'userVariable' } {
	const name = textOf(ctx.source, token).slice(1);
	const quote = name[0];
	const value = quote === '`' || quote === '"' || quote === "'"
		? nameOfToken(ctx, { ...token, start: token.start + 1 })
		: name;
	const isString = quote === "'" || (quote === '"' && !ctx.mode.hasAnsiQuotes);
	return createNodeOf(token, {
		kind: 'userVariable',
		name: isString ? stringOf(ctx, { ...token, start: token.start + 1 }) : value,
	});
}

/** A user variable, or a system variable with its scope. `@@local` is `@@session`. */
function buildVariable(ctx: BuildContext, node: CstNodes['variable']): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'USER_VARIABLE':
			return buildUserVariable(ctx, matched.children[0]);
		case 'AT_SIGN identifier':
			return createNodeOf(node, { kind: 'userVariable', name: nameOf(ctx, matched.children[1]) });
		case 'AT_SIGN STRING_LITERAL':
			return createNodeOf(node, { kind: 'userVariable', name: stringOf(ctx, matched.children[1]) });
		case 'AT_AT column_ref': {
			const name = qualifiedNameOf(ctx, matched.children[1]);
			const scopeWord = name.length > 1 ? name[0].toLowerCase() : '';
			const scope = scopeWord === 'global'
				? 'global'
				: scopeWord === 'session' || scopeWord === 'local'
				? 'session'
				: null;
			return createNodeOf(node, { kind: 'systemVariable', scope, name: scope === null ? name : name.slice(1) });
		}
	}
}

function buildCase(ctx: BuildContext, node: CstNodes['case_expression']): CaseExpression {
	const parts = partsOf(node);
	let argument: Expression | null = null;
	let defaultResult: Expression | null = null;
	const whenClauses: WhenClause[] = [];
	for (let index = 0; index < parts.length; index++) {
		const part = parts[index];
		if (isNodePart(part, 'when_clause')) {
			const [condition, result] = nodePartsOf(part, 'expression');
			whenClauses.push(
				createNodeOf(part, {
					kind: 'whenClause',
					condition: buildExpression(ctx, condition),
					result: buildExpression(ctx, result),
				}),
			);
		} else if (isNodePart(part, 'expression')) {
			if (isTokenPart(parts[index - 1], 'ELSE')) defaultResult = buildExpression(ctx, part);
			else argument = buildExpression(ctx, part);
		}
	}
	return createNodeOf(node, { kind: 'case', argument, whenClauses, defaultResult });
}

const intervalUnits: ReadonlyMap<string, IntervalUnit> = new Map(
	(
		[
			'microsecond',
			'second',
			'minute',
			'hour',
			'day',
			'week',
			'month',
			'quarter',
			'year',
			'secondMicrosecond',
			'minuteMicrosecond',
			'minuteSecond',
			'hourMicrosecond',
			'hourSecond',
			'hourMinute',
			'dayMicrosecond',
			'daySecond',
			'dayMinute',
			'dayHour',
			'yearMonth',
		] as const
	).map((unit) => [unit.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase(), unit]),
);

/** The camelCase name of an interval unit keyword, such as `dayHour` for DAY_HOUR. */
export function intervalUnitOf(node: CstNodes['interval_unit']): IntervalUnit {
	const unit = intervalUnits.get(onlyToken(node).kind);
	if (unit === undefined) throw unexpectedNode(node);
	return unit;
}

const formatTypes = { DATE: 'date', TIME: 'time', DATETIME: 'datetime', TIMESTAMP: 'timestamp' } as const;

/** `INTERVAL value unit`. */
export function buildInterval(ctx: BuildContext, node: CstNodes['interval_value']): Interval {
	return createNodeOf(node, {
		kind: 'interval',
		value: buildExpression(ctx, nodeOf(node, 'expression')),
		unit: intervalUnitOf(nodeOf(node, 'interval_unit')),
	});
}

function callFields(
	name: readonly string[],
	args: readonly FunctionArgument[],
): Omit<FunctionCall, 'start' | 'end' | 'cst'> {
	return {
		kind: 'functionCall',
		name,
		arguments: args,
		hasStar: false,
		isDistinct: false,
		orderBy: [],
		over: null,
		separator: null,
		characterSet: null,
		nullTreatment: null,
		isAbsentOnNull: false,
		isFromLast: false,
	};
}

/** The alias of `target_alias`: a name, or a string, in the spelling of the source. */
export function aliasOf(ctx: BuildContext, node: CstNodes['target_alias']): string {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'IDENT':
			return nameOfToken(ctx, matched.children[0]);
		case 'alias_keyword':
			return nameOf(ctx, matched.children[0]);
		case 'STRING_LITERAL':
			return stringOf(ctx, matched.children[0]);
		case 'AS identifier':
			return nameOf(ctx, matched.children[1]);
		case 'AS STRING_LITERAL':
			return stringOf(ctx, matched.children[1]);
	}
}

/** One argument of `function_argument`. */
function buildFunctionArgument(ctx: BuildContext, node: CstNodes['function_argument']): FunctionArgument {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'interval_value':
			return buildInterval(ctx, matched.children[0]);
		case 'expression function_argument_optional_target_alias': {
			const expression = buildExpression(ctx, matched.children[0]);
			const alias = findNode(matched, 'target_alias');
			return alias === null
				? expression
				: createNodeOf(node, { kind: 'aliasedArgument', expression, alias: aliasOf(ctx, alias) });
		}
		case 'expression AS CHAR type_length':
		case 'expression AS BINARY type_length': {
			const expression = buildExpression(ctx, matched.children[0]);
			const word = matched.children[2];
			const length = matched.children[3];
			const type = createNodeOfAt(node, word.start, length.end, {
				...simpleType(word, word.kind === 'CHAR' ? 'char' : 'binary'),
				length: buildTypeLength(ctx, length),
			});
			return createNodeOf(node, { kind: 'typedArgument', expression, type });
		}
	}
}

/** `function_call`: a call by name, a call of a stored function `db.f()`, a function without parentheses, and the special forms. */
export function buildFunctionCall(ctx: BuildContext, node: CstNodes['function_call']): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'niladic_keyword':
			return createNodeOf(node, callFields([nameOf(ctx, matched.children[0])], []));
		case 'identifier . identifier ( function_call_optional_expression_list )': {
			const list = findNode(matched, 'expression_list');
			return createNodeOf(
				node,
				callFields(qualifiedNameOf(ctx, node), list === null ? [] : buildExpressionList(ctx, list)),
			);
		}
		case 'special_function':
			return buildSpecialFunction(ctx, matched.children[0]);
		case 'aggregate_call':
			return buildAggregateCall(ctx, matched.children[0]);
		case 'window_function_call':
			return buildWindowFunctionCall(ctx, matched.children[0]);
		case 'function_name ( function_call_optional_call_arguments )':
			return buildNamedCall(ctx, node, matched.children[0]);
		case 'duality_object':
			return buildDualityObject(ctx, matched.children[0]);
	}
}

/** `JSON_DUALITY_OBJECT(...)`: the annotations without parentheses stand without commas, and NO adds the negation. */
function buildDualityObject(ctx: BuildContext, node: CstNodes['duality_object']): JsonDualityObject {
	const annotations: JsonDualityObject['annotations'][number][] = [];
	const pairList = descendantsOf(node, 'duality_pair_list')[0];
	// The annotations stand before the pairs. The pairs can hold the annotations of a nested object.
	for (const annotation of descendantsOf(node, 'duality_annotation').filter((item) => item.start < pairList.start)) {
		const words = tokenPartsOf(annotation).map((token) => token.kind);
		const change = words[words.length - 1] === 'INSERT'
			? 'Insert'
			: words[words.length - 1] === 'UPDATE'
			? 'Update'
			: 'Delete';
		annotations.push(words[0] === 'NO' ? `no${change}` : (change.toLowerCase() as 'insert' | 'update' | 'delete'));
	}
	const pairs = descendantsOf(pairList, 'duality_pair').map((pair) => {
		return createNodeOf(pair, {
			kind: 'jsonDualityPair',
			key: buildStringToken(ctx, pair.children[0]),
			value: buildExpression(ctx, pair.children[2]),
		});
	});
	return createNodeOf(node, {
		kind: 'jsonDualityObject',
		name: nameOf(ctx, nodeOf(node, 'function_name')),
		annotations,
		pairs,
	});
}

function buildNamedCall(
	ctx: BuildContext,
	node: CstNodes['function_call'],
	nameNode: CstNodes['function_name'],
): Expression {
	const nameToken = onlyToken(nameNode);
	const name = [nameOfToken(ctx, nameToken)];
	const argumentsNode = findNode(node, 'call_arguments');
	if (argumentsNode === null) {
		return nameToken.kind === 'TRIM'
			? unexpected(node)
			: createNodeOf(node, callFields(name, []));
	}
	const parts = partsOf(argumentsNode);
	const list = findNode(argumentsNode, 'function_argument_list');
	if (list !== null) {
		const args = nodePartsOf(list, 'function_argument').map((item) => buildFunctionArgument(ctx, item));
		if (nameToken.kind === 'TRIM') {
			if (args.length !== 1 || args[0].kind === 'aliasedArgument' || args[0].kind === 'typedArgument') {
				throw unexpectedNode(node);
			}
			return createNodeOf(node, { kind: 'trim', side: 'both', characters: null, expression: args[0] });
		}
		const encoding = findNode(argumentsNode, 'encoding_name');
		return createNodeOf(node, {
			...callFields(name, args),
			characterSet: encoding === null ? null : encodingNameOf(ctx, encoding),
		});
	}
	const side = parts[0];
	if (isTokenPart(side, 'BOTH', 'LEADING', 'TRAILING')) {
		const expressions = nodePartsOf(argumentsNode, 'expression');
		return createNodeOf(node, {
			kind: 'trim',
			side: side.kind === 'BOTH' ? 'both' : side.kind === 'LEADING' ? 'leading' : 'trailing',
			characters: expressions.length === 2 ? buildExpression(ctx, expressions[0]) : null,
			expression: buildExpression(ctx, expressions[expressions.length - 1]),
		});
	}
	const expressions = nodePartsOf(argumentsNode, 'expression').map((item) => buildExpression(ctx, item));
	if (nameToken.kind === 'TRIM') {
		if (expressions.length !== 2) throw unexpectedNode(node);
		return createNodeOf(node, { kind: 'trim', side: 'both', characters: expressions[0], expression: expressions[1] });
	}
	// The manual: SUBSTRING(str FROM pos FOR len) is SUBSTRING(str, pos, len).
	return createNodeOf(node, callFields(name, expressions));
}

function unexpected(node: CstNode): never {
	throw unexpectedNode(node);
}

export function buildJsonBehaviors(
	ctx: BuildContext,
	node: CstNodes['json_on_conditions'] | null,
): { onEmpty: JsonBehavior | null; onError: JsonBehavior | null } {
	let onEmpty: JsonBehavior | null = null;
	let onError: JsonBehavior | null = null;
	for (const condition of node === null ? [] : nodePartsOf(node, 'json_on_condition')) {
		const parts = partsOf(condition);
		const [word] = condition.children;
		const operand = findNode(condition, 'operand');
		const behavior = createNodeOfAt(condition, condition.start, (parts[parts.length - 3] ?? parts[0]).end, {
			kind: 'jsonBehavior',
			behavior: word.kind === 'ERROR' ? 'error' : word.kind === 'NULL' ? 'null' : 'default',
			expression: operand === null ? null : buildExpression(ctx, operand),
		});
		if (isTokenPart(parts[parts.length - 1], 'EMPTY')) onEmpty = behavior;
		else onError = behavior;
	}
	return { onEmpty, onError };
}

function buildSpecialFunction(ctx: BuildContext, node: CstNodes['special_function']): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'CAST ( expression AT TIME ZONE special_function_optional_INTERVAL STRING_LITERAL AS DATETIME special_function_optional_fractional_seconds_precision )': {
			const datetime = matched.children[9];
			const precision = findNode(matched, 'fractional_seconds_precision');
			const type = createNodeOfAt(node, datetime.start, (precision ?? datetime).end, {
				...simpleType(datetime, 'datetime'),
				length: precision === null ? null : buildTypeLength(ctx, precision),
			});
			return createNodeOf(node, {
				kind: 'cast',
				expression: buildExpression(ctx, matched.children[2]),
				type,
				timeZone: stringOf(ctx, matched.children[7]),
			});
		}
		case 'CAST ( expression AS cast_target special_function_optional_ARRAY )': {
			const target = matched.children[4];
			const [array] = matched.children[5].children;
			const base = buildCastTarget(ctx, target);
			const type = array === undefined
				? base
				: createNodeOfAt(target, target.start, array.end, { ...base, isArray: true });
			return createNodeOf(node, {
				kind: 'cast',
				expression: buildExpression(ctx, matched.children[2]),
				type,
				timeZone: null,
			});
		}
		case 'CONVERT ( expression USING encoding_name )':
			return createNodeOf(node, {
				kind: 'convertUsing',
				expression: buildExpression(ctx, matched.children[2]),
				characterSet: encodingNameOf(ctx, matched.children[4]),
			});
		case 'CONVERT ( expression , cast_target )':
			return createNodeOf(node, {
				kind: 'cast',
				expression: buildExpression(ctx, matched.children[2]),
				type: buildCastTarget(ctx, matched.children[4]),
				timeZone: null,
			});
		case 'EXTRACT ( interval_unit FROM expression )':
			return createNodeOf(node, {
				kind: 'extract',
				field: intervalUnitOf(matched.children[2]),
				source: buildExpression(ctx, matched.children[4]),
			});
		case 'POSITION ( bounded_expression IN expression )':
			// The manual: POSITION(substr IN str) is a synonym for LOCATE(substr, str).
			return createNodeOf(
				node,
				callFields([nameOfToken(ctx, matched.children[0])], [
					buildExpression(ctx, matched.children[2]),
					buildExpression(ctx, matched.children[4]),
				]),
			);
		case 'TIMESTAMPADD ( interval_unit , expression , expression )':
			return createNodeOf(node, {
				kind: 'timestampAdd',
				unit: intervalUnitOf(matched.children[2]),
				interval: buildExpression(ctx, matched.children[4]),
				expression: buildExpression(ctx, matched.children[6]),
			});
		case 'TIMESTAMPDIFF ( interval_unit , expression , expression )':
			return createNodeOf(node, {
				kind: 'timestampDiff',
				unit: intervalUnitOf(matched.children[2]),
				startValue: buildExpression(ctx, matched.children[4]),
				endValue: buildExpression(ctx, matched.children[6]),
			});
		case 'GET_FORMAT ( DATE , expression )':
		case 'GET_FORMAT ( TIME , expression )':
		case 'GET_FORMAT ( DATETIME , expression )':
		case 'GET_FORMAT ( TIMESTAMP , expression )':
			return createNodeOf(node, {
				kind: 'getFormat',
				type: formatTypes[matched.children[2].kind],
				locale: buildExpression(ctx, matched.children[4]),
			});
		case 'JSON_VALUE ( expression , string_constant special_function_optional_RETURNING_cast_target special_function_optional_json_on_conditions )': {
			const returning = findNode(matched, 'cast_target');
			return createNodeOf(node, {
				kind: 'jsonValue',
				document: buildExpression(ctx, matched.children[2]),
				path: buildStringConstant(ctx, matched.children[4]),
				returning: returning === null ? null : buildCastTarget(ctx, returning),
				...buildJsonBehaviors(ctx, findNode(matched, 'json_on_conditions')),
			});
		}
		case 'MATCH column_list AGAINST ( expression special_function_optional_search_modifier )':
			return buildFullTextMatch(ctx, matched, matched.children[1], matched.children[4]);
		case 'MATCH ( column_list ) AGAINST ( expression special_function_optional_search_modifier )':
			return buildFullTextMatch(ctx, matched, matched.children[2], matched.children[6]);
		case 'GROUP_CONCAT ( special_function_optional_distinct_word expression_list special_function_optional_sort_clause special_function_optional_SEPARATOR_string_constant ) special_function_optional_over_clause': {
			const sort = findNode(matched, 'sort_clause');
			const separator = findNode(matched, 'string_constant');
			const over = findNode(matched, 'over_clause');
			return createNodeOf(node, {
				...callFields([nameOfToken(ctx, matched.children[0])], buildExpressionList(ctx, matched.children[3])),
				isDistinct: findNode(matched, 'distinct_word') !== null,
				orderBy: sort === null ? [] : buildSortClause(ctx, sort),
				separator: separator === null ? null : buildStringConstant(ctx, separator),
				over: over === null ? null : buildOver(ctx, over),
			});
		}
	}
}

function buildFullTextMatch(
	ctx: BuildContext,
	node: CstNodes['special_function'],
	columns: CstNodes['column_list'],
	query: CstNodes['expression'],
): Expression {
	const modifier = findNode(node, 'search_modifier');
	const words: string[] = modifier === null ? [] : tokenPartsOf(modifier).map((token) => token.kind);
	return createNodeOf(node, {
		kind: 'fullTextMatch',
		columns: nodePartsOf(columns, 'column_ref').map((item) =>
			createNodeOf(item, { kind: 'columnReference', name: qualifiedNameOf(ctx, item) })
		),
		query: buildExpression(ctx, query),
		mode: words.includes('BOOLEAN') ? 'boolean' : 'naturalLanguage',
		hasQueryExpansion: words.includes('EXPANSION'),
	});
}

/** An aggregate. `ALL` adds nothing, and `NULL ON NULL` of JSON_ARRAYAGG is the default. */
function buildAggregateCall(ctx: BuildContext, node: CstNodes['aggregate_call']): FunctionCall {
	const name = [nameOf(ctx, node.children[0])];
	const over = findNode(node, 'over_clause');
	const nullClause = findNode(node, 'null_clause');
	return createNodeOf(node, {
		...callFields(
			name,
			nodePartsOf(node, 'aggregate_argument').map((item) => buildExpression(ctx, nodeOf(item, 'expression'))),
		),
		hasStar: hasPart(node, '*'),
		isDistinct: findNode(node, 'distinct_word') !== null,
		over: over === null ? null : buildOver(ctx, over),
		isAbsentOnNull: nullClause !== null && tokenPartsOf(nullClause)[0].kind === 'ABSENT',
	});
}

function buildWindowFunctionCall(ctx: BuildContext, node: CstNodes['window_function_call']): FunctionCall {
	const list = findNode(node, 'expression_list');
	const treatment = findNode(node, 'null_treatment');
	return createNodeOf(node, {
		...callFields([nameOf(ctx, node.children[0])], list === null ? [] : buildExpressionList(ctx, list)),
		nullTreatment: treatment === null ? null : tokenPartsOf(treatment)[0].kind === 'RESPECT' ? 'respect' : 'ignore',
		isFromLast: hasPart(node, 'LAST'),
		over: buildOver(ctx, nodeOf(node, 'over_clause')),
	});
}

/** `OVER name` or `OVER (specification)`. */
export function buildOver(ctx: BuildContext, node: CstNodes['over_clause']): WindowSpecification | WindowReference {
	const specification = findNode(node, 'window_specification');
	if (specification === null) {
		return createNodeOf(node, { kind: 'windowReference', name: nameOf(ctx, nodeOf(node, 'identifier')) });
	}
	const parts = partsOf(node);
	return buildWindowSpecification(ctx, specification, parts[1].start, parts[parts.length - 1].end);
}

/** The body of `OVER (...)` or of a named window, with the range of its parentheses. */
export function buildWindowSpecification(
	ctx: BuildContext,
	node: CstNodes['window_specification'],
	start: number,
	end: number,
): WindowSpecification {
	const reference = findNode(node, 'identifier');
	const partition = findNode(node, 'expression_list');
	const sort = findNode(node, 'sort_clause');
	const frame = findNode(node, 'frame_clause');
	return createNodeOfAt(node, start, end, {
		kind: 'windowSpecification',
		referenceName: reference === null ? null : nameOf(ctx, reference),
		partitionBy: partition === null ? [] : buildExpressionList(ctx, partition),
		orderBy: sort === null ? [] : buildSortClause(ctx, sort),
		frame: frame === null ? null : buildWindowFrame(ctx, frame),
	});
}

/** A frame with one bound has the implied end CURRENT ROW. `EXCLUDE NO OTHERS` is no exclusion. */
function buildWindowFrame(ctx: BuildContext, node: CstNodes['frame_clause']): WindowFrame {
	const bounds = nodePartsOf(node, 'frame_bound');
	const exclusion = findNode(node, 'frame_exclusion');
	const exclusionWord = exclusion === null ? null : tokenPartsOf(exclusion)[0].kind;
	return createNodeOf(node, {
		kind: 'windowFrame',
		unit: hasPart(node, 'ROWS') ? 'rows' : 'range',
		startBound: buildFrameBound(ctx, bounds[0]),
		endBound: bounds[1] === undefined
			? createImpliedNode<FrameBound>(node, { kind: 'frameBound', boundType: 'currentRow', offset: null })
			: buildFrameBound(ctx, bounds[1]),
		exclusion: exclusionWord === 'CURRENT'
			? 'currentRow'
			: exclusionWord === 'GROUP'
			? 'group'
			: exclusionWord === 'TIES'
			? 'ties'
			: null,
	});
}

function buildFrameBound(ctx: BuildContext, node: CstNodes['frame_bound']): FrameBound {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'UNBOUNDED PRECEDING':
			return createNodeOf(node, { kind: 'frameBound', boundType: 'unboundedPreceding', offset: null });
		case 'UNBOUNDED FOLLOWING':
			return createNodeOf(node, { kind: 'frameBound', boundType: 'unboundedFollowing', offset: null });
		case 'CURRENT ROW':
			return createNodeOf(node, { kind: 'frameBound', boundType: 'currentRow', offset: null });
		case 'frame_offset PRECEDING':
			return createNodeOf(node, {
				kind: 'frameBound',
				boundType: 'preceding',
				offset: buildFrameOffset(ctx, matched.children[0]),
			});
		case 'frame_offset FOLLOWING':
			return createNodeOf(node, {
				kind: 'frameBound',
				boundType: 'following',
				offset: buildFrameOffset(ctx, matched.children[0]),
			});
	}
}

function buildFrameOffset(ctx: BuildContext, node: CstNodes['frame_offset']): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'INTERVAL expression interval_unit':
			return createNodeOf(node, {
				kind: 'interval',
				value: buildExpression(ctx, matched.children[1]),
				unit: intervalUnitOf(matched.children[2]),
			});
		case 'PARAM_MARKER':
			return buildParameter(ctx, node, matched.children[0]);
		case 'NUM':
		case 'DECIMAL_NUMBER':
		case 'FLOAT_NUMBER':
			return buildNumber(ctx, node, matched.children[0], false);
	}
}

/** The items of `sort_clause`. A missing direction is `asc`. */
export function buildSortClause(ctx: BuildContext, node: CstNodes['sort_clause']): SortItem[] {
	return nodePartsOf(node, 'sortby').map((item) => {
		const parts = partsOf(item);
		const direction = parts.find((part) => isTokenPart(part, 'ASC', 'DESC'));
		return createNodeOfAt(item, item.start, endOfParts(item, parts), {
			kind: 'sortItem',
			expression: buildExpression(ctx, item.children[0]),
			direction: direction?.kind === 'DESC' ? 'desc' : 'asc',
		});
	});
}
