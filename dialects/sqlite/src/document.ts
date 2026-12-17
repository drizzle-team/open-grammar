import type { DocumentDialect } from '../../../shared/dialect.ts';
import { createSqlDocument, type DocumentOptions, type EditorDialect, type SqlDocument as SharedSqlDocument } from '../../../shared/sql-document.ts';
import { buildAst } from './ast/index.ts';
import { completionRules } from './completion/marks.ts';
import type { Statement } from './ast/types/statement.ts';
import { sqliteDialect } from './dialect.ts';
import { documentDialectOf } from './document-dialect.ts';
import { keywordTokens } from './keywords.ts';
import { nameRules, problemRules } from './name-rules.ts';
import { sqliteGrammar } from './parse.ts';
import { summaryWords } from './summary.ts';

export type { DocumentOptions } from '../../../shared/sql-document.ts';

/** One SQLite SQL text with all results about it. */
export interface SqlDocument extends SharedSqlDocument<Statement> {}

const sqliteDocumentDialect: DocumentDialect<Statement> = documentDialectOf(sqliteDialect, keywordTokens, buildAst, summaryWords);

/** Creates a document for a SQLite SQL text. */
export function createDocument(source: string, options: DocumentOptions = {}): SqlDocument {
	return createSqlDocument(sqliteDocumentDialect, sqliteGrammar, source, options);
}

/** What the editor extension of `pg-parser/codemirror` needs of SQLite. */
export const sqliteEditorDialect: EditorDialect = { createDocument, nameQuotes: completionRules.nameQuotes, lineComment: '--', defaultSearchPath: nameRules.defaultSearchPath, relationHint: problemRules.messages.relationHint };
