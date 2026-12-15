import { expectedTerminals, reduceBeforeShift } from '../../core/expected.ts';
import { advanceStates, grammarOf, terminalOf } from '../../core/parser.ts';
import { advanceWithRepairs, repairCostsOf } from '../../core/recovery.ts';
import { actionFor, endSymbol, errorAction, nonterminalsWithGoto } from '../../core/tables.ts';
import type { LexToken } from '../../core/types.ts';
import { postgresDialect } from '../dialect.ts';
import { keywords } from '../generated/keywords.ts';
import { tokenize, tokenValue } from '../lexer.ts';
import { splitStatements } from '../split.ts';
import { lookaheadKind } from '../token-filter.ts';
import { keywordCategoryRules, nameMarks, schemaKeywordTokens } from './marks.ts';
import type { NamePosition, SyntaxCompletion, TextRange } from './types.ts';

const tables = postgresDialect.tables;
const grammar = grammarOf(tables);
const costs = repairCostsOf(tables, postgresDialect.recovery as NonNullable<typeof postgresDialect.recovery>);
const maxRepairs = 5;
const identifierTerminal = terminalOf(grammar, 'IDENT');

/** The source token kinds whose grammar token the filter decides from the next token. */
const pendingKinds: ReadonlySet<string> = new Set(['FORMAT', 'NOT', 'NULLS_P', 'WITH', 'WITHOUT']);
/** The lookahead tokens of the filter and the source token that they come from. */
const lookaheadSources: Readonly<Record<string, string>> = {
	FORMAT_LA: 'FORMAT',
	NOT_LA: 'NOT',
	NULLS_LA: 'NULLS_P',
	WITH_LA: 'WITH',
	WITHOUT_LA: 'WITHOUT',
};
const keywordTexts = new Map(keywords.map((keyword) => [keyword.token, keyword.name.toUpperCase()]));

/** The statement at the cursor and the word that the cursor touches. */
export interface Cursor {
	readonly source: string;
	readonly offset: number;
	readonly replace: TextRange;
	readonly prefix: string;
	/** The non-trivia tokens of the statement at the cursor, before the replace range. */
	readonly before: readonly LexToken[];
	/** The range of the statement at the cursor with its terminator. It always contains the replace range. */
	readonly statement: TextRange;
}

function isWordToken(token: LexToken): boolean {
	return token.tokenClass === 'identifier' || token.tokenClass === 'keyword';
}

function isNameToken(token: LexToken): boolean {
	return isWordToken(token) || token.tokenClass === 'quoted_identifier';
}

/** The non-trivia tokens and the terminator of the statement that contains the offset. */
function statementAt(tokens: readonly LexToken[], offset: number): { tokens: LexToken[]; terminator?: LexToken } {
	for (const range of splitStatements(tokens)) {
		const terminator = range.terminator !== undefined ? tokens[range.terminator] : undefined;
		if (terminator !== undefined && terminator.end <= offset) continue;
		const statementTokens: LexToken[] = [];
		for (let index = range.start; index < range.end; index++) {
			if (!tokens[index].isTrivia) statementTokens.push(tokens[index]);
		}
		return { tokens: statementTokens, terminator };
	}
	return { tokens: [] };
}

export function cursorAt(source: string, offset: number): Cursor {
	const tokens = tokenize(source).tokens;
	let replace: TextRange = { start: offset, end: offset };
	for (const token of tokens) {
		if (token.start >= offset) break;
		if (token.end >= offset && isWordToken(token)) replace = { start: token.start, end: token.end };
	}
	const statement = statementAt(tokens, replace.start);
	const before = statement.tokens.filter((token) => token.end <= replace.start);
	const first = statement.tokens[0];
	const last = statement.terminator ?? statement.tokens[statement.tokens.length - 1];
	const range = {
		start: first !== undefined ? Math.min(first.start, replace.start) : replace.start,
		end: last !== undefined ? Math.max(last.end, replace.end) : replace.end,
	};
	return { source, offset, replace, prefix: source.slice(replace.start, offset), before, statement: range };
}

interface Stack {
	readonly states: number[];
	readonly depth: number;
}

function feed(source: string, tokens: readonly LexToken[]): Stack {
	const filtered = postgresDialect.filterTokens(source, tokens).tokens;
	const terminals = filtered.map((token) => terminalOf(grammar, token.kind));
	return advanceWithRepairs(tables, [0], 1, terminals, costs, maxRepairs);
}

function shift(stack: Stack, kind: string): Stack | null {
	const states = stack.states.slice(0, stack.depth);
	const depth = advanceStates(tables, states, stack.depth, terminalOf(grammar, kind));
	return depth < 0 ? null : { states, depth };
}

/** One terminal that the grammar accepts at the cursor, and the stack from which it is shifted. */
interface Expected {
	readonly terminal: number;
	readonly stack: Stack;
}

/**
 * The expected set at the cursor. When the last token waits for its next token in the filter,
 * each candidate is tried with the form of the pending token that the candidate gives it.
 */
function expectedAtCursor(stack: Stack, pendingKind: string | null): Expected[] {
	if (pendingKind === null) return expectedTerminals(tables, stack.states, stack.depth).map((terminal) => ({ terminal, stack }));
	const result: Expected[] = [];
	const forms = new Set([pendingKind, ...Object.keys(lookaheadSources).filter((kind) => lookaheadSources[kind] === pendingKind)]);
	for (const form of forms) {
		const after = shift(stack, form);
		if (after === null) continue;
		for (const terminal of expectedTerminals(tables, after.states, after.depth)) {
			const name = tables.symbolNames[terminal];
			if (lookaheadKind(pendingKind, lookaheadSources[name] ?? name) === form) result.push({ terminal, stack: after });
		}
	}
	return result;
}

const categoryOnlyStates = new Map<number, boolean>();

/** True when the state after a keyword shift can only turn the keyword into a name. */
function isCategoryOnlyState(state: number): boolean {
	let result = categoryOnlyStates.get(state);
	if (result === undefined) {
		result = true;
		for (let terminal = 0; terminal < tables.terminalCount && result; terminal++) {
			const action = actionFor(tables, state, terminal);
			if (action === errorAction) continue;
			if (action > 0 || !keywordCategoryRules.has(tables.symbolNames[tables.r1[-action]])) result = false;
		}
		categoryOnlyStates.set(state, result);
	}
	return result;
}

function isNameOnlyKeyword(expected: Expected): boolean {
	const states = expected.stack.states.slice(0, expected.stack.depth);
	const depth = advanceStates(tables, states, expected.stack.depth, expected.terminal);
	return depth > 0 && isCategoryOnlyState(states[depth - 1]);
}

/** The name positions from the gotos of the state that an identifier would be shifted from. */
function positionsAt(stack: Stack, previousKind: string | undefined): NamePosition[] {
	const states = stack.states.slice(0, stack.depth);
	const depth = reduceBeforeShift(tables, states, stack.depth, identifierTerminal);
	if (depth < 0) return [];
	const found = new Set<NamePosition>();
	for (const symbol of nonterminalsWithGoto(tables, states[depth - 1])) {
		const marks = nameMarks[tables.symbolNames[symbol]];
		if (marks !== undefined) for (const mark of marks) found.add(mark);
	}
	if (found.size > 1) found.delete('name');
	if (found.size === 1 && found.has('name') && previousKind !== undefined && schemaKeywordTokens.has(previousKind)) return ['schema'];
	return [...found];
}

/** The dotted names directly before the cursor, and the index of the first of them in `before`. */
function qualifierOf(cursor: Cursor): { names: string[]; start: number } {
	const before = cursor.before;
	const names: string[] = [];
	let index = before.length;
	while (index >= 2 && before[index - 1].kind === '.' && isNameToken(before[index - 2])) {
		names.unshift(tokenValue(cursor.source, before[index - 2]));
		index -= 2;
	}
	return { names, start: index };
}

export interface SyntaxAnalysis extends SyntaxCompletion {
	readonly cursor: Cursor;
}

/** Feeds the tokens before the cursor. A last token that waits for its next token in the filter is not fed. */
function feedBefore(source: string, before: readonly LexToken[]): { stack: Stack; pendingKind: string | null } {
	const last = before[before.length - 1];
	if (last !== undefined && pendingKinds.has(last.kind)) return { stack: feed(source, before.slice(0, -1)), pendingKind: last.kind };
	return { stack: feed(source, before), pendingKind: null };
}

export function analyzeSyntax(source: string, offset: number): SyntaxAnalysis {
	const cursor = cursorAt(source, offset);
	const last = cursor.before[cursor.before.length - 1];
	const { stack, pendingKind } = feedBefore(source, cursor.before);
	const qualifier = qualifierOf(cursor);

	let positionStack: Stack | null = stack;
	if (qualifier.names.length > 0) positionStack = feed(source, cursor.before.slice(0, qualifier.start));
	else if (pendingKind !== null) positionStack = shift(stack, lookaheadKind(pendingKind, 'IDENT'));
	const previous = qualifier.names.length > 0 ? cursor.before[qualifier.start - 1] : last;
	const positions = positionStack === null ? [] : positionsAt(positionStack, previous?.kind);

	const found = new Set<string>();
	for (const expected of expectedAtCursor(stack, pendingKind)) {
		const name = tables.symbolNames[expected.terminal];
		const isLookahead = lookaheadSources[name] !== undefined;
		const text = keywordTexts.get(lookaheadSources[name] ?? name);
		if (text === undefined || found.has(text)) continue;
		if (positions.length > 0 && !isLookahead && isNameOnlyKeyword(expected)) continue;
		found.add(text);
	}
	return {
		cursor,
		replace: cursor.replace,
		prefix: cursor.prefix,
		qualifier: qualifier.names,
		keywords: [...found].sort(),
		positions,
	};
}

/**
 * The expected set at an offset of the source: the kinds of the source tokens that can come next after
 * the tokens of the statement that end at or before the offset. A lookahead token of the filter is given
 * as its source kind, and terminals that the lexer never produces are left out. For a syntax error,
 * pass the start of the error.
 */
export function expectedAt(source: string, offset: number): string[] {
	const statement = statementAt(tokenize(source).tokens, offset);
	const { stack, pendingKind } = feedBefore(
		source,
		statement.tokens.filter((token) => token.end <= offset),
	);
	const found = new Set<number>();
	for (const expected of expectedAtCursor(stack, pendingKind)) {
		const name = tables.symbolNames[expected.terminal];
		const terminal = lookaheadSources[name] !== undefined ? terminalOf(grammar, lookaheadSources[name]) : expected.terminal;
		if (terminal !== endSymbol && costs.insertion[terminal] === Infinity) continue;
		found.add(terminal);
	}
	return [...found].sort((left, right) => left - right).map((terminal) => tables.symbolNames[terminal]);
}
