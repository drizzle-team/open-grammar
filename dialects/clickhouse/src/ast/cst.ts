import { createNode, createNodeAt, type SourceContext, unexpectedNode } from '../../../../shared/ast/cst.ts';
import type { ElementOfKind, PartKind, PartNodeOf, PartOf, PartTokenKind } from '../../../../shared/ast/typed-cst.ts';
import type { CstElement, CstNode, CstToken, ParsedStatement } from '../../../../shared/parser/types.ts';
import type { ClickhouseOptions } from '../dialect.ts';
import type { CstNodes } from '../generated/cst.ts';
import type { AstNode } from './types/nodes.ts';
import type { Statement } from './types/statement.ts';

/** The nodes by their kind. A lookup in this map costs the compiler much less than a search of the union at each call. */
type NodesByKind = { [N in AstNode as N['kind']]: N };

type NodeOfKind<K extends AstNode['kind']> = NodesByKind[K];

type FieldsOf<K extends AstNode['kind']> = Omit<NodeOfKind<K>, 'start' | 'end' | 'cst'> & { readonly kind: K };

/** Creates the ClickHouse node of the kind of the fields, with the offsets of the CST element. */
export function createNodeOf<K extends AstNode['kind']>(cst: CstElement, fields: FieldsOf<K>): NodeOfKind<K> {
	return createNode<NodeOfKind<K>>(cst, fields);
}

/** Creates the ClickHouse node of the kind of the fields, with explicit offsets. */
export function createNodeOfAt<K extends AstNode['kind']>(
	cst: CstElement,
	start: number,
	end: number,
	fields: FieldsOf<K>,
): NodeOfKind<K> {
	return createNodeAt<NodeOfKind<K>>(cst, start, end, fields);
}

/** Builds the AST of one statement from its `statement` node or from the child that names its kind. */
export type StatementBuilder = (ctx: BuildContext, node: CstNode) => Statement;

/** The builders of the statement kinds, keyed by the rule name of the statement, such as `select_statement`. */
export type BuildersByKind = {
	readonly [Kind in keyof CstNodes]?: (ctx: BuildContext, node: CstNodes[Kind]) => Statement;
};

/** The data that every ClickHouse builder needs. */
export interface BuildContext extends SourceContext {
	readonly builders: Readonly<Record<string, StatementBuilder>>;
	/** The parse settings of the text, which a builder needs to read a part of the text again, such as the rows of VALUES. */
	readonly options: ClickhouseOptions;
	/** Builds a `query_body` or a `non_query_statement`, for a statement inside another one, such as EXPLAIN. */
	readonly buildBody: (ctx: BuildContext, node: CstNodes['query_body' | 'non_query_statement']) => Statement;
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
export function partsOf<N extends CstNode>(node: N): PartOf<N>[] {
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
	return parts as PartOf<N>[];
}

/** The parts of the node that are nodes of the kind. */
export function nodePartsOf<N extends CstNode, Kind extends PartKind<N>>(node: N, kind: Kind): PartNodeOf<N, Kind>[] {
	return partsOf(node).filter((part) => part.type === 'node' && part.kind === kind) as CstElement[] as PartNodeOf<
		N,
		Kind
	>[];
}

/** The first part of the node that is a node of the kind, or null. */
export function findNode<N extends CstNode, Kind extends PartKind<N>>(node: N, kind: Kind): PartNodeOf<N, Kind> | null {
	return nodePartsOf(node, kind)[0] ?? null;
}

/** The first part of the node that is a node of the kind. Throws when there is none. */
export function nodeOf<N extends CstNode, Kind extends PartKind<N>>(node: N, kind: Kind): PartNodeOf<N, Kind> {
	const found = findNode(node, kind);
	if (found === null) throw unexpectedNode(node);
	return found;
}

/** The parts of the node that are tokens. */
export function tokenPartsOf<N extends CstNode>(node: N): Extract<PartOf<N>, CstToken>[] {
	return partsOf(node).filter((part): part is Extract<PartOf<N>, CstToken> => part.type === 'token');
}

/** True when a part of the node is a token of one of the kinds. */
export function hasPart<N extends CstNode>(node: N, ...kinds: PartTokenKind<N>[]): boolean {
	return tokenPartsOf(node).some((token) => (kinds as string[]).includes(token.kind));
}

/** The first part of the node that is a token of the kind, or null. */
export function findToken<N extends CstNode>(node: N, kind: PartTokenKind<N>): CstToken | null {
	return tokenPartsOf(node).find((part) => part.kind === kind) ?? null;
}

/** The first part of the node that is a token of the kind. Throws when there is none. */
export function tokenOf<N extends CstNode>(node: N, kind: PartTokenKind<N>): CstToken {
	const token = findToken(node, kind);
	if (token === null) throw unexpectedNode(node);
	return token;
}

/** The part after the first token of the kind, or undefined. */
export function partAfter<N extends CstNode>(node: N, kind: PartTokenKind<N>): PartOf<N> | undefined {
	const parts = partsOf(node);
	const index = parts.findIndex((part) => part.type === 'token' && part.kind === kind);
	return index < 0 ? undefined : parts[index + 1];
}

/** The part after the first token of the kind when it is a node, of the node kind if one is given, or null. */
export function nodeAfter<N extends CstNode, Kind extends PartKind<N> = PartKind<N>>(
	node: N,
	kind: PartTokenKind<N>,
	nodeKind?: Kind,
): PartNodeOf<N, Kind> | null {
	const part = partAfter(node, kind);
	return part !== undefined && part.type === 'node' && (nodeKind === undefined || part.kind === nodeKind)
		? (part as CstElement as PartNodeOf<N, Kind>)
		: null;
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
export function isNodePart<E extends CstElement, K extends E['kind']>(
	part: E | undefined,
	kind?: K,
): part is ElementOfKind<E, 'node', K> {
	return part !== undefined && part.type === 'node' && (kind === undefined || part.kind === kind);
}

/** True for a part that is a token of one of the kinds. */
export function isTokenPart<E extends CstElement, K extends E['kind']>(
	part: E | undefined,
	...kinds: K[]
): part is ElementOfKind<E, 'token', K> {
	return part !== undefined && part.type === 'token' && (kinds as readonly string[]).includes(part.kind);
}

/** The kinds of the tokens among the parts of the node, such as `['DROP', 'COLUMN']`. */
export function wordsOf(node: CstNode): string[] {
	return tokenPartsOf(node).map((token) => token.kind);
}

/** The items of a list rule, without the separators: the nodes of the kind among the parts. */
export function itemsOf<N extends CstNode, Kind extends PartKind<N> | N['kind']>(
	node: N | null,
	kind: Kind,
): (PartNodeOf<N, Kind> | Extract<N, { readonly kind: Kind }>)[] {
	if (node === null) return [];
	if (node.kind === kind) return [node as Extract<N, { readonly kind: Kind }>];
	return nodePartsOf<N, PartKind<N>>(node, kind) as PartNodeOf<N, Kind>[];
}

/**
 * The children of a rule that repeats itself on the left, such as `tables` or `column_name`, as one list from left to
 * right. The CST holds such a chain as one flat node or as nodes nested on the left, and the walk opens them in a loop.
 */
export function chainOf<N extends CstNode>(node: N): N['children'][number][] {
	const levels: CstNode[] = [];
	let current: CstNode = node;
	for (;;) {
		levels.push(current);
		const first = current.children[0];
		if (first === undefined || first.type !== 'node' || first.kind !== node.kind) break;
		current = first;
	}
	const result: CstElement[] = [];
	for (let index = levels.length - 1; index >= 0; index--) {
		result.push(...levels[index].children.slice(index === levels.length - 1 ? 0 : 1));
	}
	return result;
}

/** The descendants of the kind, without a walk into a node of the kind. */
export function descendantsOf<Kind extends keyof CstNodes>(node: CstNode, kind: Kind): CstNodes[Kind][] {
	const found: CstNode[] = [];
	const pending: CstElement[] = [...node.children].reverse();
	while (pending.length > 0) {
		const current = pending.pop() as CstElement;
		if (current.type !== 'node') continue;
		if (current.kind === kind) found.push(current);
		else for (let index = current.children.length - 1; index >= 0; index--) pending.push(current.children[index]);
	}
	return found as unknown as CstNodes[Kind][];
}
