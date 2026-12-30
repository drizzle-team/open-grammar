import type { CheckContext, CheckError, Dialect, GrammarToken, StatementRange } from './dialect.ts';
import { type Grammar, grammarOf, type NodeCallback, Parser, terminalOf } from './parser.ts';
import type { Repair } from './recovery.ts';
import type {
	CstElement,
	CstNode,
	CstToken,
	LexToken,
	ParsedStatement,
	ParseError,
	ParseResult,
	Trivia,
	TriviaKind,
} from './types.ts';

/**
 * The repair step of the parse after a syntax error, bound to the recovery costs of one dialect.
 * `createRepairs` in `recovery.ts` makes it. The parse runs without it when it is null.
 */
export interface StatementRepairs {
	/** The cheapest repair at the token `index` for the state stack, or null if there is none. */
	find(states: readonly number[], depth: number, terminals: Int32Array, index: number): Repair | null;
	/** The zero-width token that a repair inserts at the offset. */
	missingToken(kind: string, offset: number): CstToken;
	/** The node that keeps the deleted tokens. */
	deletedNode(tokens: readonly CstToken[]): CstNode;
	/** Puts each node of deleted tokens into the tree before the token that follows it. */
	placeDeletedNodes(root: CstNode, nodes: readonly CstNode[]): void;
}

const noTrivia: readonly Trivia[] = Object.freeze([]);

/** The most repairs in one statement. After that, the rest of the statement goes into the error root. */
export const maxRepairsPerStatement = 5;

/** The parse of one statement. When the parse stops at a syntax error, `parser` holds the stacks at the failing token. */
interface StatementRun {
	readonly parser: Parser;
	/** The index of the first token without an action, the token count if the end has no action, or -1 if the statement is accepted. */
	readonly failedIndex: number;
	/** The index of the token where the parse stopped without a repair, or -1 if the parse reached the end. */
	readonly stoppedIndex: number;
	readonly hasRepair: boolean;
	/** The nodes of deleted tokens, in input order. */
	readonly deletedNodes: readonly CstNode[];
	readonly checkError: CheckError | null;
	/** The time of the check error on the scale of the error order. */
	readonly checkTime: number;
}

interface CheckState {
	source: string;
	/** The index of the grammar token that the parser handles now. */
	index: number;
	error: CheckError | null;
	errorTime: number;
	/** True after the first syntax error. The checks then stop, because the nodes after it can contain a repair. */
	isStopped: boolean;
}

/**
 * The errors of a statement are ordered by the time at which the database raises them, on one scale
 * over the grammar token indexes. The parser reads token `i` at time `i`, and a filter error of that
 * token happens then. A lexical error happens while the lexer reads the token, just before that.
 * Default reductions before the read come before both, and other reductions and the syntax error come after.
 */
const lexicalTimeOffset = -0.1;
const reductionBeforeReadOffset = -0.25;
const reductionAfterReadOffset = 0.25;
const syntaxErrorOffset = 0.5;

class StatementParser {
	readonly grammar: Grammar;
	readonly parser: Parser;
	readonly checkState: CheckState = { source: '', index: 0, error: null, errorTime: 0, isStopped: false };
	readonly repairs: StatementRepairs | null;

	constructor(dialect: Dialect, grammar: Grammar, repairs: StatementRepairs | null) {
		this.grammar = grammar;
		this.repairs = repairs;
		let callbacks: (NodeCallback | undefined)[] | null = null;
		const checks = dialect.checks;
		if (checks !== undefined) {
			const tables = dialect.tables;
			const state = this.checkState;
			callbacks = new Array<NodeCallback | undefined>(tables.symbolNames.length).fill(undefined);
			// After a reduction the node is the top entry of the stack, and the entries from 1 below it come before it.
			const context: CheckContext = {
				get length() {
					return parser.depth - 2;
				},
				at: (index) => parser.elements[index + 1],
			};
			for (let symbol = tables.terminalCount; symbol < tables.symbolNames.length; symbol++) {
				const check = Object.hasOwn(checks, tables.symbolNames[symbol])
					? checks[tables.symbolNames[symbol]]
					: undefined;
				if (check === undefined) continue;
				callbacks[symbol] = (node: CstNode): void => {
					if (state.error !== null || state.isStopped) return;
					const error = check(node, state.source, context);
					if (error !== undefined) {
						state.error = error;
						state.errorTime = state.index
							+ (this.parser.hasReadLookahead ? reductionAfterReadOffset : reductionBeforeReadOffset);
					}
				};
			}
		}
		const parser = new Parser(this.grammar, callbacks);
		this.parser = parser;
	}

	run(
		source: string,
		grammarTokens: readonly GrammarToken[],
		tokens: readonly CstToken[],
		endOffset: number,
	): StatementRun {
		const parser = this.parser;
		const tables = this.grammar.tables;
		const state = this.checkState;
		state.source = source;
		state.error = null;
		state.isStopped = false;
		parser.reset();
		const terminals = new Int32Array(grammarTokens.length);
		for (let index = 0; index < grammarTokens.length; index++) {
			terminals[index] = terminalOf(this.grammar, grammarTokens[index].kind);
		}
		const deletedNodes: CstNode[] = [];
		/** The tokens that the parser got after the first syntax error, real and inserted. */
		const pushedAfterError: { terminal: number; token: CstToken }[] = [];
		let failedIndex = -1;
		let stoppedIndex = -1;
		let repairCount = 0;
		let previousEnd = -1;
		let index = 0;
		for (;;) {
			if (index < grammarTokens.length) {
				state.index = index;
				if (parser.push(terminals[index], tokens[index])) {
					if (failedIndex >= 0) pushedAfterError.push({ terminal: terminals[index], token: tokens[index] });
					previousEnd = tokens[index].end;
					index++;
					continue;
				}
			} else {
				state.index = grammarTokens.length;
				if (parser.pushEnd(endOffset)) break;
			}
			if (failedIndex < 0) {
				failedIndex = index;
				state.isStopped = true;
			}
			const repairs = this.repairs;
			if (repairs === null || repairCount >= maxRepairsPerStatement) {
				stoppedIndex = index;
				break;
			}
			// The failed push ran the default reductions of the token. The repair starts from the stack before
			// them, so the parse replays the tokens up to here. This costs nothing in a statement without errors.
			parser.reset();
			for (let replayed = 0; replayed < failedIndex; replayed++) parser.push(terminals[replayed], tokens[replayed]);
			for (const entry of pushedAfterError) parser.push(entry.terminal, entry.token);
			const repair = repairs.find(parser.states, parser.depth, terminals, index);
			if (repair === null) {
				// The failing token runs its reductions once more, so that the error root holds the same trees as without recovery.
				if (index < grammarTokens.length) parser.push(terminals[index], tokens[index]);
				else parser.pushEnd(endOffset);
				stoppedIndex = index;
				break;
			}
			repairCount++;
			if (repair.deleteCount > 0) {
				deletedNodes.push(repairs.deletedNode(tokens.slice(index, index + repair.deleteCount)));
				index += repair.deleteCount;
				previousEnd = tokens[index - 1].end;
			}
			if (previousEnd < 0) {
				const next = index < tokens.length ? tokens[index] : null;
				previousEnd = next === null ? endOffset : next.leading.length > 0 ? next.leading[0].start : next.start;
			}
			for (const terminal of repair.insertions) {
				const token = repairs.missingToken(tables.symbolNames[terminal], previousEnd);
				parser.push(terminal, token);
				pushedAfterError.push({ terminal, token });
			}
		}
		return {
			parser,
			failedIndex,
			stoppedIndex,
			hasRepair: repairCount > 0,
			deletedNodes,
			checkError: state.error,
			checkTime: state.errorTime,
		};
	}
}

/** Collects the trivia tokens from `tokens[cursor]` that start before `offset`. */
function collectTrivia(tokens: readonly LexToken[], cursor: number, offset: number, into: Trivia[]): number {
	while (cursor < tokens.length && tokens[cursor].start < offset) {
		const token = tokens[cursor];
		if (token.isTrivia) into.push({ kind: token.kind as TriviaKind, start: token.start, end: token.end });
		cursor++;
	}
	return cursor;
}

function rangeOf(children: readonly CstElement[], fallback: number): { start: number; end: number } {
	let start = fallback;
	let end = fallback;
	for (let index = 0; index < children.length; index++) {
		const child = children[index];
		if (child.type === 'token' || child.start !== child.end) {
			start = child.start;
			break;
		}
	}
	for (let index = children.length - 1; index >= 0; index--) {
		const child = children[index];
		if (child.type === 'token' || child.start !== child.end) {
			end = child.end;
			break;
		}
	}
	return { start, end };
}

/** The tokens of a text and its statements, as the lexer and the splitter of a dialect give them. */
export interface SplitText {
	readonly tokens: readonly LexToken[];
	readonly lexicalErrors: readonly ParseError[];
	readonly ranges: readonly StatementRange[];
}

/** The result of one statement, and where the parse of the next statement starts. */
export interface StatementOutcome {
	readonly statement: ParsedStatement;
	/** The index of the first token after the statement. */
	readonly cursor: number;
	/** The index of the first lexical error after the statement. */
	readonly lexicalIndex: number;
}

/**
 * A parser for one dialect. It keeps its stacks between two statements, so one caller owns it.
 * Pass the grammar when a caller already has it, because `grammarOf` builds it from the tables.
 * It repairs a statement after a syntax error only with `repairs`. `DialectParser` in `parse.ts` passes them for a dialect with recovery costs.
 */
export class ParseRunner {
	readonly dialect: Dialect;
	private readonly statementParser: StatementParser;
	private readonly repairs: StatementRepairs | null;

	constructor(dialect: Dialect, grammar: Grammar = grammarOf(dialect.tables), repairs: StatementRepairs | null = null) {
		this.dialect = dialect;
		this.repairs = repairs;
		this.statementParser = new StatementParser(dialect, grammar, repairs);
	}

	/**
	 * Parses the source. Each statement gets a CST and at most one error:
	 * the first in the order in which the database would see it.
	 */
	parse(source: string): ParseResult {
		const lexed = this.dialect.tokenize(source);
		const input: SplitText = {
			tokens: lexed.tokens,
			lexicalErrors: lexed.errors,
			ranges: this.dialect.splitStatements(lexed.tokens, source),
		};
		const statements: ParsedStatement[] = [];
		const errors: ParseError[] = [];
		let cursor = 0;
		let lexicalIndex = 0;
		for (let statementIndex = 0; statementIndex < input.ranges.length; statementIndex++) {
			const outcome = this.parseStatement(source, input, statementIndex, cursor, lexicalIndex);
			statements.push(outcome.statement);
			errors.push(...outcome.statement.errors);
			cursor = outcome.cursor;
			lexicalIndex = outcome.lexicalIndex;
		}
		return { source, statements, errors, trailing: trailingTrivia(input.tokens, cursor) };
	}

	/**
	 * Parses the whole source in one parse, without a split into statements. `mode` is the token that starts an
	 * alternative of the start rule, such as `MODE_TYPE_NAME` of Postgres for one type name.
	 */
	parseWhole(source: string, mode?: string): ParsedStatement {
		const lexed = this.dialect.tokenize(source);
		const input: SplitText = {
			tokens: lexed.tokens,
			lexicalErrors: lexed.errors,
			ranges: [{ start: 0, end: lexed.tokens.length }],
		};
		return this.parseStatement(source, input, 0, 0, 0, mode).statement;
	}

	/**
	 * Parses the statement of one range. `cursor` is the index of the first token after the previous statement,
	 * and `lexicalIndex` is the index of the first lexical error after it.
	 * The result depends only on the text from the end of the previous terminator to the end of this terminator,
	 * or to the end of the source for a last statement without a terminator. Its offsets are absolute.
	 */
	parseStatement(
		source: string,
		input: SplitText,
		statementIndex: number,
		cursor: number,
		lexicalIndex: number,
		mode?: string,
	): StatementOutcome {
		const ranges = input.ranges;
		const range: StatementRange = ranges[statementIndex];
		const isLast = statementIndex === ranges.length - 1;
		const tokens = input.tokens;
		const lexicalErrors = input.lexicalErrors;
		const dialect = this.dialect;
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

		const cstTokens = new Array<CstToken>(grammarTokens.length);
		for (let index = 0; index < grammarTokens.length; index++) {
			const grammarToken = grammarTokens[index];
			let leading = noTrivia;
			if (cursor < tokens.length && tokens[cursor].start < grammarToken.start) {
				const trivia: Trivia[] = [];
				cursor = collectTrivia(tokens, cursor, grammarToken.start, trivia);
				if (trivia.length > 0) leading = trivia;
			}
			while (cursor < tokens.length && tokens[cursor].start < grammarToken.end) cursor++;
			cstTokens[index] = {
				type: 'token',
				kind: grammarToken.kind,
				tokenClass: sourceTokens[grammarToken.tokenIndex].tokenClass,
				start: grammarToken.start,
				end: grammarToken.end,
				leading,
				isMissing: false,
			};
		}

		// The mode token has no text. It stands before the first token, so the two token lists keep equal indexes.
		if (mode !== undefined) {
			const offset = grammarTokens.length > 0 ? grammarTokens[0].start : source.length;
			grammarTokens = [{ kind: mode, start: offset, end: offset, tokenIndex: 0, tokenCount: 0 }, ...grammarTokens];
			cstTokens.unshift({
				type: 'token',
				kind: mode,
				tokenClass: 'keyword',
				start: offset,
				end: offset,
				leading: noTrivia,
				isMissing: false,
			});
		}

		let terminator: CstToken | undefined;
		if (range.terminator !== undefined) {
			const token = tokens[range.terminator];
			const trivia: Trivia[] = [];
			cursor = collectTrivia(tokens, cursor, token.start, trivia);
			cursor = range.terminator + 1;
			terminator = {
				type: 'token',
				kind: token.kind,
				tokenClass: token.tokenClass,
				start: token.start,
				end: token.end,
				leading: trivia.length > 0 ? trivia : noTrivia,
				isMissing: false,
			};
		}

		// A statement without a terminator that is not the last one ends at the next token, which the parse sees as its end.
		let next: LexToken | undefined;
		if (terminator === undefined && !isLast) {
			for (let index = range.end; index < tokens.length && next === undefined; index++) {
				if (!tokens[index].isTrivia) next = tokens[index];
			}
		}
		const endOffset = terminator !== undefined ? terminator.start : next !== undefined ? next.start : source.length;
		const run = this.statementParser.run(source, grammarTokens, cstTokens, endOffset);

		let start: number;
		let end: number;
		if (grammarTokens.length > 0) {
			start = grammarTokens[0].start;
			end = grammarTokens[grammarTokens.length - 1].end;
		} else {
			start = end = endOffset;
		}

		const rangeEnd = terminator !== undefined ? terminator.end : isLast ? Infinity : end;
		let firstError: ParseError | undefined;
		let firstTime = Infinity;
		const consider = (error: ParseError | CheckError, time: number): void => {
			if (time < firstTime) {
				firstError = { ...error, statement: statementIndex };
				firstTime = time;
			}
		};
		let tokenIndex = 0;
		while (lexicalIndex < lexicalErrors.length && lexicalErrors[lexicalIndex].start < rangeEnd) {
			const error = lexicalErrors[lexicalIndex];
			while (
				tokenIndex < grammarTokens.length
				&& (grammarTokens[tokenIndex].readEnd ?? grammarTokens[tokenIndex].end) <= error.start
			) tokenIndex++;
			consider(error, tokenIndex + lexicalTimeOffset);
			lexicalIndex++;
		}
		for (let index = 0; index < grammarTokens.length; index++) {
			const error = grammarTokens[index].error;
			if (error !== undefined) {
				consider(error, index);
				break;
			}
		}
		if (run.checkError !== null) consider(run.checkError, run.checkTime);

		let cst: CstNode;
		if (run.stoppedIndex < 0) {
			cst = run.parser.root as CstNode;
		} else {
			const parser = run.parser;
			const children: CstElement[] = parser.elements.slice(1, parser.depth);
			for (let index = run.stoppedIndex; index < cstTokens.length; index++) children.push(cstTokens[index]);
			const errorRange = rangeOf(children, endOffset);
			cst = { type: 'node', kind: 'error', production: -1, start: errorRange.start, end: errorRange.end, children };
		}
		if (run.deletedNodes.length > 0 && this.repairs !== null) this.repairs.placeDeletedNodes(cst, run.deletedNodes);

		if (run.failedIndex >= 0) {
			let failedToken: GrammarToken | null = null;
			if (run.failedIndex < grammarTokens.length) {
				failedToken = grammarTokens[run.failedIndex];
			} else if (terminator !== undefined) {
				failedToken = {
					kind: terminator.kind,
					start: terminator.start,
					end: terminator.end,
					tokenIndex: statementTokenCount,
					tokenCount: 1,
				};
			} else if (next !== undefined) {
				failedToken = {
					kind: next.kind,
					start: next.start,
					end: next.end,
					tokenIndex: statementTokenCount,
					tokenCount: 1,
				};
			}
			const described = dialect.syntaxError(source, failedToken, grammarTokens, run.failedIndex);
			const errorStart = described.start ?? (failedToken !== null ? failedToken.start : source.length);
			const errorEnd = described.end ?? (failedToken !== null ? failedToken.end : source.length);
			consider(
				{ kind: 'syntax', message: described.message, code: described.code, start: errorStart, end: errorEnd },
				run.failedIndex + syntaxErrorOffset,
			);
		}

		const statementErrors: ParseError[] = firstError !== undefined ? [firstError] : [];

		return {
			statement: {
				index: statementIndex,
				start,
				end,
				cst,
				terminator,
				errors: statementErrors,
				hasRepair: run.hasRepair,
			},
			cursor,
			lexicalIndex,
		};
	}
}

/** Trivia from the token at `cursor` to the end of the input. */
export function trailingTrivia(tokens: readonly LexToken[], cursor: number): Trivia[] {
	const trailing: Trivia[] = [];
	collectTrivia(tokens, cursor, Infinity, trailing);
	return trailing;
}
