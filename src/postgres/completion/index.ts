import { parseWith } from '../../core/parse.ts';
import type { CstElement, CstToken } from '../../core/types.ts';
import { postgresDialect } from '../dialect.ts';
import { analyzeSyntax, type SyntaxAnalysis } from './engine.ts';
import { scopeAt } from './scope.ts';
import { schemaSuggestions, scopeSuggestions, syntaxSuggestions } from './suggestions.ts';
import type { CompletionMode, SchemaDescription, ScopeCompletion, SuggestionList, SyntaxCompletion, TextRange } from './types.ts';

export * from './types.ts';

/** An identifier that stands for the word at the cursor while the statement is parsed for its scope. */
const placeholder = 'completion_cursor_placeholder';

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

/** Mode "syntax": the keywords and the kinds of name that the grammar accepts at the offset. */
export function completeSyntax(source: string, offset: number): SyntaxCompletion {
	return syntaxOf(analyzeSyntax(source, offset));
}

/** Mode "scope": mode "syntax" plus the relations and CTEs that the statement makes visible at the offset. */
export function completeScope(source: string, offset: number): ScopeCompletion {
	const analysis = analyzeSyntax(source, offset);
	return { ...syntaxOf(analysis), ...scopeOf(source, analysis.replace, analysis.cursor.statement) };
}

/** Mode "schema": the suggestion list from the scope and the objects of the schema description. */
export function completeSchema(source: string, offset: number, schema: SchemaDescription): SuggestionList {
	return schemaSuggestions(completeScope(source, offset), schema);
}

/** One call for an editor: the suggestion list of a mode. Mode "schema" needs the schema argument. */
export function suggest(source: string, offset: number, mode: CompletionMode, schema?: SchemaDescription): SuggestionList {
	switch (mode) {
		case 'syntax':
			return syntaxSuggestions(completeSyntax(source, offset));
		case 'scope':
			return scopeSuggestions(completeScope(source, offset));
		case 'schema':
			if (schema === undefined) throw new TypeError('Mode "schema" needs a schema description. Pass it as the fourth argument.');
			return completeSchema(source, offset, schema);
	}
}
