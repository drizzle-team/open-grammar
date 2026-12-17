import type { CstElement, CstNode, CstToken } from '../../core/types.ts';
import type { ScopeRelation, TextRange } from './types.ts';

/** The path from the root to the token, or false if the token is not in the tree. */
export function pathTo(root: CstElement, target: CstToken, path: CstElement[]): boolean {
	// The walk ignores the ranges, because a node can end before a zero-width missing token in it.
	const positions: number[] = [0];
	path.push(root);
	while (path.length > 0) {
		const element = path[path.length - 1];
		if (element === target) return true;
		if (element.type === 'node') {
			const position = positions[positions.length - 1];
			if (position < element.children.length) {
				positions[positions.length - 1] = position + 1;
				path.push(element.children[position]);
				positions.push(0);
				continue;
			}
		}
		path.pop();
		positions.pop();
	}
	return false;
}

/** Puts the children of the node on the stack, so that they come off it in source order. */
export function pushChildren(pending: CstElement[], node: CstNode): void {
	for (let index = node.children.length - 1; index >= 0; index--) pending.push(node.children[index]);
}

export function childOfKind(node: CstNode, kind: string): CstNode | undefined {
	for (const child of node.children) if (child.type === 'node' && child.kind === kind) return child;
	return undefined;
}

export function hasTokenChild(node: CstNode, kind: string): boolean {
	return node.children.some((child) => child.type === 'token' && child.kind === kind);
}

export function rangeOf(element: CstElement): TextRange {
	return { start: element.start, end: element.end };
}

/** The tokens of the element in source order, without the zero-width tokens that the recovery inserted. */
export function tokensOf(root: CstElement): CstToken[] {
	const tokens: CstToken[] = [];
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'node') pushChildren(pending, element);
		else if (!element.isMissing) tokens.push(element);
	}
	return tokens;
}

/** The first node of the kind in the subtree, without a look into the subtrees of the stop kinds. */
export function findFirst(root: CstElement, kind: string, stopKinds: ReadonlySet<string>): CstNode | undefined {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') continue;
		if (element.kind === kind) return element;
		for (let index = element.children.length - 1; index >= 0; index--) {
			const child = element.children[index];
			if (child.type === 'node' && !stopKinds.has(child.kind)) pending.push(child);
		}
	}
	return undefined;
}

export function hasMissingToken(root: CstElement): boolean {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'node') pushChildren(pending, element);
		else if (element.isMissing === true) return true;
	}
	return false;
}

/** The nodes of the kind in the subtree, the root included, in source order. */
export function descendantsOfKind(root: CstElement, kind: string): CstNode[] {
	const found: CstNode[] = [];
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') continue;
		if (element.kind === kind) found.push(element);
		pushChildren(pending, element);
	}
	return found;
}

/**
 * The relation as a reference to a CTE, when its name is one of a visible CTE. `isSameName` compares two names by the rule
 * of the dialect.
 */
export function resolvedRelation(relation: ScopeRelation, expressions: readonly ScopeRelation[], isSameName: (left: string, right: string) => boolean): ScopeRelation {
	if (relation.kind !== 'table' || relation.schema !== undefined || relation.name === undefined) return relation;
	const name = relation.name;
	const expression = expressions.find((candidate) => candidate.name !== undefined && isSameName(candidate.name, name));
	if (expression === undefined) return relation;
	const { columns, starRelations } = expression;
	if (relation.columns !== undefined || columns === undefined) return { ...relation, kind: 'cte' };
	return { ...relation, kind: 'cte', columns, ...(starRelations !== undefined ? { starRelations } : {}) };
}
