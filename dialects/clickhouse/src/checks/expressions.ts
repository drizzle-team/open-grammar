import type { CheckContext, GrammarCheck } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';
import { isNode, isToken, stringValue, syntaxErrorAt, tokensOf, unwrap } from './helpers.ts';

/** True for an expression node of the operator whose token is the second child, such as `a ? b : c` for QUESTION. */
function isOperation(element: CstElement, tokenKind: string): boolean {
	return isNode(element, 'expression') && isToken(element.children[1], tokenKind);
}

/** True when the element is a name or a compound name, as the upstream parser reads the name of a lambda parameter. */
function isName(element: CstElement): boolean {
	let current: CstElement = element;
	for (;;) {
		if (current.type === 'token') return false;
		if (current.kind === 'name') return true;
		if (
			current.kind === 'operand' && current.children.length === 3 && isToken(current.children[1], '.')
			&& isNode(current.children[2], 'name')
		) return isName(current.children[0]);
		if (current.children.length !== 1) return false;
		current = current.children[0];
	}
}

/** A name, or a name with AS and an alias, inside brackets. */
function isParameter(element: CstElement): boolean {
	if (isName(element)) return true;
	const inner = unwrap(element);
	return isNode(inner, 'element') && inner.children.length === 3 && isName(inner.children[0])
		&& isToken(inner.children[1], 'AS');
}

/** The parameters of a lambda: a name, or names in round brackets, each with an optional alias. */
function isLambdaParameters(element: CstElement): boolean {
	if (isName(element)) return true;
	const operand = unwrap(element);
	if (!isNode(operand, 'operand') || !isToken(operand.children[0], '(')) return false;
	const items = operand.children.flatMap((
		child,
	): CstElement[] => (child.type === 'token'
		? []
		: child.kind === 'bracket_element'
		? [child]
		: child.children.filter((item) => item.type === 'node' && item.kind === 'bracket_element'))
	);
	return items.every(isParameter);
}

/**
 * The lambda takes names only, and the ternary does not nest without brackets: neither the condition nor the two
 * results can be a ternary, the result of the condition cannot be a lambda, and a ternary cannot be the left side of
 * OR. The upstream parser fails at the arrow of a bad lambda, and at the end of a nested ternary.
 */
const expression: GrammarCheck = (node, source) => {
	const [left, operator, middle, , right] = node.children;
	if (isToken(operator, 'ARROW')) {
		if (!isLambdaParameters(left)) return syntaxErrorAt(source, operator.start, operator.end);
		return undefined;
	}
	if (isToken(operator, 'QUESTION')) {
		if (
			isOperation(left, 'QUESTION') || isOperation(middle, 'QUESTION') || isOperation(middle, 'ARROW')
			|| isOperation(right, 'QUESTION')
		) return syntaxErrorAt(source, node.end);
		return undefined;
	}
	if (isToken(operator, 'OR') && isOperation(left, 'QUESTION')) return syntaxErrorAt(source, node.end);
	return undefined;
};

/** The kinds of interval of a compound interval, and the separator before each, by the groups of the SQL standard. */
const compoundGroups: readonly (readonly (readonly [string, string])[])[] = [
	[
		['YEAR', ''],
		['MONTH', '-'],
	],
	[
		['DAY', ''],
		['HOUR', ' '],
		['MINUTE', ':'],
		['SECOND', ':'],
	],
];
/** The largest value of a field after the first one. */
const fieldMaximums: Readonly<Record<string, number>> = { MONTH: 11, HOUR: 23, MINUTE: 59, SECOND: 59 };
const kindSynonyms: Readonly<Record<string, string>> = {
	YEARS: 'YEAR',
	SQL_TSI_YEAR: 'YEAR',
	YYYY: 'YEAR',
	YY: 'YEAR',
	MONTHS: 'MONTH',
	SQL_TSI_MONTH: 'MONTH',
	MM: 'MONTH',
	M: 'MONTH',
	DAYS: 'DAY',
	SQL_TSI_DAY: 'DAY',
	DD: 'DAY',
	D: 'DAY',
	HOURS: 'HOUR',
	SQL_TSI_HOUR: 'HOUR',
	HH: 'HOUR',
	H: 'HOUR',
	MINUTES: 'MINUTE',
	SQL_TSI_MINUTE: 'MINUTE',
	MI: 'MINUTE',
	N: 'MINUTE',
	SECONDS: 'SECOND',
	SQL_TSI_SECOND: 'SECOND',
	SS: 'SECOND',
	S: 'SECOND',
};

/** `parseCompoundIntervalString` of src/Parsers/ExpressionListParsers.cpp: true when the text fits the range of kinds. */
export function isCompoundInterval(text: string, from: string, to: string): boolean {
	const fromKind = kindSynonyms[from] ?? from;
	const toKind = kindSynonyms[to] ?? to;
	for (const group of compoundGroups) {
		const fromIndex = group.findIndex(([kind]) => kind === fromKind);
		const toIndex = group.findIndex(([kind]) => kind === toKind);
		if (fromIndex < 0 || toIndex < 0 || fromIndex >= toIndex) continue;
		const range = group.slice(fromIndex, toIndex + 1);
		let position = 0;
		for (let index = 0; index < range.length; index++) {
			if (index > 0) {
				if (text[position] !== range[index][1]) return false;
				position++;
			} else if (text[position] === '+' || text[position] === '-') {
				position++;
			}
			const digits = /^\d+/.exec(text.slice(position))?.[0];
			if (digits === undefined) return false;
			position += digits.length;
			if (index > 0 && Number(digits) > fieldMaximums[range[index][0]]) return false;
		}
		return position === text.length;
	}
	return false;
}

/**
 * `INTERVAL 'text' kind TO kind`. A text that is one number is an interval of the first kind, and then TO is its alias,
 * so the upstream parser fails at the kind after TO. Any other text must hold the fields of the range.
 */
const interval_expression: GrammarCheck = (node, source) => {
	if (!isToken(node.children[0], 'INTERVAL_RANGE')) return undefined;
	const text = node.children[1];
	const from = node.children[2];
	const to = node.children[4];
	if (!isToken(text, 'STRING') || !isNode(from) || !isNode(to)) return undefined;
	const value = stringValue(source, text);
	const word = (element: CstNode) => source.slice(element.start, element.end).toUpperCase();
	if (/^\s*[+-]?\d+(\.\d*)?\s*$/.test(value)) return syntaxErrorAt(source, to.start, to.end);
	if (!isCompoundInterval(value, word(from), word(to))) return syntaxErrorAt(source, node.end);
	return undefined;
};

/**
 * `APPLY lambda(tuple(x), body)`: the lambda of APPLY takes two arguments, and the first is a tuple of one name.
 */
const column_transformer: GrammarCheck = (node, source) => {
	if (
		!isToken(node.children[0], 'APPLY') || !isNode(node.children[1], 'name')
		|| source.slice(node.children[1].start, node.children[1].end).toLowerCase() !== 'lambda'
	) return undefined;
	const list = node.children.find((child) => isNode(child, 'element_list'));
	const items = isNode(list) ? flattenList(list) : [];
	const parameters = items[0] === undefined ? undefined : unwrap(items[0]);
	if (items.length !== 2) {
		return checkErrorOf(
			'Lambda function definition expects two arguments, first argument must be a tuple of arguments',
			node,
		);
	}
	if (!isNode(parameters, 'function_call')) {
		return checkErrorOf(
			'Lambda function definition expects two arguments, first argument must be a tuple of arguments',
			node,
		);
	}
	const head = parameters.children[0] as CstNode;
	const parameterList = head.children.find((child) => isNode(child) && child.kind === 'function_arguments');
	const names = isNode(parameterList) ? findElementLists(parameterList).flatMap(flattenList) : [];
	if (names.length !== 1) {
		return checkErrorOf('APPLY column transformer can only accept lambda with one argument', node);
	}
	if (!isName(names[0])) return checkErrorOf('lambda argument declarations must be identifiers', node);
	return undefined;
};

function checkErrorOf(message: string, node: CstNode) {
	return { kind: 'check' as const, message, code: '36', start: node.start, end: node.end };
}

/** The items of a list node of elements. */
function flattenList(list: CstNode): CstElement[] {
	return list.children.flatMap((
		child,
	) => (isToken(child, ',') ? [] : isNode(child, 'element_list') ? flattenList(child) : [child]));
}

function findElementLists(node: CstNode): CstNode[] {
	return node.children.flatMap((
		child,
	) => (isNode(child, 'element_list') ? [child] : isNode(child) ? findElementLists(child) : []));
}

/** The words of the context before the node, as tokens. */
function contextTokens(context: CheckContext): CstToken[] {
	const tokens: CstToken[] = [];
	for (let index = 0; index < context.length; index++) {
		const element = context.at(index);
		if (element.type === 'token') tokens.push(element);
		else tokens.push(...tokensOfNode(element));
	}
	return tokens;
}

function tokensOfNode(node: CstNode): CstToken[] {
	return node.children.flatMap((child) => (child.type === 'token' ? [child] : tokensOfNode(child)));
}

/** A sort order in brackets belongs to the ORDER BY of a table or to an index, in CREATE and ALTER. */
const bracket_element: GrammarCheck = (node, source, context) => {
	const direction = node.children[1];
	if (!isNode(direction, 'sort_direction')) return undefined;
	const tokens = contextTokens(context);
	if (tokens.some((token) => token.kind === 'CREATE' || token.kind === 'ALTER' || token.kind === 'ATTACH')) {
		return undefined;
	}
	return syntaxErrorAt(source, direction.start, direction.end);
};

/** SETTINGS stand in the arguments of a table function only, not in an array. */
const element: GrammarCheck = (node, source, context) => {
	if (!isToken(node.children[0], 'SETTINGS')) return undefined;
	const tokens = contextTokens(context);
	const open = [...tokens].reverse().find((token) => token.kind === '(' || token.kind === '[');
	const isTableFunction = tokens.some((token) =>
		['FROM', 'JOIN', 'TABLE', 'FUNCTION', 'DESCRIBE', 'DESC', 'AS'].includes(token.kind)
	);
	if (open?.kind === '(' && isTableFunction) return undefined;
	const name = node.children[1];
	return syntaxErrorAt(source, name.start, tokensOf(name)[0]?.end ?? name.end);
};

export const expressionChecks: Record<string, GrammarCheck> = {
	expression,
	interval_expression,
	column_transformer,
	bracket_element,
	element,
};
