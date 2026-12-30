import type { CstNode } from '../../../../shared/parser/types.ts';
import type { BuildContext } from '../ast/cst.ts';

declare const definitionBrand: unique symbol;

/**
 * How `parseAst` makes one AST node or one part of a statement from a text: the rule where the parse starts, and the
 * function that builds the result from the CST node of that rule. `Result` is the type of the result. The values are the members of `ast`.
 */
export interface AstDefinition<Result, Parts = unknown> {
	/** The start token of the parse. The grammar has one for each rule where a parse can start. */
	readonly mode: string;
	readonly build: (ctx: BuildContext, node: CstNode) => Result;
	/** The only kind of the node, or of the nodes of a list, that the definition accepts, if its rule can give more kinds. A node of another kind is an error of the text. */
	readonly kind?: string;
	/** The definitions of the parts of the node, by the name of the field that holds the part. A definition with the name of a kind has the parts of that kind, also if it gives more kinds. It is empty for any other result that is a list, a value or a node of many kinds. */
	readonly parts: Parts;
	/** Only the type has this field. It stops a caller from writing a definition by hand. */
	readonly [definitionBrand]: true;
}

type FieldNameOf<Node> = Node extends unknown ? keyof Node : never;
type FieldValueOf<Node, Name> = Node extends unknown ? (Name extends keyof Node ? Node[Name] : never) : never;

/** Accepts only names of fields of the node, each with a definition whose result fits the field. For a union, a field of one member is sufficient. */
type PartDefinitions<Node, Parts> = {
	readonly [Name in keyof Parts]: Name extends FieldNameOf<Node> ? AstDefinition<FieldValueOf<Node, Name>>
		: never;
};

/** A builder of the node of one rule. `mode` names the rule, and the type does not check that the builder accepts the node of that rule. */
type NodeBuilder<Result> = (ctx: BuildContext, node: never) => Result;

export const defineAst = <Result, Parts extends PartDefinitions<Result, Parts> = {}>(
	mode: string,
	build: NodeBuilder<Result>,
	parts?: Parts,
): AstDefinition<Result, Parts> => ({ mode, build, parts: parts ?? {} }) as AstDefinition<Result, Parts>;

/** Defines one node kind of a rule that can give more kinds. */
export const defineAstOfKind = <
	Node extends { readonly kind: string },
	Kind extends Node['kind'],
	Parts extends PartDefinitions<Extract<Node, { readonly kind: Kind }>, Parts> = {},
>(
	mode: string,
	build: NodeBuilder<Node | null>,
	kind: Kind,
	parts?: Parts,
): AstDefinition<Extract<Node, { readonly kind: Kind }>, Parts> =>
	({ mode, build, kind, parts: parts ?? {} }) as unknown as AstDefinition<
		Extract<Node, { readonly kind: Kind }>,
		Parts
	>;

/** Defines a list of nodes of one kind, of a rule whose list can hold more kinds. */
export const defineListOfKind = <Node extends { readonly kind: string }, Kind extends Node['kind']>(
	mode: string,
	build: NodeBuilder<readonly Node[]>,
	kind: Kind,
): AstDefinition<readonly Extract<Node, { readonly kind: Kind }>[], {}> =>
	({ mode, build, kind, parts: {} }) as unknown as AstDefinition<readonly Extract<Node, { readonly kind: Kind }>[], {}>;

/** Defines a node of a rule that can have no text. The result for no text is null. */
export const defineOptionalAst = <Result, Parts extends PartDefinitions<Result, Parts> = {}>(
	mode: string,
	build: NodeBuilder<Result>,
	parts?: Parts,
): AstDefinition<Result | null, Parts> =>
	({
		mode,
		build: (ctx, node) => (node.children.length === 0 ? null : build(ctx, node as never)),
		parts: parts ?? {},
	}) as AstDefinition<Result | null, Parts>;
