import { firstToken, tokensOf } from '../../../../shared/ast/cst.ts';
import { lastToken } from '../../../../shared/highlight.ts';
import type { CheckError } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';
import { nodePartsOf, partsOf } from '../ast/cst.ts';
import { characterSets } from '../keywords.ts';
import { checkError, findNodes, isNode, isToken, nameOf, stringValue, syntaxError } from './helpers.ts';
import { tokenAfter } from './objects.ts';
import {
	alterTableOptions,
	boundaryOf,
	canonicalCharacterSet,
	canonicalCollation,
	checkNoCommas,
	checkOptions,
	collationCharacterSet,
	firstOf,
	indexChangeOptions,
	indexOptions,
	innerOption,
	optionKey,
	optionsOf,
	partitionOptions,
	syntaxErrorAtEnd,
	tableOptions,
} from './options.ts';

// Tables.

/** The options of the table, INTO after its query, and the engine of an external table of 9.x, which the servers do not have. */
export function checkCreateTable(node: CstNode, source: string): CheckError | undefined {
	const options = optionsOf(node, boundaryOf('table_element_list', 'partition_clause', 'table_query'));
	const error = firstOf([checkOptions(options, tableOptions, source), checkTableQuery(node, source)]);
	if (error !== undefined) return error;
	const isExternal = tokensOf(node)[1].kind === 'EXTERNAL';
	if (isExternal && !options.some((option) => optionKey(option) === 'ENGINE')) {
		return checkError(6513, 'External storage engine is not specified', node);
	}
	return undefined;
}

/** ALLOW_MISSING_FILES and STRICT_LOAD of a file take 0, 1 or DEFAULT. */
export function checkFileAttribute(node: CstNode, source: string): CheckError | undefined {
	const value = tokensOf(node).at(-1)!;
	return value.kind === 'NUM' && !['0', '1'].includes(source.slice(value.start, value.end))
		? syntaxError(value, source)
		: undefined;
}

/** The query of CREATE TABLE ... SELECT cannot have INTO after it, only INTO after its select list. */
function checkTableQuery(node: CstNode, source: string): CheckError | undefined {
	const query = findNodes(node, 'table_query', () => false)[0];
	if (query === undefined) return undefined;
	const tailInto = findNodes(query, 'select_tail_part', () => false).find((part) =>
		isNode(part.children[0], 'select_into')
	);
	return tailInto === undefined ? undefined : syntaxError(tailInto, source);
}

/** The commands before a command that stands alone can only be ALGORITHM, LOCK and WITH or WITHOUT VALIDATION. */
export function checkAlterTable(node: CstNode, source: string): CheckError | undefined {
	const actions = nodePartsOf(node, 'alter_table_actions')[0];
	if (actions === undefined) return undefined;
	const options = optionsOf(
		actions,
		boundaryOf('alter_table_command', 'partition_change', 'alter_table_single_command', 'order_by_command'),
	);
	const optionError = checkOptions(options, alterTableOptions, source);
	if (optionError !== undefined) return optionError;
	const single = nodePartsOf(actions, 'alter_table_single_command')[0];
	if (single === undefined) return undefined;
	const list = nodePartsOf(actions, 'alter_table_command_list')[0];
	if (list === undefined) return undefined;
	const isModifier = (option: CstNode) => ['ALGORITHM', 'LOCK'].includes(optionKey(option));
	const commands = findNodes(list, 'alter_table_command', boundaryOf('alter_table_command'));
	const hasOther = options.some((option) => !isModifier(option))
		|| commands.some((command) => firstToken(command)?.kind !== 'WITH' && firstToken(command)?.kind !== 'WITHOUT');
	if (!hasOther) return undefined;
	const tokens = tokensOf(single);
	return syntaxError(tokens[0].kind === 'ADD' || tokens[0].kind === 'DROP' ? tokens[1] : tokens[0], source);
}

/** LOCAL right after PARTITION is the modifier, so a name LOCAL needs the modifier before it. */
export function checkPartitionTarget(node: CstNode, source: string): CheckError | undefined {
	const first = node.children[0];
	if (!isNode(first, 'partition_names')) return undefined;
	const firstName = firstToken(first);
	if (firstName?.kind !== 'LOCAL') return undefined;
	const next = tokensOf(node)[1];
	return next === undefined ? syntaxErrorAtEnd(node) : syntaxError(next, source);
}

// Columns.

/** The types that take CURRENT_TIMESTAMP as a default and in ON UPDATE. */
const currentTimestampTypes = new Set(['TIMESTAMP', 'DATETIME']);
const blobTypes = new Set([
	'BLOB',
	'TINYBLOB',
	'MEDIUMBLOB',
	'LONGBLOB',
	'TEXT',
	'TINYTEXT',
	'MEDIUMTEXT',
	'LONGTEXT',
	'JSON',
	'LONG',
]);
const spatialTypes = new Set([
	'GEOMETRY',
	'POINT',
	'LINESTRING',
	'POLYGON',
	'MULTIPOINT',
	'MULTILINESTRING',
	'MULTIPOLYGON',
	'GEOMETRYCOLLECTION',
	'GEOMCOLLECTION',
]);
/** The types with fractional seconds. */
export const fractionalTypes: ReadonlySet<string> = new Set(['TIME', 'DATETIME', 'TIMESTAMP']);
const dateTypes = new Set(['DATE', 'TIME', 'DATETIME', 'TIMESTAMP', 'YEAR']);
const referenceActions = new Set(['RESTRICT', 'CASCADE', 'SET', 'NO']);

function attributeKind(attribute: CstNode): string {
	const first = attribute.children[0];
	if (isNode(first, 'on_action_clause')) return 'ON';
	if (isNode(first, 'references_clause')) return 'REFERENCES';
	const tokens = tokensOf(attribute);
	if (tokens[0].kind === 'CONSTRAINT' || tokens[0].kind === 'CHECK') return 'CHECK';
	if (tokens[0].kind === 'GENERATED' || tokens[0].kind === 'AS') return 'AS';
	if ((tokens[0].kind === 'NOT' || tokens[0].kind === 'NOT_HIGH_PRECEDENCE') && tokens[1]?.kind === 'ENFORCED') {
		return 'ENFORCED';
	}
	return tokens[0].kind;
}

/** The order of the attributes of a column, then the errors of the server for the type and the attributes. */
export function checkColumnDefinition(node: CstNode, source: string): CheckError | undefined {
	const name = nameOf(node.children[0], source);
	const type = nodePartsOf(node, 'data_type')[0];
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
		if (
			kind === 'SRID' && tokens[1].kind === 'NUM'
			&& BigInt(source.slice(tokens[1].start, tokens[1].end)) > 18446744073709551615n
		) return syntaxError(tokens[1], source);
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
		if (
			generated !== undefined
			&& (kind === 'DEFAULT' || kind === 'AUTO_INCREMENT' || (kind === 'ON' && !referenceActions.has(tokens[2].kind)))
		) {
			const word = kind === 'ON' ? 'ON UPDATE' : kind;
			return checkError(1221, `Incorrect usage of ${word} and generated column`, attribute);
		}
		if (kind === 'SRID' && !spatialTypes.has(typeWord)) {
			return checkError(1221, 'Incorrect usage of SRID and non-geometry column', attribute);
		}
		if (kind === 'DEFAULT') {
			const error = checkDefault(attribute, typeWord, name);
			if (error !== undefined) return error;
		}
		if (kind === 'AUTO_INCREMENT' && hasDefault) return checkError(1067, `Invalid default value for '${name}'`, node);
		if (kind === 'ON' && !referenceActions.has(tokens[2].kind) && !currentTimestampTypes.has(typeWord)) {
			return attributes.some((other) => attributeKind(other) === 'AUTO_INCREMENT') && hasDefault
				? checkError(1067, `Invalid default value for '${name}'`, node)
				: checkError(1294, `Invalid ON UPDATE clause for '${name}' column`, attribute);
		}
	}
	return undefined;
}

/** A BLOB, TEXT, GEOMETRY or JSON column takes only an expression as its default, and only TIMESTAMP and DATETIME take the current time. */
function checkDefault(attribute: CstNode, typeWord: string, name: string): CheckError | undefined {
	const value = findNodes(attribute, 'default_value', () => false)[0]
		?? findNodes(attribute, 'literal_default', () => false)[0];
	if (value === undefined) return undefined;
	const isExpression = firstToken(value)?.kind === '(';
	const isCurrentTime = findNodes(value, 'current_time_value', () => false).length > 0;
	if (isExpression) return checkDefaultExpression(value, name);
	if (firstToken(value)?.kind === 'NULL') return undefined;
	if (blobTypes.has(typeWord) || spatialTypes.has(typeWord)) {
		return checkError(1101, `BLOB, TEXT, GEOMETRY or JSON column '${name}' can't have a default value`, attribute);
	}
	if (isCurrentTime && !currentTimestampTypes.has(typeWord)) {
		return checkError(1067, `Invalid default value for '${name}'`, attribute);
	}
	const literal = tokensOf(value)[0];
	if (['DATE', 'TIME', 'TIMESTAMP'].includes(literal.kind) && !dateTypes.has(typeWord)) {
		return checkError(1067, `Invalid default value for '${name}'`, attribute);
	}
	return undefined;
}

/** An expression default cannot call a stored function, which has the name of its database before it. */
function checkDefaultExpression(value: CstNode, name: string): CheckError | undefined {
	for (const call of findNodes(value, 'function_call', () => false)) {
		if (isToken(call.children[1], '.')) {
			return checkError(3770, `Default value expression of column '${name}' contains a disallowed function.`, call);
		}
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
	return canonicalCharacterSet(token.kind === 'STRING_LITERAL' ? stringValue(token, source) : nameOf(name, source));
}

/** The collation of a column must belong to the character set of its type (1253). */
function checkColumnCollation(type: CstNode, attributes: readonly CstNode[], source: string): CheckError | undefined {
	const characterSet = columnCharacterSet(type, source);
	if (characterSet === undefined || !characterSets.has(characterSet)) return undefined;
	for (const attribute of attributes) {
		if (attributeKind(attribute) !== 'COLLATE') continue;
		const name = nodePartsOf(attribute, 'encoding_name')[0];
		const token = firstToken(name)!;
		const collation = token.kind === 'STRING_LITERAL' ? stringValue(token, source) : nameOf(name, source);
		const owner = collationCharacterSet(collation);
		if (characterSets.has(owner) && canonicalCharacterSet(owner) !== characterSet) {
			return checkError(
				1253,
				`COLLATION '${canonicalCollation(collation)}' is not valid for CHARACTER SET '${characterSet}'`,
				attribute,
			);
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
	if (fractionalTypes.has(word) && value > 6) {
		return checkError(1426, `Too-big precision ${value} specified for '${name}'. Maximum is 6.`, type);
	}
	if (['CHAR', 'CHARACTER', 'NCHAR'].includes(word) && value > 255) {
		return checkError(1074, `Column length too big for column '${name}' (max = 255); use BLOB or TEXT instead`, type);
	}
	if (word === 'YEAR' && value !== 4) return checkError(1818, 'Invalid display width. Use YEAR instead.', type);
	return undefined;
}

// Indexes.

/** The options of an index, and the order of its key parts for a FULLTEXT, SPATIAL or HASH index. */
function checkIndex(
	node: CstNode,
	isFulltext: boolean,
	isOrderless: boolean,
	options: readonly CstNode[],
	source: string,
): CheckError | undefined {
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
		if (isOrderless && (last.kind === 'ASC' || last.kind === 'DESC')) {
			return checkError(1221, 'Incorrect usage of spatial/fulltext/hash index and explicit index order', part);
		}
		if (tokens[1]?.kind === '(' && tokens[0].type === 'token' && source.slice(tokens[2].start, tokens[2].end) === '0') {
			return checkError(1391, `Key part '${nameOf(part.children[0], source)}' length cannot be 0`, part);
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

export function checkTableConstraint(node: CstNode, source: string): CheckError | undefined {
	const actions = findNodes(node, 'on_action_clause', () => false);
	if (actions.length > 0) return checkReferenceActions(actions, source);
	const first = firstToken(node)?.kind;
	const kinds = tokensOf(node).map((token) => token.kind);
	const isFulltext = first === 'FULLTEXT';
	const isOrderless = first === 'FULLTEXT' || first === 'SPATIAL'
		|| /\bHASH\b/.test(kinds.slice(0, kinds.indexOf('(')).join(' '));
	const options = optionsOf(node, boundaryOf('key_part_list', 'references_clause'));
	if (
		first === 'CONSTRAINT' || first === 'PRIMARY' || first === 'UNIQUE' || first === 'INDEX' || first === 'KEY'
		|| isFulltext || first === 'SPATIAL'
	) {
		return checkIndex(node, isFulltext, isOrderless, options, source);
	}
	return undefined;
}

export function checkCreateIndex(node: CstNode, source: string): CheckError | undefined {
	const kinds = tokensOf(node).map((token) => token.kind);
	const isFulltext = kinds[1] === 'FULLTEXT';
	const isOrderless = isFulltext || kinds[1] === 'SPATIAL'
		|| /\bHASH\b/.test(kinds.slice(0, kinds.indexOf('ON')).join(' '));
	const options = optionsOf(node, boundaryOf('key_part_list'));
	const firstChange = options.findIndex((option) => indexChangeOptions.has(optionKey(innerOption(option))));
	const indexPart = firstChange < 0 ? options : options.slice(0, firstChange);
	const changePart = firstChange < 0 ? [] : options.slice(firstChange);
	const error = checkIndex(node, isFulltext, isOrderless, indexPart, source);
	if (error !== undefined) return error;
	return checkOptions(changePart, indexChangeOptions, source);
}

export function checkDropIndex(node: CstNode, source: string): CheckError | undefined {
	return firstOf([
		checkNoCommas(nodePartsOf(node, 'definition_option_list'), source),
		checkOptions(optionsOf(node, () => false), indexChangeOptions, source),
	]);
}

// Partitions.

interface PartitionMethod {
	readonly kind: string;
	readonly columns: number | undefined;
}

function methodOf(clause: CstNode): PartitionMethod {
	const method = nodePartsOf(clause, 'partition_method')[0];
	const kinds = tokensOf(method).map((token) => token.kind);
	const kind = kinds.find((item) => ['HASH', 'KEY', 'RANGE', 'LIST'].includes(item))!;
	const isColumns = kinds.includes('COLUMNS') || kinds.includes('FIELDS');
	const names = isColumns ? findNodes(method, 'name_list', () => false)[0] : undefined;
	return {
		kind,
		columns: names === undefined ? undefined : findNodes(names, 'identifier', boundaryOf('identifier')).length,
	};
}

/** The number after PARTITIONS or SUBPARTITIONS of the clause. */
function countOf(clause: CstNode, keyword: string): CstToken | undefined {
	const tokens = partsOf(clause).filter((part): part is CstToken => part.type === 'token');
	const index = tokens.findIndex((token) => token.kind === keyword);
	return index < 0 ? undefined : tokens[index + 1];
}

export function checkPartitionClause(node: CstNode, source: string): CheckError | undefined {
	const method = methodOf(node);
	const methodNode = nodePartsOf(node, 'partition_method')[0];
	const keyAlgorithm = tokensOf(methodNode).findIndex((token) => token.kind === 'ALGORITHM');
	if (keyAlgorithm >= 0) {
		const number = tokensOf(methodNode)[keyAlgorithm + 2];
		if (!['1', '2'].includes(source.slice(number.start, number.end))) return syntaxError(number, source);
	}
	const subMethod = nodePartsOf(node, 'hash_partition_method')[0];
	if (subMethod !== undefined) {
		const subAlgorithm = tokensOf(subMethod).findIndex((token) => token.kind === 'ALGORITHM');
		if (subAlgorithm >= 0) {
			const number = tokensOf(subMethod)[subAlgorithm + 2];
			if (!['1', '2'].includes(source.slice(number.start, number.end))) return syntaxError(number, source);
		}
	}
	const partitions = countOf(node, 'PARTITIONS');
	if (partitions !== undefined && Number(source.slice(partitions.start, partitions.end)) === 0) {
		return checkError(1504, 'Number of partitions = 0 is not an allowed value', partitions);
	}
	const subpartitions = countOf(node, 'SUBPARTITIONS');
	if (subpartitions !== undefined && Number(source.slice(subpartitions.start, subpartitions.end)) === 0) {
		return checkError(1504, 'Number of subpartitions = 0 is not an allowed value', subpartitions);
	}
	const list = nodePartsOf(node, 'partition_definition_list')[0];
	const definitions = list === undefined
		? []
		: findNodes(list, 'partition_definition', boundaryOf('partition_definition'));
	if (definitions.length === 0) {
		if (method.kind === 'RANGE' || method.kind === 'LIST') {
			return checkError(1492, `For ${method.kind} partitions each partition must be defined`, node);
		}
		return undefined;
	}
	if (partitions !== undefined && Number(source.slice(partitions.start, partitions.end)) !== definitions.length) {
		return syntaxError(firstToken(list)!, source);
	}
	const counts = definitions.map((definition) => findNodes(definition, 'subpartition_definition', () => false).length);
	const expected = subpartitions === undefined
		? counts[0]
		: Number(source.slice(subpartitions.start, subpartitions.end));
	for (const [index, definition] of definitions.entries()) {
		const error = checkPartitionValues(definition, method, source);
		if (error === 'missing') return syntaxError(firstToken(list)!, source);
		if (error !== undefined) return error;
		if (!counts.some((count) => count > 0) || counts[index] === expected) continue;
		if (counts[index] === 0) return syntaxError(tokenAfter(node, definition), source);
		const subpartitionList = tokensOf(definition).find((token, place, all) =>
			token.kind === '(' && all[place + 1]?.kind === 'SUBPARTITION'
		)!;
		return syntaxError(subpartitionList, source);
	}
	return undefined;
}

export function checkPartitionDefinition(node: CstNode, source: string): CheckError | undefined {
	const values = nodePartsOf(node, 'partition_values')[0];
	const column = values === undefined ? undefined : findNodes(values, 'column_ref', () => false)[0];
	if (column !== undefined) {
		return checkError(
			1054,
			`Unknown column '${source.slice(column.start, column.end)}' in 'partition function'`,
			column,
		);
	}
	return checkOptions(
		optionsOf(node, boundaryOf('partition_values', 'subpartition_definition')),
		partitionOptions,
		source,
	);
}

/**
 * The values of a partition must fit the method of the partition clause. A RANGE or LIST partition without values is
 * `missing`, which the clause reports at the list of the partitions, where the servers stop.
 */
function checkPartitionValues(
	node: CstNode,
	method: PartitionMethod,
	source: string,
): CheckError | 'missing' | undefined {
	const values = nodePartsOf(node, 'partition_values')[0];
	if (values === undefined) {
		if (method.kind === 'RANGE' || method.kind === 'LIST') return 'missing';
		return undefined;
	}
	const isLessThan = tokensOf(values)[1].kind === 'LESS';
	if (method.kind === 'HASH' || method.kind === 'KEY' || (method.kind === 'RANGE') !== isLessThan) {
		return checkError(
			1480,
			isLessThan
				? 'Only RANGE PARTITIONING can use VALUES LESS THAN in partition definition'
				: 'Only LIST PARTITIONING can use VALUES IN in partition definition',
			values,
		);
	}
	const items = findNodes(values, 'partition_value', boundaryOf('partition_value'));
	const close = lastToken(values) ?? values;
	if (isLessThan) {
		if (items.length === 0) {
			return method.columns !== undefined && method.columns > 1
				? syntaxError(values, source)
				: undefined;
		}
		if (method.columns === undefined) {
			return items.length > 1
				? checkError(1657, 'Cannot have more than one value for this type of RANGE partitioning', values)
				: undefined;
		}
		if (items.length !== method.columns) {
			return method.columns === 1
				? checkError(1653, 'Inconsistency in usage of column lists for partitioning', values)
				: syntaxError(close, source);
		}
		return undefined;
	}
	const widths = items.map(rowWidth);
	for (const [index, item] of items.entries()) {
		if (firstToken(item)?.kind === 'MAXVALUE') return syntaxError(item, source);
		if (method.columns === undefined || method.columns === 1) {
			if (widths[index] !== undefined) return syntaxError(close, source);
		} else if (widths[0] === undefined) {
			return widths.some((width) => width !== undefined)
				? checkError(1564, 'This partition function is not allowed', values)
				: syntaxError(tokensOf(values)[2], source);
		} else if (widths[index] === undefined) return syntaxError(item, source);
		else if (widths[index] !== method.columns) {
			return checkError(1653, 'Inconsistency in usage of column lists for partitioning', values);
		}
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
