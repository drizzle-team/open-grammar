import { grammarOf } from '../core/parser.ts';
import { rightSideOfRule } from '../core/tables.ts';
import type { CstElement, CstNode, CstToken, LexToken } from '../core/types.ts';
import { tables } from './generated/tables.ts';
import { tokenize, tokenValue } from './lexer.ts';
import { filterTokens } from './token-filter.ts';

/** For each production number: its index among the alternatives of its rule, in the order of gram.y. */
const alternatives = ((): Int16Array => {
	const result = new Int16Array(tables.ruleCount + 1);
	const counts = new Map<number, number>();
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		const left = tables.r1[rule];
		const count = counts.get(left) ?? 0;
		result[rule] = count;
		counts.set(left, count + 1);
	}
	return result;
})();

/** The alternative index of the production of a node, counted from 0 over the alternatives of its rule. */
export function alternativeOf(node: CstNode): number {
	return alternatives[node.production];
}

export function isNode(element: CstElement | undefined): element is CstNode {
	return element !== undefined && element.type === 'node';
}

/** True if the element holds at least one token. */
export function hasTokens(element: CstElement): boolean {
	return element.type === 'token' || element.end > element.start;
}

/**
 * The location that Postgres gives a grammar symbol: the start of its first token,
 * or -1 for a symbol that reduced to empty.
 */
export function locationOf(element: CstElement): number {
	return hasTokens(element) ? element.start : -1;
}

export function firstToken(element: CstElement): CstToken | undefined {
	if (element.type === 'token') return element;
	for (const child of element.children) {
		const token = firstToken(child);
		if (token !== undefined) return token;
	}
	return undefined;
}

export function tokensOf(element: CstElement, into: CstToken[] = []): CstToken[] {
	if (element.type === 'token') {
		into.push(element);
	} else {
		for (const child of element.children) tokensOf(child, into);
	}
	return into;
}

/**
 * The list rules that the parser does not flatten, so they nest once per item:
 * each recursive production has the rule once, always first or always last, but the production
 * has a nonterminal between the items or more than 3 symbols, as in `values_clause , ( expr_list )`.
 */
const nestedListKinds = ((): ReadonlySet<string> => {
	const { splicePositions } = grammarOf(tables);
	const sides = new Map<number, number>();
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		const left = tables.r1[rule];
		const right = rightSideOfRule(tables, rule);
		let count = 0;
		for (const symbol of right) {
			if (symbol === left) count++;
		}
		if (count === 0) continue;
		let side = -1;
		if (splicePositions[rule] === 0 && count === 1) side = right[0] === left ? 0 : right[right.length - 1] === left ? 1 : -1;
		const previous = sides.get(left);
		sides.set(left, previous === undefined || previous === side ? side : -1);
	}
	const kinds = new Set<string>();
	for (const [symbol, side] of sides) {
		if (side >= 0) kinds.add(tables.symbolNames[symbol]);
	}
	return kinds;
})();

/**
 * The child nodes of a node that have the given kind, for example the items of a list node.
 * A list rule that nests once per item gives its items in the written order too.
 */
export function childrenOfKind(node: CstNode, kind: string): CstNode[] {
	const result: CstNode[] = [];
	const isNestedList = nestedListKinds.has(node.kind);
	const collect = (list: CstNode): void => {
		for (const child of list.children) {
			if (child.type !== 'node') continue;
			if (child.kind === kind) result.push(child);
			else if (isNestedList && child.kind === node.kind) collect(child);
		}
	};
	collect(node);
	return result;
}

/** The child at an index as a node. It throws if the child is a token, because the caller relies on the shape of the production. */
export function nodeAt(node: CstNode, index: number): CstNode {
	const child = node.children[index];
	if (!isNode(child)) throw new Error(`Child ${index} of ${node.kind} is not a node.`);
	return child;
}

let cachedSource: string | null = null;
let cachedTokens: LexToken[] = [];

/** The lexer tokens of the source. The last result is kept, because the checks of one parse use the same source. */
function lexerTokensOf(source: string): LexToken[] {
	if (cachedSource !== source) {
		cachedTokens = tokenize(source).tokens;
		cachedSource = source;
	}
	return cachedTokens;
}

/** The index of the first lexer token that starts at or after the offset. */
function lexerIndexAt(tokens: readonly LexToken[], offset: number): number {
	let low = 0;
	let high = tokens.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if (tokens[middle].start < offset) low = middle + 1;
		else high = middle;
	}
	return low;
}

/** The first token that is no whitespace or comment and starts at or after the offset, or undefined at the end of the input. */
export function nextTokenAfter(source: string, offset: number): LexToken | undefined {
	const tokens = lexerTokensOf(source);
	for (let index = lexerIndexAt(tokens, offset); index < tokens.length; index++) {
		if (!tokens[index].isTrivia) return tokens[index];
	}
	return undefined;
}

function startsWithUnicodePrefix(source: string, offset: number): boolean {
	return (source[offset] === 'U' || source[offset] === 'u') && source[offset + 1] === '&';
}

/**
 * The value of a grammar token as Postgres passes it to the actions: an identifier in lower case
 * and without quotes, a keyword name in lower case, or a string with its escapes applied.
 */
export function valueOf(source: string, token: CstToken): string {
	if ((token.kind === 'IDENT' || token.kind === 'SCONST') && startsWithUnicodePrefix(source, token.start)) {
		const lexerTokens = lexerTokensOf(source);
		const covered: LexToken[] = [];
		for (let index = lexerIndexAt(lexerTokens, token.start); index < lexerTokens.length && lexerTokens[index].start < token.end; index++) {
			if (!lexerTokens[index].isTrivia) covered.push(lexerTokens[index]);
		}
		const value = filterTokens(source, covered).tokens[0]?.value;
		if (value !== undefined) return value;
	}
	return tokenValue(source, { kind: token.kind, start: token.start, end: token.end, tokenClass: token.tokenClass, isTrivia: false });
}

/** The value of the only token of a word node such as ColId, name or NonReservedWord. */
export function wordOf(source: string, element: CstElement): string {
	const token = firstToken(element);
	return token === undefined ? '' : valueOf(source, token);
}

/** The value of an Iconst or ICONST, with the prefixes 0x, 0o and 0b and the underscores that Postgres allows. */
export function integerOf(source: string, element: CstElement): number {
	const token = firstToken(element);
	return token === undefined ? Number.NaN : Number(source.slice(token.start, token.end).replaceAll('_', ''));
}

const expressionKinds = new Set(['a_expr', 'b_expr', 'c_expr']);

function isExpression(element: CstElement | undefined): element is CstNode {
	return element !== undefined && element.type === 'node' && expressionKinds.has(element.kind);
}

/** leftmostLoc in nodeFuncs.c: the smaller of two locations, where -1 means none. */
function leftmost(first: number, second: number): number {
	if (first < 0) return second;
	if (second < 0) return first;
	return Math.min(first, second);
}

/** The SQL/JSON functions whose parse nodes have no case in exprLocation, so they have no location. */
const unlocatedFunctionKeywords = new Set(['JSON', 'JSON_EXISTS', 'JSON_QUERY', 'JSON_SCALAR', 'JSON_SERIALIZE', 'JSON_VALUE']);

function hasSubscript(indirection: CstElement): boolean {
	if (indirection.type === 'token') return false;
	for (const element of indirection.children) {
		if (isNode(element) && alternatives[element.production] >= 2) return true;
	}
	return false;
}

/** The location of the first expression of a `row`, or -1. Postgres passes the row items as one argument list. */
function rowLocation(row: CstNode): number {
	for (const element of row.children) {
		if (element.type !== 'node') continue;
		const items = expressionKinds.has(element.kind) ? [element] : element.children.filter(isExpression);
		for (const item of items) {
			const location = expressionLocation(item);
			if (location >= 0) return location;
		}
	}
	return -1;
}

/**
 * A port of exprLocation in nodeFuncs.c for the expressions of the raw parse tree, or -1 for none.
 * Parentheses have no node, so `(a)` has the location of `a`. Subscripts give an A_Indirection node, which has no location.
 */
export function expressionLocation(element: CstElement): number {
	if (element.type === 'token') return element.start;
	const first = element.children[0];
	if (first === undefined) return -1;
	if (element.kind === 'c_expr') {
		switch (alternatives[element.production]) {
			case 0:
				return first.type === 'node' && first.children.length === 2 && hasSubscript(first.children[1]) ? -1 : element.start;
			case 2:
				return hasTokens(element.children[1]) ? -1 : element.start;
			case 3:
				return hasTokens(element.children[3]) ? -1 : expressionLocation(element.children[1]);
			case 5: {
				const inner = first.type === 'node' ? first.children[0] : undefined;
				const isUnlocated = isNode(inner) && inner.kind === 'func_expr_common_subexpr' && unlocatedFunctionKeywords.has(firstToken(inner)?.kind ?? '');
				return isUnlocated ? -1 : element.start;
			}
			case 7:
				return -1;
			default:
				return element.start;
		}
	}
	if (!isExpression(element)) return locationOf(element);
	if (element.children.length === 1) return expressionLocation(first);
	const second = element.children[1];
	if (first.type === 'node' && first.kind === 'row') return leftmost(second.start, rowLocation(first));
	if (!isExpression(first)) return element.start;
	const operand = expressionLocation(first);
	if (second.type === 'token' && second.kind === 'COLLATE') return operand;
	if (second.type === 'token' && second.kind === 'AT') {
		const third = element.children[2];
		if (third.type === 'token' && third.kind === 'LOCAL') return operand;
		// The arguments of timezone() are the zone first, then the operand.
		const zone = expressionLocation(element.children[4]);
		return leftmost(second.start, zone >= 0 ? zone : operand);
	}
	return leftmost(second.start, operand);
}
