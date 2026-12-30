import { firstToken, tokensOf } from '../../../../shared/ast/cst.ts';
import type { CheckError } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';
import { nodePartsOf, partsOf } from '../ast/cst.ts';
import { characterSets } from '../keywords.ts';
import { checkError, isNode, nameOf, stringValue, syntaxError } from './helpers.ts';

export function syntaxErrorAtEnd(node: CstNode): CheckError {
	return {
		kind: 'syntax',
		message: 'syntax error at the end of the statement',
		code: '42000',
		start: node.end,
		end: node.end,
	};
}

/** The parts of a list rule, also of the nested lists of the same rule that the rule format makes for a list. */
export function itemsOf(list: CstNode): CstElement[] {
	return partsOf(list).flatMap((part) => (isNode(part, list.kind) ? itemsOf(part) : [part]));
}

export function firstOf(errors: Iterable<CheckError | undefined>): CheckError | undefined {
	for (const error of errors) if (error !== undefined) return error;
	return undefined;
}

// Options.

type ValueKind =
	| 'integer'
	| 'decimal'
	| 'float'
	| 'hex'
	| 'string'
	| 'name'
	| 'default'
	| 'null'
	| 'binary'
	| 'list'
	| 'other';

interface ValueRule {
	readonly kinds: readonly ValueKind[];
	/** The range of an integer. */
	readonly range?: readonly [number, number];
	/** The names that the value can be, in upper case. DEFAULT counts as a name here. */
	readonly words?: readonly string[];
	/** The MySQL error for a name outside `words`. Without it, such a name is a syntax error. */
	readonly unknownWord?: { readonly code: number; readonly message: (word: string) => string };
	/** A name must be a size such as `4M`. */
	readonly isSize?: boolean;
	/** A string must hold a JSON document or be empty. */
	readonly isJson?: boolean;
	readonly isCharacterSet?: boolean;
}

const sizeValue: ValueRule = { kinds: ['integer', 'hex', 'name'], isSize: true };
const countValue: ValueRule = { kinds: ['integer', 'decimal', 'float'] };
const flagValue: ValueRule = { kinds: ['integer', 'decimal', 'float', 'hex'] };
const switchValue: ValueRule = { kinds: ['integer', 'float', 'default'], range: [0, 1] };
const stringValueRule: ValueRule = { kinds: ['string'] };
const jsonValue: ValueRule = { kinds: ['string'], isJson: true };
export const engineValue: ValueRule = { kinds: ['name', 'string'] };
const characterSetValue: ValueRule = { kinds: ['name', 'string', 'binary'], isCharacterSet: true };
const collationValue: ValueRule = { kinds: ['name', 'string', 'binary'] };
const integerValue: ValueRule = { kinds: ['integer'] };
const nameValue: ValueRule = { kinds: ['name'] };
const noValue: ValueRule = { kinds: [] };

const algorithmValue: ValueRule = {
	kinds: ['name', 'default'],
	words: ['DEFAULT', 'INSTANT', 'INPLACE', 'COPY'],
	unknownWord: { code: 1800, message: (word) => `Unknown ALGORITHM '${word}'` },
};
const lockValue: ValueRule = {
	kinds: ['name', 'default'],
	words: ['DEFAULT', 'NONE', 'SHARED', 'EXCLUSIVE'],
	unknownWord: { code: 1801, message: (word) => `Unknown LOCK type '${word}'` },
};

/** The options of CREATE TABLE and their values, from the answers of the servers to each name with each kind of value. */
export const tableOptions: ReadonlyMap<string, ValueRule> = new Map([
	['AUTOEXTEND_SIZE', sizeValue],
	['AUTO_INCREMENT', countValue],
	['AVG_ROW_LENGTH', countValue],
	['CHARSET', characterSetValue],
	['DEFAULT CHARSET', characterSetValue],
	['CHECKSUM', flagValue],
	['TABLE_CHECKSUM', flagValue],
	['COLLATE', collationValue],
	['DEFAULT COLLATE', collationValue],
	['COMMENT', stringValueRule],
	['COMPRESSION', stringValueRule],
	['CONNECTION', stringValueRule],
	['DATA DIRECTORY', stringValueRule],
	['INDEX DIRECTORY', stringValueRule],
	['DELAY_KEY_WRITE', flagValue],
	['ENCRYPTION', stringValueRule],
	['ENGINE', engineValue],
	['ENGINE_ATTRIBUTE', jsonValue],
	['SECONDARY_ENGINE', { kinds: ['name', 'string', 'null'] }],
	['SECONDARY_ENGINE_ATTRIBUTE', jsonValue],
	['INSERT_METHOD', { kinds: ['name'], words: ['NO', 'FIRST', 'LAST'] }],
	['KEY_BLOCK_SIZE', { kinds: ['integer', 'decimal', 'float'], range: [0, 65535] }],
	['MAX_ROWS', countValue],
	['MIN_ROWS', countValue],
	['PACK_KEYS', switchValue],
	['PASSWORD', stringValueRule],
	['ROW_FORMAT', {
		kinds: ['name', 'default'],
		words: ['DEFAULT', 'DYNAMIC', 'FIXED', 'COMPRESSED', 'REDUNDANT', 'COMPACT'],
	}],
	['STATS_AUTO_RECALC', switchValue],
	['STATS_PERSISTENT', switchValue],
	['STATS_SAMPLE_PAGES', { kinds: ['integer', 'decimal', 'float', 'hex', 'default'], range: [1, 65535] }],
	['TABLESPACE', nameValue],
	['UNION', { kinds: ['list'] }],
	['STORAGE', noValue],
	['START TRANSACTION', noValue],
	['FILE_FORMAT', noValue],
	['FILES', noValue],
	['ALLOW_MISSING_FILES', switchValue],
	['STRICT_LOAD', switchValue],
	['VERIFY_KEY_CONSTRAINTS', switchValue],
	['AUTO_REFRESH', switchValue],
	['AUTO_REFRESH_SOURCE', { kinds: ['string', 'name'], words: ['NONE'] }],
]);

export const alterTableOptions: ReadonlyMap<string, ValueRule> = new Map([...tableOptions, [
	'ALGORITHM',
	algorithmValue,
], ['LOCK', lockValue]]);

export const partitionOptions: ReadonlyMap<string, ValueRule> = new Map([
	['ENGINE', engineValue],
	['STORAGE ENGINE', engineValue],
	['COMMENT', stringValueRule],
	['DATA DIRECTORY', stringValueRule],
	['INDEX DIRECTORY', stringValueRule],
	['MAX_ROWS', integerValue],
	['MIN_ROWS', integerValue],
	['TABLESPACE', nameValue],
	['NODEGROUP', integerValue],
]);

export const createDatabaseOptions: ReadonlyMap<string, ValueRule> = new Map([
	['CHARSET', characterSetValue],
	['DEFAULT CHARSET', characterSetValue],
	['COLLATE', collationValue],
	['DEFAULT COLLATE', collationValue],
	['ENCRYPTION', stringValueRule],
	['DEFAULT ENCRYPTION', stringValueRule],
]);

export const alterDatabaseOptions: ReadonlyMap<string, ValueRule> = new Map([...createDatabaseOptions, ['READ ONLY', {
	kinds: ['integer', 'default'],
	range: [0, 1],
}]]);

const tablespaceSize: ValueRule = { kinds: ['integer', 'name'], isSize: true };

export const createTablespaceOptions: ReadonlyMap<string, ValueRule> = new Map([
	['AUTOEXTEND_SIZE', sizeValue],
	['FILE_BLOCK_SIZE', tablespaceSize],
	['ENCRYPTION', stringValueRule],
	['USE LOGFILE GROUP', noValue],
	['EXTENT_SIZE', tablespaceSize],
	['INITIAL_SIZE', tablespaceSize],
	['MAX_SIZE', tablespaceSize],
	['NODEGROUP', integerValue],
	['WAIT', noValue],
	['NO_WAIT', noValue],
	['COMMENT', stringValueRule],
	['ENGINE', engineValue],
	['STORAGE ENGINE', engineValue],
	['ENGINE_ATTRIBUTE', jsonValue],
]);

export const undoTablespaceOptions: ReadonlyMap<string, ValueRule> = new Map([
	['ENGINE', engineValue],
	['STORAGE ENGINE', engineValue],
]);

export const alterTablespaceOptions: ReadonlyMap<string, ValueRule> = new Map([
	['INITIAL_SIZE', tablespaceSize],
	['AUTOEXTEND_SIZE', sizeValue],
	['ENCRYPTION', stringValueRule],
	['ENGINE', engineValue],
	['STORAGE ENGINE', engineValue],
	['ENGINE_ATTRIBUTE', jsonValue],
	['WAIT', noValue],
	['NO_WAIT', noValue],
	['RENAME TO', noValue],
]);

export const createLogfileGroupOptions: ReadonlyMap<string, ValueRule> = new Map([
	['INITIAL_SIZE', tablespaceSize],
	['UNDO_BUFFER_SIZE', tablespaceSize],
	['REDO_BUFFER_SIZE', tablespaceSize],
	['NODEGROUP', integerValue],
	['WAIT', noValue],
	['COMMENT', stringValueRule],
	['ENGINE', engineValue],
	['STORAGE ENGINE', engineValue],
]);

export const alterLogfileGroupOptions: ReadonlyMap<string, ValueRule> = new Map([
	['INITIAL_SIZE', tablespaceSize],
	['WAIT', noValue],
	['ENGINE', engineValue],
	['STORAGE ENGINE', engineValue],
]);

export const indexOptions: ReadonlyMap<string, ValueRule> = new Map([
	['KEY_BLOCK_SIZE', countValue],
	['USING', noValue],
	['WITH PARSER', noValue],
	['COMMENT', stringValueRule],
	['VISIBLE', noValue],
	['ENGINE_ATTRIBUTE', jsonValue],
	['SECONDARY_ENGINE_ATTRIBUTE', jsonValue],
]);

export const indexChangeOptions: ReadonlyMap<string, ValueRule> = new Map([
	['ALGORITHM', algorithmValue],
	['LOCK', lockValue],
]);

/** The name of an option, such as `DEFAULT CHARSET` for `DEFAULT CHARACTER SET`, `CHARSET` for `CHAR SET`, or `USING` for `TYPE`. */
export function optionKey(option: CstNode): string {
	const name = option.kind === 'definition_option'
		? nodePartsOf(option, 'option_name')[0]
		: option.kind === 'leading_database_option'
		? nodePartsOf(option, 'reserved_option_name')[0]
		: undefined;
	const words = tokensOf(name ?? option).map((token) => token.kind);
	if (name === undefined) {
		if (words[0] === 'STORAGE' || words[0] === 'SET') return words[0];
		if (words[0] === 'USE') return 'USE LOGFILE GROUP';
		if (words[0] === 'RENAME') return 'RENAME TO';
		if (words[0] === 'WITH') return 'WITH PARSER';
		if (words[0] === 'TYPE' || words[0] === 'USING') return 'USING';
		if (words[0] === 'INVISIBLE') return 'VISIBLE';
		if (words[0] === 'START') return 'START TRANSACTION';
		if (
			option.children.length === 1 && option.children[0].type === 'node'
			&& option.children[0].kind === 'definition_option'
		) return optionKey(option.children[0]);
		return words[0];
	}
	return words.join(' ').replace(/\b(CHARACTER|CHAR) SET\b/, 'CHARSET');
}

/** The option node of an index option or a tablespace option, when it holds a `definition_option`. */
export function innerOption(option: CstNode): CstNode {
	const inner = option.children[0];
	return option.children.length === 1 && isNode(inner, 'definition_option') ? inner : option;
}

function valueKindOf(value: CstNode): ValueKind {
	const first = value.children[0];
	if (first.type === 'node') return first.kind === 'identifier' ? 'name' : 'string';
	switch (first.kind) {
		case 'NUM':
			return 'integer';
		case 'DECIMAL_NUMBER':
			return 'decimal';
		case 'FLOAT_NUMBER':
			return 'float';
		case 'HEX_NUMBER':
			return 'hex';
		case 'DEFAULT':
			return 'default';
		case 'NULL':
			return 'null';
		case 'BINARY':
			return 'binary';
		case '(':
			return 'list';
		default:
			return 'other';
	}
}

function isJsonDocument(text: string): boolean {
	if (text === '') return true;
	try {
		JSON.parse(text);
		return true;
	} catch {
		return false;
	}
}

export function checkValue(option: CstNode, rule: ValueRule, source: string): CheckError | undefined {
	const value = nodePartsOf(option, 'option_value')[0];
	if (value === undefined) return undefined;
	const kind = valueKindOf(value);
	if (!rule.kinds.includes(kind)) return syntaxError(value, source);
	const text = source.slice(value.start, value.end);
	if (kind === 'integer' && rule.range !== undefined) {
		const number = Number(text);
		if (number < rule.range[0] || number > rule.range[1]) return syntaxError(value, source);
	}
	if ((kind === 'name' || kind === 'default') && rule.words !== undefined) {
		const word = nameOf(value, source).toUpperCase();
		if (!rule.words.includes(word)) {
			return rule.unknownWord === undefined
				? syntaxError(value, source)
				: checkError(rule.unknownWord.code, rule.unknownWord.message(nameOf(value, source)), value);
		}
	}
	if (kind === 'name' && rule.isSize === true && firstToken(value)?.kind !== 'IDENT') return syntaxError(value, source);
	if (kind === 'name' && rule.isSize === true && !/^\d+[kmgtpe]?$/i.test(nameOf(value, source))) {
		return checkError(1531, 'A size parameter was incorrectly specified, either number or on the form 10M', value);
	}
	if (kind === 'string' && rule.isJson === true) {
		const content = stringsOf(value, source);
		if (!isJsonDocument(content)) {
			return checkError(3980, `Invalid json attribute, error: "Invalid value." at pos 0: '${content}'`, value);
		}
	}
	if (rule.isCharacterSet === true && kind !== 'binary') {
		const name = kind === 'string' ? stringsOf(value, source) : nameOf(value, source);
		if (!characterSets.has(name.toLowerCase())) return checkError(1115, `Unknown character set: '${name}'`, value);
	}
	return undefined;
}

/** The content of a string constant, with adjacent strings joined. */
function stringsOf(node: CstNode, source: string): string {
	return tokensOf(node)
		.filter((token) => token.kind === 'STRING_LITERAL' || token.kind === 'NATIONAL_STRING')
		.map((token) => stringValue(token, source))
		.join('');
}

/** Each option must be one of `allowed`, with a value of its kind. An option that a statement does not take is a syntax error at its name. */
export function checkOptions(
	options: readonly CstNode[],
	allowed: ReadonlyMap<string, ValueRule>,
	source: string,
): CheckError | undefined {
	const errors: CheckError[] = [];
	for (const option of options) {
		const inner = innerOption(option);
		const key = optionKey(inner);
		const rule = allowed.get(key);
		const error = rule === undefined
			? syntaxError(misplacedToken(inner, key, allowed), source)
			: checkValue(inner, rule, source);
		if (error !== undefined) errors.push(error);
	}
	return syntaxFirst(errors) ?? checkEncodings(options.map(innerOption), source);
}

/** The first syntax error, else the first error of the server. A check of a node reports the syntax errors at once. */
function syntaxFirst(errors: readonly (CheckError | undefined)[]): CheckError | undefined {
	return errors.find((error) => error?.kind === 'syntax') ?? errors.find((error) => error !== undefined);
}

/**
 * The token where the servers stop at an option that the statement does not take: the second word when the first word
 * can start another option of the statement, as DEFAULT in `DEFAULT ENCRYPTION` for a table.
 */
function misplacedToken(option: CstNode, key: string, allowed: ReadonlyMap<string, ValueRule>): CstToken {
	const tokens = tokensOf(option);
	const first = key.split(' ')[0];
	const isStart = [...allowed.keys()].some((name) => name !== key && name.split(' ')[0] === first);
	return isStart && tokens.length > 1 ? tokens[1] : tokens[0];
}

/** The commas between options, for the statements that take none. */
export function checkNoCommas(lists: readonly CstNode[], source: string): CheckError | undefined {
	for (const list of lists) {
		const comma = tokensOfList(list).find((token) => token.kind === ',');
		if (comma !== undefined) return syntaxError(comma, source);
	}
	return undefined;
}

/** The tokens of an option list that are its own separators, not the tokens inside its options. */
function tokensOfList(list: CstNode): CstToken[] {
	const tokens: CstToken[] = [];
	for (const child of list.children) {
		if (child.type === 'token') tokens.push(child);
		else if (child.kind === list.kind) tokens.push(...tokensOfList(child));
	}
	return tokens;
}

const optionKinds = new Set(['definition_option', 'tablespace_option', 'index_option', 'leading_database_option']);

/** The options of a statement in their order, without the options inside the nodes for which `isBoundary` is true. */
export function optionsOf(node: CstNode, isBoundary: (node: CstNode) => boolean): CstNode[] {
	const found: CstNode[] = [];
	// The walk uses its own stack, because the commands of ALTER TABLE nest once per command.
	const pending: CstNode[] = node.children.filter((child) => isNode(child)).reverse();
	while (pending.length > 0) {
		const current = pending.pop() as CstNode;
		if (optionKinds.has(current.kind)) found.push(current);
		else if (!isBoundary(current)) pending.push(...current.children.filter((child) => isNode(child)).reverse());
	}
	return found;
}

export function boundaryOf(...kinds: string[]): (node: CstNode) => boolean {
	const set = new Set(kinds);
	return (node) => set.has(node.kind);
}

// Character sets and collations.

/** The character set of a collation is the text before its first `_`, and utf8 is utf8mb3. */
export function collationCharacterSet(collation: string): string {
	const name = collation.toLowerCase();
	if (name === 'binary') return 'binary';
	const prefix = name.split('_')[0];
	return prefix === 'utf8' ? 'utf8mb3' : prefix;
}

export function canonicalCharacterSet(name: string): string {
	const lower = name.toLowerCase();
	return lower === 'utf8' ? 'utf8mb3' : lower;
}

export function canonicalCollation(name: string): string {
	const lower = name.toLowerCase();
	return lower.startsWith('utf8_') ? `utf8mb3_${lower.slice(5)}` : lower;
}

function encodingValue(option: CstNode, source: string): string | undefined {
	const value = nodePartsOf(option, 'option_value')[0];
	if (value === undefined) return undefined;
	const kind = valueKindOf(value);
	if (kind === 'string') return stringsOf(value, source);
	if (kind === 'name' || kind === 'binary') return nameOf(value, source);
	return undefined;
}

/**
 * Two different character sets or two different values of READ ONLY conflict (1302), and a collation must belong to
 * the character set (1253). A collation of a character set that the servers do not know is an unknown collation, which
 * depends on the server.
 */
function checkEncodings(options: readonly CstNode[], source: string): CheckError | undefined {
	let characterSet: string | undefined;
	let readOnly: string | undefined;
	for (const option of options) {
		const key = optionKey(option).replace('DEFAULT ', '');
		if (key === 'READ ONLY') {
			const value = nodePartsOf(option, 'option_value')[0];
			const text = value === undefined
				? ''
				: source.slice(value.start, value.end).toUpperCase() === 'DEFAULT'
				? '0'
				: source.slice(value.start, value.end);
			if (readOnly !== undefined && readOnly !== text) {
				return checkError(1302, `Conflicting declarations: 'READ ONLY=${readOnly}' and 'READ ONLY=${text}'`, option);
			}
			readOnly = text;
		}
		const value = encodingValue(option, source);
		if (value === undefined) continue;
		if (key === 'CHARSET') {
			const name = canonicalCharacterSet(value);
			if (characterSet !== undefined && characterSet !== name) {
				return checkError(
					1302,
					`Conflicting declarations: 'CHARACTER SET ${characterSet}' and 'CHARACTER SET ${name}'`,
					option,
				);
			}
			characterSet = name;
		}
	}
	if (characterSet === undefined) return undefined;
	for (const option of options) {
		if (optionKey(option).replace('DEFAULT ', '') !== 'COLLATE') continue;
		const value = encodingValue(option, source);
		if (value === undefined) continue;
		const owner = collationCharacterSet(value);
		if (characterSets.has(owner) && owner !== characterSet) {
			return checkError(
				1253,
				`COLLATION '${canonicalCollation(value)}' is not valid for CHARACTER SET '${characterSet}'`,
				option,
			);
		}
	}
	return undefined;
}
