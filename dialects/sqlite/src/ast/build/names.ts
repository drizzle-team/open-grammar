import { childOf, findChild, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { QualifiedName } from '../../../../../shared/ast/node.ts';
import type { ChildKind, ChildOf, ChildTokenKind } from '../../../../../shared/ast/typed-cst.ts';
import type { CstElement, CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { dequote } from '../../lexer.ts';
import type { BuildContext } from '../cst.ts';

/** The value of a token that the grammar reads as a name or a string: the text without its quotes, in the spelling of the source. */
export function valueOfToken(ctx: BuildContext, token: CstToken): string {
	return dequote(ctx.source.slice(token.start, token.end));
}

/** The first child of the node, which must be a token. */
export function firstToken(node: CstNode): CstToken {
	const token = node.children[0];
	if (token === undefined || token.type !== 'token') throw unexpectedNode(node);
	return token;
}

/** The first child token of the kind. */
export function tokenOf<N extends CstNode>(node: N, kind: ChildTokenKind<N>): CstToken {
	for (const child of node.children) if (child.type === 'token' && child.kind === kind) return child;
	throw unexpectedNode(node);
}

/** The name of a token or of a rule of one token, such as `nm`, `ids` or `withnm`. */
export function nameOf(ctx: BuildContext, element: CstElement): string {
	let current = element;
	while (current.type === 'node') {
		if (current.children.length !== 1) throw unexpectedNode(current);
		current = current.children[0];
	}
	return valueOfToken(ctx, current);
}

/** `nm dbnm`: the schema comes first when the name has one. */
export function qualifiedName(ctx: BuildContext, name: CstNodes['nm'], schemaPart: CstNodes['dbnm']): QualifiedName {
	const first = nameOf(ctx, name);
	return schemaPart.children.length === 0 ? [first] : [first, nameOf(ctx, childOf(schemaPart, 'nm'))];
}

/** `fullname`, `nm DOT nm` and `idlist`: the names of the child `nm` nodes. */
export function namesOf(ctx: BuildContext, node: CstNodes['fullname' | 'expr' | 'idlist']): string[] {
	return childNodes(node, 'nm').map((part) => nameOf(ctx, part));
}

/** The child nodes, or the child nodes of the kind, in the written order. */
export function childNodes<N extends CstNode, Kind extends ChildKind<N>>(node: N, kind?: Kind): ChildOf<N, Kind>[] {
	const nodes: CstNode[] = [];
	for (const child of node.children) {
		if (child.type === 'node' && (kind === undefined || child.kind === kind)) nodes.push(child);
	}
	return nodes as ChildOf<N, Kind>[];
}

/**
 * The levels of a list whose recursive production nests the node once per item, such as `sortlist` or `columnlist`,
 * from the first item to the last. `next` gives the level of the items before the level, or null.
 */
export function nestedLevels<N extends CstNode>(node: N, next: (level: N) => N | null): N[] {
	const levels: N[] = [];
	for (let current: N | null = node; current !== null; current = next(current)) levels.push(current);
	return levels.reverse();
}

/** The levels of a list that nests in a child of its own kind. */
export function levelsOf<N extends CstNode>(node: N): N[] {
	return nestedLevels(node, (level) => findChild<CstNode, string>(level, node.kind) as N | null);
}

/** The names of `eidlist`. A grammar check rejects COLLATE, ASC and DESC in these lists. */
export function eidList(ctx: BuildContext, node: CstNodes['eidlist']): string[] {
	return levelsOf(node).map((level) => nameOf(ctx, childOf(level, 'nm')));
}

/** The names of `eidlist_opt`, or an empty list. */
export function optionalEidList(ctx: BuildContext, node: CstNodes['eidlist_opt']): string[] {
	const list = findChild(node, 'eidlist');
	return list === null ? [] : eidList(ctx, list);
}
