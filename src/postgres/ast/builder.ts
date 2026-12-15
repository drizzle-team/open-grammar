import { rightSideOfRule, type Tables } from '../../core/tables.ts';
import type { CstNode, ParsedStatement } from '../../core/types.ts';
import { nodeAt } from '../cst-helpers.ts';
import { type BuildContext, childOf, findChild } from './cst.ts';
import { AstBuildError, AstNotImplementedError } from './errors.ts';
import type { Statement } from './types/statement.ts';

/** Builds the AST of one statement from its CST node, for example a `SelectStmt` node. */
export type StatementBuilder = (ctx: BuildContext, node: CstNode) => Statement;

/** The builders of the statement kinds, keyed by a child kind of `stmt`, such as `CreateStmt`, or by `TransactionStmtLegacy`. */
export type BuildersByKind = Readonly<Record<string, StatementBuilder>>;

/** Builds a statement node with the builder of its kind. Throws `AstNotImplementedError` if there is none. */
export function buildStatementNode(ctx: BuildContext, node: CstNode): Statement {
	const builder = Object.hasOwn(ctx.builders, node.kind) ? ctx.builders[node.kind] : undefined;
	if (builder === undefined) throw new AstNotImplementedError(node.kind);
	return builder(ctx, node);
}

/** The right side of each production of the tables, with one space between the symbols. Index 0 is unused. */
export function readProductionTexts(tables: Tables): string[] {
	return Array.from({ length: tables.ruleCount + 1 }, (_, production) => Array.from(rightSideOfRule(tables, production), (symbol) => tables.symbolNames[symbol]).join(' '));
}

/** The AST build for the CSTs of one set of tables. */
export interface AstBuilder {
	/**
	 * Builds the AST of one statement of a parse result.
	 * Throws `AstBuildError` if the statement has errors, a repair or no content,
	 * and `AstNotImplementedError` if no builder covers its statement kind.
	 */
	build(source: string, statement: ParsedStatement): Statement;
	/** True if a builder covers the statement kind. */
	hasBuilder(cstKind: string): boolean;
}

/** The AST build for the CSTs of the tables, with the builders of the given statement kinds. */
export function createAstBuilder(tables: Tables, builders: BuildersByKind): AstBuilder {
	const productionTexts = readProductionTexts(tables);
	return {
		build(source, statement) {
			if (statement.errors.length > 0) throw new AstBuildError('The statement has parse errors, so it has no AST.');
			if (statement.hasRepair) throw new AstBuildError('The parser repaired the statement, so it has no AST.');
			const statementList = childOf(statement.cst, 'stmtmulti');
			const topLevel = childOf(statementList, 'toplevel_stmt');
			const statementRule = findChild(topLevel, 'stmt');
			const node = statementRule === null ? nodeAt(topLevel, 0) : statementRule.children.length === 0 ? null : nodeAt(statementRule, 0);
			if (node === null) throw new AstBuildError('The statement is empty, so it has no AST.');
			return buildStatementNode({ source, productionTexts, builders }, node);
		},
		hasBuilder(cstKind) {
			return Object.hasOwn(builders, cstKind);
		},
	};
}
