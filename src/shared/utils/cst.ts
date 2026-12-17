import type { CstElement, CstNode, CstToken, TriviaKind } from '../../core/types.ts';
import type { NodeBase } from '../ast/node.ts';

/** Where an element is in the CST. A path stays valid after the walk. */
export interface CstPath<T extends CstElement = CstElement> {
	readonly node: T;
	readonly parent: CstNode | null;
	/** The index in the children of the parent, or null for the root. */
	readonly index: number | null;
	readonly parentPath: CstPath | null;
	/** The ancestors, the root first and the parent last. */
	readonly ancestors: readonly CstNode[];
	/** The nearest ancestor with the rule name, or null. */
	closest(ruleName: string): CstNode | null;
}

/** `'skip'` does not visit the children of the node. `'stop'` ends the walk. */
export type CstVisitResult = 'skip' | 'stop' | undefined | void;

export type CstVisitFunction<T extends CstElement> = (node: T, path: CstPath<T>) => CstVisitResult;

export type CstKindVisitor = CstVisitFunction<CstNode> | { readonly enter?: CstVisitFunction<CstNode>; readonly exit?: CstVisitFunction<CstNode> };

/**
 * A function per rule name, called on enter, or `{ enter, exit }`. `enter` and `exit` are called for every node and token.
 * The functions by name are called for nodes only. No rule of the grammar is named `enter` or `exit`.
 */
export type CstVisitor = {
	readonly [ruleName: string]: CstKindVisitor | undefined;
	readonly enter?: CstVisitFunction<CstElement>;
	readonly exit?: CstVisitFunction<CstElement>;
};

class CstPathInstance implements CstPath {
	readonly node: CstElement;
	readonly parentPath: CstPathInstance | null;
	readonly index: number | null;

	constructor(node: CstElement, parentPath: CstPathInstance | null, index: number | null) {
		this.node = node;
		this.parentPath = parentPath;
		this.index = index;
	}

	get parent(): CstNode | null {
		return this.parentPath === null ? null : (this.parentPath.node as CstNode);
	}

	get ancestors(): readonly CstNode[] {
		const ancestors: CstNode[] = [];
		for (let current = this.parentPath; current !== null; current = current.parentPath) ancestors.push(current.node as CstNode);
		return ancestors.reverse();
	}

	closest(ruleName: string): CstNode | null {
		for (let current = this.parentPath; current !== null; current = current.parentPath) {
			if (current.node.kind === ruleName) return current.node as CstNode;
		}
		return null;
	}
}

interface Frame {
	readonly path: CstPathInstance;
	readonly isExit: boolean;
}

function handlersOf(visitor: CstVisitor, element: CstElement): { enter?: CstVisitFunction<CstNode>; exit?: CstVisitFunction<CstNode> } | undefined {
	if (element.type === 'token' || element.kind === 'enter' || element.kind === 'exit') return undefined;
	const handler = visitor[element.kind];
	return typeof handler === 'function' ? { enter: handler } : handler;
}

/**
 * Visits the element and its descendants depth-first in source order, tokens included. A skipped node still gets its exit calls.
 * The walk uses its own stack, because some rules, such as `values_clause`, nest once per list item.
 */
export function walk(element: CstElement, visitor: CstVisitor): void {
	const stack: Frame[] = [{ path: new CstPathInstance(element, null, null), isExit: false }];
	while (stack.length > 0) {
		const { path, isExit } = stack.pop() as Frame;
		const current = path.node;
		const handlers = handlersOf(visitor, current);
		if (isExit) {
			if (handlers?.exit?.(current as CstNode, path as CstPath<CstNode>) === 'stop') return;
			if (visitor.exit?.(current, path) === 'stop') return;
			continue;
		}
		const general = visitor.enter?.(current, path);
		if (general === 'stop') return;
		const specific = handlers?.enter?.(current as CstNode, path as CstPath<CstNode>);
		if (specific === 'stop') return;
		stack.push({ path, isExit: true });
		if (general === 'skip' || specific === 'skip' || current.type === 'token') continue;
		for (let index = current.children.length - 1; index >= 0; index--) stack.push({ path: new CstPathInstance(current.children[index], path, index), isExit: false });
	}
}

/** The node itself and its descendant nodes with the rule name, in source order. */
export function findAll(element: CstElement, ruleName: string): CstNode[] {
	const found: CstNode[] = [];
	const pending: CstElement[] = [element];
	while (pending.length > 0) {
		const current = pending.pop() as CstElement;
		if (current.type === 'token') continue;
		if (current.kind === ruleName) found.push(current);
		for (let index = current.children.length - 1; index >= 0; index--) pending.push(current.children[index]);
	}
	return found;
}

/** The first node with the rule name in source order, the node itself included, or null. */
export function find(element: CstElement, ruleName: string): CstNode | null {
	let found: CstNode | null = null;
	walk(element, {
		enter(current) {
			if (current.type === 'token' || current.kind !== ruleName) return undefined;
			found = current;
			return 'stop';
		},
	});
	return found;
}

/** True when the test is true for the element or one of its descendants, tokens included. */
export function some(element: CstElement, test: (element: CstElement, path: CstPath) => boolean): boolean {
	let isFound = false;
	walk(element, {
		enter(current, path) {
			if (!test(current, path)) return undefined;
			isFound = true;
			return 'stop';
		},
	});
	return isFound;
}

/**
 * The deepest element that holds the offset, a token if one holds it, with its path, or null when the element does not hold it.
 * An element holds the offsets from its start to its end. When two children touch at the offset, the one that starts there wins.
 */
export function nodeAt(element: CstElement, offset: number): { readonly node: CstElement; readonly path: CstPath } | null {
	if (offset < element.start || offset > element.end) return null;
	let path = new CstPathInstance(element, null, null);
	for (;;) {
		const current = path.node;
		if (current.type === 'token') return { node: current, path };
		const { children } = current;
		let index = children.findIndex((child) => child.start <= offset && offset < child.end);
		for (let last = children.length - 1; index < 0 && last >= 0; last--) {
			if (children[last].start <= offset && offset <= children[last].end) index = last;
		}
		if (index < 0) return { node: current, path };
		path = new CstPathInstance(children[index], path, index);
	}
}

/** The tokens of the element in source order, without the zero-width tokens that the recovery inserted. */
export function tokensOf(element: CstElement): CstToken[] {
	const tokens: CstToken[] = [];
	const pending: CstElement[] = [element];
	while (pending.length > 0) {
		const current = pending.pop() as CstElement;
		if (current.type === 'node') {
			for (let index = current.children.length - 1; index >= 0; index--) pending.push(current.children[index]);
		} else if (!current.isMissing) {
			tokens.push(current);
		}
	}
	return tokens;
}

export interface CstComment {
	readonly kind: Exclude<TriviaKind, 'whitespace'>;
	readonly start: number;
	readonly end: number;
	/** The comment with its marks, such as `--`. */
	readonly text: string;
}

/**
 * The comments inside the element and the comments directly before it, that is between the previous token and the first token
 * of the element. A comment after the last token belongs to the next token.
 */
export function commentsOf(source: string, element: CstElement): CstComment[] {
	const comments: CstComment[] = [];
	for (const token of tokensOf(element)) {
		for (const trivia of token.leading) {
			if (trivia.kind !== 'whitespace') comments.push({ kind: trivia.kind, start: trivia.start, end: trivia.end, text: source.slice(trivia.start, trivia.end) });
		}
	}
	return comments;
}

/** The text of the element from its first token to its last token. `cstText` of the core also gives the trivia before the first token. */
export function textOf(source: string, element: CstElement): string {
	return source.slice(element.start, element.end);
}

/** The CST element of an AST node. The AST keeps it in a property that is not enumerable. */
export function cstOf(node: NodeBase): CstElement {
	return node.cst;
}
