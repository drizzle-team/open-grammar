import type { TextRange } from '../ast/node.ts';
import type { NameRules, Scope } from '../names/index.ts';
import type { Dialect, RecoveryCosts, StatementRange } from '../parser/dialect.ts';
import { expectedTerminals, reduceBeforeShift } from '../parser/expected.ts';
import { advanceStates, type Grammar, resolveFallback, terminalOf } from '../parser/parser.ts';
import { advanceWithRepairs, type RepairCosts, repairCostsOf } from '../parser/recovery.ts';
import {
	actionFor,
	endSymbol,
	errorAction,
	gotoFor,
	nonterminalsWithGoto,
	rightSideOfRule,
	type Tables,
} from '../parser/tables.ts';
import type { CstNode, CstToken, LexToken } from '../parser/types.ts';
import type { ProblemRules } from '../problems/name-problems.ts';
import type { NamePosition, SyntaxCompletion } from './types.ts';

/** What the completion engine reads from the grammar of a dialect. */
export interface CompletionRules {
	/** The token kind of a plain identifier. */
	readonly identifierKind: string;
	/**
	 * The kinds of name that a nonterminal stands for. A name position exists at the cursor when the parser state there has a goto on one of these nonterminals.
	 * A key can also name the symbols that the parser shifted last before that state, then the nonterminal, with spaces between them:
	 * `stl_prefix nm` marks a goto on `nm` only in a state that the parser entered with `stl_prefix`.
	 * When a key with a path matches, the keys without a path give nothing in that state.
	 */
	readonly nameMarks: Readonly<Record<string, readonly NamePosition[]>>;
	/** The rules that turn a keyword into a name. A keyword that the grammar accepts only through one of them is no construct of its own at that position. */
	readonly keywordCategoryRules: ReadonlySet<string>;
	/**
	 * The keyword tokens that the grammar also takes in the place of the identifier, as SQLite takes INDEXED and the join words.
	 * Where the grammar takes the same tokens after such a keyword as after an identifier, the keyword is a name.
	 */
	readonly nameKeywordTokens: ReadonlySet<string>;
	/** The rules whose productions of the form `KEYWORD ( ... )` are calls. */
	readonly callRules: ReadonlySet<string>;
	/** The keywords outside these rules that are called like a function. */
	readonly callKeywords: readonly string[];
	/** The lookahead tokens of the token filter that have their own kind, each with the source token kind that it comes from. */
	readonly lookaheadSources: Readonly<Record<string, string>>;
	/** The source token kinds whose grammar token the filter decides from the next token, each with the grammar tokens that it can become. */
	readonly lookaheadForms: Readonly<Record<string, readonly string[]>>;
	/** The grammar token that the filter makes of a source token of `pendingKind` before a token of `nextKind`. */
	lookaheadKind(pendingKind: string, nextKind: string | undefined): string;
	/** The token kind of the dot between the parts of a qualified name. */
	readonly dotKind: string;
	/** The characters that open a quoted name, each with the character that closes it. */
	readonly nameQuotes: Readonly<Record<string, string>>;
	/** The kinds of the tokens of inline data, such as the data of an INSERT of ClickHouse. The end of such a token is inside it. */
	readonly dataKinds?: ReadonlySet<string>;
	/** The kinds of the tokens besides names and keywords that are a word at the cursor, such as a user variable `@name` of MySQL. */
	readonly wordTokenKinds?: ReadonlySet<string>;
	/**
	 * The name position when the grammar gives only `position` at the cursor, from the kinds of the two tokens before the cursor,
	 * or from all tokens of the statement before them. Undefined keeps `position`.
	 */
	positionAfter(
		position: NamePosition,
		beforeLast: string | undefined,
		last: string | undefined,
		before: readonly LexToken[],
		source: string,
	): NamePosition | undefined;
	/**
	 * The words that the dialect offers beyond the keywords of the grammar, such as the names of pragmas, which the grammar reads
	 * as names. A keyword gets the keyword case. With `replacesKeywords`, the words are all that fits, so the keywords of the
	 * grammar are left out.
	 */
	wordsAt?(analysis: SyntaxAnalysis): {
		/** A word with `isExact` keeps its spelling in every keyword case, as a name that the database compares with its case. */
		readonly words: readonly {
			readonly kind: 'keyword' | 'type' | 'variable' | 'function';
			readonly label: string;
			readonly detail?: string;
			readonly isExact?: boolean;
		}[];
		readonly replacesKeywords: boolean;
	};
	/** The keywords of the grammar at the cursor without those that a grammar check rejects there, from the tokens before the cursor. */
	keywordsAfter?(keywords: readonly string[], before: readonly LexToken[]): readonly string[];
	/**
	 * For a grammar whose type names are keywords only, as in MySQL: keywords that start a type. Where the grammar takes one
	 * and no identifier, the marks of the state after it give the type position.
	 */
	readonly typeKeywordKinds?: readonly string[];
	/** The built-in functions in lower case. They are offered where a value goes, in the keyword case. */
	readonly builtInFunctions: {
		readonly names: readonly string[];
		/** True when every database has them, so that they stay in the list when the schema description names functions. */
		readonly isInEveryDatabase: boolean;
		/** True when the names and the table functions keep their spelling in every keyword case, because the database compares most of them with their case. */
		readonly keepsSpelling?: boolean;
		/** The class of a function in lower case, such as `aggregate function`, which its suggestion shows as the detail. Also for a called keyword. */
		readonly classes?: ReadonlyMap<string, string>;
	};
	/** The functions that stand where a relation goes. They are offered there with a typed letter. */
	readonly tableFunctions: readonly string[];
	/** The system columns that are offered for a table when the prefix is the start of their name. */
	readonly typedSystemColumns: readonly string[];
	/** The schemas of the system. Their relations come last, and their schemas and relations are not listed without a qualifier. */
	readonly systemSchemas: ReadonlySet<string>;
}

/** The part of a document dialect that the completion reads. */
export interface CompletionDialect extends Dialect {
	readonly recovery: RecoveryCosts;
	/** All keywords of the grammar: the SQL word and the token kind. */
	readonly keywords: readonly { readonly name: string; readonly token: string }[];
	/** The value of an identifier or a string token, without quotes and escapes. */
	tokenValue(source: string, token: LexToken): string;
	/** True when a name must be quoted to be read back as the same name. */
	needsQuotes(name: string): boolean;
	/** The relations, CTEs and aliases that the statement makes visible at the placeholder token. */
	scopeAt(source: string, root: CstNode, placeholder: CstToken): Scope;
	readonly completion: CompletionRules;
	readonly names: NameRules;
	readonly problems: Pick<ProblemRules, 'nameQuote'>;
}

const maxRepairs = 5;

/** The tokens of a text and its statements. The completion reads the text through them and never lexes it again. */
export interface TokenizedText {
	readonly tokens: readonly LexToken[];
	readonly ranges: readonly StatementRange[];
}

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
	/** The tokens of the whole text, trivia included. */
	readonly tokens: readonly LexToken[];
}

function isWordToken(token: LexToken): boolean {
	return token.tokenClass === 'identifier' || token.tokenClass === 'keyword';
}

function isNameToken(token: LexToken): boolean {
	return isWordToken(token) || token.tokenClass === 'quoted_identifier';
}

/** The non-trivia tokens and the terminator of the statement that contains the offset. */
function statementTokensAt(text: TokenizedText, offset: number): { tokens: LexToken[]; terminator?: LexToken } {
	const tokens = text.tokens;
	for (const [index, range] of text.ranges.entries()) {
		const terminator = range.terminator !== undefined ? tokens[range.terminator] : undefined;
		if (terminator !== undefined && terminator.end <= offset) continue;
		if (
			terminator === undefined && index < text.ranges.length - 1 && text.ranges[index + 1].start < tokens.length
			&& tokens[text.ranges[index + 1].start].start <= offset
		) continue;
		const statementTokens: LexToken[] = [];
		for (let index = range.start; index < range.end; index++) {
			if (!tokens[index].isTrivia) statementTokens.push(tokens[index]);
		}
		return { tokens: statementTokens, terminator };
	}
	return { tokens: [] };
}

/** The index of the first token that starts at or after the offset. */
function tokenIndexAt(tokens: readonly LexToken[], offset: number): number {
	let low = 0;
	let high = tokens.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if (tokens[middle].start < offset) low = middle + 1;
		else high = middle;
	}
	return low;
}

/** True when the text ends in an unclosed quote. Then the quotes before it are not in pairs either. */
function hasUnclosedQuote(source: string, tokens: readonly LexToken[], quotes: CompletionRules['nameQuotes']): boolean {
	for (let index = tokens.length - 1; index >= 0; index--) {
		const token = tokens[index];
		if (!token.isTrivia) return token.tokenClass === 'invalid' && quotes[source[token.start]] !== undefined;
	}
	return false;
}

/**
 * The range of a quoted name that the offset is in, from its opening quote. A closed name on one line is the whole token.
 * An unclosed quote makes the lexer read to the end of the text or to the next quote, so its range ends
 * after the name characters that follow the offset, and after a closing quote directly behind them.
 * A closed name gets the same end when it spans a line break, or when the text ends in an unclosed quote,
 * because then its closing quote is most likely the opening quote of a later name.
 */
function quotedNameRange(
	source: string,
	tokens: readonly LexToken[],
	token: LexToken,
	offset: number,
	quotes: CompletionRules['nameQuotes'],
): TextRange | undefined {
	const closing = quotes[source[token.start]];
	if (closing === undefined) return undefined;
	if (token.tokenClass === 'quoted_identifier' || token.tokenClass === 'string') {
		if (offset >= token.end) return undefined;
		if (!/[\r\n]/.test(source.slice(token.start, token.end)) && !hasUnclosedQuote(source, tokens, quotes)) {
			return { start: token.start, end: token.end };
		}
	} else if (token.tokenClass !== 'invalid') {
		return undefined;
	}
	let end = offset + (/^[\p{L}\p{N}_$]*/u.exec(source.slice(offset, token.end)) as RegExpExecArray)[0].length;
	if (end === token.end - 1 && source[end] === closing) end++;
	return { start: token.start, end };
}

/** The word that the offset touches, or an empty range at the offset. A quoted name is a word from its opening quote. */
export function wordRangeAt(
	source: string,
	tokens: readonly LexToken[],
	offset: number,
	quotes: CompletionRules['nameQuotes'],
	wordKinds?: ReadonlySet<string>,
): TextRange {
	// Only the token that ends last before the offset can touch it, and that is the token just before the first token at the offset.
	const touching = tokens[tokenIndexAt(tokens, offset) - 1];
	if (touching === undefined || touching.end < offset) return { start: offset, end: offset };
	if (isWordToken(touching) || wordKinds?.has(touching.kind) === true) {
		return { start: touching.start, end: touching.end };
	}
	return quotedNameRange(source, tokens, touching, offset, quotes) ?? { start: offset, end: offset };
}

/**
 * True when the offset is inside a string or a comment, where no suggestion helps. The end of a line comment, of an unclosed
 * block comment and of an unclosed string is inside them.
 */
function isInText(
	source: string,
	tokens: readonly LexToken[],
	offset: number,
	quotes: CompletionRules['nameQuotes'],
	dataKinds?: ReadonlySet<string>,
): boolean {
	const token = tokens[tokenIndexAt(tokens, offset) - 1];
	if (token === undefined || token.end < offset) return false;
	const text = source.slice(token.start, token.end);
	if (token.tokenClass === 'comment') return offset < token.end || text.startsWith('--') || !text.endsWith('*/');
	if (token.tokenClass === 'string') return offset < token.end || dataKinds?.has(token.kind) === true;
	// A `"` that opens no name opens a string, as in MySQL without ANSI_QUOTES.
	return token.tokenClass === 'invalid'
		&& (text.startsWith("'") || (text.startsWith('"') && quotes['"'] === undefined));
}

function cursorAt(
	source: string,
	text: TokenizedText,
	offset: number,
	quotes: CompletionRules['nameQuotes'],
	wordKinds?: ReadonlySet<string>,
): Cursor {
	const replace = wordRangeAt(source, text.tokens, offset, quotes, wordKinds);
	const statement = statementTokensAt(text, replace.start);
	const before = statement.tokens.filter((token) => token.end <= replace.start);
	const first = statement.tokens[0];
	const last = statement.terminator ?? statement.tokens[statement.tokens.length - 1];
	const range = {
		start: first !== undefined ? Math.min(first.start, replace.start) : replace.start,
		end: last !== undefined ? Math.max(last.end, replace.end) : replace.end,
	};
	return {
		source,
		offset,
		replace,
		prefix: source.slice(replace.start, offset),
		before,
		statement: range,
		tokens: text.tokens,
	};
}

interface Stack {
	readonly states: number[];
	readonly depth: number;
}

/** One terminal that the grammar accepts at the cursor, and the stack from which it is shifted. */
interface Expected {
	readonly terminal: number;
	readonly stack: Stack;
}

/** The dotted names directly before the cursor, and the index of the first of them in `before`. */
function qualifierOf(
	cursor: Cursor,
	tokenValue: CompletionDialect['tokenValue'],
	dotKind: string,
): { names: string[]; start: number } {
	const before = cursor.before;
	const names: string[] = [];
	let index = before.length;
	while (index >= 2 && before[index - 1].kind === dotKind && isNameToken(before[index - 2])) {
		names.unshift(tokenValue(cursor.source, before[index - 2]));
		index -= 2;
	}
	return { names, start: index };
}

export interface SyntaxAnalysis extends SyntaxCompletion {
	readonly cursor: Cursor;
	/** For a keyword that the grammar continues in one way only, all its words: `ORDER BY` for `ORDER`. Words that the text has after the cursor are left out. */
	readonly phrases: ReadonlyMap<string, string>;
	/** The keywords that are called like a function, such as COALESCE. */
	readonly callKeywords: ReadonlySet<string>;
}

/** The grammar part of the completion for one dialect. It keeps a cache of table facts, so one caller owns it. */
export class SyntaxEngine {
	readonly dialect: CompletionDialect;
	readonly rules: CompletionRules;
	readonly tables: Tables;
	readonly grammar: Grammar;
	readonly costs: RepairCosts;
	readonly identifierTerminal: number;
	/** The words of each keyword token in upper case. Several keywords can share a token, such as the join words of SQLite. */
	readonly keywordTexts: ReadonlyMap<string, readonly string[]>;
	/** The marks whose key names the symbols before the nonterminal, with the symbol numbers. */
	readonly pathMarks: readonly {
		readonly path: readonly number[];
		readonly nonterminal: number;
		readonly marks: readonly NamePosition[];
	}[];
	/** For each state after a keyword shift: true when the state can only turn the keyword into a name. */
	readonly categoryOnlyStates = new Map<number, boolean>();
	/** For each state after a keyword shift: the keywords that must follow. */
	readonly forcedKeywords = new Map<number, readonly string[]>();
	readonly callKeywords: ReadonlySet<string>;

	/** The source token kinds whose grammar token the filter decides from the next token. */
	readonly pendingKinds: ReadonlySet<string>;

	constructor(dialect: CompletionDialect, grammar: Grammar) {
		this.dialect = dialect;
		this.rules = dialect.completion;
		this.pendingKinds = new Set(Object.keys(this.rules.lookaheadForms));
		this.tables = dialect.tables;
		this.grammar = grammar;
		this.costs = repairCostsOf(dialect.tables, dialect.recovery);
		this.identifierTerminal = terminalOf(grammar, this.rules.identifierKind);
		const keywordTexts = new Map<string, string[]>();
		for (const keyword of dialect.keywords) {
			const words = keywordTexts.get(keyword.token);
			if (words === undefined) keywordTexts.set(keyword.token, [keyword.name.toUpperCase()]);
			else words.push(keyword.name.toUpperCase());
		}
		this.keywordTexts = keywordTexts;
		const symbols = new Map(this.tables.symbolNames.map((name, symbol) => [name, symbol]));
		this.pathMarks = Object.entries(this.rules.nameMarks)
			.filter(([key]) => key.includes(' '))
			.map(([key, marks]) => {
				const path = key.split(' ').map((name) => symbols.get(name) ?? -1);
				return { path: path.slice(0, -1), nonterminal: path[path.length - 1], marks };
			});
		const callKeywords = new Set(this.rules.callKeywords);
		const otherKeywords = new Set<string>();
		for (let rule = 1; rule <= this.tables.ruleCount; rule++) {
			if (!this.rules.callRules.has(this.tables.symbolNames[this.tables.r1[rule]])) continue;
			const [first, second] = [...rightSideOfRule(this.tables, rule)].map((symbol) => this.tables.symbolNames[symbol]);
			for (const keyword of this.keywordTexts.get(first) ?? []) {
				(second === '(' ? callKeywords : otherKeywords).add(keyword);
			}
		}
		// CURRENT_TIME can take a precision in parentheses, and it mostly has none.
		for (const keyword of otherKeywords) callKeywords.delete(keyword);
		this.callKeywords = callKeywords;
	}

	feed(source: string, tokens: readonly LexToken[]): Stack {
		const filtered = this.dialect.filterTokens(source, tokens).tokens;
		const terminals = filtered.map((token) => terminalOf(this.grammar, token.kind));
		return advanceWithRepairs(this.tables, [0], 1, terminals, this.costs, maxRepairs);
	}

	shift(stack: Stack, kind: string): Stack | null {
		const states = stack.states.slice(0, stack.depth);
		const depth = advanceStates(this.tables, states, stack.depth, terminalOf(this.grammar, kind));
		return depth < 0 ? null : { states, depth };
	}

	/**
	 * The expected set at the cursor. When the last token waits for its next token in the filter,
	 * each candidate is tried with the form of the pending token that the candidate gives it.
	 */
	expectedAtCursor(stack: Stack, pendingKind: string | null): Expected[] {
		const tables = this.tables;
		if (pendingKind === null) {
			return expectedTerminals(tables, stack.states, stack.depth).map((terminal) => ({ terminal, stack }));
		}
		const result: Expected[] = [];
		const { lookaheadSources, lookaheadKind } = this.rules;
		for (const form of this.rules.lookaheadForms[pendingKind]) {
			const after = this.shift(stack, form);
			if (after === null) continue;
			for (const terminal of expectedTerminals(tables, after.states, after.depth)) {
				const name = tables.symbolNames[terminal];
				if (lookaheadKind(pendingKind, lookaheadSources[name] ?? name) === form) {
					result.push({ terminal, stack: after });
				}
			}
		}
		return result;
	}

	isCategoryOnlyState(state: number): boolean {
		const tables = this.tables;
		let result = this.categoryOnlyStates.get(state);
		if (result === undefined) {
			result = true;
			for (let terminal = 0; terminal < tables.terminalCount && result; terminal++) {
				const action = actionFor(tables, state, terminal);
				if (action === errorAction) continue;
				if (action > 0 || !this.rules.keywordCategoryRules.has(tables.symbolNames[tables.r1[-action]])) result = false;
			}
			this.categoryOnlyStates.set(state, result);
		}
		return result;
	}

	/** The keywords that must follow in a state: while the state accepts a single terminal and that is a keyword. */
	forcedKeywordsAfter(state: number): readonly string[] {
		const tables = this.tables;
		const known = this.forcedKeywords.get(state);
		if (known !== undefined) return known;
		const words: string[] = [];
		for (let current = state;;) {
			let only = -1;
			for (let terminal = 0; terminal < tables.terminalCount; terminal++) {
				if (actionFor(tables, current, terminal) === errorAction) continue;
				if (only >= 0) {
					only = -1;
					break;
				}
				only = terminal;
			}
			const tokenWords = only < 0 ? undefined : this.keywordTexts.get(tables.symbolNames[only]);
			// A token of several keywords does not say which one follows.
			const word = tokenWords?.length === 1 ? tokenWords[0] : undefined;
			const action = only < 0 ? 0 : actionFor(tables, current, only);
			if (word === undefined || action <= 0) break;
			words.push(word);
			current = action;
		}
		this.forcedKeywords.set(state, words);
		return words;
	}

	/** The keyword with the keywords that must follow it, up to the one that the text already has after the cursor. */
	phraseOf(keyword: string, expected: Expected, textAfter: string): string {
		const states = expected.stack.states.slice(0, expected.stack.depth);
		const depth = advanceStates(this.tables, states, expected.stack.depth, expected.terminal);
		if (depth <= 0) return keyword;
		const forced = this.forcedKeywordsAfter(states[depth - 1]);
		const next = /^\s*([a-z_]+)/i.exec(textAfter)?.[1].toUpperCase();
		const end = forced.findIndex((word) => word === next);
		return [keyword, ...(end < 0 ? forced : forced.slice(0, end))].join(' ');
	}

	isNameOnlyKeyword(expected: Expected): boolean {
		const states = expected.stack.states.slice(0, expected.stack.depth);
		const depth = advanceStates(this.tables, states, expected.stack.depth, expected.terminal);
		return depth > 0 && this.isCategoryOnlyState(states[depth - 1]);
	}

	/** The terminals that can follow the terminal, joined with commas, or undefined when the terminal cannot be shifted. */
	#followersOf(stack: Stack, terminal: number): string | undefined {
		const states = stack.states.slice(0, stack.depth);
		const depth = advanceStates(this.tables, states, stack.depth, terminal);
		return depth < 0 ? undefined : expectedTerminals(this.tables, states, depth).join();
	}

	/**
	 * True for a keyword of `nameKeywordTokens` that the grammar continues as an identifier, so that the keyword is a name here,
	 * such as LEFT in the select list of SQLite. `identifierFollowers` caches the result for the identifier per stack.
	 */
	continuesAsName(expected: Expected, identifierFollowers: Map<Stack, string | undefined>): boolean {
		if (!this.rules.nameKeywordTokens.has(this.tables.symbolNames[expected.terminal])) return false;
		if (!identifierFollowers.has(expected.stack)) {
			identifierFollowers.set(expected.stack, this.#followersOf(expected.stack, this.identifierTerminal));
		}
		const followers = identifierFollowers.get(expected.stack);
		return followers !== undefined && this.#followersOf(expected.stack, expected.terminal) === followers;
	}

	/** True when the parser reads the keyword as its fallback token, which is a name. */
	isFallbackName(expected: Expected): boolean {
		return this.tables.fallback !== undefined
			&& resolveFallback(this.tables, expected.stack.states, expected.stack.depth, expected.terminal)
				!== expected.terminal;
	}

	/** True when the parser entered `state` from `previous` with the symbol. */
	#isEnteredBy(previous: number, symbol: number, state: number): boolean {
		const tables = this.tables;
		if (symbol < 0) return false;
		if (symbol < tables.terminalCount) return actionFor(tables, previous, symbol) === state;
		return nonterminalsWithGoto(tables, previous).includes(symbol) && gotoFor(tables, previous, symbol) === state;
	}

	/** The name positions from the gotos of the state that an identifier would be shifted from. */
	positionsAt(stack: Stack, before: readonly LexToken[], source: string): NamePosition[] {
		const tables = this.tables;
		const states = stack.states.slice(0, stack.depth);
		const depth = reduceBeforeShift(tables, states, stack.depth, this.identifierTerminal);
		if (depth < 0) return this.#typePositionAt(stack);
		const found = new Set<NamePosition>();
		const gotos = nonterminalsWithGoto(tables, states[depth - 1]);
		for (const { path, nonterminal, marks } of this.pathMarks) {
			if (!gotos.includes(nonterminal) || depth <= path.length) continue;
			let isOnStack = true;
			for (let step = 0; step < path.length && isOnStack; step++) {
				const index = depth - 1 - step;
				isOnStack = this.#isEnteredBy(states[index - 1], path[path.length - 1 - step], states[index]);
			}
			if (isOnStack) { for (const mark of marks) found.add(mark); }
		}
		if (found.size === 0) {
			for (const symbol of gotos) {
				const marks = this.rules.nameMarks[tables.symbolNames[symbol]];
				if (marks !== undefined) { for (const mark of marks) found.add(mark); }
			}
		}
		if (found.size > 1) found.delete('name');
		if (found.size === 1) {
			const position = this.rules.positionAfter(
				[...found][0],
				before[before.length - 2]?.kind,
				before[before.length - 1]?.kind,
				before,
				source,
			);
			if (position !== undefined) return [position];
		}
		return [...found];
	}

	/** The type position of a state that takes a type keyword and no identifier. */
	#typePositionAt(stack: Stack): NamePosition[] {
		for (const kind of this.rules.typeKeywordKinds ?? []) {
			const states = stack.states.slice(0, stack.depth);
			const depth = reduceBeforeShift(this.tables, states, stack.depth, terminalOf(this.grammar, kind));
			if (depth < 0) continue;
			const isType = nonterminalsWithGoto(this.tables, states[depth - 1]).some((symbol) =>
				this.rules.nameMarks[this.tables.symbolNames[symbol]]?.includes('type') === true
			);
			if (isType) return ['type'];
		}
		return [];
	}

	/** Feeds the tokens before the cursor. A last token that waits for its next token in the filter is not fed. */
	feedBefore(source: string, before: readonly LexToken[]): { stack: Stack; pendingKind: string | null } {
		const last = before[before.length - 1];
		if (last !== undefined && this.pendingKinds.has(last.kind)) {
			return { stack: this.feed(source, before.slice(0, -1)), pendingKind: last.kind };
		}
		return { stack: this.feed(source, before), pendingKind: null };
	}

	/** The keywords and the kinds of name that the grammar accepts at the offset. Only the statement at the offset is parsed. */
	analyze(source: string, text: TokenizedText, offset: number): SyntaxAnalysis {
		const tables = this.tables;
		const cursor = cursorAt(source, text, offset, this.rules.nameQuotes, this.rules.wordTokenKinds);
		const empty: SyntaxAnalysis = {
			cursor,
			replace: cursor.replace,
			prefix: cursor.prefix,
			qualifier: [],
			keywords: [],
			positions: [],
			phrases: new Map(),
			callKeywords: this.callKeywords,
		};
		// A dialect can quote a name like a string, as SQLite does after FROM. It is a name only where no value can stand.
		const isInString = isInText(source, text.tokens, offset, this.rules.nameQuotes, this.rules.dataKinds);
		const isStringName = isInString && cursor.replace.end > cursor.replace.start
			&& this.rules.nameQuotes[source[cursor.replace.start]] !== undefined;
		if (isInString && !isStringName) return empty;
		const { stack, pendingKind } = this.feedBefore(source, cursor.before);
		const qualifier = qualifierOf(cursor, this.dialect.tokenValue, this.rules.dotKind);

		let positionStack: Stack | null = stack;
		if (qualifier.names.length > 0) positionStack = this.feed(source, cursor.before.slice(0, qualifier.start));
		else if (pendingKind !== null) {
			positionStack = this.shift(stack, this.rules.lookaheadKind(pendingKind, this.rules.identifierKind));
		}
		const previousIndex = qualifier.names.length > 0 ? qualifier.start - 1 : cursor.before.length - 1;
		const positions = positionStack === null
			? []
			: this.positionsAt(positionStack, cursor.before.slice(0, previousIndex + 1), source);
		if (
			isStringName
			&& (positions.length === 0 || positions.includes('column') || positions.includes('function')
				|| positions.includes('routine'))
		) return empty;

		const found = new Set<string>();
		const phrases = new Map<string, string>();
		const textAfter = source.slice(cursor.replace.end, cursor.statement.end);
		const lookaheadSources = this.rules.lookaheadSources;
		const identifierFollowers = new Map<Stack, string | undefined>();
		for (const expected of this.expectedAtCursor(stack, pendingKind)) {
			const name = tables.symbolNames[expected.terminal];
			const isLookahead = lookaheadSources[name] !== undefined;
			const words = (this.keywordTexts.get(lookaheadSources[name] ?? name) ?? []).filter((word) => !found.has(word));
			if (
				words.length === 0
				|| (!isLookahead && (this.isFallbackName(expected) || this.continuesAsName(expected, identifierFollowers)))
			) continue;
			if (positions.length > 0 && !isLookahead && this.isNameOnlyKeyword(expected)) continue;
			for (const keywordText of words) {
				found.add(keywordText);
				const phrase = isLookahead ? keywordText : this.phraseOf(keywordText, expected, textAfter);
				if (phrase !== keywordText) phrases.set(keywordText, phrase);
			}
		}
		return {
			cursor,
			replace: cursor.replace,
			prefix: cursor.prefix,
			qualifier: qualifier.names,
			keywords: this.rules.keywordsAfter !== undefined
				? [...this.rules.keywordsAfter([...found].sort(), cursor.before)]
				: [...found].sort(),
			positions,
			phrases,
			callKeywords: this.callKeywords,
		};
	}

	/**
	 * The expected set at an offset of the source: the kinds of the source tokens that can come next after
	 * the tokens of the statement that end at or before the offset. A lookahead token of the filter is given
	 * as its source kind, and terminals that the lexer never produces are left out. For a syntax error,
	 * pass the start of the error.
	 */
	expectedAt(source: string, text: TokenizedText, offset: number): string[] {
		const tables = this.tables;
		const statement = statementTokensAt(text, offset);
		const { stack, pendingKind } = this.feedBefore(
			source,
			statement.tokens.filter((token) => token.end <= offset),
		);
		const found = new Set<number>();
		const lookaheadSources = this.rules.lookaheadSources;
		for (const expected of this.expectedAtCursor(stack, pendingKind)) {
			const name = tables.symbolNames[expected.terminal];
			const terminal = lookaheadSources[name] !== undefined
				? terminalOf(this.grammar, lookaheadSources[name])
				: expected.terminal;
			if (terminal !== endSymbol && this.costs.insertion[terminal] === Infinity) continue;
			found.add(terminal);
		}
		return [...found].sort((left, right) => left - right).map((terminal) => tables.symbolNames[terminal]);
	}
}

export function syntaxOf(analysis: SyntaxAnalysis): SyntaxCompletion {
	return {
		replace: analysis.replace,
		prefix: analysis.prefix,
		qualifier: analysis.qualifier,
		keywords: analysis.keywords,
		positions: analysis.positions,
	};
}
