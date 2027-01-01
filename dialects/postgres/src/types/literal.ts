import { baseOf, type CatalogType } from './type.ts';

export interface LiteralFailure {
	readonly message: string;
	readonly code: string;
}

const integerLimits: Readonly<Record<string, bigint>> = { int2: 1n << 15n, int4: 1n << 31n, int8: 1n << 63n };

/** The words that `parse_bool` takes, with their unique prefixes. */
function isBoolean(text: string): boolean {
	const word = text.trim().toLowerCase();
	if (word === '') return false;
	return ['true', 'false', 'yes', 'no'].some((full) => full.startsWith(word))
		|| ['on', 'of', 'off', '1', '0'].includes(word);
}

function isUuid(text: string): boolean {
	const digits = /^\{.*\}$/.test(text) ? text.slice(1, -1) : text;
	return /^[0-9a-f]{4}(?:-?[0-9a-f]{4}){7}$/i.test(digits);
}

/** The value of an integer as `pg_strtoint` reads it, or null for a text that is no integer. */
function integerOf(text: string): bigint | null {
	const match = /^\s*([+-]?)((?:0x(?:_?[0-9a-f])+|0o(?:_?[0-7])+|0b(?:_?[01])+|\d(?:_?\d)*))\s*$/i.exec(text);
	if (match === null) return null;
	const value = BigInt(match[2].replaceAll('_', ''));
	return match[1] === '-' ? -value : value;
}

/**
 * The error of the input function of a type for the text of a literal, or null. It covers the enums, the integers, `bool` and
 * `uuid`. The text of another type is not checked.
 */
export function checkLiteral(text: string, type: CatalogType, typeName: string): LiteralFailure | null {
	const base = baseOf(type);
	const invalid = (name: string): LiteralFailure => ({
		message: `invalid input syntax for type ${name}: "${text}"`,
		code: '22P02',
	});
	if (base.kind === 'enum') {
		return base.labels.includes(text)
			? null
			: { message: `invalid input value for enum ${typeName}: "${text}"`, code: '22P02' };
	}
	if (base.schema !== 'pg_catalog') return null;
	const limit = integerLimits[base.name];
	if (limit !== undefined) {
		const value = integerOf(text);
		if (value === null) return invalid(typeName);
		return value >= limit || value < -limit
			? { message: `value "${text}" is out of range for type ${typeName}`, code: '22003' }
			: null;
	}
	if (base.name === 'bool') return isBoolean(text) ? null : invalid(typeName);
	if (base.name === 'uuid') return isUuid(text) ? null : invalid(typeName);
	return null;
}
