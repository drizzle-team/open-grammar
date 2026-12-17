import type { Dialect, GrammarCheck, GrammarToken, RecoveryCosts } from '../../../shared/parser/dialect.ts';
import type { Tables } from '../../../shared/parser/tables.ts';
import { createTokenFilter, tokenClassOf, tokenizeWith } from './lexer.ts';
import { splitStatements } from './split.ts';

/** The tokens whose %fallback is ID, so that they can be names. */
export function nameFallbackTokensOf(tables: Tables): Set<string> {
	const tokens = new Set<string>();
	tables.fallback?.forEach((target, terminal) => {
		if (target >= 0 && tables.symbolNames[target] === 'ID') tokens.add(tables.symbolNames[terminal]);
	});
	return tokens;
}

/**
 * An identifier and a closing parenthesis are the cheapest insertions, and a keyword is the most expensive one.
 * The recovery never inserts the wildcard ANY, because it stands for any token.
 */
function recoveryCostsOf(keywords: ReadonlyMap<string, string>): RecoveryCosts {
	const keywordKinds = new Set(keywords.values());
	return {
		insertion(kind) {
			if (kind === 'ANY') return Infinity;
			if (kind === 'ID' || kind === 'RP') return 1;
			if (keywordKinds.has(kind)) return 3;
			return 2;
		},
		deletion() {
			return 2;
		},
		tokenClass(kind) {
			return tokenClassOf(kind, '');
		},
	};
}

/** The message of `%syntax_error` in parse.y. At the end of the text, SQLite reads an empty `;`, which gives "incomplete input". */
function describeSyntaxError(source: string, token: GrammarToken | null): { readonly message: string } {
	if (token === null) return { message: 'incomplete input' };
	return { message: `near "${source.slice(token.start, token.end)}": syntax error` };
}

/** A dialect with the lexer, the splitter, the messages and the recovery of SQLite, such as libSQL. */
export function createSqliteDialect(tables: Tables, keywords: ReadonlyMap<string, string>, checks: Readonly<Record<string, GrammarCheck>>): Dialect {
	return {
		tables,
		tokenize: (source) => tokenizeWith(keywords, source),
		splitStatements,
		filterTokens: createTokenFilter(nameFallbackTokensOf(tables)),
		checks,
		syntaxError: describeSyntaxError,
		recovery: recoveryCostsOf(keywords),
	};
}
