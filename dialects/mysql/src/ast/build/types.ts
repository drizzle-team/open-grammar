import type { CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { tokensOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { createNodeOf, findNode, nodePartsOf, partsOf, tokenPartsOf, type BuildContext } from '../cst.ts';
import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import type { BitValueLiteral, HexadecimalLiteral, StringLiteral, TypeName } from '../types/expressions.ts';
import { buildStringConstant, buildStringToken, encodingNameOf, nationalCharacterSet } from './names.ts';
import { buildBinaryValue } from './expressions.ts';

/**
 * The MySQL type of each spelling, after the manual pages "Numeric Data Type Syntax", "String Data Type Syntax" and
 * "Using Data Types from Other Database Engines". A spelling that is not here is its own name in lower case.
 */
const typeNames: Readonly<Record<string, string>> = {
	INTEGER: 'int',
	INT1: 'tinyint',
	INT2: 'smallint',
	INT3: 'mediumint',
	INT4: 'int',
	INT8: 'bigint',
	MIDDLEINT: 'mediumint',
	FLOAT4: 'float',
	FLOAT8: 'double',
	'DOUBLE PRECISION': 'double',
	DEC: 'decimal',
	NUMERIC: 'decimal',
	FIXED: 'decimal',
	BOOL: 'tinyint',
	BOOLEAN: 'tinyint',
	CHARACTER: 'char',
	NCHAR: 'char',
	'NATIONAL CHAR': 'char',
	'NATIONAL CHARACTER': 'char',
	VARCHARACTER: 'varchar',
	'CHAR VARYING': 'varchar',
	'CHARACTER VARYING': 'varchar',
	NVARCHAR: 'varchar',
	'NATIONAL VARCHAR': 'varchar',
	'NATIONAL VARCHARACTER': 'varchar',
	'NATIONAL CHAR VARYING': 'varchar',
	'NATIONAL CHARACTER VARYING': 'varchar',
	'NCHAR VARCHAR': 'varchar',
	'NCHAR VARCHARACTER': 'varchar',
	'NCHAR VARYING': 'varchar',
	'LONG VARBINARY': 'mediumblob',
	LONG: 'mediumtext',
	'LONG VARCHAR': 'mediumtext',
	'LONG VARCHARACTER': 'mediumtext',
	'LONG CHAR VARYING': 'mediumtext',
	'LONG CHARACTER VARYING': 'mediumtext',
};

/** The spellings of the NATIONAL types, which have the character set utf8mb3. */
const nationalWords: ReadonlySet<string> = new Set(['NCHAR', 'NVARCHAR', 'NATIONAL']);

/** The number of `type_size`, `type_length` or `fractional_seconds_precision`: `(n)`. A length can have a decimal point. */
export function buildTypeLength(ctx: BuildContext, node: CstNode): number {
	const number = tokenPartsOf(node).find((token) => token.kind === 'NUM' || token.kind === 'DECIMAL_NUMBER');
	if (number === undefined) throw unexpectedNode(node);
	return Number(textOf(ctx.source, number));
}

/** The two numbers of `(m, d)`, or the one number of `(m)`. */
function sizeOf(ctx: BuildContext, node: CstNode): { readonly length: number; readonly scale: number | null } {
	const numbers = tokensOf(node).filter((token) => token.kind === 'NUM' || token.kind === 'DECIMAL_NUMBER');
	return { length: Number(textOf(ctx.source, numbers[0])), scale: numbers[1] === undefined ? null : Number(textOf(ctx.source, numbers[1])) };
}

interface Attributes {
	characterSet: string | null;
	isBinary: boolean;
	isByte: boolean;
}

/** `charset_option`: a character set with BINARY before or after it, or BYTE. ASCII is latin1 and UNICODE is ucs2. */
function readCharsetOption(ctx: BuildContext, node: CstNode | null, into: Attributes): void {
	if (node === null) return;
	for (const part of partsOf(node)) {
		if (part.type === 'token') {
			if (part.kind === 'BINARY') into.isBinary = true;
			else if (part.kind === 'BYTE') into.isByte = true;
			continue;
		}
		const encoding = findNode(part, 'encoding_name');
		const word = tokenPartsOf(part)[0]?.kind;
		into.characterSet = encoding !== null ? encodingNameOf(ctx, encoding) : word === 'ASCII' ? 'latin1' : word === 'UNICODE' ? 'ucs2' : into.characterSet;
	}
}

/** The words of a type name before its sizes and attributes, in upper case, also from `varchar_keyword` and its relatives. */
function typeWordsOf(node: CstNode): string[] {
	const words: string[] = [];
	for (const part of partsOf(node)) {
		if (part.type === 'token') {
			if (part.tokenClass !== 'keyword') break;
			words.push(part.kind);
		} else if (part.kind === 'varchar_keyword' || part.kind === 'national_varchar_keyword') {
			words.push(...tokensOf(part).map((token) => token.kind));
		} else {
			break;
		}
	}
	return words;
}

function typeNameOf(ctx: BuildContext, words: readonly string[]): string {
	const spelling = words.join(' ');
	// The manual: REAL is DOUBLE, or FLOAT with the REAL_AS_FLOAT SQL mode.
	if (spelling === 'REAL') return ctx.mode.hasRealAsFloat ? 'float' : 'double';
	return typeNames[spelling] ?? spelling.toLowerCase();
}

/** The values of ENUM and SET. */
function enumValuesOf(ctx: BuildContext, node: CstNode): (StringLiteral | HexadecimalLiteral | BitValueLiteral)[] {
	return tokenPartsOf(node).flatMap((token: CstToken): (StringLiteral | HexadecimalLiteral | BitValueLiteral)[] => {
		if (token.kind === 'STRING_LITERAL') return [buildStringToken(ctx, token)];
		if (token.kind === 'HEX_NUMBER' || token.kind === 'BIN_NUMBER') return [buildBinaryValue(ctx, token, [token])];
		return [];
	});
}

/** A data type of `data_type` or `cast_target`. */
function buildType(ctx: BuildContext, node: CstNode): TypeName {
	let words = typeWordsOf(node);
	const attributes: Attributes = { characterSet: null, isBinary: false, isByte: false };
	// BINARY after the words of a national type is the attribute, as in `NCHAR BINARY`.
	if (words.length > 1 && words[words.length - 1] === 'BINARY') words = words.slice(0, -1);
	attributes.isBinary = partsOf(node).some((part, index) => index > 0 && part.type === 'token' && part.kind === 'BINARY');
	readCharsetOption(ctx, findNode(node, 'charset_option'), attributes);
	const size = findNode(node, 'type_size') ?? findNode(node, 'number_size') ?? findNode(node, 'decimal_pair') ?? findNode(node, 'decimal_size') ?? findNode(node, 'type_length') ?? findNode(node, 'fractional_seconds_precision');
	const numbers = size === null ? null : sizeOf(ctx, size);
	const flags = findNode(node, 'number_attribute_list');
	const flagWords = flags === null ? [] : tokenPartsOf(flags).map((token) => token.kind);
	const isZerofill = flagWords.includes('ZEROFILL');
	const first = words[0];
	let name = typeNameOf(ctx, words);
	// The manual: CHAR BYTE is an alias for BINARY.
	if (attributes.isByte) name = 'binary';
	const isBoolean = first === 'BOOL' || first === 'BOOLEAN';
	return createNodeOf(node, {
		kind: 'typeName',
		name,
		length: isBoolean ? 1 : (numbers?.length ?? null),
		scale: numbers?.scale ?? null,
		isUnsigned: flagWords.includes('UNSIGNED') || isZerofill,
		isZerofill,
		characterSet: nationalWords.has(first) ? nationalCharacterSet : attributes.characterSet,
		isBinary: attributes.isBinary,
		values: first === 'ENUM' || first === 'SET' ? enumValuesOf(ctx, node) : [],
		isArray: false,
	});
}

/** The type of a column or of JSON_TABLE: `data_type`. */
export function buildDataType(ctx: BuildContext, node: CstNode): TypeName {
	return buildType(ctx, node);
}

/**
 * The type of CAST, CONVERT and JSON_VALUE ... RETURNING. `SIGNED [INTEGER]` and `UNSIGNED [INTEGER]` are the types
 * `signed` and `unsigned`.
 */
export function buildCastTarget(ctx: BuildContext, node: CstNode): TypeName {
	const words = typeWordsOf(node);
	if (words[0] === 'SIGNED' || words[0] === 'UNSIGNED') {
		return createNodeOf(node, { ...buildType(ctx, node), name: words[0].toLowerCase() });
	}
	return buildType(ctx, node);
}


/**
 * The type of a parameter, a return value or a local variable: `parameter_type`, which has the words of the type, its
 * numbers or values in parentheses, and its attributes. COLLATE is not a part of the type, so it comes back apart.
 */
export function buildParameterType(ctx: BuildContext, node: CstNode): { type: TypeName; collation: string | null } {
	const words = tokenPartsOf(findNode(node, 'type_name') as CstNode).map((token) => token.kind);
	const argumentsNode = findNode(node, 'type_arguments');
	const argumentTokens = argumentsNode === null ? [] : tokensOf(argumentsNode);
	const numbers = argumentTokens.filter((token) => token.kind === 'NUM').map((token) => Number(textOf(ctx.source, token)));
	const attributes = findNode(node, 'type_attribute_list');
	const attributeNodes = attributes === null ? [] : allNodesOf(attributes, 'type_attribute');
	const flags = attributeNodes.map((attribute) => tokenPartsOf(attribute)[0].kind);
	let characterSet: string | null = null;
	let collation: string | null = null;
	for (const attribute of attributeNodes) {
		const encoding = findNode(attribute, 'encoding_name');
		const word = tokenPartsOf(attribute)[0].kind;
		if (word === 'COLLATE') collation = encodingNameOf(ctx, encoding as CstNode);
		else if (encoding !== null) characterSet = encodingNameOf(ctx, encoding);
		else if (word === 'ASCII') characterSet = 'latin1';
		else if (word === 'UNICODE') characterSet = 'ucs2';
	}
	const first = words[0];
	const isZerofill = flags.includes('ZEROFILL');
	let name = typeNameOf(ctx, words);
	if (flags.includes('BYTE')) name = 'binary';
	const isEnum = first === 'ENUM' || first === 'SET';
	const isBoolean = first === 'BOOL' || first === 'BOOLEAN';
	const type = createNodeOf(node, {
		kind: 'typeName',
		name,
		length: isBoolean ? 1 : isEnum ? null : (numbers[0] ?? null),
		scale: isEnum ? null : (numbers[1] ?? null),
		isUnsigned: flags.includes('UNSIGNED') || isZerofill,
		isZerofill,
		characterSet: nationalWords.has(first) ? nationalCharacterSet : characterSet,
		isBinary: flags.includes('BINARY'),
		values: isEnum && argumentsNode !== null ? nodePartsOf(argumentsNode, 'string_constant').map((value) => buildStringConstant(ctx, value)) : [],
		isArray: false,
	});
	return { type, collation };
}

/** The nodes of the kind below a list that nests once per item, in the written order. */
function allNodesOf(node: CstNode, kind: string): CstNode[] {
	const found: CstNode[] = [];
	const pending: CstNode[] = [node];
	while (pending.length > 0) {
		const current = pending.pop() as CstNode;
		if (current.kind === kind) {
			found.push(current);
			continue;
		}
		for (let index = current.children.length - 1; index >= 0; index--) {
			const child = current.children[index];
			if (child.type === 'node') pending.push(child);
		}
	}
	return found;
}
