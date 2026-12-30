import { maxRepairsPerStatement } from './dialect-parser.ts';
import type { Dialect } from './dialect.ts';
import { expectedTerminals } from './expected.ts';
import { advanceStates, type Grammar, grammarOf, resolveFallback, terminalOf } from './parser.ts';
import { createRepairs } from './recovery.ts';
import {
	acceptAction,
	actionFor,
	endSymbol,
	errorAction,
	gotoFor,
	nonterminalsWithGoto,
	rightSideOfRule,
	type Tables,
} from './tables.ts';
import type { LexToken } from './types.ts';

/**
 * A step-by-step record of a parse, for debugging. It runs its own loop over the same tables and helpers
 * as the normal parse, so the normal parse pays nothing for it, and it gives the same trees.
 * The loop repeats `StatementParser.run` of dialect-parser.ts. A shared loop needs calls to an observer in the normal parse,
 * and these calls make its bundle larger, so a change of one loop needs the same change in the other.
 */

const spliceFirst = 1;
const spliceLast = 2;

export interface TraceToken {
	/** The terminal name of the token, as the CST token has it. */
	readonly kind: string;
	/** The source text of the token, or the empty string for a token that the recovery inserted. */
	readonly text: string;
	readonly start: number;
	readonly end: number;
	/** True for a token that the recovery inserted. */
	readonly isMissing: boolean;
}

/**
 * One entry of the parser stack. The entries form a linked list from the top to the bottom, and the steps share them,
 * so a step costs one entry at most. The bottom entry has state 0 and the empty symbol.
 */
export interface TraceStackEntry {
	readonly state: number;
	/** The grammar symbol of the entry: a terminal name or a rule name. */
	readonly symbol: string;
	readonly below: TraceStackEntry | null;
}

interface StepBase {
	/** The index of the statement in the input. */
	readonly statement: number;
	/** The top of the stack after the step. */
	readonly stack: TraceStackEntry;
}

/** The parser reads a token and puts it on the stack. */
export interface ShiftStep extends StepBase {
	readonly kind: 'shift';
	readonly token: TraceToken;
	/** The terminal that the parser used. It differs from the token kind only for a token with a fallback. */
	readonly terminal: string;
}

/** The parser takes the top `childCount` entries of the stack and makes one node of the rule from them. */
export interface ReduceStep extends StepBase {
	readonly kind: 'reduce';
	readonly rule: string;
	/** The production number in the tables, as the CST node has it. */
	readonly production: number;
	/** The index of the alternative among the alternatives of the rule, from 0. */
	readonly alternative: number;
	readonly childCount: number;
	readonly start: number;
	readonly end: number;
}

/** The next token has no action. The token is null at the end of the statement. */
export interface ErrorStep extends StepBase {
	readonly kind: 'error';
	readonly token: TraceToken | null;
	/** The terminals that the grammar allows here. `$end` means that the statement can end here. */
	readonly expected: readonly string[];
}

/** The recovery deleted tokens and then inserted terminals. Shift steps of the inserted tokens follow. */
export interface RepairStep extends StepBase {
	readonly kind: 'repair';
	readonly deleted: readonly TraceToken[];
	readonly inserted: readonly string[];
}

/**
 * The parse of the statement stops after an error without a repair. The CST of the statement is an `error` node
 * with the entries of the stack and then the skipped tokens. `offset` is the range of that node when it is empty.
 */
export interface StopStep extends StepBase {
	readonly kind: 'stop';
	readonly skipped: readonly TraceToken[];
	readonly offset: number;
}

/** The statement is complete. The CST of the statement is the top entry of the stack. */
export interface AcceptStep extends StepBase {
	readonly kind: 'accept';
}

export type TraceStep = ShiftStep | ReduceStep | ErrorStep | RepairStep | StopStep | AcceptStep;

interface StatementToken extends TraceToken {
	/** Where an insertion before this token goes: the start of its leading trivia, or its own start. */
	readonly insertOffset: number;
}

/** The ranges of the stack entries, as the normal parser computes the range of a node from its children. */
interface EntryRange {
	readonly start: number;
	readonly end: number;
	readonly isToken: boolean;
	/** For a node: true when its range comes from a child, and not from the position of an empty node. */
	readonly hasContent: boolean;
}

function isCounted(range: EntryRange): boolean {
	return range.isToken || range.start !== range.end;
}

class StatementTracer {
	readonly grammar: Grammar;
	readonly tables: Tables;
	readonly alternatives: Int32Array;
	readonly steps: TraceStep[];
	statement = 0;
	states: number[] = [0];
	entries: TraceStackEntry[] = [];
	ranges: EntryRange[] = [];
	depth = 1;

	constructor(grammar: Grammar, alternatives: Int32Array, steps: TraceStep[]) {
		this.grammar = grammar;
		this.tables = grammar.tables;
		this.alternatives = alternatives;
		this.steps = steps;
	}

	reset(statement: number): void {
		this.statement = statement;
		this.states = [0];
		this.entries = [{ state: 0, symbol: '', below: null }];
		this.ranges = [{ start: 0, end: 0, isToken: false, hasContent: false }];
		this.depth = 1;
	}

	top(): TraceStackEntry {
		return this.entries[this.depth - 1];
	}

	/** Runs the actions of one terminal, as `Parser.push` does. Returns false when the terminal has no action; the reductions before stay done. */
	push(terminal: number, token: TraceToken | null, offset: number): boolean {
		const tables = this.tables;
		const used = tables.fallback === undefined ? terminal : resolveFallback(tables, this.states, this.depth, terminal);
		for (;;) {
			const action = actionFor(tables, this.states[this.depth - 1], used);
			if (action === errorAction) return false;
			if (action === acceptAction) {
				this.steps.push({ kind: 'accept', statement: this.statement, stack: this.top() });
				return true;
			}
			if (action > 0) {
				const shifted = token as TraceToken;
				this.enter(action, tables.symbolNames[used], {
					start: shifted.start,
					end: shifted.end,
					isToken: true,
					hasContent: true,
				});
				this.steps.push({
					kind: 'shift',
					statement: this.statement,
					stack: this.top(),
					token: shifted,
					terminal: tables.symbolNames[used],
				});
				return true;
			}
			this.reduce(-action, offset);
		}
	}

	private enter(state: number, symbol: string, range: EntryRange): void {
		this.states[this.depth] = state;
		this.entries[this.depth] = { state, symbol, below: this.entries[this.depth - 1] };
		this.ranges[this.depth] = range;
		this.depth++;
	}

	private reduce(rule: number, offset: number): void {
		const tables = this.tables;
		const length = tables.r2[rule];
		const base = this.depth - length;
		const splice = this.grammar.splicePositions[rule];
		let first: EntryRange | undefined;
		let last: EntryRange | undefined;
		for (let index = base; index < this.depth; index++) {
			const range = this.ranges[index];
			const isList = (splice === spliceFirst && index === base) || (splice === spliceLast && index === this.depth - 1);
			if (isList ? range.hasContent : isCounted(range)) {
				first ??= range;
				last = range;
			}
		}
		this.depth = base;
		const symbol = tables.r1[rule];
		const range: EntryRange = {
			start: first?.start ?? offset,
			end: last?.end ?? offset,
			isToken: false,
			hasContent: first !== undefined,
		};
		this.enter(gotoFor(tables, this.states[base - 1], symbol), tables.symbolNames[symbol], range);
		this.steps.push({
			kind: 'reduce',
			statement: this.statement,
			stack: this.top(),
			rule: tables.symbolNames[symbol],
			production: rule,
			alternative: this.alternatives[rule],
			childCount: length,
			start: range.start,
			end: range.end,
		});
	}

	/** True when the terminal has an action, after any reductions. The stack does not change. */
	wouldAdvance(terminal: number): boolean {
		return advanceStates(this.tables, this.states.slice(0, this.depth), this.depth, terminal) >= 0;
	}
}

/** The non-trivia tokens of each statement, as `ParseRunner.parseStatement` gives them to the parser. */
function statementTokens(
	dialect: Dialect,
	source: string,
	tokens: readonly LexToken[],
): { tokens: StatementToken[]; endOffset: number }[] {
	const result: { tokens: StatementToken[]; endOffset: number }[] = [];
	let cursor = 0;
	for (const range of dialect.splitStatements(tokens, source)) {
		const sourceTokens: LexToken[] = [];
		for (let index = range.start; index < range.end; index++) {
			if (!tokens[index].isTrivia) sourceTokens.push(tokens[index]);
		}
		const statementTokenCount = sourceTokens.length;
		if (range.terminator !== undefined) sourceTokens.push(tokens[range.terminator]);
		let grammarTokens = dialect.filterTokens(source, sourceTokens).tokens;
		const lastToken = grammarTokens[grammarTokens.length - 1];
		if (lastToken !== undefined && lastToken.tokenIndex >= statementTokenCount) {
			grammarTokens = grammarTokens.slice(0, -1);
		}
		const list: StatementToken[] = [];
		for (const grammarToken of grammarTokens) {
			let insertOffset = grammarToken.start;
			let hasTrivia = false;
			while (cursor < tokens.length && tokens[cursor].start < grammarToken.start) {
				if (tokens[cursor].isTrivia && !hasTrivia) {
					insertOffset = tokens[cursor].start;
					hasTrivia = true;
				}
				cursor++;
			}
			while (cursor < tokens.length && tokens[cursor].start < grammarToken.end) cursor++;
			list.push({
				kind: grammarToken.kind,
				text: source.slice(grammarToken.start, grammarToken.end),
				start: grammarToken.start,
				end: grammarToken.end,
				isMissing: false,
				insertOffset,
			});
		}
		if (range.terminator !== undefined) cursor = range.terminator + 1;
		result.push({
			tokens: list,
			endOffset: range.terminator !== undefined ? tokens[range.terminator].start : source.length,
		});
	}
	return result;
}

function publicToken(token: StatementToken): TraceToken {
	return { kind: token.kind, text: token.text, start: token.start, end: token.end, isMissing: token.isMissing };
}

/** The index of each production among the alternatives of its rule. */
function alternativeIndexes(tables: Tables): Int32Array {
	const indexes = new Int32Array(tables.ruleCount + 1);
	const counters = new Map<number, number>();
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		const count = counters.get(tables.r1[rule]) ?? 0;
		indexes[rule] = count;
		counters.set(tables.r1[rule], count + 1);
	}
	return indexes;
}

/**
 * Parses the source with the dialect and returns every step of the parse: each token that the parser reads,
 * each node that it builds, each error and each repair. The steps give the same trees as `parseWith`.
 * The grammar checks do not run, because they never change a tree.
 */
export function trace(dialect: Dialect, source: string): TraceStep[] {
	const tables = dialect.tables;
	const grammar = grammarOf(tables);
	const repairs = dialect.recovery === undefined ? null : createRepairs(tables, dialect.recovery);
	const steps: TraceStep[] = [];
	const tracer = new StatementTracer(grammar, alternativeIndexes(tables), steps);
	const statements = statementTokens(dialect, source, dialect.tokenize(source).tokens);
	for (let statementIndex = 0; statementIndex < statements.length; statementIndex++) {
		const { tokens, endOffset } = statements[statementIndex];
		const terminals = new Int32Array(tokens.length);
		for (let index = 0; index < tokens.length; index++) terminals[index] = terminalOf(grammar, tokens[index].kind);
		tracer.reset(statementIndex);
		let repairCount = 0;
		let previousEnd = -1;
		let index = 0;
		for (;;) {
			const isEnd = index >= tokens.length;
			const terminal = isEnd ? endSymbol : terminals[index];
			// A token without an action can run reductions before the parser sees the error. The normal parse
			// then goes back to the stack before them, so the trace checks the token first and keeps that stack.
			if (tracer.wouldAdvance(terminal)) {
				tracer.push(terminal, isEnd ? null : publicToken(tokens[index]), isEnd ? endOffset : tokens[index].start);
				if (isEnd) break;
				previousEnd = tokens[index].end;
				index++;
				continue;
			}
			const expected = expectedTerminals(tables, tracer.states, tracer.depth).map((symbol) =>
				tables.symbolNames[symbol]
			);
			steps.push({
				kind: 'error',
				statement: statementIndex,
				stack: tracer.top(),
				token: isEnd ? null : publicToken(tokens[index]),
				expected,
			});
			const repair = repairs === null || repairCount >= maxRepairsPerStatement
				? null
				: repairs.find(tracer.states, tracer.depth, terminals, index);
			if (repair === null) {
				// The normal parse keeps the reductions of the failing token in the error node.
				tracer.push(terminal, null, isEnd ? endOffset : tokens[index].start);
				steps.push({
					kind: 'stop',
					statement: statementIndex,
					stack: tracer.top(),
					skipped: tokens.slice(index).map(publicToken),
					offset: endOffset,
				});
				break;
			}
			repairCount++;
			const deleted = tokens.slice(index, index + repair.deleteCount).map(publicToken);
			if (repair.deleteCount > 0) {
				index += repair.deleteCount;
				previousEnd = tokens[index - 1].end;
			}
			if (previousEnd < 0) previousEnd = index < tokens.length ? tokens[index].insertOffset : endOffset;
			const inserted = repair.insertions.map((symbol) => tables.symbolNames[symbol]);
			steps.push({ kind: 'repair', statement: statementIndex, stack: tracer.top(), deleted, inserted });
			for (const symbol of repair.insertions) {
				const kind = tables.symbolNames[symbol];
				tracer.push(symbol, { kind, text: '', start: previousEnd, end: previousEnd, isMissing: true }, previousEnd);
			}
		}
	}
	return steps;
}

/** The grammar symbols of the stack from the bottom to the top, without the empty bottom entry. */
export function stackSymbols(stack: TraceStackEntry): string[] {
	const symbols: string[] = [];
	for (let entry: TraceStackEntry | null = stack; entry !== null && entry.below !== null; entry = entry.below) {
		symbols.push(entry.symbol);
	}
	return symbols.reverse();
}

/**
 * The text of each terminal as a person writes it, by terminal name, for example `ABORT` for `ABORT_P`.
 * A terminal that the map does not hold shows its name, and a terminal that is not a plain name shows in quotes.
 */
export type TerminalTexts = ReadonlyMap<string, string>;

function symbolText(name: string, texts: TerminalTexts | undefined): string {
	return texts?.get(name) ?? (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : `'${name}'`);
}

/** A production in one line, for example `target_el: a_expr AS ColLabel`. With a dot position, it puts `.` there. */
export function productionText(tables: Tables, rule: number, dot?: number, texts?: TerminalTexts): string {
	const right = Array.from(rightSideOfRule(tables, rule), (symbol) => symbolText(tables.symbolNames[symbol], texts));
	if (dot !== undefined) right.splice(dot, 0, '.');
	return `${tables.symbolNames[tables.r1[rule]]}:${right.length === 0 ? '' : ' '}${right.join(' ')}`;
}

/** One rule in progress: an alternative and how far the parser is in it. */
export interface RuleInProgress {
	/** The production number in the tables, as the CST node has it. */
	readonly production: number;
	/** The number of symbols of the alternative that are on the stack. The dot stands after them. */
	readonly dot: number;
}

/**
 * The rules in progress at the top of the stack: the items of the state, such as `simple_select: SELECT . opt_all_clause ...`.
 * The dot shows how far the parser is in the rule.
 *
 * The tables do not hold the items, so they are computed from the rules and the stack. An item `A: x y . z` is in the top state
 * exactly when the top two entries of the stack are `x` and `y`, and the state below them has a goto on `A`.
 */
export function itemsInProgress(tables: Tables, stack: TraceStackEntry): RuleInProgress[] {
	const entries: TraceStackEntry[] = [];
	for (let entry: TraceStackEntry | null = stack; entry !== null; entry = entry.below) entries.push(entry);
	const items: RuleInProgress[] = [];
	if (entries.length === 1) items.push({ production: 1, dot: 0 });
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		const right = rightSideOfRule(tables, rule);
		const limit = Math.min(right.length, entries.length - 1);
		for (let dot = 1; dot <= limit; dot++) {
			let isMatch = true;
			for (let position = 0; position < dot && isMatch; position++) {
				isMatch = tables.symbolNames[right[position]] === entries[dot - 1 - position].symbol;
			}
			if (!isMatch) continue;
			const below = entries[dot];
			const isStart = rule === 1
				? below.below === null
				: nonterminalsWithGoto(tables, below.state).includes(tables.r1[rule]);
			if (isStart) items.push({ production: rule, dot });
		}
	}
	return items;
}

/** The rules in progress as text, see `itemsInProgress`. The items depend only on the top state, so a caller can keep the result per state in `cache`. */
export function rulesInProgress(
	tables: Tables,
	stack: TraceStackEntry,
	cache?: Map<number, readonly string[]>,
	texts?: TerminalTexts,
): readonly string[] {
	const cached = cache?.get(stack.state);
	if (cached !== undefined) return cached;
	const items = itemsInProgress(tables, stack).map((item) => productionText(tables, item.production, item.dot, texts));
	cache?.set(stack.state, items);
	return items;
}

function tokenText(token: TraceToken, texts: TerminalTexts | undefined): string {
	return token.isMissing
		? `${symbolText(token.kind, texts)} (inserted)`
		: `${symbolText(token.kind, texts)} ${JSON.stringify(token.text)}`;
}

/** The number of entries on the stack, without the empty bottom entry. */
export function stackDepth(stack: TraceStackEntry): number {
	let depth = 0;
	for (let entry = stack.below; entry !== null; entry = entry.below) depth++;
	return depth;
}

/** The names of a list of terminals, at most `limit` of them. `$end` is "the end". */
export function terminalListText(names: readonly string[], limit: number, texts?: TerminalTexts): string {
	const shown = names.slice(0, limit).map((name) => (name === '$end' ? 'the end' : symbolText(name, texts)));
	return names.length > limit ? `${shown.join(', ')} and ${names.length - limit} more` : shown.join(', ');
}

/**
 * One step in one line, for example `read SELECT "select"` or `built target_el from 1 part`.
 * With the tables, a built line also shows the alternative.
 */
export function stepText(step: TraceStep, tables?: Tables, texts?: TerminalTexts): string {
	switch (step.kind) {
		case 'shift':
			return `read ${tokenText(step.token, texts)}${
				step.terminal === step.token.kind ? '' : ` as ${symbolText(step.terminal, texts)}`
			}`;
		case 'reduce': {
			const parts = step.childCount === 0
				? 'from nothing'
				: `from ${step.childCount} ${step.childCount === 1 ? 'part' : 'parts'}`;
			const body = tables === undefined || step.childCount === 0
				? ''
				: `: ${productionText(tables, step.production, undefined, texts).slice(step.rule.length + 2)}`;
			const place = step.start === step.end ? `at ${step.start}` : `text ${step.start}-${step.end}`;
			return `built ${step.rule} ${parts}${body}  (alternative ${step.alternative + 1}, ${place})`;
		}
		case 'error':
			return `error at ${step.token === null ? 'the end' : tokenText(step.token, texts)}: the grammar expects ${
				terminalListText(step.expected, 8, texts)
			}`;
		case 'repair': {
			const actions = [
				...(step.deleted.length > 0
					? [`delete ${step.deleted.map((token) => tokenText(token, texts)).join(', ')}`]
					: []),
				...(step.inserted.length > 0 ? [`insert ${terminalListText(step.inserted, 8, texts)}`] : []),
			];
			return `repair: ${actions.join(', then ')}`;
		}
		case 'stop':
			return `stop: no repair, so the stack and ${step.skipped.length} more ${
				step.skipped.length === 1 ? 'token go' : 'tokens go'
			} into an error node`;
		case 'accept':
			return 'accept: the statement is complete';
	}
}

export const traceIntroduction: readonly string[] = [
	'The parser keeps a stack of tokens and nodes, and does one of two things at each step:',
	'  read X    takes the next token X of the input and puts it on top of the stack.',
	'  built R   takes the top items of the stack and joins them into one node R, by one alternative of the rule R.',
	'The indentation is the height of the stack after the step, so the parts of a node are indented more than the node.',
	'After "in:", a read line shows the rules in progress. The dot marks how far the parser is in each rule.',
];

const progressColumn = 40;

/**
 * The steps as text for a terminal, one line per step, after a short explanation.
 * With the tables, each read line also shows the rules in progress, at most `ruleLimit` of them.
 * `texts` gives the text of a terminal, for example `ABORT` for `ABORT_P`.
 */
export function formatTrace(
	steps: readonly TraceStep[],
	tables?: Tables,
	ruleLimit = 2,
	texts?: TerminalTexts,
): string {
	const lines = [...traceIntroduction];
	const cache = new Map<number, readonly string[]>();
	let statement = -1;
	for (const step of steps) {
		if (step.statement !== statement) {
			statement = step.statement;
			lines.push('', `statement ${statement + 1}`);
		}
		const line = '  '.repeat(Math.max(stackDepth(step.stack), 1)) + stepText(step, tables, texts);
		if (tables !== undefined && step.kind === 'shift') {
			const items = rulesInProgress(tables, step.stack, cache, texts);
			const shown = items.slice(0, ruleLimit).join('  |  ');
			lines.push(
				`${line.padEnd(progressColumn)}  in: ${shown}${
					items.length > ruleLimit ? `  (and ${items.length - ruleLimit} more)` : ''
				}`,
			);
		} else {
			lines.push(line);
		}
	}
	return lines.join('\n');
}
