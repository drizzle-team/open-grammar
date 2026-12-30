import type { FilterResult as GrammarTokens, GrammarToken, RecoveryCosts } from '../../../shared/parser/dialect.ts';
import type { LexToken, ParseError, TokenClass } from '../../../shared/parser/types.ts';
import type { Keyword } from './generated/keywords.ts';
import { tokenValue, truncateIdentifier } from './lexer.ts';

/** SHA-256 hash of the upstream file that this filter ports, after `normalizeSource` in generator/upstream-hash.ts. */
export const upstreamFiles = {
	'parser.c': 'fabed7115b493dd6106d7ed949c06d357a50f8802f4a9f750aa82983975df5bf',
} as const;

const syntaxErrorCode = '42601';

/** A token as the grammar sees it. */
export interface FilteredToken {
	/** The terminal name in gram.y. */
	readonly kind: string;
	readonly start: number;
	readonly end: number;
	/** The index of the first input token that forms this token. */
	readonly tokenIndex: number;
	/** The number of input tokens that form this token: 3 for U&'...' UESCAPE '...', otherwise 1. */
	readonly tokenCount: number;
	/**
	 * The decoded value of an IDENT or SCONST that came from a UIDENT or USCONST token.
	 * Absent for all other tokens, and when the Unicode escapes have an error.
	 */
	readonly value?: string;
	/**
	 * The error of a U& token or its UESCAPE clause. Postgres raises it when the grammar asks for this token,
	 * after the lexer has read the next token, and the token after it when the next token is UESCAPE.
	 */
	readonly error?: ParseError;
}

export interface FilterResult {
	readonly tokens: FilteredToken[];
	/** Errors from UESCAPE clauses and from the Unicode escapes of U& tokens. */
	readonly errors: ParseError[];
}

/**
 * Returns the kind that a pending token gets when the next token has the kind `nextKind`,
 * as base_yylex in parser.c decides it. `nextKind` is undefined at the end of the statement.
 * UIDENT always becomes IDENT, and USCONST always becomes SCONST.
 */
export function lookaheadKind(pendingKind: string, nextKind: string | undefined): string {
	switch (pendingKind) {
		case 'FORMAT':
			return nextKind === 'JSON' ? 'FORMAT_LA' : pendingKind;
		case 'NOT':
			switch (nextKind) {
				case 'BETWEEN':
				case 'IN_P':
				case 'LIKE':
				case 'ILIKE':
				case 'SIMILAR':
					return 'NOT_LA';
			}
			return pendingKind;
		case 'NULLS_P':
			return nextKind === 'FIRST_P' || nextKind === 'LAST_P' ? 'NULLS_LA' : pendingKind;
		case 'WITH':
			return nextKind === 'TIME' || nextKind === 'ORDINALITY' ? 'WITH_LA' : pendingKind;
		case 'WITHOUT':
			return nextKind === 'TIME' ? 'WITHOUT_LA' : pendingKind;
		case 'UIDENT':
			return 'IDENT';
		case 'USCONST':
			return 'SCONST';
		default:
			return pendingKind;
	}
}

function scannerError(source: string, message: string, token: LexToken | undefined): ParseError {
	if (token === undefined) {
		return {
			kind: 'lexical',
			message: `${message} at end of input`,
			code: syntaxErrorCode,
			start: source.length,
			end: source.length,
			statement: 0,
		};
	}
	return {
		kind: 'lexical',
		message: `${message} at or near "${source.slice(token.start, token.end)}"`,
		code: syntaxErrorCode,
		start: token.start,
		end: token.end,
		statement: 0,
	};
}

function isHexDigit(code: number): boolean {
	return (code >= 48 && code <= 57) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102);
}

/** The check_uescapechar rule: hex digits, "+", quotes and whitespace cannot be the escape character. */
function isValidEscapeChar(char: string): boolean {
	const code = char.charCodeAt(0);
	if (isHexDigit(code) || code === 43 || code === 39 || code === 34) {
		return false;
	}
	return !(code === 32 || (code >= 9 && code <= 13));
}

function utf8Length(text: string, end: number): number {
	let bytes = 0;
	for (let index = 0; index < end; index++) {
		const code = text.charCodeAt(index);
		if (code < 0x80) {
			bytes += 1;
		} else if (code < 0x800) {
			bytes += 2;
		} else if (code >= 0xd800 && code <= 0xdbff) {
			bytes += 4;
			index++;
		} else {
			bytes += 3;
		}
	}
	return bytes;
}

/**
 * Converts the byte location that Postgres computes for an error to a source offset.
 * Postgres counts a character that the location cuts as a whole one, so the cursor moves past it.
 */
function sourceOffsetAfterBytes(source: string, start: number, byteCount: number): number {
	let position = start;
	let bytes = 0;
	while (bytes < byteCount && position < source.length) {
		const code = source.charCodeAt(position);
		if (code < 0x80) {
			bytes += 1;
		} else if (code < 0x800) {
			bytes += 2;
		} else if (code >= 0xd800 && code <= 0xdbff) {
			bytes += 4;
			position++;
		} else {
			bytes += 3;
		}
		position++;
	}
	return position;
}

/**
 * A port of str_udeescape. `literal` is the text between the quotes with doubled quotes already merged.
 * Postgres points errors at the byte offset of the escape inside `literal`, plus 3 for the U& prefix and the quote,
 * from the token start. That offset ignores merged quotes and continued string parts, and this port keeps that.
 */
export function decodeUnicodeEscapes(
	source: string,
	token: LexToken,
	literal: string,
	escape: string,
): { value: string; error: ParseError | undefined } {
	const escapeCode = escape.charCodeAt(0);
	const errorAt = (index: number, message: string, hint?: string): { value: string; error: ParseError } => {
		const offset = sourceOffsetAfterBytes(source, token.start, utf8Length(literal, index) + 3);
		const error: ParseError = hint === undefined
			? { kind: 'lexical', message, code: syntaxErrorCode, start: offset, end: offset, statement: 0 }
			: { kind: 'lexical', message, hint, code: syntaxErrorCode, start: offset, end: offset, statement: 0 };
		return { value: '', error };
	};
	let value = '';
	let pairFirst = 0;
	let index = 0;
	while (index < literal.length) {
		if (literal.charCodeAt(index) !== escapeCode) {
			if (pairFirst !== 0) {
				return errorAt(index, 'invalid Unicode surrogate pair');
			}
			value += literal[index];
			index++;
			continue;
		}
		let codePoint: number;
		let length: number;
		if (literal.charCodeAt(index + 1) === escapeCode) {
			if (pairFirst !== 0) {
				return errorAt(index, 'invalid Unicode surrogate pair');
			}
			value += escape;
			index += 2;
			continue;
		} else if (hexRun(literal, index + 1, 4)) {
			codePoint = Number.parseInt(literal.slice(index + 1, index + 5), 16);
			length = 5;
		} else if (literal.charCodeAt(index + 1) === 43 && hexRun(literal, index + 2, 6)) {
			codePoint = Number.parseInt(literal.slice(index + 2, index + 8), 16);
			length = 8;
		} else {
			return errorAt(index, 'invalid Unicode escape', 'Unicode escapes must be \\XXXX or \\+XXXXXX.');
		}
		if (codePoint <= 0 || codePoint > 0x10ffff) {
			return errorAt(index, 'invalid Unicode escape value');
		}
		const isSecond = codePoint >= 0xdc00 && codePoint <= 0xdfff;
		if (pairFirst !== 0) {
			if (!isSecond) {
				return errorAt(index, 'invalid Unicode surrogate pair');
			}
			codePoint = ((pairFirst & 0x3ff) << 10) + (codePoint & 0x3ff) + 0x10000;
			pairFirst = 0;
		} else if (isSecond) {
			return errorAt(index, 'invalid Unicode surrogate pair');
		}
		if (codePoint >= 0xd800 && codePoint <= 0xdbff) {
			pairFirst = codePoint;
		} else {
			value += String.fromCodePoint(codePoint);
		}
		index += length;
	}
	if (pairFirst !== 0) {
		return errorAt(index, 'invalid Unicode surrogate pair');
	}
	return { value, error: undefined };
}

function hexRun(text: string, start: number, count: number): boolean {
	for (let index = start; index < start + count; index++) {
		if (!isHexDigit(text.charCodeAt(index))) {
			return false;
		}
	}
	return true;
}

/**
 * The token filter: a port of base_yylex in parser.c.
 * `tokens` are the non-trivia tokens of one statement. Include its ";" terminator, because an error
 * after UESCAPE quotes the token that follows, and that can be the terminator.
 *
 * Postgres reads the next token before it decodes a U& token. When that token is a lexical error,
 * Postgres stops with the lexical error, so the filter then does not report errors for the U& token.
 * After a UESCAPE error, the U& token still becomes IDENT or SCONST without a value, so that the parse can continue.
 */
export function filterTokens(source: string, tokens: readonly LexToken[]): FilterResult {
	const output: FilteredToken[] = [];
	const errors: ParseError[] = [];
	const count = tokens.length;
	for (let index = 0; index < count; index++) {
		const token = tokens[index];
		const kind = token.kind;
		const next = index + 1 < count ? tokens[index + 1] : undefined;
		if (kind !== 'UIDENT' && kind !== 'USCONST') {
			output.push({
				kind: lookaheadKind(kind, next?.kind),
				start: token.start,
				end: token.end,
				tokenIndex: index,
				tokenCount: 1,
			});
			continue;
		}

		const resultKind = kind === 'UIDENT' ? 'IDENT' : 'SCONST';
		let escape = '\\';
		let tokenCount = 1;
		let isBlocked = next?.kind === 'invalid';
		let error: ParseError | undefined;
		if (next?.kind === 'UESCAPE') {
			const third = index + 2 < count ? tokens[index + 2] : undefined;
			tokenCount = 2;
			if (third?.kind === 'invalid') {
				isBlocked = true;
			} else if (third?.kind !== 'SCONST') {
				error = scannerError(source, 'UESCAPE must be followed by a simple string literal', third);
			} else {
				tokenCount = 3;
				escape = tokenValue(source, third);
				if (escape.length !== 1 || escape.charCodeAt(0) >= 0x80 || !isValidEscapeChar(escape)) {
					error = scannerError(source, 'invalid Unicode escape character', third);
				}
			}
		}
		const last = tokens[index + tokenCount - 1];
		let value: string | undefined;
		if (!isBlocked && error === undefined) {
			const decoded = decodeUnicodeEscapes(source, token, tokenValue(source, token), escape);
			error = decoded.error;
			if (error === undefined) {
				value = resultKind === 'IDENT' ? truncateIdentifier(decoded.value) : decoded.value;
			}
		}
		const filtered: { -readonly [K in keyof FilteredToken]: FilteredToken[K] } = {
			kind: resultKind,
			start: token.start,
			end: last.end,
			tokenIndex: index,
			tokenCount,
		};
		if (value !== undefined) {
			filtered.value = value;
		}
		if (error !== undefined) {
			filtered.error = error;
			errors.push(error);
		}
		output.push(filtered);
		index += tokenCount - 1;
	}
	return { tokens: output, errors };
}

/** The source token kinds after which base_yylex in parser.c reads one more token before it returns. */
const lookaheadKinds = new Set(['FORMAT', 'NOT', 'NULLS_P', 'WITH', 'WITHOUT', 'UIDENT', 'USCONST']);

/** The token filter of Postgres, with the end of the last source token that base_yylex reads for each grammar token. */
export function filterWithReadEnd(source: string, tokens: readonly LexToken[]): GrammarTokens {
	const result = filterTokens(source, tokens);
	const filtered: GrammarToken[] = result.tokens;
	for (let index = 0; index < filtered.length; index++) {
		const token = filtered[index];
		const sourceIndex = token.tokenIndex;
		if (token.tokenCount === 1 && sourceIndex + 1 < tokens.length && lookaheadKinds.has(tokens[sourceIndex].kind)) {
			filtered[index] = { ...token, readEnd: tokens[sourceIndex + 1].end };
		} else if (token.tokenCount === 2) {
			// After UESCAPE, base_yylex reads one more token, also when that token is no string literal.
			filtered[index] = { ...token, readEnd: sourceIndex + 2 < tokens.length ? tokens[sourceIndex + 2].end : Infinity };
		}
	}
	return result;
}

/**
 * The syntax error of Postgres for a token without an action, or for the end of the input.
 * The text is the source text of the grammar token. For U&"..." UESCAPE '...' that is all three source tokens with the trivia between them.
 */
export function describeSyntaxError(
	source: string,
	token: GrammarToken | null,
): { readonly message: string; readonly code: string } {
	if (token === null) return { message: 'syntax error at end of input', code: syntaxErrorCode };
	return { message: `syntax error at or near "${source.slice(token.start, token.end)}"`, code: syntaxErrorCode };
}

/** Terminals of gram.y that the lexer and the filter never give to the parser from plain SQL text. */
const unproducedTerminals = new Set([
	'UIDENT',
	'USCONST',
	'UMINUS',
	'FORMAT_LA',
	'NOT_LA',
	'NULLS_LA',
	'WITH_LA',
	'WITHOUT_LA',
]);
const operatorTerminals = new Set([
	'Op',
	'TYPECAST',
	'COLON_EQUALS',
	'EQUALS_GREATER',
	'LESS_EQUALS',
	'GREATER_EQUALS',
	'NOT_EQUALS',
	'<',
	'>',
	'=',
	'+',
	'-',
	'*',
	'/',
	'%',
	'^',
]);
const constantClasses: Readonly<Record<string, TokenClass>> = {
	ICONST: 'number',
	FCONST: 'number',
	SCONST: 'string',
	BCONST: 'string',
	XCONST: 'string',
	PARAM: 'parameter',
};

/** An identifier and a closing bracket are the cheapest insertions, and a keyword is the most expensive one. */
export function createRecoveryCosts(keywordList: readonly Keyword[]): RecoveryCosts {
	const keywordTokens = new Set(keywordList.map((keyword) => keyword.token));
	return {
		insertion(kind) {
			if (unproducedTerminals.has(kind) || kind.startsWith('MODE_')) return Infinity;
			if (kind === 'IDENT' || kind === ')' || kind === ']') return 1;
			if (keywordTokens.has(kind)) return 3;
			return 2;
		},
		deletion() {
			return 2;
		},
		tokenClass(kind) {
			if (kind === 'IDENT') return 'identifier';
			if (keywordTokens.has(kind)) return 'keyword';
			if (operatorTerminals.has(kind)) return 'operator';
			return constantClasses[kind] ?? 'punctuation';
		},
	};
}
