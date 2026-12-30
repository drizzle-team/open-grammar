import type { LexResult, LexToken, ParseError, TokenClass } from '../../../shared/parser/types.ts';
import { type Keyword, keywords } from './generated/keywords.ts';

/**
 * SHA-256 hashes of the upstream files that this lexer ports, after `normalizeSource` in generator/upstream-hash.ts. The paths
 * are relative to `dialects/duckdb/upstream/`. DuckDB strips the Unicode spaces of `StripUnicodeSpaces` in parser.cpp before
 * the legacy parser reads the text. pg_functions.cpp has the size of the buffer of an error message. base_tokenizer.cpp is
 * the tokenizer of the PEG parser of DuckDB 2.0. The lexer follows it where the legacy lexer rejects text that it reads: a
 * name in backticks is a quoted identifier, an E-string takes any escape, which the transformer reads, `U&` starts no
 * string, a vertical tab is a space, and an operator can have any length.
 */
export const upstreamFiles = {
	'legacy-parser-bcdf276132fe/third_party/libpg_query/scan.l':
		'f6fdb57e4156231f4306a0fb30d08ac0f4e0faff627acb25ad4d755d535f5ffc',
	'legacy-parser-bcdf276132fe/third_party/libpg_query/pg_functions.cpp':
		'13362f49bd45956fbf0c86659c74e0780413d158d23ad900ff832ab64156848e',
	'legacy-parser-bcdf276132fe/third_party/libpg_query/src_common_keywords.cpp':
		'46fe349bb77294334dad9ddb8613c6365c96e4411a51d23c2a3f28140d5a1d7a',
	'duckdb-v2.0.1/src/parser/parser.cpp': '65ed94b15174a9e2be2a8bb4f542d58932b86a617810f4b8d65672aa7de17e8f',
	'duckdb-v2.0.1/src/parser/peg/tokenizer/base_tokenizer.cpp':
		'd316bf11bbe8533f21f466d359edb16a0549493b6a39fc2257b77d11a1d97ea6',
} as const;

const syntaxErrorCode = '42601';
const maxInt32 = 2147483647;

const tab = 9;
const lineFeed = 10;
const verticalTab = 11;
const formFeed = 12;
const carriageReturn = 13;
const space = 32;
const doubleQuote = 34;
const dollar = 36;
const ampersand = 38;
const backtick = 96;
const singleQuote = 39;
const asterisk = 42;
const plus = 43;
const minus = 45;
const dot = 46;
const slash = 47;
const digitZero = 48;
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
	return code === space || code === tab || code === lineFeed || code === verticalTab || code === carriageReturn
		|| code === formFeed;
}

/** The Unicode spaces that `StripUnicodeSpaces` replaces with ASCII spaces outside quotes and line comments. */
function isUnicodeSpace(code: number): boolean {
	return code === 0xa0 || (code >= 0x2000 && code <= 0x200b) || code === 0x202f || code === 0x205f || code === 0x2060
		|| code === 0x3000 || code === 0xfeff;
}

function isNewline(code: number): boolean {
	return code === lineFeed || code === carriageReturn;
}

function isDigit(code: number): boolean {
	return code >= digitZero && code <= digitNine;
}

/** DuckDB reads UTF-8 bytes, and every byte of a non-ASCII character is an identifier character. */
function isIdentifierStart(code: number): boolean {
	return (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || code === underscore
		|| (code >= 0x80 && !isUnicodeSpace(code));
}

function isIdentifierContinue(code: number): boolean {
	return isIdentifierStart(code) || isDigit(code) || code === dollar;
}

/** The {op_chars} class of scan.l without the backtick, which starts a quoted identifier: `~ ! @ ^ & | + - * / % < > =`. */
function isOperatorChar(code: number): boolean {
	switch (code) {
		case 126:
		case 33:
		case 64:
		case 94:
		case ampersand:
		case 124:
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
const shortenedOperators: Readonly<Record<string, string>> = {
	'=>': 'EQUALS_GREATER',
	'>=': 'GREATER_EQUALS',
	'<=': 'LESS_EQUALS',
	'<>': 'NOT_EQUALS',
	'!=': 'NOT_EQUALS',
};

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

type StringMode = 'standard' | 'extended' | 'bit' | 'hex';

interface StringScan {
	readonly end: number;
	readonly error: ParseError | undefined;
}

/**
 * Scans the body of a quoted string from `position` after the opening quote, with its continued parts. `tokenStart` is the
 * start of the token, where DuckDB points each error in a string.
 */
function scanString(source: string, tokenStart: number, position: number, mode: StringMode): StringScan {
	const length = source.length;
	const unterminated = mode === 'bit'
		? 'unterminated bit string literal'
		: mode === 'hex'
		? 'unterminated hexadecimal string literal'
		: 'unterminated quoted string';
	for (;;) {
		if (mode !== 'extended') {
			let quote = source.indexOf("'", position);
			while (quote >= 0 && mode === 'standard' && source.charCodeAt(quote + 1) === singleQuote) {
				quote = source.indexOf("'", quote + 2);
			}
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
			// The PEG tokenizer only skips the character after a backslash, and the transformer reads the escapes.
			position += 2;
		}
		const next = findContinuation(source, position + 1);
		if (next < 0) return { end: position + 1, error: undefined };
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
	/** A quoted identifier in double quotes or backticks. A delimiter twice stands for the delimiter. */
	const pushQuotedIdentifier = (start: number, bodyStart: number, delimiter = '"'): number => {
		let quote = source.indexOf(delimiter, bodyStart);
		while (quote >= 0 && source[quote + 1] === delimiter) quote = source.indexOf(delimiter, quote + 2);
		// The legacy lexer has no backticks, so their errors have the text of the PEG tokenizer, without the token.
		const error = (
			message: string,
			end: number,
		): ParseError => (delimiter === '`' ? createError(message, start, end) : scannerError(source, message, start, end));
		if (quote < 0) {
			fail(error('unterminated quoted identifier', length), start, length);
			return length;
		}
		if (quote === bodyStart) {
			fail(error('zero-length delimited identifier', quote + 1), start, quote + 1);
			return quote + 1;
		}
		push('IDENT', start, quote + 1, 'quoted_identifier');
		return quote + 1;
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
			while (
				position < length && (isSpace(source.charCodeAt(position)) || isUnicodeSpace(source.charCodeAt(position)))
			) position++;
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
				position = pushQuotedIdentifier(start, start + 1);
				continue;
			case backtick:
				position = pushQuotedIdentifier(start, start + 1, '`');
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
			else if (operatorEnd < matchEnd && text.length === 2 && shortenedOperators[text] !== undefined) {
				push(shortenedOperators[text], start, position, 'operator');
			} else push('Op', start, position, 'operator');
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

const simpleEscapes: Readonly<Record<string, string>> = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };

/** The body of an E-string part with its escapes applied, as the transformer of DuckDB reads them: `\xHH`, octal digits and the letters of `simpleEscapes`. Another escaped character stands for itself. */
function unescapeExtended(body: string): string {
	let result = '';
	for (let index = 0; index < body.length; index++) {
		const character = body[index];
		if (character === "'") {
			result += "'";
			index++;
			continue;
		}
		if (character !== '\\' || index + 1 >= body.length) {
			result += character;
			continue;
		}
		const next = body[++index];
		const hex = next === 'x' ? /^[0-9a-fA-F]{1,2}/.exec(body.slice(index + 1)) : null;
		const octal = /^[0-7]{1,3}/.exec(body.slice(index));
		if (hex !== null) {
			result += String.fromCharCode(Number.parseInt(hex[0], 16));
			index += hex[0].length;
		} else if (octal !== null) {
			result += String.fromCharCode(Number.parseInt(octal[0], 8) & 0xff);
			index += octal[0].length - 1;
		} else {
			result += simpleEscapes[next] ?? next;
		}
	}
	return result;
}

/** The parts of a string token, which the lexer joins when a newline separates them, each as the text between its quotes. */
function stringParts(text: string, mode: StringMode): string[] {
	const parts: string[] = [];
	let open = text.indexOf("'");
	while (open >= 0) {
		let close = open + 1;
		for (;;) {
			const code = text.charCodeAt(close);
			if (close >= text.length) break;
			if (mode === 'extended' && code === backslash) close += 2;
			else if (code === singleQuote && text.charCodeAt(close + 1) === singleQuote && mode !== 'bit' && mode !== 'hex') {
				close += 2;
			} else if (code === singleQuote) break;
			else close++;
		}
		parts.push(text.slice(open + 1, close));
		open = findContinuation(text, close + 1);
	}
	return parts;
}

/**
 * The value of an identifier or a string token: a name without its quotes and with a doubled quote as one, a keyword or a
 * name in the spelling of the source, and a string with its parts joined and its escapes applied. DuckDB keeps the case of
 * names and compares them without regard to case.
 */
export function tokenValue(source: string, token: Pick<LexToken, 'kind' | 'start' | 'end'>): string {
	const text = source.slice(token.start, token.end);
	const first = text[0];
	if (first === '"' || first === '`') return text.slice(1, -1).replaceAll(first + first, first);
	if (token.kind === 'SCONST' && first === '$') {
		const tagEnd = text.indexOf('$', 1);
		return text.slice(tagEnd + 1, text.length - tagEnd - 1);
	}
	if (token.kind === 'SCONST') {
		const isExtended = first === 'e' || first === 'E';
		return stringParts(text, isExtended ? 'extended' : 'standard')
			.map((part) => (isExtended ? unescapeExtended(part) : part.replaceAll("''", "'")))
			.join('');
	}
	if (token.kind === 'BCONST' || token.kind === 'XCONST') {
		return stringParts(text, token.kind === 'BCONST' ? 'bit' : 'hex').join('');
	}
	return text;
}
