/**
 * Shared types of the dialect-neutral core.
 *
 * All offsets are UTF-16 code unit offsets into the input string.
 * The core never reads token text. Only a dialect knows what a keyword or an identifier is.
 */

export type TriviaKind = 'whitespace' | 'line_comment' | 'block_comment';

/** The class of a token for highlighting. A dialect lexer sets it. */
export type TokenClass =
	| 'keyword'
	| 'identifier'
	| 'quoted_identifier'
	| 'string'
	| 'number'
	| 'operator'
	| 'punctuation'
	| 'parameter'
	| 'comment'
	| 'whitespace'
	| 'invalid';

/**
 * One token from a dialect lexer. The lexer returns every token of the input,
 * including whitespace and comments, so the tokens cover the input without gaps.
 */
export interface LexToken {
	/**
	 * For a grammar token: the terminal name of the grammar, for example "SELECT", "IDENT" or ";".
	 * For trivia: a TriviaKind.
	 * For text that is no valid token: "invalid".
	 */
	readonly kind: string;
	readonly start: number;
	readonly end: number;
	readonly tokenClass: TokenClass;
	/** True for whitespace and comments. The parser never sees trivia. */
	readonly isTrivia: boolean;
}

export interface LexResult {
	readonly tokens: LexToken[];
	/** Lexical errors in input order. The lexer continues after an error. */
	readonly errors: ParseError[];
}

export interface Trivia {
	readonly kind: TriviaKind;
	readonly start: number;
	readonly end: number;
}

/** A leaf of the CST. */
export interface CstToken {
	readonly type: 'token';
	/** The terminal name of the grammar, for example "SELECT", "IDENT" or ";". */
	readonly kind: string;
	readonly tokenClass: TokenClass;
	readonly start: number;
	readonly end: number;
	/** Whitespace and comments between the previous token and this token. */
	readonly leading: readonly Trivia[];
	/** True for a token that the recovery inserted. Such a token has zero width. */
	readonly isMissing: boolean;
}

/** An inner node of the CST. */
export interface CstNode {
	readonly type: 'node';
	/** The rule name of the grammar, for example "select_no_parens". The kind "error" holds input that no rule accepted. */
	readonly kind: string;
	/** The production number in the tables, or -1 for an error node. */
	readonly production: number;
	/** For a node without tokens, start and end are both the start of the next token. */
	readonly start: number;
	readonly end: number;
	readonly children: readonly CstElement[];
}

export type CstElement = CstNode | CstToken;

export type ParseErrorKind = 'lexical' | 'syntax' | 'check';

/** Plain data. A consumer finds the CST node of an error by offset. */
export interface ParseError {
	readonly kind: ParseErrorKind;
	/** The message text of the database, for example: syntax error at or near "FROM". */
	readonly message: string;
	readonly detail?: string;
	readonly hint?: string;
	/** The error code of the dialect. For Postgres, the SQLSTATE. */
	readonly code?: string;
	readonly start: number;
	readonly end: number;
	/** The index of the statement in the input. */
	readonly statement: number;
}

export interface ParsedStatement {
	readonly index: number;
	/** The range of the statement without the terminator and without surrounding trivia. */
	readonly start: number;
	readonly end: number;
	/** The root node. Its kind is the start rule of the grammar. */
	readonly cst: CstNode;
	/** The token that ends the statement, for example ";". Absent for the last statement without one. */
	readonly terminator?: CstToken;
	/** One error at most until a dialect reports more: the first error in parse order. */
	readonly errors: readonly ParseError[];
	/** True when the recovery changed the token stream. Such a statement gets no AST. */
	readonly hasRepair: boolean;
}

export interface ParseResult {
	readonly source: string;
	readonly statements: readonly ParsedStatement[];
	/** All lexical, syntax and check errors of all statements, in input order. */
	readonly errors: readonly ParseError[];
	/** Trivia after the last token of the input. */
	readonly trailing: readonly Trivia[];
}
