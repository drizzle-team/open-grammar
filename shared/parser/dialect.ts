import type { Tables } from './tables.ts';
import type { CstElement, CstNode, LexResult, LexToken, ParseError, TokenClass } from './types.ts';

/** A token as the grammar sees it, after the token filter. */
export interface GrammarToken {
	/** The terminal name of the grammar. It can differ from the kind of the source token, for example `NOT_LA` for `NOT`. */
	readonly kind: string;
	/** The range in the input. A token that the filter made from several source tokens covers all of them. */
	readonly start: number;
	readonly end: number;
	/** The index of the first source token in the list that was given to the filter. */
	readonly tokenIndex: number;
	/** The number of source tokens that form this token. */
	readonly tokenCount: number;
	/**
	 * The end of the last source token that the filter read to decide this token, if that is after `end`.
	 * A lexical error before this offset happens before the parser sees this token.
	 */
	readonly readEnd?: number;
	/** An error that the filter raises when the parser reads this token, for example in an escape clause. */
	readonly error?: ParseError;
}

export interface FilterResult {
	readonly tokens: readonly GrammarToken[];
}

/** The tokens of one statement, as indexes into the token list of the lexer. */
export interface StatementRange {
	/** The first token of the statement. */
	readonly start: number;
	/** The end of the statement tokens, exclusive. The terminator is not part of the range. */
	readonly end: number;
	/** The index of the terminator token, for example `;`. Absent if the statement has none. */
	readonly terminator?: number;
}

export type CheckError = Omit<ParseError, 'statement'>;

/**
 * The tokens and nodes before the node of a check on the parser stack, from the start of the statement. They are the
 * finished parts of the rules that contain the node, so a check can see the scope that the database sees at this time.
 */
export interface CheckContext {
	readonly length: number;
	at(index: number): CstElement;
}

/** A grammar check. It runs when the parser builds a node of its rule. */
export type GrammarCheck = (node: CstNode, source: string, context: CheckContext) => CheckError | undefined;

/** What the recovery may change in the token stream, and at which cost. A lower total cost wins. */
export interface RecoveryCosts {
	/** The cost to insert a terminal, or Infinity for a terminal that the recovery must never insert. */
	insertion(kind: string): number;
	/** The cost to delete a token of this terminal. */
	deletion(kind: string): number;
	/** The token class of an inserted token. */
	tokenClass(kind: string): TokenClass;
}

export interface Dialect {
	readonly tables: Tables;
	tokenize(source: string): LexResult;
	/** Splits the tokens of the input into statements, in input order. `source` is the input of the tokens. */
	splitStatements(tokens: readonly LexToken[], source: string): readonly StatementRange[];
	/** Maps the non-trivia tokens of one statement, followed by its terminator if it has one, to the tokens that the grammar sees. */
	filterTokens(source: string, tokens: readonly LexToken[]): FilterResult;
	/** Grammar checks keyed by rule name. */
	readonly checks?: Readonly<Record<string, GrammarCheck>>;
	/**
	 * The syntax error for a token that has no action. The token is null at the end of the input. `tokens` are the
	 * grammar tokens of the statement, and `index` is the index of the token in them. A dialect can give the error
	 * another range, as a database does that reads more than one token before it decides.
	 */
	syntaxError(
		source: string,
		token: GrammarToken | null,
		tokens: readonly GrammarToken[],
		index: number,
	): { readonly message: string; readonly code?: string; readonly start?: number; readonly end?: number };
	/** The parse repairs a statement after a syntax error only when the dialect gives these costs. */
	readonly recovery?: RecoveryCosts;
}
