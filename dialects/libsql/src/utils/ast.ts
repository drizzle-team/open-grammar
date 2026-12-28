import * as shared from '../../../../shared/ast/walk.ts';
import type { NodeLike } from '../../../../shared/ast/walk.ts';
import { effectOf } from '../../../sqlite/src/summary.ts';
import type { AstNode, Statement } from '../ast/types/nodes.ts';
import { childFields } from '../generated/child-fields.ts';

export type { AstNode };
export type { NodeLike, VisitResult } from '../../../../shared/ast/walk.ts';

export type AstNodeKind = AstNode['kind'];

/** The node type of a kind, for example `ColumnReference` for `'columnReference'`. */
export type NodeOfKind<K extends string> = shared.NodeOfKind<K, AstNode>;

/** Where a node is in the tree. A path stays valid after the walk. */
export type NodePath<T extends NodeLike = AstNode> = shared.NodePath<T, AstNode>;

export type VisitFunction<T extends NodeLike> = shared.VisitFunction<T, AstNode>;

export type KindVisitor<T extends NodeLike> = shared.KindVisitor<T, AstNode>;

/** A function per node kind, called on enter, or `{ enter, exit }`. `enter` and `exit` are called for every node. */
export type Visitor = shared.Visitor<AstNode>;

// The shared helpers are generic in the nodes of a dialect, and each one is bound here to the libSQL nodes.

export const isNode: (value: unknown) => value is AstNode = shared.isNode<AstNode>;

/** The child nodes in source order. */
export const childrenOf: (node: NodeLike) => AstNode[] = (node) => shared.childrenOf<AstNode>(childFields, node);

/**
 * Visits the node and its descendants depth-first in source order. A skipped node still gets its exit calls.
 * The walk uses its own stack, so a deep tree, such as a chain of 10,000 `UNION` items, does not overflow.
 */
export const walk: (node: NodeLike, visitor: Visitor) => void = (node, visitor) => shared.walk<AstNode>(childFields, node, visitor);

/** The node itself and its descendants of the kind, in source order. */
export function findAll<K extends AstNodeKind>(node: NodeLike, kind: K): NodeOfKind<K>[];
export function findAll(node: NodeLike, kind: string): NodeLike[];
export function findAll(node: NodeLike, kind: string): NodeLike[] {
	return shared.findAll(childFields, node, kind);
}

/** The first node of the kind in source order, the node itself included, or null. */
export function find<K extends AstNodeKind>(node: NodeLike, kind: K): NodeOfKind<K> | null;
export function find(node: NodeLike, kind: string): NodeLike | null;
export function find(node: NodeLike, kind: string): NodeLike | null {
	return shared.find(childFields, node, kind);
}

/** True when the test is true for the node or one of its descendants. */
export const some: (node: NodeLike, test: (node: AstNode, path: NodePath) => boolean) => boolean = (node, test) => shared.some<AstNode>(childFields, node, test);

/**
 * The deepest node that holds the offset, with its path, or null when the node does not hold it.
 * A node holds the offsets from its start to its end. When two children touch at the offset, the one that starts there wins.
 */
export const nodeAt: (node: NodeLike, offset: number) => { readonly node: AstNode; readonly path: NodePath } | null = (node, offset) => shared.nodeAt<AstNode>(childFields, node, offset);

/**
 * The nodes that make a statement more than a read, by the rules of the summary. An empty list means that the statement only reads:
 * a query, EXPLAIN, or a PRAGMA that only reads, such as `PRAGMA table_info(t)`. A PRAGMA that sets a value or acts is its own node,
 * also inside EXPLAIN, because SQLite applies some of them when it prepares the statement. A query that reads the table
 * `pragma_optimize` writes there. Any other statement is its own node. A function that a query calls, such as `load_extension`,
 * can still write, and the rules do not see it.
 */
export const writesOf = (statement: Statement): AstNode[] => effectOf(childFields, statement).writes.map(({ node }) => node as AstNode);
