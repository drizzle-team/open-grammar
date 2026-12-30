import type { LexResult, LexToken, ParseError, TokenClass } from '../../../shared/parser/types.ts';
import { type Keyword, keywords } from './generated/keywords.ts';

/** SHA-256 hashes of the upstream files that this lexer ports, after `normalizeSource` in generator/upstream-hash.ts. */
export const upstreamFiles = {
	'scan.l': '56c2aa990863e43372ad7fc35cbd699c78a9134225060dc27b297ae9d8d4936f',
	'scansup.c': '9d6a05c7feab6f52bed1d5745e09d1fb7e6d1ab7450dda612dccb83e681d136f',
} as const;

const syntaxErrorCode = '42601';
const invalidEscapeCode = '22025';
const invalidEncodingCode = '22021';
const unicodeEscapeHint = 'Unicode escapes must be \\uXXXX or \\UXXXXXXXX.';
/** NAMEDATALEN - 1: the longest identifier in bytes. */
const maxIdentifierBytes = 63;
const maxInt32 = 2147483647;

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

const postgresKeywords = createKeywordTable(keywords);
const keywordByToken = new Map<string, Keyword>();
for (const keyword of keywords) {
	keywordByToken.set(keyword.token, keyword);
}

function findKeywordIn(byName: ReadonlyMap<string, Keyword>, maxLength: number, word: string): Keyword | undefined {
	if (word.length > maxLength) {
		return undefined;
	}
	for (let index = 0; index < word.length; index++) {
		if (word.charCodeAt(index) >= 0x80) {
			return undefined;
		}
	}
	return byName.get(word.toLowerCase());
}

/** Returns the keyword for a word, or undefined. Only ASCII letters fold to lower case, as in Postgres. */
export function findKeyword(word: string): Keyword | undefined {
	return findKeywordIn(postgresKeywords.byName, postgresKeywords.maxLength, word);
}

const tab = 9;
const lineFeed = 10;
const verticalTab = 11;
const formFeed = 12;
const carriageReturn = 13;
const space = 32;
const exclamation = 33;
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
const lessThan = 60;
const equals = 61;
const greaterThan = 62;
const backslash = 92;
const underscore = 95;

function isSpace(code: number): boolean {
	return code === space || (code >= tab && code <= carriageReturn);
}

function isNewline(code: number): boolean {
	return code === lineFeed || code === carriageReturn;
}

function isDigit(code: number): boolean {
	return code >= digitZero && code <= digitNine;
}

function isHexDigit(code: number): boolean {
	return (code >= digitZero && code <= digitNine) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102);
}

function isOctalDigit(code: number): boolean {
	return code >= digitZero && code <= digitSeven;
}

function isBinaryDigit(code: number): boolean {
	return code === digitZero || code === 49;
}

/** Postgres works on UTF-8 bytes, and every byte of a non-ASCII character is an identifier character. */
function isIdentifierStart(code: number): boolean {
	return (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || code === underscore || code >= 0x80;
}

function isIdentifierContinue(code: number): boolean {
	return isIdentifierStart(code) || isDigit(code) || code === dollar;
}

/** The characters of the "op_chars" class in scan.l. */
function isOperatorChar(code: number): boolean {
	switch (code) {
		case 126: // ~
		case exclamation:
		case 64: // @
		case 35: // #
		case 94: // ^
		case ampersand:
		case 124: // |
		case 96: // `
		case 63: // ?
		case plus:
		case minus:
		case asterisk:
		case slash:
		case 37: // %
		case lessThan:
		case greaterThan:
		case equals:
			return true;
		default:
			return false;
	}
}

/** Operator characters that make a trailing + or - part of the operator. */
function isNonSqlOperatorChar(code: number): boolean {
	switch (code) {
		case 126:
		case exclamation:
		case 64:
		case 35:
		case 94:
		case ampersand:
		case 124:
		case 96:
		case 63:
		case 37:
			return true;
		default:
			return false;
	}
}

/** The single characters that the "self" rule returns, minus "." and ":" which have their own rules. */
function isSelfChar(code: number): boolean {
	switch (code) {
		case 44: // ,
		case 40: // (
		case 41: // )
		case 91: // [
		case 93: // ]
		case 59: // ;
		case plus:
		case minus:
		case asterisk:
		case slash:
		case 37: // %
		case 94: // ^
		case lessThan:
		case greaterThan:
		case equals:
			return true;
		default:
			return false;
	}
}

function scanIdentifierRest(source: string, position: number): number {
	while (position < source.length && isIdentifierContinue(source.charCodeAt(position))) {
		position++;
	}
	return position;
}

/** Scans `{decinteger}`: digits with single underscores between them. `position` is at a digit. */
function scanDecimalInteger(source: string, position: number): number {
	position++;
	for (;;) {
		const code = source.charCodeAt(position);
		if (isDigit(code)) {
			position++;
		} else if (code === underscore && isDigit(source.charCodeAt(position + 1))) {
			position += 2;
		} else {
			return position;
		}
	}
}

function lineEnd(source: string, position: number): number {
	while (position < source.length && !isNewline(source.charCodeAt(position))) {
		position++;
	}
	return position;
}

/**
 * Checks the `{quotecontinue}` rule after the closing quote of a string part.
 * Two parts form one string only when the whitespace between them has a newline.
 * Returns the offset of the opening quote of the next part, or -1.
 */
function findContinuation(source: string, position: number): number {
	const length = source.length;
	while (position < length) {
		const code = source.charCodeAt(position);
		if (code === space || code === tab || code === formFeed || code === verticalTab) {
			position++;
		} else if (code === minus && source.charCodeAt(position + 1) === minus) {
			position = lineEnd(source, position);
		} else {
			break;
		}
	}
	if (position >= length || !isNewline(source.charCodeAt(position))) {
		return -1;
	}
	position++;
	while (position < length) {
		const code = source.charCodeAt(position);
		if (isSpace(code)) {
			position++;
		} else if (code === minus && source.charCodeAt(position + 1) === minus) {
			position = lineEnd(source, position);
			if (position >= length) {
				return -1;
			}
			position++;
		} else {
			break;
		}
	}
	return source.charCodeAt(position) === singleQuote ? position : -1;
}

/** Returns true when the digits fit pg_strtoint32. Underscores are skipped. */
function fitsInt32(source: string, start: number, end: number, base: number): boolean {
	let value = 0;
	for (let index = start; index < end; index++) {
		const code = source.charCodeAt(index);
		if (code === underscore) {
			continue;
		}
		const digit = code <= digitNine ? code - digitZero : (code | 0x20) - 87;
		value = value * base + digit;
		if (value > maxInt32) {
			return false;
		}
	}
	return true;
}

type StringMode = 'standard' | 'extended' | 'bit' | 'hex' | 'unicode';

/** Collects the decoded content of a string and remembers where each piece came from. */
class ContentBuilder {
	private readonly pieces: (string | number)[] = [];
	private readonly sources: number[] = [];
	private readonly isVerbatim: boolean[] = [];
	hasRawBytes = false;

	text(source: string, start: number, end: number): void {
		if (end > start) {
			this.pieces.push(source.slice(start, end));
			this.sources.push(start);
			this.isVerbatim.push(true);
		}
	}

	escaped(text: string, sourceOffset: number): void {
		this.pieces.push(text);
		this.sources.push(sourceOffset);
		this.isVerbatim.push(false);
	}

	/** Adds one byte from an octal or hex escape. Bytes 0x01 to 0x7f are plain ASCII characters. */
	byte(value: number, sourceOffset: number): void {
		if (value > 0 && value < 0x80) {
			this.escaped(String.fromCharCode(value), sourceOffset);
			return;
		}
		this.hasRawBytes = true;
		this.pieces.push(value);
		this.sources.push(sourceOffset);
		this.isVerbatim.push(false);
	}

	finish(): DecodedContent {
		const contentStarts: number[] = [];
		const sourceStarts: number[] = [];
		const verbatim: boolean[] = [];
		if (!this.hasRawBytes) {
			let value = '';
			for (let index = 0; index < this.pieces.length; index++) {
				contentStarts.push(value.length);
				sourceStarts.push(this.sources[index]);
				verbatim.push(this.isVerbatim[index]);
				value += this.pieces[index] as string;
			}
			return new DecodedContent(value, undefined, contentStarts, sourceStarts, verbatim);
		}
		const bytes: number[] = [];
		const byteSources: number[] = [];
		for (let index = 0; index < this.pieces.length; index++) {
			const piece = this.pieces[index];
			if (typeof piece === 'number') {
				bytes.push(piece);
				byteSources.push(this.sources[index]);
				continue;
			}
			const isPieceVerbatim = this.isVerbatim[index];
			for (let offset = 0; offset < piece.length; offset++) {
				const codePoint = piece.codePointAt(offset) as number;
				const before = bytes.length;
				encodeUtf8(codePoint, bytes);
				const sourceOffset = isPieceVerbatim ? this.sources[index] + offset : this.sources[index];
				for (let added = before; added < bytes.length; added++) {
					byteSources.push(sourceOffset);
				}
				if (codePoint > 0xffff) {
					offset++;
				}
			}
		}
		const encodingError = verifyUtf8(bytes);
		let value = '';
		let index = 0;
		while (index < bytes.length) {
			const decoded = decodeUtf8Char(bytes, index);
			contentStarts.push(value.length);
			sourceStarts.push(byteSources[index]);
			verbatim.push(false);
			value += String.fromCodePoint(decoded.codePoint);
			index += decoded.length;
		}
		return new DecodedContent(value, encodingError, contentStarts, sourceStarts, verbatim);
	}
}

class DecodedContent {
	readonly value: string;
	/** The message of pg_verifymbstr when an escape produced bytes that are not valid UTF-8. */
	readonly encodingError: string | undefined;
	private readonly contentStarts: number[];
	private readonly sourceStarts: number[];
	private readonly verbatim: boolean[];

	constructor(
		value: string,
		encodingError: string | undefined,
		contentStarts: number[],
		sourceStarts: number[],
		verbatim: boolean[],
	) {
		this.value = value;
		this.encodingError = encodingError;
		this.contentStarts = contentStarts;
		this.sourceStarts = sourceStarts;
		this.verbatim = verbatim;
	}

	sourceOffset(contentOffset: number, fallback: number): number {
		let low = 0;
		let high = this.contentStarts.length - 1;
		if (high < 0 || contentOffset >= this.value.length) {
			return fallback;
		}
		while (low < high) {
			const middle = (low + high + 1) >> 1;
			if (this.contentStarts[middle] <= contentOffset) {
				low = middle;
			} else {
				high = middle - 1;
			}
		}
		const delta = contentOffset - this.contentStarts[low];
		return this.verbatim[low] ? this.sourceStarts[low] + delta : this.sourceStarts[low];
	}
}

function encodeUtf8(codePoint: number, bytes: number[]): void {
	if (codePoint < 0x80) {
		bytes.push(codePoint);
	} else if (codePoint < 0x800) {
		bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
	} else if (codePoint < 0x10000) {
		bytes.push(0xe0 | (codePoint >> 12), 0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
	} else {
		bytes.push(
			0xf0 | (codePoint >> 18),
			0x80 | ((codePoint >> 12) & 0x3f),
			0x80 | ((codePoint >> 6) & 0x3f),
			0x80 | (codePoint & 0x3f),
		);
	}
}

function utf8SequenceLength(lead: number): number {
	if ((lead & 0x80) === 0) return 1;
	if ((lead & 0xe0) === 0xc0) return 2;
	if ((lead & 0xf0) === 0xe0) return 3;
	if ((lead & 0xf8) === 0xf0) return 4;
	return 1;
}

/** A port of pg_utf8_islegal. */
function isLegalUtf8(bytes: number[], start: number, length: number): boolean {
	const lead = bytes[start];
	if (length === 4) {
		const fourth = bytes[start + 3];
		if (fourth < 0x80 || fourth > 0xbf) return false;
	}
	if (length >= 3) {
		const third = bytes[start + 2];
		if (third < 0x80 || third > 0xbf) return false;
	}
	if (length >= 2) {
		const second = bytes[start + 1];
		switch (lead) {
			case 0xe0:
				if (second < 0xa0 || second > 0xbf) return false;
				break;
			case 0xed:
				if (second < 0x80 || second > 0x9f) return false;
				break;
			case 0xf0:
				if (second < 0x90 || second > 0xbf) return false;
				break;
			case 0xf4:
				if (second < 0x80 || second > 0x8f) return false;
				break;
			default:
				if (second < 0x80 || second > 0xbf) return false;
		}
	}
	if (lead >= 0x80 && lead < 0xc2) return false;
	return lead <= 0xf4;
}

/** A port of pg_verifymbstr for UTF-8. Returns the message of report_invalid_encoding, or undefined. */
function verifyUtf8(bytes: number[]): string | undefined {
	let index = 0;
	while (index < bytes.length) {
		const lead = bytes[index];
		const length = utf8SequenceLength(lead);
		const remaining = bytes.length - index;
		if (lead !== 0 && length <= remaining && isLegalUtf8(bytes, index, length)) {
			index += length;
			continue;
		}
		const shown: string[] = [];
		const limit = Math.min(length, remaining, 8);
		for (let offset = 0; offset < limit; offset++) {
			shown.push('0x' + bytes[index + offset].toString(16).padStart(2, '0'));
		}
		return `invalid byte sequence for encoding "UTF8": ${shown.join(' ')}`;
	}
	return undefined;
}

function decodeUtf8Char(bytes: number[], index: number): { codePoint: number; length: number } {
	const lead = bytes[index];
	const length = utf8SequenceLength(lead);
	if (length === 1 || index + length > bytes.length || !isLegalUtf8(bytes, index, length)) {
		return { codePoint: lead < 0x80 ? lead : 0xfffd, length: 1 };
	}
	let codePoint = lead & (0xff >> (length + 1));
	for (let offset = 1; offset < length; offset++) {
		codePoint = (codePoint << 6) | (bytes[index + offset] & 0x3f);
	}
	return { codePoint, length };
}

function isSurrogateFirst(value: number): boolean {
	return value >= 0xd800 && value <= 0xdbff;
}

function isSurrogateSecond(value: number): boolean {
	return value >= 0xdc00 && value <= 0xdfff;
}

function isValidCodePoint(value: number): boolean {
	return value > 0 && value <= 0x10ffff;
}

function parseHex(source: string, start: number, end: number): number {
	return Number.parseInt(source.slice(start, end), 16);
}

function countHexDigits(source: string, position: number, max: number): number {
	let count = 0;
	while (count < max && isHexDigit(source.charCodeAt(position + count))) {
		count++;
	}
	return count;
}

/** The result of scanning one string token. */
interface StringScan {
	end: number;
	error: ParseError | undefined;
	sawNonAscii: boolean;
}

function createError(message: string, code: string, start: number, end: number, hint?: string): ParseError {
	const error: { -readonly [K in keyof ParseError]: ParseError[K] } = {
		kind: 'lexical',
		message,
		code,
		start,
		end,
		statement: 0,
	};
	if (hint !== undefined) {
		error.hint = hint;
	}
	return error;
}

/** An error as scanner_yyerror reports it: the message, then the text from the error location to the end of the current match. */
function scannerError(source: string, message: string, start: number, textEnd: number): ParseError {
	if (start >= source.length) {
		return createError(`${message} at end of input`, syntaxErrorCode, source.length, source.length);
	}
	return createError(`${message} at or near "${source.slice(start, textEnd)}"`, syntaxErrorCode, start, textEnd);
}

/**
 * Scans the body of a quoted string, from `position` after the opening quote, including continued parts.
 * `tokenStart` is the start of the token, where Postgres points errors about the whole string.
 */
function scanString(
	source: string,
	tokenStart: number,
	position: number,
	mode: StringMode,
	builder: ContentBuilder | undefined,
): StringScan {
	const length = source.length;
	const scan: StringScan = { end: length, error: undefined, sawNonAscii: false };
	const unterminatedMessage = mode === 'bit'
		? 'unterminated bit string literal'
		: mode === 'hex'
		? 'unterminated hexadecimal string literal'
		: 'unterminated quoted string';
	let pendingSurrogate = -1;
	for (;;) {
		if (mode !== 'extended') {
			let quote = source.indexOf("'", position);
			while (quote >= 0 && mode !== 'bit' && mode !== 'hex' && source.charCodeAt(quote + 1) === singleQuote) {
				builder?.text(source, position, quote);
				builder?.escaped("'", quote);
				position = quote + 2;
				quote = source.indexOf("'", position);
			}
			if (quote < 0) {
				scan.error ??= scannerError(source, unterminatedMessage, tokenStart, length);
				return scan;
			}
			builder?.text(source, position, quote);
			const next = findContinuation(source, quote + 1);
			if (next < 0) {
				scan.end = quote + 1;
				return scan;
			}
			position = next + 1;
			continue;
		}

		// Extended string: backslash escapes.
		let runStart = position;
		for (;;) {
			if (position >= length) {
				if (pendingSurrogate >= 0) {
					scan.error ??= scannerError(source, 'invalid Unicode surrogate pair', length, length);
				}
				scan.error ??= scannerError(source, unterminatedMessage, tokenStart, length);
				return scan;
			}
			const code = source.charCodeAt(position);
			if (code !== singleQuote && code !== backslash) {
				if (pendingSurrogate >= 0) {
					scan.error ??= scannerError(
						source,
						'invalid Unicode surrogate pair',
						position,
						position + (code >= 0xd800 && code <= 0xdbff ? 2 : 1),
					);
					pendingSurrogate = -1;
				}
				position++;
				continue;
			}
			builder?.text(source, runStart, position);
			if (code === singleQuote) {
				if (source.charCodeAt(position + 1) === singleQuote) {
					if (pendingSurrogate >= 0) {
						scan.error ??= scannerError(source, 'invalid Unicode surrogate pair', position, position + 1);
						pendingSurrogate = -1;
					}
					builder?.escaped("'", position);
					position += 2;
					runStart = position;
					continue;
				}
				if (pendingSurrogate >= 0) {
					scan.error ??= scannerError(source, 'invalid Unicode surrogate pair', position, position + 1);
					pendingSurrogate = -1;
				}
				break;
			}
			const escapeStart = position;
			const next = source.charCodeAt(position + 1);
			if (next === 117 || next === 85) {
				// \u with 4 hex digits or \U with 8 hex digits.
				const wanted = next === 117 ? 4 : 8;
				const count = countHexDigits(source, position + 2, wanted);
				const escapeEnd = position + 2 + count;
				if (count < wanted) {
					scan.error ??= createError(
						'invalid Unicode escape',
						invalidEscapeCode,
						escapeStart,
						escapeEnd,
						unicodeEscapeHint,
					);
					pendingSurrogate = -1;
				} else {
					const value = parseHex(source, position + 2, escapeEnd);
					if (pendingSurrogate >= 0) {
						if (!isSurrogateSecond(value)) {
							scan.error ??= scannerError(source, 'invalid Unicode surrogate pair', escapeStart, escapeEnd);
						} else {
							const combined = ((pendingSurrogate & 0x3ff) << 10) + (value & 0x3ff) + 0x10000;
							builder?.escaped(String.fromCodePoint(combined), escapeStart);
						}
						pendingSurrogate = -1;
					} else if (isSurrogateFirst(value)) {
						pendingSurrogate = value;
					} else if (isSurrogateSecond(value)) {
						scan.error ??= scannerError(source, 'invalid Unicode surrogate pair', escapeStart, escapeEnd);
					} else if (!isValidCodePoint(value)) {
						scan.error ??= scannerError(source, 'invalid Unicode escape value', escapeStart, escapeEnd);
					} else {
						builder?.escaped(String.fromCodePoint(value), escapeStart);
					}
				}
				position = escapeEnd;
				runStart = position;
				continue;
			}
			if (pendingSurrogate >= 0) {
				scan.error ??= scannerError(source, 'invalid Unicode surrogate pair', escapeStart, escapeStart + 1);
				pendingSurrogate = -1;
			}
			if (position + 1 >= length) {
				// A backslash just before the end of the input stays in the literal.
				builder?.escaped('\\', escapeStart);
				position++;
				runStart = position;
				continue;
			}
			if (isOctalDigit(next)) {
				let end = position + 2;
				while (end < position + 4 && isOctalDigit(source.charCodeAt(end))) {
					end++;
				}
				const value = Number.parseInt(source.slice(position + 1, end), 8) & 0xff;
				if (value === 0 || value >= 0x80) {
					scan.sawNonAscii = true;
				}
				builder?.byte(value, escapeStart);
				position = end;
			} else if (next === 120 && isHexDigit(source.charCodeAt(position + 2))) {
				const end = position + 2 + countHexDigits(source, position + 2, 2);
				const value = parseHex(source, position + 2, end);
				if (value === 0 || value >= 0x80) {
					scan.sawNonAscii = true;
				}
				builder?.byte(value, escapeStart);
				position = end;
			} else {
				builder?.escaped(unescapeSingleChar(next), escapeStart);
				position += 2;
			}
			runStart = position;
		}
		const next = findContinuation(source, position + 1);
		if (next < 0) {
			scan.end = position + 1;
			return scan;
		}
		position = next + 1;
	}
}

function unescapeSingleChar(code: number): string {
	switch (code) {
		case 98:
			return '\b';
		case 102:
			return '\f';
		case 110:
			return '\n';
		case 114:
			return '\r';
		case 116:
			return '\t';
		case 118:
			return '\v';
		default:
			return String.fromCharCode(code);
	}
}

/** The offset of the first content character of a string token, after its prefix and opening quote. */
function stringBodyStart(source: string, token: LexToken): { position: number; mode: StringMode } {
	const first = source.charCodeAt(token.start);
	switch (first) {
		case singleQuote:
			return { position: token.start + 1, mode: 'standard' };
		case 101:
		case 69:
			return { position: token.start + 2, mode: 'extended' };
		case 98:
		case 66:
			return { position: token.start + 2, mode: 'bit' };
		case 120:
		case 88:
			return { position: token.start + 2, mode: 'hex' };
		default:
			return { position: token.start + 3, mode: 'unicode' };
	}
}

/** The offset of the "$tag$" end of the opening delimiter of a dollar-quoted string, or -1. */
function dollarTagEnd(source: string, start: number): number {
	let position = start + 1;
	if (source.charCodeAt(position) === dollar) {
		return position;
	}
	if (!isIdentifierStart(source.charCodeAt(position))) {
		return -1;
	}
	position++;
	for (;;) {
		const code = source.charCodeAt(position);
		if (code === dollar) {
			return position;
		}
		if (!(isIdentifierStart(code) || isDigit(code))) {
			return -1;
		}
		position++;
	}
}

function isDollarQuoted(source: string, token: LexToken): boolean {
	return source.charCodeAt(token.start) === dollar;
}

/** Decodes a string token: SCONST, USCONST, BCONST or XCONST. */
function decodeString(source: string, token: LexToken): DecodedContent {
	const builder = new ContentBuilder();
	if (isDollarQuoted(source, token)) {
		const tagEnd = dollarTagEnd(source, token.start);
		const tagLength = tagEnd + 1 - token.start;
		builder.text(source, tagEnd + 1, token.end - tagLength);
		return builder.finish();
	}
	const body = stringBodyStart(source, token);
	scanString(source, token.start, body.position, body.mode, builder);
	return builder.finish();
}

/** Returns the identifier, clipped to 63 UTF-8 bytes at a character boundary, as truncate_identifier does. */
export function truncateIdentifier(identifier: string): string {
	if (identifier.length <= maxIdentifierBytes / 3) {
		return identifier;
	}
	let bytes = 0;
	for (let index = 0; index < identifier.length; index++) {
		const code = identifier.charCodeAt(index);
		const size = code < 0x80 ? 1 : code < 0x800 ? 2 : isSurrogateFirst(code) ? 4 : 3;
		if (bytes + size > maxIdentifierBytes) {
			return identifier.slice(0, index);
		}
		bytes += size;
		if (size === 4) {
			index++;
		}
	}
	return identifier;
}

function downcaseIdentifier(text: string): string {
	let result = '';
	let runStart = 0;
	for (let index = 0; index < text.length; index++) {
		const code = text.charCodeAt(index);
		if (code >= 65 && code <= 90) {
			result += text.slice(runStart, index) + String.fromCharCode(code + 32);
			runStart = index + 1;
		}
	}
	return result + text.slice(runStart);
}

function unquoteIdentifier(source: string, start: number, end: number): string {
	return source.slice(start, end).replaceAll('""', '"');
}

/**
 * Returns the value of a token as the Postgres lexer passes it to the grammar.
 * - IDENT: the identifier in lower case, or the unquoted identifier, truncated to 63 bytes.
 * - UIDENT: the text between the quotes, before the Unicode escapes are applied, because the
 *   escape character can come from a later UESCAPE clause. The token filter decodes it.
 * - A keyword: the keyword name in lower case.
 * - SCONST, BCONST, XCONST: the content without quotes, with escapes applied. BCONST and XCONST have no prefix.
 * - USCONST: the content before the Unicode escapes are applied, as for UIDENT.
 * - PARAM: the digits after "$".
 * - Other tokens: the source text.
 */
export function tokenValue(source: string, token: LexToken): string {
	switch (token.kind) {
		case 'IDENT': {
			const first = source.charCodeAt(token.start);
			if (first === doubleQuote) {
				return truncateIdentifier(unquoteIdentifier(source, token.start + 1, token.end - 1));
			}
			return truncateIdentifier(downcaseIdentifier(source.slice(token.start, token.end)));
		}
		case 'UIDENT':
			return unquoteIdentifier(source, token.start + 3, token.end - 1);
		case 'SCONST':
		case 'USCONST':
		case 'BCONST':
		case 'XCONST':
			return decodeString(source, token).value;
		case 'PARAM':
			return source.slice(token.start + 1, token.end);
		default: {
			if (token.tokenClass === 'keyword') {
				const keyword = keywordByToken.get(token.kind);
				if (keyword !== undefined) {
					return keyword.name;
				}
				// A keyword of a grammar change is not in the map. Its text is ASCII letters, so the lower case is its name.
				return source.slice(token.start, token.end).toLowerCase();
			}
			return source.slice(token.start, token.end);
		}
	}
}

/**
 * Maps an offset in the value of a string token (see `tokenValue`) to an offset in the source.
 * A character that an escape produced maps to the start of its escape.
 * An offset at or after the end of the value maps to the closing quote.
 * For a string token that is not a string constant, the result is `token.start`.
 */
export function stringSourceOffset(source: string, token: LexToken, contentOffset: number): number {
	switch (token.kind) {
		case 'SCONST':
		case 'USCONST':
		case 'BCONST':
		case 'XCONST': {
			const closingQuote = isDollarQuoted(source, token)
				? token.end - (dollarTagEnd(source, token.start) + 1 - token.start)
				: token.end - 1;
			return decodeString(source, token).sourceOffset(contentOffset, closingQuote);
		}
		default:
			return token.start;
	}
}

/** Checks the bytes that E'' escapes produced, as the end of an extended string does with pg_verifymbstr. */
function checkEncoding(source: string, start: number, end: number): ParseError | undefined {
	const token: LexToken = { kind: 'SCONST', start, end, tokenClass: 'string', isTrivia: false };
	const message = decodeString(source, token).encodingError;
	return message === undefined ? undefined : createError(message, invalidEncodingCode, start, end);
}

function operatorToken(text: string, length: number): string {
	if (length === 1) {
		return isSelfChar(text.charCodeAt(0)) ? text : 'Op';
	}
	if (length === 2) {
		switch (text) {
			case '=>':
				return 'EQUALS_GREATER';
			case '>=':
				return 'GREATER_EQUALS';
			case '<=':
				return 'LESS_EQUALS';
			case '<>':
			case '!=':
				return 'NOT_EQUALS';
		}
	}
	return 'Op';
}

/** Returns the length of the operator at `start` after the rules of the {operator} action in scan.l. */
function operatorLength(source: string, start: number): number {
	let end = start + 1;
	while (end < source.length && isOperatorChar(source.charCodeAt(end))) {
		end++;
	}
	let length = end - start;
	// A comment start inside the operator ends it.
	for (let index = start + 1; index < end - 1; index++) {
		const code = source.charCodeAt(index);
		const next = source.charCodeAt(index + 1);
		if ((code === slash && next === asterisk) || (code === minus && next === minus)) {
			length = index - start;
			break;
		}
	}
	const last = source.charCodeAt(start + length - 1);
	if (length > 1 && (last === plus || last === minus)) {
		let hasNonSqlChar = false;
		for (let index = start + length - 2; index >= start; index--) {
			if (isNonSqlOperatorChar(source.charCodeAt(index))) {
				hasNonSqlChar = true;
				break;
			}
		}
		if (!hasNonSqlChar) {
			do {
				length--;
			} while (
				length > 1
				&& (source.charCodeAt(start + length - 1) === plus || source.charCodeAt(start + length - 1) === minus)
			);
		}
	}
	return length;
}

/**
 * Splits SQL into tokens, as the Postgres 19 lexer (scan.l) does, and keeps whitespace and comments as trivia.
 * The tokens cover the input without gaps. A lexical error does not stop the lexer: the bad text
 * becomes one token of kind "invalid", and the lexer continues after it.
 */
export function tokenize(source: string): LexResult {
	return tokenizeWith(postgresKeywords, source);
}

/** A tokenizer that works as `tokenize`, but with another keyword list, for a grammar that adds keywords. */
export function createTokenizer(keywordList: readonly Keyword[]): (source: string) => LexResult {
	const table = createKeywordTable(keywordList);
	return (source) => tokenizeWith(table, source);
}

function tokenizeWith(keywordTable: KeywordTable, source: string): LexResult {
	const keywordByName = keywordTable.byName;
	const maxKeywordLength = keywordTable.maxLength;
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
		const scan = scanString(source, start, bodyStart, mode, undefined);
		let error = scan.error;
		if (error === undefined && scan.sawNonAscii) {
			error = checkEncoding(source, start, scan.end);
		}
		if (error !== undefined) {
			fail(error, start, scan.end);
		} else {
			const kind = mode === 'bit' ? 'BCONST' : mode === 'hex' ? 'XCONST' : mode === 'unicode' ? 'USCONST' : 'SCONST';
			push(kind, start, scan.end, 'string');
		}
		return scan.end;
	};
	const pushQuotedIdentifier = (start: number, bodyStart: number, kind: string): number => {
		let position = bodyStart;
		for (;;) {
			const quote = source.indexOf('"', position);
			if (quote < 0) {
				fail(scannerError(source, 'unterminated quoted identifier', start, length), start, length);
				return length;
			}
			if (source.charCodeAt(quote + 1) === doubleQuote) {
				position = quote + 2;
				continue;
			}
			if (quote === bodyStart) {
				fail(scannerError(source, 'zero-length delimited identifier', start, quote + 1), start, quote + 1);
			} else {
				push(kind, start, quote + 1, 'quoted_identifier');
			}
			return quote + 1;
		}
	};
	const pushInteger = (start: number, end: number, digitsStart: number, base: number): void => {
		push(fitsInt32(source, digitsStart, end, base) ? 'ICONST' : 'FCONST', start, end, 'number');
	};
	const pushNumber = (start: number): number => {
		const first = source.charCodeAt(start);
		const second = source.charCodeAt(start + 1);
		const lower = second | 0x20;
		if (first === digitZero && (lower === 120 || lower === 111 || lower === 98)) {
			const isBaseDigit = lower === 120 ? isHexDigit : lower === 111 ? isOctalDigit : isBinaryDigit;
			let end = start + 2;
			let digitCount = 0;
			for (;;) {
				const code = source.charCodeAt(end);
				if (isBaseDigit(code)) {
					end++;
					digitCount++;
				} else if (code === underscore && isBaseDigit(source.charCodeAt(end + 1))) {
					end += 2;
					digitCount++;
				} else {
					break;
				}
			}
			// {integer_junk}: the decimal integer "0" followed by an identifier that starts with the base letter.
			const junkEnd = scanIdentifierRest(source, start + 1);
			if (digitCount > 0) {
				if (junkEnd > end) {
					fail(scannerError(source, 'trailing junk after numeric literal', start, junkEnd), start, junkEnd);
					return junkEnd;
				}
				pushInteger(start, end, start + 2, lower === 120 ? 16 : lower === 111 ? 8 : 2);
				return end;
			}
			const failEnd = source.charCodeAt(start + 2) === underscore ? start + 3 : start + 2;
			if (junkEnd > failEnd) {
				fail(scannerError(source, 'trailing junk after numeric literal', start, junkEnd), start, junkEnd);
				return junkEnd;
			}
			const message = lower === 120
				? 'invalid hexadecimal integer'
				: lower === 111
				? 'invalid octal integer'
				: 'invalid binary integer';
			fail(scannerError(source, message, start, failEnd), start, failEnd);
			return failEnd;
		}

		let end: number;
		let isNumeric = false;
		if (first === dot) {
			end = scanDecimalInteger(source, start + 1);
			isNumeric = true;
		} else {
			end = scanDecimalInteger(source, start);
			if (source.charCodeAt(end) === dot) {
				if (source.charCodeAt(end + 1) === dot) {
					// {numericfail}: "1..10" is 1, DOT_DOT, 10.
					pushInteger(start, end, start, 10);
					return end;
				}
				end++;
				isNumeric = true;
				if (isDigit(source.charCodeAt(end))) {
					end = scanDecimalInteger(source, end);
				}
			}
		}
		const junk = (junkEnd: number): number => {
			fail(scannerError(source, 'trailing junk after numeric literal', start, junkEnd), start, junkEnd);
			return junkEnd;
		};
		const next = source.charCodeAt(end);
		if (next === 101 || next === 69) {
			const afterE = source.charCodeAt(end + 1);
			if (afterE === plus || afterE === minus) {
				if (!isDigit(source.charCodeAt(end + 2))) {
					return junk(end + 2);
				}
				const realEnd = scanDecimalInteger(source, end + 2);
				if (isIdentifierStart(source.charCodeAt(realEnd))) {
					return junk(scanIdentifierRest(source, realEnd));
				}
				push('FCONST', start, realEnd, 'number');
				return realEnd;
			}
			const identifierEnd = scanIdentifierRest(source, end);
			if (isDigit(afterE)) {
				const realEnd = scanDecimalInteger(source, end + 1);
				if (identifierEnd > realEnd) {
					return junk(identifierEnd);
				}
				push('FCONST', start, realEnd, 'number');
				return realEnd;
			}
			return junk(identifierEnd);
		}
		if (isIdentifierStart(next)) {
			return junk(scanIdentifierRest(source, end));
		}
		if (isNumeric) {
			push('FCONST', start, end, 'number');
		} else {
			pushInteger(start, end, start, 10);
		}
		return end;
	};
	const pushWord = (start: number): number => {
		const end = scanIdentifierRest(source, start + 1);
		const keyword = end - start <= maxKeywordLength
			? findKeywordIn(keywordByName, maxKeywordLength, source.slice(start, end))
			: undefined;
		if (keyword !== undefined) {
			push(keyword.token, start, end, 'keyword');
		} else {
			push('IDENT', start, end, 'identifier');
		}
		return end;
	};

	while (position < length) {
		const start = position;
		const code = source.charCodeAt(position);

		if (isSpace(code)) {
			position++;
			while (position < length && isSpace(source.charCodeAt(position))) {
				position++;
			}
			push('whitespace', start, position, 'whitespace', true);
			continue;
		}

		const next = source.charCodeAt(position + 1);
		switch (code) {
			case minus:
				if (next === minus) {
					position = lineEnd(source, position);
					push('line_comment', start, position, 'comment', true);
					continue;
				}
				break;
			case slash:
				if (next === asterisk) {
					position = scanBlockComment(source, position);
					if (position < 0) {
						position = length;
						fail(scannerError(source, 'unterminated /* comment', start, length), start, length);
					} else {
						push('block_comment', start, position, 'comment', true);
					}
					continue;
				}
				break;
			case singleQuote:
				position = pushString(start, start + 1, 'standard');
				continue;
			case doubleQuote:
				position = pushQuotedIdentifier(start, start + 1, 'IDENT');
				continue;
			case dollar: {
				if (isDigit(next)) {
					let end = position + 2;
					while (isDigit(source.charCodeAt(end))) {
						end++;
					}
					if (isIdentifierStart(source.charCodeAt(end))) {
						const junkEnd = scanIdentifierRest(source, end);
						fail(scannerError(source, 'trailing junk after parameter', start, junkEnd), start, junkEnd);
						position = junkEnd;
					} else if (!fitsInt32(source, start + 1, end, 10)) {
						fail(scannerError(source, 'parameter number too large', start, end), start, end);
						position = end;
					} else {
						push('PARAM', start, end, 'parameter');
						position = end;
					}
					continue;
				}
				const tagEnd = dollarTagEnd(source, position);
				if (tagEnd < 0) {
					// {dolqfailed} and {other}: a lone "$".
					push('$', start, start + 1, 'punctuation');
					position = start + 1;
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
			case dot:
				if (isDigit(next)) {
					position = pushNumber(start);
				} else if (next === dot) {
					push('DOT_DOT', start, start + 2, 'punctuation');
					position = start + 2;
				} else {
					push('.', start, start + 1, 'punctuation');
					position = start + 1;
				}
				continue;
			case colon:
				if (next === colon) {
					push('TYPECAST', start, start + 2, 'operator');
					position = start + 2;
				} else if (next === equals) {
					push('COLON_EQUALS', start, start + 2, 'operator');
					position = start + 2;
				} else {
					push(':', start, start + 1, 'punctuation');
					position = start + 1;
				}
				continue;
		}

		if (isDigit(code)) {
			position = pushNumber(start);
			continue;
		}

		if (isOperatorChar(code)) {
			const operatorEnd = start + operatorLength(source, start);
			const text = source.slice(start, operatorEnd);
			const kind = operatorToken(text, operatorEnd - start);
			if (kind === 'Op' && operatorEnd - start > maxIdentifierBytes) {
				fail(scannerError(source, 'operator too long', start, operatorEnd), start, operatorEnd);
			} else {
				push(kind, start, operatorEnd, 'operator');
			}
			position = operatorEnd;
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
					case 78:
						// {xnstart}: "N" becomes the NCHAR keyword, and the string follows as its own token.
						push('NCHAR', start, start + 1, 'keyword');
						position = start + 1;
						continue;
				}
			}
			if ((code === 117 || code === 85) && next === ampersand) {
				const third = source.charCodeAt(start + 2);
				if (third === singleQuote) {
					position = pushString(start, start + 3, 'unicode');
				} else if (third === doubleQuote) {
					position = pushQuotedIdentifier(start, start + 3, 'UIDENT');
				} else {
					// {xufailed}: only the "u" is an identifier.
					push('IDENT', start, start + 1, 'identifier');
					position = start + 1;
				}
				continue;
			}
			position = pushWord(start);
			continue;
		}

		// {self} punctuation and {other}: the character itself is the token. Non-ASCII characters never get here.
		position++;
		push(source[start], start, position, 'punctuation');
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
			while (source.charCodeAt(position) === asterisk) {
				position++;
			}
			if (source.charCodeAt(position) === slash) {
				position++;
				if (depth === 0) {
					return position;
				}
				depth--;
			}
		} else {
			position++;
		}
	}
	return -1;
}
