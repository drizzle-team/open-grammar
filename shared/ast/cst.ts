import { rightSideOfRule, type Tables } from '../parser/tables.ts';
import type { CstElement, CstNode, CstToken, ParsedStatement } from '../parser/types.ts';
import { AstBuildError, AstNotImplementedError } from './errors.ts';
import type { NodeBase } from './node.ts';
import type {
	ChildKind,
	ChildOf,
	ChildTokenKind,
	FilledChildOf,
	MatchedProduction,
	NodeOfProduction,
	ProductionText,
} from './typed-cst.ts';

/** Builds the AST of one statement of the type `S` from its CST node. */
export type StatementBuilder<S> = (ctx: BuildContext<S>, node: CstNode) => S;

/** The builders of the statement kinds, keyed by a name that the dialect gives each kind. */
export type BuildersByKind<S> = Readonly<Record<string, StatementBuilder<S>>>;

/** The source text and the production texts, which the CST helpers read. */
export interface SourceContext {
	readonly source: string;
	/** The right side of each production of the tables that built the CST, as `readProductionTexts` gives it. */
	readonly productionTexts: readonly string[];
}

/** The data that every builder of a dialect with the statement type `S` needs. */
export interface BuildContext<S> extends SourceContext {
	/** The builders of the statement kinds, for a statement that holds another statement. */
	readonly builders: BuildersByKind<S>;
}

/** The first token of the element, also a token that the recovery inserted. */
export function firstToken(element: CstElement): CstToken | undefined {
	if (element.type === 'token') return element;
	for (const child of element.children) {
		const token = firstToken(child);
		if (token !== undefined) return token;
	}
	return undefined;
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

/** The right side of each production of the tables, with one space between the symbols. Index 0 is unused. */
export function readProductionTexts(tables: Tables): string[] {
	return Array.from(
		{ length: tables.ruleCount + 1 },
		(_, production) =>
			Array.from(rightSideOfRule(tables, production), (symbol) => tables.symbolNames[symbol]).join(' '),
	);
}

/** Throws `AstBuildError` if the statement has errors or a repair, because then it has no AST. */
export function assertBuildable(statement: ParsedStatement): void {
	if (statement.errors.length > 0) throw new AstBuildError('The statement has parse errors, so it has no AST.');
	if (statement.hasRepair) throw new AstBuildError('The parser repaired the statement, so it has no AST.');
}

/** Builds a statement node with the builder of its kind. Throws `AstNotImplementedError` if there is none. */
export function buildStatementWith<
	C extends { readonly builders: Readonly<Record<string, (ctx: C, node: CstNode) => S>> },
	S,
>(ctx: C, kind: string, node: CstNode): S {
	const builder = Object.hasOwn(ctx.builders, kind) ? ctx.builders[kind] : undefined;
	if (builder === undefined) throw new AstNotImplementedError(kind);
	return builder(ctx, node);
}

/**
 * The right side of the production of the node as the grammar writes it, with one space between
 * the symbols, for example "a_expr AND a_expr" or "" for an empty production.
 * A list node takes the production of its last item, so a builder reads the items of a list node with a list helper of its dialect.
 */
export function productionOf<N extends CstNode>(ctx: SourceContext, node: N): ProductionText<N> {
	return (ctx.productionTexts[node.production] ?? '') as ProductionText<N>;
}

/** True if the node has the production with the text. It narrows the node to that production, so a child of another production is a type error. */
export function isProduction<N extends CstNode, Text extends ProductionText<N>>(
	ctx: SourceContext,
	node: N,
	text: Text,
): node is NodeOfProduction<N, Text> {
	return productionOf(ctx, node) === text;
}

/** The node with its production text, for a `switch` over the text that narrows the node in each case. */
export function matchProduction<N extends CstNode>(ctx: SourceContext, node: N): MatchedProduction<N> {
	return { text: productionOf(ctx, node), matched: node } as unknown as MatchedProduction<N>;
}

/** The error for a CST shape that a builder does not expect. It is a bug in the builder. The shape lists the kinds of the children. */
export function unexpectedNode(node: CstElement): Error {
	const shape = node.type === 'node'
		? `${node.kind}: ${node.children.map((child) => child.kind).join(' ') || '<empty>'}`
		: `token ${node.kind}`;
	return new Error(`The AST builder does not expect the CST shape "${shape}".`);
}

/** The first child node of the given kind, or null. For a node of the generated CST types, the kind must be one that a child can have. */
export function findChild<N extends CstNode, Kind extends ChildKind<N>>(node: N, kind: Kind): ChildOf<N, Kind> | null {
	for (const child of node.children) {
		if (child.type === 'node' && child.kind === kind) return child as ChildOf<N, Kind>;
	}
	return null;
}

/** The first child node of the given kind. Throws if the node has none. */
export function childOf<N extends CstNode, Kind extends ChildKind<N>>(node: N, kind: Kind): ChildOf<N, Kind> {
	const child = findChild(node, kind);
	if (child === null) throw unexpectedNode(node);
	return child;
}

/** The first child node of the given kind that has children, or null. An empty optional rule counts as absent. */
export function findFilledChild<N extends CstNode, Kind extends ChildKind<N>>(
	node: N,
	kind: Kind,
): FilledChildOf<N, Kind> | null {
	const child: CstNode | null = findChild(node, kind);
	return child === null || child.children.length === 0 ? null : (child as FilledChildOf<N, Kind>);
}

/** The child at the index, which must be a token. */
export function tokenAt(node: CstNode, index: number): CstToken {
	const child = node.children[index];
	if (child === undefined || child.type !== 'token') throw unexpectedNode(node);
	return child;
}

/** True if the node has a direct child token of one of the kinds. List the lookahead kinds too, for example both NOT and NOT_LA. */
export function hasToken<N extends CstNode>(node: N, ...kinds: ChildTokenKind<N>[]): boolean {
	for (const child of node.children) {
		if (child.type === 'token' && (kinds as string[]).includes(child.kind)) return true;
	}
	return false;
}

/** The source text of the element without the trivia before its first token. */
export function sourceText(ctx: SourceContext, element: CstElement): string {
	return ctx.source.slice(element.start, element.end);
}

/**
 * Creates an AST node with the offsets of the CST element and a hidden `cst` link.
 * The link is not enumerable, so `JSON.stringify` and `assert.deepStrictEqual` skip it.
 */
export function createNode<T extends NodeBase>(cst: CstElement, fields: Omit<T, 'start' | 'end' | 'cst'>): T {
	return createNodeAt<T>(cst, cst.start, cst.end, fields);
}

/** Creates an AST node with explicit offsets, for a node that covers only part of its CST element. */
export function createNodeAt<T extends NodeBase>(
	cst: CstElement,
	start: number,
	end: number,
	fields: Omit<T, 'start' | 'end' | 'cst'>,
): T {
	const node = { ...fields, start, end } as unknown as T;
	Object.defineProperty(node, 'cst', { value: cst, enumerable: false, writable: false, configurable: false });
	return node;
}

/**
 * Creates a node that the SQL implies but does not write, for example the length 1 of `char`.
 * It has zero width at the end of the CST element that implies it.
 */
export function createImpliedNode<T extends NodeBase>(cst: CstElement, fields: Omit<T, 'start' | 'end' | 'cst'>): T {
	return createNodeAt<T>(cst, cst.end, cst.end, fields);
}
