import type { ParsedStatement } from '../../core/types.ts';
import { defaultVersion } from '../dialect.ts';
import { lexicalModeOf } from '../lexer.ts';
import { tables } from '../generated/tables.ts';
import { createAstBuilder } from './builder.ts';
import type { BuildersByKind } from './cst.ts';
import { administrationStatementBuilders } from './statements/administration.ts';
import { definitionStatementBuilders } from './statements/definitions.ts';
import { programStatementBuilders } from './statements/programs.ts';
import { queryBuilders } from './statements/queries.ts';
import { securityStatementBuilders } from './statements/security.ts';
import { sessionStatementBuilders } from './statements/sessions.ts';
import { tableBuilders } from './statements/tables.ts';
import type { Statement } from './types/statement.ts';

export { AstBuildError, AstNotImplementedError } from '../../shared/ast/errors.ts';
export type * from './types/index.ts';

/** The builders of the statement kinds of the AST. */
export const mysqlBuilders: BuildersByKind = {
	...queryBuilders,
	...tableBuilders,
	...definitionStatementBuilders,
	...programStatementBuilders,
	...securityStatementBuilders,
	...sessionStatementBuilders,
	...administrationStatementBuilders,
};

/** The AST build for the CSTs of the MySQL tables. */
export const mysqlAstBuilder = createAstBuilder(tables, mysqlBuilders);

/**
 * Builds the AST of one statement of a MySQL parse result, with the sql_mode and the version of the parse: NO_BACKSLASH_ESCAPES
 * changes the value of a string, and REAL_AS_FLOAT the type REAL. Throws `AstBuildError` if the statement has errors, a
 * repair or no content.
 */
export function buildAst(source: string, statement: ParsedStatement, options: { readonly sqlMode?: string; readonly version?: string } = {}): Statement {
	return mysqlAstBuilder.buildWith(source, statement, lexicalModeOf(options.sqlMode ?? '', options.version ?? defaultVersion));
}
