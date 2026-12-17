import type { FilterResult, GrammarToken, RecoveryCosts } from '../../../shared/parser/dialect.ts';
import type { LexToken, TokenClass } from '../../../shared/parser/types.ts';
import type { Keyword } from './generated/keywords.ts';

/** SHA-256 hash of the upstream file that this filter ports, after `normalizeSource` in generator/upstream-hash.ts. The path is relative to `dialects/duckdb/upstream/`. */
export const upstreamFiles = {
	'legacy-parser-bcdf276132fe/third_party/libpg_query/src_backend_parser_parser.cpp': 'b2f5f5b23a857c466994f4986a8b4327ea3ecd4345da01dcf797bfd250b26bb0',
} as const;

const syntaxErrorCode = '42601';

/**
 * The kind that a token gets when the next token has the kind `nextKind`, as base_yylex decides it. `nextKind` is
 * undefined at the end of the statement. NOT before GLOB stays NOT, because base_yylex does not list GLOB.
 */
function lookaheadKind(kind: string, nextKind: string | undefined): string {
	switch (kind) {
		case 'NOT':
			return nextKind === 'BETWEEN' || nextKind === 'IN_P' || nextKind === 'LIKE' || nextKind === 'ILIKE' || nextKind === 'SIMILAR' ? 'NOT_LA' : kind;
		case 'NULLS_P':
			return nextKind === 'FIRST_P' || nextKind === 'LAST_P' ? 'NULLS_LA' : kind;
		case 'WITH':
			return nextKind === 'TIME' || nextKind === 'ORDINALITY' ? 'WITH_LA' : kind;
		default:
			return kind;
	}
}

/**
 * The tokens of a statement as the grammar sees them. For NOT, NULLS and WITH, base_yylex reads the next token before it
 * returns, so a lexical error in that token comes before the parser sees the first one.
 */
export function filterTokens(_source: string, tokens: readonly LexToken[]): FilterResult {
	const output: GrammarToken[] = [];
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		const next = tokens[index + 1];
		const kind = lookaheadKind(token.kind, next?.kind);
		const readsNext = next !== undefined && (token.kind === 'NOT' || token.kind === 'NULLS_P' || token.kind === 'WITH');
		output.push(readsNext ? { kind, start: token.start, end: token.end, tokenIndex: index, tokenCount: 1, readEnd: next.end } : { kind, start: token.start, end: token.end, tokenIndex: index, tokenCount: 1 });
	}
	return { tokens: output };
}

/** The syntax error of the legacy parser of DuckDB for a token without an action, or for the end of the input. */
export function describeSyntaxError(source: string, token: GrammarToken | null): { readonly message: string; readonly code: string } {
	if (token === null) return { message: 'syntax error at end of input', code: syntaxErrorCode };
	return { message: `syntax error at or near "${source.slice(token.start, token.end)}"`, code: syntaxErrorCode };
}

/** Terminals that the recovery never inserts: the precedence names and the tokens that only the filter makes. No rule uses DOT_DOT. */
const unproducedTerminals = new Set(['UMINUS', 'POSTFIXOP', 'NOT_LA', 'NULLS_LA', 'WITH_LA', 'DOT_DOT']);
const operatorTerminals = new Set([
	'Op', 'TYPECAST', 'COLON_EQUALS', 'EQUALS_GREATER', 'LESS_EQUALS', 'GREATER_EQUALS', 'NOT_EQUALS', 'INTEGER_DIVISION', 'POWER_OF', 'SINGLE_ARROW',
	'DOUBLE_ARROW', '<', '>', '=', '+', '-', '*', '/', '%', '^',
]);
const constantClasses: Readonly<Record<string, TokenClass>> = {
	ICONST: 'number',
	FCONST: 'number',
	SCONST: 'string',
	BCONST: 'string',
	XCONST: 'string',
	PARAM: 'parameter',
};

/** An identifier and a closing bracket are the cheapest insertions, and a keyword is the most expensive one. */
export function createRecoveryCosts(keywordList: readonly Keyword[]): RecoveryCosts {
	const keywordTokens = new Set(keywordList.map((keyword) => keyword.token));
	return {
		insertion(kind) {
			if (unproducedTerminals.has(kind)) return Infinity;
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
}
