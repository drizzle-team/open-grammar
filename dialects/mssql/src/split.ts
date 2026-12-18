import type { StatementRange } from '../../../shared/parser/dialect.ts';
import { advanceStates, grammarOf, terminalOf, wouldShift, type Grammar } from '../../../shared/parser/parser.ts';
import { endSymbol } from '../../../shared/parser/tables.ts';
import type { LexToken } from '../../../shared/parser/types.ts';
import { tables } from './generated/tables.ts';
import { filterTokens } from './token-filter.ts';

export const mssqlGrammar: Grammar = grammarOf(tables);

/** The kinds that start a statement after a syntax error, where the splitter starts the next statement. */
const restartKinds: ReadonlySet<string> = new Set([
	'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'MERGE', 'CREATE', 'ALTER', 'DROP', 'DECLARE', 'SET', 'EXEC', 'EXECUTE', 'IF', 'WHILE', 'BEGIN', 'PRINT', 'RETURN',
	'USE', 'GRANT', 'REVOKE', 'DENY', 'TRUNCATE', 'WITH_CTE', 'GO',
]);

/**
 * Splits SQL Server text into statements, as Management Studio runs them: GO at the start of a line ends a batch and is a
 * statement of its own with its count. Inside a batch, `;` is optional, and a statement ends where the next token
 * cannot continue it. The splitter runs the token filter over the batch and the tables of the grammar as a recognizer,
 * so its statements are the statements of the grammar. The parse of a statement alone then reads the same tokens, and a
 * statement keeps its tree after an edit of another statement.
 *
 * After a syntax error, the statement runs to the next `;` or to the next word that starts a statement.
 */
export function splitStatements(tokens: readonly LexToken[], source: string): StatementRange[] {
	const ranges: StatementRange[] = [];
	let batch: number[] = [];
	const flush = (): void => {
		if (batch.length > 0) splitBatch(source, tokens, batch, ranges);
		batch = [];
	};
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		if (token.isTrivia) continue;
		if (token.kind !== 'GO') {
			batch.push(index);
			continue;
		}
		flush();
		let end = index + 1;
		let count = end;
		while (count < tokens.length && tokens[count].kind === 'whitespace' && !/[\r\n]/.test(source.slice(tokens[count].start, tokens[count].end))) count++;
		if (count < tokens.length && tokens[count].kind === 'INTEGER') end = count + 1;
		ranges.push({ start: index, end });
		index = end - 1;
	}
	flush();
	return ranges;
}

/** Splits the tokens of one batch, given as their indexes into `tokens`. */
function splitBatch(source: string, tokens: readonly LexToken[], indexes: readonly number[], ranges: StatementRange[]): void {
	const batchTokens = indexes.map((index) => tokens[index]);
	const grammarTokens = filterTokens(source, batchTokens).tokens;
	const terminals = grammarTokens.map((token) => terminalOf(mssqlGrammar, token.kind));
	const states: number[] = [0];
	let depth = 1;
	/** The grammar token where the current statement starts. */
	let first = 0;
	const lexStart = (position: number) => indexes[grammarTokens[position].tokenIndex];
	const lexEnd = (position: number) => {
		const token = grammarTokens[position];
		return indexes[token.tokenIndex + token.tokenCount - 1] + 1;
	};
	const close = (end: number, terminator?: number): void => {
		if (end > first) ranges.push(terminator === undefined ? { start: lexStart(first), end: lexEnd(end - 1) } : { start: lexStart(first), end: lexEnd(end - 1), terminator: lexStart(terminator) });
		else if (terminator !== undefined) ranges.push({ start: lexStart(terminator), end: lexStart(terminator), terminator: lexStart(terminator) });
		states.length = 1;
		depth = 1;
	};
	const isTerminator = (position: number) => grammarTokens[position].kind === ';' || grammarTokens[position].kind === 'PROCEDURE_SEMICOLON';
	let position = 0;
	while (position < grammarTokens.length) {
		const terminal = terminals[position];
		if (wouldShift(tables, states, depth, terminal)) {
			depth = advanceStates(tables, states, depth, terminal);
			position++;
			continue;
		}
		if (position > first && wouldShift(tables, states, depth, endSymbol)) {
			if (isTerminator(position)) {
				close(position, position);
				position++;
			} else {
				close(position);
			}
			first = position;
			continue;
		}
		if (position === first && isTerminator(position)) {
			close(position, position);
			position++;
			first = position;
			continue;
		}
		// A syntax error: the statement runs to the next terminator or to the next word that starts a statement.
		let next = position === first ? position + 1 : position;
		if (position > first && restartKinds.has(grammarTokens[position].kind)) {
			close(position);
			first = position;
			continue;
		}
		while (next < grammarTokens.length && !isTerminator(next) && !restartKinds.has(grammarTokens[next].kind)) next++;
		if (next < grammarTokens.length && isTerminator(next)) {
			close(next, next);
			position = next + 1;
		} else {
			close(next);
			position = next;
		}
		first = position;
	}
	if (grammarTokens.length > first) close(grammarTokens.length);
}
