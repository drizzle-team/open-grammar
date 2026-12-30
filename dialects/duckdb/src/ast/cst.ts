import {
	createImpliedNode as createSharedImpliedNode,
	createNodeAt as createSharedNodeAt,
	firstToken,
	type SourceContext,
	unexpectedNode,
} from '../../../../shared/ast/cst.ts';
import type { ChildAt, ChildKind, ChildOf } from '../../../../shared/ast/typed-cst.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';
import type { CstNodes } from '../generated/cst.ts';
import { tokenValue } from '../lexer.ts';
import type { Expression } from './types/expressions.ts';
import type { AstNode } from './types/nodes.ts';
import type { Statement } from './types/statement.ts';

/** The number and the name of a parameter, as DuckDB binds it. */
export interface ParameterNumber {
	readonly number: number;
	readonly name: string | null;
}

export type StatementBuilder = (ctx: BuildContext, node: CstNode) => Statement;

/** The builders of the statement kinds, keyed by the child kind of `stmt`, such as `CreateStmt`. */
export type BuildersByKind = {
	readonly [Kind in keyof CstNodes]?: (ctx: BuildContext, node: CstNodes[Kind]) => Statement;
};

/** The data that every DuckDB builder needs. `parameters` maps the start of each parameter token to its number. */
export interface BuildContext extends SourceContext {
	readonly builders: Readonly<Record<string, StatementBuilder>>;
	readonly parameters: ReadonlyMap<number, ParameterNumber>;
	/** Expressions that a builder already made for a CST node, which the expression builder takes in place of the node. */
	readonly overrides: Map<CstElement, Expression>;
}

export {
	childOf,
	findChild,
	findFilledChild,
	hasToken,
	isProduction,
	matchProduction,
	productionOf,
	sourceText,
	tokenAt,
	unexpectedNode,
} from '../../../../shared/ast/cst.ts';

export function isNode(element: CstElement | undefined): element is CstNode {
	return element !== undefined && element.type === 'node';
}

/** The child at an index as a node. It throws if the child is a token, because the caller relies on the shape of the production. */
export function nodeAt<N extends CstNode, Index extends number>(node: N, index: Index): ChildAt<N, Index> {
	const child: CstElement | undefined = node.children[index];
	if (!isNode(child)) throw unexpectedNode(node);
	return child as ChildAt<N, Index>;
}

/** The child nodes of the kind, in the written order. A list rule that nests once per item gives all its items too. */
export function childrenOfKind<N extends CstNode, Kind extends ChildKind<N>>(node: N, kind: Kind): ChildOf<N, Kind>[] {
	const result: CstNode[] = [];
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

/** The value of a token: a name without quotes in the spelling of the source, or a string with its escapes applied. */
export function valueOf(source: string, token: CstToken): string {
	return tokenValue(source, token);
}

/** The value of the only token of a word node, such as ColId, ColLabel, name or Sconst. */
export function wordOf(ctx: BuildContext, element: CstElement): string {
	const token = firstToken(element);
	if (token === undefined) throw unexpectedNode(element);
	return valueOf(ctx.source, token);
}

/** The value of the only token of a word node, or null for an empty optional node. */
export function optionalWordOf(ctx: BuildContext, node: CstNode | null): string | null {
	return node === null || node.children.length === 0 ? null : wordOf(ctx, node);
}

/** True for an optional node that holds text. */
export function isFilled<N extends CstNode>(node: N | null): node is N {
	return node !== null && node.children.length > 0;
}

/** The nodes by their kind. A lookup in this map costs the compiler much less than a search of the union at each call. */
type NodesByKind = { [N in AstNode as N['kind']]: N };

type NodeOfKind<K extends AstNode['kind']> = NodesByKind[K];

type NodeFields<K extends AstNode['kind']> = Omit<NodeOfKind<K>, 'kind' | 'start' | 'end' | 'cst'>;

function fieldsWithKind<K extends AstNode['kind']>(
	kind: K,
	fields: NodeFields<K>,
): Omit<NodeOfKind<K>, 'start' | 'end' | 'cst'> {
	return { kind, ...fields } as Omit<NodeOfKind<K>, 'start' | 'end' | 'cst'>;
}

/** Creates a node of the kind with the range of the CST element, as `createNode` of shared/ast/cst.ts does. */
export function createNode<K extends AstNode['kind']>(cst: CstElement, kind: K, fields: NodeFields<K>): NodeOfKind<K> {
	return createSharedNodeAt<NodeOfKind<K>>(cst, cst.start, cst.end, fieldsWithKind(kind, fields));
}

/** Creates a node of the kind with an explicit range. */
export function createNodeAt<K extends AstNode['kind']>(
	cst: CstElement,
	start: number,
	end: number,
	kind: K,
	fields: NodeFields<K>,
): NodeOfKind<K> {
	return createSharedNodeAt<NodeOfKind<K>>(cst, start, end, fieldsWithKind(kind, fields));
}

/** Creates a node that the SQL implies, with zero width at the end of the CST element. */
export function createImpliedNode<K extends AstNode['kind']>(
	cst: CstElement,
	kind: K,
	fields: NodeFields<K>,
): NodeOfKind<K> {
	return createSharedImpliedNode<NodeOfKind<K>>(cst, fieldsWithKind(kind, fields));
}

/** A copy of the node with another range and the same CST link, for a node that a clause around it extends. */
export function withRange<T extends { readonly start: number; readonly end: number; readonly cst: CstElement }>(
	node: T,
	start: number,
	end: number,
): T {
	const copy = { ...node, start, end };
	Object.defineProperty(copy, 'cst', { value: node.cst, enumerable: false, writable: false, configurable: false });
	return copy;
}
