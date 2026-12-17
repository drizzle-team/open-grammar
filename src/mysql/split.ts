import type { StatementRange } from '../core/dialect.ts';
import type { LexToken } from '../core/types.ts';
import { skippedVersionComments } from './lexer.ts';

const programKinds = new Set(['PROCEDURE', 'FUNCTION', 'TRIGGER', 'EVENT']);
/** The words of an account name after DEFINER =. */
const accountParts = new Set(['TEXT_STRING', 'IDENT', 'USER_VARIABLE', 'AT_SIGN', 'CURRENT_USER', '(', ')']);
/** The block statements that end with END and their own word: END IF, END LOOP, END WHILE, END REPEAT, END CASE. */
const blockWords = new Set(['IF', 'LOOP', 'WHILE', 'REPEAT', 'CASE']);
/**
 * The tokens after which `IF (` and `REPEAT (` are a function call and not a statement: an operator, a separator and the
 * keywords that an expression can follow.
 */
const expressionStarts = new Set([
	'(', ',', '=', '<', '>', '+', '-', '*', '/', '%', '^', 'NULL_SAFE_EQUAL', 'NOT_EQUAL', 'LESS_OR_EQUAL', 'GREATER_OR_EQUAL',
	'SHIFT_LEFT', 'SHIFT_RIGHT', 'ASSIGN', 'AND_OPERATOR', 'OR_OPERATOR', 'CONCAT_OPERATOR', 'NOT_OPERATOR', 'AMPERSAND',
	'VERTICAL_BAR', 'TILDE', 'JSON_EXTRACT_OPERATOR', 'JSON_UNQUOTE_OPERATOR', 'SELECT', 'WHERE', 'HAVING', 'ON', 'AND', 'OR',
	'XOR', 'NOT', 'NOT2', 'BY', 'RETURN', 'DEFAULT', 'WHEN', 'IN', 'VALUES', 'VALUE', 'INTERVAL', 'IS', 'LIKE', 'BETWEEN',
	'DIV', 'MOD', 'EXISTS', 'ALL', 'DISTINCT', 'DISTINCTROW', 'ANY', 'SOME', 'REGEXP', 'RLIKE', 'ESCAPE', 'LIMIT', 'OFFSET',
	'UNTIL', 'ELSEIF', 'WHILE', 'BINARY',
]);
/** The tokens after which a statement starts. IF EXISTS and IF NOT EXISTS after another word belong to that statement. */
const statementStarts = new Set([';', ':', 'BEGIN', 'THEN', 'ELSE', 'LOOP', 'REPEAT', 'DO', ')']);

/**
 * Splits the tokens into statements. A statement ends at `;`, and after a DELIMITER line of the mysql client also at
 * its delimiter. A program body of CREATE PROCEDURE, FUNCTION, TRIGGER or EVENT and of ALTER EVENT holds `;` between
 * its statements, so in such a statement a `;` inside BEGIN ... END, IF ... END IF, CASE ... END, LOOP, WHILE and
 * REPEAT does not end it. The client delimiter always ends a statement. An empty statement between two terminators is
 * a statement too.
 */
export function splitStatements(tokens: readonly LexToken[]): StatementRange[] {
	const ranges: StatementRange[] = [];
	let index = 0;
	for (;;) {
		const triviaStart = index;
		while (index < tokens.length && tokens[index].isTrivia) index++;
		if (index >= tokens.length) {
			// A later server reads a version comment that the lexer skips as SQL, so the comments after the last
			// statement that hold one are an empty statement of their own.
			if (tokens.slice(triviaStart).some((token) => skippedVersionComments.has(token))) ranges.push({ start: tokens.length, end: tokens.length });
			break;
		}
		const first = index;
		if (isTerminator(tokens[first].kind)) {
			ranges.push({ start: first, end: first, terminator: first });
			index++;
			continue;
		}
		const end = statementEnd(tokens, first);
		ranges.push(end.terminator < 0 ? { start: first, end: end.last + 1 } : { start: first, end: end.last + 1, terminator: end.terminator });
		if (end.terminator < 0) break;
		index = end.terminator + 1;
	}
	return ranges;
}

function isTerminator(kind: string): boolean {
	return kind === ';' || kind === 'CLIENT_DELIMITER';
}

/** The last token of the statement that starts at `first`, and its terminator, or -1 at the end of the input. */
function statementEnd(tokens: readonly LexToken[], first: number): { last: number; terminator: number } {
	const isProgram = startsProgram(tokens, first);
	/** The open blocks. A CASE expression is `expression`, so that THEN and ELSE in it do not start a statement. */
	const blocks: ('block' | 'expression')[] = [];
	let last = first;
	let previous = ';';
	for (let index = first; index < tokens.length; index++) {
		const token = tokens[index];
		if (token.isTrivia) continue;
		const kind = token.kind;
		if (kind === 'CLIENT_DELIMITER' || (kind === ';' && blocks.length === 0)) return { last, terminator: index };
		last = index;
		if (isProgram) {
			const next = nextToken(tokens, index);
			// END ends a block after the `;` of its last statement, directly after BEGIN, or before the word of its block, as in
			// UNTIL x END REPEAT, and ends a CASE expression after its last value. Elsewhere END is a name, such as a
			// parameter named end.
			const endsBlock = previous === ';' || previous === 'BEGIN' || blocks[blocks.length - 1] === 'expression' || (next >= 0 && blockWords.has(tokens[next].kind));
			if (kind === 'END' && endsBlock) {
				blocks.pop();
				if (next >= 0 && blockWords.has(tokens[next].kind)) {
					last = index = next;
					previous = tokens[next].kind;
					continue;
				}
			} else if (kind === 'BEGIN' && previous !== 'XA') {
				blocks.push('block');
			} else if (kind === 'CASE') {
				blocks.push(startsStatement(previous, blocks) ? 'block' : 'expression');
			} else if (kind === 'LOOP' || kind === 'WHILE') {
				blocks.push('block');
			} else if ((kind === 'IF' || kind === 'REPEAT') && opensBlock(previous, next < 0 ? '' : tokens[next].kind, blocks)) {
				blocks.push('block');
			}
		}
		previous = kind;
	}
	return { last, terminator: -1 };
}

function startsStatement(previous: string, blocks: readonly string[]): boolean {
	if (previous === 'THEN' || previous === 'ELSE') return blocks[blocks.length - 1] !== 'expression';
	return statementStarts.has(previous);
}

/**
 * IF and REPEAT are statements, and also functions before `(`. IF before EXISTS or NOT after a word that is no start
 * of a statement is the IF EXISTS of that statement.
 */
function opensBlock(previous: string, next: string, blocks: readonly string[]): boolean {
	if (startsStatement(previous, blocks)) return true;
	if ((previous === 'THEN' || previous === 'ELSE') && blocks[blocks.length - 1] === 'expression') return false;
	if (next === '(') return !expressionStarts.has(previous);
	if (next === 'EXISTS' || next === 'NOT') return false;
	return !expressionStarts.has(previous);
}

/** CREATE or ALTER, an optional `DEFINER = account` and AGGREGATE, then PROCEDURE, FUNCTION, TRIGGER or EVENT. */
function startsProgram(tokens: readonly LexToken[], first: number): boolean {
	if (tokens[first].kind !== 'CREATE' && tokens[first].kind !== 'ALTER') return false;
	let index = nextToken(tokens, first);
	if (index >= 0 && tokens[index].kind === 'DEFINER') {
		index = nextToken(tokens, index);
		if (index >= 0 && tokens[index].kind === '=') index = nextToken(tokens, index);
		// The user part of the account can be a keyword, as in `DEFINER = event@localhost`.
		if (index >= 0) index = nextToken(tokens, index);
		while (index >= 0 && accountParts.has(tokens[index].kind)) index = nextToken(tokens, index);
	}
	if (index >= 0 && tokens[index].kind === 'AGGREGATE') index = nextToken(tokens, index);
	return index >= 0 && programKinds.has(tokens[index].kind);
}

function nextToken(tokens: readonly LexToken[], index: number): number {
	let next = index + 1;
	while (next < tokens.length && tokens[next].isTrivia) next++;
	return next < tokens.length ? next : -1;
}
