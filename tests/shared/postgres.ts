import { postgresGrammar } from '../../dialects/postgres/src/dialect.ts';
import { postgresDocumentDialect } from '../../dialects/postgres/src/document.ts';
import type { TextRange } from '../../shared/ast/node.ts';
import {
	buildSuggestions,
	type KeywordCase,
	keywordCaseAt,
	SchemaIndex,
	type ScopeCompletion,
	scopeOf,
	type SuggestionList,
	type SyntaxAnalysis,
	type SyntaxCompletion,
	SyntaxEngine,
	syntaxOf,
	type TokenizedText,
} from '../../shared/completion/index.ts';
import { type DocumentKnowledge, readDocument as readDocumentWith } from '../../shared/knowledge/index.ts';
import type { SchemaDescription } from '../../shared/names/index.ts';
import { DialectParser } from '../../shared/parser/parse.ts';

export type { TextRange } from '../../shared/ast/node.ts';
export type * from '../../shared/completion/types.ts';
export type * from '../../shared/knowledge/types.ts';
export type { SchemaDescription, ScopeRelation } from '../../shared/names/index.ts';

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
	return {
		...syntaxOf(analysis),
		...scopeOf(postgresDocumentDialect, postgresParser(), source, analysis.replace, analysis.cursor.statement),
	};
}

/**
 * The suggestion list at the offset. It uses the grammar, the statement at the cursor
 * and what all statements of the text show about the database. With a schema description, it uses the schema too.
 */
export function suggest(
	source: string,
	offset: number,
	schema?: SchemaDescription,
	keywordCase: KeywordCase = 'upper',
): SuggestionList {
	const analysis = analyzeSyntax(source, offset);
	const scope: ScopeCompletion = {
		...syntaxOf(analysis),
		...scopeOf(postgresDocumentDialect, postgresParser(), source, analysis.replace, analysis.cursor.statement),
	};
	const resolvedCase = keywordCaseAt(
		keywordCase,
		source,
		keywordCase === 'typed' ? postgresDocumentDialect.tokenize(source).tokens : [],
		scope,
	);
	return buildSuggestions(
		scope,
		analysis,
		readDocument(source, analysis.replace),
		new SchemaIndex(postgresDocumentDialect, schema),
		resolvedCase,
	);
}
