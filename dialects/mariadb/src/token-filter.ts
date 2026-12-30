import type { FilterResult } from '../../../shared/parser/dialect.ts';
import type { LexToken } from '../../../shared/parser/types.ts';
import { filterTokens as filterMysqlTokens } from '../../mysql/src/token-filter.ts';

/**
 * The token filter of MySQL, then the tokens that need more lookahead in MariaDB:
 *
 * - FOR before SYSTEM_TIME becomes FOR_BEFORE_SYSTEM_TIME, because after a table FOR can also start FOR UPDATE.
 * - OFFSET with ROW or ROWS two tokens later becomes OFFSET_ROWS, the offset of FETCH FIRST, because after LIMIT n the
 *   word OFFSET starts the offset of LIMIT.
 * - WITH before SYSTEM VERSIONING becomes WITH_BEFORE_SYSTEM, because WITH after a table can also start a query.
 * - PERIOD before FOR or IF becomes PERIOD_FOR, because PERIOD can also name a column.
 * - CREATE OR REPLACE becomes one token CREATE, because MariaDB takes OR REPLACE after CREATE of most objects.
 * - VALUES directly after `(` and before `(` becomes VALUES_QUERY, a table value constructor, because there VALUES
 *   could also be the function VALUES().
 */
export function filterTokens(source: string, tokens: readonly LexToken[]): FilterResult {
	const result = filterMysqlTokens(source, tokens);
	const joined = [];
	for (let index = 0; index < result.tokens.length; index++) {
		const token = result.tokens[index];
		const [or, replace] = [result.tokens[index + 1], result.tokens[index + 2]];
		if (token.kind === 'CREATE' && or?.kind === 'OR' && replace?.kind === 'REPLACE') {
			joined.push({ ...token, end: replace.end, tokenCount: token.tokenCount + or.tokenCount + replace.tokenCount });
			index += 2;
		} else joined.push(token);
	}
	const filtered = joined.map((token, index, all) => {
		const next = all[index + 1]?.kind;
		if (token.kind === 'WITH' && next === 'SYSTEM' && all[index + 2]?.kind === 'VERSIONING') {
			return { ...token, kind: 'WITH_BEFORE_SYSTEM' };
		}
		if (token.kind === 'PERIOD' && (next === 'FOR' || next === 'IF')) return { ...token, kind: 'PERIOD_FOR' };
		if (token.kind === 'FOR' && next === 'SYSTEM_TIME') return { ...token, kind: 'FOR_BEFORE_SYSTEM_TIME' };
		if (token.kind === 'OFFSET' && (all[index + 2]?.kind === 'ROW' || all[index + 2]?.kind === 'ROWS')) {
			return { ...token, kind: 'OFFSET_ROWS' };
		}
		if (token.kind === 'VALUES' && next === '(' && all[index - 1]?.kind === '(') {
			return { ...token, kind: 'VALUES_QUERY' };
		}
		return token;
	});
	return { ...result, tokens: filtered };
}
