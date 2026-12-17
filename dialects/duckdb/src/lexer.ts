import type { LexResult, LexToken, ParseError, TokenClass } from '../../../shared/parser/types.ts';
import { keywords, type Keyword } from './generated/keywords.ts';

/**
 * SHA-256 hashes of the upstream files that this lexer ports, after `normalizeSource` in generator/upstream-hash.ts. The paths
 * are relative to `dialects/duckdb/upstream/`. DuckDB strips the Unicode spaces of `StripUnicodeSpaces` in parser.cpp before
 * the legacy parser reads the text. pg_functions.cpp has the functions that throw instead of the functions of Postgres, and
 * the size of the buffer of an error message.
 */
export const upstreamFiles = {
	'legacy-parser-bcdf276132fe/third_party/libpg_query/scan.l': 'f6fdb57e4156231f4306a0fb30d08ac0f4e0faff627acb25ad4d755d535f5ffc',
	'legacy-parser-bcdf276132fe/third_party/libpg_query/pg_functions.cpp': '13362f49bd45956fbf0c86659c74e0780413d158d23ad900ff832ab64156848e',
	'legacy-parser-bcdf276132fe/third_party/libpg_query/src_common_keywords.cpp': '46fe349bb77294334dad9ddb8613c6365c96e4411a51d23c2a3f28140d5a1d7a',
	'duckdb-v2.0.1/src/parser/parser.cpp': '65ed94b15174a9e2be2a8bb4f542d58932b86a617810f4b8d65672aa7de17e8f',
} as const;

const syntaxErrorCode = '42601';
const maxInt32 = 2147483647;
/** NAMEDATALEN: an operator of this length or longer is an error. */
const maxOperatorLength = 64;

const tab = 9;
const lineFeed = 10;
const formFeed = 12;
const carriageReturn = 13;
const space = 32;
const doubleQuote = 34;
const dollar = 36;
const ampersand = 38;
const singleQuote = 39;
const asterisk = 42;
const plus = 43;
const minus = 45;
const dot = 46;
const slash = 47;
const digitZero = 48;
const digitSeven = 55;
const digitNine = 57;
const colon = 58;
const equals = 61;
const greaterThan = 62;
const questionMark = 63;
const backslash = 92;
const underscore = 95;

interface KeywordTable {
	readonly byName: ReadonlyMap<string, Keyword>;
	readonly maxLength: number;
}

function createKeywordTable(list: readonly Keyword[]): KeywordTable {
	const byName = new Map<string, Keyword>();
	let maxLength = 0;
	for (const keyword of list) {
		byName.set(keyword.name, keyword);
		maxLength = Math.max(maxLength, keyword.name.length);
	}
	return { byName, maxLength };
}

const duckdbKeywords = createKeywordTable(keywords);

/** The keyword of a word, or undefined. Only ASCII letters fold to lower case, as in ScanKeywordLookup. */
function findKeywordIn(table: KeywordTable, word: string): Keyword | undefined {
	if (word.length > table.maxLength) return undefined;
	for (let index = 0; index < word.length; index++) {
		if (word.charCodeAt(index) >= 0x80) return undefined;
	}
	return table.byName.get(word.toLowerCase());
}

/** The {space} class of scan.l. A vertical tab is not in it. */
function isSpace(code: number): boolean {
	return code === space || code === tab || code === lineFeed || code === carriageReturn || code === formFeed;
}

/** The Unicode spaces that `StripUnicodeSpaces` replaces with ASCII spaces outside quotes and line comments. */
function isUnicodeSpace(code: number): boolean {
	return code === 0xa0 || (code >= 0x2000 && code <= 0x200b) || code === 0x202f || code === 0x205f || code === 0x2060 || code === 0x3000 || code === 0xfeff;
}

function isNewline(code: number): boolean {
	return code === lineFeed || code === carriageReturn;
}

function isDigit(code: number): boolean {
	return code >= digitZero && code <= digitNine;
}

function isHexDigit(code: number): boolean {
	return isDigit(code) || (code >= 97 && code <= 102) || (code >= 65 && code <= 70);
}

function isOctalDigit(code: number): boolean {
	return code >= digitZero && code <= digitSeven;
}

/** DuckDB reads UTF-8 bytes, and every byte of a non-ASCII character is an identifier character. */
function isIdentifierStart(code: number): boolean {
	return (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || code === underscore || (code >= 0x80 && !isUnicodeSpace(code));
}

function isIdentifierContinue(code: number): boolean {
	return isIdentifierStart(code) || isDigit(code) || code === dollar;
}

/** The {op_chars} class of scan.l: `~ ! @ ^ & | ` + - * / % < > =`. */
function isOperatorChar(code: number): boolean {
	switch (code) {
		case 126:
		case 33:
		case 64:
		case 94:
		case ampersand:
		case 124:
		case 96:
		case plus:
		case minus:
		case asterisk:
		case slash:
		case 37:
		case 60:
		case greaterThan:
		case equals:
			return true;
		default:
			return false;
	}
}

/** The {self} class of scan.l, which the lexer returns as single characters: `, ( ) [ ] . ; : + - * / % ^ < > =`. */
function isSelfChar(code: number): boolean {
	return ',()[].;:+-*/%^<>='.includes(String.fromCharCode(code));
}

/** The fixed operator rules of scan.l, longest first. When {operator} matches the same length, the fixed rule wins. */
const fixedOperators: readonly (readonly [string, string])[] = [
	['->>', 'DOUBLE_ARROW'],
	['->', 'SINGLE_ARROW'],
	['**', 'POWER_OF'],
	['//', 'INTEGER_DIVISION'],
	['=>', 'EQUALS_GREATER'],
	['<=', 'LESS_EQUALS'],
	['>=', 'GREATER_EQUALS'],
	['<>', 'NOT_EQUALS'],
	['!=', 'NOT_EQUALS'],
];

/** The tokens of an operator that the {operator} action shortens to two characters. */
const shortenedOperators: Readonly<Record<string, string>> = { '=>': 'EQUALS_GREATER', '>=': 'GREATER_EQUALS', '<=': 'LESS_EQUALS', '<>': 'NOT_EQUALS', '!=': 'NOT_EQUALS' };

function scanIdentifierRest(source: string, position: number): number {
	while (position < source.length && isIdentifierContinue(source.charCodeAt(position))) position++;
	return position;
}

/** Scans `{integer}`: digits with single underscores between them. `position` is at a digit. */
function scanInteger(source: string, position: number): number {
	position++;
	for (;;) {
		const code = source.charCodeAt(position);
		if (isDigit(code)) position++;
		else if (code === underscore && isDigit(source.charCodeAt(position + 1))) position += 2;
		else return position;
	}
}

function lineEnd(source: string, position: number): number {
	while (position < source.length && !isNewline(source.charCodeAt(position))) position++;
	return position;
}

/**
 * Checks the {quotecontinue} rule after the closing quote of a string part. Two parts form one string only when the
 * whitespace between them has a newline. Returns the offset of the opening quote of the next part, or -1.
 */
function findContinuation(source: string, position: number): number {
	const length = source.length;
	while (position < length) {
		const code = source.charCodeAt(position);
		if (code === space || code === tab || code === formFeed) position++;
		else if (code === minus && source.charCodeAt(position + 1) === minus) position = lineEnd(source, position);
		else break;
	}
	if (position >= length || !isNewline(source.charCodeAt(position))) return -1;
	position++;
	while (position < length) {
		const code = source.charCodeAt(position);
		if (isSpace(code)) position++;
		else if (code === minus && source.charCodeAt(position + 1) === minus) {
			position = lineEnd(source, position);
			if (position >= length) return -1;
			position++;
		} else break;
	}
	return source.charCodeAt(position) === singleQuote ? position : -1;
}

/** The digits fit an int4 after strtol, as process_integer_literal checks. Underscores are skipped. */
function fitsInt32(source: string, start: number, end: number): boolean {
	let value = 0;
	for (let index = start; index < end; index++) {
		const code = source.charCodeAt(index);
		if (code === underscore) continue;
		value = value * 10 + code - digitZero;
		if (value > maxInt32) return false;
	}
	return true;
}

function createError(message: string, start: number, end: number): ParseError {
	return { kind: 'lexical', message, code: syntaxErrorCode, start, end, statement: 0 };
}

/**
 * An error as scanner_yyerror reports it: the message, then the text from the start of the token to the end of the current
 * match, or "at end of input". DuckDB places the error at the start of the token.
 */
function scannerError(source: string, message: string, start: number, textEnd: number): ParseError {
	if (start >= source.length) return createError(`${message} at end of input`, source.length, source.length);
	return createError(`${message} at or near "${source.slice(start, textEnd)}"`, start, textEnd);
}

/**
 * The error of a function that the C++ port of DuckDB replaces with one that throws, such as pg_verifymbstr, or errhint in
 * an ereport call. Its message has no position, so the error covers the whole token.
 */
function missingFunctionError(name: string, start: number, end: number): ParseError {
	return createError(`${name} NOT IMPLEMENTED`, start, end);
}

type StringMode = 'standard' | 'extended' | 'bit' | 'hex';

interface StringScan {
	readonly end: number;
	readonly error: ParseError | undefined;
}

function isSurrogateFirst(value: number): boolean {
	return value >= 0xd800 && value <= 0xdbff;
}

function isSurrogateSecond(value: number): boolean {
	return value >= 0xdc00 && value <= 0xdfff;
}

function countHexDigits(source: string, position: number, max: number): number {
	let count = 0;
	while (count < max && isHexDigit(source.charCodeAt(position + count))) count++;
	return count;
}

/**
 * Scans the body of a quoted string from `position` after the opening quote, with its continued parts. `tokenStart` is the
 * start of the token, where DuckDB points each error in a string. An escape that makes a byte 0 or a byte above 0x7f sets
 * saw_non_ascii, and then the end of the string calls pg_verifymbstr, which throws.
 */
function scanString(source: string, tokenStart: number, position: number, mode: StringMode): StringScan {
	const length = source.length;
	const unterminated = mode === 'bit' ? 'unterminated bit string literal' : mode === 'hex' ? 'unterminated hexadecimal string literal' : 'unterminated quoted string';
	let sawNonAscii = false;
	for (;;) {
		if (mode !== 'extended') {
			let quote = source.indexOf("'", position);
			while (quote >= 0 && mode === 'standard' && source.charCodeAt(quote + 1) === singleQuote) quote = source.indexOf("'", quote + 2);
			if (quote < 0) return { end: length, error: scannerError(source, unterminated, tokenStart, length) };
			const next = findContinuation(source, quote + 1);
			if (next < 0) return { end: quote + 1, error: undefined };
			position = next + 1;
			continue;
		}
		for (;;) {
			if (position >= length) return { end: length, error: scannerError(source, unterminated, tokenStart, length) };
			const code = source.charCodeAt(position);
			if (code === singleQuote) {
				if (source.charCodeAt(position + 1) === singleQuote) {
					position += 2;
					continue;
				}
				break;
			}
			if (code !== backslash) {
				position++;
				continue;
			}
			const next = source.charCodeAt(position + 1);
			if (next === 117 || next === 85) {
				const wanted = next === 117 ? 4 : 8;
				const count = countHexDigits(source, position + 2, wanted);
				const escapeEnd = position + 2 + count;
				if (count < wanted) return { end: escapeEnd, error: missingFunctionError('errhint', tokenStart, escapeEnd) };
				const value = Number.parseInt(source.slice(position + 2, escapeEnd), 16);
				if (isSurrogateFirst(value)) {
					// The state xeu wants the second half of the pair as the next escape.
					const second = source.charCodeAt(escapeEnd + 1);
					const secondCount = second === 117 || second === 85 ? countHexDigits(source, escapeEnd + 2, second === 117 ? 4 : 8) : 0;
					const isEscape = source.charCodeAt(escapeEnd) === backslash && (second === 117 || second === 85);
					if (isEscape && secondCount < (second === 117 ? 4 : 8)) return { end: escapeEnd + 2 + secondCount, error: missingFunctionError('errhint', tokenStart, escapeEnd + 2 + secondCount) };
					const secondEnd = escapeEnd + 2 + secondCount;
					if (!isEscape || !isSurrogateSecond(Number.parseInt(source.slice(escapeEnd + 2, secondEnd), 16))) {
						const textEnd = isEscape ? secondEnd : Math.min(escapeEnd + 1, length);
						return { end: textEnd, error: scannerError(source, 'invalid Unicode surrogate pair', tokenStart, textEnd) };
					}
					return { end: secondEnd, error: missingFunctionError('unicode_to_utf8', tokenStart, secondEnd) };
				}
				if (isSurrogateSecond(value)) return { end: escapeEnd, error: scannerError(source, 'invalid Unicode surrogate pair', tokenStart, escapeEnd) };
				if (value === 0 || value > 0x10ffff) return { end: escapeEnd, error: scannerError(source, 'invalid Unicode escape value', tokenStart, escapeEnd) };
				return { end: escapeEnd, error: missingFunctionError('unicode_to_utf8', tokenStart, escapeEnd) };
			}
			if (position + 1 >= length) {
				position++;
				continue;
			}
			if (isOctalDigit(next)) {
				let end = position + 2;
				while (end < position + 4 && isOctalDigit(source.charCodeAt(end))) end++;
				const value = Number.parseInt(source.slice(position + 1, end), 8) & 0xff;
				if (value === 0 || value >= 0x80) sawNonAscii = true;
				position = end;
			} else if (next === 120 && isHexDigit(source.charCodeAt(position + 2))) {
				const end = position + 2 + countHexDigits(source, position + 2, 2);
				const value = Number.parseInt(source.slice(position + 2, end), 16);
				if (value === 0 || value >= 0x80) sawNonAscii = true;
				position = end;
			} else {
				// unescape_single_char sees the first UTF-8 byte of a non-ASCII character, which has the high bit.
				if (next >= 0x80) sawNonAscii = true;
				position += 2;
			}
		}
		const next = findContinuation(source, position + 1);
		if (next < 0) {
			const end = position + 1;
			return { end, error: sawNonAscii ? missingFunctionError('pg_verifymbstr', tokenStart, end) : undefined };
		}
		position = next + 1;
	}
}

/** The offset of the `$` that ends the opening delimiter of a dollar-quoted string, or -1. */
function dollarTagEnd(source: string, start: number): number {
	let position = start + 1;
	if (source.charCodeAt(position) === dollar) return position;
	if (!isIdentifierStart(source.charCodeAt(position))) return -1;
	position++;
	for (;;) {
		const code = source.charCodeAt(position);
		if (code === dollar) return position;
		if (!(isIdentifierStart(code) || isDigit(code))) return -1;
		position++;
	}
}

/**
 * The end of the optional `UESCAPE 'c'` after a string or identifier with Unicode escapes, which belongs to its token,
 * or `position` when none follows.
 */
function uescapeEnd(source: string, position: number): number {
	let index = position;
	while (isSpace(source.charCodeAt(index))) index++;
	if (source.slice(index, index + 7).toLowerCase() !== 'uescape') return position;
	index += 7;
	while (isSpace(source.charCodeAt(index))) index++;
	if (source.charCodeAt(index) !== singleQuote || source.charCodeAt(index + 2) !== singleQuote || source.charCodeAt(index + 1) === singleQuote) return position;
	return index + 3;
}

/**
 * The error of a string or identifier with Unicode escapes, from litbuf_udeescape. The C++ port of DuckDB has no
 * unicode_to_utf8 and no pg_verifymbstr, so each such token is an error.
 */
function unicodeEscapeError(source: string, start: number, bodyStart: number, bodyEnd: number, end: number): ParseError {
	const escapeEnd = uescapeEnd(source, bodyEnd + 1);
	const escape = escapeEnd > bodyEnd + 1 ? source[escapeEnd - 2] : '\\';
	if (escapeEnd > bodyEnd + 1 && (isHexDigit(escape.charCodeAt(0)) || '+\'"'.includes(escape) || isSpace(escape.charCodeAt(0)))) {
		return scannerError(source, 'invalid Unicode escape character', escapeEnd - 2, escapeEnd);
	}
	const body = source.slice(bodyStart, bodyEnd);
	let pairFirst = 0;
	for (let index = 0; index < body.length; ) {
		if (body[index] !== escape) {
			if (pairFirst !== 0) return scannerError(source, 'invalid Unicode surrogate pair', bodyStart + index, end);
			index++;
			continue;
		}
		if (body[index + 1] === escape) {
			if (pairFirst !== 0) return scannerError(source, 'invalid Unicode surrogate pair', bodyStart + index, end);
			index += 2;
			continue;
		}
		const isLong = body[index + 1] === '+';
		const digits = isLong ? 6 : 4;
		const digitStart = index + (isLong ? 2 : 1);
		if (countHexDigits(body, digitStart, digits) < digits) return scannerError(source, 'invalid Unicode escape value', bodyStart + index, end);
		const value = Number.parseInt(body.slice(digitStart, digitStart + digits), 16);
		if (pairFirst !== 0) {
			if (!isSurrogateSecond(value)) return scannerError(source, 'invalid Unicode surrogate pair', bodyStart + index, end);
			return missingFunctionError('unicode_to_utf8', start, end);
		}
		if (isSurrogateSecond(value)) return scannerError(source, 'invalid Unicode surrogate pair', start, end);
		if (!isSurrogateFirst(value)) return missingFunctionError('unicode_to_utf8', start, end);
		pairFirst = value;
		index = digitStart + digits;
	}
	if (pairFirst !== 0) return scannerError(source, 'invalid Unicode surrogate pair', bodyEnd, end);
	return missingFunctionError('pg_verifymbstr', start, end);
}

/**
 * The length of the operator at `start` after the action of {operator} in scan.l: a comment start inside ends it, and a
 * trailing + or - goes back to the input unless the operator has a character that SQL operators lack.
 */
function operatorLength(source: string, start: number, end: number): number {
	let length = end - start;
	for (let index = start; index < end - 1; index++) {
		const code = source.charCodeAt(index);
		const next = source.charCodeAt(index + 1);
		if ((code === slash && next === asterisk) || (code === minus && next === minus)) {
			length = index - start;
			break;
		}
	}
	while (length > 1) {
		const last = source.charCodeAt(start + length - 1);
		if (last !== plus && last !== minus) break;
		let hasNonSqlChar = false;
		for (let index = start + length - 2; index >= start; index--) {
			if ('~!@^&|`?%'.includes(source[index])) {
				hasNonSqlChar = true;
				break;
			}
		}
		if (hasNonSqlChar) break;
		length--;
	}
	return length;
}

/**
 * Splits SQL into tokens, as the lexer of the legacy parser of DuckDB (scan.l) does, and keeps whitespace and comments as
 * trivia. The tokens cover the input without gaps. A lexical error does not stop the lexer: the bad text becomes one
 * token of kind "invalid", and the lexer continues after it.
 */
export function tokenize(source: string): LexResult {
	return tokenizeWith(duckdbKeywords, source);
}

function tokenizeWith(keywordTable: KeywordTable, source: string): LexResult {
	const tokens: LexToken[] = [];
	const errors: ParseError[] = [];
	const length = source.length;
	let position = 0;

	const push = (kind: string, start: number, end: number, tokenClass: TokenClass, isTrivia = false): void => {
		tokens.push({ kind, start, end, tokenClass, isTrivia });
	};
	const fail = (error: ParseError, start: number, end: number): void => {
		errors.push(error);
		tokens.push({ kind: 'invalid', start, end, tokenClass: 'invalid', isTrivia: false });
	};
	const pushString = (start: number, bodyStart: number, mode: StringMode): number => {
		const scan = scanString(source, start, bodyStart, mode);
		if (scan.error !== undefined) fail(scan.error, start, scan.end);
		else push(mode === 'bit' ? 'BCONST' : mode === 'hex' ? 'XCONST' : 'SCONST', start, scan.end, 'string');
		return scan.end;
	};
	/** A quoted identifier, or with `isUnicode` one with Unicode escapes, which is always an error in DuckDB. */
	const pushQuotedIdentifier = (start: number, bodyStart: number, isUnicode: boolean): number => {
		let quote = source.indexOf('"', bodyStart);
		while (quote >= 0 && source.charCodeAt(quote + 1) === doubleQuote) quote = source.indexOf('"', quote + 2);
		if (quote < 0) {
			fail(scannerError(source, 'unterminated quoted identifier', start, length), start, length);
			return length;
		}
		if (quote === bodyStart) {
			fail(scannerError(source, 'zero-length delimited identifier', start, quote + 1), start, quote + 1);
			return quote + 1;
		}
		if (!isUnicode) {
			push('IDENT', start, quote + 1, 'quoted_identifier');
			return quote + 1;
		}
		const end = uescapeEnd(source, quote + 1);
		fail(unicodeEscapeError(source, start, bodyStart, quote, end), start, end);
		return end;
	};
	const pushUnicodeString = (start: number): number => {
		const scan = scanString(source, start, start + 3, 'standard');
		if (scan.error !== undefined) {
			fail(scan.error, start, scan.end);
			return scan.end;
		}
		const end = uescapeEnd(source, scan.end);
		fail(unicodeEscapeError(source, start, start + 3, scan.end - 1, end), start, end);
		return end;
	};
	const pushInteger = (start: number, end: number): void => {
		push(fitsInt32(source, start, end) ? 'ICONST' : 'FCONST', start, end, 'number');
	};
	/** {integer}, {decimal}, {decimalfail}, {real}, {realfail1} and {realfail2}, by the longest match. */
	const pushNumber = (start: number): number => {
		let end: number;
		let isDecimal = false;
		if (source.charCodeAt(start) === dot) {
			end = scanInteger(source, start + 1);
			isDecimal = true;
		} else {
			end = scanInteger(source, start);
			if (source.charCodeAt(end) === dot) {
				// {decimalfail}: "1..10" is 1, DOT_DOT, 10.
				if (source.charCodeAt(end + 1) === dot) {
					pushInteger(start, end);
					return end;
				}
				end++;
				isDecimal = true;
				if (isDigit(source.charCodeAt(end))) end = scanInteger(source, end);
			}
		}
		const next = source.charCodeAt(end);
		if (next === 101 || next === 69) {
			const sign = source.charCodeAt(end + 1);
			const digitsStart = sign === plus || sign === minus ? end + 2 : end + 1;
			if (isDigit(source.charCodeAt(digitsStart))) {
				const realEnd = scanInteger(source, digitsStart);
				push('FCONST', start, realEnd, 'number');
				return realEnd;
			}
			// {realfail1} and {realfail2} give back the exponent and treat the rest as a decimal.
			push('FCONST', start, end, 'number');
			return end;
		}
		if (isDecimal) push('FCONST', start, end, 'number');
		else pushInteger(start, end);
		return end;
	};
	const pushWord = (start: number): number => {
		const end = scanIdentifierRest(source, start + 1);
		const keyword = findKeywordIn(keywordTable, source.slice(start, end));
		if (keyword !== undefined) push(keyword.token, start, end, 'keyword');
		else push('IDENT', start, end, 'identifier');
		return end;
	};

	while (position < length) {
		const start = position;
		const code = source.charCodeAt(position);

		if (isSpace(code) || isUnicodeSpace(code)) {
			position++;
			while (position < length && (isSpace(source.charCodeAt(position)) || isUnicodeSpace(source.charCodeAt(position)))) position++;
			push('whitespace', start, position, 'whitespace', true);
			continue;
		}

		const next = source.charCodeAt(position + 1);
		if (code === minus && next === minus) {
			position = lineEnd(source, position);
			push('line_comment', start, position, 'comment', true);
			continue;
		}
		if (code === slash && next === asterisk) {
			position = scanBlockComment(source, position);
			if (position < 0) {
				position = length;
				fail(scannerError(source, 'unterminated /* comment', start, length), start, length);
			} else {
				push('block_comment', start, position, 'comment', true);
			}
			continue;
		}
		switch (code) {
			case singleQuote:
				position = pushString(start, start + 1, 'standard');
				continue;
			case doubleQuote:
				position = pushQuotedIdentifier(start, start + 1, false);
				continue;
			case dollar: {
				if (isDigit(next)) {
					position = scanInteger(source, start + 1);
					push('PARAM', start, position, 'parameter');
					continue;
				}
				const tagEnd = dollarTagEnd(source, start);
				if (tagEnd < 0) {
					// {dolqfailed} and {other}: a lone "$".
					position = start + 1;
					push('$', start, position, 'punctuation');
					continue;
				}
				const close = source.indexOf(source.slice(start, tagEnd + 1), tagEnd + 1);
				if (close < 0) {
					fail(scannerError(source, 'unterminated dollar-quoted string', start, length), start, length);
					position = length;
				} else {
					position = close + tagEnd + 1 - start;
					push('SCONST', start, position, 'string');
				}
				continue;
			}
			case questionMark:
				if (isDigit(next)) {
					position = scanInteger(source, start + 1);
					push('PARAM', start, position, 'parameter');
				} else {
					position = start + 1;
					push('?', start, position, 'punctuation');
				}
				continue;
			case dot:
				if (isDigit(next)) {
					position = pushNumber(start);
				} else if (next === dot) {
					position = start + 2;
					push('DOT_DOT', start, position, 'punctuation');
				} else {
					position = start + 1;
					push('.', start, position, 'punctuation');
				}
				continue;
			case colon:
				if (next === colon) {
					position = start + 2;
					push('TYPECAST', start, position, 'operator');
				} else if (next === equals) {
					position = start + 2;
					push('COLON_EQUALS', start, position, 'operator');
				} else {
					position = start + 1;
					push('SINGLE_COLON', start, position, 'punctuation');
				}
				continue;
		}

		if (isDigit(code)) {
			position = pushNumber(start);
			continue;
		}

		if (isOperatorChar(code)) {
			let matchEnd = start + 1;
			while (matchEnd < length && isOperatorChar(source.charCodeAt(matchEnd))) matchEnd++;
			const fixed = fixedOperators.find(([text]) => source.startsWith(text, start));
			if (fixed !== undefined && fixed[0].length === matchEnd - start) {
				position = matchEnd;
				push(fixed[1], start, position, 'operator');
				continue;
			}
			if (matchEnd === start + 1 && isSelfChar(code)) {
				position = matchEnd;
				push(source[start], start, position, 'punctuation');
				continue;
			}
			const operatorEnd = start + operatorLength(source, start, matchEnd);
			const text = source.slice(start, operatorEnd);
			position = operatorEnd;
			if (operatorEnd < matchEnd && text.length === 1 && isSelfChar(code)) push(text, start, position, 'punctuation');
			else if (operatorEnd < matchEnd && text.length === 2 && shortenedOperators[text] !== undefined) push(shortenedOperators[text], start, position, 'operator');
			else if (text.length >= maxOperatorLength) fail(scannerError(source, 'operator too long: operators longer than 64 bytes are not supported', start, operatorEnd), start, operatorEnd);
			else push('Op', start, position, 'operator');
			continue;
		}

		if (isIdentifierStart(code)) {
			if (next === singleQuote) {
				switch (code) {
					case 98:
					case 66:
						position = pushString(start, start + 2, 'bit');
						continue;
					case 120:
					case 88:
						position = pushString(start, start + 2, 'hex');
						continue;
					case 101:
					case 69:
						position = pushString(start, start + 2, 'extended');
						continue;
					case 110:
					case 78: {
						// {xnstart}: "N" becomes the NCHAR keyword, and the string follows as its own token.
						const nchar = findKeywordIn(keywordTable, 'nchar');
						position = start + 1;
						if (nchar !== undefined) push(nchar.token, start, position, 'keyword');
						else push('IDENT', start, position, 'identifier');
						continue;
					}
				}
			}
			if ((code === 117 || code === 85) && next === ampersand) {
				const third = source.charCodeAt(start + 2);
				if (third === singleQuote) {
					position = pushUnicodeString(start);
				} else if (third === doubleQuote) {
					position = pushQuotedIdentifier(start, start + 3, true);
				} else {
					// {xufailed}: only the "u" is an identifier.
					position = start + 1;
					push('IDENT', start, position, 'identifier');
				}
				continue;
			}
			position = pushWord(start);
			continue;
		}

		// {self} punctuation and {other}: the character itself is the token.
		position = start + (code >= 0xd800 && code <= 0xdbff ? 2 : 1);
		push(source.slice(start, position), start, position, 'punctuation');
	}
	return { tokens, errors };
}

/** Returns the end of a block comment that starts at `start`, or -1 when the comment is not closed. Comments nest. */
function scanBlockComment(source: string, start: number): number {
	let depth = 0;
	let position = start + 2;
	const length = source.length;
	while (position < length) {
		const code = source.charCodeAt(position);
		if (code === slash && source.charCodeAt(position + 1) === asterisk) {
			depth++;
			position += 2;
		} else if (code === asterisk) {
			position++;
			while (source.charCodeAt(position) === asterisk) position++;
			if (source.charCodeAt(position) === slash) {
				position++;
				if (depth === 0) return position;
				depth--;
			}
		} else {
			position++;
		}
	}
	return -1;
}
