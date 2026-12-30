import type { FilterResult, GrammarToken } from '../../../shared/parser/dialect.ts';
import type { LexToken } from '../../../shared/parser/types.ts';
import { filterTokens as filterMysqlTokens } from '../../mysql/src/token-filter.ts';

/** The tokens after which MINUS starts the second query of a set operation. */
const queryStarts = new Set(['SELECT', '(', 'WITH', 'VALUES', 'TABLE', 'ALL', 'DISTINCT']);

/**
 * The filter of MySQL, and these tokens that one token of lookahead cannot give:
 *
 * - MINUS before a query becomes EXCEPT, its synonym (page "EXCEPT and MINUS"). As a name, such as a column `minus`, it
 *   stays a name.
 * - The comma before `QUERY(` in `COLLECT(query, QUERY(...))` and SCALAR becomes QUERY_FIELDS_COMMA, because a query can
 *   go on with a comma.
 * - DO before DECLARE or BEGIN at the start of a statement becomes DO_BLOCK, the start of an anonymous block, because
 *   MySQL reads `DO begin x` as a value with an alias. After WHILE and in CREATE EVENT, DO stays the word of MySQL.
 * - REVERSE after `FOR name IN` becomes REVERSE_RANGE, because REVERSE is also a function.
 */
export function filterTokens(source: string, tokens: readonly LexToken[]): FilterResult {
	const result = filterMysqlTokens(source, tokens);
	const filtered = result.tokens;
	const kinds: string[] = filtered.map((token) => token.kind);
	for (let index = 0; index < filtered.length; index++) {
		const kind = kinds[index];
		const next = kinds[index + 1] ?? '';
		if (kind === 'MINUS' && queryStarts.has(next)) kinds[index] = 'EXCEPT';
		else if (kind === 'DO' && (next === 'DECLARE' || next === 'BEGIN') && startsStatement(kinds, index)) {
			kinds[index] = 'DO_BLOCK';
		} else if (kind === 'REVERSE' && kinds[index - 1] === 'IN' && kinds[index - 3] === 'FOR') {
			kinds[index] = 'REVERSE_RANGE';
		} else if ((kind === 'COLLECT' || kind === 'SCALAR') && next === '(') markQueryFieldsComma(kinds, index + 1);
	}
	const tokensOut: GrammarToken[] = filtered.map((
		token,
		index,
	) => (kinds[index] === token.kind ? token : { ...token, kind: kinds[index] }));
	return { ...result, tokens: tokensOut };
}

/** True for the first token of a statement: the start of the text or the token after a terminator. */
function startsStatement(kinds: readonly string[], index: number): boolean {
	return index === 0 || kinds[index - 1] === ';' || kinds[index - 1] === 'CLIENT_DELIMITER';
}

/** Marks the comma at the depth of the parentheses that open at `open`, when `QUERY (` follows it. */
function markQueryFieldsComma(kinds: string[], open: number): void {
	let depth = 0;
	for (let index = open; index < kinds.length; index++) {
		const kind = kinds[index];
		if (kind === '(') depth++;
		else if (kind === ')' && --depth === 0) return;
		else if (kind === ',' && depth === 1 && kinds[index + 1] === 'QUERY' && kinds[index + 2] === '(') {
			kinds[index] = 'QUERY_FIELDS_COMMA';
			return;
		}
	}
}
