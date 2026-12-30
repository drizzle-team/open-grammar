import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import { tokensOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { QualifiedName } from '../../../../../shared/ast/node.ts';
import type { CstElement, CstToken } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, createNodeOf, nodePartsOf, onlyToken } from '../cst.ts';
import type { StringLiteral } from '../types/expressions.ts';

/** The characters of the escapes of the manual page "String Literals". `\%` and `\_` keep their backslash. */
const escapes: Readonly<Record<string, string>> = {
	'0': '\0',
	"'": "'",
	'"': '"',
	b: '\b',
	n: '\n',
	r: '\r',
	t: '\t',
	Z: '\x1a',
	'\\': '\\',
	'%': '\\%',
	_: '\\_',
};

/**
 * The content of a quoted string or name from its opening quote: a doubled quote is one quote, and in a string a
 * backslash starts an escape unless NO_BACKSLASH_ESCAPES is on. A backslash before another character is dropped.
 */
export function unquote(text: string, hasEscapes: boolean): string {
	const quote = text[0];
	const body = text.slice(1, -1);
	if (!hasEscapes) return body.replaceAll(quote + quote, quote);
	let result = '';
	for (let index = 0; index < body.length; index++) {
		const character = body[index];
		if (character === '\\' && index + 1 < body.length) {
			const next = body[++index];
			result += escapes[next] ?? next;
		} else if (character === quote && body[index + 1] === quote) {
			result += quote;
			index++;
		} else {
			result += character;
		}
	}
	return result;
}

/** The value of a string token in quotes: STRING_LITERAL, or NATIONAL_STRING without its `N`. */
export function stringOf(ctx: BuildContext, token: CstToken): string {
	const text = textOf(ctx.source, token);
	return unquote(token.kind === 'NATIONAL_STRING' ? text.slice(1) : text, ctx.mode.hasBackslashEscapes);
}

/**
 * The name of an identifier token in the spelling of the source: a name in backticks, or in double quotes with ANSI_QUOTES,
 * loses its quotes, and a keyword keeps the case in which it is written.
 */
export function nameOfToken(ctx: BuildContext, token: CstToken): string {
	const text = textOf(ctx.source, token);
	const quote = text[0];
	return (quote === '`' || quote === '"') && text.length >= 2 ? unquote(text, false) : text;
}

/** The name of a rule of one token, such as `identifier`. */
export function nameOf(ctx: BuildContext, element: CstElement): string {
	return nameOfToken(ctx, onlyToken(element));
}

/** The parts of a dotted name: `qualified_name`, `column_ref` or the identifiers before `.*`. */
export function qualifiedNameOf(
	ctx: BuildContext,
	node: CstNodes['column_ref' | 'qualified_name' | 'target_el' | 'delete_target' | 'function_call' | 'simple_value'],
): QualifiedName {
	return nodePartsOf(node, 'identifier').map((part) => nameOf(ctx, part));
}

/** The names of `name_list` or `name_list_in_parentheses`. */
export function nameListOf(ctx: BuildContext, node: CstNodes['name_list_in_parentheses' | 'name_list']): string[] {
	const list = node.kind === 'name_list' ? node : nodePartsOf(node, 'name_list')[0];
	return list === undefined ? [] : nodePartsOf(list, 'identifier').map((part) => nameOf(ctx, part));
}

/** The name of a character set or a collation of `encoding_name`: a name, a string or BINARY in the spelling of the source. */
export function encodingNameOf(ctx: BuildContext, node: CstNodes['encoding_name']): string {
	const token = onlyToken(node);
	return token.kind === 'STRING_LITERAL' ? stringOf(ctx, token) : nameOfToken(ctx, token);
}

/** The character set of an introducer token, such as `utf8mb4` of `_utf8mb4`, in the spelling of the source. */
export function introducerOf(ctx: BuildContext, token: CstToken): string {
	return textOf(ctx.source, token).slice(1);
}

/** The national character set of `N'text'`, after the manual page "String Literals". */
export const nationalCharacterSet = 'utf8mb3';

/**
 * A `string_constant`: adjacent strings are one string. The rule nests once per string on the left, so the tokens are
 * read without recursion.
 */
export function buildStringConstant(ctx: BuildContext, node: CstNodes['string_constant']): StringLiteral {
	let characterSet: string | null = null;
	let value = '';
	for (const token of tokensOf(node)) {
		if (token.kind === 'CHARSET_INTRODUCER') characterSet = introducerOf(ctx, token);
		else if (token.kind === 'NATIONAL_STRING') {
			characterSet = nationalCharacterSet;
			value += stringOf(ctx, token);
		} else if (token.kind === 'STRING_LITERAL') value += stringOf(ctx, token);
		else throw unexpectedNode(node);
	}
	return createNodeOf(node, { kind: 'stringLiteral', value, characterSet });
}

/** A string token alone, such as the path of `->` or a string of a type, as a string literal without an introducer. */
export function buildStringToken(ctx: BuildContext, token: CstToken): StringLiteral {
	return createNodeOf(token, {
		kind: 'stringLiteral',
		value: stringOf(ctx, token),
		characterSet: token.kind === 'NATIONAL_STRING' ? nationalCharacterSet : null,
	});
}
