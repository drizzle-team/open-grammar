import { DialectParser } from '../../core/parse.ts';
import type { CstElement, CstToken } from '../../core/types.ts';
import { postgresDialect } from '../dialect.ts';
import { postgresGrammar } from '../grammar.ts';
import { analyzeSyntax, type SyntaxAnalysis } from './engine.ts';
import { placeholder, readDocument } from './document.ts';
import { scopeAt } from './scope.ts';
import { buildSuggestions, keywordCaseAt, SchemaIndex } from './suggestions.ts';
import type { KeywordCase, SchemaDescription, ScopeCompletion, SuggestionList, SyntaxCompletion, TextRange } from './types.ts';

export { readDocument } from './document.ts';
export * from './types.ts';

export function syntaxOf(analysis: SyntaxAnalysis): SyntaxCompletion {
	return { replace: analysis.replace, prefix: analysis.prefix, qualifier: analysis.qualifier, keywords: analysis.keywords, positions: analysis.positions };
}

function findPlaceholder(root: CstElement, start: number): CstToken | undefined {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') {
			if (element.kind === 'IDENT' && !element.isMissing && element.start === start) return element;
		} else {
			for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
		}
	}
	return undefined;
}

/** Parses the statement at the cursor with the placeholder in place of the word at the cursor, and reads its scope. */
export function scopeOf(parser: DialectParser, source: string, replace: TextRange, statement: TextRange): Pick<ScopeCompletion, 'relations' | 'commonTableExpressions' | 'selectAliases' | 'usingColumns'> {
	// The spaces keep the placeholder apart from a number or a word next to it.
	const text = `${source.slice(statement.start, replace.start)} ${placeholder} ${source.slice(replace.end, statement.end)}`;
	const start = replace.start - statement.start + 1;
	const result = parser.parse(text);
	for (const statement of result.statements) {
		const token = findPlaceholder(statement.cst, start);
		if (token !== undefined) return scopeAt(text, statement.cst, token);
	}
	return { relations: [], commonTableExpressions: [], selectAliases: [], usingColumns: [] };
}

function postgresParser(): DialectParser {
	return new DialectParser(postgresDialect, postgresGrammar);
}

/** The keywords and the kinds of name that the grammar accepts at the offset. */
export function completeSyntax(source: string, offset: number): SyntaxCompletion {
	return syntaxOf(analyzeSyntax(source, offset));
}

/** The grammar result plus the relations and CTEs that the statement makes visible at the offset. */
export function completeScope(source: string, offset: number): ScopeCompletion {
	const analysis = analyzeSyntax(source, offset);
	return { ...syntaxOf(analysis), ...scopeOf(postgresParser(), source, analysis.replace, analysis.cursor.statement) };
}

/**
 * The suggestion list at the offset. It uses the grammar, the statement at the cursor
 * and what all statements of the text show about the database. With a schema description, it uses the schema too.
 */
export function suggest(source: string, offset: number, schema?: SchemaDescription, keywordCase: KeywordCase = 'upper'): SuggestionList {
	const analysis = analyzeSyntax(source, offset);
	const scope: ScopeCompletion = { ...syntaxOf(analysis), ...scopeOf(postgresParser(), source, analysis.replace, analysis.cursor.statement) };
	const resolvedCase = keywordCaseAt(keywordCase, source, keywordCase === 'typed' ? postgresDialect.tokenize(source).tokens : [], scope);
	return buildSuggestions(scope, readDocument(source, analysis.replace), new SchemaIndex(schema), resolvedCase);
}
