import type { FilterResult, GrammarToken, RecoveryCosts } from '../../../shared/parser/dialect.ts';
import type { Tables } from '../../../shared/parser/tables.ts';
import type { LexToken } from '../../../shared/parser/types.ts';
import { tokenClassOf } from './lexer.ts';

const illegal = 'ILLEGAL';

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
export function recoveryCostsOf(keywords: ReadonlyMap<string, string>): RecoveryCosts {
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
export function describeSyntaxError(source: string, token: GrammarToken | null): { readonly message: string } {
	if (token === null) return { message: 'incomplete input' };
	return { message: `near "${source.slice(token.start, token.end)}": syntax error` };
}

/**
 * `getToken` of tokenize.c: the next token as WINDOW, OVER and FILTER see it. A token that can be a name counts as ID,
 * and the end of the tokens counts as ILLEGAL, which is what `sqlite3GetToken` gives at the end of the text.
 */
function lookaheadKind(tokens: readonly LexToken[], index: number, fallbackTokens: ReadonlySet<string>): string {
	const token = tokens[index];
	if (token === undefined) return illegal;
	const kind = token.kind;
	if (
		kind === 'ID' || kind === 'STRING' || kind === 'JOIN_KW' || kind === 'WINDOW' || kind === 'OVER'
		|| fallbackTokens.has(kind)
	) return 'ID';
	return kind;
}

/**
 * The token filter of `sqlite3RunParser`. WINDOW is a keyword before a name and AS. OVER is a keyword after `)` and before `(`
 * or a name. FILTER is a keyword after `)` and before `(`. Otherwise each is a name. The previous token is the token that the
 * parser got last, after this filter.
 */
export function createTokenFilter(
	fallbackTokens: ReadonlySet<string>,
): (source: string, tokens: readonly LexToken[]) => FilterResult {
	return (_source, tokens) => {
		const result: GrammarToken[] = [];
		let previous = '';
		for (let index = 0; index < tokens.length; index++) {
			const token = tokens[index];
			let kind = token.kind;
			if (kind === 'WINDOW') {
				kind = lookaheadKind(tokens, index + 1, fallbackTokens) === 'ID'
						&& lookaheadKind(tokens, index + 2, fallbackTokens) === 'AS'
					? 'WINDOW'
					: 'ID';
			} else if (kind === 'OVER') {
				const next = lookaheadKind(tokens, index + 1, fallbackTokens);
				kind = previous === 'RP' && (next === 'LP' || next === 'ID') ? 'OVER' : 'ID';
			} else if (kind === 'FILTER') {
				kind = previous === 'RP' && lookaheadKind(tokens, index + 1, fallbackTokens) === 'LP' ? 'FILTER' : 'ID';
			}
			result.push({ kind, start: token.start, end: token.end, tokenIndex: index, tokenCount: 1 });
			previous = kind;
		}
		return { tokens: result };
	};
}
