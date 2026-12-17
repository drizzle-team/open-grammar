import type { DocumentDialect } from '../../../shared/dialect.ts';
import { createSqlDocument, type DocumentOptions, type EditorDialect, type SqlDocument as SharedSqlDocument } from '../../../shared/sql-document.ts';
import type { SummaryWords } from '../../../shared/summary.ts';
import { completionRules } from '../../sqlite/src/completion/marks.ts';
import { documentDialectOf } from '../../sqlite/src/document-dialect.ts';
import { nameRules, problemRules } from '../../sqlite/src/name-rules.ts';
import { summaryWords } from '../../sqlite/src/summary.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/nodes.ts';
import { libsqlDialect } from './dialect.ts';
import { libsqlKeywordTokens } from './keywords.ts';
import { libsqlGrammar } from './parse.ts';

export type { DocumentOptions } from '../../../shared/sql-document.ts';

const libsqlSummaryWords: SummaryWords = { ...summaryWords, objectWords: new Set([...summaryWords.objectWords, 'FUNCTION']) };

/** One libSQL SQL text with all results about it. */
export interface SqlDocument extends SharedSqlDocument<Statement> {}

const libsqlDocumentDialect: DocumentDialect<Statement> = documentDialectOf(libsqlDialect, libsqlKeywordTokens, buildAst, libsqlSummaryWords);

/** Creates a document for a libSQL SQL text. */
export function createDocument(source: string, options: DocumentOptions = {}): SqlDocument {
	return createSqlDocument(libsqlDocumentDialect, libsqlGrammar, source, options);
}

/** What the editor extension of `pg-parser/codemirror` needs of libSQL. */
export const libsqlEditorDialect: EditorDialect = { createDocument, nameQuotes: completionRules.nameQuotes, lineComment: '--', defaultSearchPath: nameRules.defaultSearchPath, relationHint: problemRules.messages.relationHint };
