import { AstBuildError } from '../../../shared/ast/errors.ts';
import type { DocumentDialect } from '../../../shared/document/document-dialect.ts';
import {
	createSqlDocument,
	type DocumentOptions as SharedDocumentOptions,
	type EditorDialect,
	type SqlDocument as SharedSqlDocument,
} from '../../../shared/document/sql-document.ts';
import type { ParsedStatement } from '../../../shared/parser/types.ts';
import { type StatementSummary, summarize } from '../../../shared/summary.ts';
import { unquote } from './ast/build/names.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/statement.ts';
import { completionRules } from './completion/marks.ts';
import { readStatementNames, scopeAt } from './completion/scope.ts';
import { clickhouseDialect, clickhouseGrammar, type ClickhouseOptions, createClickhouseDialect } from './dialect.ts';
import { highlightRules } from './highlight.ts';
import { keywordTokens } from './keywords.ts';
import { nameDialect } from './names.ts';
import { commandOf, summaryWords } from './summary.ts';

/** One ClickHouse SQL text with all results about it. The parse settings of the document decide what the text means. */
export interface SqlDocument extends SharedSqlDocument<Statement> {}

export interface DocumentOptions extends SharedDocumentOptions, ClickhouseOptions {}

const dialects = new Map<string, DocumentDialect<Statement>>();

/** The document dialect of the parse settings. The dialects of the same settings are one object, so that their caches are shared. */
export function documentDialectOf(options: ClickhouseOptions): DocumentDialect<Statement> {
	const parseOptions: ClickhouseOptions = {
		settingsAfterFormatInInsert: options.settingsAfterFormatInInsert === true,
		implicitSelect: options.implicitSelect === true,
	};
	const key = JSON.stringify(parseOptions);
	const known = dialects.get(key);
	if (known !== undefined) return known;
	const dialect = options.settingsAfterFormatInInsert !== true && options.implicitSelect !== true
		? clickhouseDialect
		: createClickhouseDialect(parseOptions);
	const recovery = dialect.recovery;
	if (recovery === undefined) throw new TypeError('The ClickHouse dialect has no recovery costs.');
	const documentDialect: DocumentDialect<Statement> = {
		...dialect,
		...nameDialect,
		recovery,
		keywords: [...keywordTokens].map(([name, token]) => ({ name: name.toLowerCase(), token })),
		tokenValue(source, token) {
			const text = source.slice(token.start, token.end);
			if (
				(token.tokenClass === 'string' || token.tokenClass === 'quoted_identifier') && text.length >= 2
				&& token.kind !== 'HEREDOC'
			) return unquote(text);
			return text;
		},
		buildAst: (source, statement) => buildAst(source, statement, parseOptions),
		scopeAt,
		readStatementNames,
		completion: completionRules,
		highlight: highlightRules,
		summary: summaryWords,
	};
	dialects.set(key, documentDialect);
	return documentDialect;
}

/** Creates a document for a ClickHouse SQL text. */
export function createDocument(source: string, options: DocumentOptions = {}): SqlDocument {
	const document = createSqlDocument(documentDialectOf(options), clickhouseGrammar, source, options);
	// The command of a statement with an AST comes from its node, which also names the commands that the words do not show.
	document.summary = (statement): StatementSummary => {
		const index = typeof statement === 'number' ? statement : statement.index;
		const current = document.statements[index];
		if (current === undefined || (typeof statement !== 'number' && current !== statement)) {
			throw new RangeError(
				'The statement is not part of the current text. Take the statement from `statements` after the last update.',
			);
		}
		const ast = astOrUndefined(document, current);
		const summary = summarize(summaryWords, document.source, current, ast);
		return ast === undefined ? summary : { ...summary, command: commandOf(ast) };
	};
	return document;
}

function astOrUndefined(document: SqlDocument, statement: ParsedStatement): Statement | undefined {
	try {
		return document.ast(statement);
	} catch (error) {
		if (error instanceof AstBuildError) return undefined;
		throw error;
	}
}

/** What the editor extension of `open-grammar/codemirror` needs of ClickHouse with the default parse settings. */
export const clickhouseEditorDialect: EditorDialect = {
	createDocument: (source, options) => createDocument(source, options),
	nameQuotes: completionRules.nameQuotes,
	lineComment: '--',
	defaultSearchPath: nameDialect.names.defaultSearchPath,
	relationHint: nameDialect.problems.messages.relationHint,
};
