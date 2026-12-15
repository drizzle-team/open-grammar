import type { Dialect, FilterResult, GrammarToken, RecoveryCosts } from '../core/dialect.ts';
import type { LexToken, TokenClass } from '../core/types.ts';
import { checks } from './checks.ts';
import { keywords } from './generated/keywords.ts';
import { tables } from './generated/tables.ts';
import { tokenize } from './lexer.ts';
import { splitStatements } from './split.ts';
import { filterTokens } from './token-filter.ts';

/** The source token kinds after which base_yylex in parser.c reads one more token before it returns. */
const lookaheadKinds = new Set(['FORMAT', 'NOT', 'NULLS_P', 'WITH', 'WITHOUT', 'UIDENT', 'USCONST']);

const syntaxErrorCode = '42601';

function filterWithReadEnd(source: string, tokens: readonly LexToken[]): FilterResult {
	const result = filterTokens(source, tokens);
	const filtered: GrammarToken[] = result.tokens;
	for (let index = 0; index < filtered.length; index++) {
		const token = filtered[index];
		const sourceIndex = token.tokenIndex;
		if (token.tokenCount === 1 && sourceIndex + 1 < tokens.length && lookaheadKinds.has(tokens[sourceIndex].kind)) {
			filtered[index] = { ...token, readEnd: tokens[sourceIndex + 1].end };
		} else if (token.tokenCount === 2) {
			// After UESCAPE, base_yylex reads one more token, also when that token is no string literal.
			filtered[index] = { ...token, readEnd: sourceIndex + 2 < tokens.length ? tokens[sourceIndex + 2].end : Infinity };
		}
	}
	return result;
}

const keywordTokens = new Set(keywords.map((keyword) => keyword.token));
/** Terminals of gram.y that the lexer and the filter never give to the parser from plain SQL text. */
const unproducedTerminals = new Set(['UIDENT', 'USCONST', 'UMINUS', 'FORMAT_LA', 'NOT_LA', 'NULLS_LA', 'WITH_LA', 'WITHOUT_LA']);
const operatorTerminals = new Set(['Op', 'TYPECAST', 'COLON_EQUALS', 'EQUALS_GREATER', 'LESS_EQUALS', 'GREATER_EQUALS', 'NOT_EQUALS', '<', '>', '=', '+', '-', '*', '/', '%', '^']);
const constantClasses: Readonly<Record<string, TokenClass>> = {
	ICONST: 'number',
	FCONST: 'number',
	SCONST: 'string',
	BCONST: 'string',
	XCONST: 'string',
	PARAM: 'parameter',
};

/** An identifier and a closing bracket are the cheapest insertions, and a keyword is the most expensive one. */
const recoveryCosts: RecoveryCosts = {
	insertion(kind) {
		if (unproducedTerminals.has(kind) || kind.startsWith('MODE_')) return Infinity;
		if (kind === 'IDENT' || kind === ')' || kind === ']') return 1;
		if (keywordTokens.has(kind)) return 3;
		return 2;
	},
	deletion() {
		return 2;
	},
	tokenClass(kind) {
		if (kind === 'IDENT') return 'identifier';
		if (keywordTokens.has(kind)) return 'keyword';
		if (operatorTerminals.has(kind)) return 'operator';
		return constantClasses[kind] ?? 'punctuation';
	},
};

export const postgresDialect: Dialect = {
	tables,
	tokenize,
	splitStatements,
	filterTokens: filterWithReadEnd,
	checks,
	// The text is the source text of the grammar token. For U&"..." UESCAPE '...' that is all three source tokens with the trivia between them.
	syntaxError(source, token) {
		if (token === null) return { message: 'syntax error at end of input', code: syntaxErrorCode };
		return { message: `syntax error at or near "${source.slice(token.start, token.end)}"`, code: syntaxErrorCode };
	},
	recovery: recoveryCosts,
};
