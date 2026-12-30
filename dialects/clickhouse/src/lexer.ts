import type { LexResult, LexToken, ParseError, TokenClass } from '../../../shared/parser/types.ts';
import { keywordTokens } from './keywords.ts';

/**
 * SHA-256 hashes of the upstream files that this lexer ports, after `normalizeSource` in generator/upstream-hash.ts:
 * the tokens of src/Parsers/Lexer.cpp, the start of the inline data of src/Parsers/ParserInsertQuery.cpp, and the end of
 * the inline data that clickhouse-client finds: the rows of VALUES by ValuesBlockInputFormat.cpp and ReadHelpers.cpp,
 * and the empty line after the data of another format by ClientBase.cpp.
 */
export const upstreamFiles = {
	'src/Parsers/Lexer.cpp': '2ae32c1c9a671d0494c1d193a34f19e1b0d0d83f14a90198301055706c1dd22f',
	'src/Parsers/ParserInsertQuery.cpp': 'ce2825ac3462628d463d5bcf80ee015f01a4da8ec2ac268518056dba9f6b4c49',
	'src/Processors/Formats/Impl/ValuesBlockInputFormat.cpp':
		'ebd95be0d423f3118fc0c60a31a52343afc073a1106c8096e118665e5cb3469a',
	'src/IO/ReadHelpers.cpp': '991accab9e69df69d1bed3b4d087dc47deb9a3490159e029d8dfefb4a69e31e3',
	'src/Client/ClientBase.cpp': '22ddb30fda2339668a3cefb49713af66281061d0d8cdb119e19ae107e4efc269',
} as const;

/** The parse settings of the server that change how the text is read. */
export interface LexicalMode {
	/** `allow_settings_after_format_in_insert`: SETTINGS after the format of an INSERT are settings and not data. */
	readonly hasSettingsAfterFormat: boolean;
}

/** The kind of the token that holds the inline data of an INSERT. */
export const insertDataKind = 'INSERT_DATA';

function isDigit(code: number): boolean {
	return code >= 48 && code <= 57;
}

function isHexDigit(code: number): boolean {
	return isDigit(code) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102);
}

/** `isWordCharASCII`: a letter, a digit or `_`. */
function isWordCharacter(code: number): boolean {
	return (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || isDigit(code) || code === 95;
}

/** `isWhitespaceASCII`: space, tab, newline, carriage return, form feed and vertical tab. */
function isWhiteSpace(code: number): boolean {
	return code === 32 || (code >= 9 && code <= 13);
}

/** The white space outside of ASCII that `skipWhitespacesUTF8` skips. */
function isUnicodeWhiteSpace(code: number): boolean {
	return (
		code === 0x85
		|| code === 0xa0
		|| code === 0x180e
		|| (code >= 0x2000 && code <= 0x200d)
		|| code === 0x2028
		|| code === 0x2029
		|| code === 0x202f
		|| code === 0x205f
		|| code === 0x2060
		|| code === 0x3000
		|| code === 0xfeff
	);
}

/** The operators and punctuation, the longest text first, with the kind and the class of their token. */
const operators: readonly (readonly [string, string, TokenClass])[] = [
	['<=>', 'SPACESHIP', 'operator'],
	['!~*', 'NOT_TILDE_ASTERISK', 'operator'],
	['->', 'ARROW', 'operator'],
	['==', '=', 'operator'],
	['!=', 'NOT_EQUALS', 'operator'],
	['!~', 'NOT_TILDE', 'operator'],
	['~*', 'TILDE_ASTERISK', 'operator'],
	['<=', 'LESS_OR_EQUALS', 'operator'],
	['<>', 'NOT_EQUALS', 'operator'],
	['>=', 'GREATER_OR_EQUALS', 'operator'],
	['::', 'DOUBLE_COLON', 'operator'],
	['||', 'CONCAT', 'operator'],
	['|>', 'PIPE_OPERATOR', 'operator'],
	['@@', 'DOUBLE_AT', 'operator'],
	['\\G', 'VERTICAL_DELIMITER', 'punctuation'],
	['(', '(', 'punctuation'],
	[')', ')', 'punctuation'],
	['[', '[', 'punctuation'],
	[']', ']', 'punctuation'],
	['{', 'LEFT_BRACE', 'punctuation'],
	['}', 'RIGHT_BRACE', 'punctuation'],
	[',', ',', 'punctuation'],
	[';', ';', 'punctuation'],
	['+', '+', 'operator'],
	['*', '*', 'operator'],
	['/', '/', 'operator'],
	['%', '%', 'operator'],
	['=', '=', 'operator'],
	['<', '<', 'operator'],
	['>', '>', 'operator'],
	['?', 'QUESTION', 'operator'],
	['^', '^', 'operator'],
	[':', ':', 'punctuation'],
	['|', 'PIPE', 'operator'],
	['~', 'TILDE', 'operator'],
	['@', 'AT_SIGN', 'operator'],
];

const quoteErrors: Readonly<Record<string, string>> = {
	"'": 'The string has no closing quote.',
	'"': 'The quoted identifier has no closing quote.',
	'`': 'The quoted identifier has no closing backquote.',
};

/**
 * Where the lexer is in an INSERT: after INSERT INTO, the name of the table, the rest before the data, and a SELECT.
 * The inline data starts after VALUES before any SELECT, or after the name that follows FORMAT, as ParserInsertQuery
 * reads it. After a SELECT, only a SELECT that reads the table function `input` has data after its FORMAT.
 */
type InsertPhase = 'none' | 'into' | 'function' | 'name' | 'name dot' | 'target' | 'select';

class Scanner {
	readonly source: string;
	readonly mode: LexicalMode;
	readonly tokens: LexToken[] = [];
	readonly errors: ParseError[] = [];
	position = 0;
	/** The kind of the last token that is no trivia, as the upstream lexer names its type for the rule of the dot. */
	previous: 'none' | 'dot' | 'closing' | 'word' | 'number' | 'other' = 'none';
	/** The depth of the brackets in the statement. */
	depth = 0;
	insertPhase: InsertPhase = 'none';
	/** The depth at which the table function after INSERT INTO FUNCTION started. */
	functionDepth = 0;
	hasInfile = false;
	readsInput = false;
	/** True directly after RETURNING, whose query in brackets is no query of the INSERT. */
	isAfterReturning = false;

	constructor(source: string, mode: LexicalMode) {
		this.source = source;
		this.mode = mode;
	}

	code(index: number): number {
		return index < this.source.length ? this.source.charCodeAt(index) : Number.NaN;
	}

	push(kind: string, end: number, tokenClass: TokenClass): void {
		this.tokens.push({ kind, start: this.position, end, tokenClass, isTrivia: false });
		this.position = end;
	}

	pushTrivia(kind: 'whitespace' | 'line_comment' | 'block_comment', end: number): void {
		this.tokens.push({
			kind,
			start: this.position,
			end,
			tokenClass: kind === 'whitespace' ? 'whitespace' : 'comment',
			isTrivia: true,
		});
		this.position = end;
	}

	error(message: string, start: number, end: number): void {
		this.errors.push({ kind: 'lexical', message, code: '62', start, end, statement: 0 });
	}

	invalid(message: string, end: number): void {
		this.error(message, this.position, end);
		this.push('invalid', end, 'invalid');
		this.previous = 'other';
	}

	run(): LexResult {
		while (this.position < this.source.length) this.scan();
		return { tokens: this.tokens, errors: this.errors };
	}

	scan(): void {
		const { source, position } = this;
		const code = this.code(position);
		if (isWhiteSpace(code)) {
			let end = position + 1;
			while (isWhiteSpace(this.code(end))) end++;
			this.pushTrivia('whitespace', end);
			return;
		}
		if (
			source.startsWith('--', position) || source.startsWith('//', position)
			|| (code === 35 && (source[position + 1] === ' ' || source[position + 1] === '!'))
		) {
			const newline = source.indexOf('\n', position);
			this.pushTrivia('line_comment', newline < 0 ? source.length : newline);
			return;
		}
		if (source.startsWith('/*', position)) {
			this.scanBlockComment();
			return;
		}
		if (isDigit(code)) {
			this.scanNumber();
			return;
		}
		if (code === 39 || code === 34 || code === 96) {
			this.scanQuoted(source[position]);
			return;
		}
		if (code === 46) {
			const isDot = position > 0
				&& (!isDigit(this.code(position + 1)) || this.previous === 'closing' || this.previous === 'word'
					|| this.previous === 'number');
			if (isDot) this.pushSignificant('.', position + 1, 'punctuation', 'dot');
			else this.pushSignificant('NUMBER', this.fractionEnd(position + 1, true), 'number', 'number');
			return;
		}
		if (code === 45) {
			if (source[position + 1] === '>') this.pushSignificant('ARROW', position + 2, 'operator', 'other');
			else this.pushSignificant('-', position + 1, 'operator', 'other');
			return;
		}
		// U+2212, the minus sign of mathematics.
		if (code === 0x2212) {
			this.pushSignificant('-', position + 1, 'operator', 'other');
			return;
		}
		if ((code === 0x2018 || code === 0x201c) && position + 1 < source.length) {
			const close = source.indexOf(code === 0x2018 ? '’' : '”', position + 1);
			const kind = code === 0x2018 ? 'STRING' : 'QUOTED_IDENT';
			if (close < 0) this.invalid(code === 0x2018 ? quoteErrors["'"] : quoteErrors['"'], source.length);
			else {this.pushSignificant(
					kind,
					close + 1,
					code === 0x2018 ? 'string' : 'quoted_identifier',
					code === 0x2018 ? 'other' : 'word',
				);}
			return;
		}
		if (code === 36 && this.scanDollar()) return;
		if (
			(code === 120 || code === 88 || code === 98 || code === 66) && source[position + 1] === "'"
			&& position + 2 < source.length
		) {
			this.scanBinaryString(code === 120 || code === 88);
			return;
		}
		if (isWordCharacter(code) || code === 36) {
			let end = position + 1;
			while (isWordCharacter(this.code(end)) || this.code(end) === 36) end++;
			this.pushWord(end);
			return;
		}
		for (const [text, kind, tokenClass] of operators) {
			if (source.startsWith(text, position)) {
				this.pushOperator(kind, position + text.length, tokenClass);
				return;
			}
		}
		if (code === 33) {
			this.invalid('An exclamation mark can only stand in !=, !~ and !~*.', position + 1);
			return;
		}
		if (isUnicodeWhiteSpace(code)) {
			let end = position + 1;
			while (isWhiteSpace(this.code(end)) || isUnicodeWhiteSpace(this.code(end))) end++;
			this.pushTrivia('whitespace', end);
			return;
		}
		const width = code >= 0xd800 && code <= 0xdbff && position + 1 < source.length ? 2 : 1;
		this.invalid(`The character "${source.slice(position, position + width)}" is no token.`, position + width);
	}

	pushSignificant(kind: string, end: number, tokenClass: TokenClass, previous: Scanner['previous']): void {
		this.push(kind, end, tokenClass);
		this.previous = previous;
		this.afterSignificant(kind, end);
	}

	pushOperator(kind: string, end: number, tokenClass: TokenClass): void {
		if (kind === '(' || kind === '[' || kind === 'LEFT_BRACE') this.depth++;
		else if (kind === ')' || kind === ']' || kind === 'RIGHT_BRACE') this.depth = Math.max(0, this.depth - 1);
		this.pushSignificant(kind, end, tokenClass, kind === ')' || kind === ']' ? 'closing' : 'other');
		if (kind === ';') this.startStatement();
	}

	startStatement(): void {
		this.depth = 0;
		this.insertPhase = 'none';
		this.hasInfile = false;
		this.readsInput = false;
	}

	pushWord(end: number): void {
		const text = this.source.slice(this.position, end);
		const upper = text.toUpperCase();
		const kind = keywordTokens.get(upper) ?? 'IDENT';
		const start = this.position;
		this.push(kind, end, kind === 'IDENT' ? 'identifier' : 'keyword');
		this.previous = 'word';
		this.afterWord(upper, start, end);
	}

	/** Follows an INSERT after a token that is not a word. */
	afterSignificant(kind: string, end: number): void {
		const phase = this.insertPhase;
		if (phase === 'name' && kind === '.') this.insertPhase = 'name dot';
		else if (phase === 'name dot') this.insertPhase = 'target';
		else if (phase === 'name') {
			this.insertPhase = 'target';
			this.afterSignificant(kind, end);
		} else if (phase === 'into') this.insertPhase = 'target';
		else if (phase === 'function' && kind === ')' && this.depth === this.functionDepth) this.insertPhase = 'target';
		else if (phase === 'target' && kind === '(' && this.depth === 1 && !this.isAfterReturning) {
			const next = this.peekWord(end);
			if (next === 'SELECT' || next === 'WITH') this.insertPhase = 'select';
		}
		this.isAfterReturning = false;
	}

	/** Follows an INSERT after a word, and reads the inline data where it starts. */
	afterWord(word: string, start: number, end: number): void {
		switch (this.insertPhase) {
			case 'none':
				if (word === 'INSERT' && this.depth === 0 && this.peekWord(end) === 'INTO') this.insertPhase = 'into';
				return;
			case 'into':
				if (word === 'INTO' || word === 'TABLE') return;
				if (word === 'FUNCTION') {
					this.insertPhase = 'function';
					this.functionDepth = this.depth;
					return;
				}
				this.insertPhase = 'name';
				return;
			case 'name dot':
				this.insertPhase = 'target';
				return;
			case 'name':
				this.insertPhase = 'target';
				this.afterWord(word, start, end);
				return;
			case 'function':
				return;
			case 'select':
				if (word === 'INPUT' && this.source[this.skipTrivia(end)] === '(') this.readsInput = true;
				if (word === 'FORMAT' && this.depth === 0) this.readFormatData(this.readsInput && !this.hasInfile);
				return;
			case 'target':
				if (this.depth !== 0) return;
				if (word === 'RETURNING') {
					this.isAfterReturning = true;
					return;
				}
				if (word === 'FROM') {
					if (this.peekWord(end) === 'INFILE') this.hasInfile = true;
					else this.insertPhase = 'select';
				} else if (word === 'SELECT' || word === 'WITH') {
					this.insertPhase = 'select';
				} else if (word === 'VALUES' && !this.hasInfile) {
					this.readValuesData();
				} else if (word === 'FORMAT') {
					this.readFormatData(!this.hasInfile);
				}
				return;
		}
	}

	/** The upper case text of the next word after `index`, or '' when the next token is no word. */
	peekWord(index: number): string {
		const start = this.skipTrivia(index);
		let end = start;
		while (isWordCharacter(this.code(end)) || this.code(end) === 36) end++;
		return this.source.slice(start, end).toUpperCase();
	}

	/** The offset of the next character that is no white space and no comment, from `index` on. */
	skipTrivia(index: number): number {
		const source = this.source;
		for (;;) {
			while (isWhiteSpace(this.code(index))) index++;
			if (
				source.startsWith('--', index) || source.startsWith('//', index)
				|| (source[index] === '#' && (source[index + 1] === ' ' || source[index + 1] === '!'))
			) {
				const newline = source.indexOf('\n', index);
				index = newline < 0 ? source.length : newline;
			} else if (source.startsWith('/*', index)) {
				index = this.blockCommentEnd(index);
			} else {
				return index;
			}
		}
	}

	/** Lexes the trivia up to `index`, which `skipTrivia` gave. */
	pushTriviaUpTo(index: number): void {
		while (this.position < index) {
			const before = this.tokens.length;
			this.scan();
			if (this.tokens.length > before && !this.tokens[this.tokens.length - 1].isTrivia) return;
		}
	}

	/**
	 * After VALUES, the rest of the statement is data, unless a `;` or the end follows. With
	 * `allow_settings_after_format_in_insert`, SETTINGS may stand before the data.
	 */
	readValuesData(): void {
		this.insertPhase = 'none';
		if (this.mode.hasSettingsAfterFormat && this.peekWord(this.position) === 'SETTINGS') this.lexSettings();
		const start = this.skipTrivia(this.position);
		if (start >= this.source.length || this.source[start] === ';') return;
		this.pushTriviaUpTo(start);
		this.push(insertDataKind, valuesDataEnd(this.source, start), 'string');
		this.previous = 'other';
	}

	/** After FORMAT and the name of a format, the data starts after the white space and the first line break. */
	readFormatData(hasData: boolean): void {
		const nameStart = this.skipTrivia(this.position);
		const code = this.code(nameStart);
		if (!(isWordCharacter(code) || code === 36 || code === 34 || code === 96)) return;
		this.insertPhase = 'none';
		if (!hasData) return;
		this.pushTriviaUpTo(nameStart);
		this.scan();
		const name = this.tokens[this.tokens.length - 1];
		if (name.isTrivia || name.kind === 'invalid') return;
		if (this.mode.hasSettingsAfterFormat && this.peekWord(this.position) === 'SETTINGS') this.lexSettings();
		const format = this.source.slice(name.start, name.end).replace(/^["`]|["`]$/g, '');
		let start = this.position;
		if (this.source[start] === ';') {
			this.error(
				"The INSERT has a ';' directly after the name of the format. Put white space between the name and the data.",
				start,
				start + 1,
			);
			return;
		}
		while (start < this.source.length && ' \t\f'.includes(this.source[start])) start++;
		if (this.source[start] === '\r') start++;
		if (this.source[start] === '\n') start++;
		if (start > this.position) this.pushTrivia('whitespace', start);
		const end = format === 'Values' ? valuesDataEnd(this.source, start) : otherDataEnd(this.source, start);
		if (end > start) {
			this.push(insertDataKind, end, 'string');
			this.previous = 'other';
		}
	}

	/** Lexes `SETTINGS name = value, ...` as tokens, before the data. A value is one token or one group in brackets. */
	lexSettings(): void {
		const next = (): LexToken | undefined => {
			this.pushTriviaUpTo(this.skipTrivia(this.position));
			if (this.position >= this.source.length) return undefined;
			const before = this.tokens.length;
			this.scan();
			return this.tokens.length > before ? this.tokens[this.tokens.length - 1] : undefined;
		};
		next();
		for (;;) {
			if (next() === undefined) return;
			if (next()?.kind !== '=') return;
			const value = next();
			if (value === undefined) return;
			if (value.kind === '-' || value.kind === '+') next();
			else if (value.kind === '(' || value.kind === '[' || value.kind === 'LEFT_BRACE') {
				const depth = this.depth - 1;
				while (this.depth > depth && this.position < this.source.length) next();
			}
			if (this.source[this.skipTrivia(this.position)] !== ',') return;
			next();
		}
	}

	scanBlockComment(): void {
		const end = this.blockCommentEnd(this.position);
		if (end < 0) {
			this.error('The comment has no closing */.', this.position, this.source.length);
			this.pushTrivia('block_comment', this.source.length);
			return;
		}
		this.pushTrivia('block_comment', end);
	}

	/** The end of the block comment at `start`. Block comments nest. -1 when it does not close. */
	blockCommentEnd(start: number): number {
		const source = this.source;
		let level = 1;
		let index = start + 2;
		while (index + 2 <= source.length) {
			if (source.startsWith('/*', index)) {
				level++;
				index += 2;
			} else if (source.startsWith('*/', index)) {
				index += 2;
				if (--level === 0) return index;
			} else {
				index++;
			}
		}
		return -1;
	}

	/** A string in single quotes, or an identifier in double quotes or backquotes. A backslash escapes the next character, and a doubled quote stands for itself. */
	scanQuoted(quote: string): void {
		const source = this.source;
		for (let index = this.position + 1; index < source.length; index++) {
			const char = source[index];
			if (char === '\\') index++;
			else if (char === quote) {
				if (source[index + 1] === quote) {
					index++;
					continue;
				}
				this.pushSignificant(
					quote === "'" ? 'STRING' : 'QUOTED_IDENT',
					index + 1,
					quote === "'" ? 'string' : 'quoted_identifier',
					quote === "'" ? 'other' : 'word',
				);
				if (quote !== "'") this.afterWord('', this.position, this.position);
				return;
			}
		}
		this.invalid(quoteErrors[quote], source.length);
	}

	/** `x'..'` with hex digits or `b'..'` with binary digits. */
	scanBinaryString(isHex: boolean): void {
		let end = this.position + 2;
		while (
			end < this.source.length && (isHex ? isHexDigit(this.code(end)) : this.code(end) === 48 || this.code(end) === 49)
		) end++;
		if (this.source[end] !== "'") {
			this.invalid(quoteErrors["'"], this.source.length);
			return;
		}
		this.pushSignificant('STRING', end + 1, 'string', 'other');
	}

	/** A heredoc `$tag$ ... $tag$`, or `$` alone. Returns false when the `$` starts a word. */
	scanDollar(): boolean {
		const source = this.source;
		const position = this.position;
		const tagEnd = source.indexOf('$', position + 1);
		if (tagEnd > 0) {
			let isName = true;
			for (let index = position + 1; index < tagEnd; index++) if (!isWordCharacter(this.code(index))) isName = false;
			if (isName) {
				const close = source.indexOf(source.slice(position, tagEnd + 1), tagEnd + 1);
				if (close >= 0) {
					this.pushSignificant('HEREDOC', close + tagEnd + 1 - position, 'string', 'other');
					return true;
				}
			}
		}
		if (position + 1 >= source.length || !isWordCharacter(this.code(position + 1))) {
			this.pushSignificant('DOLLAR', position + 1, 'operator', 'other');
			return true;
		}
		return false;
	}

	/**
	 * A number. After a dot, only digits, so that `x.1.1` is two tuple accesses. A number that runs into word characters
	 * is a word, such as `1identifier`, if it holds only word characters, and an error otherwise.
	 */
	scanNumber(): void {
		const start = this.position;
		let index = start;
		if (this.previous === 'dot') {
			index++;
			while (isDigit(this.code(index)) || this.isNumberSeparator(false, false, index)) index++;
		} else {
			let isStartOfBlock = false;
			let isHex = false;
			const second = this.source[index + 1];
			if (
				index + 2 < this.source.length && this.source[index] === '0'
				&& (second === 'x' || second === 'X' || second === 'b' || second === 'B')
			) {
				const isValid = second === 'x' || second === 'X'
					? isHexDigit(this.code(index + 2))
					: this.source[index + 2] === '0' || this.source[index + 2] === '1';
				if (isValid) {
					isHex = second === 'x' || second === 'X';
					index += 2;
					isStartOfBlock = true;
				} else {
					index++;
				}
			} else {
				index++;
			}
			const isNumberCharacter = (at: number) => (isHex ? isHexDigit(this.code(at)) : isDigit(this.code(at)));
			while (isNumberCharacter(index) || this.isNumberSeparator(isStartOfBlock, isHex, index)) {
				index++;
				isStartOfBlock = false;
			}
			if (this.source[index] === '.') {
				isStartOfBlock = true;
				index++;
				while (isNumberCharacter(index) || this.isNumberSeparator(isStartOfBlock, isHex, index)) {
					index++;
					isStartOfBlock = false;
				}
			}
			const exponent = this.source[index];
			if (
				index + 1 < this.source.length
				&& (isHex ? exponent === 'p' || exponent === 'P' : exponent === 'e' || exponent === 'E')
			) {
				index = this.exponentEnd(index + 1);
			}
		}
		if (isWordCharacter(this.code(index))) {
			index++;
			while (isWordCharacter(this.code(index))) index++;
			const text = this.source.slice(start, index);
			if (/^[A-Za-z0-9_$]*$/.test(text)) {
				this.pushWord(index);
				return;
			}
			this.invalid(`The number "${text}" is not valid.`, index);
			return;
		}
		this.pushSignificant('NUMBER', index, 'number', 'number');
	}

	/** The end of the digits of a fraction that starts at `index`, with an exponent. */
	fractionEnd(index: number, isStartOfBlock: boolean): number {
		while (isDigit(this.code(index)) || this.isNumberSeparator(isStartOfBlock, false, index)) {
			index++;
			isStartOfBlock = false;
		}
		const exponent = this.source[index];
		if (index + 1 < this.source.length && (exponent === 'e' || exponent === 'E')) index = this.exponentEnd(index + 1);
		return index;
	}

	/** The end of an exponent whose digits start at `index`, after an optional sign. The exponent is always decimal. */
	exponentEnd(index: number): number {
		if (index + 1 < this.source.length && (this.source[index] === '-' || this.source[index] === '+')) index++;
		let isStartOfBlock = true;
		while (isDigit(this.code(index)) || this.isNumberSeparator(isStartOfBlock, false, index)) {
			index++;
			isStartOfBlock = false;
		}
		return index;
	}

	/** `isNumberSeparator`: `_` between two digits, as in `1_000`. */
	isNumberSeparator(isStartOfBlock: boolean, isHex: boolean, index: number): boolean {
		if (this.source[index] !== '_' || isStartOfBlock) return false;
		if (index + 1 === this.source.length) return false;
		return isHex ? isHexDigit(this.code(index + 1)) : isDigit(this.code(index + 1));
	}
}

/** `isWhitespaceASCII` of ReadHelpers. */
function isAsciiWhiteSpace(char: string | undefined): boolean {
	return char === ' ' || char === '\t' || char === '\n' || char === '\r' || char === '\f' || char === '\v';
}

/** `skipWhitespaceAndSQLComments` of ReadHelpers.cpp. */
function skipWhiteSpaceAndComments(text: string, start: number): number {
	let position = start;
	for (;;) {
		while (isAsciiWhiteSpace(text[position])) position++;
		if (text.startsWith('--', position)) {
			const newline = text.indexOf('\n', position);
			position = newline < 0 ? text.length : newline + 1;
		} else if (text.startsWith('/*', position)) {
			const close = text.indexOf('*/', position + 2);
			position = close < 0 ? text.length : close + 2;
		} else {
			return position;
		}
	}
}

/**
 * `ValuesBlockInputFormat::skipToNextRow` with a minimum chunk of one character and a balance of 0. Returns the offset
 * after the row, or -1 at the end.
 */
function skipValuesRow(text: string, start: number): number {
	let position = start;
	while (isAsciiWhiteSpace(text[position])) position++;
	if (position >= text.length || text[position] === ';') return -1;
	let isQuoted = false;
	let balance = 0;
	const chunkStart = position;
	while (position < text.length && (balance !== 0 || position - chunkStart < 1)) {
		const char = text[position++];
		if (char === '\\') position++;
		else if (char === "'") isQuoted = !isQuoted;
		else if (char === ')' && !isQuoted) balance--;
		else if (char === '(' && !isQuoted) balance++;
	}
	if (text[position] === ',') position++;
	return Math.min(position, text.length);
}

/** The end of the rows of VALUES that start at `start`, where clickhouse-client ends them: at a `;` between rows, or at the end. */
function valuesDataEnd(text: string, start: number): number {
	let position = text.startsWith('﻿', start) ? start + 1 : start;
	let end = position;
	for (;;) {
		position = skipWhiteSpaceAndComments(text, position);
		if (position >= text.length || text[position] === ';') break;
		const next = skipValuesRow(text, position);
		if (next < 0) break;
		position = next;
		end = next;
	}
	return Math.max(end, start);
}

/** The end of the data of a format other than Values: an empty line, or the end. */
function otherDataEnd(text: string, start: number): number {
	const blank = text.indexOf('\n\n', start);
	return blank < 0 ? text.length : blank;
}

/** Splits ClickHouse SQL into tokens, including white space and comments. The inline data of an INSERT is one token. */
export function tokenize(source: string, mode: LexicalMode): LexResult {
	return new Scanner(source, mode).run();
}
