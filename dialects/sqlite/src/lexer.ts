import type { FilterResult, GrammarToken } from '../../../shared/parser/dialect.ts';
import type { LexResult, LexToken, ParseError, TokenClass } from '../../../shared/parser/types.ts';
import { keywordTokens } from './keywords.ts';

/**
 * SHA-256 hashes of the upstream files that this lexer follows, after `normalizeSource` in generator/upstream-hash.ts:
 * `sqlite3GetToken`, `getToken`, the analysis of WINDOW, OVER and FILTER and the loop of `sqlite3RunParser` in tokenize.c,
 * and the character classes `sqlite3CtypeMap` in global.c.
 */
export const upstreamFiles = {
	'tokenize.c': 'a995489a18e4aaaeec304abbac91e0b53d547301c4f0567d995224d2cdabce9d',
	'global.c': '6793591c87715339fbd6624b4f0a69e163e535d6748cc746f915c854fffc053f',
} as const;

/** `sqlite3Isspace`: tab, newline, vertical tab, form feed, carriage return and space. */
function isSpace(code: number): boolean {
	return code === 32 || (code >= 9 && code <= 13);
}

/** A character that can start a whitespace token: `aiClass` has no class for the vertical tab. */
function startsSpace(code: number): boolean {
	return code === 32 || code === 9 || code === 10 || code === 12 || code === 13;
}

function isDigit(code: number): boolean {
	return code >= 48 && code <= 57;
}

function isHexDigit(code: number): boolean {
	return isDigit(code) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102);
}

function isLetter(code: number): boolean {
	return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

/** `IdChar`: a letter, a digit, `_`, `$`, or a character that is not ASCII. */
function isIdCharacter(code: number): boolean {
	return isLetter(code) || isDigit(code) || code === 95 || code === 36 || code >= 128;
}

/** A character of the classes `CC_X`, `CC_KYWD0` and `CC_KYWD`, which a keyword can hold: a letter or `_`. */
function isKeywordCharacter(code: number): boolean {
	return isLetter(code) || code === 95;
}

const singleCharacters: Readonly<Record<string, string>> = { '(': 'LP', ')': 'RP', ';': 'SEMI', '+': 'PLUS', '*': 'STAR', '%': 'REM', ',': 'COMMA', '&': 'BITAND', '~': 'BITNOT' };

const illegal = 'ILLEGAL';
const space = 'SPACE';
const comment = 'COMMENT';

/** The kind and the end of the token at `start`, as `sqlite3GetToken` finds them. */
function scanToken(source: string, start: number, keywords: ReadonlyMap<string, string>): { kind: string; end: number } {
	const at = (index: number): number => (index < source.length ? source.charCodeAt(index) : 0);
	const code = at(start);
	const character = source[start];
	if (startsSpace(code)) {
		let end = start + 1;
		while (isSpace(at(end))) end++;
		return { kind: space, end };
	}
	if (code === 0xfeff) return { kind: space, end: start + 1 };
	const single = singleCharacters[character];
	if (single !== undefined) return { kind: single, end: start + 1 };
	switch (character) {
		case '-':
			if (at(start + 1) === 45) {
				const newline = source.indexOf('\n', start);
				return { kind: comment, end: newline < 0 ? source.length : newline };
			}
			if (at(start + 1) === 62) return { kind: 'PTR', end: start + (at(start + 2) === 62 ? 3 : 2) };
			return { kind: 'MINUS', end: start + 1 };
		case '/': {
			if (at(start + 1) !== 42 || start + 2 >= source.length) return { kind: 'SLASH', end: start + 1 };
			const close = source.indexOf('*/', start + 2);
			return { kind: comment, end: close < 0 ? source.length : close + 2 };
		}
		case '=':
			return { kind: 'EQ', end: start + (at(start + 1) === 61 ? 2 : 1) };
		case '<': {
			const next = at(start + 1);
			if (next === 61) return { kind: 'LE', end: start + 2 };
			if (next === 62) return { kind: 'NE', end: start + 2 };
			if (next === 60) return { kind: 'LSHIFT', end: start + 2 };
			return { kind: 'LT', end: start + 1 };
		}
		case '>': {
			const next = at(start + 1);
			if (next === 61) return { kind: 'GE', end: start + 2 };
			if (next === 62) return { kind: 'RSHIFT', end: start + 2 };
			return { kind: 'GT', end: start + 1 };
		}
		case '!':
			return at(start + 1) === 61 ? { kind: 'NE', end: start + 2 } : { kind: illegal, end: start + 1 };
		case '|':
			return at(start + 1) === 124 ? { kind: 'CONCAT', end: start + 2 } : { kind: 'BITOR', end: start + 1 };
		case '"':
		case "'":
		case '`': {
			let index = start + 1;
			for (; index < source.length; index++) {
				if (source[index] !== character) continue;
				if (source[index + 1] === character) index++;
				else break;
			}
			if (index >= source.length) return { kind: illegal, end: source.length };
			return { kind: character === "'" ? 'STRING' : 'ID', end: index + 1 };
		}
		case '[': {
			const close = source.indexOf(']', start + 1);
			return close < 0 ? { kind: illegal, end: source.length } : { kind: 'ID', end: close + 1 };
		}
		case '?': {
			let end = start + 1;
			while (isDigit(at(end))) end++;
			return { kind: 'VARIABLE', end };
		}
		case '$':
		case '@':
		case '#':
		case ':':
			return scanVariable(source, start);
		case '.':
			if (!isDigit(at(start + 1))) return { kind: 'DOT', end: start + 1 };
			return scanNumber(source, start);
	}
	if (isDigit(code)) return scanNumber(source, start);
	if ((code === 120 || code === 88) && at(start + 1) === 39) {
		let index = start + 2;
		while (isHexDigit(at(index))) index++;
		let kind = 'BLOB';
		if (at(index) !== 39 || (index - start) % 2 !== 0) {
			kind = illegal;
			while (index < source.length && at(index) !== 39) index++;
		}
		if (index < source.length) index++;
		return { kind, end: index };
	}
	if (isLetter(code) || code === 95) {
		let end = start + 1;
		while (isKeywordCharacter(at(end))) end++;
		if (!isIdCharacter(at(end))) {
			const keyword = end - start > 1 ? keywords.get(source.slice(start, end).toLowerCase()) : undefined;
			return { kind: keyword ?? 'ID', end };
		}
		while (isIdCharacter(at(end))) end++;
		return { kind: 'ID', end };
	}
	if (code >= 128) {
		let end = start + 1;
		while (isIdCharacter(at(end))) end++;
		return { kind: 'ID', end };
	}
	return { kind: illegal, end: start + 1 };
}

/** `$`, `@`, `#` and `:` start a parameter name. A Tcl name can have an index in parentheses, and `::` inside the name. */
function scanVariable(source: string, start: number): { kind: string; end: number } {
	const at = (index: number): number => (index < source.length ? source.charCodeAt(index) : 0);
	let kind = 'VARIABLE';
	let count = 0;
	let index = start + 1;
	for (; index < source.length; index++) {
		const code = at(index);
		if (isIdCharacter(code)) {
			count++;
		} else if (code === 40 && count > 0) {
			do index++;
			while (index < source.length && !isSpace(at(index)) && at(index) !== 41);
			if (at(index) === 41) index++;
			else kind = illegal;
			break;
		} else if (code === 58 && at(index + 1) === 58) {
			index++;
		} else {
			break;
		}
	}
	return { kind: count === 0 ? illegal : kind, end: index };
}

/** INTEGER, FLOAT, or QNUMBER for a number with `_` between its digits. A character of a name right after the number makes it ILLEGAL. */
function scanNumber(source: string, start: number): { kind: string; end: number } {
	const at = (index: number): number => (index < source.length ? source.charCodeAt(index) : 0);
	let kind = 'INTEGER';
	let index = start;
	const digits = (isAllowed: (code: number) => boolean): void => {
		for (; ; index++) {
			if (isAllowed(at(index))) continue;
			if (at(index) !== 95) return;
			kind = 'QNUMBER';
		}
	};
	if (at(start) === 48 && (at(start + 1) === 120 || at(start + 1) === 88) && isHexDigit(at(start + 2))) {
		index = start + 3;
		digits(isHexDigit);
	} else {
		digits(isDigit);
		if (at(index) === 46) {
			if (kind === 'INTEGER') kind = 'FLOAT';
			index++;
			digits(isDigit);
		}
		const next = at(index + 1);
		if ((at(index) === 101 || at(index) === 69) && (isDigit(next) || ((next === 43 || next === 45) && isDigit(at(index + 2))))) {
			if (kind === 'INTEGER') kind = 'FLOAT';
			index += 2;
			digits(isDigit);
		}
	}
	while (isIdCharacter(at(index))) {
		kind = illegal;
		index++;
	}
	return { kind, end: index };
}

const operatorKinds = new Set(['PLUS', 'MINUS', 'STAR', 'SLASH', 'REM', 'EQ', 'NE', 'LT', 'LE', 'GT', 'GE', 'LSHIFT', 'RSHIFT', 'BITAND', 'BITOR', 'BITNOT', 'CONCAT', 'PTR']);
const punctuationKinds = new Set(['LP', 'RP', 'COMMA', 'SEMI', 'DOT']);
const constantClasses: Readonly<Record<string, TokenClass>> = { STRING: 'string', BLOB: 'string', INTEGER: 'number', FLOAT: 'number', QNUMBER: 'number', VARIABLE: 'parameter' };

/** The token class of a token kind for highlighting. The class of an ID depends on its first character. */
export function tokenClassOf(kind: string, firstCharacter: string): TokenClass {
	if (kind === 'ID') return '"`['.includes(firstCharacter) ? 'quoted_identifier' : 'identifier';
	const constant = constantClasses[kind];
	if (constant !== undefined) return constant;
	if (operatorKinds.has(kind)) return 'operator';
	if (punctuationKinds.has(kind)) return 'punctuation';
	return 'keyword';
}

/** Splits SQLite SQL into tokens that cover it without gaps. Text that forms no token is an `invalid` token with the error of SQLite. */
export function tokenize(source: string): LexResult {
	return tokenizeWith(keywordTokens, source);
}

/** `tokenize` with another keyword list, such as the one of libSQL. */
export function tokenizeWith(keywords: ReadonlyMap<string, string>, source: string): LexResult {
	const tokens: LexToken[] = [];
	const errors: ParseError[] = [];
	let start = 0;
	while (start < source.length) {
		const { kind, end } = scanToken(source, start, keywords);
		if (kind === space) {
			tokens.push({ kind: 'whitespace', start, end, tokenClass: 'whitespace', isTrivia: true });
		} else if (kind === comment) {
			tokens.push({ kind: source[start] === '-' ? 'line_comment' : 'block_comment', start, end, tokenClass: 'comment', isTrivia: true });
		} else if (kind === illegal) {
			tokens.push({ kind: 'invalid', start, end, tokenClass: 'invalid', isTrivia: false });
			errors.push({ kind: 'lexical', message: `unrecognized token: "${source.slice(start, end)}"`, start, end, statement: 0 });
		} else {
			tokens.push({ kind, start, end, tokenClass: tokenClassOf(kind, source[start]), isTrivia: false });
		}
		start = end;
	}
	return { tokens, errors };
}

/**
 * `getToken` of tokenize.c: the next token as WINDOW, OVER and FILTER see it. A token that can be a name counts as ID,
 * and the end of the tokens counts as ILLEGAL, which is what `sqlite3GetToken` gives at the end of the text.
 */
function lookaheadKind(tokens: readonly LexToken[], index: number, fallbackTokens: ReadonlySet<string>): string {
	const token = tokens[index];
	if (token === undefined) return illegal;
	const kind = token.kind;
	if (kind === 'ID' || kind === 'STRING' || kind === 'JOIN_KW' || kind === 'WINDOW' || kind === 'OVER' || fallbackTokens.has(kind)) return 'ID';
	return kind;
}

/**
 * The token filter of `sqlite3RunParser`. WINDOW is a keyword before a name and AS. OVER is a keyword after `)` and before `(`
 * or a name. FILTER is a keyword after `)` and before `(`. Otherwise each is a name. The previous token is the token that the
 * parser got last, after this filter.
 */
export function createTokenFilter(fallbackTokens: ReadonlySet<string>): (source: string, tokens: readonly LexToken[]) => FilterResult {
	return (_source, tokens) => {
		const result: GrammarToken[] = [];
		let previous = '';
		for (let index = 0; index < tokens.length; index++) {
			const token = tokens[index];
			let kind = token.kind;
			if (kind === 'WINDOW') {
				kind = lookaheadKind(tokens, index + 1, fallbackTokens) === 'ID' && lookaheadKind(tokens, index + 2, fallbackTokens) === 'AS' ? 'WINDOW' : 'ID';
			} else if (kind === 'OVER') {
				const next = lookaheadKind(tokens, index + 1, fallbackTokens);
				kind = previous === 'RP' && (next === 'LP' || next === 'ID') ? 'OVER' : 'ID';
			} else if (kind === 'FILTER') {
				kind = previous === 'RP' && lookaheadKind(tokens, index + 1, fallbackTokens) === 'LP' ? 'FILTER' : 'ID';
			}
			result.push({ kind, start: token.start, end: token.end, tokenIndex: index, tokenCount: 1 });
			previous = kind;
		}
		return { tokens: result };
	};
}

/** SQLite compares names without regard to the case of ASCII letters, as `sqlite3StrICmp` does. Other letters keep their case. */
export function nameKey(name: string): string {
	return /[A-Z]/.test(name) ? name.replace(/[A-Z]+/g, (letters) => letters.toLowerCase()) : name;
}

/** `sqlite3Dequote`: the name without its quotes, with a doubled quote as one. */
export function dequote(text: string): string {
	const quote = text[0] === '[' ? ']' : text[0];
	if (quote !== '"' && quote !== "'" && quote !== '`' && quote !== ']') return text;
	let result = '';
	for (let index = 1; index < text.length; index++) {
		if (text[index] !== quote) {
			result += text[index];
		} else if (quote !== ']' && text[index + 1] === quote) {
			result += quote;
			index++;
		} else {
			break;
		}
	}
	return result;
}
