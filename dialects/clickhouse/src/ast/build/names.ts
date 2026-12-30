import type { QualifiedName } from '../../../../../shared/ast/node.ts';
import type { CstElement, CstToken } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	chainOf,
	createNodeOf,
	createNodeOfAt,
	findNode,
	isNodePart,
	nodePartsOf,
	onlyToken,
} from '../cst.ts';
import type { IntegerLiteral, NumericLiteral, StringLiteral } from '../types/expressions.ts';

const escapes: Readonly<Record<string, string>> = {
	b: '\b',
	f: '\f',
	n: '\n',
	r: '\r',
	t: '\t',
	'0': '\0',
	a: '\x07',
	v: '\v',
	'\\': '\\',
	"'": "'",
	'"': '"',
	'`': '`',
};

/** Adds the UTF-8 bytes of a text. A lone surrogate is U+FFFD. */
function pushUtf8(bytes: number[], text: string): void {
	for (const char of text) {
		let code = char.codePointAt(0) as number;
		if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd;
		if (code < 0x80) bytes.push(code);
		else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
		else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
		else {bytes.push(
				0xf0 | (code >> 18),
				0x80 | ((code >> 12) & 0x3f),
				0x80 | ((code >> 6) & 0x3f),
				0x80 | (code & 0x3f),
			);}
	}
}

/** The text of UTF-8 bytes by the decoder of the WHATWG Encoding standard: a wrong sequence is U+FFFD, and a BOM stays. */
function decodeUtf8(bytes: readonly number[]): string {
	let text = '';
	let code = 0;
	let needed = 0;
	let seen = 0;
	let lower = 0x80;
	let upper = 0xbf;
	for (let index = 0; index < bytes.length; index++) {
		const byte = bytes[index];
		if (needed === 0) {
			if (byte <= 0x7f) text += String.fromCharCode(byte);
			else if (byte >= 0xc2 && byte <= 0xdf) [needed, code] = [1, byte & 0x1f];
			else if (byte >= 0xe0 && byte <= 0xef) {
				[needed, code, lower, upper] = [2, byte & 0xf, byte === 0xe0 ? 0xa0 : 0x80, byte === 0xed ? 0x9f : 0xbf];
			} else if (byte >= 0xf0 && byte <= 0xf4) {
				[needed, code, lower, upper] = [3, byte & 0x7, byte === 0xf0 ? 0x90 : 0x80, byte === 0xf4 ? 0x8f : 0xbf];
			} else text += '\ufffd';
			continue;
		}
		if (byte < lower || byte > upper) {
			[code, needed, seen, lower, upper] = [0, 0, 0, 0x80, 0xbf];
			text += '\ufffd';
			index--;
			continue;
		}
		[lower, upper] = [0x80, 0xbf];
		code = (code << 6) | (byte & 0x3f);
		if (++seen === needed) {
			text += String.fromCodePoint(code);
			[code, needed, seen] = [0, 0, 0];
		}
	}
	return needed === 0 ? text : `${text}\ufffd`;
}

/**
 * The value of a text in quotes, as ClickHouse reads it: a backslash escapes the next character with the escapes of C and
 * `\xHH`, a backslash before another character stays, and a doubled quote stands for one quote. The text is bytes, so a
 * byte of `\xHH` that is no part of UTF-8 is the replacement character. The typographic quotes take no escapes.
 */
export function unquote(text: string): string {
	const quote = text[0];
	const body = text.slice(1, -1);
	if (quote === '‘' || quote === '“') return body;
	if (!body.includes('\\') && !body.includes(quote)) return body;
	const bytes: number[] = [];
	const pushText = (part: string) => pushUtf8(bytes, part);
	for (let index = 0; index < body.length; index++) {
		const char = body[index];
		if (char === '\\' && index + 1 < body.length) {
			const next = body[++index];
			if ((next === 'x' || next === 'X') && /^[0-9a-fA-F]{2}$/.test(body.slice(index + 1, index + 3))) {
				bytes.push(Number.parseInt(body.slice(index + 1, index + 3), 16));
				index += 2;
			} else if (Object.hasOwn(escapes, next)) {
				pushText(escapes[next]);
			} else {
				pushText(`\\${next}`);
			}
		} else if (char === quote && body[index + 1] === quote) {
			pushText(quote);
			index++;
		} else {
			const code = body.codePointAt(index) as number;
			if (code > 0xffff) index++;
			pushText(String.fromCodePoint(code));
		}
	}
	return decodeUtf8(bytes);
}

/** The bytes of `x'..'` or `b'..'` as text, each byte one character, as ClickHouse makes a String of them. */
function binaryStringValue(text: string): string {
	const digits = text.slice(2, -1);
	const isHex = text[0] === 'x' || text[0] === 'X';
	const bits = isHex ? 4 : 1;
	const perByte = 8 / bits;
	let result = '';
	const padded = digits.padStart(Math.ceil(digits.length / perByte) * perByte, '0');
	for (let index = 0; index < padded.length; index += perByte) {
		result += String.fromCharCode(Number.parseInt(padded.slice(index, index + perByte), isHex ? 16 : 2));
	}
	return result;
}

/** The value of a STRING or HEREDOC token. */
export function stringOfToken(ctx: BuildContext, token: CstToken): string {
	const text = ctx.source.slice(token.start, token.end);
	if (token.kind === 'HEREDOC') {
		const tagEnd = text.indexOf('$', 1);
		return text.slice(tagEnd + 1, text.length - tagEnd - 1);
	}
	if (/^[xXbB]'/.test(text)) return binaryStringValue(text);
	return unquote(text);
}

export function buildStringToken(ctx: BuildContext, token: CstToken): StringLiteral {
	return createNodeOf(token, { kind: 'stringLiteral', value: stringOfToken(ctx, token) });
}

/** The value of the one string token of a node, such as `string_constant`. */
export function stringOf(ctx: BuildContext, element: CstElement): string {
	return stringOfToken(ctx, onlyToken(element));
}

/** The digits of a number without the separators `_`. */
function digitsOf(text: string): string {
	return text.replaceAll('_', '');
}

/**
 * A number: an integer that JavaScript holds exactly is an `integerLiteral`, also in hexadecimal and binary, and any
 * other number a `numericLiteral` with its digits, an integer in decimal. A minus before it folds into it.
 */
export function buildNumber(
	ctx: BuildContext,
	token: CstToken,
	isNegative: boolean,
	start = token.start,
): IntegerLiteral | NumericLiteral {
	const text = digitsOf(ctx.source.slice(token.start, token.end));
	const isInteger = /^(0[xX][0-9a-fA-F]+|0[bB][01]+|\d+)$/.test(text);
	if (isInteger) {
		const value = (isNegative ? -1n : 1n) * BigInt(text);
		if (value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) {
			return createNodeOfAt(token, start, token.end, { kind: 'integerLiteral', value: Number(value) });
		}
		return createNodeOfAt(token, start, token.end, { kind: 'numericLiteral', value: value.toString() });
	}
	return createNodeOfAt(token, start, token.end, { kind: 'numericLiteral', value: `${isNegative ? '-' : ''}${text}` });
}

/** The value of a name token: a word keeps its spelling, and a name in quotes loses its quotes. */
export function nameOfToken(ctx: BuildContext, token: CstToken): string {
	const text = ctx.source.slice(token.start, token.end);
	return token.kind === 'QUOTED_IDENT' ? unquote(text) : text;
}

/** The value of a `name`, `bare_alias` or another rule of one name token. */
export function nameOf(ctx: BuildContext, element: CstElement): string {
	return nameOfToken(ctx, onlyToken(element));
}

/**
 * A `name_or_parameter`: a name, or a query parameter of the type Identifier, which keeps its text without spaces, such as
 * `{db:Identifier}`, because the server puts the name in its place.
 */
export function nameOrParameterOf(ctx: BuildContext, node: CstNodes['name_or_parameter']): string {
	const child = node.children[0];
	if (isNodePart(child, 'query_parameter')) return ctx.source.slice(child.start, child.end).replace(/\s+/g, '');
	if (child.type === 'node' && child.kind === 'name') return nameOf(ctx, child);
	return nameOf(ctx, node);
}

/** A `qualified_name`: `name` or `database.name`. */
export function qualifiedNameOf(ctx: BuildContext, node: CstNodes['qualified_name']): QualifiedName {
	return nodePartsOf(node, 'name_or_parameter').map((part) => nameOrParameterOf(ctx, part));
}

/** A `column_name` or a `dotted_path`, a name with dots for the columns of a Nested column, as one string with the dots. */
export function columnNameOf(ctx: BuildContext, node: CstNodes['column_name' | 'dotted_path']): string {
	return chainOf(node)
		.filter((child) => child.type === 'node')
		.map((child) => nameOf(ctx, child))
		.join('.');
}

/** The name list of a `name_list`. */
export function nameListOf(ctx: BuildContext, node: CstNodes['name_list'] | null): string[] {
	if (node === null) return [];
	return nodePartsOf(node, 'name').map((part) => nameOf(ctx, part));
}

/** The cluster of `ON CLUSTER name`, also a string, or null. */
export function clusterOf(
	ctx: BuildContext,
	node:
		| CstNodes[
			| 'create_table_statement'
			| 'drop_tail'
			| 'alter_table_statement'
			| 'create_view_statement'
			| 'rename_statement'
			| 'optimize_statement'
			| 'create_dictionary_statement'
			| 'create_database_statement'
			| 'delete_statement'
			| 'kill_statement'
			| 'create_function_statement'
			| 'update_statement'
			| 'undrop_statement'
		]
		| null,
): string | null {
	if (node === null) return null;
	const cluster = findNode(node, 'on_cluster');
	if (cluster === null) return null;
	const value = cluster.children[2];
	return value.type === 'token' ? stringOfToken(ctx, value) : nameOf(ctx, value);
}

/** The upper case words of the tokens, with one space between them. */
export function upperWordsOf(ctx: BuildContext, tokens: readonly CstToken[]): string {
	return tokens.map((token) => ctx.source.slice(token.start, token.end).toUpperCase()).join(' ');
}
