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
export type Visitor<N extends NodeLike = AstNode> = { readonly [K in Exclude<N['kind'], 'enter' | 'exit'>]?: KindVisitor<NodeOfKind<K, N>, N> } & {
	readonly enter?: VisitFunction<N, N>;
	readonly exit?: VisitFunction<N, N>;
};

/** The fields of each node kind of a dialect that can hold nodes. */
export type ChildFields = ReadonlyMap<string, readonly string[]>;

/** Reads the text of a generated `child-fields.ts`. A line has the kinds with the same fields, a colon and the fields. */
export function readChildFields(text: string): ChildFields {
	const childFields = new Map<string, readonly string[]>();
	for (const line of text.split('\n')) {
		const [kinds, fields] = line.split(':').map((names) => names.split(' ').filter(Boolean));
		for (const kind of kinds) childFields.set(kind, fields);
	}
	return childFields;
}

export function isNode<N extends NodeLike = AstNode>(value: unknown): value is N {
	return isNodeLike(value);
}

function isNodeLike(value: unknown): value is NodeLike {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const candidate = value as Partial<NodeLike>;
	return typeof candidate.kind === 'string' && typeof candidate.start === 'number' && typeof candidate.end === 'number';
}

// The helpers are generic in the node union `N`, so that a dialect binds them to its nodes without a cast. The compiler
// then checks them once for any `N`, which costs much less than a check with the union of all dialects (ADR 0008). A
// call without `N` reads the union of all dialects. `childFields` is the table of the dialect that built the tree.

class PathInstance<N extends NodeLike> implements NodePath<N, N> {
	readonly node: N;
	readonly parentPath: PathInstance<N> | null;
	readonly field: string | null;
	readonly index: number | null;

	constructor(node: N, parentPath: PathInstance<N> | null, field: string | null, index: number | null) {
		this.node = node;
		this.parentPath = parentPath;
		this.field = field;
		this.index = index;
	}

	get parent(): N | null {
		return this.parentPath === null ? null : this.parentPath.node;
	}

	get ancestors(): readonly N[] {
		const ancestors: N[] = [];
		for (let current = this.parentPath; current !== null; current = current.parentPath) ancestors.push(current.node);
		return ancestors.reverse();
	}

	closest<K extends N['kind']>(kind: K): NodeOfKind<K, N> | null {
		for (let current = this.parentPath; current !== null; current = current.parentPath) {
			if (current.node.kind === kind) return current.node as NodeOfKind<K, N>;
		}
		return null;
	}
}

interface ChildEntry<N> {
	readonly node: N;
	readonly field: string;
	readonly index: number | null;
}

/**
 * The children with their fields, in source order. The children of a node of a tree of the nodes `N` are nodes `N`.
 */
function childEntries<N extends NodeLike>(childFields: ChildFields, node: NodeLike): ChildEntry<N>[] {
	// A node of a kind that the dialect does not have, such as a node that a caller made, is walked by all its fields.
	const fields = childFields.get(node.kind) ?? Object.keys(node).filter((field) => field !== 'kind' && field !== 'start' && field !== 'end');
	const entries: ChildEntry<N>[] = [];
	for (const field of fields) {
		const value = (node as unknown as Record<string, unknown>)[field];
		if (isNodeLike(value)) {
			entries.push({ node: value as N, field, index: null });
		} else if (Array.isArray(value)) {
			for (let index = 0; index < value.length; index++) {
				const item: unknown = value[index];
				if (isNodeLike(item)) {
					entries.push({ node: item as N, field, index });
				} else if (Array.isArray(item)) {
					for (const inner of item) if (isNodeLike(inner)) entries.push({ node: inner as N, field, index });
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
export function childrenOf<N extends NodeLike = AstNode>(childFields: ChildFields, node: NodeLike): N[] {
	return childEntries<N>(childFields, node).map((entry) => entry.node);
}

function handlersOf<N extends NodeLike>(visitor: Visitor<N>, kind: string): { enter?: VisitFunction<N, N>; exit?: VisitFunction<N, N> } | undefined {
	const handler = (visitor as Record<string, KindVisitor<N, N> | undefined>)[kind];
	if (handler === undefined || kind === 'enter' || kind === 'exit') return undefined;
	return typeof handler === 'function' ? { enter: handler } : handler;
}

interface Frame<N extends NodeLike> {
	readonly path: PathInstance<N>;
	readonly isExit: boolean;
}

/**
 * Visits the node and its descendants depth-first in source order. A skipped node still gets its exit calls.
 * The walk uses its own stack, so a deep tree, such as a chain of 10,000 `UNION` items, does not overflow.
 */
export function walk<N extends NodeLike = AstNode>(childFields: ChildFields, node: NodeLike, visitor: Visitor<N>): void {
	const stack: Frame<N>[] = [{ path: new PathInstance(node as N, null, null, null), isExit: false }];
	while (stack.length > 0) {
		const { path, isExit } = stack.pop() as Frame<N>;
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
		const children = childEntries<N>(childFields, current);
		for (let index = children.length - 1; index >= 0; index--) {
			const child = children[index];
			stack.push({ path: new PathInstance(child.node, path, child.field, child.index), isExit: false });
		}
	}
}

/** The node itself and its descendants of the kind, in source order. */
export function findAll<N extends NodeLike = AstNode, K extends N['kind'] = N['kind']>(childFields: ChildFields, node: NodeLike, kind: K): NodeOfKind<K, N>[];
export function findAll(childFields: ChildFields, node: NodeLike, kind: string): NodeLike[];
export function findAll(childFields: ChildFields, node: NodeLike, kind: string): NodeLike[] {
	const found: NodeLike[] = [];
	walk<NodeLike>(childFields, node, {
		enter(current) {
			if (current.kind === kind) found.push(current);
		},
	});
	return found;
}

/** The first node of the kind in source order, the node itself included, or null. */
export function find<N extends NodeLike = AstNode, K extends N['kind'] = N['kind']>(childFields: ChildFields, node: NodeLike, kind: K): NodeOfKind<K, N> | null;
export function find(childFields: ChildFields, node: NodeLike, kind: string): NodeLike | null;
export function find(childFields: ChildFields, node: NodeLike, kind: string): NodeLike | null {
	let found: NodeLike | null = null;
	walk<NodeLike>(childFields, node, {
		enter(current) {
			if (current.kind !== kind) return undefined;
			found = current;
			return 'stop';
		},
	});
	return found;
}

/** True when the test is true for the node or one of its descendants. */
export function some<N extends NodeLike = AstNode>(childFields: ChildFields, node: NodeLike, test: (node: N, path: NodePath<N, N>) => boolean): boolean {
	let isFound = false;
	walk<N>(childFields, node, {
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
export function nodeAt<N extends NodeLike = AstNode>(childFields: ChildFields, node: NodeLike, offset: number): { readonly node: N; readonly path: NodePath<N, N> } | null {
	if (offset < node.start || offset > node.end) return null;
	let path = new PathInstance(node as N, null, null, null);
	for (;;) {
		const children = childEntries<N>(childFields, path.node);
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
export function writesOf(childFields: ChildFields, statement: Statement): AstNode[] {
	if (statement.kind === 'explain') return runsStatement(statement) ? writesOf(childFields, statement.statement) : [];
	if (!readKinds.has(statement.kind)) return [statement];
	const writes: AstNode[] = [];
	walk(childFields, statement, {
		enter(node) {
			if (changeKinds.has(node.kind)) writes.push(node);
		},
	});
	return writes;
}
