import type { CstElement, CstNode, CstToken } from '../parser/types.ts';

/** Only the type of a node has this field. It lets a builder compare the production text, because each set of tables has its own production numbers. */
declare const productionText: unique symbol;

/** A CST node that one production of a rule gives. The generated CST types of a dialect are unions of it. */
export interface CstProduction<Kind extends string, Production extends number, Text extends string, Children> {
	readonly type: 'node';
	readonly kind: Kind;
	/** The production number in the tables that the types belong to. Other tables of the same dialect have other numbers. */
	readonly production: Production;
	readonly start: number;
	readonly end: number;
	readonly children: Children;
	readonly [productionText]?: Text;
}

/** A CST token of one terminal. */
export interface CstTerminal<Kind extends string> extends CstToken {
	readonly kind: Kind;
}

// Each type below gives the untyped result for a plain `CstNode`, whose kind is any string.

/** The rule names of the child nodes that the node can have. */
export type ChildKind<N extends CstNode> = Extract<N['children'][number], { readonly type: 'node' }>['kind'];

/** The terminal names of the child tokens that the node can have. */
export type ChildTokenKind<N extends CstNode> = Extract<N['children'][number], { readonly type: 'token' }>['kind'];

/** The type of the child nodes with the rule name. */
export type ChildOf<N extends CstNode, Kind extends string> = string extends N['kind'] ? CstNode
	: Extract<N['children'][number], { readonly type: 'node'; readonly kind: Kind }>;

/** The type of the child nodes with the rule name, without the productions that have no symbols. */
export type FilledChildOf<N extends CstNode, Kind extends string> = string extends N['kind'] ? CstNode
	: Exclude<ChildOf<N, Kind>, { readonly children: readonly [] }>;

/** The type of the child node at the index. */
export type ChildAt<N extends CstNode, Index extends number> = string extends N['kind'] ? CstNode
	: Extract<N['children'][Index], { readonly type: 'node' }>;

/** The kinds of the rules that the rule format makes for the optional parts and the lists of the rule `Base`. */
type HelperKind<Base extends string> = `${Base}_optional_${string}` | `${Base}_${string}_list`;

// A list helper can hold itself. Its own parts are the parts of the other children, so the type leaves the nested node out.
type OpenedPart<Element, Base extends string> = Element extends CstNode & { readonly kind: HelperKind<Base> }
	? OpenedPart<Exclude<Element['children'][number], { readonly kind: Element['kind'] }>, Base>
	: Element;

/** The children of the node with its helper rules opened, as `partsOf` of a dialect gives them. */
export type PartOf<N extends CstNode> = string extends N['kind'] ? CstElement
	: N extends unknown ? OpenedPart<N['children'][number], N['kind']>
	: never;

/** The rule names of the parts that the node can have. */
export type PartKind<N extends CstNode> = Extract<PartOf<N>, { readonly type: 'node' }>['kind'];

/** The terminal names of the parts that the node can have. */
export type PartTokenKind<N extends CstNode> = Extract<PartOf<N>, { readonly type: 'token' }>['kind'];

/** The type of the parts with the rule name. */
export type PartNodeOf<N extends CstNode, Kind extends string> = string extends N['kind'] ? CstNode
	: Extract<PartOf<N>, { readonly type: 'node'; readonly kind: Kind }>;

/** The members of the element type with the rule name or the terminal name. An untyped element gets the name only. */
export type ElementOfKind<E extends CstElement, Type extends CstElement['type'], Kind extends string> = string extends
	E['kind'] ? E & { readonly type: Type; readonly kind: Kind }
	: Extract<E, { readonly type: Type; readonly kind: Kind }>;

/** The texts of the productions that the node can have, as `productionOf` gives them. */
export type ProductionText<N extends CstNode> = string extends N['kind'] ? string
	: N extends { readonly [productionText]?: infer Text } ? Text & string
	: never;

/** The members of the node type with one of the production texts. */
export type NodeOfProduction<N extends CstNode, Text extends string> = string extends N['kind'] ? N
	: Extract<N, { readonly [productionText]?: Text }>;

/** A node with its production text, as one union member for each production. A comparison of `text` narrows `matched`, also after the object is destructured. */
export type MatchedProduction<N extends CstNode> = N extends unknown
	? { readonly text: ProductionText<N>; readonly matched: N }
	: never;

/**
 * A function for each rule name of `Results`, which maps the name to the result of its function. `Nodes` maps each rule name of
 * the dialect to its node type. A function transforms a child with `transform`, which accepts only a node that has a function.
 */
export type CstTransformFunctions<Nodes, Results> = {
	readonly [Kind in keyof Results & keyof Nodes]: (
		node: Nodes[Kind],
		transform: CstTransform<Results>,
	) => Results[Kind];
};

/** Gives the result of the function for the rule of the node. */
export type CstTransform<Results> = <Kind extends keyof Results & string>(
	node: CstNode & { readonly kind: Kind },
) => Results[Kind];

/**
 * Makes a function that maps a CST node to the result of the function for its rule. A function decides which children it transforms.
 * The transform is recursive, so the call stack limits the depth of the tree that the functions can visit.
 */
export function createCstTransform<Nodes, Results>(
	functions: CstTransformFunctions<Nodes, Results>,
): CstTransform<Results> {
	const byKind = functions as unknown as Readonly<
		Record<string, (node: CstElement, transform: CstTransform<Results>) => never>
	>;
	const transform: CstTransform<Results> = (node) => {
		if (!Object.hasOwn(byKind, node.kind)) {
			throw new Error(`The CST transform has no function for the rule ${node.kind}.`);
		}
		return byKind[node.kind](node, transform);
	};
	return transform;
}
