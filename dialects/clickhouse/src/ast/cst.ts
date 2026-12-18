import type { CstElement, CstNode, CstToken, ParsedStatement } from '../../../../shared/parser/types.ts';
import { createNode, createNodeAt, unexpectedNode, type SourceContext } from '../../../../shared/ast/cst.ts';
import type { AstNode } from './types/nodes.ts';
import type { Statement } from './types/statement.ts';
import type { ClickhouseOptions } from '../dialect.ts';

/** The nodes by their kind. A lookup in this map costs the compiler much less than a search of the union at each call. */
type NodesByKind = { [N in AstNode as N['kind']]: N };

type NodeOfKind<K extends AstNode['kind']> = NodesByKind[K];

type FieldsOf<K extends AstNode['kind']> = Omit<NodeOfKind<K>, 'start' | 'end' | 'cst'> & { readonly kind: K };

/** Creates the ClickHouse node of the kind of the fields, with the offsets of the CST element. */
export function createNodeOf<K extends AstNode['kind']>(cst: CstElement, fields: FieldsOf<K>): NodeOfKind<K> {
	return createNode<NodeOfKind<K>>(cst, fields);
}

/** Creates the ClickHouse node of the kind of the fields, with explicit offsets. */
export function createNodeOfAt<K extends AstNode['kind']>(cst: CstElement, start: number, end: number, fields: FieldsOf<K>): NodeOfKind<K> {
	return createNodeAt<NodeOfKind<K>>(cst, start, end, fields);
}

/** Builds the AST of one statement from its `statement` node or from the child that names its kind. */
export type StatementBuilder = (ctx: BuildContext, node: CstNode) => Statement;

/** The builders of the statement kinds, keyed by the rule name of the statement, such as `select_statement`. */
export type BuildersByKind = Readonly<Record<string, StatementBuilder>>;

/** The data that every ClickHouse builder needs. */
export interface BuildContext extends SourceContext {
	readonly builders: BuildersByKind;
	/** The parse settings of the text, which a builder needs to read a part of the text again, such as the rows of VALUES. */
	readonly options: ClickhouseOptions;
	/** Builds a `query_body` or a `non_query_statement`, for a statement inside another one, such as EXPLAIN. */
	readonly buildBody: (ctx: BuildContext, node: CstNode) => Statement;
	/** Builds a statement that a builder parsed again from a part of the text. */
	readonly buildStatement: (ctx: BuildContext, statement: ParsedStatement) => Statement;
}

/**
 * True for a rule that the rule format makes for an optional part or a list of the rule `base`, such as
 * `select_tail_optional_WHERE_element` or `with_clause_with_element_list`.
 */
function isHelperOf(base: string, node: CstNode): boolean {
	if (!node.kind.startsWith(`${base}_`)) return false;
	const rest = node.kind.slice(base.length + 1);
	return rest.startsWith('optional_') || (rest.endsWith('_list') && rest.length > '_list'.length);
}

/**
 * The children of the node with its helper rules opened, in the written order. A helper rule can hold another one, so
 * the walk uses its own stack.
 */
export function partsOf(node: CstNode): CstElement[] {
	const parts: CstElement[] = [];
	const stack: { node: CstNode; index: number }[] = [{ node, index: 0 }];
	while (stack.length > 0) {
		const top = stack[stack.length - 1];
		if (top.index >= top.node.children.length) {
			stack.pop();
			continue;
		}
		const child = top.node.children[top.index++];
		if (child.type === 'node' && isHelperOf(node.kind, child)) stack.push({ node: child, index: 0 });
		else parts.push(child);
	}
	return parts;
}

/** The parts of the node that are nodes of the kind. */
export function nodePartsOf(node: CstNode, kind: string): CstNode[] {
	return partsOf(node).filter((part): part is CstNode => part.type === 'node' && part.kind === kind);
}

/** The first part of the node that is a node of the kind, or null. */
export function findNode(node: CstNode, kind: string): CstNode | null {
	return nodePartsOf(node, kind)[0] ?? null;
}

/** The first part of the node that is a node of the kind. Throws when there is none. */
export function nodeOf(node: CstNode, kind: string): CstNode {
	const found = findNode(node, kind);
	if (found === null) throw unexpectedNode(node);
	return found;
}

/** The parts of the node that are tokens. */
export function tokenPartsOf(node: CstNode): CstToken[] {
	return partsOf(node).filter((part): part is CstToken => part.type === 'token');
}

/** True when a part of the node is a token of one of the kinds. */
export function hasPart(node: CstNode, ...kinds: string[]): boolean {
	return tokenPartsOf(node).some((token) => kinds.includes(token.kind));
}

/** The first part of the node that is a token of the kind, or null. */
export function findToken(node: CstNode, kind: string): CstToken | null {
	return tokenPartsOf(node).find((part) => part.kind === kind) ?? null;
}

/** The first part of the node that is a token of the kind. Throws when there is none. */
export function tokenOf(node: CstNode, kind: string): CstToken {
	const token = findToken(node, kind);
	if (token === null) throw unexpectedNode(node);
	return token;
}

/** The part after the first token of the kind, or undefined. */
export function partAfter(node: CstNode, kind: string): CstElement | undefined {
	const parts = partsOf(node);
	const index = parts.findIndex((part) => part.type === 'token' && part.kind === kind);
	return index < 0 ? undefined : parts[index + 1];
}

/** The node part after the first token of the kind, or null. */
export function nodeAfter(node: CstNode, kind: string): CstNode | null {
	const part = partAfter(node, kind);
	return part !== undefined && part.type === 'node' ? part : null;
}

/** The single token of a rule of one token, such as `name`, through the nodes of one child. */
export function onlyToken(element: CstElement): CstToken {
	let current = element;
	while (current.type === 'node') {
		if (current.children.length !== 1) throw unexpectedNode(current);
		current = current.children[0];
	}
	return current;
}

/** True for a part that is a node of the kind. */
export function isNodePart<K extends string>(part: CstElement | undefined, kind?: K): part is CstNode & { readonly kind: K } {
	return part !== undefined && part.type === 'node' && (kind === undefined || part.kind === kind);
}

/** True for a part that is a token of one of the kinds. */
export function isTokenPart<K extends string>(part: CstElement | undefined, ...kinds: K[]): part is CstToken & { readonly kind: K } {
	return part !== undefined && part.type === 'token' && (kinds as readonly string[]).includes(part.kind);
}

/** The kinds of the tokens among the parts of the node, such as `['DROP', 'COLUMN']`. */
export function wordsOf(node: CstNode): string[] {
	return tokenPartsOf(node).map((token) => token.kind);
}

/** The items of a list rule, without the separators: the nodes of the kind among the parts. */
export function itemsOf(node: CstNode | null, kind: string): CstNode[] {
	if (node === null) return [];
	if (node.kind === kind) return [node];
	return nodePartsOf(node, kind);
}

/**
 * The children of a rule that repeats itself on the left, such as `tables` or `column_name`, as one list from left to
 * right. The CST holds such a chain as one flat node or as nodes nested on the left, and the walk opens them in a loop.
 */
export function chainOf(node: CstNode): CstElement[] {
	const levels: CstNode[] = [];
	let current = node;
	for (;;) {
		levels.push(current);
		const first = current.children[0];
		if (first === undefined || first.type !== 'node' || first.kind !== node.kind) break;
		current = first;
	}
	const result: CstElement[] = [];
	for (let index = levels.length - 1; index >= 0; index--) result.push(...levels[index].children.slice(index === levels.length - 1 ? 0 : 1));
	return result;
}

/** The descendants of the kind, without a walk into a node of the kind. */
export function descendantsOf(node: CstNode, kind: string): CstNode[] {
	const found: CstNode[] = [];
	const pending: CstElement[] = [...node.children].reverse();
	while (pending.length > 0) {
		const current = pending.pop() as CstElement;
		if (current.type !== 'node') continue;
		if (current.kind === kind) found.push(current);
		else for (let index = current.children.length - 1; index >= 0; index--) pending.push(current.children[index]);
	}
	return found;
}
