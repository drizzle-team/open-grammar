import type { CstElement, CstNode, CstToken } from '../../../core/types.ts';
import { createNodeAt, unexpectedNode } from '../../../shared/ast/cst.ts';
import { allTokens, createNodeOf, createNodeOfAt, endOfParts, findNode, nodeOf, nodesOf, partsOf, textOf, tokensOf, type BuildContext } from '../cst.ts';
import type { Expression, FunctionCall } from '../types/expressions.ts';
import type { IndexElement } from '../types/queries.ts';
import type {
	ColumnConstraint,
	ColumnDefinition,
	ColumnFormat,
	ColumnStorage,
	CreateTable,
	CreateTableAs,
	CreateTableLike,
	DefinitionOption,
	MaxValue,
	OptionValue,
	PartitionBy,
	PartitionDefinition,
	PartitionMethod,
	ReferentialAction,
	TableConstraint,
	TableElement,
} from '../types/tables.ts';
import { buildBinaryValue, buildConstant, buildExpression, buildNumber } from './expressions.ts';
import { buildStringConstant, buildStringToken, encodingNameOf, nameListOf, nameOf, nameOfToken, qualifiedNameOf } from './names.ts';
import { buildExportOptions, buildSelectStatement } from './queries.ts';
import { buildDataType, buildTypeLength } from './types.ts';

function isNodePart<K extends string>(part: CstElement | undefined, kind: K): part is CstNode & { readonly kind: K } {
	return part !== undefined && part.type === 'node' && part.kind === kind;
}

function isTokenPart<K extends string>(part: CstElement | undefined, ...kinds: K[]): part is CstToken & { readonly kind: K } {
	return part !== undefined && part.type === 'token' && (kinds as readonly string[]).includes(part.kind);
}

/** The camelCase form of the words of an option, such as `dataDirectory` for DATA DIRECTORY. */
function camelCase(words: readonly string[]): string {
	return words
		.join('_')
		.toLowerCase()
		.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
}

/** The canonical names of the options whose spellings differ, after the manual page "CREATE TABLE Statement". */
const optionSynonyms: Readonly<Record<string, string>> = {
	CHARSET: 'characterSet',
	'CHARACTER SET': 'characterSet',
	'CHAR SET': 'characterSet',
	TABLE_CHECKSUM: 'checksum',
	'STORAGE ENGINE': 'engine',
};

/** The name of an option from the words of its name. `DEFAULT` before a character set, a collation and ENCRYPTION adds nothing. */
function optionNameOf(words: readonly string[]): string {
	const rest = words[0] === 'DEFAULT' && words.length > 1 ? words.slice(1) : words;
	return optionSynonyms[rest.join(' ')] ?? camelCase(rest);
}

function buildOptionValue(ctx: BuildContext, node: CstNode): OptionValue {
	const parts = partsOf(node);
	const first = parts[0];
	if (isNodePart(first, 'identifier')) return createNodeOf(node, { kind: 'optionWord', word: nameOf(ctx, first) });
	if (isNodePart(first, 'string_constant')) return buildStringConstant(ctx, first);
	if (first.type !== 'token') throw unexpectedNode(node);
	switch (first.kind) {
		case 'NUM':
		case 'DECIMAL_NUM':
		case 'FLOAT_NUM':
			return buildNumber(ctx, node, first, false);
		case '-':
		case '+':
			return buildNumber(ctx, node, parts[1] as CstToken, first.kind === '-');
		case 'HEX_NUMBER':
			return buildBinaryValue(ctx, node, [first]);
		case 'DEFAULT':
			return createNodeOf(node, { kind: 'default' });
		case 'NULL':
			return createNodeOf(node, { kind: 'nullLiteral' });
		case 'ON':
		case 'BINARY':
			return createNodeOf(node, { kind: 'optionWord', word: textOf(ctx, first) });
		case '(':
			return createNodeOf(node, { kind: 'optionTables', tables: nodesOf(node, 'qualified_name').map((name) => qualifiedNameOf(ctx, name)) });
	}
	throw unexpectedNode(node);
}

/** An option of FILE_FORMAT: its leading words are its name, and the rest is its value. */
function buildFileFormatOptions(ctx: BuildContext, node: CstNode): DefinitionOption[] {
	const options: DefinitionOption[] = [];
	for (const item of nodesOf(node, 'file_format_option')) {
		const parts = partsOf(item);
		const words = parts.filter((part): part is CstToken => part.type === 'token' && part.tokenClass === 'keyword').map((token) => token.kind);
		const first = words[0];
		if (first === 'LINES') {
			const value = parts[parts.length - 1] as CstToken;
			options.push(createNodeOf(item, { kind: 'definitionOption', name: 'linesTerminatedBy', value: buildStringToken(ctx, value) }));
			continue;
		}
		if (first === 'FIELDS' || first === 'COLUMNS') {
			for (const option of buildExportOptions(ctx, item)) {
				options.push(createNodeOf(option.cst, { kind: 'definitionOption', name: camelCase([option.clause, option.option]), value: option.value }));
			}
			const formats = parts.filter((part, index) => isTokenPart(part, 'TEXT_STRING') && isTokenPart(parts[index - 1], 'FORMAT'));
			for (const format of formats) {
				const index = parts.indexOf(format);
				const typeWord = (parts[index - 2] as CstToken).kind;
				options.push(createNodeOfAt(item, parts[index - 2].start, format.end, { kind: 'definitionOption', name: camelCase(['FIELDS', typeWord, 'FORMAT']), value: buildStringToken(ctx, format as CstToken) }));
			}
			continue;
		}
		const value = parts[parts.length - 1];
		const encoding = findNode(item, 'encoding_name');
		let optionValue: OptionValue;
		if (encoding !== null) optionValue = createNodeOf(encoding, { kind: 'optionWord', word: encodingNameOf(ctx, encoding) });
		else if (isTokenPart(value, 'TEXT_STRING')) optionValue = buildStringToken(ctx, value);
		else if (first === 'IGNORE') optionValue = buildNumber(ctx, parts[1], parts[1] as CstToken, false);
		else optionValue = createNodeOf(value, { kind: 'optionWord', word: value.type === 'token' ? textOf(ctx, value) : nameOf(ctx, value) });
		const name = first === 'IGNORE' ? camelCase(['IGNORE', words[words.length - 1]]) : optionNameOf(words.filter((word) => word !== 'ON' && word !== 'OFF'));
		options.push(createNodeOf(item, { kind: 'definitionOption', name, value: optionValue }));
	}
	return options;
}

/** One `definition_option`. `=` and `:=` add nothing. */
export function buildDefinitionOption(ctx: BuildContext, node: CstNode): DefinitionOption {
	const parts = partsOf(node);
	const nameNode = findNode(node, 'option_name');
	if (nameNode !== null) {
		const words = allTokens(nameNode).map((token) => token.kind);
		return createNodeOf(node, { kind: 'definitionOption', name: optionNameOf(words), value: buildOptionValue(ctx, nodeOf(node, 'option_value')) });
	}
	const first = parts[0] as CstToken;
	switch (first.kind) {
		case 'STORAGE':
			return createNodeOf(node, { kind: 'definitionOption', name: 'storage', value: createNodeOf(parts[1], { kind: 'optionWord', word: textOf(ctx, parts[1] as CstToken) }) });
		case 'START':
			return createNodeOf(node, { kind: 'definitionOption', name: 'startTransaction', value: null });
		case 'WAIT':
			return createNodeOf(node, { kind: 'definitionOption', name: 'wait', value: null });
		case 'FILE_FORMAT': {
			const list = findNode(node, 'file_format_option_list');
			const open = parts.find((part) => isTokenPart(part, '(')) as CstToken;
			return createNodeOf(node, {
				kind: 'definitionOption',
				name: 'fileFormat',
				value: createNodeOfAt(node, open.start, node.end, { kind: 'fileFormat', options: list === null ? [] : buildFileFormatOptions(ctx, list) }),
			});
		}
		case 'FILES': {
			const open = parts.find((part) => isTokenPart(part, '(')) as CstToken;
			const files = nodesOf(node, 'file_specification').map((file) =>
				createNodeOf(file, {
					kind: 'fileSpecification',
					attributes: nodesOf(file, 'file_attribute').map((attribute) => {
						const attributeParts = partsOf(attribute);
						const value = attributeParts[attributeParts.length - 1] as CstToken;
						const optionValue: OptionValue =
							value.kind === 'TEXT_STRING' ? buildStringToken(ctx, value) : value.kind === 'DEFAULT' ? createNodeOf(value, { kind: 'default' }) : buildNumber(ctx, value, value, false);
						return createNodeOf(attribute, { kind: 'definitionOption', name: camelCase([(attributeParts[0] as CstToken).kind]), value: optionValue });
					}),
				}),
			);
			return createNodeOf(node, { kind: 'definitionOption', name: 'files', value: createNodeOfAt(node, open.start, node.end, { kind: 'fileList', files }) });
		}
	}
	throw unexpectedNode(node);
}

/** The options of `definition_option_list`, in the written order. A comma between two options adds nothing. */
export function buildDefinitionOptions(ctx: BuildContext, node: CstNode | null): DefinitionOption[] {
	return node === null ? [] : nodesOf(node, 'definition_option').map((item) => buildDefinitionOption(ctx, item));
}

/** The current time of DEFAULT and ON UPDATE: CURRENT_TIMESTAMP, LOCALTIME, LOCALTIMESTAMP and NOW, with the precision. */
function buildCurrentTime(ctx: BuildContext, node: CstNode): FunctionCall {
	const parts = partsOf(node);
	const precision = parts.find((part) => isTokenPart(part, 'NUM'));
	return createNodeOf(node, {
		kind: 'functionCall',
		name: [nameOfToken(ctx, parts[0] as CstToken)],
		arguments: precision === undefined ? [] : [buildNumber(ctx, precision, precision as CstToken, false)],
		hasStar: false,
		isDistinct: false,
		orderBy: [],
		over: null,
		separator: null,
		characterSet: null,
		nullTreatment: null,
		isFromLast: false,
	});
}

/** The value of DEFAULT: a literal, a signed number, an expression in parentheses, a parameter or the current time. */
function buildDefault(ctx: BuildContext, node: CstNode): { expression: Expression; isExpression: boolean } {
	const time = findNode(node, 'current_time_value');
	if (time !== null) return { expression: buildCurrentTime(ctx, time), isExpression: false };
	const literal = nodeOf(node, 'literal_default');
	const parts = partsOf(literal);
	const first = parts[0];
	if (isNodePart(first, 'constant')) return { expression: buildConstant(ctx, first), isExpression: false };
	if (isTokenPart(first, '-', '+')) return { expression: buildNumber(ctx, literal, parts[1] as CstToken, first.kind === '-'), isExpression: false };
	if (isTokenPart(first, '(')) return { expression: buildExpression(ctx, nodeOf(literal, 'expression')), isExpression: true };
	if (isTokenPart(first, 'PARAM_MARKER')) return { expression: createNodeOf(literal, { kind: 'parameter', number: ctx.parameters.get(first.start) ?? 0 }), isExpression: false };
	throw unexpectedNode(literal);
}

/** The items of `key_part_list`: a column with an optional prefix length, or `(expression)`, with a direction. */
function buildKeyParts(ctx: BuildContext, node: CstNode): IndexElement[] {
	return nodesOf(node, 'key_part').map((part) => {
		const parts = partsOf(part);
		const direction = parts.find((item) => isTokenPart(item, 'ASC', 'DESC'));
		const identifier = findNode(part, 'identifier');
		const size = findNode(part, 'type_size');
		return createNodeOfAt(part, part.start, endOfParts(part, parts), {
			kind: 'indexElement',
			column: identifier === null ? null : nameOf(ctx, identifier),
			expression: identifier === null ? buildExpression(ctx, nodeOf(part, 'expression')) : null,
			direction: direction === undefined ? null : direction.kind === 'DESC' ? 'desc' : 'asc',
			length: size === null ? null : buildTypeLength(ctx, size),
		});
	});
}

function referentialActionOf(node: CstNode): ReferentialAction {
	const words = tokensOf(node).map((token) => token.kind);
	if (words.includes('RESTRICT')) return 'restrict';
	if (words.includes('CASCADE')) return 'cascade';
	if (words.includes('NULL')) return 'setNull';
	if (words.includes('SET') && words.includes('DEFAULT')) return 'setDefault';
	return 'noAction';
}

function matchOf(node: CstNode): 'full' | 'partial' | 'simple' | null {
	const words = tokensOf(node).map((token) => token.kind);
	return words.includes('FULL') ? 'full' : words.includes('PARTIAL') ? 'partial' : words.includes('SIMPLE') ? 'simple' : null;
}

/** The actions of ON DELETE and ON UPDATE. Of two actions for the same event, the last decides. */
function actionsOf(actions: readonly CstNode[]): { onUpdate: ReferentialAction; onDelete: ReferentialAction } {
	const result: { onUpdate: ReferentialAction; onDelete: ReferentialAction } = { onUpdate: 'noAction', onDelete: 'noAction' };
	for (const action of actions) {
		if (tokensOf(action)[1].kind === 'DELETE') result.onDelete = referentialActionOf(action);
		else result.onUpdate = referentialActionOf(action);
	}
	return result;
}

function isConstraintOf<K extends ColumnConstraint['kind']>(constraint: ColumnConstraint, kind: K): constraint is Extract<ColumnConstraint, { readonly kind: K }> {
	return constraint.kind === kind;
}

const columnFormats: Readonly<Record<string, ColumnFormat['format']>> = { FIXED: 'fixed', DYNAMIC: 'dynamic', DEFAULT: 'default' };
const columnStorages: Readonly<Record<string, ColumnStorage['storage']>> = { DISK: 'disk', MEMORY: 'memory', DEFAULT: 'default' };

/** The value of a keyword of the attribute from the table of its values. */
function wordOf<T>(values: Readonly<Record<string, T>>, attribute: CstNode, part: CstElement): T {
	const value = part.type === 'token' ? values[part.kind] : undefined;
	if (value === undefined) throw unexpectedNode(attribute);
	return value;
}

function constraintNameOf(ctx: BuildContext, node: CstNode): string | null {
	const constraint = findNode(node, 'constraint_name');
	const name = constraint === null ? null : findNode(constraint, 'identifier');
	return name === null ? null : nameOf(ctx, name);
}

/** The attributes of a column. An attribute that changes the one before it, such as ENFORCED, replaces that one with a wider range. */
function buildColumnAttributes(ctx: BuildContext, list: CstNode | null): { constraints: ColumnConstraint[]; collation: string[] | null } {
	const constraints: ColumnConstraint[] = [];
	let collation: string[] | null = null;
	const replaceLast = <K extends ColumnConstraint['kind']>(kind: K, attribute: CstNode, change: (constraint: Extract<ColumnConstraint, { readonly kind: K }>) => Extract<ColumnConstraint, { readonly kind: K }>): void => {
		for (let index = constraints.length - 1; index >= 0; index--) {
			const constraint = constraints[index];
			if (!isConstraintOf(constraint, kind)) continue;
			const changed = change(constraint);
			constraints[index] = createNodeAt<Extract<ColumnConstraint, { readonly kind: K }>>(changed.cst, changed.start, attribute.end, changed);
			return;
		}
		throw unexpectedNode(attribute);
	};
	for (const attribute of list === null ? [] : nodesOf(list, 'column_attribute')) {
		const parts = partsOf(attribute);
		const first = parts[0];
		if (isNodePart(first, 'not_keyword')) {
			const word = (parts[1] as CstToken).kind;
			if (word === 'NULL') constraints.push(createNodeOf(attribute, { kind: 'columnNotNull' }));
			else if (word === 'SECONDARY') constraints.push(createNodeOf(attribute, { kind: 'columnSecondaryExclusion' }));
			else replaceLast('columnCheck', attribute, (check) => ({ ...check, isEnforced: false }));
			continue;
		}
		if (isNodePart(first, 'on_action_clause')) {
			const time = findNode(first, 'current_time_value');
			if (time !== null) constraints.push(createNodeOf(attribute, { kind: 'columnOnUpdate', expression: buildCurrentTime(ctx, time) }));
			else {
				const action = referentialActionOf(first);
				const isDelete = tokensOf(first)[1].kind === 'DELETE';
				replaceLast('columnForeignKey', attribute, (key) => ({ ...key, ...(isDelete ? { onDelete: action } : { onUpdate: action }) }));
			}
			continue;
		}
		if (isNodePart(first, 'references_clause')) {
			const keys = findNode(first, 'key_part_list');
			constraints.push(
				createNodeOf(attribute, {
					kind: 'columnForeignKey',
					table: qualifiedNameOf(ctx, nodeOf(first, 'qualified_name')),
					columns: keys === null ? [] : buildKeyParts(ctx, keys),
					match: matchOf(first),
					onUpdate: 'noAction',
					onDelete: 'noAction',
				}),
			);
			continue;
		}
		if (isNodePart(first, 'constraint_name') || isTokenPart(first, 'CHECK')) {
			constraints.push(createNodeOf(attribute, { kind: 'columnCheck', name: constraintNameOf(ctx, attribute), expression: buildExpression(ctx, nodeOf(attribute, 'expression')), isEnforced: true }));
			continue;
		}
		if (first.type !== 'token') throw unexpectedNode(attribute);
		switch (first.kind) {
			case 'NULL':
				constraints.push(createNodeOf(attribute, { kind: 'columnNull' }));
				break;
			case 'ENFORCED':
				replaceLast('columnCheck', attribute, (check) => ({ ...check, isEnforced: true }));
				break;
			case 'DEFAULT':
				constraints.push(createNodeOf(attribute, { kind: 'columnDefault', ...buildDefault(ctx, nodeOf(attribute, 'default_value')) }));
				break;
			case 'AUTO_INCREMENT':
				constraints.push(createNodeOf(attribute, { kind: 'columnAutoIncrement' }));
				break;
			case 'SERIAL':
				// The manual: SERIAL DEFAULT VALUE is an alias for NOT NULL AUTO_INCREMENT UNIQUE.
				constraints.push(createNodeOf(attribute, { kind: 'columnNotNull' }), createNodeOf(attribute, { kind: 'columnAutoIncrement' }), createNodeOf(attribute, { kind: 'columnUnique' }));
				break;
			case 'UNIQUE':
				constraints.push(createNodeOf(attribute, { kind: 'columnUnique' }));
				break;
			case 'PRIMARY':
			case 'KEY':
				constraints.push(createNodeOf(attribute, { kind: 'columnPrimaryKey' }));
				break;
			case 'COMMENT':
				constraints.push(createNodeOf(attribute, { kind: 'columnComment', comment: buildStringConstant(ctx, nodeOf(attribute, 'string_constant')) }));
				break;
			case 'COLLATE':
				collation = [encodingNameOf(ctx, nodeOf(attribute, 'encoding_name'))];
				break;
			case 'COLUMN_FORMAT':
				constraints.push(createNodeOf(attribute, { kind: 'columnFormat', format: wordOf(columnFormats, attribute, parts[1]) }));
				break;
			case 'ENGINE_ATTRIBUTE':
			case 'SECONDARY_ENGINE_ATTRIBUTE':
				constraints.push(createNodeOf(attribute, { kind: 'columnEngineAttribute', isSecondary: first.kind === 'SECONDARY_ENGINE_ATTRIBUTE', value: buildStringConstant(ctx, nodeOf(attribute, 'string_constant')) }));
				break;
			case 'STORAGE':
				constraints.push(createNodeOf(attribute, { kind: 'columnStorage', storage: wordOf(columnStorages, attribute, parts[1]) }));
				break;
			case 'VISIBLE':
			case 'INVISIBLE':
				constraints.push(createNodeOf(attribute, { kind: 'columnVisibility', isVisible: first.kind === 'VISIBLE' }));
				break;
			case 'GENERATED':
			case 'AS':
				constraints.push(createNodeOf(attribute, { kind: 'columnGenerated', expression: buildExpression(ctx, nodeOf(attribute, 'expression')), storage: 'virtual' }));
				break;
			case 'VIRTUAL':
			case 'STORED':
				replaceLast('columnGenerated', attribute, (generated) => ({ ...generated, storage: first.kind === 'STORED' ? 'stored' : 'virtual' }));
				break;
			case 'SRID': {
				const value = parts[1] as CstToken;
				const srid = value.kind === 'NUM' ? buildNumber(ctx, value, value, false) : buildBinaryValue(ctx, value, [value]);
				if (srid.kind === 'bitValueLiteral') throw unexpectedNode(attribute);
				constraints.push(createNodeOf(attribute, { kind: 'columnSrid', srid }));
				break;
			}
			case 'MASKING':
				constraints.push(createNodeOf(attribute, { kind: 'columnMaskingPolicy', policy: nameOf(ctx, nodeOf(attribute, 'identifier')) }));
				break;
			default:
				throw unexpectedNode(attribute);
		}
	}
	return { constraints, collation };
}

export function buildColumnDefinition(ctx: BuildContext, node: CstNode): ColumnDefinition {
	const { constraints, collation } = buildColumnAttributes(ctx, findNode(node, 'column_attribute_list'));
	return createNodeOf(node, { kind: 'columnDefinition', name: nameOf(ctx, nodeOf(node, 'identifier')), type: buildDataType(ctx, nodeOf(node, 'data_type')), collation, constraints });
}

/** The index method and the options of an index. `TYPE` is `USING`, and of several methods, the last decides. */
function indexPropertiesOf(ctx: BuildContext, nameAndType: CstNode | null, optionList: CstNode | null) {
	let method: 'btree' | 'hash' | 'rtree' | null = null;
	const options: DefinitionOption[] = [];
	let parser: string | null = null;
	let isVisible = true;
	const readMethod = (node: CstNode | null): void => {
		const index = node === null ? null : findNode(node, 'index_method');
		if (index !== null) method = tokensOf(index)[0].kind.toLowerCase() as 'btree' | 'hash' | 'rtree';
	};
	readMethod(nameAndType === null ? null : (findNode(nameAndType, 'index_type') ?? nameAndType));
	for (const option of optionList === null ? [] : nodesOf(optionList, 'index_option')) {
		const first = partsOf(option)[0];
		if (isNodePart(first, 'definition_option')) options.push(buildDefinitionOption(ctx, first));
		else if (isNodePart(first, 'index_type')) readMethod(first);
		else if (isTokenPart(first, 'WITH')) parser = nameOf(ctx, nodeOf(option, 'identifier'));
		else isVisible = isTokenPart(first, 'VISIBLE');
	}
	return { method, options, parser, isVisible };
}

function indexNameOf(ctx: BuildContext, node: CstNode | null): string | null {
	const name = node === null ? null : findNode(node, 'identifier');
	return name === null ? null : nameOf(ctx, name);
}

function buildTableConstraint(ctx: BuildContext, node: CstNode): TableConstraint {
	const parts = partsOf(node);
	const words = parts.filter((part): part is CstToken => part.type === 'token').map((token) => token.kind);
	const keyword = words[0];
	const nameAndType = findNode(node, 'index_name_and_type');
	const keys = findNode(node, 'key_part_list');
	const columns = keys === null ? [] : buildKeyParts(ctx, keys);
	const properties = () => indexPropertiesOf(ctx, nameAndType, findNode(node, 'index_option_list'));
	switch (keyword) {
		case 'INDEX':
		case 'KEY':
			return createNodeOf(node, { kind: 'indexConstraint', indexType: 'index', name: indexNameOf(ctx, nameAndType), columns, ...properties() });
		case 'FULLTEXT':
		case 'SPATIAL':
			return createNodeOf(node, { kind: 'indexConstraint', indexType: keyword === 'FULLTEXT' ? 'fulltext' : 'spatial', name: indexNameOf(ctx, node), columns, ...properties() });
		case 'PRIMARY':
			return createNodeOf(node, { kind: 'primaryKeyConstraint', name: constraintNameOf(ctx, node), columns, ...properties() });
		case 'UNIQUE':
			return createNodeOf(node, { kind: 'uniqueConstraint', name: constraintNameOf(ctx, node), indexName: indexNameOf(ctx, nameAndType), columns, ...properties() });
		case 'FOREIGN': {
			const references = nodeOf(node, 'references_clause');
			const referencedKeys = findNode(references, 'key_part_list');
			return createNodeOf(node, {
				kind: 'foreignKeyConstraint',
				name: constraintNameOf(ctx, node),
				indexName: indexNameOf(ctx, node),
				columns,
				referencedTable: qualifiedNameOf(ctx, nodeOf(references, 'qualified_name')),
				referencedColumns: referencedKeys === null ? [] : buildKeyParts(ctx, referencedKeys),
				match: matchOf(references),
				...actionsOf(nodesOf(node, 'on_action_clause')),
			});
		}
		case 'CHECK':
			return createNodeOf(node, {
				kind: 'checkConstraint',
				name: constraintNameOf(ctx, node),
				expression: buildExpression(ctx, nodeOf(node, 'expression')),
				isEnforced: !(words.includes('ENFORCED') && findNode(node, 'not_keyword') !== null),
			});
	}
	throw unexpectedNode(node);
}

export function buildTableElements(ctx: BuildContext, node: CstNode | null): TableElement[] {
	return (node === null ? [] : nodesOf(node, 'table_element')).map((element) => {
		const child = element.children[0] as CstNode;
		return child.kind === 'column_definition' ? buildColumnDefinition(ctx, child) : buildTableConstraint(ctx, child);
	});
}

function buildPartitionMethod(ctx: BuildContext, node: CstNode): PartitionMethod {
	const hash = findNode(node, 'hash_partition_method') ?? node;
	const words = tokensOf(hash).map((token) => token.kind);
	const expression = findNode(hash, 'bounded_expression');
	const names = findNode(hash, 'name_list_in_parentheses') ?? findNode(hash, 'name_list');
	const algorithm = words.includes('ALGORITHM') ? tokensOf(hash).find((token) => token.kind === 'NUM') : undefined;
	const method = words.includes('HASH') ? 'hash' : words.includes('KEY') ? 'key' : words.includes('RANGE') ? 'range' : 'list';
	return createNodeOf(hash, {
		kind: 'partitionMethod',
		method,
		isLinear: words.includes('LINEAR'),
		expression: expression === null ? null : buildExpression(ctx, expression),
		columns: names === null ? [] : nameListOf(ctx, names),
		algorithm: algorithm === undefined ? null : Number(textOf(ctx, algorithm)),
	});
}

function countAfter(ctx: BuildContext, parts: readonly CstElement[], keyword: string): number | null {
	const index = parts.findIndex((part) => isTokenPart(part, keyword));
	return index < 0 ? null : Number(textOf(ctx, parts[index + 1] as CstToken));
}

function buildPartitionDefinition(ctx: BuildContext, node: CstNode): PartitionDefinition {
	const values = findNode(node, 'partition_values');
	const options = findNode(node, 'partition_option_list');
	const optionsOf = (list: CstNode | null) => (list === null ? [] : nodesOf(list, 'definition_option').map((option) => buildDefinitionOption(ctx, option)));
	return createNodeOf(node, {
		kind: 'partitionDefinition',
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		values:
			values === null
				? null
				: createNodeOf(values, {
						kind: 'partitionValues',
						operator: tokensOf(values).some((token) => token.kind === 'LESS') ? 'lessThan' : 'in',
						values: partsOf(values).flatMap((part): (Expression | MaxValue)[] => {
							if (isTokenPart(part, 'MAXVALUE')) return [createNodeOf(part, { kind: 'maxValue' })];
							if (!isNodePart(part, 'partition_value')) return [];
							const value = part.children[0];
							return value.type === 'token' ? [createNodeOf(part, { kind: 'maxValue' })] : [buildExpression(ctx, value)];
						}),
					}),
		options: optionsOf(options),
		subpartitions: nodesOf(node, 'subpartition_definition').map((item) =>
			createNodeOf(item, { kind: 'subpartitionDefinition', name: nameOf(ctx, nodeOf(item, 'identifier')), options: optionsOf(findNode(item, 'partition_option_list')) }),
		),
	});
}

export function buildPartitionClause(ctx: BuildContext, node: CstNode | null): PartitionBy | null {
	if (node === null) return null;
	const parts = partsOf(node);
	const subMethod = parts.findIndex((part) => isTokenPart(part, 'SUBPARTITION'));
	const definitions = findNode(node, 'partition_definition_list');
	return createNodeOf(node, {
		kind: 'partitionBy',
		method: buildPartitionMethod(ctx, nodeOf(node, 'partition_method')),
		partitionCount: countAfter(ctx, parts, 'PARTITIONS'),
		subpartitionMethod: subMethod < 0 ? null : buildPartitionMethod(ctx, nodeOf(node, 'hash_partition_method')),
		subpartitionCount: countAfter(ctx, parts, 'SUBPARTITIONS'),
		partitions: definitions === null ? [] : nodesOf(definitions, 'partition_definition').map((item) => buildPartitionDefinition(ctx, item)),
	});
}

export function buildCreateTable(ctx: BuildContext, node: CstNode): CreateTable | CreateTableAs | CreateTableLike {
	const head = tokensOf(node).map((token) => token.kind);
	const body = nodeOf(node, 'create_table_body');
	const properties = {
		isTemporary: head.includes('TEMPORARY'),
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		hasIfNotExists: findNode(node, 'if_not_exists_clause') !== null,
	};
	const like = findNode(body, 'qualified_name');
	if (like !== null) return createNodeOf(node, { kind: 'createTableLike', ...properties, table: qualifiedNameOf(ctx, like) });
	const fields = {
		...properties,
		isExternal: head.includes('EXTERNAL'),
		elements: buildTableElements(ctx, findNode(body, 'table_element_list')),
		options: buildDefinitionOptions(ctx, findNode(body, 'definition_option_list')),
		partitionBy: buildPartitionClause(ctx, findNode(body, 'partition_clause')),
	};
	const query = findNode(body, 'table_query');
	if (query === null) return createNodeOf(node, { kind: 'createTable', ...fields });
	const duplicates = tokensOf(query).find((token) => token.kind === 'IGNORE' || token.kind === 'REPLACE');
	return createNodeOf(node, {
		kind: 'createTableAs',
		...fields,
		query: buildSelectStatement(ctx, nodeOf(query, 'select_statement')),
		duplicates: duplicates === undefined ? null : duplicates.kind === 'IGNORE' ? 'ignore' : 'replace',
	});
}

