import { DialectParser } from '../../shared/parser/parse.ts';
import { readDocument as readDocumentWith } from '../../shared/completion/document.ts';
import { SyntaxEngine, type SyntaxAnalysis, type TokenizedText } from '../../shared/completion/engine.ts';
import { scopeOf, syntaxOf } from '../../shared/completion/index.ts';
import { buildSuggestions, keywordCaseAt, SchemaIndex } from '../../shared/completion/suggestions.ts';
import type { DocumentKnowledge, KeywordCase, SchemaDescription, ScopeCompletion, SuggestionList, SyntaxCompletion, TextRange } from '../../shared/completion/types.ts';
import { postgresDocumentDialect } from '../../dialects/postgres/src/document.ts';
import { postgresGrammar } from '../../dialects/postgres/src/dialect.ts';

export type * from '../../shared/completion/types.ts';

/** The engine of the Postgres dialect for a call without an instance. Each call gets its own engine. */
function postgresEngine(): SyntaxEngine {
	return new SyntaxEngine(postgresDocumentDialect, postgresGrammar);
}

function postgresParser(): DialectParser {
	return new DialectParser(postgresDocumentDialect, postgresGrammar);
}

function tokenizedText(source: string): TokenizedText {
	const tokens = postgresDocumentDialect.tokenize(source).tokens;
	return { tokens, ranges: postgresDocumentDialect.splitStatements(tokens, source) };
}

/** The grammar at the offset of a Postgres text. */
export function analyzeSyntax(source: string, offset: number): SyntaxAnalysis {
	return postgresEngine().analyze(source, tokenizedText(source), offset);
}

/** The expected set at the offset of a Postgres text. See `SyntaxEngine.expectedAt`. */
export function expectedAt(source: string, offset: number): string[] {
	return postgresEngine().expectedAt(source, tokenizedText(source), offset);
}

/**
 * Reads what all statements of a Postgres text show about the database. See `readDocument` of the shared completion.
 * The optional range is the word at the cursor, which is not read.
 */
export function readDocument(source: string, ignore?: TextRange): DocumentKnowledge {
	return readDocumentWith(postgresDocumentDialect, postgresParser(), source, ignore);
}

/** The keywords and the kinds of name that the grammar accepts at the offset. */
export function completeSyntax(source: string, offset: number): SyntaxCompletion {
	return syntaxOf(analyzeSyntax(source, offset));
}

/** The grammar result plus the relations and CTEs that the statement makes visible at the offset. */
export function completeScope(source: string, offset: number): ScopeCompletion {
	const analysis = analyzeSyntax(source, offset);
	return { ...syntaxOf(analysis), ...scopeOf(postgresDocumentDialect, postgresParser(), source, analysis.replace, analysis.cursor.statement) };
}

/**
 * The suggestion list at the offset. It uses the grammar, the statement at the cursor
 * and what all statements of the text show about the database. With a schema description, it uses the schema too.
 */
export function suggest(source: string, offset: number, schema?: SchemaDescription, keywordCase: KeywordCase = 'upper'): SuggestionList {
	const analysis = analyzeSyntax(source, offset);
	const scope: ScopeCompletion = { ...syntaxOf(analysis), ...scopeOf(postgresDocumentDialect, postgresParser(), source, analysis.replace, analysis.cursor.statement) };
	const resolvedCase = keywordCaseAt(keywordCase, source, keywordCase === 'typed' ? postgresDocumentDialect.tokenize(source).tokens : [], scope);
	return buildSuggestions(scope, analysis, readDocument(source, analysis.replace), new SchemaIndex(postgresDocumentDialect, schema), resolvedCase);
}
