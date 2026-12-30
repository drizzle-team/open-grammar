import type { AstBuilder } from '../../../../shared/ast/builder.ts';
import {
	assertBuildable,
	buildStatementWith,
	childOf,
	findChild,
	readProductionTexts,
	type StatementBuilder as SharedStatementBuilder,
} from '../../../../shared/ast/cst.ts';
import { AstBuildError } from '../../../../shared/ast/errors.ts';
import type { Tables } from '../../../../shared/parser/tables.ts';
import type { CstNode } from '../../../../shared/parser/types.ts';
import type { CstNodes } from '../generated/cst.ts';
import { type BuildContext, nodeAt } from './cst.ts';
import type { Statement } from './types/statement.ts';

export type { AstBuilder };

/** Builds the AST of one statement from its CST node, for example a `SelectStmt` node. */
export type StatementBuilder = SharedStatementBuilder<Statement>;

/** The builders of the statement kinds, keyed by a child kind of `stmt`, such as `CreateStmt`, or by `TransactionStmtLegacy`. */
export type BuildersByKind = {
	readonly [Kind in keyof CstNodes]?: (ctx: BuildContext, node: CstNodes[Kind]) => Statement;
};

/** Builds a statement node with the builder of its kind. Throws `AstNotImplementedError` if there is none. */
export function buildStatementNode(ctx: BuildContext, node: CstNode): Statement {
	return buildStatementWith<BuildContext, Statement>(ctx, node.kind, node);
}

/** The AST build for the CSTs of the tables, with the builders of the given statement kinds. */
export function createAstBuilder(tables: Tables, builders: BuildersByKind): AstBuilder<Statement> {
	const productionTexts = readProductionTexts(tables);
	return {
		build(source, statement) {
			assertBuildable(statement);
			const statementList = childOf(statement.cst, 'stmtmulti');
			const topLevel = childOf(statementList, 'toplevel_stmt');
			const statementRule = findChild(topLevel, 'stmt');
			const node = statementRule === null
				? nodeAt(topLevel, 0)
				: statementRule.children.length === 0
				? null
				: nodeAt(statementRule, 0);
			if (node === null) throw new AstBuildError('The statement is empty, so it has no AST.');
			return buildStatementNode({ source, productionTexts, builders: builders as BuildContext['builders'] }, node);
		},
		hasBuilder(cstKind) {
			return Object.hasOwn(builders, cstKind);
		},
	};
}
