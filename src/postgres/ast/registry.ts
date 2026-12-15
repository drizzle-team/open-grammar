import type { CstNode } from '../../core/types.ts';
import type { BuildContext } from './cst.ts';
import { AstNotImplementedError } from './errors.ts';
import type { Statement } from './types/statement.ts';

/** Builds the AST of one statement from its CST node, for example a `SelectStmt` node. */
export type StatementBuilder = (ctx: BuildContext, node: CstNode) => Statement;

const builders = new Map<string, StatementBuilder>();

/** Registers the builder for a statement kind: a child kind of `stmt`, such as `CreateStmt`, or `TransactionStmtLegacy`. */
export function registerStatementBuilder(cstKind: string, builder: StatementBuilder): void {
	if (builders.has(cstKind)) throw new Error(`A builder for ${cstKind} is already registered.`);
	builders.set(cstKind, builder);
}

export function hasStatementBuilder(cstKind: string): boolean {
	return builders.has(cstKind);
}

/** Builds a statement node with the registered builder. Throws `AstNotImplementedError` if there is none. */
export function buildStatementNode(ctx: BuildContext, node: CstNode): Statement {
	const builder = builders.get(node.kind);
	if (builder === undefined) throw new AstNotImplementedError(node.kind);
	return builder(ctx, node);
}
