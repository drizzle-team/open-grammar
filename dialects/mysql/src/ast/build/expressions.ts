import type { CstElement, CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { createImpliedNode, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { createNodeOf, createNodeOfAt, descendantsOf, endOfParts, findNode, nodeOf, nodePartsOf, onlyToken, partsOf, tokenOf, tokenPartsOf, type BuildContext } from '../cst.ts';
import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import type {
	AliasedArgument,
	CaseExpression,
	ColumnReference,
	Expression,
	FrameBound,
	FunctionArgument,
	FunctionCall,
	GetFormat,
	HexadecimalLiteral,
	BitValueLiteral,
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
import { buildStringConstant, buildStringToken, encodingNameOf, introducerOf, nameOf, nameOfToken, qualifiedNameOf, stringOf } from './names.ts';
import { buildSelectWithParens } from './queries.ts';
import { buildCastTarget, buildTypeLength } from './types.ts';

const expressionRules: ReadonlySet<string> = new Set(['expression', 'bounded_expression', 'operand']);

function isNodePart<K extends string>(part: CstElement | undefined, kind?: K): part is CstNode & { readonly kind: K } {
	return part !== undefined && part.type === 'node' && (kind === undefined || part.kind === kind);
}

function isTokenPart<K extends string>(part: CstElement | undefined, ...kinds: K[]): part is CstToken & { readonly kind: K } {
	return part !== undefined && part.type === 'token' && (kinds as readonly string[]).includes(part.kind);
}

const prefixTokens: ReadonlySet<string> = new Set(['NOT', 'NOT_OPERATOR', 'NOT_HIGH_PRECEDENCE', '+', '-', 'TILDE', 'BINARY']);

const numberTokens: ReadonlySet<string> = new Set(['NUM', 'DECIMAL_NUMBER', 'FLOAT_NUMBER']);

/** The number token of an operand that is a number alone, which a minus before it folds into, or null. */
function numberOfOperand(part: CstElement | undefined): CstToken | null {
	if (!isNodePart(part, 'operand') || part.children.length !== 1 || !isNodePart(part.children[0], 'constant')) return null;
	const constant = part.children[0];
	const token = constant.children[0];
	return constant.children.length === 1 && token.type === 'token' && numberTokens.has(token.kind) ? token : null;
}

/**
 * The part that a chain continues in: the left operand, the upper bound of BETWEEN, the operand of a prefix operator, the
 * value of `:=` or the right operand of `INTERVAL ... + x`. -1 for no chain.
 */
function spineOf(parts: readonly CstElement[]): number {
	if (isNodePart(parts[0]) && expressionRules.has(parts[0].kind) && parts.length >= 2) {
		return parts.some((part) => isTokenPart(part, 'BETWEEN')) ? parts.length - 1 : 0;
	}
	if (parts.length === 2 && parts[0].type === 'token' && prefixTokens.has(parts[0].kind)) return parts[0].kind === '-' && numberOfOperand(parts[1]) !== null ? -1 : 1;
	if (parts.length === 3 && isTokenPart(parts[0], 'USER_VARIABLE') && isTokenPart(parts[1], 'ASSIGN')) return 2;
	if (parts.length === 3 && isNodePart(parts[0], 'interval_value')) return 2;
	return -1;
}

interface Frame {
	readonly node: CstNode;
	readonly parts: readonly CstElement[];
}

function logicalOperatorOf(frame: Frame): 'and' | 'or' | null {
	const operator = frame.parts[1];
	if (frame.parts.length !== 3 || !isNodePart(frame.parts[0]) || operator.type !== 'token') return null;
	if (operator.kind === 'AND' || operator.kind === 'AND_OPERATOR') return 'and';
	if (operator.kind === 'OR' || operator.kind === 'OR_OPERATOR') return 'or';
	return null;
}

/**
 * Builds an expression from `expression`, `bounded_expression` or `operand`. The parser nests a chain of operators on one
 * side, such as `a + b + c`, `NOT NOT a` or `@a := @b := 1`, and the chain can be very long. So the walk goes down the
 * chain and through redundant parentheses in a loop, and builds the operators on the way back.
 */
export function buildExpression(ctx: BuildContext, node: CstNode): Expression {
	const frames: Frame[] = [];
	let current = node;
	for (;;) {
		if (!expressionRules.has(current.kind)) break;
		const parts = partsOf(current);
		if (parts.length === 1 && isNodePart(parts[0])) {
			current = parts[0];
			continue;
		}
		if (parts.length === 3 && isTokenPart(parts[0], '(') && isNodePart(parts[1], 'expression') && isTokenPart(parts[2], ')')) {
			current = parts[1];
			continue;
		}
		const spine = spineOf(parts);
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

const comparisonOperators: Readonly<Record<string, string>> = { '=': '=', '<': '<', '>': '>', LESS_OR_EQUAL: '<=', GREATER_OR_EQUAL: '>=', NOT_EQUAL: '<>' };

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

/** The operator of a `comparison_operator` node. `!=` is `<>`. */
function comparisonOf(node: CstNode): string {
	const operator = comparisonOperators[onlyToken(node).kind];
	if (operator === undefined) throw unexpectedNode(node);
	return operator;
}

/** An operand of an operator, which can be an interval value after `+` and `-`. */
function buildOperandPart(ctx: BuildContext, part: CstElement | undefined): Expression {
	if (isNodePart(part, 'interval_value')) return buildInterval(ctx, part);
	if (!isNodePart(part)) throw new Error('The AST builder expects an operand.');
	return buildExpression(ctx, part);
}

/** A node of a chain whose spine part is already built. */
function buildFrame(ctx: BuildContext, frame: Frame, spine: Expression): Expression {
	const { node, parts } = frame;
	const first = parts[0];
	if (isNodePart(first, 'interval_value')) return createNodeOf(node, { kind: 'binaryExpression', operator: ['+'], left: buildInterval(ctx, first), right: spine });
	if (first.type === 'token') {
		switch (first.kind) {
			case 'NOT':
			case 'NOT_OPERATOR':
			case 'NOT_HIGH_PRECEDENCE':
				return createNodeOf(node, { kind: 'not', operand: spine });
			case '+':
			case '-':
			case 'TILDE':
				return createNodeOf(node, { kind: 'unaryExpression', operator: [first.kind === 'TILDE' ? '~' : first.kind], operand: spine });
			case 'BINARY':
				// The manual gives BINARY expr and CAST(expr AS BINARY) as equivalent.
				return createNodeOf(node, { kind: 'cast', expression: spine, type: simpleType(first, 'binary'), timeZone: null });
			case 'USER_VARIABLE':
				return createNodeOf(node, { kind: 'variableAssignment', variable: buildUserVariable(ctx, first), value: spine });
		}
		throw unexpectedNode(node);
	}
	const operator = parts[1];
	if (isNodePart(operator, 'comparison_operator')) {
		const quantifier = parts[2];
		if (isTokenPart(quantifier, 'ALL', 'ANY', 'SOME')) {
			return createNodeOf(node, {
				kind: 'subqueryComparison',
				expression: spine,
				operator: [comparisonOf(operator)],
				quantifier: quantifier.kind === 'ALL' ? 'all' : 'any',
				query: buildSelectWithParens(ctx, parts[3] as CstNode),
			});
		}
		return createNodeOf(node, { kind: 'binaryExpression', operator: [comparisonOf(operator)], left: spine, right: buildOperandPart(ctx, parts[2]) });
	}
	if (operator.type !== 'token') throw unexpectedNode(node);
	const isNegated = operator.kind === 'NOT_PREDICATE';
	const keyword = isNegated ? parts[2] : operator;
	const rest = parts.slice(isNegated ? 3 : 2);
	switch (keyword.kind) {
		case 'IS': {
			const value = parts[parts.length - 1] as CstToken;
			const isNot = parts.length === 4;
			if (value.kind === 'NULL') return createNodeOf(node, { kind: 'nullTest', expression: spine, isNegated: isNot });
			return createNodeOf(node, { kind: 'booleanTest', expression: spine, value: value.kind === 'TRUE' ? 'true' : value.kind === 'FALSE' ? 'false' : 'unknown', isNegated: isNot });
		}
		case 'IN': {
			if (isNodePart(rest[0], 'select_with_parens')) return createNodeOf(node, { kind: 'inSubquery', expression: spine, query: buildSelectWithParens(ctx, rest[0]), isNegated });
			return createNodeOf(node, { kind: 'inList', expression: spine, values: buildExpressionList(ctx, rest[1] as CstNode), isNegated });
		}
		case 'BETWEEN':
			return createNodeOf(node, { kind: 'between', expression: buildExpression(ctx, first), lower: buildExpression(ctx, rest[0] as CstNode), upper: spine, isNegated });
		case 'LIKE':
			return createNodeOf(node, {
				kind: 'like',
				expression: spine,
				pattern: buildExpression(ctx, rest[0] as CstNode),
				escape: rest[2] === undefined ? null : buildExpression(ctx, rest[2] as CstNode),
				isNegated,
			});
		case 'REGEXP':
		case 'RLIKE':
			return createNodeOf(node, { kind: 'regexpMatch', expression: spine, pattern: buildExpression(ctx, rest[0] as CstNode), isNegated });
		case 'SOUNDS':
			return createNodeOf(node, { kind: 'soundsLike', left: spine, right: buildExpression(ctx, rest[1] as CstNode) });
		case 'MEMBER':
			return createNodeOf(node, { kind: 'memberOf', value: spine, array: buildExpression(ctx, nodeOf(node, 'operand')) });
		case 'COLLATE':
			return createNodeOf(node, { kind: 'collate', expression: spine, collation: [encodingNameOf(ctx, parts[2] as CstNode)] });
	}
	const symbol = arithmeticOperators[keyword.kind];
	if (symbol === undefined || parts.length !== 3) throw unexpectedNode(node);
	return createNodeOf(node, { kind: 'binaryExpression', operator: [symbol], left: spine, right: buildOperandPart(ctx, parts[2]) });
}

/**
 * A `column_ref`. In a program body, a name of one part that a parameter or a local variable has is the variable, as the
 * manual page "Local Variable Scope and Resolution" says: the servers read such a name as the variable, also when a
 * column has it.
 */
export function buildColumnReference(ctx: BuildContext, node: CstNode): ColumnReference | LocalVariable {
	const name = qualifiedNameOf(ctx, node);
	if (name.length === 1 && ctx.localNames.has(name[0].toLowerCase())) return createNodeOf(node, { kind: 'localVariable', name: name[0] });
	return createNodeOf(node, { kind: 'columnReference', name });
}

/** The node of a value that the chain of `buildExpression` ends in. */
function buildLeaf(ctx: BuildContext, node: CstNode): Expression {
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
		case 'interval_value':
			return buildInterval(ctx, node);
	}
	const parts = partsOf(node);
	const first = parts[0];
	if (isTokenPart(first, 'PARAM_MARKER')) {
		const number = ctx.parameters.get(first.start);
		if (number === undefined) throw unexpectedNode(node);
		return createNodeOf(node, { kind: 'parameter', number });
	}
	if (isTokenPart(first, '-')) {
		const token = numberOfOperand(parts[1]);
		if (token !== null) return buildNumber(ctx, node, token, true);
	}
	if (isNodePart(first, 'column_ref') && isTokenPart(parts[1], 'JSON_EXTRACT_OPERATOR', 'JSON_UNQUOTE_OPERATOR')) {
		const left = buildColumnReference(ctx, first);
		return createNodeOf(node, { kind: 'binaryExpression', operator: [textOf(ctx.source, parts[1])], left, right: buildStringToken(ctx, parts[2] as CstToken) });
	}
	if (isTokenPart(first, '(') || isTokenPart(first, 'ROW')) {
		const items = [buildExpression(ctx, nodeOf(node, 'expression')), ...buildExpressionList(ctx, nodeOf(node, 'expression_list'))];
		return createNodeOf(node, { kind: 'row', items });
	}
	if (isTokenPart(first, 'EXISTS')) return createNodeOf(node, { kind: 'exists', query: buildSelectWithParens(ctx, nodeOf(node, 'select_with_parens')) });
	if (isTokenPart(first, 'LEFT_BRACE')) return createNodeOf(node, { kind: 'odbcEscape', type: nameOf(ctx, nodeOf(node, 'identifier')), expression: buildExpression(ctx, nodeOf(node, 'expression')) });
	throw unexpectedNode(node);
}

/** The items of `expression_list`. */
export function buildExpressionList(ctx: BuildContext, node: CstNode): Expression[] {
	return nodePartsOf(node, 'expression').map((item) => buildExpression(ctx, item));
}

/** The items of `value_list`: expressions and DEFAULT. */
export function buildValueList(ctx: BuildContext, node: CstNode): Expression[] {
	return partsOf(node).flatMap((part): Expression[] => {
		if (isNodePart(part, 'expression')) return [buildExpression(ctx, part)];
		if (isTokenPart(part, 'DEFAULT')) return [createNodeOf(part, { kind: 'default' })];
		return [];
	});
}

/** A typed name without attributes, such as the BINARY of `BINARY x`. */
function simpleType(cst: CstElement, name: string): TypeName {
	return createNodeOf(cst, { kind: 'typeName', name, length: null, scale: null, isUnsigned: false, isZerofill: false, characterSet: null, isBinary: false, values: [], isArray: false });
}

/** An integer that JavaScript holds exactly, or a numeric literal with its digits. */
function integerOrNumeric(cst: CstElement, start: number, end: number, value: bigint): IntegerLiteral | NumericLiteral {
	const number = Number(value);
	if (Number.isSafeInteger(number)) return createNodeOfAt(cst, start, end, { kind: 'integerLiteral', value: number });
	return createNodeOfAt(cst, start, end, { kind: 'numericLiteral', value: value.toString() });
}

/** A number token, with a minus before it when `isNegative`. A number with a point or an exponent keeps its digits. */
export function buildNumber(ctx: BuildContext, cst: CstElement, token: CstToken, isNegative: boolean): IntegerLiteral | NumericLiteral {
	const text = textOf(ctx.source, token);
	if (token.kind === 'NUM') return integerOrNumeric(cst, cst.start, cst.end, isNegative ? -BigInt(text) : BigInt(text));
	return createNodeOfAt(cst, cst.start, cst.end, { kind: 'numericLiteral', value: isNegative ? `-${text}` : text });
}

/** `constant`: strings, numbers, hexadecimal and bit values, NULL, TRUE, FALSE and the temporal literals. */
export function buildConstant(ctx: BuildContext, node: CstNode): Expression {
	const parts = partsOf(node);
	const first = parts[0];
	if (isNodePart(first, 'string_constant')) return buildStringConstant(ctx, first);
	if (first.type !== 'token') throw unexpectedNode(node);
	switch (first.kind) {
		case 'NUM':
		case 'DECIMAL_NUMBER':
		case 'FLOAT_NUMBER':
			return buildNumber(ctx, node, first, false);
		case 'NULL':
			return createNodeOf(node, { kind: 'nullLiteral' });
		case 'TRUE':
		case 'FALSE':
			return createNodeOf(node, { kind: 'booleanLiteral', value: first.kind === 'TRUE' });
		case 'DATE':
		case 'TIME':
		case 'TIMESTAMP':
			return createNodeOf(node, { kind: 'temporalLiteral', type: first.kind === 'DATE' ? 'date' : first.kind === 'TIME' ? 'time' : 'timestamp', value: stringOf(ctx, parts[1] as CstToken) });
		case 'CHARSET_INTRODUCER':
		case 'HEX_NUMBER':
		case 'BIN_NUMBER':
			return buildBinaryValue(ctx, node, parts);
	}
	throw unexpectedNode(node);
}

/** A hexadecimal or bit value, with the character set of an introducer before it. */
export function buildBinaryValue(ctx: BuildContext, cst: CstElement, parts: readonly CstElement[]): HexadecimalLiteral | BitValueLiteral {
	const introducer = parts.length === 2 ? (parts[0] as CstToken) : null;
	const token = parts[parts.length - 1] as CstToken;
	const characterSet = introducer === null ? null : introducerOf(ctx, introducer);
	const text = textOf(ctx.source, token);
	const digits = text.startsWith('0') ? text.slice(2) : text.slice(2, -1);
	if (token.kind === 'HEX_NUMBER') {
		const value = digits.toLowerCase();
		// The manual: `0xaaa` is interpreted as `0x0aaa`.
		return createNodeOf(cst, { kind: 'hexadecimalLiteral', value: value.length % 2 === 1 ? `0${value}` : value, characterSet });
	}
	return createNodeOf(cst, { kind: 'bitValueLiteral', value: digits, characterSet });
}

/** The value of a token USER_VARIABLE: the name after `@`, without quotes. */
export function buildUserVariable(ctx: BuildContext, token: CstToken): Expression & { readonly kind: 'userVariable' } {
	const name = textOf(ctx.source, token).slice(1);
	const quote = name[0];
	const value = quote === '`' || quote === '"' || quote === "'" ? nameOfToken(ctx, { ...token, start: token.start + 1 }) : name;
	const isString = quote === "'" || (quote === '"' && !ctx.mode.hasAnsiQuotes);
	return createNodeOf(token, { kind: 'userVariable', name: isString ? stringOf(ctx, { ...token, start: token.start + 1 }) : value });
}

/** A user variable, or a system variable with its scope. `@@local` is `@@session`. */
function buildVariable(ctx: BuildContext, node: CstNode): Expression {
	const parts = partsOf(node);
	const first = parts[0] as CstToken;
	if (first.kind === 'USER_VARIABLE') return buildUserVariable(ctx, first);
	if (first.kind === 'AT_SIGN') {
		const name = parts[1];
		return createNodeOf(node, { kind: 'userVariable', name: name.type === 'token' ? stringOf(ctx, name) : nameOf(ctx, name) });
	}
	const name = qualifiedNameOf(ctx, parts[1] as CstNode);
	const scopeWord = name.length > 1 ? name[0].toLowerCase() : '';
	const scope = scopeWord === 'global' ? 'global' : scopeWord === 'session' || scopeWord === 'local' ? 'session' : null;
	return createNodeOf(node, { kind: 'systemVariable', scope, name: scope === null ? name : name.slice(1) });
}

function buildCase(ctx: BuildContext, node: CstNode): CaseExpression {
	const parts = partsOf(node);
	let argument: Expression | null = null;
	let defaultResult: Expression | null = null;
	const whenClauses: WhenClause[] = [];
	for (let index = 0; index < parts.length; index++) {
		const part = parts[index];
		if (isNodePart(part, 'when_clause')) {
			const [condition, result] = nodePartsOf(part, 'expression');
			whenClauses.push(createNodeOf(part, { kind: 'whenClause', condition: buildExpression(ctx, condition), result: buildExpression(ctx, result) }));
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
export function intervalUnitOf(node: CstNode): IntervalUnit {
	const unit = intervalUnits.get(onlyToken(node).kind);
	if (unit === undefined) throw unexpectedNode(node);
	return unit;
}

const formatTypes: Readonly<Record<string, GetFormat['type']>> = { DATE: 'date', TIME: 'time', DATETIME: 'datetime', TIMESTAMP: 'timestamp' };

/** `INTERVAL value unit`. */
export function buildInterval(ctx: BuildContext, node: CstNode): Interval {
	return createNodeOf(node, { kind: 'interval', value: buildExpression(ctx, nodeOf(node, 'expression')), unit: intervalUnitOf(nodeOf(node, 'interval_unit')) });
}

function callFields(name: readonly string[], args: readonly FunctionArgument[]): Omit<FunctionCall, 'start' | 'end' | 'cst'> {
	return { kind: 'functionCall', name, arguments: args, hasStar: false, isDistinct: false, orderBy: [], over: null, separator: null, characterSet: null, nullTreatment: null, isAbsentOnNull: false, isFromLast: false };
}

/** The alias of `target_alias`: a name, or a string, in the spelling of the source. */
export function aliasOf(ctx: BuildContext, node: CstNode): string {
	const name = findNode(node, 'identifier') ?? findNode(node, 'alias_keyword');
	if (name !== null) return nameOf(ctx, name);
	const token = tokenPartsOf(node).find((part) => part.kind !== 'AS') as CstToken;
	return token.kind === 'STRING_LITERAL' ? stringOf(ctx, token) : nameOfToken(ctx, token);
}

/** One argument of `function_argument`. */
function buildFunctionArgument(ctx: BuildContext, node: CstNode): FunctionArgument {
	const parts = partsOf(node);
	const first = parts[0];
	if (isNodePart(first, 'interval_value')) return buildInterval(ctx, first);
	const value = buildExpression(ctx, first as CstNode);
	const alias = findNode(node, 'target_alias');
	if (alias !== null) return createNodeOf(node, { kind: 'aliasedArgument', expression: value, alias: aliasOf(ctx, alias) }) satisfies AliasedArgument;
	if (isTokenPart(parts[1], 'AS')) {
		const word = parts[2] as CstToken;
		const length = nodeOf(node, 'type_length');
		const type = createNodeOfAt(node, word.start, length.end, { ...simpleType(word, word.kind === 'CHAR' ? 'char' : 'binary'), length: buildTypeLength(ctx, length) });
		return createNodeOf(node, { kind: 'typedArgument', expression: value, type });
	}
	return value;
}

/** `function_call`: a call by name, a call of a stored function `db.f()`, a function without parentheses, and the special forms. */
export function buildFunctionCall(ctx: BuildContext, node: CstNode): Expression {
	const parts = partsOf(node);
	const first = parts[0] as CstNode;
	switch (first.kind) {
		case 'niladic_keyword':
			return createNodeOf(node, callFields([nameOf(ctx, first)], []));
		case 'identifier': {
			const list = findNode(node, 'expression_list');
			return createNodeOf(node, callFields(qualifiedNameOf(ctx, node), list === null ? [] : buildExpressionList(ctx, list)));
		}
		case 'special_function':
			return buildSpecialFunction(ctx, first);
		case 'aggregate_call':
			return buildAggregateCall(ctx, first);
		case 'window_function_call':
			return buildWindowFunctionCall(ctx, first);
		case 'function_name':
			return buildNamedCall(ctx, node, first);
		case 'duality_object':
			return buildDualityObject(ctx, first);
	}
	throw unexpectedNode(node);
}

/** `JSON_DUALITY_OBJECT(...)`: the annotations without parentheses stand without commas, and NO adds the negation. */
function buildDualityObject(ctx: BuildContext, node: CstNode): JsonDualityObject {
	const annotations: JsonDualityObject['annotations'][number][] = [];
	const pairList = descendantsOf(node, 'duality_pair_list')[0];
	// The annotations stand before the pairs. The pairs can hold the annotations of a nested object.
	for (const annotation of descendantsOf(node, 'duality_annotation').filter((item) => item.start < pairList.start)) {
		const words = tokenPartsOf(annotation).map((token) => token.kind);
		const change = words[words.length - 1] === 'INSERT' ? 'Insert' : words[words.length - 1] === 'UPDATE' ? 'Update' : 'Delete';
		annotations.push(words[0] === 'NO' ? `no${change}` : (change.toLowerCase() as 'insert' | 'update' | 'delete'));
	}
	const pairs = descendantsOf(pairList, 'duality_pair').map((pair) => {
		const parts = partsOf(pair);
		return createNodeOf(pair, { kind: 'jsonDualityPair', key: buildStringToken(ctx, parts[0] as CstToken), value: buildExpression(ctx, nodeOf(pair, 'expression')) });
	});
	return createNodeOf(node, { kind: 'jsonDualityObject', name: nameOf(ctx, nodeOf(node, 'function_name')), annotations, pairs });
}

function buildNamedCall(ctx: BuildContext, node: CstNode, nameNode: CstNode): Expression {
	const nameToken = onlyToken(nameNode);
	const name = [nameOfToken(ctx, nameToken)];
	const argumentsNode = findNode(node, 'call_arguments');
	if (argumentsNode === null) return nameToken.kind === 'TRIM' ? unexpected(node) : createNodeOf(node, callFields(name, []));
	const parts = partsOf(argumentsNode);
	const list = findNode(argumentsNode, 'function_argument_list');
	if (list !== null) {
		const args = nodePartsOf(list, 'function_argument').map((item) => buildFunctionArgument(ctx, item));
		if (nameToken.kind === 'TRIM') {
			if (args.length !== 1 || args[0].kind === 'aliasedArgument' || args[0].kind === 'typedArgument') throw unexpectedNode(node);
			return createNodeOf(node, { kind: 'trim', side: 'both', characters: null, expression: args[0] });
		}
		const encoding = findNode(argumentsNode, 'encoding_name');
		return createNodeOf(node, { ...callFields(name, args), characterSet: encoding === null ? null : encodingNameOf(ctx, encoding) });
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

export function buildJsonBehaviors(ctx: BuildContext, node: CstNode | null): { onEmpty: JsonBehavior | null; onError: JsonBehavior | null } {
	let onEmpty: JsonBehavior | null = null;
	let onError: JsonBehavior | null = null;
	for (const condition of node === null ? [] : nodePartsOf(node, 'json_on_condition')) {
		const parts = partsOf(condition);
		const word = parts[0] as CstToken;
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

function buildSpecialFunction(ctx: BuildContext, node: CstNode): Expression {
	const parts = partsOf(node);
	const keyword = parts[0] as CstToken;
	const expressions = nodePartsOf(node, 'expression');
	switch (keyword.kind) {
		case 'CAST': {
			if (hasToken(parts, 'AT')) {
				const zone = parts.find((part) => isTokenPart(part, 'STRING_LITERAL')) as CstToken;
				const datetime = tokenOf(node, 'DATETIME');
				const precision = findNode(node, 'fractional_seconds_precision');
				const type = createNodeOfAt(node, datetime.start, (precision ?? datetime).end, { ...simpleType(datetime, 'datetime'), length: precision === null ? null : buildTypeLength(ctx, precision) });
				return createNodeOf(node, { kind: 'cast', expression: buildExpression(ctx, expressions[0]), type, timeZone: stringOf(ctx, zone) });
			}
			const target = nodeOf(node, 'cast_target');
			const array = parts.find((part) => isTokenPart(part, 'ARRAY'));
			const base = buildCastTarget(ctx, target);
			const type = array === undefined ? base : createNodeOfAt(target, target.start, array.end, { ...base, isArray: true });
			return createNodeOf(node, { kind: 'cast', expression: buildExpression(ctx, expressions[0]), type, timeZone: null });
		}
		case 'CONVERT': {
			const encoding = findNode(node, 'encoding_name');
			if (encoding !== null) return createNodeOf(node, { kind: 'convertUsing', expression: buildExpression(ctx, expressions[0]), characterSet: encodingNameOf(ctx, encoding) });
			return createNodeOf(node, { kind: 'cast', expression: buildExpression(ctx, expressions[0]), type: buildCastTarget(ctx, nodeOf(node, 'cast_target')), timeZone: null });
		}
		case 'EXTRACT':
			return createNodeOf(node, { kind: 'extract', field: intervalUnitOf(nodeOf(node, 'interval_unit')), source: buildExpression(ctx, expressions[0]) });
		case 'POSITION':
			// The manual: POSITION(substr IN str) is a synonym for LOCATE(substr, str).
			return createNodeOf(node, callFields([nameOfToken(ctx, keyword)], [buildExpression(ctx, nodeOf(node, 'bounded_expression')), buildExpression(ctx, expressions[0])]));
		case 'TIMESTAMPADD':
			return createNodeOf(node, { kind: 'timestampAdd', unit: intervalUnitOf(nodeOf(node, 'interval_unit')), interval: buildExpression(ctx, expressions[0]), expression: buildExpression(ctx, expressions[1]) });
		case 'TIMESTAMPDIFF':
			return createNodeOf(node, { kind: 'timestampDiff', unit: intervalUnitOf(nodeOf(node, 'interval_unit')), startValue: buildExpression(ctx, expressions[0]), endValue: buildExpression(ctx, expressions[1]) });
		case 'GET_FORMAT': {
			const type = formatTypes[(parts[2] as CstToken).kind];
			if (type === undefined) throw unexpectedNode(node);
			return createNodeOf(node, { kind: 'getFormat', type, locale: buildExpression(ctx, expressions[0]) });
		}
		case 'JSON_VALUE': {
			const returning = findNode(node, 'cast_target');
			return createNodeOf(node, {
				kind: 'jsonValue',
				document: buildExpression(ctx, expressions[0]),
				path: buildStringConstant(ctx, nodeOf(node, 'string_constant')),
				returning: returning === null ? null : buildCastTarget(ctx, returning),
				...buildJsonBehaviors(ctx, findNode(node, 'json_on_conditions')),
			});
		}
		case 'MATCH': {
			const columnList = findNode(node, 'column_list') as CstNode;
			const modifier = findNode(node, 'search_modifier');
			const words = modifier === null ? [] : tokenPartsOf(modifier).map((token) => token.kind);
			return createNodeOf(node, {
				kind: 'fullTextMatch',
				columns: nodePartsOf(columnList, 'column_ref').map((item) => createNodeOf(item, { kind: 'columnReference', name: qualifiedNameOf(ctx, item) })),
				query: buildExpression(ctx, expressions[0]),
				mode: words.includes('BOOLEAN') ? 'boolean' : 'naturalLanguage',
				hasQueryExpansion: words.includes('EXPANSION'),
			});
		}
		case 'GROUP_CONCAT': {
			const sort = findNode(node, 'sort_clause');
			const separator = findNode(node, 'string_constant');
			const over = findNode(node, 'over_clause');
			return createNodeOf(node, {
				...callFields([nameOfToken(ctx, keyword)], buildExpressionList(ctx, nodeOf(node, 'expression_list'))),
				isDistinct: findNode(node, 'distinct_word') !== null,
				orderBy: sort === null ? [] : buildSortClause(ctx, sort),
				separator: separator === null ? null : buildStringConstant(ctx, separator),
				over: over === null ? null : buildOver(ctx, over),
			});
		}
	}
	throw unexpectedNode(node);
}

function hasToken(parts: readonly CstElement[], kind: string): boolean {
	return parts.some((part) => isTokenPart(part, kind));
}

/** An aggregate. `ALL` adds nothing, and `NULL ON NULL` of JSON_ARRAYAGG is the default. */
function buildAggregateCall(ctx: BuildContext, node: CstNode): FunctionCall {
	const parts = partsOf(node);
	const name = [nameOf(ctx, parts[0])];
	const over = findNode(node, 'over_clause');
	const nullClause = findNode(node, 'null_clause');
	return createNodeOf(node, {
		...callFields(
			name,
			nodePartsOf(node, 'aggregate_argument').map((item) => buildExpression(ctx, nodeOf(item, 'expression'))),
		),
		hasStar: hasToken(parts, '*'),
		isDistinct: findNode(node, 'distinct_word') !== null,
		over: over === null ? null : buildOver(ctx, over),
		isAbsentOnNull: nullClause !== null && tokenPartsOf(nullClause)[0].kind === 'ABSENT',
	});
}

function buildWindowFunctionCall(ctx: BuildContext, node: CstNode): FunctionCall {
	const parts = partsOf(node);
	const list = findNode(node, 'expression_list');
	const treatment = findNode(node, 'null_treatment');
	return createNodeOf(node, {
		...callFields([nameOf(ctx, parts[0])], list === null ? [] : buildExpressionList(ctx, list)),
		nullTreatment: treatment === null ? null : tokenPartsOf(treatment)[0].kind === 'RESPECT' ? 'respect' : 'ignore',
		isFromLast: hasToken(parts, 'LAST'),
		over: buildOver(ctx, nodeOf(node, 'over_clause')),
	});
}

/** `OVER name` or `OVER (specification)`. */
export function buildOver(ctx: BuildContext, node: CstNode): WindowSpecification | WindowReference {
	const specification = findNode(node, 'window_specification');
	if (specification === null) return createNodeOf(node, { kind: 'windowReference', name: nameOf(ctx, nodeOf(node, 'identifier')) });
	const parts = partsOf(node);
	return buildWindowSpecification(ctx, specification, parts[1].start, parts[parts.length - 1].end);
}

/** The body of `OVER (...)` or of a named window, with the range of its parentheses. */
export function buildWindowSpecification(ctx: BuildContext, node: CstNode, start: number, end: number): WindowSpecification {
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
function buildWindowFrame(ctx: BuildContext, node: CstNode): WindowFrame {
	const parts = partsOf(node);
	const bounds = nodePartsOf(node, 'frame_bound');
	const exclusion = findNode(node, 'frame_exclusion');
	const exclusionWord = exclusion === null ? null : tokenPartsOf(exclusion)[0].kind;
	return createNodeOf(node, {
		kind: 'windowFrame',
		unit: (parts[0] as CstToken).kind === 'ROWS' ? 'rows' : 'range',
		startBound: buildFrameBound(ctx, bounds[0]),
		endBound: bounds[1] === undefined ? createImpliedNode<FrameBound>(node, { kind: 'frameBound', boundType: 'currentRow', offset: null }) : buildFrameBound(ctx, bounds[1]),
		exclusion: exclusionWord === 'CURRENT' ? 'currentRow' : exclusionWord === 'GROUP' ? 'group' : exclusionWord === 'TIES' ? 'ties' : null,
	});
}

function buildFrameBound(ctx: BuildContext, node: CstNode): FrameBound {
	const parts = partsOf(node);
	const words = tokenPartsOf(node).map((token) => token.kind);
	const isPreceding = words.includes('PRECEDING');
	if (words.includes('UNBOUNDED')) return createNodeOf(node, { kind: 'frameBound', boundType: isPreceding ? 'unboundedPreceding' : 'unboundedFollowing', offset: null });
	if (words.includes('CURRENT')) return createNodeOf(node, { kind: 'frameBound', boundType: 'currentRow', offset: null });
	const offset = parts[0] as CstNode;
	return createNodeOf(node, { kind: 'frameBound', boundType: isPreceding ? 'preceding' : 'following', offset: buildFrameOffset(ctx, offset) });
}

function buildFrameOffset(ctx: BuildContext, node: CstNode): Expression {
	const parts = partsOf(node);
	const first = parts[0] as CstToken;
	if (first.kind === 'INTERVAL') return createNodeOf(node, { kind: 'interval', value: buildExpression(ctx, nodeOf(node, 'expression')), unit: intervalUnitOf(nodeOf(node, 'interval_unit')) });
	if (first.kind === 'PARAM_MARKER') {
		const number = ctx.parameters.get(first.start);
		if (number === undefined) throw unexpectedNode(node);
		return createNodeOf(node, { kind: 'parameter', number });
	}
	return buildNumber(ctx, node, first, false);
}

/** The items of `sort_clause`. A missing direction is `asc`. */
export function buildSortClause(ctx: BuildContext, node: CstNode): SortItem[] {
	return nodePartsOf(node, 'sortby').map((item) => {
		const parts = partsOf(item);
		const direction = parts.find((part) => isTokenPart(part, 'ASC', 'DESC'));
		return createNodeOfAt(item, item.start, endOfParts(item, parts), { kind: 'sortItem', expression: buildExpression(ctx, parts[0] as CstNode), direction: direction?.kind === 'DESC' ? 'desc' : 'asc' });
	});
}
