import type { Dialect } from '../../../../shared/parser/dialect.ts';
import { createChecks, queryChecks } from '../checks.ts';
import { tokenize } from '../lexer.ts';
import { splitStatements } from '../split.ts';
import { filterWithReadEnd, describeSyntaxError } from '../syntax.ts';
import { tables } from './generated/tables.ts';

/**
 * The Postgres dialect with only the statement kinds SelectStmt, ViewStmt and CreateMatViewStmt.
 * It has no recovery costs, so a statement with a syntax error keeps the first error and gets an error root.
 */
export const queryDialect: Dialect = {
	tables,
	tokenize,
	splitStatements,
	filterTokens: filterWithReadEnd,
	checks: createChecks(tables, queryChecks),
	syntaxError: describeSyntaxError,
};
