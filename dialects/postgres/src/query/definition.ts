import type { CstNode } from '../../../../shared/parser/types.ts';
import type { BuildContext } from '../ast/cst.ts';

declare const definitionBrand: unique symbol;

/**
 * How `parseAst` makes one AST node or one part of a statement from a text: the rule where the parse starts, and the
 * function that builds the result from the CST node of that rule. `Result` is the type of the result. The values are the members of `ast`.
 */
export interface AstDefinition<Result> {
	/** The start token of the parse. The grammar has one for each rule where a parse can start. */
	readonly mode: string;
	readonly build: (ctx: BuildContext, node: CstNode) => Result;
	/** Only the type has this field. It stops a caller from writing a definition by hand. */
	readonly [definitionBrand]: true;
}

export const defineAst = <Result>(mode: string, build: AstDefinition<Result>['build']): AstDefinition<Result> => ({ mode, build }) as AstDefinition<Result>;

/** A build function for a rule that can have no text, which gives null. */
export const buildFilled =
	<Result>(build: AstDefinition<Result>['build']): AstDefinition<Result | null>['build'] =>
	(ctx, node) =>
		node.children.length === 0 ? null : build(ctx, node);
