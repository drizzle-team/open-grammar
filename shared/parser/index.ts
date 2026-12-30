import type { CstElement } from './types.ts';

export type {
	CheckContext,
	CheckError,
	Dialect,
	FilterResult,
	GrammarCheck,
	GrammarToken,
	RecoveryCosts,
	StatementRange,
} from './dialect.ts';
export { expectedShifts, expectedTerminals, reduceBeforeShift } from './expected.ts';
export { parseWith } from './parse.ts';
export {
	advanceStates,
	type Grammar,
	grammarOf,
	type NodeCallback,
	Parser,
	type ParserSnapshot,
	resolveFallback,
	terminalOf,
	wouldShift,
} from './parser.ts';
export { advanceWithRepairs, findRepair, type Repair, type RepairCosts, repairCostsOf } from './recovery.ts';
export * from './tables.ts';
export type * from './types.ts';

/** The line and the column of an offset, both from 1. A line ends at `\n`, `\r\n` or `\r`. The column counts UTF-16 code units. */
export function lineColumnAt(source: string, offset: number): { line: number; column: number } {
	let line = 1;
	let lineStart = 0;
	const limit = Math.min(offset, source.length);
	for (let index = 0; index < limit; index++) {
		const code = source.charCodeAt(index);
		if (code === 10 || (code === 13 && source.charCodeAt(index + 1) !== 10)) {
			line++;
			lineStart = index + 1;
		}
	}
	return { line, column: offset - lineStart + 1 };
}

/** The source text of a CST element, with the leading trivia of its tokens. */
export function cstText(source: string, element: CstElement): string {
	let text = '';
	// The walk uses its own stack, because some rules, such as `values_clause`, nest once per list item.
	const pending: CstElement[] = [element];
	while (pending.length > 0) {
		const current = pending.pop() as CstElement;
		if (current.type === 'token') {
			for (const trivia of current.leading) text += source.slice(trivia.start, trivia.end);
			text += source.slice(current.start, current.end);
		} else {
			for (let index = current.children.length - 1; index >= 0; index--) pending.push(current.children[index]);
		}
	}
	return text;
}
