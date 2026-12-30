import type { LexResult, LexToken, ParseError, TokenClass } from '../../../shared/parser/types.ts';
import { keywordTokens } from './keywords.ts';

/**
 * SHA-256 hash of the upstream file whose lexer rules this lexer ports, after `normalizeSource` in
 * generator/upstream-hash.ts: TSql180.g of ScriptDOM at the commit 3ea69b6 (MIT).
 */
export const upstreamFiles = {
	'SqlScriptDom/Parser/TSql/TSql180.g': 'f06c2ff6c17b79c9624f878461c53ec8022546179586e104f4d43a1a25ec4aae',
} as const;

/** How the lexer reads the text. */
export interface LexicalMode {
	/** True when text in double quotes is a name, as with SET QUOTED_IDENTIFIER ON at the start of the text. */
	readonly quotedIdentifier: boolean;
}

/**
 * A currency sign before a money literal. `MoneySign` of ScriptDOM knows 18 signs, and the server takes every currency
 * sign of Unicode, such as `₱100` (tests/mssql/conformance/README.md). The server decides.
 */
const currencySign = /^\p{Sc}$/u;

/** `WS_CHAR_WO_NEWLINE` and the line ends: the control characters, the space and the white space outside of ASCII. */
function isWhiteSpace(code: number): boolean {
	return (
		code <= 0x20
		|| code === 0x85
		|| code === 0xa0
		|| code === 0x1680
		|| (code >= 0x2000 && code <= 0x200b)
		|| code === 0x2028
		|| code === 0x2029
		|| code === 0x202f
		|| code === 0x205f
		|| code === 0x3000
	);
}

function isDigit(code: number): boolean {
	return code >= 48 && code <= 57;
}

function isAsciiLetter(code: number): boolean {
	return (code >= 97 && code <= 122) || (code >= 65 && code <= 90);
}

/** `CharHighNotWhitespace`: every character from 0x80 to 0xFFFE that is no white space. */
function isHighCharacter(code: number): boolean {
	return code >= 0x80 && code <= 0xfffe && !isWhiteSpace(code);
}

/** `FirstLetter`: a letter, `_`, `#` or a character outside of ASCII. */
function isFirstLetter(code: number): boolean {
	return isAsciiLetter(code) || code === 95 || code === 35 || isHighCharacter(code);
}

/** `Letter` and `Digit`: the characters after the first one of a name, also `@` and `$`. */
function isNameCharacter(code: number): boolean {
	return isFirstLetter(code) || isDigit(code) || code === 64 || code === 36;
}

function isHexDigit(code: number): boolean {
	return isDigit(code) || (code >= 97 && code <= 102) || (code >= 65 && code <= 70);
}

/** The operators and the punctuation, the longer ones first, with their token kinds. */
const operators: readonly (readonly [string, string])[] = [
	['||=', 'CONCAT_EQUALS'],
	['::', 'DOUBLE_COLON'],
	['<>', 'NOT_EQUALS_ANSI'],
	['<=', 'LESS_OR_EQUALS'],
	['>=', 'GREATER_OR_EQUALS'],
	['<<', 'LEFT_SHIFT'],
	['>>', 'RIGHT_SHIFT'],
	['!=', 'NOT_EQUALS'],
	['!<', 'NOT_LESS'],
	['!>', 'NOT_GREATER'],
	['+=', 'ADD_EQUALS'],
	['-=', 'SUBTRACT_EQUALS'],
	['*=', 'MULTIPLY_EQUALS'],
	['/=', 'DIVIDE_EQUALS'],
	['%=', 'MODULO_EQUALS'],
	['&=', 'AND_EQUALS'],
	['|=', 'OR_EQUALS'],
	['^=', 'XOR_EQUALS'],
	['!', 'BANG'],
	['||', 'CONCAT'],
	['&', 'AMPERSAND'],
	['|', 'VERTICAL_LINE'],
	['~', 'TILDE'],
	['{', 'LEFT_BRACE'],
	['}', 'RIGHT_BRACE'],
	...['(', ')', ',', ';', '.', ':', '=', '<', '>', '+', '-', '*', '/', '%', '^'].map((text) => [text, text] as const),
];
const punctuation = new Set(['(', ')', ',', ';', '.', ':', 'LEFT_BRACE', 'RIGHT_BRACE', 'PROCEDURE_SEMICOLON']);

/**
 * Follows `SET option, ... ON|OFF` over the tokens, as both judges apply SET QUOTED_IDENTIFIER when they parse it: from
 * the token after ON or OFF, also in a branch that never runs.
 */
class QuotedIdentifierSetting {
	isOn: boolean;
	/** 0 outside of SET, 1 after SET or `,`, 2 after an option name. */
	private step = 0;
	private namesQuotedIdentifier = false;

	constructor(isOn: boolean) {
		this.isOn = isOn;
	}

	read(kind: string, text: string): void {
		if (kind === 'SET') {
			this.step = 1;
			this.namesQuotedIdentifier = false;
		} else if (this.step === 1 && (kind === 'IDENT' || keywordTokens.has(text.toUpperCase()))) {
			if (text.toUpperCase() === 'QUOTED_IDENTIFIER') this.namesQuotedIdentifier = true;
			this.step = 2;
		} else if (this.step === 2 && kind === ',') {
			this.step = 1;
		} else if (this.step === 2 && (kind === 'ON' || kind === 'OFF')) {
			if (this.namesQuotedIdentifier) this.isOn = kind === 'ON';
			this.step = 0;
		} else {
			this.step = 0;
		}
	}
}

/**
 * Splits SQL Server text into tokens as the lexer rules of TSql180.g do. GO is a token only at the start of a line,
 * after white space or block comments. Text in double quotes is a name or a string by the setting of
 * QUOTED_IDENTIFIER, which SET QUOTED_IDENTIFIER changes for the text after it.
 */
export function tokenize(source: string, mode: LexicalMode = { quotedIdentifier: true }): LexResult {
	const tokens: LexToken[] = [];
	const errors: ParseError[] = [];
	const setting = new QuotedIdentifierSetting(mode.quotedIdentifier);
	const length = source.length;
	let index = 0;
	/** True while only white space and block comments stand between the start of the line and `index`. */
	let isLineStart = true;
	const push = (kind: string, start: number, tokenClass: TokenClass, isTrivia = false): void => {
		tokens.push({ kind, start, end: index, tokenClass, isTrivia });
		if (!isTrivia) setting.read(kind, source.slice(start, index));
	};
	const lexicalError = (message: string, code: string, start: number): void => {
		errors.push({ kind: 'lexical', message, code, start, end: index, statement: -1 });
	};
	/** Reads a quoted text from `index` to its closing character, which doubles inside it. Returns false at the end of the input. */
	const readQuoted = (close: number): boolean => {
		for (;;) {
			if (index >= length) return false;
			if (source.charCodeAt(index) === close) {
				if (source.charCodeAt(index + 1) === close) {
					index += 2;
					continue;
				}
				index++;
				return true;
			}
			index++;
		}
	};

	while (index < length) {
		const start = index;
		const code = source.charCodeAt(index);
		if (isWhiteSpace(code)) {
			while (index < length && isWhiteSpace(source.charCodeAt(index))) {
				if (source.charCodeAt(index) === 10 || source.charCodeAt(index) === 13) isLineStart = true;
				index++;
			}
			push('whitespace', start, 'whitespace', true);
			continue;
		}
		if (code === 45 && source.charCodeAt(index + 1) === 45) {
			while (index < length && source.charCodeAt(index) !== 10 && source.charCodeAt(index) !== 13) index++;
			push('line_comment', start, 'comment', true);
			continue;
		}
		if (code === 47 && source.charCodeAt(index + 1) === 42) {
			index += 2;
			let depth = 1;
			while (index < length && depth > 0) {
				if (source.charCodeAt(index) === 47 && source.charCodeAt(index + 1) === 42) {
					depth++;
					index += 2;
				} else if (source.charCodeAt(index) === 42 && source.charCodeAt(index + 1) === 47) {
					depth--;
					index += 2;
				} else {
					index++;
				}
			}
			push('block_comment', start, 'comment', true);
			if (depth > 0) lexicalError("Missing end comment mark '*/'.", '113', start);
			continue;
		}
		const wasLineStart = isLineStart;
		isLineStart = false;

		// GO at the start of a line, unless a name character or a label colon follows it.
		if (wasLineStart && (code === 71 || code === 103) && (source.charCodeAt(index + 1) | 32) === 111) {
			const after = source.charCodeAt(index + 2);
			if (!(index + 2 < length && isNameCharacter(after)) && !(after === 58 && source.charCodeAt(index + 3) !== 58)) {
				index += 2;
				push('GO', start, 'keyword');
				continue;
			}
		}
		if ((code === 78 || code === 110) && source.charCodeAt(index + 1) === 39) {
			index += 2;
			if (!readQuoted(39)) {
				lexicalError(`Unclosed quotation mark after the character string '${source.slice(start + 2)}'.`, '105', start);
			}
			push('STRING', start, 'string');
			continue;
		}
		if (currencySign.test(String.fromCharCode(code))) {
			let end = index + 1;
			while (source.charCodeAt(end) === 32) end++;
			if (source.charCodeAt(end) === 43 || source.charCodeAt(end) === 45) end++;
			if (isDigit(source.charCodeAt(end))) {
				index = end;
				while (index < length && isDigit(source.charCodeAt(index))) index++;
				if (source.charCodeAt(index) === 46) {
					index++;
					while (index < length && isDigit(source.charCodeAt(index))) index++;
				}
				if ((source.charCodeAt(index) | 32) === 101) {
					index++;
					if (source.charCodeAt(index) === 43 || source.charCodeAt(index) === 45) index++;
					while (index < length && isDigit(source.charCodeAt(index))) index++;
				}
				push('MONEY', start, 'number');
				continue;
			}
		}
		if (isFirstLetter(code)) {
			index++;
			while (index < length && isNameCharacter(source.charCodeAt(index))) index++;
			if (source.charCodeAt(index) === 58 && source.charCodeAt(index + 1) !== 58) {
				index++;
				push('LABEL', start, 'identifier');
				continue;
			}
			const keyword = keywordTokens.get(source.slice(start, index).toUpperCase());
			push(keyword ?? 'IDENT', start, keyword === undefined ? 'identifier' : 'keyword');
			continue;
		}
		if (code === 64) {
			index++;
			while (index < length && isNameCharacter(source.charCodeAt(index))) index++;
			push('VARIABLE', start, 'parameter');
			continue;
		}
		if (isDigit(code) || (code === 46 && isDigit(source.charCodeAt(index + 1)))) {
			if (code === 48 && (source.charCodeAt(index + 1) | 32) === 120) {
				index += 2;
				while (index < length && isHexDigit(source.charCodeAt(index))) index++;
				push('BINARY', start, 'number');
				continue;
			}
			let kind = 'INTEGER';
			while (index < length && isDigit(source.charCodeAt(index))) index++;
			if (source.charCodeAt(index) === 46) {
				kind = 'NUMBER';
				index++;
				while (index < length && isDigit(source.charCodeAt(index))) index++;
			}
			if ((source.charCodeAt(index) | 32) === 101) {
				kind = 'NUMBER';
				index++;
				if (source.charCodeAt(index) === 43 || source.charCodeAt(index) === 45) index++;
				while (index < length && isDigit(source.charCodeAt(index))) index++;
			}
			push(kind, start, 'number');
			continue;
		}
		if (code === 36 && (source.charCodeAt(index + 1) === 64 || isFirstLetter(source.charCodeAt(index + 1)))) {
			index += 2;
			while (index < length && isNameCharacter(source.charCodeAt(index))) index++;
			push(
				source.slice(start, index).toUpperCase() === '$PARTITION' ? 'DOLLAR_PARTITION' : 'PSEUDO_COLUMN',
				start,
				'identifier',
			);
			continue;
		}
		if (code === 39) {
			index++;
			if (!readQuoted(39)) {
				lexicalError(`Unclosed quotation mark after the character string '${source.slice(start + 1)}'.`, '105', start);
			}
			push('STRING', start, 'string');
			continue;
		}
		if (code === 91) {
			index++;
			if (!readQuoted(93)) {
				lexicalError(`Unclosed quotation mark after the character string '${source.slice(start + 1)}'.`, '105', start);
			}
			push('QUOTED_IDENT', start, 'quoted_identifier');
			continue;
		}
		if (code === 34) {
			index++;
			const isClosed = readQuoted(34);
			if (!isClosed) {
				lexicalError(`Unclosed quotation mark after the character string '${source.slice(start + 1)}'.`, '105', start);
			}
			const isName = setting.isOn && index - start > 2;
			push(isName ? 'QUOTED_IDENT' : 'STRING', start, isName ? 'quoted_identifier' : 'string');
			continue;
		}
		if (code === 59) {
			let end = index + 1;
			while (end < length && (source.charCodeAt(end) === 32 || source.charCodeAt(end) === 9)) end++;
			index++;
			push(isDigit(source.charCodeAt(end)) ? 'PROCEDURE_SEMICOLON' : ';', start, 'punctuation');
			continue;
		}
		const operator = operators.find(([text]) => source.startsWith(text, index));
		if (operator !== undefined) {
			index += operator[0].length;
			push(operator[1], start, punctuation.has(operator[1]) ? 'punctuation' : 'operator');
			continue;
		}
		index++;
		if (code >= 0xd800 && code <= 0xdbff && index < length) index++;
		push('invalid', start, 'invalid');
		lexicalError(`Incorrect syntax near '${source.slice(start, index)}'.`, '102', start);
	}
	return { tokens, errors };
}
