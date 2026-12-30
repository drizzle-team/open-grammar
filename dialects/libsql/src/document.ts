import type { DocumentDialect } from '../../../shared/document/document-dialect.ts';
import {
	createSqlDocument,
	type DocumentOptions,
	type EditorDialect,
	type SqlDocument as SharedSqlDocument,
} from '../../../shared/document/sql-document.ts';
import type { SummaryWords } from '../../../shared/summary.ts';
import { completionRules } from '../../sqlite/src/completion/marks.ts';
import { readStatementNames, scopeAt } from '../../sqlite/src/completion/scope.ts';
import { highlightRulesOf } from '../../sqlite/src/highlight.ts';
import { tokenValue } from '../../sqlite/src/lexer.ts';
import { nameDialectOf, nameRules } from '../../sqlite/src/names.ts';
import { effectOf, summaryWords } from '../../sqlite/src/summary.ts';
import { recoveryCostsOf } from '../../sqlite/src/token-filter.ts';
import { buildAst } from './ast/index.ts';
import { childFields } from './ast/schema.ts';
import type { Statement } from './ast/types/nodes.ts';
import { libsqlDialect, libsqlGrammar } from './dialect.ts';
import { tables } from './generated/tables.ts';
import { libsqlKeywordTokens } from './keywords.ts';
import { problemRules } from './names.ts';

export type { DocumentOptions } from '../../../shared/document/sql-document.ts';

const libsqlSummaryWords: SummaryWords = {
	...summaryWords,
	objectWords: new Set([...summaryWords.objectWords, 'FUNCTION']),
	effectOf: (statement) => effectOf(childFields, statement),
};

/** One libSQL SQL text with all results about it. */
export interface SqlDocument extends SharedSqlDocument<Statement> {}

const libsqlDocumentDialect: DocumentDialect<Statement> = {
	...libsqlDialect,
	...nameDialectOf(tables, libsqlKeywordTokens),
	names: { ...nameRules, childFields },
	problems: problemRules,
	recovery: recoveryCostsOf(libsqlKeywordTokens),
	keywords: [...libsqlKeywordTokens].map(([name, token]) => ({ name, token })),
	tokenValue,
	buildAst,
	scopeAt,
	readStatementNames,
	completion: completionRules,
	highlight: highlightRulesOf(tables),
	summary: libsqlSummaryWords,
};

/** Creates a document for a libSQL SQL text. */
export function createDocument(source: string, options: DocumentOptions = {}): SqlDocument {
	return createSqlDocument(libsqlDocumentDialect, libsqlGrammar, source, options);
}

/** What the editor extension of `open-grammar/codemirror` needs of libSQL. */
export const libsqlEditorDialect: EditorDialect = {
	createDocument,
	nameQuotes: completionRules.nameQuotes,
	lineComment: '--',
	defaultSearchPath: nameRules.defaultSearchPath,
	relationHint: problemRules.messages.relationHint,
};
