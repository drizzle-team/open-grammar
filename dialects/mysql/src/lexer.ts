import type { LexResult, LexToken, ParseError, TokenClass } from '../../../shared/parser/types.ts';
import { characterSets, functionKeywords, keywords, keywordSynonyms, spacedFunctionKeywords } from './keywords.ts';

/** The flags of sql_mode that change how the text is read. */
export interface LexicalMode {
	readonly hasAnsiQuotes: boolean;
	/** False with NO_BACKSLASH_ESCAPES, which makes a backslash in a string a plain character. */
	readonly hasBackslashEscapes: boolean;
	readonly hasPipesAsConcat: boolean;
	readonly hasHighNotPrecedence: boolean;
	readonly hasIgnoreSpace: boolean;
	/** REAL_AS_FLOAT, which changes no token, but makes the type REAL a FLOAT. */
	readonly hasRealAsFloat: boolean;
	/** The server version as a number in the form of a version comment: 8.4.13 is 80413. */
	readonly version: number;
	readonly lexicon: Lexicon;
}

/** The start of a version comment, as `versionComment` of a lexicon reads it. */
export interface VersionComment {
	/** The length of the start, such as 8 for `/*!80000`. */
	readonly length: number;
	/** True when the version reads the content as SQL. */
	readonly isRead: boolean;
}

/** The words of the servers of a dialect and how they read version comments. */
export interface Lexicon {
	readonly keywords: ReadonlySet<string>;
	/** The functions that are keywords only directly before `(`, and everywhere with IGNORE_SPACE. */
	readonly functionKeywords: ReadonlySet<string>;
	/** The functions that are keywords before `(` also after white space. */
	readonly spacedFunctionKeywords: ReadonlySet<string>;
	/** The words that the servers read as another keyword. */
	readonly keywordSynonyms: ReadonlyMap<string, string>;
	/** The character sets. `_name` before a string is an introducer only for these. */
	readonly characterSets: ReadonlySet<string>;
	/** The first version that reads `$$ ... $$` as a string. Before it, `$` is a character of a name. */
	readonly dollarQuotesSince: number;
	/** The operators and punctuation marks. A longer text comes before its prefixes. */
	readonly operators: readonly Operator[];
	/** The version comment that starts at `position`, at a `/*`, for the version, or null for another comment. */
	versionComment(source: string, position: number, version: number): VersionComment | null;
}

/** The modes that a combination mode turns on, from the manual page "Server SQL Modes". */
const combinationModes: Readonly<Record<string, readonly string[]>> = {
	ANSI: ['REAL_AS_FLOAT', 'PIPES_AS_CONCAT', 'ANSI_QUOTES', 'IGNORE_SPACE', 'ONLY_FULL_GROUP_BY'],
};

/** Reads a sql_mode text, such as `ANSI_QUOTES,PIPES_AS_CONCAT`, and a version such as `8.4.13`. */
export function lexicalModeOf(sqlMode: string, version: string, lexicon: Lexicon = mysqlLexicon): LexicalMode {
	const flags = new Set<string>();
	for (const item of sqlMode.split(',')) {
		const flag = item.trim().toUpperCase();
		if (flag === '') continue;
		flags.add(flag);
		for (const implied of combinationModes[flag] ?? []) flags.add(implied);
	}
	const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
	if (match === null) {
		throw new Error(`The version "${version}" is not in the form major.minor.release, such as 8.4.13.`);
	}
	return {
		hasAnsiQuotes: flags.has('ANSI_QUOTES'),
		hasBackslashEscapes: !flags.has('NO_BACKSLASH_ESCAPES'),
		hasPipesAsConcat: flags.has('PIPES_AS_CONCAT'),
		hasHighNotPrecedence: flags.has('HIGH_NOT_PRECEDENCE'),
		hasIgnoreSpace: flags.has('IGNORE_SPACE'),
		hasRealAsFloat: flags.has('REAL_AS_FLOAT'),
		version: Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]),
		lexicon,
	};
}

/** The first version that reads a version comment with six digits. */
const sixDigitVersionCommentsSince = 80400;

/**
 * `/*!` and five digits, or six digits before white space from 8.4 on. With fewer than five digits, the digits are SQL.
 * The content is SQL for the versions from the one of the digits on.
 */
function mysqlVersionComment(source: string, position: number, version: number): VersionComment | null {
	if (source[position + 2] !== '!') return null;
	let digits = 0;
	while (isDigit(source.charCodeAt(position + 3 + digits))) digits++;
	let length = 0;
	if (
		digits >= 6 && version >= sixDigitVersionCommentsSince
		&& (isWhiteSpace(source.charCodeAt(position + 9)) || source.startsWith('*/', position + 9))
	) length = 6;
	else if (digits >= 5) length = 5;
	const commentVersion = length === 0 ? 0 : Number(source.slice(position + 3, position + 3 + length));
	return { length: 3 + length, isRead: commentVersion <= version };
}

/** The keywords after which `/*+` starts an optimizer hint. */
const hintKeywords = new Set(['SELECT', 'INSERT', 'REPLACE', 'UPDATE', 'DELETE']);

function isDigit(code: number): boolean {
	return code >= 48 && code <= 57;
}

function isHexDigit(code: number): boolean {
	return isDigit(code) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102);
}

/** A character of an unquoted identifier: a letter, a digit, `$`, `_`, or a character from U+0080 to U+FFFF. */
function isIdentifierCharacter(code: number): boolean {
	return (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || isDigit(code) || code === 36 || code === 95
		|| code >= 128;
}

function isWhiteSpace(code: number): boolean {
	return code === 32 || (code >= 9 && code <= 13);
}

/** The second dash of `--` starts a comment only before white space, a control character or the end. */
function startsDashComment(code: number): boolean {
	return Number.isNaN(code) || code <= 32;
}

/** An operator or a punctuation mark: its text, its token kind and its class. */
export type Operator = readonly [string, string, TokenClass];

const operators: readonly Operator[] = [
	['<=>', 'NULL_SAFE_EQUAL', 'operator'],
	['->>', 'JSON_UNQUOTE_OPERATOR', 'operator'],
	['<=', 'LESS_OR_EQUAL', 'operator'],
	['>=', 'GREATER_OR_EQUAL', 'operator'],
	['<>', 'NOT_EQUAL', 'operator'],
	['!=', 'NOT_EQUAL', 'operator'],
	['<<', 'SHIFT_LEFT', 'operator'],
	['>>', 'SHIFT_RIGHT', 'operator'],
	[':=', 'ASSIGN', 'operator'],
	['&&', 'AND_OPERATOR', 'operator'],
	['->', 'JSON_EXTRACT_OPERATOR', 'operator'],
	['@@', 'AT_AT', 'parameter'],
	['!', 'NOT_OPERATOR', 'operator'],
	['&', 'AMPERSAND', 'operator'],
	['|', 'VERTICAL_BAR', 'operator'],
	['~', 'TILDE', 'operator'],
	['{', 'LEFT_BRACE', 'punctuation'],
	['}', 'RIGHT_BRACE', 'punctuation'],
	['?', 'PARAM_MARKER', 'parameter'],
	['=', '=', 'operator'],
	['<', '<', 'operator'],
	['>', '>', 'operator'],
	['+', '+', 'operator'],
	['-', '-', 'operator'],
	['*', '*', 'operator'],
	['/', '/', 'operator'],
	['%', '%', 'operator'],
	['^', '^', 'operator'],
	['(', '(', 'punctuation'],
	[')', ')', 'punctuation'],
	[',', ',', 'punctuation'],
	['.', '.', 'punctuation'],
	[';', ';', 'punctuation'],
	[':', ':', 'punctuation'],
];

export const mysqlLexicon: Lexicon = {
	keywords,
	functionKeywords,
	spacedFunctionKeywords,
	keywordSynonyms,
	characterSets,
	// The first supported version that reads `$$ ... $$` as the body of a JavaScript program.
	dollarQuotesSince: 80400,
	operators,
	versionComment: mysqlVersionComment,
};

class Scanner {
	readonly source: string;
	readonly mode: LexicalMode;
	readonly tokens: LexToken[] = [];
	readonly errors: ParseError[] = [];
	position = 0;
	delimiter = ';';
	isInVersionComment = false;
	/** The last token that is no trivia, or null at the start of a statement. */
	previous: LexToken | null = null;
	/** True when an optimizer hint may follow, directly after SELECT, INSERT, REPLACE, UPDATE or DELETE. */
	canStartHint = false;

	constructor(source: string, mode: LexicalMode) {
		this.source = source;
		this.mode = mode;
	}

	/** The start of the next client delimiter, before which a word, a number or a variable ends. */
	nextDelimiter = Infinity;

	code(index: number): number {
		return index < this.source.length && index < this.nextDelimiter ? this.source.charCodeAt(index) : Number.NaN;
	}

	push(kind: string, end: number, tokenClass: TokenClass): void {
		const token: LexToken = { kind, start: this.position, end, tokenClass, isTrivia: false };
		this.tokens.push(token);
		this.canStartHint = tokenClass === 'keyword' && hintKeywords.has(kind);
		this.previous = kind === ';' || kind === 'CLIENT_DELIMITER' ? null : token;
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
		this.errors.push({ kind: 'lexical', message, code: '42000', start, end, statement: 0 });
	}

	run(): LexResult {
		while (this.position < this.source.length) this.scan();
		if (this.isInVersionComment) {
			this.error('The version comment has no closing */.', this.source.length, this.source.length);
		}
		return { tokens: this.tokens, errors: this.errors };
	}

	scan(): void {
		const { source, position } = this;
		if (this.delimiter !== ';' && this.nextDelimiter < position) this.nextDelimiter = Infinity;
		if (this.delimiter !== ';' && this.nextDelimiter === Infinity) {
			const next = source.indexOf(this.delimiter, position);
			this.nextDelimiter = next < 0 ? source.length : next;
		}
		const code = this.code(position);
		if (this.previous === null && !this.isInVersionComment && this.isAtLineStart() && this.scanDelimiterCommand()) {
			return;
		}
		if (this.delimiter !== ';' && !this.isInVersionComment && source.startsWith(this.delimiter, position)) {
			this.push('CLIENT_DELIMITER', position + this.delimiter.length, 'punctuation');
			return;
		}
		if (isWhiteSpace(code)) {
			let end = position + 1;
			while (isWhiteSpace(this.code(end))) end++;
			this.pushTrivia('whitespace', end);
			return;
		}
		if (this.isInVersionComment && source.startsWith('*/', position)) {
			this.isInVersionComment = false;
			this.pushTrivia('block_comment', position + 2);
			return;
		}
		if (code === 35 || (source.startsWith('--', position) && startsDashComment(this.code(position + 2)))) {
			const newline = source.indexOf('\n', position);
			let end = newline < 0 ? source.length : newline;
			if (this.isInVersionComment) {
				const close = source.indexOf('*/', position);
				if (close >= 0 && close < end) end = close;
			}
			this.pushTrivia('line_comment', end);
			return;
		}
		if (source.startsWith('/*', position)) {
			this.scanComment();
			return;
		}
		if (code === 39 || (code === 34 && !this.mode.hasAnsiQuotes)) {
			this.scanQuoted(position, position, 'STRING_LITERAL', 'string');
			return;
		}
		if (code === 34 || code === 96) {
			this.scanQuoted(position, position, 'IDENT', 'quoted_identifier');
			return;
		}
		if (
			isIdentifierCharacter(code) && this.previous !== null
			&& (this.previous.kind === '.' || this.previous.kind === 'AT_AT') && this.previous.end === position
		) {
			let end = position + 1;
			while (isIdentifierCharacter(this.code(end))) end++;
			this.push('IDENT', end, 'identifier');
			return;
		}
		if (code === 46 && this.previous !== null && this.previous.end === position && this.endsName(this.previous)) {
			this.push('.', position + 1, 'punctuation');
			return;
		}
		if (isDigit(code) || (code === 46 && isDigit(this.code(position + 1)))) {
			this.scanNumber();
			return;
		}
		if (code === 64) {
			this.scanVariable();
			return;
		}
		if (code === 36 && this.mode.version >= this.mode.lexicon.dollarQuotesSince && this.scanDollarQuoted()) return;
		if (isIdentifierCharacter(code)) {
			this.scanWord();
			return;
		}
		if (source.startsWith('||', position)) {
			this.push(this.mode.hasPipesAsConcat ? 'CONCAT_OPERATOR' : 'OR_OPERATOR', position + 2, 'operator');
			return;
		}
		for (const [text, kind, tokenClass] of this.mode.lexicon.operators) {
			if (source.startsWith(text, position)) {
				this.push(kind, position + text.length, tokenClass);
				return;
			}
		}
		const end = position + (code >= 0xd800 && code <= 0xdbff ? 2 : 1);
		this.error(`The character "${source.slice(position, end)}" cannot start a token.`, position, end);
		this.push('invalid', end, 'invalid');
	}

	isAtLineStart(): boolean {
		let index = this.position - 1;
		while (index >= 0 && (this.source[index] === ' ' || this.source[index] === '\t')) index--;
		return index < 0 || this.source[index] === '\n' || this.source[index] === '\r';
	}

	/**
	 * A line `DELIMITER text` of the mysql client between statements sets the text that ends a statement. The client
	 * reads it and never sends it, so it is trivia.
	 */
	scanDelimiterCommand(): boolean {
		const { source, position } = this;
		if (source.slice(position, position + 9).toUpperCase() !== 'DELIMITER' || !isWhiteSpace(this.code(position + 9))) {
			return false;
		}
		const newline = source.indexOf('\n', position);
		const end = newline < 0 ? source.length : newline;
		const argument = /^\S+/.exec(source.slice(position + 9, end).trimStart());
		if (argument === null) return false;
		this.delimiter = argument[0];
		this.nextDelimiter = Infinity;
		this.pushTrivia('line_comment', end);
		return true;
	}

	/** `$tag$ ... $tag$`, where the tag is made of name characters and can be empty. The tags compare with their case. */
	scanDollarQuoted(): boolean {
		const { source, position } = this;
		let end = position + 1;
		while (this.code(end) !== 36 && isIdentifierCharacter(this.code(end))) end++;
		if (this.code(end) !== 36) return false;
		const tag = source.slice(position, end + 1);
		const close = source.indexOf(tag, end + 1);
		if (close < 0) {
			this.error('The dollar-quoted text has no closing tag.', position, source.length);
			this.push('invalid', source.length, 'invalid');
			return true;
		}
		this.push('DOLLAR_QUOTED_STRING', close + tag.length, 'string');
		return true;
	}

	/** True for a token after which `.` qualifies a name. */
	endsName(token: LexToken): boolean {
		return token.kind === 'IDENT' || token.tokenClass === 'keyword';
	}

	scanComment(): void {
		const { source, position } = this;
		const versionComment = this.isInVersionComment
			? null
			: this.mode.lexicon.versionComment(source, position, this.mode.version);
		if (versionComment !== null) {
			if (versionComment.isRead) {
				this.isInVersionComment = true;
				this.pushTrivia('block_comment', position + versionComment.length);
			} else {
				this.skipVersionComment();
			}
			return;
		}
		const close = source.indexOf('*/', position + 2);
		if (source[position + 2] === '+' && this.canStartHint) {
			if (close < 0) {
				this.error('The optimizer hint has no closing */.', position, source.length);
				this.push('invalid', source.length, 'invalid');
				return;
			}
			const hintKeyword = this.previous;
			this.push('HINT', close + 2, 'comment');
			this.previous = hintKeyword;
			return;
		}
		if (close < 0) {
			this.error('The comment has no closing */.', position, source.length);
			this.pushTrivia('block_comment', source.length);
			return;
		}
		this.pushTrivia('block_comment', close + 2);
	}

	/** A version comment for a later version is a comment. A comment inside it does not end it. */
	skipVersionComment(): void {
		const { source } = this;
		let depth = 0;
		for (let index = this.position; index < source.length - 1; index++) {
			if (source.startsWith('/*', index)) {
				depth++;
				index++;
			} else if (source.startsWith('*/', index)) {
				index++;
				if (--depth === 0) {
					this.pushTrivia('block_comment', index + 1);
					return;
				}
			}
		}
		this.error('The comment has no closing */.', this.position, source.length);
		this.pushTrivia('block_comment', source.length);
	}

	/** A string or a quoted identifier from `quoteStart`. The token starts at `start`, before a prefix such as `N`. */
	scanQuoted(start: number, quoteStart: number, kind: string, tokenClass: TokenClass): void {
		const { source } = this;
		const quote = source[quoteStart];
		// A backslash escapes in a string only. With ANSI_QUOTES, `"` quotes a name, also in a user variable and an account.
		const hasEscapes = (quote === "'" || (quote === '"' && !this.mode.hasAnsiQuotes)) && this.mode.hasBackslashEscapes;
		let index = quoteStart + 1;
		for (;;) {
			if (index >= source.length) {
				this.position = start;
				this.error(
					tokenClass === 'string' ? 'The string has no closing quote.' : 'The quoted identifier has no closing quote.',
					start,
					source.length,
				);
				this.push('invalid', source.length, 'invalid');
				return;
			}
			const character = source[index];
			if (hasEscapes && character === '\\') {
				index += 2;
				continue;
			}
			if (character === quote) {
				if (source[index + 1] === quote) {
					index += 2;
					continue;
				}
				break;
			}
			index++;
		}
		this.position = start;
		this.push(kind, index + 1, tokenClass);
	}

	scanNumber(): void {
		const { position } = this;
		let index = position;
		while (isDigit(this.code(index))) index++;
		if (index === position + 1 && this.code(position) === 48 && (this.code(index) === 120 || this.code(index) === 98)) {
			const isHex = this.code(index) === 120;
			let end = index + 1;
			while (isHex ? isHexDigit(this.code(end)) : this.code(end) === 48 || this.code(end) === 49) end++;
			if (end > index + 1 && !isIdentifierCharacter(this.code(end))) {
				this.push(isHex ? 'HEX_NUMBER' : 'BIN_NUMBER', end, 'number');
				return;
			}
		}
		if (this.code(index) === 46) {
			index++;
			while (isDigit(this.code(index))) index++;
			const exponent = this.exponentEnd(index, true);
			if (exponent < 0) {
				this.error('The number has no digits after its exponent.', position, index + 1);
				this.push('invalid', index + 1, 'invalid');
				return;
			}
			this.push(exponent > index ? 'FLOAT_NUMBER' : 'DECIMAL_NUMBER', exponent > index ? exponent : index, 'number');
			return;
		}
		const exponent = this.exponentEnd(index, false);
		if (exponent > index && !isIdentifierCharacter(this.code(exponent))) {
			this.push('FLOAT_NUMBER', exponent, 'number');
			return;
		}
		if (isIdentifierCharacter(this.code(index))) {
			this.scanWord();
			return;
		}
		this.push('NUM', index, 'number');
	}

	/** The end of an exponent at `index`, or `index` if there is none. After a decimal point, `e` without digits gives -1. */
	exponentEnd(index: number, hasPoint: boolean): number {
		const code = this.code(index);
		if (code !== 101 && code !== 69) return index;
		let end = index + 1;
		if (this.code(end) === 43 || this.code(end) === 45) end++;
		if (!isDigit(this.code(end))) return hasPoint ? -1 : index;
		while (isDigit(this.code(end))) end++;
		return end;
	}

	scanVariable(): void {
		const { position } = this;
		if (this.code(position + 1) === 64) {
			this.push('AT_AT', position + 2, 'parameter');
			return;
		}
		const next = this.code(position + 1);
		if (next === 39 || next === 34 || next === 96) {
			this.scanQuoted(position, position + 1, 'USER_VARIABLE', 'parameter');
			return;
		}
		let end = position + 1;
		while (isIdentifierCharacter(this.code(end)) || this.code(end) === 46) end++;
		this.push(end > position + 1 ? 'USER_VARIABLE' : 'AT_SIGN', end, 'parameter');
	}

	scanWord(): void {
		const { source, position } = this;
		let end = position;
		while (isIdentifierCharacter(this.code(end))) end++;
		const next = this.code(end);
		const word = source.slice(position, end);
		if (next === 39 && end === position + 1) {
			const letter = word.toUpperCase();
			if (letter === 'N') {
				this.scanQuoted(position, end, 'NATIONAL_STRING', 'string');
				return;
			}
			if (letter === 'X' || letter === 'B') {
				this.scanBitOrHexString(letter === 'X');
				return;
			}
		}
		const { characterSets, keywordSynonyms, keywords, functionKeywords, spacedFunctionKeywords } = this.mode.lexicon;
		if (word.startsWith('_') && characterSets.has(word.slice(1).toLowerCase())) {
			this.push('CHARSET_INTRODUCER', end, 'keyword');
			return;
		}
		if (next === 46 && isIdentifierCharacter(this.code(end + 1))) {
			this.push('IDENT', end, 'identifier');
			return;
		}
		const upper = word.toUpperCase();
		const synonym = keywordSynonyms.get(upper);
		if (synonym !== undefined) {
			this.push(synonym, end, 'keyword');
			return;
		}
		if (upper === 'NOT' && this.mode.hasHighNotPrecedence) {
			this.push('NOT_HIGH_PRECEDENCE', end, 'keyword');
			return;
		}
		if (keywords.has(upper)) {
			this.push(upper, end, 'keyword');
			return;
		}
		if (
			(functionKeywords.has(upper) && (next === 40 || this.mode.hasIgnoreSpace))
			|| (spacedFunctionKeywords.has(upper) && this.nextCode(end) === 40)
		) {
			this.push(upper, end, 'keyword');
			return;
		}
		this.push('IDENT', end, 'identifier');
	}

	/** The next character after white space from `index`. */
	nextCode(index: number): number {
		while (isWhiteSpace(this.code(index))) index++;
		return this.code(index);
	}

	scanBitOrHexString(isHex: boolean): void {
		const { source, position } = this;
		const close = source.indexOf("'", position + 2);
		if (close < 0) {
			this.error('The string has no closing quote.', position, source.length);
			this.push('invalid', source.length, 'invalid');
			return;
		}
		const digits = source.slice(position + 2, close);
		const isValid = isHex ? /^[0-9a-fA-F]*$/.test(digits) && digits.length % 2 === 0 : /^[01]*$/.test(digits);
		if (!isValid) {
			this.error(
				isHex
					? 'A hexadecimal string needs an even number of hexadecimal digits.'
					: 'A bit string can hold only 0 and 1.',
				position,
				close + 1,
			);
			this.push('invalid', close + 1, 'invalid');
			return;
		}
		this.push(isHex ? 'HEX_NUMBER' : 'BIN_NUMBER', close + 1, 'number');
	}
}

/** Splits MySQL SQL into tokens, including white space and comments, as the server and the mysql client read it. */
export function tokenize(source: string, mode: LexicalMode): LexResult {
	return new Scanner(source, mode).run();
}

export const predicateKeywords: ReadonlySet<string> = new Set(['IN', 'BETWEEN', 'LIKE', 'REGEXP', 'RLIKE', 'MEMBER']);
