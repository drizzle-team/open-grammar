import type { StatementRange } from '../../../shared/parser/dialect.ts';
import type { LexToken } from '../../../shared/parser/types.ts';

/**
 * SHA-256 hash of the upstream file with the rule `stmtmulti` that this splitter follows, after `normalizeSource` in
 * generator/upstream-hash.ts. The path is relative to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'legacy-parser-bcdf276132fe/third_party/libpg_query/grammar/grammar.y':
		'8accaf7c6f9e9081641e6cae92898985215e21fd50714f4accc473505b31c87a',
} as const;

/**
 * Splits the tokens into statements at each `;`, as `stmtmulti` does. A `;` inside parentheses stays in its statement,
 * so that the statement gets the syntax error at the `;`, as in DuckDB. Empty statements between two `;` are returned too.
 * Trivia after the last `;` is not a statement.
 */
export function splitStatements(tokens: readonly LexToken[]): StatementRange[] {
	const ranges: StatementRange[] = [];
	let depth = 0;
	let first = -1;
	let last = -1;
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		if (token.isTrivia) continue;
		if (token.kind === ';' && depth === 0) {
			ranges.push(
				first < 0
					? { start: index, end: index, terminator: index }
					: { start: first, end: last + 1, terminator: index },
			);
			first = -1;
			last = -1;
			continue;
		}
		if (first < 0) first = index;
		last = index;
		if (token.kind === '(') depth++;
		else if (token.kind === ')' && depth > 0) depth--;
	}
	if (first >= 0) ranges.push({ start: first, end: last + 1 });
	return ranges;
}
