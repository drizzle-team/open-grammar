import type { Dialect, FilterResult, GrammarToken } from '../core/dialect.ts';
import type { LexToken } from '../core/types.ts';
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

export const postgresDialect: Dialect = {
	tables,
	tokenize,
	splitStatements,
	filterTokens: filterWithReadEnd,
	checks: {},
	// The text is the source text of the grammar token. For U&"..." UESCAPE '...' that is all three source tokens with the trivia between them.
	syntaxError(source, token) {
		if (token === null) return { message: 'syntax error at end of input', code: syntaxErrorCode };
		return { message: `syntax error at or near "${source.slice(token.start, token.end)}"`, code: syntaxErrorCode };
	},
};
