import type { ParsedStatement } from '../../../../shared/parser/types.ts';
import { tables } from '../generated/tables.ts';
import { createAstBuilder } from './builder.ts';
import type { BuildersByKind } from './cst.ts';
import { queryBuilders } from './statements/queries.ts';
import { tableBuilders } from './statements/tables.ts';
import { utilityBuilders } from './statements/utility.ts';
import type { Statement } from './types/statement.ts';

export { AstBuildError, AstNotImplementedError } from '../../../../shared/ast/errors.ts';
export type * from './types/index.ts';

/** The builders of all statement families. */
export const sqliteBuilders: BuildersByKind = { ...queryBuilders, ...tableBuilders, ...utilityBuilders };

/** The AST build for the CSTs of the SQLite tables. */
export const sqliteAstBuilder = createAstBuilder(tables, sqliteBuilders);

/**
 * Builds the AST of one statement of a SQLite parse result.
 * Throws `AstBuildError` if the statement has errors, a repair or no content,
 * and `AstNotImplementedError` if no builder covers its statement kind.
 */
export function buildAst(source: string, statement: ParsedStatement): Statement {
	return sqliteAstBuilder.build(source, statement);
}
