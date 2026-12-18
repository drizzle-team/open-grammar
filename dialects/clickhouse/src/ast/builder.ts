import type { CstNode, ParsedStatement } from '../../../../shared/parser/types.ts';
import { assertBuildable, buildStatementWith, findChild } from '../../../../shared/ast/cst.ts';
import { AstBuildError } from '../../../../shared/ast/errors.ts';
import { chainOf, createNodeOf, type BuildContext } from './cst.ts';
import { withOutput } from './build/queries.ts';
import type { Statement } from './types/statement.ts';

/**
 * The statement of a `query_body` or a `non_query_statement`, by the rule of its child. The brackets `()` are no
 * statement: the server reads nothing there.
 */
export function buildBody(ctx: BuildContext, node: CstNode): Statement {
	const child = node.children[0];
	if (child.type !== 'node') throw new AstBuildError('The brackets hold no statement, so they have no AST.');
	return buildStatementWith<BuildContext, Statement>(ctx, child.kind, child);
}

/** A `statement`: a statement with output, with INTO OUTFILE, FORMAT and SETTINGS after it, or another statement. */
function buildStatementNode(ctx: BuildContext, node: CstNode): Statement {
	const child = node.children[0] as CstNode;
	if (child.kind === 'query_statement') return withOutput(ctx, child, buildBody(ctx, child.children[0] as CstNode));
	return buildBody(ctx, child);
}

/** The statements of PARALLEL WITH. The CST holds them as one flat node. */
function buildParallel(ctx: BuildContext, node: CstNode): Statement {
	const statements = chainOf(node)
		.filter((child): child is CstNode => child.type === 'node')
		.map((child) => buildStatementNode(ctx, child));
	if (statements.length === 1) return statements[0];
	return createNodeOf(node, { kind: 'parallel', statements });
}

/** The AST of a parsed statement. */
export function buildParsedStatement(ctx: BuildContext, statement: ParsedStatement): Statement {
	assertBuildable(statement);
	const parallel = findChild(statement.cst, 'parallel_statements');
	if (parallel === null) throw new AstBuildError('The statement is empty, so it has no AST.');
	return buildParallel(ctx, parallel);
}
