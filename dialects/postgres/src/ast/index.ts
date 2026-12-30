import type { ParsedStatement } from '../../../../shared/parser/types.ts';
import { tables } from '../generated/tables.ts';
import { type AstBuilder, type BuildersByKind, createAstBuilder } from './builder.ts';
import { accessBuilders } from './statements/access.ts';
import { queryBuilders } from './statements/queries.ts';
import { routineBuilders } from './statements/routines.ts';
import { tableBuilders } from './statements/tables.ts';
import { utilityBuilders } from './statements/utility.ts';
import type { Statement } from './types/statement.ts';

export { AstBuildError, AstNotImplementedError } from '../../../../shared/ast/errors.ts';
export { type AstBuilder, type BuildersByKind, createAstBuilder, type StatementBuilder } from './builder.ts';
export type * from './types/index.ts';

/** The builders of all statement families. */
export const postgresBuilders: BuildersByKind = {
	...accessBuilders,
	...queryBuilders,
	...routineBuilders,
	...tableBuilders,
	...utilityBuilders,
};

/** The AST build for the CSTs of the Postgres tables. */
export const postgresAstBuilder: AstBuilder<Statement> = createAstBuilder(tables, postgresBuilders);

/**
 * Builds the AST of one statement of a Postgres parse result.
 * Throws `AstBuildError` if the statement has errors, a repair or no content,
 * and `AstNotImplementedError` if no builder covers its statement kind.
 */
export function buildAst(source: string, statement: ParsedStatement): Statement {
	return postgresAstBuilder.build(source, statement);
}

export function hasStatementBuilder(cstKind: string): boolean {
	return postgresAstBuilder.hasBuilder(cstKind);
}
