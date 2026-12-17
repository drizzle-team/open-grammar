import type { Dialect } from '../core/dialect.ts';
import type { LexToken } from '../core/types.ts';
import type { DocumentDialect } from '../shared/dialect.ts';
import { createSqlDocument, type DocumentOptions, type SqlDocument as SharedSqlDocument } from '../shared/sql-document.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/statement.ts';
import { completionRules } from './completion/marks.ts';
import { readStatementNames, scopeAt } from './completion/scope.ts';
import { sqliteDialect } from './dialect.ts';
import { highlightRulesOf } from './highlight.ts';
import { keywordTokens } from './keywords.ts';
import { dequote } from './lexer.ts';
import { sqliteNameDialect } from './name-rules.ts';
import { sqliteGrammar } from './parse.ts';
import { summaryWords } from './summary.ts';

export type { DocumentOptions } from '../shared/sql-document.ts';

/** One SQLite SQL text with all results about it. */
export interface SqlDocument extends SharedSqlDocument<Statement> {}

/** The value of a name or a string token, without quotes. A keyword keeps its spelling. */
function tokenValue(source: string, token: LexToken): string {
	return dequote(source.slice(token.start, token.end));
}

/**
 * The document dialect of a dialect that uses the lexer, the CST and the AST of SQLite, such as SQLite itself or a dialect
 * with a grammar change on it. `keywords` maps each keyword in lower case to its token, as `keywordTokens` does.
 */
export function documentDialectOf(dialect: Dialect, keywords: ReadonlyMap<string, string>): DocumentDialect<Statement> {
	const recovery = dialect.recovery;
	if (recovery === undefined) throw new TypeError('The dialect has no recovery costs, so a document cannot use it.');
	return {
		...dialect,
		...sqliteNameDialect,
		recovery,
		keywords: [...keywords].map(([name, token]) => ({ name, token })),
		tokenValue,
		buildAst,
		scopeAt,
		readStatementNames,
		completion: completionRules,
		highlight: highlightRulesOf(dialect.tables),
		summary: summaryWords,
	};
}

export const sqliteDocumentDialect: DocumentDialect<Statement> = documentDialectOf(sqliteDialect, keywordTokens);

/** Creates a document for a SQLite SQL text. */
export function createDocument(source: string, options: DocumentOptions = {}): SqlDocument {
	return createSqlDocument(sqliteDocumentDialect, sqliteGrammar, source, options);
}

