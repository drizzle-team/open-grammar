import type { CheckError, GrammarCheck } from '../core/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../core/types.ts';
import { findNodes, firstToken, isNode, isToken, nameOf, nodesOf, partsOf, stringValue, syntaxError, tokensOf } from './checks.ts';
import { characterSets } from './keywords.ts';

/** The SQLSTATE of each MySQL error that a check of data definition reports, as the 9.7.4 server gives it. */
const sqlStates: Readonly<Record<number, string>> = {
	1054: '42S22',
	1067: '42000',
	1074: '42000',
	1101: '42000',
	1115: '42000',
	1221: 'HY000',
	1253: '42000',
	1294: 'HY000',
	1302: 'HY000',
	1350: 'HY000',
	1351: 'HY000',
	1391: 'HY000',
	1426: '42000',
	1480: 'HY000',
	1492: 'HY000',
	1504: 'HY000',
	1531: 'HY000',
	1564: 'HY000',
	1653: 'HY000',
	1657: 'HY000',
	1690: '22003',
	1800: 'HY000',
	1801: 'HY000',
	1818: 'HY000',
	3708: 'SR006',
	3709: 'SR006',
	3710: 'SR006',
	3714: 'SR000',
	3770: 'HY000',
	3980: 'HY000',
	6448: 'HY000',
	6513: 'HY000',
	6477: 'HY000',
	6484: 'HY000',
};

function definitionError(mysqlCode: number, message: string, element: CstElement): CheckError {
	return { kind: 'check', message, code: sqlStates[mysqlCode], start: element.start, end: element.end };
}

function syntaxErrorAtEnd(node: CstNode): CheckError {
	return { kind: 'syntax', message: 'syntax error at the end of the statement', code: '42000', start: node.end, end: node.end };
}

/** The parts of a list rule, also of the nested lists of the same rule that the rule format makes for a list. */
function itemsOf(list: CstNode): CstElement[] {
	return partsOf(list).flatMap((part) => (isNode(part, list.kind) ? itemsOf(part) : [part]));
}

function firstOf(errors: Iterable<CheckError | undefined>): CheckError | undefined {
	for (const error of errors) if (error !== undefined) return error;
	return undefined;
}

// Options.

type ValueKind = 'integer' | 'decimal' | 'float' | 'hex' | 'string' | 'name' | 'default' | 'null' | 'binary' | 'list' | 'other';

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
const engineValue: ValueRule = { kinds: ['name', 'string'] };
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
const tableOptions: ReadonlyMap<string, ValueRule> = new Map([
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
	['ROW_FORMAT', { kinds: ['name', 'default'], words: ['DEFAULT', 'DYNAMIC', 'FIXED', 'COMPRESSED', 'REDUNDANT', 'COMPACT'] }],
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

const alterTableOptions: ReadonlyMap<string, ValueRule> = new Map([...tableOptions, ['ALGORITHM', algorithmValue], ['LOCK', lockValue]]);

const partitionOptions: ReadonlyMap<string, ValueRule> = new Map([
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

const createDatabaseOptions: ReadonlyMap<string, ValueRule> = new Map([
	['CHARSET', characterSetValue],
	['DEFAULT CHARSET', characterSetValue],
	['COLLATE', collationValue],
	['DEFAULT COLLATE', collationValue],
	['ENCRYPTION', stringValueRule],
	['DEFAULT ENCRYPTION', stringValueRule],
]);

const alterDatabaseOptions: ReadonlyMap<string, ValueRule> = new Map([...createDatabaseOptions, ['READ ONLY', { kinds: ['integer', 'default'], range: [0, 1] }]]);

const tablespaceSize: ValueRule = { kinds: ['integer', 'name'], isSize: true };

const createTablespaceOptions: ReadonlyMap<string, ValueRule> = new Map([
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

const undoTablespaceOptions: ReadonlyMap<string, ValueRule> = new Map([
	['ENGINE', engineValue],
	['STORAGE ENGINE', engineValue],
]);

const alterTablespaceOptions: ReadonlyMap<string, ValueRule> = new Map([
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

const createLogfileGroupOptions: ReadonlyMap<string, ValueRule> = new Map([
	['INITIAL_SIZE', tablespaceSize],
	['UNDO_BUFFER_SIZE', tablespaceSize],
	['REDO_BUFFER_SIZE', tablespaceSize],
	['NODEGROUP', integerValue],
	['WAIT', noValue],
	['COMMENT', stringValueRule],
	['ENGINE', engineValue],
	['STORAGE ENGINE', engineValue],
]);

const alterLogfileGroupOptions: ReadonlyMap<string, ValueRule> = new Map([
	['INITIAL_SIZE', tablespaceSize],
	['WAIT', noValue],
	['ENGINE', engineValue],
	['STORAGE ENGINE', engineValue],
]);

const indexOptions: ReadonlyMap<string, ValueRule> = new Map([
	['KEY_BLOCK_SIZE', countValue],
	['USING', noValue],
	['WITH PARSER', noValue],
	['COMMENT', stringValueRule],
	['VISIBLE', noValue],
	['ENGINE_ATTRIBUTE', jsonValue],
	['SECONDARY_ENGINE_ATTRIBUTE', jsonValue],
]);

const indexChangeOptions: ReadonlyMap<string, ValueRule> = new Map([
	['ALGORITHM', algorithmValue],
	['LOCK', lockValue],
]);

/** The name of an option, such as `DEFAULT CHARSET` for `DEFAULT CHARACTER SET`, `CHARSET` for `CHAR SET`, or `USING` for `TYPE`. */
function optionKey(option: CstNode): string {
	const name = option.kind === 'definition_option' ? nodesOf(option, 'option_name')[0] : option.kind === 'leading_database_option' ? nodesOf(option, 'reserved_option_name')[0] : undefined;
	const words = tokensOf(name ?? option).map((token) => token.kind);
	if (name === undefined) {
		if (words[0] === 'STORAGE' || words[0] === 'SET') return words[0];
		if (words[0] === 'USE') return 'USE LOGFILE GROUP';
		if (words[0] === 'RENAME') return 'RENAME TO';
		if (words[0] === 'WITH') return 'WITH PARSER';
		if (words[0] === 'TYPE' || words[0] === 'USING') return 'USING';
		if (words[0] === 'INVISIBLE') return 'VISIBLE';
		if (words[0] === 'START') return 'START TRANSACTION';
		if (option.children.length === 1 && option.children[0].type === 'node' && option.children[0].kind === 'definition_option') return optionKey(option.children[0]);
		return words[0];
	}
	return words.join(' ').replace(/\b(CHARACTER|CHAR) SET\b/, 'CHARSET');
}

/** The option node of an index option or a tablespace option, when it holds a `definition_option`. */
function innerOption(option: CstNode): CstNode {
	const inner = option.children[0];
	return option.children.length === 1 && isNode(inner, 'definition_option') ? inner : option;
}

function valueKindOf(value: CstNode): ValueKind {
	const first = value.children[0];
	if (first.type === 'node') return first.kind === 'identifier' ? 'name' : 'string';
	switch (first.kind) {
		case 'NUM':
			return 'integer';
		case 'DECIMAL_NUM':
			return 'decimal';
		case 'FLOAT_NUM':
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

function checkValue(option: CstNode, rule: ValueRule, source: string): CheckError | undefined {
	const value = nodesOf(option, 'option_value')[0];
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
		if (!rule.words.includes(word)) return rule.unknownWord === undefined ? syntaxError(value, source) : definitionError(rule.unknownWord.code, rule.unknownWord.message(nameOf(value, source)), value);
	}
	if (kind === 'name' && rule.isSize === true && firstToken(value)?.kind !== 'IDENT') return syntaxError(value, source);
	if (kind === 'name' && rule.isSize === true && !/^\d+[kmgtpe]?$/i.test(nameOf(value, source))) {
		return definitionError(1531, 'A size parameter was incorrectly specified, either number or on the form 10M', value);
	}
	if (kind === 'string' && rule.isJson === true) {
		const content = stringsOf(value, source);
		if (!isJsonDocument(content)) return definitionError(3980, `Invalid json attribute, error: "Invalid value." at pos 0: '${content}'`, value);
	}
	if (rule.isCharacterSet === true && kind !== 'binary') {
		const name = kind === 'string' ? stringsOf(value, source) : nameOf(value, source);
		if (!characterSets.has(name.toLowerCase())) return definitionError(1115, `Unknown character set: '${name}'`, value);
	}
	return undefined;
}

/** The content of a string constant, with adjacent strings joined. */
function stringsOf(node: CstNode, source: string): string {
	return tokensOf(node)
		.filter((token) => token.kind === 'TEXT_STRING' || token.kind === 'NCHAR_STRING')
		.map((token) => stringValue(token, source))
		.join('');
}

/** Each option must be one of `allowed`, with a value of its kind. An option that a statement does not take is a syntax error at its name. */
function checkOptions(options: readonly CstNode[], allowed: ReadonlyMap<string, ValueRule>, source: string): CheckError | undefined {
	const errors: CheckError[] = [];
	for (const option of options) {
		const inner = innerOption(option);
		const key = optionKey(inner);
		const rule = allowed.get(key);
		const error = rule === undefined ? syntaxError(misplacedToken(inner, key, allowed), source) : checkValue(inner, rule, source);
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
function checkNoCommas(lists: readonly CstNode[], source: string): CheckError | undefined {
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
function optionsOf(node: CstNode, isBoundary: (node: CstNode) => boolean): CstNode[] {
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

function boundaryOf(...kinds: string[]): (node: CstNode) => boolean {
	const set = new Set(kinds);
	return (node) => set.has(node.kind);
}

// Character sets and collations.

/** The character set of a collation is the text before its first `_`, and utf8 is utf8mb3. */
function collationCharacterSet(collation: string): string {
	const name = collation.toLowerCase();
	if (name === 'binary') return 'binary';
	const prefix = name.split('_')[0];
	return prefix === 'utf8' ? 'utf8mb3' : prefix;
}

function canonicalCharacterSet(name: string): string {
	const lower = name.toLowerCase();
	return lower === 'utf8' ? 'utf8mb3' : lower;
}

function canonicalCollation(name: string): string {
	const lower = name.toLowerCase();
	return lower.startsWith('utf8_') ? `utf8mb3_${lower.slice(5)}` : lower;
}

function encodingValue(option: CstNode, source: string): string | undefined {
	const value = nodesOf(option, 'option_value')[0];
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
			const value = nodesOf(option, 'option_value')[0];
			const text = value === undefined ? '' : source.slice(value.start, value.end).toUpperCase() === 'DEFAULT' ? '0' : source.slice(value.start, value.end);
			if (readOnly !== undefined && readOnly !== text) return definitionError(1302, `Conflicting declarations: 'READ ONLY=${readOnly}' and 'READ ONLY=${text}'`, option);
			readOnly = text;
		}
		const value = encodingValue(option, source);
		if (value === undefined) continue;
		if (key === 'CHARSET') {
			const name = canonicalCharacterSet(value);
			if (characterSet !== undefined && characterSet !== name) return definitionError(1302, `Conflicting declarations: 'CHARACTER SET ${characterSet}' and 'CHARACTER SET ${name}'`, option);
			characterSet = name;
		}
	}
	if (characterSet === undefined) return undefined;
	for (const option of options) {
		if (optionKey(option).replace('DEFAULT ', '') !== 'COLLATE') continue;
		const value = encodingValue(option, source);
		if (value === undefined) continue;
		const owner = collationCharacterSet(value);
		if (characterSets.has(owner) && owner !== characterSet) return definitionError(1253, `COLLATION '${canonicalCollation(value)}' is not valid for CHARACTER SET '${characterSet}'`, option);
	}
	return undefined;
}

// Tables.

/** The options of the table, INTO after its query, and the engine of an external table of 9.x, which the servers do not have. */
function checkCreateTable(node: CstNode, source: string): CheckError | undefined {
	const options = optionsOf(node, boundaryOf('table_element_list', 'partition_clause', 'table_query'));
	const error = firstOf([checkOptions(options, tableOptions, source), checkTableQuery(node, source)]);
	if (error !== undefined) return error;
	const isExternal = tokensOf(node)[1].kind === 'EXTERNAL';
	if (isExternal && !options.some((option) => optionKey(option) === 'ENGINE')) return definitionError(6513, 'External storage engine is not specified', node);
	return undefined;
}

/** ALLOW_MISSING_FILES and STRICT_LOAD of a file take 0, 1 or DEFAULT. */
function checkFileAttribute(node: CstNode, source: string): CheckError | undefined {
	const value = tokensOf(node).at(-1)!;
	return value.kind === 'NUM' && !['0', '1'].includes(source.slice(value.start, value.end)) ? syntaxError(value, source) : undefined;
}

/** The query of CREATE TABLE ... SELECT cannot have INTO after it, only INTO after its select list. */
function checkTableQuery(node: CstNode, source: string): CheckError | undefined {
	const query = findNodes(node, 'table_query', () => false)[0];
	if (query === undefined) return undefined;
	const tailInto = findNodes(query, 'select_tail_part', () => false).find((part) => isNode(part.children[0], 'select_into'));
	return tailInto === undefined ? undefined : syntaxError(tailInto, source);
}

/** The commands before a command that stands alone can only be ALGORITHM, LOCK and WITH or WITHOUT VALIDATION. */
function checkAlterTable(node: CstNode, source: string): CheckError | undefined {
	const actions = nodesOf(node, 'alter_table_actions')[0];
	if (actions === undefined) return undefined;
	const options = optionsOf(actions, boundaryOf('alter_table_command', 'partition_change', 'alter_table_single_command', 'order_by_command'));
	const optionError = checkOptions(options, alterTableOptions, source);
	if (optionError !== undefined) return optionError;
	const single = nodesOf(actions, 'alter_table_single_command')[0];
	if (single === undefined) return undefined;
	const list = nodesOf(actions, 'alter_table_command_list')[0];
	if (list === undefined) return undefined;
	const isModifier = (option: CstNode) => ['ALGORITHM', 'LOCK'].includes(optionKey(option));
	const commands = findNodes(list, 'alter_table_command', boundaryOf('alter_table_command'));
	const hasOther = options.some((option) => !isModifier(option)) || commands.some((command) => firstToken(command)?.kind !== 'WITH' && firstToken(command)?.kind !== 'WITHOUT');
	if (!hasOther) return undefined;
	const tokens = tokensOf(single);
	return syntaxError(tokens[0].kind === 'ADD' || tokens[0].kind === 'DROP' ? tokens[1] : tokens[0], source);
}

/** LOCAL right after PARTITION is the modifier, so a name LOCAL needs the modifier before it. */
function checkPartitionTarget(node: CstNode, source: string): CheckError | undefined {
	const first = node.children[0];
	if (!isNode(first, 'partition_names')) return undefined;
	const firstName = firstToken(first);
	if (firstName?.kind !== 'LOCAL') return undefined;
	const next = tokensOf(node)[1];
	return next === undefined ? syntaxErrorAtEnd(node) : syntaxError(next, source);
}

// Columns.

const temporalTypes = new Set(['TIMESTAMP', 'DATETIME']);
const blobTypes = new Set(['BLOB', 'TINYBLOB', 'MEDIUMBLOB', 'LONGBLOB', 'TEXT', 'TINYTEXT', 'MEDIUMTEXT', 'LONGTEXT', 'JSON', 'LONG']);
const spatialTypes = new Set(['GEOMETRY', 'POINT', 'LINESTRING', 'POLYGON', 'MULTIPOINT', 'MULTILINESTRING', 'MULTIPOLYGON', 'GEOMETRYCOLLECTION', 'GEOMCOLLECTION']);
const fractionalTypes = new Set(['TIME', 'DATETIME', 'TIMESTAMP']);
const dateTypes = new Set(['DATE', 'TIME', 'DATETIME', 'TIMESTAMP', 'YEAR']);
const referenceActions = new Set(['RESTRICT', 'CASCADE', 'SET', 'NO']);

function attributeKind(attribute: CstNode): string {
	const first = attribute.children[0];
	if (isNode(first, 'on_action_clause')) return 'ON';
	if (isNode(first, 'references_clause')) return 'REFERENCES';
	const tokens = tokensOf(attribute);
	if (tokens[0].kind === 'CONSTRAINT' || tokens[0].kind === 'CHECK') return 'CHECK';
	if (tokens[0].kind === 'GENERATED' || tokens[0].kind === 'AS') return 'AS';
	if ((tokens[0].kind === 'NOT' || tokens[0].kind === 'NOT2') && tokens[1]?.kind === 'ENFORCED') return 'ENFORCED';
	return tokens[0].kind;
}

/** The order of the attributes of a column, then the errors of the server for the type and the attributes. */
function checkColumnDefinition(node: CstNode, source: string): CheckError | undefined {
	const name = nameOf(node.children[0], source);
	const type = nodesOf(node, 'data_type')[0];
	const typeWord = firstToken(type)?.kind ?? '';
	const attributes = findNodes(node, 'column_attribute', boundaryOf('column_attribute'));
	let generated: CstNode | undefined;
	let hasDefault = false;
	let collations = 0;
	let inReference = false;
	// After REFERENCES, a column takes only the actions of the foreign key and CHECK, as the servers answer.
	let hasReference = false;
	const referenceWords = new Set<string>();
	let previous = '';
	for (const [index, attribute] of attributes.entries()) {
		const kind = attributeKind(attribute);
		const tokens = tokensOf(attribute);
		if (kind === 'AS') {
			const before = attributes.slice(0, index).map(attributeKind);
			if (before.some((item) => item !== 'COLLATE') || generated !== undefined) return syntaxError(tokens[0], source);
			generated = attribute;
		}
		if ((kind === 'VIRTUAL' || kind === 'STORED') && previous !== 'AS') return syntaxError(tokens[0], source);
		if (kind === 'ENFORCED' && previous !== 'CHECK' && previous !== 'ENFORCED') return syntaxError(tokens[0], source);
		if (kind === 'COLLATE' && ++collations > 1) return syntaxError(tokens[0], source);
		if (kind === 'SRID' && tokens[1].kind === 'NUM' && BigInt(source.slice(tokens[1].start, tokens[1].end)) > 18446744073709551615n) return syntaxError(tokens[1], source);
		if (hasReference && !['ON', 'CHECK', 'ENFORCED'].includes(kind)) return syntaxError(tokens[0], source);
		if (kind === 'REFERENCES') {
			inReference = true;
			hasReference = true;
			referenceWords.clear();
		} else if (kind === 'ON') {
			const word = tokens[1];
			const action = tokens[2];
			if (inReference) {
				if (referenceWords.has(word.kind)) return syntaxError(word, source);
				referenceWords.add(word.kind);
				if (!referenceActions.has(action.kind)) return syntaxError(action, source);
			} else {
				if (word.kind === 'DELETE') return syntaxError(word, source);
				if (referenceActions.has(action.kind)) return syntaxError(action, source);
			}
		} else inReference = false;
		if (kind === 'DEFAULT') hasDefault = true;
		previous = kind;
	}
	const typeError = checkDataType(type, name, source) ?? checkColumnCollation(type, attributes, source);
	if (typeError !== undefined) return typeError;
	for (const attribute of attributes) {
		const kind = attributeKind(attribute);
		const tokens = tokensOf(attribute);
		if (generated !== undefined && (kind === 'DEFAULT' || kind === 'AUTO_INCREMENT' || (kind === 'ON' && !referenceActions.has(tokens[2].kind)))) {
			const word = kind === 'ON' ? 'ON UPDATE' : kind;
			return definitionError(1221, `Incorrect usage of ${word} and generated column`, attribute);
		}
		if (kind === 'SRID' && !spatialTypes.has(typeWord)) return definitionError(1221, 'Incorrect usage of SRID and non-geometry column', attribute);
		if (kind === 'DEFAULT') {
			const error = checkDefault(attribute, typeWord, name, source);
			if (error !== undefined) return error;
		}
		if (kind === 'AUTO_INCREMENT' && hasDefault) return definitionError(1067, `Invalid default value for '${name}'`, node);
		if (kind === 'ON' && !referenceActions.has(tokens[2].kind) && !temporalTypes.has(typeWord)) {
			return attributes.some((other) => attributeKind(other) === 'AUTO_INCREMENT') && hasDefault
				? definitionError(1067, `Invalid default value for '${name}'`, node)
				: definitionError(1294, `Invalid ON UPDATE clause for '${name}' column`, attribute);
		}
	}
	return undefined;
}

/** A BLOB, TEXT, GEOMETRY or JSON column takes only an expression as its default, and only TIMESTAMP and DATETIME take the current time. */
function checkDefault(attribute: CstNode, typeWord: string, name: string, source: string): CheckError | undefined {
	const value = findNodes(attribute, 'default_value', () => false)[0] ?? findNodes(attribute, 'literal_default', () => false)[0];
	if (value === undefined) return undefined;
	const isExpression = firstToken(value)?.kind === '(';
	const isCurrentTime = findNodes(value, 'current_time_value', () => false).length > 0;
	if (isExpression) return checkDefaultExpression(value, name);
	if (firstToken(value)?.kind === 'NULL') return undefined;
	if (blobTypes.has(typeWord) || spatialTypes.has(typeWord)) return definitionError(1101, `BLOB, TEXT, GEOMETRY or JSON column '${name}' can't have a default value`, attribute);
	if (isCurrentTime && !temporalTypes.has(typeWord)) return definitionError(1067, `Invalid default value for '${name}'`, attribute);
	const literal = tokensOf(value)[0];
	if (['DATE', 'TIME', 'TIMESTAMP'].includes(literal.kind) && !dateTypes.has(typeWord)) {
		return definitionError(1067, `Invalid default value for '${name}'`, attribute);
	}
	return undefined;
}

/** An expression default cannot call a stored function, which has the name of its database before it. */
function checkDefaultExpression(value: CstNode, name: string): CheckError | undefined {
	for (const call of findNodes(value, 'function_call', () => false)) {
		if (isToken(call.children[1], '.')) return definitionError(3770, `Default value expression of column '${name}' contains a disallowed function.`, call);
	}
	return undefined;
}

/** The character set of a column, from `CHARACTER SET name`, `ASCII` or `UNICODE` after its type. */
function columnCharacterSet(type: CstNode, source: string): string | undefined {
	const encoding = findNodes(type, 'encoding', () => false)[0];
	if (encoding === undefined) return undefined;
	const first = firstToken(encoding)!;
	if (first.kind === 'ASCII') return 'latin1';
	if (first.kind === 'UNICODE') return 'ucs2';
	// partsOf would open encoding_name, because its kind starts with the kind of its parent.
	const name = encoding.children.find((child): child is CstNode => isNode(child, 'encoding_name'));
	if (name === undefined) return undefined;
	const token = firstToken(name)!;
	return canonicalCharacterSet(token.kind === 'TEXT_STRING' ? stringValue(token, source) : nameOf(name, source));
}

/** The collation of a column must belong to the character set of its type (1253). */
function checkColumnCollation(type: CstNode, attributes: readonly CstNode[], source: string): CheckError | undefined {
	const characterSet = columnCharacterSet(type, source);
	if (characterSet === undefined || !characterSets.has(characterSet)) return undefined;
	for (const attribute of attributes) {
		if (attributeKind(attribute) !== 'COLLATE') continue;
		const name = nodesOf(attribute, 'encoding_name')[0];
		const token = firstToken(name)!;
		const collation = token.kind === 'TEXT_STRING' ? stringValue(token, source) : nameOf(name, source);
		const owner = collationCharacterSet(collation);
		if (characterSets.has(owner) && canonicalCharacterSet(owner) !== characterSet) {
			return definitionError(1253, `COLLATION '${canonicalCollation(collation)}' is not valid for CHARACTER SET '${characterSet}'`, attribute);
		}
	}
	return undefined;
}

function checkDataType(type: CstNode, name: string, source: string): CheckError | undefined {
	const tokens = tokensOf(type).filter((token, index) => !(index === 0 && token.kind === 'NATIONAL'));
	const word = tokens[0].kind;
	const size = tokens[1]?.kind === '(' ? tokens[2] : undefined;
	if (size === undefined) return undefined;
	const value = Math.floor(Number(source.slice(size.start, size.end)));
	if (fractionalTypes.has(word) && value > 6) return definitionError(1426, `Too-big precision ${value} specified for '${name}'. Maximum is 6.`, type);
	if (['CHAR', 'CHARACTER', 'NCHAR'].includes(word) && value > 255) return definitionError(1074, `Column length too big for column '${name}' (max = 255); use BLOB or TEXT instead`, type);
	if (word === 'YEAR' && value !== 4) return definitionError(1818, 'Invalid display width. Use YEAR instead.', type);
	return undefined;
}

// Indexes.

/** The options of an index, and the order of its key parts for a FULLTEXT, SPATIAL or HASH index. */
function checkIndex(node: CstNode, isFulltext: boolean, isOrderless: boolean, options: readonly CstNode[], source: string): CheckError | undefined {
	const isTextIndex = isFulltext || firstToken(node)?.kind === 'SPATIAL' || tokensOf(node)[1]?.kind === 'SPATIAL';
	for (const option of options) {
		const key = optionKey(innerOption(option));
		if (key === 'WITH PARSER' && !isFulltext) return syntaxError(option, source);
		if (key === 'USING' && isTextIndex) return syntaxError(option, source);
	}
	const optionError = checkOptions(options, indexOptions, source);
	if (optionError !== undefined) return optionError;
	return checkKeyParts(node, isOrderless || options.some((option) => isHashOption(option, source)), source);
}

function isHashOption(option: CstNode, source: string): boolean {
	return optionKey(innerOption(option)) === 'USING' && /\bHASH\b/i.test(source.slice(option.start, option.end));
}

function checkKeyParts(node: CstNode, isOrderless: boolean, source: string): CheckError | undefined {
	for (const part of findNodes(node, 'key_part', boundaryOf('key_part'))) {
		const tokens = tokensOf(part);
		const last = tokens[tokens.length - 1];
		if (isOrderless && (last.kind === 'ASC' || last.kind === 'DESC')) return definitionError(1221, 'Incorrect usage of spatial/fulltext/hash index and explicit index order', part);
		if (tokens[1]?.kind === '(' && tokens[0].type === 'token' && source.slice(tokens[2].start, tokens[2].end) === '0') {
			return definitionError(1391, `Key part '${nameOf(part.children[0], source)}' length cannot be 0`, part);
		}
	}
	return undefined;
}

/** The actions of a foreign key: ON DELETE and ON UPDATE at most once each, with a referential action. */
function checkReferenceActions(actions: readonly CstNode[], source: string): CheckError | undefined {
	const seen = new Set<string>();
	for (const action of actions) {
		const [, word, value] = tokensOf(action);
		if (seen.has(word.kind)) return syntaxError(word, source);
		seen.add(word.kind);
		if (!referenceActions.has(value.kind)) return syntaxError(value, source);
	}
	return undefined;
}

function checkTableConstraint(node: CstNode, source: string): CheckError | undefined {
	const actions = findNodes(node, 'on_action_clause', () => false);
	if (actions.length > 0) return checkReferenceActions(actions, source);
	const first = firstToken(node)?.kind;
	const kinds = tokensOf(node).map((token) => token.kind);
	const isFulltext = first === 'FULLTEXT';
	const isOrderless = first === 'FULLTEXT' || first === 'SPATIAL' || /\bHASH\b/.test(kinds.slice(0, kinds.indexOf('(')).join(' '));
	const options = optionsOf(node, boundaryOf('key_part_list', 'references_clause'));
	if (first === 'CONSTRAINT' || first === 'PRIMARY' || first === 'UNIQUE' || first === 'INDEX' || first === 'KEY' || isFulltext || first === 'SPATIAL') {
		return checkIndex(node, isFulltext, isOrderless, options, source);
	}
	return undefined;
}

function checkCreateIndex(node: CstNode, source: string): CheckError | undefined {
	const kinds = tokensOf(node).map((token) => token.kind);
	const isFulltext = kinds[1] === 'FULLTEXT';
	const isOrderless = isFulltext || kinds[1] === 'SPATIAL' || /\bHASH\b/.test(kinds.slice(0, kinds.indexOf('ON')).join(' '));
	const options = optionsOf(node, boundaryOf('key_part_list'));
	const firstChange = options.findIndex((option) => indexChangeOptions.has(optionKey(innerOption(option))));
	const indexPart = firstChange < 0 ? options : options.slice(0, firstChange);
	const changePart = firstChange < 0 ? [] : options.slice(firstChange);
	const error = checkIndex(node, isFulltext, isOrderless, indexPart, source);
	if (error !== undefined) return error;
	return checkOptions(changePart, indexChangeOptions, source);
}

function checkDropIndex(node: CstNode, source: string): CheckError | undefined {
	return firstOf([checkNoCommas(nodesOf(node, 'definition_option_list'), source), checkOptions(optionsOf(node, () => false), indexChangeOptions, source)]);
}

// Partitions.

interface PartitionMethod {
	readonly kind: string;
	readonly columns: number | undefined;
}

function methodOf(clause: CstNode): PartitionMethod {
	const method = nodesOf(clause, 'partition_method')[0];
	const kinds = tokensOf(method).map((token) => token.kind);
	const kind = kinds.find((item) => ['HASH', 'KEY', 'RANGE', 'LIST'].includes(item))!;
	const isColumns = kinds.includes('COLUMNS') || kinds.includes('FIELDS');
	const names = isColumns ? findNodes(method, 'name_list', () => false)[0] : undefined;
	return { kind, columns: names === undefined ? undefined : findNodes(names, 'identifier', boundaryOf('identifier')).length };
}

/** The number after PARTITIONS or SUBPARTITIONS of the clause. */
function countOf(clause: CstNode, keyword: string): CstToken | undefined {
	const tokens = partsOf(clause).filter((part): part is CstToken => part.type === 'token');
	const index = tokens.findIndex((token) => token.kind === keyword);
	return index < 0 ? undefined : tokens[index + 1];
}

function checkPartitionClause(node: CstNode, source: string): CheckError | undefined {
	const method = methodOf(node);
	const methodNode = nodesOf(node, 'partition_method')[0];
	const keyAlgorithm = tokensOf(methodNode).findIndex((token) => token.kind === 'ALGORITHM');
	if (keyAlgorithm >= 0) {
		const number = tokensOf(methodNode)[keyAlgorithm + 2];
		if (!['1', '2'].includes(source.slice(number.start, number.end))) return syntaxError(number, source);
	}
	const subMethod = nodesOf(node, 'hash_partition_method')[0];
	if (subMethod !== undefined) {
		const subAlgorithm = tokensOf(subMethod).findIndex((token) => token.kind === 'ALGORITHM');
		if (subAlgorithm >= 0) {
			const number = tokensOf(subMethod)[subAlgorithm + 2];
			if (!['1', '2'].includes(source.slice(number.start, number.end))) return syntaxError(number, source);
		}
	}
	const partitions = countOf(node, 'PARTITIONS');
	if (partitions !== undefined && Number(source.slice(partitions.start, partitions.end)) === 0) return definitionError(1504, 'Number of partitions = 0 is not an allowed value', partitions);
	const subpartitions = countOf(node, 'SUBPARTITIONS');
	if (subpartitions !== undefined && Number(source.slice(subpartitions.start, subpartitions.end)) === 0) return definitionError(1504, 'Number of subpartitions = 0 is not an allowed value', subpartitions);
	const list = nodesOf(node, 'partition_definition_list')[0];
	const definitions = list === undefined ? [] : findNodes(list, 'partition_definition', boundaryOf('partition_definition'));
	if (definitions.length === 0) {
		if (method.kind === 'RANGE' || method.kind === 'LIST') return definitionError(1492, `For ${method.kind} partitions each partition must be defined`, node);
		return undefined;
	}
	if (partitions !== undefined && Number(source.slice(partitions.start, partitions.end)) !== definitions.length) return syntaxError(firstToken(list)!, source);
	const counts = definitions.map((definition) => findNodes(definition, 'subpartition_definition', () => false).length);
	const expected = subpartitions === undefined ? counts[0] : Number(source.slice(subpartitions.start, subpartitions.end));
	for (const [index, definition] of definitions.entries()) {
		const error = checkPartitionValues(definition, method, source);
		if (error === 'missing') return syntaxError(firstToken(list)!, source);
		if (error !== undefined) return error;
		if (!counts.some((count) => count > 0) || counts[index] === expected) continue;
		if (counts[index] === 0) return syntaxError(tokenAfter(node, definition), source);
		const subpartitionList = tokensOf(definition).find((token, place, all) => token.kind === '(' && all[place + 1]?.kind === 'SUBPARTITION')!;
		return syntaxError(subpartitionList, source);
	}
	return undefined;
}

function lastToken(element: CstElement): CstToken {
	const tokens = tokensOf(element);
	return tokens[tokens.length - 1];
}

function checkPartitionDefinition(node: CstNode, source: string): CheckError | undefined {
	const values = nodesOf(node, 'partition_values')[0];
	const column = values === undefined ? undefined : findNodes(values, 'column_ref', () => false)[0];
	if (column !== undefined) return definitionError(1054, `Unknown column '${source.slice(column.start, column.end)}' in 'partition function'`, column);
	return checkOptions(optionsOf(node, boundaryOf('partition_values', 'subpartition_definition')), partitionOptions, source);
}

/**
 * The values of a partition must fit the method of the partition clause. A RANGE or LIST partition without values is
 * `missing`, which the clause reports at the list of the partitions, where the servers stop.
 */
function checkPartitionValues(node: CstNode, method: PartitionMethod, source: string): CheckError | 'missing' | undefined {
	const values = nodesOf(node, 'partition_values')[0];
	if (values === undefined) {
		if (method.kind === 'RANGE' || method.kind === 'LIST') return 'missing';
		return undefined;
	}
	const isLessThan = tokensOf(values)[1].kind === 'LESS';
	if (method.kind === 'HASH' || method.kind === 'KEY' || (method.kind === 'RANGE') !== isLessThan) {
		return definitionError(1480, isLessThan ? 'Only RANGE PARTITIONING can use VALUES LESS THAN in partition definition' : 'Only LIST PARTITIONING can use VALUES IN in partition definition', values);
	}
	const items = findNodes(values, 'partition_value', boundaryOf('partition_value'));
	const close = lastToken(values);
	if (isLessThan) {
		if (items.length === 0) return method.columns !== undefined && method.columns > 1 ? syntaxError(values, source) : undefined;
		if (method.columns === undefined) return items.length > 1 ? definitionError(1657, 'Cannot have more than one value for this type of RANGE partitioning', values) : undefined;
		if (items.length !== method.columns) return method.columns === 1 ? definitionError(1653, 'Inconsistency in usage of column lists for partitioning', values) : syntaxError(close, source);
		return undefined;
	}
	const widths = items.map(rowWidth);
	for (const [index, item] of items.entries()) {
		if (firstToken(item)?.kind === 'MAXVALUE') return syntaxError(item, source);
		if (method.columns === undefined || method.columns === 1) {
			if (widths[index] !== undefined) return syntaxError(close, source);
		} else if (widths[0] === undefined) {
			return widths.some((width) => width !== undefined) ? definitionError(1564, 'This partition function is not allowed', values) : syntaxError(tokensOf(values)[2], source);
		} else if (widths[index] === undefined) return syntaxError(item, source);
		else if (widths[index] !== method.columns) return definitionError(1653, 'Inconsistency in usage of column lists for partitioning', values);
	}
	return undefined;
}

/** The number of values of a row `(a, b)` or `((a))`, or undefined for a single value. */
function rowWidth(item: CstNode): number | undefined {
	let element: CstElement = item;
	while (element.type === 'node' && element.children.length === 1) element = element.children[0];
	if (element.type !== 'node') return undefined;
	const tokens = element.children;
	if (!isToken(tokens[0], '(')) return undefined;
	const lists = element.children.filter((child): child is CstNode => isNode(child, 'expression_list'));
	if (lists.length === 0) return 1;
	return 1 + findNodes(lists[0], 'expression', boundaryOf('expression')).length;
}

// Views.

const viewModifierOrder = ['OR', 'ALGORITHM', 'MATERIALIZED', 'DEFINER', 'SQL'];

/** The modifiers come in the order of `viewModifierOrder`, each at most once, and ALTER has no OR REPLACE. */
function checkViewModifiers(node: CstNode, isAlter: boolean, source: string): CheckError | undefined {
	const list = nodesOf(node, 'view_modifier_list')[0];
	if (list === undefined) return undefined;
	const parts = itemsOf(list);
	let place = -1;
	for (let index = 0; index < parts.length; index++) {
		const part = parts[index];
		const word = firstToken(part)!;
		const modifier = isNode(part, 'definer_clause') ? 'DEFINER' : word.kind;
		const order = viewModifierOrder.indexOf(modifier);
		if (order <= place || (isAlter && modifier === 'OR')) return syntaxError(word, source);
		place = order;
		if (modifier === 'OR') index += 1;
		else if (modifier === 'ALGORITHM' || modifier === 'SQL') index += 2;
	}
	return undefined;
}

function checkCreateView(node: CstNode, source: string): CheckError | undefined {
	const modifierError = checkViewModifiers(node, false, source);
	if (modifierError !== undefined) return modifierError;
	const ifNotExists = nodesOf(node, 'if_not_exists_clause')[0];
	const list = nodesOf(node, 'view_modifier_list')[0];
	if (ifNotExists !== undefined && list !== undefined && firstToken(list)?.kind === 'OR') return syntaxError(ifNotExists, source);
	return checkViewDefinition(node, source);
}

function checkAlterView(node: CstNode, source: string): CheckError | undefined {
	return checkViewModifiers(node, true, source) ?? checkViewDefinition(node, source);
}

function checkViewDefinition(node: CstNode, source: string): CheckError | undefined {
	const definition = nodesOf(node, 'view_definition')[0];
	const isDuality = tokensOf(nodesOf(node, 'view_kind')[0]).some((token) => token.kind === 'DUALITY');
	if (isDuality) {
		if (nodesOf(definition, 'name_list_in_parentheses').length > 0) return definitionError(6477, 'Invalid JSON duality view definition: Specifying column list is not supported for duality views.', definition);
		if (tokensOf(definition).some((token) => token.kind === 'WITH_CHECK_OPTION')) {
			return definitionError(6448, 'Invalid JSON duality view definition: WITH [LOCAL/CASCADED] CHECK OPTION clause is not supported.', definition);
		}
	}
	const query = nodesOf(definition, 'select_statement')[0];
	const tailInto = findNodes(query, 'select_tail_part', () => false).find((part) => isNode(part.children[0], 'select_into'));
	if (tailInto !== undefined) return syntaxError(tailInto, source);
	const into = findNodes(query, 'select_into', () => false)[0];
	if (into !== undefined) return definitionError(1350, "View's SELECT contains a 'INTO' clause", into);
	const variable = tokensOf(query).find((token) => ['PARAM_MARKER', 'USER_VARIABLE', 'AT_AT', 'AT_SIGN'].includes(token.kind));
	if (variable !== undefined) return definitionError(1351, "View's SELECT contains a variable or parameter", variable);
	return undefined;
}

/** The name must be JSON_DUALITY_OBJECT, and it can stand only in a JSON duality view. */
function checkDualityObject(node: CstNode, source: string): CheckError | undefined {
	const name = nodesOf(node, 'function_name')[0];
	if (nameOf(name, source).toUpperCase() !== 'JSON_DUALITY_OBJECT') {
		const marker = tokensOf(node).find((token) => token.kind === ':' || token.kind === 'WITH')!;
		return syntaxError(marker, source);
	}
	return undefined;
}

function checkDualityPlacement(statement: CstNode): CheckError | undefined {
	// A statement in a program body has a check of its own.
	const objects = findNodes(statement, 'duality_object', (node) => node.kind === 'statement');
	if (objects.length === 0) return undefined;
	const inner = statement.children[0];
	const view = isNode(inner, 'create_view_statement') || isNode(inner, 'alter_view_statement') ? nodesOf(inner, 'view_kind')[0] : undefined;
	const isDuality = view !== undefined && tokensOf(view).some((token) => token.kind === 'DUALITY');
	return isDuality ? undefined : definitionError(6484, 'JSON_DUALITY_OBJECT() can only be used to define a JSON duality view.', objects[0]);
}

// DROP.

interface DropKind {
	readonly hasList: boolean;
	readonly hasIfExists: boolean;
	readonly isQualified: boolean;
	readonly options: readonly string[];
}

/** What each DROP takes, from the answers of the servers. */
const dropKinds: Readonly<Record<string, DropKind>> = {
	TABLE: { hasList: true, hasIfExists: true, isQualified: true, options: ['RESTRICT', 'CASCADE'] },
	VIEW: { hasList: true, hasIfExists: true, isQualified: true, options: ['RESTRICT', 'CASCADE'] },
	DATABASE: { hasList: false, hasIfExists: true, isQualified: false, options: [] },
	TABLESPACE: { hasList: false, hasIfExists: false, isQualified: false, options: ['ENGINE', 'STORAGE ENGINE', 'WAIT'] },
	'UNDO TABLESPACE': { hasList: false, hasIfExists: false, isQualified: false, options: ['ENGINE', 'STORAGE ENGINE'] },
	'LOGFILE GROUP': { hasList: false, hasIfExists: false, isQualified: false, options: ['ENGINE', 'STORAGE ENGINE', 'WAIT'] },
	'RESOURCE GROUP': { hasList: false, hasIfExists: false, isQualified: false, options: ['FORCE'] },
};

function checkDropObject(node: CstNode, source: string): CheckError | undefined {
	const kindWords = tokensOf(nodesOf(node, 'drop_object_kind')[0]).map((token) => token.kind)
		.filter((word) => word !== 'TEMPORARY')
		.map((word) => (word === 'TABLES' ? 'TABLE' : word === 'SCHEMA' ? 'DATABASE' : word));
	const key = kindWords.join(' ');
	const kind = dropKinds[key];
	const ifExists = nodesOf(node, 'if_exists_clause')[0];
	if (ifExists !== undefined && !kind.hasIfExists) return syntaxError(ifExists, source);
	const names = nodesOf(node, 'qualified_name');
	if (!kind.isQualified) for (const name of names) if (name.children.length > 1) return syntaxError(name.children[1], source);
	if (!kind.hasList && names.length > 1) return syntaxError(tokenAfter(node, names[0]), source);
	const optionList = nodesOf(node, 'drop_option_list')[0];
	if (optionList === undefined) return undefined;
	const seen = new Set<string>();
	for (const option of itemsOf(optionList)) {
		const word = option.type === 'node' ? optionKey(option) : option.kind;
		const group = word === 'RESTRICT' || word === 'CASCADE' ? 'BEHAVIOR' : word;
		if (!kind.options.includes(word) || seen.has(group)) return syntaxError(option, source);
		seen.add(group);
		if (option.type === 'node') {
			const error = checkValue(option, engineValue, source);
			if (error !== undefined) return error;
		}
	}
	return undefined;
}

function tokenAfter(node: CstNode, element: CstElement): CstToken {
	return tokensOf(node).find((token) => token.start >= element.end)!;
}

// Databases and tablespaces.

function checkCreateDatabase(node: CstNode, source: string): CheckError | undefined {
	return firstOf([checkNoCommas(nodesOf(node, 'definition_option_list'), source), checkOptions(optionsOf(node, () => false), createDatabaseOptions, source)]);
}

function checkAlterDatabase(node: CstNode, source: string): CheckError | undefined {
	const comma = partsOf(node).find((part) => isToken(part, ','));
	if (comma !== undefined) return syntaxError(comma, source);
	return firstOf([checkNoCommas(nodesOf(node, 'definition_option_list'), source), checkOptions(optionsOf(node, () => false), alterDatabaseOptions, source)]);
}

function checkCreateTablespace(node: CstNode, source: string): CheckError | undefined {
	const isUndo = tokensOf(node)[1].kind === 'UNDO';
	return checkOptions(optionsOf(node, () => false), isUndo ? undoTablespaceOptions : createTablespaceOptions, source);
}

function checkAlterTablespace(node: CstNode, source: string): CheckError | undefined {
	const isUndo = tokensOf(node)[1].kind === 'UNDO';
	return checkOptions(optionsOf(node, () => false), isUndo ? undoTablespaceOptions : alterTablespaceOptions, source);
}

function checkLogfileGroup(node: CstNode, source: string): CheckError | undefined {
	const isCreate = tokensOf(node)[0].kind === 'CREATE';
	return checkOptions(optionsOf(node, () => false), isCreate ? createLogfileGroupOptions : alterLogfileGroupOptions, source);
}

// Servers and spatial reference systems.


/** PORT takes a number, and the other options take a string. */
function checkServerOptions(node: CstNode, source: string): CheckError | undefined {
	const tokens = tokensOf(node);
	for (const [index, token] of tokens.entries()) {
		if (!['HOST', 'DATABASE', 'USER', 'PASSWORD', 'SOCKET', 'OWNER', 'PORT'].includes(token.kind)) continue;
		const value = tokens[index + 1];
		if ((token.kind === 'PORT') !== (value.kind !== 'TEXT_STRING')) return syntaxError(value, source);
	}
	return undefined;
}

const sridLimit = 4294967295;

function numberValue(token: CstToken, source: string): number {
	const text = source.slice(token.start, token.end);
	if (token.kind !== 'HEX_NUMBER') return Number(text);
	const digits = text.startsWith('0') ? text.slice(2) : text.slice(2, -1);
	return digits === '' ? 0 : Number.parseInt(digits, 16);
}

function checkSrid(node: CstNode, statement: string, source: string): CheckError | undefined {
	const srid = firstToken(nodesOf(node, 'srid_value')[0])!;
	const value = numberValue(srid, source);
	if (value > sridLimit) return definitionError(1690, `SRID value is out of range in '${statement}'`, srid);
	if (value === 0) return definitionError(3714, 'SRID 0 is not modifiable.', srid);
	return undefined;
}

function checkCreateSpatialReferenceSystem(node: CstNode, source: string): CheckError | undefined {
	const tokens = tokensOf(node);
	const isReplace = tokens[1].kind === 'OR';
	const ifNotExists = nodesOf(node, 'if_not_exists_clause')[0];
	if (isReplace && ifNotExists !== undefined) return syntaxError(ifNotExists, source);
	const statement = isReplace ? 'CREATE OR REPLACE SPATIAL REFERENCE SYSTEM' : 'CREATE SPATIAL REFERENCE SYSTEM';
	const sridError = checkSrid(node, statement, source);
	if (sridError !== undefined) return sridError;
	const seen = new Set<string>();
	const start = tokens.indexOf(firstToken(nodesOf(node, 'srid_value')[0])!) + 1;
	for (let index = start; index < tokens.length; index++) {
		const word = tokens[index];
		if (!['NAME', 'DEFINITION', 'ORGANIZATION', 'DESCRIPTION'].includes(word.kind)) continue;
		if (seen.has(word.kind)) return definitionError(3709, `Multiple definitions of attribute ${word.kind}.`, word);
		seen.add(word.kind);
		if (word.kind === 'NAME') {
			const name = stringValue(tokens[index + 1], source);
			if (name === '' || name.trim() !== name) return definitionError(3710, "The spatial reference system name can't be an empty string or start or end with whitespace.", tokens[index + 1]);
		}
		if (word.kind === 'ORGANIZATION') {
			const identifier = tokens[index + 4];
			if (numberValue(identifier, source) > sridLimit) return definitionError(1690, `IDENTIFIED BY value is out of range in '${statement}'`, identifier);
		}
	}
	for (const required of ['NAME', 'DEFINITION']) if (!seen.has(required)) return definitionError(3708, `Missing mandatory attribute ${required}.`, node);
	return undefined;
}

/** The checks of the nodes of data definition, which report both syntax errors and errors of the server. */
/** A check of a node that also runs in the walk over a finished statement, where no parser stack exists. */
type NodeCheck = (node: CstNode, source: string) => CheckError | undefined;

const nodeChecks: Readonly<Record<string, NodeCheck>> = {
	create_table_statement: checkCreateTable,
	alter_table_statement: checkAlterTable,
	partition_target: checkPartitionTarget,
	column_definition: checkColumnDefinition,
	table_constraint: checkTableConstraint,
	create_index_statement: checkCreateIndex,
	drop_index_statement: checkDropIndex,
	partition_clause: checkPartitionClause,
	partition_definition: checkPartitionDefinition,
	subpartition_definition: (node, source) => checkOptions(optionsOf(node, () => false), partitionOptions, source),
	create_view_statement: checkCreateView,
	alter_view_statement: checkAlterView,
	duality_object: checkDualityObject,
	drop_object_statement: checkDropObject,
	create_database_statement: checkCreateDatabase,
	alter_database_statement: checkAlterDatabase,
	create_tablespace_statement: checkCreateTablespace,
	alter_tablespace_statement: checkAlterTablespace,
	logfile_group_statement: checkLogfileGroup,
	server_option_list: checkServerOptions,
	file_attribute: checkFileAttribute,
	create_spatial_reference_system_statement: checkCreateSpatialReferenceSystem,
	drop_spatial_reference_system_statement: (node, source) => checkSrid(node, 'DROP SPATIAL REFERENCE SYSTEM', source),
};

/** The statements of data definition. The errors of the server in them come from a pass over the whole statement. */
const definitionStatements = [
	'create_table_statement',
	'alter_table_statement',
	'create_index_statement',
	'drop_index_statement',
	'create_view_statement',
	'alter_view_statement',
	'drop_object_statement',
	'create_database_statement',
	'alter_database_statement',
	'create_tablespace_statement',
	'alter_tablespace_statement',
	'logfile_group_statement',
	'create_server_statement',
	'alter_server_statement',
	'create_spatial_reference_system_statement',
	'drop_spatial_reference_system_statement',
];

/**
 * True when nothing but white space or the terminator follows the statement. The servers report their errors of data
 * definition after the whole statement parses, so a syntax error later in the statement comes first.
 */
export function isComplete(node: CstNode, source: string): boolean {
	const rest = source.slice(node.end).trimStart();
	return rest === '' || rest.startsWith(';');
}

/** The first error of the server in the statement, in the order in which the parse reduces the nodes. */
function serverErrorOf(statement: CstNode, source: string): CheckError | undefined {
	if (!isComplete(statement, source)) return undefined;
	const pending: { node: CstNode; isVisited: boolean }[] = [{ node: statement, isVisited: false }];
	while (pending.length > 0) {
		const item = pending.pop()!;
		if (!item.isVisited) {
			pending.push({ node: item.node, isVisited: true });
			for (let index = item.node.children.length - 1; index >= 0; index--) {
				const child = item.node.children[index];
				if (child.type === 'node') pending.push({ node: child, isVisited: false });
			}
			continue;
		}
		const check = nodeChecks[item.node.kind];
		const error = check === undefined ? undefined : check(item.node, source);
		if (error?.kind === 'check') return error;
	}
	return undefined;
}

function syntaxErrorOf(check: NodeCheck): NodeCheck {
	return (node, source) => {
		const error = check(node, source);
		return error?.kind === 'syntax' ? error : undefined;
	};
}

/**
 * The grammar checks of data definition, keyed by rule name. A node reports the syntax errors that the servers raise
 * at its tokens, and a statement reports the first error of the server in it, when the text alone decides it.
 */
export const definitionChecks: Readonly<Record<string, GrammarCheck>> = {
	...Object.fromEntries(Object.entries(nodeChecks).map(([kind, check]) => [kind, syntaxErrorOf(check)])),
	...Object.fromEntries(
		definitionStatements.map((kind) => {
			const check = nodeChecks[kind] === undefined ? undefined : syntaxErrorOf(nodeChecks[kind]);
			return [kind, (node: CstNode, source: string) => check?.(node, source) ?? serverErrorOf(node, source)];
		}),
	),
	statement: (node, source) => (isComplete(node, source) ? checkDualityPlacement(node) : undefined),
};
