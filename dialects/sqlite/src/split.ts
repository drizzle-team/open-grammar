import type { StatementRange } from '../../../shared/parser/dialect.ts';
import type { LexToken } from '../../../shared/parser/types.ts';

/** SHA-256 hash of the upstream file with `sqlite3_complete`, which this splitter follows, after `normalizeSource` in generator/upstream-hash.ts. */
export const upstreamFiles = {
	'complete.c': '9b20996040e8378be81891cdc1c013abce1c56b27c1a3047a9bad01c70dc5d80',
} as const;

const semicolon = 0;
const other = 2;
const tokenNumbers: Readonly<Record<string, number>> = {
	SEMI: semicolon,
	EXPLAIN: 3,
	CREATE: 4,
	TEMP: 5,
	TRIGGER: 6,
	END: 7,
};
const startState = 1;

/**
 * The state machine of `sqlite3_complete`, by token: SEMI, white space, another token, EXPLAIN, CREATE, TEMP, TRIGGER, END.
 * The states are 0 at the start of the text, 1 at the start of a statement, 2 inside a statement, 3 after EXPLAIN,
 * 4 after CREATE, 5 inside a trigger, 6 after a `;` of a trigger, and 7 after `; END` of a trigger.
 */
const transitions = [
	[1, 0, 2, 3, 4, 2, 2, 2],
	[1, 1, 2, 3, 4, 2, 2, 2],
	[1, 2, 2, 2, 2, 2, 2, 2],
	[1, 3, 3, 2, 4, 2, 2, 2],
	[1, 4, 2, 2, 2, 4, 5, 2],
	[6, 5, 5, 5, 5, 5, 5, 5],
	[6, 6, 5, 5, 5, 5, 5, 7],
	[1, 7, 5, 5, 5, 5, 5, 5],
];

/**
 * Splits the tokens into statements at each `;` that ends a statement for `sqlite3_complete`. CREATE [TEMP] TRIGGER, also after
 * EXPLAIN, ends only at `; END ;`, so the `;` of the trigger body stays in its statement. Parentheses do not matter.
 * An empty statement between two `;` is a statement too.
 */
export function splitStatements(tokens: readonly LexToken[]): StatementRange[] {
	const ranges: StatementRange[] = [];
	let state = 0;
	let first = -1;
	let last = -1;
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		if (token.isTrivia) continue;
		state = transitions[state][tokenNumbers[token.kind] ?? other];
		if (token.kind === 'SEMI' && state === startState) {
			ranges.push(
				first < 0
					? { start: index, end: index, terminator: index }
					: { start: first, end: last + 1, terminator: index },
			);
			first = -1;
			continue;
		}
		if (first < 0) first = index;
		last = index;
	}
	if (first >= 0) ranges.push({ start: first, end: last + 1 });
	return ranges;
}
