import type { DocumentDialect } from '../../../shared/document/document-dialect.ts';
import {
	createSqlDocument,
	type DocumentOptions,
	type EditorDialect,
	type SqlDocument as SharedSqlDocument,
} from '../../../shared/document/sql-document.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/statement.ts';
import { completionRules } from './completion/marks.ts';
import { readStatementNames, scopeAt } from './completion/scope.ts';
import { sqliteDialect, sqliteGrammar } from './dialect.ts';
import { tables } from './generated/tables.ts';
import { highlightRulesOf } from './highlight.ts';
import { keywordTokens } from './keywords.ts';
import { tokenValue } from './lexer.ts';
import { nameDialectOf, nameRules, problemRules } from './names.ts';
import { summaryWords } from './summary.ts';
import { recoveryCostsOf } from './token-filter.ts';

export type { DocumentOptions } from '../../../shared/document/sql-document.ts';

/** One SQLite SQL text with all results about it. */
export interface SqlDocument extends SharedSqlDocument<Statement> {}

const sqliteDocumentDialect: DocumentDialect<Statement> = {
	...sqliteDialect,
	...nameDialectOf(tables, keywordTokens),
	recovery: recoveryCostsOf(keywordTokens),
	keywords: [...keywordTokens].map(([name, token]) => ({ name, token })),
	tokenValue,
	buildAst,
	scopeAt,
	readStatementNames,
	completion: completionRules,
	highlight: highlightRulesOf(tables),
	summary: summaryWords,
};

/** Creates a document for a SQLite SQL text. */
export function createDocument(source: string, options: DocumentOptions = {}): SqlDocument {
	return createSqlDocument(sqliteDocumentDialect, sqliteGrammar, source, options);
}

/** What the editor extension of `open-grammar/codemirror` needs of SQLite. */
export const sqliteEditorDialect: EditorDialect = {
	createDocument,
	nameQuotes: completionRules.nameQuotes,
	lineComment: '--',
	defaultSearchPath: nameRules.defaultSearchPath,
	relationHint: problemRules.messages.relationHint,
};
