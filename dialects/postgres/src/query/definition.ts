import type { CstNode } from '../../../../shared/parser/types.ts';
import type { BuildContext } from '../ast/cst.ts';

declare const definitionBrand: unique symbol;

/**
 * How `parseAst` makes one AST node or one part of a statement from a text: the rule where the parse starts, and the
 * function that builds the result from the CST node of that rule. `Result` is the type of the result. The values are the members of `ast`.
 */
export interface AstDefinition<Result, Fields = unknown> {
	/** The start token of the parse. The grammar has one for each rule where a parse can start. */
	readonly mode: string;
	readonly build: (ctx: BuildContext, node: CstNode) => Result;
	/** The only node kind that the definition accepts, if its rule can give more kinds. A node of another kind is an error of the text. */
	readonly kind?: string;
	/** The definitions of the fields of the node, by field name. A definition with the name of a kind has the fields of that kind, also if it gives more kinds. It is empty for any other result that is a list, a value or a node of many kinds. */
	readonly fields: Fields;
	/** Only the type has this field. It stops a caller from writing a definition by hand. */
	readonly [definitionBrand]: true;
}

type FieldNameOf<Node> = Node extends unknown ? keyof Node : never;
type FieldValueOf<Node, Name> = Node extends unknown ? (Name extends keyof Node ? Node[Name] : never) : never;

/** Accepts only names of fields of the node, each with a definition whose result fits the field. For a union, a field of one member is sufficient. */
type FieldDefinitions<Node, Fields> = { readonly [Name in keyof Fields]: Name extends FieldNameOf<Node> ? AstDefinition<FieldValueOf<Node, Name>> : never };

/** A builder of the node of one rule. `mode` names the rule, and the type does not check that the builder accepts the node of that rule. */
type NodeBuilder<Result> = (ctx: BuildContext, node: never) => Result;

export const defineAst = <Result, Fields extends FieldDefinitions<Result, Fields> = {}>(mode: string, build: NodeBuilder<Result>, fields?: Fields): AstDefinition<Result, Fields> =>
	({ mode, build, fields: fields ?? {} }) as AstDefinition<Result, Fields>;

/** Defines one node kind of a rule that can give more kinds. */
export const defineAstOfKind = <Node extends { readonly kind: string }, Kind extends Node['kind'], Fields extends FieldDefinitions<Extract<Node, { readonly kind: Kind }>, Fields> = {}>(
	mode: string,
	build: NodeBuilder<Node | null>,
	kind: Kind,
	fields?: Fields,
): AstDefinition<Extract<Node, { readonly kind: Kind }>, Fields> => ({ mode, build, kind, fields: fields ?? {} }) as unknown as AstDefinition<Extract<Node, { readonly kind: Kind }>, Fields>;

/** Defines a node of a rule that can have no text. The result for no text is null. */
export const defineOptionalAst = <Result, Fields extends FieldDefinitions<Result, Fields> = {}>(mode: string, build: NodeBuilder<Result>, fields?: Fields): AstDefinition<Result | null, Fields> =>
	({ mode, build: (ctx, node) => (node.children.length === 0 ? null : build(ctx, node as never)), fields: fields ?? {} }) as AstDefinition<Result | null, Fields>;
