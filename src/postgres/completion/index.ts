import { parseWith } from '../../core/parse.ts';
import type { CstElement, CstToken } from '../../core/types.ts';
import { postgresDialect } from '../dialect.ts';
import { analyzeSyntax, type SyntaxAnalysis } from './engine.ts';
import { placeholder, readDocument } from './document.ts';
import { scopeAt } from './scope.ts';
import { buildSuggestions } from './suggestions.ts';
import type { SchemaDescription, ScopeCompletion, SuggestionList, SyntaxCompletion, TextRange } from './types.ts';

export { readDocument } from './document.ts';
export * from './types.ts';

function syntaxOf(analysis: SyntaxAnalysis): SyntaxCompletion {
	return { replace: analysis.replace, prefix: analysis.prefix, qualifier: analysis.qualifier, keywords: analysis.keywords, positions: analysis.positions };
}

function findPlaceholder(element: CstElement, start: number): CstToken | undefined {
	if (element.type === 'token') return element.kind === 'IDENT' && !element.isMissing && element.start === start ? element : undefined;
	for (const child of element.children) {
		const found = findPlaceholder(child, start);
		if (found !== undefined) return found;
	}
	return undefined;
}

/** Parses the statement at the cursor with the placeholder in place of the word at the cursor, and reads its scope. */
function scopeOf(source: string, replace: TextRange, statement: TextRange): Pick<ScopeCompletion, 'relations' | 'commonTableExpressions'> {
	// The spaces keep the placeholder apart from a number or a word next to it.
	const text = `${source.slice(statement.start, replace.start)} ${placeholder} ${source.slice(replace.end, statement.end)}`;
	const start = replace.start - statement.start + 1;
	const result = parseWith(postgresDialect, text);
	for (const statement of result.statements) {
		const token = findPlaceholder(statement.cst, start);
		if (token !== undefined) return scopeAt(text, statement.cst, token);
	}
	return { relations: [], commonTableExpressions: [] };
}

/** The keywords and the kinds of name that the grammar accepts at the offset. */
export function completeSyntax(source: string, offset: number): SyntaxCompletion {
	return syntaxOf(analyzeSyntax(source, offset));
}

/** The grammar result plus the relations and CTEs that the statement makes visible at the offset. */
export function completeScope(source: string, offset: number): ScopeCompletion {
	const analysis = analyzeSyntax(source, offset);
	return { ...syntaxOf(analysis), ...scopeOf(source, analysis.replace, analysis.cursor.statement) };
}

/**
 * One call for an editor: the suggestion list at the offset. It uses the grammar, the statement at the cursor
 * and what all statements of the text show about the database. With a schema description, it uses the schema too.
 */
export function suggest(source: string, offset: number, schema?: SchemaDescription): SuggestionList {
	const analysis = analyzeSyntax(source, offset);
	const scope: ScopeCompletion = { ...syntaxOf(analysis), ...scopeOf(source, analysis.replace, analysis.cursor.statement) };
	// A value without a list of schemas counts as no schema.
	const description = typeof schema === 'object' && schema !== null && Array.isArray(schema.schemas) ? schema : undefined;
	return buildSuggestions(scope, readDocument(source, analysis.replace), description);
}
