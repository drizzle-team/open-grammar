import type { LexToken } from '../../../shared/parser/types.ts';

/**
 * SHA-256 hash of the upstream file with the rules that this splitter follows
 * (stmtmulti, opt_routine_body, routine_body_stmt_list), after `normalizeSource` in generator/upstream-hash.ts.
 */
export const upstreamFiles = {
	'gram.y': '46c92ee2bc7700977713fe109dceb6f0760e3ae89a4fc25cb89fce25fdd581d5',
} as const;

export interface StatementRange {
	/** The index of the first non-trivia token of the statement. */
	readonly start: number;
	/** The index after the last non-trivia token before the terminator. Equal to `start` for an empty statement. */
	readonly end: number;
	/** The index of the ";" that ends the statement. Absent for a last statement without one. */
	readonly terminator?: number;
}

/** What the splitter knows about the statement that it reads at the moment. */
interface StatementState {
	/** Progress through CREATE [OR REPLACE] FUNCTION|PROCEDURE: 0 at the start, 1 after CREATE, 2 after OR, 3 after REPLACE, -1 for another statement. */
	prefix: number;
	isRoutine: boolean;
	parenthesisDepth: number;
}

function createState(): StatementState {
	return { prefix: 0, isRoutine: false, parenthesisDepth: 0 };
}

function advancePrefix(state: StatementState, kind: string): void {
	switch (state.prefix) {
		case 0:
			state.prefix = kind === 'CREATE' ? 1 : -1;
			return;
		case 1:
			if (kind === 'OR') {
				state.prefix = 2;
				return;
			}
			break;
		case 2:
			state.prefix = kind === 'REPLACE' ? 3 : -1;
			return;
		case 3:
			break;
		default:
			return;
	}
	state.isRoutine = kind === 'FUNCTION' || kind === 'PROCEDURE';
	state.prefix = -1;
}

/**
 * Splits a token list into statements at each ";" outside parentheses.
 * A ";" inside a SQL-standard function body (BEGIN ATOMIC ... END) does not split.
 *
 * In gram.y, END cannot start a statement, so the END of a body is the END that comes directly
 * after ATOMIC or after a ";" of the body. Any other END, for example of CASE, is inside a statement of the body.
 * A body is only recognized in CREATE [OR REPLACE] FUNCTION or PROCEDURE, the only statements that have one.
 *
 * Empty statements between two ";" are returned too. Trivia after the last ";" is not a statement.
 */
export function splitStatements(tokens: readonly LexToken[]): StatementRange[] {
	const ranges: StatementRange[] = [];
	const outerStatements: StatementState[] = [];
	let state = createState();
	let isAtBodyStatementStart = false;
	let first = -1;
	let last = -1;

	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		if (token.isTrivia) {
			continue;
		}
		const kind = token.kind;
		const isInBody = outerStatements.length > 0;

		if (kind === ';') {
			if (isInBody) {
				state = createState();
				isAtBodyStatementStart = true;
				last = index;
				continue;
			}
			if (state.parenthesisDepth === 0) {
				ranges.push(
					first < 0
						? { start: index, end: index, terminator: index }
						: { start: first, end: last + 1, terminator: index },
				);
				first = -1;
				last = -1;
				state = createState();
				continue;
			}
		}

		if (first < 0) {
			first = index;
		}
		last = index;

		if (isInBody && isAtBodyStatementStart && kind === 'END_P') {
			const outer = outerStatements.pop() as StatementState;
			state = outer;
			isAtBodyStatementStart = false;
			continue;
		}
		isAtBodyStatementStart = false;

		if (kind === 'BEGIN_P' && state.isRoutine) {
			const atomic = nextNonTrivia(tokens, index + 1);
			if (atomic >= 0 && tokens[atomic].kind === 'ATOMIC') {
				outerStatements.push(state);
				state = createState();
				isAtBodyStatementStart = true;
				index = atomic;
				last = atomic;
				continue;
			}
		}

		advancePrefix(state, kind);
		if (kind === '(') {
			state.parenthesisDepth++;
		} else if (kind === ')' && state.parenthesisDepth > 0) {
			state.parenthesisDepth--;
		}
	}

	if (first >= 0) {
		ranges.push({ start: first, end: last + 1 });
	}
	return ranges;
}

function nextNonTrivia(tokens: readonly LexToken[], index: number): number {
	while (index < tokens.length) {
		if (!tokens[index].isTrivia) {
			return index;
		}
		index++;
	}
	return -1;
}
