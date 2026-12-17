import type { Dialect, GrammarToken, RecoveryCosts } from '../core/dialect.ts';
import { sqliteChecks } from './checks.ts';
import { tables } from './generated/tables.ts';
import { keywordTokens } from './keywords.ts';
import { createTokenFilter, tokenClassOf, tokenize } from './lexer.ts';
import { splitStatements } from './split.ts';

const keywordKinds = new Set(keywordTokens.values());

/** The tokens whose %fallback in parse.y is ID, so that they can be names. */
const nameFallbackTokens = new Set<string>();
if (tables.fallback !== undefined) {
	tables.fallback.forEach((target, terminal) => {
		if (target >= 0 && tables.symbolNames[target] === 'ID') nameFallbackTokens.add(tables.symbolNames[terminal]);
	});
}

/**
 * An identifier and a closing parenthesis are the cheapest insertions, and a keyword is the most expensive one.
 * The recovery never inserts the wildcard ANY, because it stands for any token.
 */
const recoveryCosts: RecoveryCosts = {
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

/** The message of `%syntax_error` in parse.y. At the end of the text, SQLite reads an empty `;`, which gives "incomplete input". */
function describeSyntaxError(source: string, token: GrammarToken | null): { readonly message: string } {
	if (token === null) return { message: 'incomplete input' };
	return { message: `near "${source.slice(token.start, token.end)}": syntax error` };
}

/** The SQLite dialect of the default build. SQLite has no error codes, so its errors have no `code`. */
export const sqliteDialect: Dialect = {
	tables,
	tokenize,
	splitStatements,
	filterTokens: createTokenFilter(nameFallbackTokens),
	checks: sqliteChecks,
	syntaxError: describeSyntaxError,
	recovery: recoveryCosts,
};
