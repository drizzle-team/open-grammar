import { type BuildContext as SharedBuildContext, firstToken } from '../../../../shared/ast/cst.ts';
import type { ChildAt, ChildKind, ChildOf } from '../../../../shared/ast/typed-cst.ts';
import { rightSideOfRule, type Tables } from '../../../../shared/parser/tables.ts';
import type { CstElement, CstNode, CstToken, LexToken } from '../../../../shared/parser/types.ts';
import { tokenize, tokenValue } from '../lexer.ts';
import { filterTokens } from '../token-filter.ts';
import type { Statement } from './types/statement.ts';

/** The data that every Postgres builder needs. */
export type BuildContext = SharedBuildContext<Statement>;

/**
 * For each production number of the tables: its index among the alternatives of its rule in the reference tables,
 * or -1 if the reference has no production with the same rule and right side.
 * With the Postgres tables as the reference, the index is the one of gram.y, also for a rule whose alternatives a grammar change removes, replaces or reorders.
 */
export function readAlternativeIndexes(tables: Tables, reference: Tables = tables): Int16Array {
	const indexes = new Int16Array(reference.ruleCount + 1);
	const counts = new Map<number, number>();
	for (let rule = 1; rule <= reference.ruleCount; rule++) {
		const left = reference.r1[rule];
		const count = counts.get(left) ?? 0;
		indexes[rule] = count;
		counts.set(left, count + 1);
	}
	if (reference === tables) return indexes;
	const byText = new Map<string, number>();
	for (let rule = 1; rule <= reference.ruleCount; rule++) byText.set(productionText(reference, rule), indexes[rule]);
	const result = new Int16Array(tables.ruleCount + 1);
	for (let rule = 1; rule <= tables.ruleCount; rule++) result[rule] = byText.get(productionText(tables, rule)) ?? -1;
	return result;
}

function productionText(tables: Tables, rule: number): string {
	return `${tables.symbolNames[tables.r1[rule]]}: ${
		Array.from(rightSideOfRule(tables, rule), (symbol) => tables.symbolNames[symbol]).join(' ')
	}`;
}

/** The alternative index of the production of a node, counted from 0 over the alternatives of its rule. Pass `readAlternativeIndexes` the tables of the node. */
export function alternativeOf(alternatives: Int16Array, node: CstNode): number {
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

/**
 * The list rules that the parser does not flatten, so they nest once per item:
 * each recursive production has the rule once, always first or always last, but the production
 * has a nonterminal between the items or more than 3 symbols, as in `values_clause , ( expr_list )`.
 * A test computes the set from the tables.
 */
export const nestedListKinds: ReadonlySet<string> = new Set([
	'opt_array_bounds',
	'pub_except_obj_list',
	'routine_body_stmt_list',
	'transform_type_list',
	'values_clause',
]);

/**
 * The child nodes of a node that have the given kind, for example the items of a list node.
 * A list rule that nests once per item gives its items in the written order too.
 */
export function childrenOfKind<N extends CstNode, Kind extends ChildKind<N>>(node: N, kind: Kind): ChildOf<N, Kind>[] {
	const result: CstNode[] = [];
	if (!nestedListKinds.has(node.kind)) {
		for (const child of node.children) {
			if (child.type === 'node' && child.kind === kind) result.push(child);
		}
		return result as ChildOf<N, Kind>[];
	}
	// A nested list can have 100,000 levels, so the walk uses a stack. It holds the children in reverse order.
	const pending: CstElement[] = [];
	for (let index = node.children.length - 1; index >= 0; index--) pending.push(node.children[index]);
	while (pending.length > 0) {
		const child = pending.pop()!;
		if (child.type !== 'node') continue;
		if (child.kind === kind) result.push(child);
		else if (child.kind === node.kind) {
			for (let index = child.children.length - 1; index >= 0; index--) pending.push(child.children[index]);
		}
	}
	return result as ChildOf<N, Kind>[];
}

/** The child at an index as a node. It throws if the child is a token, because the caller relies on the shape of the production. */
export function nodeAt<N extends CstNode, Index extends number>(node: N, index: Index): ChildAt<N, Index> {
	const child: CstElement | undefined = node.children[index];
	if (!isNode(child)) throw new Error(`Child ${index} of ${node.kind} is not a node.`);
	return child as ChildAt<N, Index>;
}

/**
 * The first token that is no whitespace or comment and starts at or after the offset, or undefined at the end of the input.
 * The offset must be the end of a token. Only error paths of the checks call this, so it lexes the rest of the source.
 */
export function nextTokenAfter(source: string, offset: number): LexToken | undefined {
	for (const token of tokenize(source.slice(offset)).tokens) {
		if (!token.isTrivia) return { ...token, start: token.start + offset, end: token.end + offset };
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
		// The grammar token covers all of its source tokens, so its own text lexes to the same tokens.
		const text = source.slice(token.start, token.end);
		const covered = tokenize(text).tokens.filter((lexerToken) => !lexerToken.isTrivia);
		const value = filterTokens(text, covered).tokens[0]?.value;
		if (value !== undefined) return value;
	}
	return tokenValue(source, {
		kind: token.kind,
		start: token.start,
		end: token.end,
		tokenClass: token.tokenClass,
		isTrivia: false,
	});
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
const unlocatedFunctionKeywords = new Set([
	'JSON',
	'JSON_EXISTS',
	'JSON_QUERY',
	'JSON_SCALAR',
	'JSON_SERIALIZE',
	'JSON_VALUE',
]);

function hasSubscript(alternatives: Int16Array, indirection: CstElement): boolean {
	if (indirection.type === 'token') return false;
	for (const element of indirection.children) {
		if (isNode(element) && alternatives[element.production] >= 2) return true;
	}
	return false;
}

/** The location of the first expression of a `row`, or -1. Postgres passes the row items as one argument list. */
function rowLocation(alternatives: Int16Array, row: CstNode): number {
	for (const element of row.children) {
		if (element.type !== 'node') continue;
		const items = expressionKinds.has(element.kind) ? [element] : element.children.filter(isExpression);
		for (const item of items) {
			const location = expressionLocation(alternatives, item);
			if (location >= 0) return location;
		}
	}
	return -1;
}

/**
 * A port of exprLocation in nodeFuncs.c for the expressions of the raw parse tree, or -1 for none.
 * Parentheses have no node, so `(a)` has the location of `a`. Subscripts give an A_Indirection node, which has no location.
 * A chain of operators, casts and parentheses can be 20,000 levels deep, so the walk follows the first operand in a loop.
 * `leftmost` takes the minimum of the locations that it gets, so the loop keeps the leftmost operator location that it passed.
 */
export function expressionLocation(alternatives: Int16Array, element: CstElement): number {
	let passed = -1;
	let current = element;
	for (;;) {
		if (current.type === 'token') return leftmost(passed, current.start);
		const first = current.children[0];
		if (first === undefined) return passed;
		if (current.kind === 'c_expr') {
			switch (alternatives[current.production]) {
				case 0:
					return first.type === 'node' && first.children.length === 2 && hasSubscript(alternatives, first.children[1])
						? passed
						: leftmost(passed, current.start);
				case 2:
					return hasTokens(current.children[1]) ? passed : leftmost(passed, current.start);
				case 3:
					if (hasTokens(current.children[3])) return passed;
					current = current.children[1];
					continue;
				case 5: {
					const inner = first.type === 'node' ? first.children[0] : undefined;
					const isUnlocated = isNode(inner) && inner.kind === 'func_expr_common_subexpr'
						&& unlocatedFunctionKeywords.has(firstToken(inner)?.kind ?? '');
					return isUnlocated ? passed : leftmost(passed, current.start);
				}
				case 7:
					return passed;
				default:
					return leftmost(passed, current.start);
			}
		}
		if (!isExpression(current)) return leftmost(passed, locationOf(current));
		if (current.children.length === 1) {
			current = first;
			continue;
		}
		const second = current.children[1];
		if (first.type === 'node' && first.kind === 'row') {
			return leftmost(passed, leftmost(second.start, rowLocation(alternatives, first)));
		}
		if (!isExpression(first)) return leftmost(passed, current.start);
		if (second.type === 'token' && second.kind === 'AT') {
			const third = current.children[2];
			if (third.type !== 'token' || third.kind !== 'LOCAL') {
				// The arguments of timezone() are the zone first, then the operand.
				const zone = expressionLocation(alternatives, current.children[4]);
				passed = leftmost(passed, second.start);
				if (zone >= 0) return leftmost(passed, zone);
			}
		} else if (second.type !== 'token' || second.kind !== 'COLLATE') {
			passed = leftmost(passed, second.start);
		}
		current = first;
	}
}
