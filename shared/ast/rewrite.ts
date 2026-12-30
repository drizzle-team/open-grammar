import { createNodeAt } from './cst.ts';
import type { NodeBase } from './node.ts';
import { type AstNode, type ChildFields, childFieldsOfNode, isNode, type NodeLike, type NodeOfKind } from './walk.ts';

/** A function per node kind of the nodes `N`. It gets the node with its rewritten children and the node before the rewrite, and gives the node that takes the place. */
export type RewriteRules<N extends NodeLike = AstNode> = {
	readonly [K in N['kind']]?: (node: NodeOfKind<K, N>, original: NodeOfKind<K, N>) => N;
};

/** The fields that the caller of `nodeFrom` gives. The conditional type keeps the kinds of a union apart. */
export type NewNodeFields<T> = T extends unknown ? Omit<T, 'kind' | 'start' | 'end' | 'cst'> : never;

/**
 * Returns a copy of the tree. The children are rewritten first. Then the rule of the node's kind gets the node with its new children,
 * and the result takes the place of the node. The input does not change.
 */
export function rewrite<N extends NodeLike = AstNode>(
	childFields: ChildFields,
	node: NodeLike,
	rules: RewriteRules<N>,
): N {
	const ruleOfKind = rules as {
		readonly [kind: string]: ((node: NodeLike, original: NodeLike) => NodeLike) | undefined;
	};

	const rewriteValue = (value: unknown): unknown => {
		if (Array.isArray(value)) return value.map(rewriteValue);
		return isNode<NodeLike>(value) ? rewriteNode(value) : value;
	};

	// The function calls itself for each level, so a tree that is some thousand levels deep overflows the stack.
	const rewriteNode = (original: NodeLike): NodeLike => {
		const fields = original as unknown as Readonly<Record<string, unknown>>;
		const newChildren = Object.fromEntries(
			childFieldsOfNode(childFields, original).filter((field) => Object.hasOwn(fields, field)).map((
				field,
			) => [field, rewriteValue(fields[field])]),
		);
		const copy = withCstOf({ ...original, ...newChildren }, original);
		const rule = Object.hasOwn(ruleOfKind, original.kind) ? ruleOfKind[original.kind] : undefined;
		return rule === undefined ? copy : withCstOf(rule(copy, original), original);
	};

	return rewriteNode(node) as N;
}

/** Gives the node the `cst` of `source` if it has none. A copy with `{ ...node }` has none, because the property is not enumerable. */
function withCstOf(node: NodeLike, source: NodeLike): NodeLike {
	if (!('cst' in node) && 'cst' in source) {
		Object.defineProperty(node, 'cst', { value: source.cst, enumerable: false, writable: false, configurable: false });
	}
	return node;
}

/** Creates a node of the kind at the place of `source`: it takes `start`, `end` and the `cst` link of `source`. */
export function nodeFrom<N extends NodeLike & NodeBase = AstNode, K extends N['kind'] = N['kind']>(
	source: NodeBase,
	kind: K,
	fields: NewNodeFields<NodeOfKind<K, N>>,
): NodeOfKind<K, N> {
	return createNodeAt<NodeBase>(source.cst, source.start, source.end, { kind, ...fields }) as NodeOfKind<K, N>;
}
