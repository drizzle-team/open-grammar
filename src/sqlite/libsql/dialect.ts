import type { CheckError, Dialect, GrammarCheck } from '../../core/dialect.ts';
import type { CstNode } from '../../core/types.ts';
import { sqliteChecks } from '../checks.ts';
import { createSqliteDialect } from '../create-dialect.ts';
import { tables } from './generated/tables.ts';
import { libsqlKeywordTokens } from './keywords.ts';

/**
 * libSQL has `ALTER TABLE t ALTER COLUMN a TO ...` only with COLUMN. Its rule here also matches the form without COLUMN
 * (see grammar/changes/sqlite/libsql.ts), and this check rejects that form with the syntax error of libSQL.
 */
function checkAlterColumn(node: CstNode, source: string): CheckError | undefined {
	const [, , , , column, name] = node.children;
	if (column?.type !== 'node' || column.kind !== 'kwcolumn_opt' || column.children.length > 0 || name?.type !== 'node' || name.kind !== 'columnname') return undefined;
	let token = name.children[0];
	while (token.type === 'node') token = token.children[0];
	return { kind: 'check', message: `near "${source.slice(token.start, token.end)}": syntax error`, start: token.start, end: token.end };
}

const checkStatement: GrammarCheck = (node, source, context) => sqliteChecks.cmd(node, source, context) ?? checkAlterColumn(node, source);

/** The checks of SQLite and the check of ALTER COLUMN. libSQL checks RANDOM ROWID as SQLite checks WITHOUT ROWID. */
export const libsqlChecks: Readonly<Record<string, GrammarCheck>> = { ...sqliteChecks, cmd: checkStatement };

/** The libSQL dialect: SQLite with the syntax and the keywords that libSQL adds. */
export const libsqlDialect: Dialect = createSqliteDialect(tables, libsqlKeywordTokens, libsqlChecks);
