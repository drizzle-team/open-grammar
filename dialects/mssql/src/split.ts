import type { StatementRange } from '../../../shared/parser/dialect.ts';
import { advanceStates, type Grammar, grammarOf, terminalOf, wouldShift } from '../../../shared/parser/parser.ts';
import { endSymbol } from '../../../shared/parser/tables.ts';
import type { LexToken } from '../../../shared/parser/types.ts';
import { tables } from './generated/tables.ts';
import { filterTokens } from './token-filter.ts';

export const mssqlGrammar: Grammar = grammarOf(tables);

/** The kinds that start a statement after a syntax error, where the splitter starts the next statement. */
const restartKinds: ReadonlySet<string> = new Set([
	'SELECT',
	'INSERT',
	'UPDATE',
	'DELETE',
	'MERGE',
	'CREATE',
	'ALTER',
	'DROP',
	'DECLARE',
	'SET',
	'EXEC',
	'EXECUTE',
	'IF',
	'WHILE',
	'BEGIN',
	'PRINT',
	'RETURN',
	'USE',
	'GRANT',
	'REVOKE',
	'DENY',
	'TRUNCATE',
	'WITH_CTE',
	'GO',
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
		while (
			count < tokens.length && tokens[count].kind === 'whitespace'
			&& !/[\r\n]/.test(source.slice(tokens[count].start, tokens[count].end))
		) count++;
		if (count < tokens.length && tokens[count].kind === 'INTEGER') end = count + 1;
		ranges.push({ start: index, end });
		index = end - 1;
	}
	flush();
	return ranges;
}

/** Splits the tokens of one batch, given as their indexes into `tokens`. */
function splitBatch(
	source: string,
	tokens: readonly LexToken[],
	indexes: readonly number[],
	ranges: StatementRange[],
): void {
	const batchTokens = indexes.map((index) => tokens[index]);
	const grammarTokens = filterTokens(source, batchTokens).tokens;
	const terminals = grammarTokens.map((token) => terminalOf(mssqlGrammar, token.kind));
	let states: number[] = [0];
	/** The stack that a token runs on, which becomes the stack when the token shifts. */
	let trial: number[] = [];
	let depth = 1;
	/** The grammar token where the current statement starts. */
	let first = 0;
	const lexStart = (position: number) => indexes[grammarTokens[position].tokenIndex];
	const lexEnd = (position: number) => {
		const token = grammarTokens[position];
		return indexes[token.tokenIndex + token.tokenCount - 1] + 1;
	};
	const close = (end: number, terminator?: number): void => {
		if (end > first) {
			ranges.push(
				terminator === undefined
					? { start: lexStart(first), end: lexEnd(end - 1) }
					: { start: lexStart(first), end: lexEnd(end - 1), terminator: lexStart(terminator) },
			);
		} else if (terminator !== undefined) {
			ranges.push({ start: lexStart(terminator), end: lexStart(terminator), terminator: lexStart(terminator) });
		}
		states.length = 1;
		depth = 1;
	};
	const isTerminator = (position: number) =>
		grammarTokens[position].kind === ';' || grammarTokens[position].kind === 'PROCEDURE_SEMICOLON';
	const kindAt = (position: number): string | undefined => grammarTokens[position]?.kind;
	/** A procedure and a trigger take the rest of the batch as their body. */
	const isModuleWithBody = (start: number): boolean => {
		let position = start;
		if (kindAt(position) === 'CREATE' && kindAt(position + 1) === 'OR' && kindAt(position + 2) === 'ALTER') {
			position += 3;
		} else if (kindAt(position) === 'CREATE' || kindAt(position) === 'ALTER') position++;
		else return false;
		const kind = kindAt(position);
		return kind === 'PROC' || kind === 'PROCEDURE' || kind === 'TRIGGER';
	};
	/** The change of the count of open blocks at a token: BEGIN of a block and CASE open one, END closes one. */
	const blockStep = (position: number): number => {
		const kind = kindAt(position);
		if (kind === 'CASE') return 1;
		if (kind === 'END') return -1;
		if (kind !== 'BEGIN') return 0;
		const next = kindAt(position + 1);
		return next === 'TRAN' || next === 'TRANSACTION' || next === 'DISTRIBUTED' || next === 'DIALOG'
				|| next === 'CONVERSATION'
			? 0
			: 1;
	};
	/**
	 * Where a statement with a syntax error at `position` ends when the error stands inside a block: after the END that
	 * closes the blocks open there, with END TRY, the CATCH block after it and an ELSE after it. -1 when no block is open
	 * at the error, or when the batch has no END for it, as while a person types the block.
	 */
	const endOfOpenBlocks = (start: number, position: number): number => {
		let depth = 0;
		for (let index = start; index < position; index++) depth = Math.max(0, depth + blockStep(index));
		if (depth === 0) return -1;
		for (let index = position; index < grammarTokens.length; index++) {
			depth += blockStep(index);
			if (depth > 0) continue;
			let after = index + 1;
			const isTry = kindAt(after) === 'TRY';
			if (isTry || kindAt(after) === 'CATCH') after++;
			const isElse = kindAt(after) === 'ELSE';
			if (isElse) after++;
			if (kindAt(after) === 'BEGIN' && blockStep(after) > 0 && (isElse || (isTry && kindAt(after + 1) === 'CATCH'))) {
				index = after - 1;
				continue;
			}
			return isElse ? after + 1 : after;
		}
		return -1;
	};
	let position = 0;
	while (position < grammarTokens.length) {
		const terminal = terminals[position];
		for (let index = 0; index < depth; index++) trial[index] = states[index];
		const shifted = advanceStates(tables, trial, depth, terminal);
		if (shifted >= 0) {
			[states, trial] = [trial, states];
			depth = shifted;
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
		if (isModuleWithBody(first)) {
			close(grammarTokens.length);
			first = position = grammarTokens.length;
			continue;
		}
		const blockEnd = endOfOpenBlocks(first, position);
		if (blockEnd < 0 && position > first && restartKinds.has(grammarTokens[position].kind)) {
			close(position);
			first = position;
			continue;
		}
		let next = blockEnd >= 0 ? blockEnd : position === first ? position + 1 : position;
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
