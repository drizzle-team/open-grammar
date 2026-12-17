import { grammarOf } from '../../../shared/parser/parser.ts';
import type { DocumentDialect } from '../../../shared/dialect.ts';
import type { NameProblem as SharedNameProblem } from '../../../shared/name-problems.ts';
import type { SummaryWords } from '../../../shared/summary.ts';
import { createSqlDocument, type DocumentOptions, type EditorDialect, type SqlDocument as SharedSqlDocument } from '../../../shared/sql-document.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/statement.ts';
import { completionRules } from './completion/marks.ts';
import { readStatementNames, scopeAt } from './completion/scope.ts';
import { postgresDialect, type PostgresDialect } from './dialect.ts';
import { keywords } from './generated/keywords.ts';
import { postgresGrammar } from './grammar.ts';
import { highlightRules } from './highlight.ts';
import { tokenValue } from './lexer.ts';
import { problemRules } from './name-messages.ts';
import { nameRules } from './name-rules.ts';

export type { DocumentOptions } from '../../../shared/sql-document.ts';

/** A name of a statement that Postgres rejects, with its SQLSTATE: 42703, 42P01, 42702 or 42P09. */
export interface NameProblem extends SharedNameProblem {
	readonly code: string;
}

/** One Postgres SQL text with all results about it. */
export interface SqlDocument extends SharedSqlDocument<Statement> {
	nameProblems(): readonly NameProblem[];
}

/** Keywords that cannot be a table or column name without quotes. */
const quotedKeywords = new Set(keywords.filter((keyword) => keyword.category === 'reserved' || keyword.category === 'type_function_name').map((keyword) => keyword.name));

/** A name that the lexer reads back as the same identifier without quotes. */
function needsQuotes(name: string): boolean {
	return !/^[a-z_][a-z0-9_$]*$/.test(name) || quotedKeywords.has(name);
}

const summaryWords: SummaryWords = {
	objectWords: new Set([
		'AGGREGATE', 'CAST', 'COLLATION', 'CONVERSION', 'DATABASE', 'DOMAIN', 'EXTENSION', 'FUNCTION', 'GROUP', 'INDEX', 'LANGUAGE', 'METHOD', 'OPERATOR', 'POLICY',
		'PRIVILEGES', 'PROCEDURE', 'PUBLICATION', 'ROLE', 'ROUTINE', 'RULE', 'SCHEMA', 'SEARCH', 'SEQUENCE', 'SERVER', 'STATISTICS', 'SUBSCRIPTION', 'SYSTEM', 'TABLE',
		'TABLESPACE', 'TRANSFORM', 'TRIGGER', 'TYPE', 'USER', 'VIEW', 'WRAPPER',
	]),
	modifiers: new Set(['OR', 'REPLACE', 'TEMP', 'TEMPORARY', 'LOCAL', 'GLOBAL', 'UNLOGGED', 'UNIQUE', 'RECURSIVE', 'CONSTRAINT', 'TRUSTED', 'PROCEDURAL']),
	aliases: { VALUES: 'SELECT', TABLE: 'SELECT', START: 'BEGIN', END: 'COMMIT', ABORT: 'ROLLBACK' },
	effectOf: () => null,
};

/** The dialect with the AST builders, the completion data and the name rules of Postgres. These cover the rules of gram.y. */
export function documentDialectOf(dialect: PostgresDialect): DocumentDialect<Statement> {
	const recovery = dialect.recovery;
	if (recovery === undefined) throw new TypeError('The dialect has no recovery costs, so a document cannot use it. Create the dialect with createPostgresDialect.');
	return {
		...dialect,
		recovery,
		tokenValue,
		buildAst,
		needsQuotes,
		scopeAt,
		readStatementNames,
		completion: completionRules,
		highlight: highlightRules,
		summary: summaryWords,
		names: nameRules,
		problems: problemRules,
	};
}

export const postgresDocumentDialect: DocumentDialect<Statement> = documentDialectOf(postgresDialect);

/** Creates a document for a Postgres SQL text. */
export function createDocument(source: string, options: DocumentOptions = {}): SqlDocument {
	// Each message of `problemRules` gives a code, so each problem has one.
	return createSqlDocument(postgresDocumentDialect, postgresGrammar, source, options) as SqlDocument;
}

/**
 * Creates a document for a text of a dialect from `createPostgresDialect`. The parse, the highlighting,
 * the expected set and the keywords of the completion use the dialect. The AST and the knowledge cover the rules of gram.y.
 */
export function createDocumentWith(dialect: PostgresDialect, source: string, options: DocumentOptions = {}): SqlDocument {
	if (dialect === postgresDialect) return createDocument(source, options);
	return createSqlDocument(documentDialectOf(dialect), grammarOf(dialect.tables), source, options) as SqlDocument;
}

/** What the editor extension of `pg-parser/codemirror` needs of Postgres. */
export const postgresEditorDialect: EditorDialect = { createDocument, nameQuotes: completionRules.nameQuotes, lineComment: '--', defaultSearchPath: nameRules.defaultSearchPath, relationHint: problemRules.messages.relationHint };
