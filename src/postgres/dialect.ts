import type { Dialect, FilterResult, GrammarCheck, GrammarToken, RecoveryCosts } from '../core/dialect.ts';
import type { Tables } from '../core/tables.ts';
import type { LexToken, TokenClass } from '../core/types.ts';
import { checks } from './checks.ts';
import { keywords, type Keyword } from './generated/keywords.ts';
import { tables } from './generated/tables.ts';
import { createTokenizer, tokenize } from './lexer.ts';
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
function createRecoveryCosts(keywordList: readonly Keyword[]): RecoveryCosts {
	const keywordTokens = new Set(keywordList.map((keyword) => keyword.token));
	return {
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
}

export interface PostgresDialectOptions {
	/** The tables of gram.y with grammar fragments, as `node generator/main.ts --fragment` writes them. */
	readonly tables: Tables;
	/** All keywords of the grammar, the Postgres keywords included. The default is the Postgres keyword list. */
	readonly keywords?: readonly Keyword[];
	/** The grammar checks keyed by rule name. The default is the Postgres checks. */
	readonly checks?: Readonly<Record<string, GrammarCheck>>;
}

/** A dialect that `createPostgresDialect` makes. The completion reads the keyword texts from it. */
export interface PostgresDialect extends Dialect {
	/** All keywords of the grammar, the Postgres keywords included. */
	readonly keywords: readonly Keyword[];
}

/**
 * A dialect with the lexer, the token filter, the splitter and the error messages of Postgres, and other tables.
 * The Postgres checks stay correct for the rules of gram.y, because fragments do not change their production numbers.
 */
export function createPostgresDialect(options: PostgresDialectOptions): PostgresDialect {
	return {
		tables: options.tables,
		keywords: options.keywords ?? keywords,
		tokenize: options.keywords === undefined ? tokenize : createTokenizer(options.keywords),
		splitStatements,
		filterTokens: filterWithReadEnd,
		checks: options.checks ?? checks,
		// The text is the source text of the grammar token. For U&"..." UESCAPE '...' that is all three source tokens with the trivia between them.
		syntaxError(source, token) {
			if (token === null) return { message: 'syntax error at end of input', code: syntaxErrorCode };
			return { message: `syntax error at or near "${source.slice(token.start, token.end)}"`, code: syntaxErrorCode };
		},
		recovery: createRecoveryCosts(options.keywords ?? keywords),
	};
}

export const postgresDialect: PostgresDialect = createPostgresDialect({ tables });
