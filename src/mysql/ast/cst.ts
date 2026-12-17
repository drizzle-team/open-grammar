import type { CstElement, CstNode, CstToken } from '../../core/types.ts';
import { createNode, createNodeAt, unexpectedNode, type SourceContext } from '../../shared/ast/cst.ts';
import type { LexicalMode } from '../lexer.ts';
import type { AstNode } from './types/nodes.ts';
import type { Statement } from './types/statement.ts';

type NodeOfKind<K extends AstNode['kind']> = Extract<AstNode, { readonly kind: K }>;

type FieldsOf<K extends AstNode['kind']> = Omit<NodeOfKind<K>, 'start' | 'end' | 'cst'> & { readonly kind: K };

/** Creates the MySQL node of the kind of the fields, with the offsets of the CST element. */
export function createNodeOf<K extends AstNode['kind']>(cst: CstElement, fields: FieldsOf<K>): NodeOfKind<K> {
	return createNode<NodeOfKind<K>>(cst, fields);
}

/** Creates the MySQL node of the kind of the fields, with explicit offsets. */
export function createNodeOfAt<K extends AstNode['kind']>(cst: CstElement, start: number, end: number, fields: FieldsOf<K>): NodeOfKind<K> {
	return createNodeAt<NodeOfKind<K>>(cst, start, end, fields);
}

/** Builds the AST of one statement from the child of its `statement` node. */
export type StatementBuilder = (ctx: BuildContext, node: CstNode) => Statement;

/** The builders of the statement kinds, keyed by the rule name of the statement, such as `select_statement`. */
export type BuildersByKind = Readonly<Record<string, StatementBuilder>>;

/** The data that every MySQL builder needs. */
export interface BuildContext extends SourceContext {
	readonly builders: BuildersByKind;
	/** The sql_mode and the version of the text. NO_BACKSLASH_ESCAPES changes the value of a string, and REAL_AS_FLOAT a type. */
	readonly mode: LexicalMode;
	/** The number of each `?` of the statement, keyed by the start of its token. */
	readonly parameters: ReadonlyMap<number, number>;
	/**
	 * The parameters and the local variables that a program body sees at the node, in lower case, because their names
	 * ignore the case. Empty outside a body.
	 */
	readonly localNames: ReadonlySet<string>;
	/** True in the body of a trigger, where `NEW.a` and `OLD.a` name the columns of the row. */
	readonly isTriggerBody: boolean;
}

/**
 * True for a rule that the rule format makes for an optional part or a list of the rule `base`, such as
 * `table_ref_optional_alias_clause` or `target_list_target_el_list`. A rule of the grammar, such as `expression_list`
 * below `expression`, has no part between the name of the base and `_list`.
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
export function nodesOf(node: CstNode, kind: string): CstNode[] {
	return partsOf(node).filter((part): part is CstNode => part.type === 'node' && part.kind === kind);
}

/** The first part of the node that is a node of the kind, or null. */
export function findNode(node: CstNode, kind: string): CstNode | null {
	return nodesOf(node, kind)[0] ?? null;
}

/** The first part of the node that is a node of the kind. Throws when there is none. */
export function nodeOf(node: CstNode, kind: string): CstNode {
	const found = findNode(node, kind);
	if (found === null) throw unexpectedNode(node);
	return found;
}

/** The parts of the node that are tokens. */
export function tokensOf(node: CstNode): CstToken[] {
	return partsOf(node).filter((part): part is CstToken => part.type === 'token');
}

/** True when a part of the node is a token of one of the kinds. */
export function hasPart(node: CstNode, ...kinds: string[]): boolean {
	return tokensOf(node).some((token) => kinds.includes(token.kind));
}

/** The first part of the node that is a token of the kind. Throws when there is none. */
export function tokenOf(node: CstNode, kind: string): CstToken {
	const token = tokensOf(node).find((part) => part.kind === kind);
	if (token === undefined) throw unexpectedNode(node);
	return token;
}

/** The single token of a rule of one token, such as `identifier`, through the nodes of one child. */
export function onlyToken(element: CstElement): CstToken {
	let current = element;
	while (current.type === 'node') {
		if (current.children.length !== 1) throw unexpectedNode(current);
		current = current.children[0];
	}
	return current;
}

/** All tokens below the element in the written order. */
export function allTokens(element: CstElement): CstToken[] {
	const tokens: CstToken[] = [];
	const pending: CstElement[] = [element];
	while (pending.length > 0) {
		const current = pending.pop() as CstElement;
		if (current.type === 'token') {
			tokens.push(current);
			continue;
		}
		for (let index = current.children.length - 1; index >= 0; index--) pending.push(current.children[index]);
	}
	return tokens;
}

/** The text of a token. */
export function textOf(ctx: SourceContext, token: CstToken): string {
	return ctx.source.slice(token.start, token.end);
}

/** The end of the last part that holds a token, or the start of the node. An empty node has the offset of the next token. */
export function endOfParts(node: CstNode, parts: readonly CstElement[]): number {
	for (let index = parts.length - 1; index >= 0; index--) {
		const part = parts[index];
		if (part.type === 'token' || part.children.length > 0) return part.end;
	}
	return node.start;
}

/** True for a part that is a node of the kind. */
export function isNodePart<K extends string>(part: CstElement | undefined, kind: K): part is CstNode & { readonly kind: K } {
	return part !== undefined && part.type === 'node' && part.kind === kind;
}

/** True for a part that is a token of one of the kinds. */
export function isTokenPart<K extends string>(part: CstElement | undefined, ...kinds: K[]): part is CstToken & { readonly kind: K } {
	return part !== undefined && part.type === 'token' && (kinds as readonly string[]).includes(part.kind);
}

/** The kinds of the tokens among the parts of the node, such as `['SHOW', 'FULL']`. */
export function wordsOf(node: CstNode): string[] {
	return tokensOf(node).map((token) => token.kind);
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
