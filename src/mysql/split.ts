import type { StatementRange } from '../core/dialect.ts';
import type { LexToken } from '../core/types.ts';

/** The words after which a statement of a program body starts, so that IF, LOOP, WHILE and REPEAT open a block there. */
const bodyStatementStarts = new Set([';', ':', ')', 'BEGIN', 'THEN', 'ELSE', 'DO', 'LOOP', 'REPEAT', 'ROW']);
const blockStatements = new Set(['IF', 'LOOP', 'WHILE', 'REPEAT']);
const programKinds = new Set(['PROCEDURE', 'FUNCTION', 'TRIGGER', 'EVENT']);

/**
 * Splits the tokens into statements. A statement ends at `;`, and after a DELIMITER line of the mysql client also at
 * its delimiter. A program body of CREATE PROCEDURE, FUNCTION, TRIGGER or EVENT and of ALTER EVENT holds `;` between
 * its statements, so in such a statement a `;` inside BEGIN ... END, IF ... END IF, CASE ... END, LOOP, WHILE and
 * REPEAT does not end it. The client delimiter always ends a statement. An empty statement between two terminators is
 * a statement too.
 */
export function splitStatements(tokens: readonly LexToken[]): StatementRange[] {
	const ranges: StatementRange[] = [];
	let first = -1;
	let last = -1;
	let isProgram = false;
	let isProgramKnown = false;
	let depth = 0;
	let previousKind = ';';
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		if (token.isTrivia) continue;
		const kind = token.kind;
		const isTerminator = kind === 'CLIENT_DELIMITER' || (kind === ';' && depth === 0);
		if (isTerminator) {
			ranges.push(first < 0 ? { start: index, end: index, terminator: index } : { start: first, end: last + 1, terminator: index });
			first = -1;
			isProgram = false;
			isProgramKnown = false;
			depth = 0;
			previousKind = ';';
			continue;
		}
		if (first < 0) {
			first = index;
			isProgramKnown = kind !== 'CREATE' && kind !== 'ALTER';
		} else if (!isProgramKnown) {
			if (programKinds.has(kind)) {
				isProgram = true;
				isProgramKnown = true;
			} else if (kind === '(' || kind === 'BEGIN' || kind === 'AS' || kind === 'SELECT') {
				isProgramKnown = true;
			}
		}
		if (isProgram) {
			if (kind === 'END') {
				if (depth > 0) depth--;
				const next = nextTokenIndex(tokens, index);
				if (next < tokens.length && (tokens[next].kind === 'CASE' || blockStatements.has(tokens[next].kind))) {
					last = index = next;
					previousKind = tokens[next].kind;
					continue;
				}
			} else if (kind === 'BEGIN' || kind === 'CASE' || (blockStatements.has(kind) && bodyStatementStarts.has(previousKind))) {
				depth++;
			}
		}
		last = index;
		previousKind = kind;
	}
	if (first >= 0) ranges.push({ start: first, end: last + 1 });
	return ranges;
}

function nextTokenIndex(tokens: readonly LexToken[], index: number): number {
	let next = index + 1;
	while (next < tokens.length && tokens[next].isTrivia) next++;
	return next;
}
