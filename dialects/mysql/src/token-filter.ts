import type { FilterResult, GrammarToken, RecoveryCosts } from '../../../shared/parser/dialect.ts';
import type { LexToken } from '../../../shared/parser/types.ts';
import { keywords } from './keywords.ts';
import { predicateKeywords } from './lexer.ts';

/**
 * NOT before IN, BETWEEN, LIKE, REGEXP or RLIKE binds like these keywords, and as a prefix it binds weaker, so it becomes
 * NOT_PREDICATE there.
 *
 * `INTERVAL(n, n1, ...)` is a function, and `INTERVAL (expr) unit` is an interval value. One token of lookahead cannot
 * tell them apart. The function has at least two arguments, so INTERVAL before parentheses with a comma becomes
 * INTERVAL_FUNCTION.
 *
 * After a query, WITH can start WITH ROLLUP or the check option of a view, so WITH before the check option becomes
 * WITH_CHECK_OPTION.
 *
 * COUNT before a number is the count of files of a bulk load. COUNT is no keyword, so the lexer reads it as a name.
 */
export function filterTokens(source: string, tokens: readonly LexToken[]): FilterResult {
	const result: GrammarToken[] = [];
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		let kind = token.kind;
		if (kind === 'INTERVAL' && tokens[index + 1]?.kind === '(' && hasTopLevelComma(tokens, index + 1)) {
			kind = 'INTERVAL_FUNCTION';
		} else if (
			(kind === 'NOT' || kind === 'NOT_HIGH_PRECEDENCE') && predicateKeywords.has(tokens[index + 1]?.kind ?? '')
		) kind = 'NOT_PREDICATE';
		else if (kind === 'WITH' && startsCheckOption(tokens, index + 1)) kind = 'WITH_CHECK_OPTION';
		else if (
			kind === 'IDENT' && tokens[index + 1]?.kind === 'NUM'
			&& source.slice(token.start, token.end).toUpperCase() === 'COUNT'
		) kind = 'COUNT';
		result.push({ kind, start: token.start, end: token.end, tokenIndex: index, tokenCount: 1 });
	}
	return { tokens: result };
}

/**
 * True when the tokens from `index` on start the check option of a view after WITH: CHECK, or CASCADED or LOCAL that
 * does not name a common table expression.
 */
function startsCheckOption(tokens: readonly LexToken[], index: number): boolean {
	const kind = tokens[index]?.kind;
	const next = tokens[index + 1]?.kind;
	return kind === 'CHECK' || ((kind === 'CASCADED' || kind === 'LOCAL') && next !== 'AS' && next !== '(');
}

/** True when the parentheses that open at `open` hold a comma outside of inner parentheses. */
function hasTopLevelComma(tokens: readonly LexToken[], open: number): boolean {
	let depth = 0;
	for (let index = open; index < tokens.length; index++) {
		const kind = tokens[index].kind;
		if (kind === '(') depth++;
		else if (kind === ')' && --depth === 0) return false;
		else if (kind === ',' && depth === 1) return true;
	}
	return false;
}

/** An identifier and a closing parenthesis are the cheapest insertions, and a keyword is the most expensive one. */
export function recoveryCostsOf(keywords: ReadonlySet<string>): RecoveryCosts {
	return {
		insertion(kind) {
			if (kind === 'IDENT' || kind === ')') return 1;
			if (keywords.has(kind)) return 3;
			return 2;
		},
		deletion() {
			return 2;
		},
		tokenClass(kind) {
			if (kind === 'IDENT') return 'identifier';
			if (keywords.has(kind)) return 'keyword';
			return '(),.;'.includes(kind) ? 'punctuation' : 'operator';
		},
	};
}

export const recoveryCosts: RecoveryCosts = recoveryCostsOf(keywords);

/**
 * The servers quote the rest of the statement after the failing token. This message names the token only. The code is
 * the SQLSTATE of the syntax error 1064.
 */
export function describeSyntaxError(
	source: string,
	token: GrammarToken | null,
): { readonly message: string; readonly code: string } {
	if (token === null || token.kind === ';' || token.kind === 'CLIENT_DELIMITER') {
		return { message: 'syntax error at the end of the statement', code: '42000' };
	}
	return { message: `syntax error near "${source.slice(token.start, token.end)}"`, code: '42000' };
}
