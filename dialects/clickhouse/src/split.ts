import type { StatementRange } from '../../../shared/parser/dialect.ts';
import type { LexToken } from '../../../shared/parser/types.ts';
import { insertDataKind } from './lexer.ts';

/**
 * Splits the tokens into statements as clickhouse-client does: a statement ends at `;` or `\G`, and an INSERT with
 * inline data ends after its data, which the lexer gives as one token. A `;` directly after the data is the terminator
 * of that INSERT. An empty statement between two terminators is a statement too.
 */
export function splitStatements(tokens: readonly LexToken[]): StatementRange[] {
	const ranges: StatementRange[] = [];
	let first = -1;
	let last = -1;
	let hasData = false;
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		if (token.isTrivia) continue;
		const isTerminator = token.kind === ';' || token.kind === 'VERTICAL_DELIMITER';
		if (isTerminator) {
			ranges.push(
				first < 0
					? { start: index, end: index, terminator: index }
					: { start: first, end: last + 1, terminator: index },
			);
			first = -1;
			hasData = false;
			continue;
		}
		if (hasData) {
			ranges.push({ start: first, end: last + 1 });
			first = -1;
			hasData = false;
		}
		if (first < 0) first = index;
		last = index;
		if (token.kind === insertDataKind) hasData = true;
	}
	if (first >= 0) ranges.push({ start: first, end: last + 1 });
	return ranges;
}
