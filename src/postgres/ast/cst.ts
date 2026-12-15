import type { CstElement, CstNode, CstToken } from '../../core/types.ts';
import type { BuildersByKind } from './builder.ts';
import type { NodeBase } from './types/node.ts';

/** The data that every builder needs. */
export interface BuildContext {
	readonly source: string;
	/** The right side of each production of the tables that built the CST, as `readProductionTexts` gives it. */
	readonly productionTexts: readonly string[];
	/** The builders of the statement kinds, for a statement that holds another statement. */
	readonly builders: BuildersByKind;
}

/**
 * The right side of the production of the node as the grammar writes it, with one space between
 * the symbols, for example "a_expr AND a_expr" or "" for an empty production.
 * A list node takes the production of its last item, so use `childrenOfKind` of `cst-helpers.ts` for list nodes.
 * The other token and word helpers, such as `wordOf`, `valueOf`, `integerOf` and `nodeAt`, are in `cst-helpers.ts`.
 */
export function productionOf(ctx: BuildContext, node: CstNode): string {
	return ctx.productionTexts[node.production] ?? '';
}

/** The error for a CST shape that a builder does not expect. It is a bug in the builder. The shape lists the kinds of the children. */
export function unexpectedNode(node: CstElement): Error {
	const shape = node.type === 'node' ? `${node.kind}: ${node.children.map((child) => child.kind).join(' ') || '<empty>'}` : `token ${node.kind}`;
	return new Error(`The AST builder does not expect the CST shape "${shape}".`);
}

/** The first child node of the given kind, or null. */
export function findChild(node: CstNode, kind: string): CstNode | null {
	for (const child of node.children) {
		if (child.type === 'node' && child.kind === kind) return child;
	}
	return null;
}

/** The first child node of the given kind. Throws if the node has none. */
export function childOf(node: CstNode, kind: string): CstNode {
	const child = findChild(node, kind);
	if (child === null) throw unexpectedNode(node);
	return child;
}

/** The first child node of the given kind that has children, or null. An empty optional rule counts as absent. */
export function findFilledChild(node: CstNode, kind: string): CstNode | null {
	const child = findChild(node, kind);
	return child === null || child.children.length === 0 ? null : child;
}

/** The child at the index, which must be a token. */
export function tokenAt(node: CstNode, index: number): CstToken {
	const child = node.children[index];
	if (child === undefined || child.type !== 'token') throw unexpectedNode(node);
	return child;
}

/** True if the node has a direct child token of one of the kinds. List the lookahead kinds too, for example both NOT and NOT_LA. */
export function hasToken(node: CstNode, ...kinds: string[]): boolean {
	for (const child of node.children) {
		if (child.type === 'token' && kinds.includes(child.kind)) return true;
	}
	return false;
}

/** The source text of the element without the trivia before its first token. */
export function sourceText(ctx: BuildContext, element: CstElement): string {
	return ctx.source.slice(element.start, element.end);
}

/**
 * Creates an AST node with the offsets of the CST element and a hidden `cst` link.
 * The link is not enumerable, so `JSON.stringify` and `assert.deepStrictEqual` skip it.
 */
export function createNode<T extends NodeBase>(cst: CstElement, fields: Omit<T, 'start' | 'end' | 'cst'>): T {
	return createNodeAt<T>(cst, cst.start, cst.end, fields);
}

/** Creates an AST node with explicit offsets, for a node that covers only part of its CST element. */
export function createNodeAt<T extends NodeBase>(cst: CstElement, start: number, end: number, fields: Omit<T, 'start' | 'end' | 'cst'>): T {
	const node = { ...fields, start, end } as unknown as T;
	Object.defineProperty(node, 'cst', { value: cst, enumerable: false, writable: false, configurable: false });
	return node;
}

/**
 * Creates a node that the SQL implies but does not write, for example the length 1 of `char`.
 * It has zero width at the end of the CST element that implies it.
 */
export function createImpliedNode<T extends NodeBase>(cst: CstElement, fields: Omit<T, 'start' | 'end' | 'cst'>): T {
	return createNodeAt<T>(cst, cst.end, cst.end, fields);
}
