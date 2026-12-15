import type { ParsedStatement } from '../../core/types.ts';
import { nodeAt } from '../cst-helpers.ts';
import { childOf, findChild } from './cst.ts';
import { AstBuildError } from './errors.ts';
import { buildStatementNode } from './registry.ts';
import './statements/access.ts';
import './statements/queries.ts';
import './statements/routines.ts';
import './statements/tables.ts';
import './statements/utility.ts';
import type { Statement } from './types/statement.ts';

export { AstBuildError, AstNotImplementedError } from './errors.ts';
export { hasStatementBuilder } from './registry.ts';
export type * from './types/index.ts';

/**
 * Builds the AST of one statement of a parse result.
 * Throws `AstBuildError` if the statement has errors, a repair or no content,
 * and `AstNotImplementedError` if no builder covers its statement kind.
 */
export function buildAst(source: string, statement: ParsedStatement): Statement {
	if (statement.errors.length > 0) throw new AstBuildError('The statement has parse errors, so it has no AST.');
	if (statement.hasRepair) throw new AstBuildError('The parser repaired the statement, so it has no AST.');
	const statementList = childOf(statement.cst, 'stmtmulti');
	const topLevel = childOf(statementList, 'toplevel_stmt');
	const statementRule = findChild(topLevel, 'stmt');
	const node = statementRule === null ? nodeAt(topLevel, 0) : statementRule.children.length === 0 ? null : nodeAt(statementRule, 0);
	if (node === null) throw new AstBuildError('The statement is empty, so it has no AST.');
	return buildStatementNode({ source }, node);
}
