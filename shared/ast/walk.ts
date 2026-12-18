import type { AstNode, Statement } from './dialects.ts';

export type { AstNode };

export type AstNodeKind = AstNode['kind'];

/**
 * The node type of a kind, for example `ColumnReference` for `'columnReference'`. `N` is the node union to take it from:
 * the union of all dialects, or the nodes of one dialect.
 */
export type NodeOfKind<K extends string, N = AstNode> = Extract<N, { readonly kind: K }>;

/** The fields that the helpers read. A node of a derived dialect has them too. */
export interface NodeLike {
	readonly kind: string;
	readonly start: number;
	readonly end: number;
}

/** Where a node is in a tree of the nodes `N`. A path stays valid after the walk. */
export interface NodePath<T extends NodeLike = AstNode, N extends NodeLike = AstNode> {
	readonly node: T;
	readonly parent: N | null;
	/** The field of the parent that holds the node. */
	readonly field: string | null;
	/** The index in the list of the field, or null for a single child. In a list of lists, such as `rows` of `values`, it is the index of the inner list. */
	readonly index: number | null;
	readonly parentPath: NodePath<N, N> | null;
	/** The ancestors, the root first and the parent last. */
	readonly ancestors: readonly N[];
	/** The nearest ancestor of the kind, or null. */
	closest<K extends N['kind']>(kind: K): NodeOfKind<K, N> | null;
}

/** `'skip'` does not visit the children of the node. `'stop'` ends the walk. */
export type VisitResult = 'skip' | 'stop' | undefined | void;

export type VisitFunction<T extends NodeLike, N extends NodeLike = AstNode> = (node: T, path: NodePath<T, N>) => VisitResult;

export type KindVisitor<T extends NodeLike, N extends NodeLike = AstNode> = VisitFunction<T, N> | { readonly enter?: VisitFunction<T, N>; readonly exit?: VisitFunction<T, N> };

/** A function per node kind of the nodes `N`, called on enter, or `{ enter, exit }`. `enter` and `exit` are called for every node. */
export type Visitor<N extends NodeLike = AstNode> = { readonly [K in N['kind']]?: KindVisitor<NodeOfKind<K, N>, N> } & {
	readonly enter?: VisitFunction<N, N>;
	readonly exit?: VisitFunction<N, N>;
};

export function isNode(value: unknown): value is AstNode {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const candidate = value as Partial<NodeLike>;
	return typeof candidate.kind === 'string' && typeof candidate.start === 'number' && typeof candidate.end === 'number';
}

class PathInstance implements NodePath<AstNode> {
	readonly node: AstNode;
	readonly parentPath: PathInstance | null;
	readonly field: string | null;
	readonly index: number | null;

	constructor(node: AstNode, parentPath: PathInstance | null, field: string | null, index: number | null) {
		this.node = node;
		this.parentPath = parentPath;
		this.field = field;
		this.index = index;
	}

	get parent(): AstNode | null {
		if (this.parentPath === null) return null;
		return this.parentPath.node;
	}

	get ancestors(): readonly AstNode[] {
		const ancestors: AstNode[] = [];
		for (let current = this.parentPath; current !== null; current = current.parentPath) ancestors.push(current.node);
		return ancestors.reverse();
	}

	closest<K extends AstNodeKind>(kind: K): NodeOfKind<K> | null {
		for (let current = this.parentPath; current !== null; current = current.parentPath) {
			if (current.node.kind === kind) return current.node as NodeOfKind<K>;
		}
		return null;
	}
}

interface ChildEntry {
	readonly node: AstNode;
	readonly field: string;
	readonly index: number | null;
}

/** The children with their fields, in source order. `kind`, `start` and `end` hold no children, and `cst` is not enumerable. */
function childEntries(node: NodeLike): ChildEntry[] {
	const entries: ChildEntry[] = [];
	for (const field of Object.keys(node)) {
		if (field === 'kind' || field === 'start' || field === 'end') continue;
		const value = (node as unknown as Record<string, unknown>)[field];
		if (isNode(value)) {
			entries.push({ node: value, field, index: null });
		} else if (Array.isArray(value)) {
			for (let index = 0; index < value.length; index++) {
				const item: unknown = value[index];
				if (isNode(item)) {
					entries.push({ node: item, field, index });
				} else if (Array.isArray(item)) {
					for (const inner of item) if (isNode(inner)) entries.push({ node: inner, field, index });
				}
			}
		}
	}
	for (let index = 1; index < entries.length; index++) {
		if (entries[index].node.start < entries[index - 1].node.start) return entries.sort((left, right) => left.node.start - right.node.start);
	}
	return entries;
}

/** The child nodes in source order. */
export function childrenOf(node: NodeLike): AstNode[] {
	return childEntries(node).map((entry) => entry.node);
}

function handlersOf(visitor: Visitor, kind: string): { enter?: VisitFunction<AstNode>; exit?: VisitFunction<AstNode> } | undefined {
	const handler = (visitor as Record<string, KindVisitor<AstNode> | undefined>)[kind];
	if (handler === undefined || kind === 'enter' || kind === 'exit') return undefined;
	return typeof handler === 'function' ? { enter: handler } : handler;
}

interface Frame {
	readonly path: PathInstance;
	readonly isExit: boolean;
}

/**
 * Visits the node and its descendants depth-first in source order. A skipped node still gets its exit calls.
 * The walk uses its own stack, so a deep tree, such as a chain of 10,000 `UNION` items, does not overflow.
 */
export function walk(node: NodeLike, visitor: Visitor): void {
	const stack: Frame[] = [{ path: new PathInstance(node as AstNode, null, null, null), isExit: false }];
	while (stack.length > 0) {
		const { path, isExit } = stack.pop() as Frame;
		const current = path.node;
		const handlers = handlersOf(visitor, current.kind);
		if (isExit) {
			if (handlers?.exit?.(current, path) === 'stop') return;
			if (visitor.exit?.(current, path) === 'stop') return;
			continue;
		}
		const general = visitor.enter?.(current, path);
		if (general === 'stop') return;
		const specific = handlers?.enter?.(current, path);
		if (specific === 'stop') return;
		stack.push({ path, isExit: true });
		if (general === 'skip' || specific === 'skip') continue;
		const children = childEntries(current);
		for (let index = children.length - 1; index >= 0; index--) {
			const child = children[index];
			stack.push({ path: new PathInstance(child.node, path, child.field, child.index), isExit: false });
		}
	}
}

/** The node itself and its descendants of the kind, in source order. */
export function findAll<K extends AstNodeKind>(node: NodeLike, kind: K): NodeOfKind<K>[];
export function findAll(node: NodeLike, kind: string): NodeLike[];
export function findAll(node: NodeLike, kind: string): NodeLike[] {
	const found: NodeLike[] = [];
	walk(node, {
		enter(current) {
			if (current.kind === kind) found.push(current);
		},
	});
	return found;
}

/** The first node of the kind in source order, the node itself included, or null. */
export function find<K extends AstNodeKind>(node: NodeLike, kind: K): NodeOfKind<K> | null;
export function find(node: NodeLike, kind: string): NodeLike | null;
export function find(node: NodeLike, kind: string): NodeLike | null {
	let found: NodeLike | null = null;
	walk(node, {
		enter(current) {
			if (current.kind !== kind) return undefined;
			found = current;
			return 'stop';
		},
	});
	return found;
}

/** True when the test is true for the node or one of its descendants. */
export function some(node: NodeLike, test: (node: AstNode, path: NodePath) => boolean): boolean {
	let isFound = false;
	walk(node, {
		enter(current, path) {
			if (!test(current, path)) return undefined;
			isFound = true;
			return 'stop';
		},
	});
	return isFound;
}

/**
 * The deepest node that holds the offset, with its path, or null when the node does not hold it.
 * A node holds the offsets from its start to its end. When two children touch at the offset, the one that starts there wins.
 */
export function nodeAt(node: NodeLike, offset: number): { readonly node: AstNode; readonly path: NodePath } | null {
	if (offset < node.start || offset > node.end) return null;
	let path = new PathInstance(node as AstNode, null, null, null);
	for (;;) {
		const children = childEntries(path.node);
		let child = children.find((entry) => entry.node.start <= offset && offset < entry.node.end);
		for (let index = children.length - 1; child === undefined && index >= 0; index--) {
			if (children[index].node.start <= offset && offset <= children[index].node.end) child = children[index];
		}
		if (child === undefined) return { node: path.node, path };
		path = new PathInstance(child.node, path, child.field, child.index);
	}
}

/** The statements that only read, apart from the queries inside them. */
const readKinds: ReadonlySet<string> = new Set(['select', 'values', 'setOperation', 'show']);
const changeKinds: ReadonlySet<string> = new Set(['insert', 'update', 'delete', 'merge', 'into', 'lockingClause']);

/** True when one of the ANALYZE options is not switched off, so EXPLAIN runs the statement. EXPLAIN of SQLite has no options and never runs it. */
function runsStatement(explain: NodeOfKind<'explain'>): boolean {
	return 'options' in explain && explain.options.some(({ name, value }) => {
		if (name !== 'analyze') return false;
		if (value?.kind === 'stringLiteral') return !/^(false|off)$/i.test(value.value);
		return !(value?.kind === 'integerLiteral' && value.value === 0);
	});
}

/**
 * The nodes that make a statement more than a read, in source order. An empty list means that the statement only reads:
 * a query, SHOW, or EXPLAIN of a statement that it does not run. In a query, the nodes are the INSERT, UPDATE, DELETE and MERGE of its CTEs,
 * INTO, and the locking clauses such as FOR UPDATE. Any other statement, also SET or BEGIN, is its own node.
 * A function that a query calls can still write, and only a read-only transaction stops that.
 */
export function writesOf(statement: Statement): AstNode[] {
	if (statement.kind === 'explain') return runsStatement(statement) ? writesOf(statement.statement) : [];
	if (!readKinds.has(statement.kind)) return [statement];
	const writes: AstNode[] = [];
	walk(statement, {
		enter(node) {
			if (changeKinds.has(node.kind)) writes.push(node);
		},
	});
	return writes;
}
