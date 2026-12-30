import { clausesOfKind, firstClause, lastClause } from '../../../../../shared/ast/clauses.ts';
import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import { createNodeAt, matchProduction, tokensOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstElement, CstToken } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	createNodeOf,
	createNodeOfAt,
	endOfParts,
	findNode,
	isNodePart,
	isTokenPart,
	nodeOf,
	nodePartsOf,
	partsOf,
	tokenPartsOf,
	wordsOf,
} from '../cst.ts';
import type { Expression, FunctionCall } from '../types/expressions.ts';
import type { IndexElement } from '../types/queries.ts';
import type {
	AlterColumnAttribute,
	AlterTable,
	AlterTableAction,
	ColumnClause,
	ColumnDefault,
	ColumnDefinition,
	ColumnPosition,
	CreateIndex,
	CreateTable,
	CreateTableAs,
	CreateTableLike,
	DefinitionOption,
	MaxValue,
	OptionValue,
	PartitionBy,
	PartitionDefinition,
	PartitionMaintenance,
	PartitionMethod,
	ReferentialAction,
	TableConstraint,
} from '../types/tables.ts';
import { buildBinaryValue, buildColumnReference, buildConstant, buildExpression, buildNumber } from './expressions.ts';
import {
	buildStringConstant,
	buildStringToken,
	encodingNameOf,
	nameListOf,
	nameOf,
	nameOfToken,
	qualifiedNameOf,
} from './names.ts';
import { buildExportOptions, buildSelectStatement } from './queries.ts';
import { buildDataType, buildTypeLength } from './types.ts';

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
export function optionNameOf(words: readonly string[]): string {
	const rest = words[0] === 'DEFAULT' && words.length > 1 ? words.slice(1) : words;
	return optionSynonyms[rest.join(' ')] ?? camelCase(rest);
}

export function buildOptionValue(ctx: BuildContext, node: CstNodes['option_value']): OptionValue {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'identifier':
			return createNodeOf(node, { kind: 'optionWord', word: nameOf(ctx, matched.children[0]) });
		case 'string_constant':
			return buildStringConstant(ctx, matched.children[0]);
		case 'NUM':
		case 'DECIMAL_NUMBER':
		case 'FLOAT_NUMBER':
			return buildNumber(ctx, node, matched.children[0], false);
		case '- NUM':
		case '- DECIMAL_NUMBER':
		case '- FLOAT_NUMBER':
		case '+ NUM':
		case '+ DECIMAL_NUMBER':
		case '+ FLOAT_NUMBER':
			return buildNumber(ctx, node, matched.children[1], matched.children[0].kind === '-');
		case 'HEX_NUMBER':
			return buildBinaryValue(ctx, node, [matched.children[0]]);
		case 'DEFAULT':
			return createNodeOf(node, { kind: 'default' });
		case 'NULL':
			return createNodeOf(node, { kind: 'nullLiteral' });
		case 'ON':
		case 'BINARY':
			return createNodeOf(node, { kind: 'optionWord', word: textOf(ctx.source, matched.children[0]) });
		case '( option_value_optional_list )':
			return createNodeOf(node, {
				kind: 'optionTables',
				tables: nodePartsOf(node, 'qualified_name').map((name) => qualifiedNameOf(ctx, name)),
			});
	}
}

/** The options of FIELDS and COLUMNS in FILE_FORMAT: the export options, and then the formats of the dates and the times. */
function buildFieldOptions(ctx: BuildContext, node: CstNodes['file_format_option']): DefinitionOption[] {
	const options = buildExportOptions(ctx, node).map((option) =>
		createNodeOf(option.cst, {
			kind: 'definitionOption',
			name: camelCase([option.clause, option.option]),
			value: option.value,
		})
	);
	const tokens = tokenPartsOf(node);
	for (const [index, format] of tokens.entries()) {
		if (format.kind !== 'STRING_LITERAL') continue;
		const type = tokens[index - 2];
		options.push(
			createNodeOfAt(node, type.start, format.end, {
				kind: 'definitionOption',
				name: camelCase(['FIELDS', type.kind, 'FORMAT']),
				value: buildStringToken(ctx, format),
			}),
		);
	}
	return options;
}

/** An option of FILE_FORMAT. FIELDS and COLUMNS hold several options. */
function buildFileFormatOption(ctx: BuildContext, node: CstNodes['file_format_option']): DefinitionOption[] {
	const createOption = (
		name: string,
		value: OptionValue,
	): DefinitionOption[] => [createNodeOf(node, { kind: 'definitionOption', name, value })];
	const createWord = (cst: CstElement, word: string): OptionValue => createNodeOf(cst, { kind: 'optionWord', word });
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'FORMAT identifier':
		case 'COMPRESSION identifier':
			return createOption(
				optionNameOf([matched.children[0].kind]),
				createWord(matched.children[1], nameOf(ctx, matched.children[1])),
			);
		case 'FORMAT STRING_LITERAL':
		case 'COMPRESSION STRING_LITERAL':
			return createOption(optionNameOf([matched.children[0].kind]), buildStringToken(ctx, matched.children[1]));
		case 'CHARACTER SET encoding_name':
		case 'CHAR SET encoding_name':
			return createOption('characterSet', createWord(matched.children[2], encodingNameOf(ctx, matched.children[2])));
		case 'CHARSET encoding_name':
			return createOption('characterSet', createWord(matched.children[1], encodingNameOf(ctx, matched.children[1])));
		case 'HEADER ON':
		case 'HEADER OFF':
			return createOption('header', createWord(matched.children[1], textOf(ctx.source, matched.children[1])));
		case 'FIELDS file_format_option_choice_list':
		case 'COLUMNS file_format_option_choice_list':
			return buildFieldOptions(ctx, matched);
		case 'LINES TERMINATED BY STRING_LITERAL':
			return createOption('linesTerminatedBy', buildStringToken(ctx, matched.children[3]));
		case 'IGNORE NUM LINES':
		case 'IGNORE NUM ROWS':
			return createOption(
				camelCase(['IGNORE', matched.children[2].kind]),
				buildNumber(ctx, matched.children[1], matched.children[1], false),
			);
	}
}

/** One `definition_option`. `=` and `:=` add nothing. */
export function buildDefinitionOption(ctx: BuildContext, node: CstNodes['definition_option']): DefinitionOption {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'option_name definition_option_optional_equals_sign option_value':
			return createNodeOf(node, {
				kind: 'definitionOption',
				name: optionNameOf(tokensOf(matched.children[0]).map((token) => token.kind)),
				value: buildOptionValue(ctx, matched.children[2]),
			});
		case 'STORAGE DISK':
		case 'STORAGE MEMORY':
			return createNodeOf(node, {
				kind: 'definitionOption',
				name: 'storage',
				value: createNodeOf(matched.children[1], { kind: 'optionWord', word: textOf(ctx.source, matched.children[1]) }),
			});
		case 'START TRANSACTION':
			return createNodeOf(node, { kind: 'definitionOption', name: 'startTransaction', value: null });
		case 'WAIT':
			return createNodeOf(node, { kind: 'definitionOption', name: 'wait', value: null });
		case 'FILE_FORMAT definition_option_optional_equals_sign ( definition_option_optional_file_format_option_list )': {
			const list = matched.children[3].children[0];
			return createNodeOf(node, {
				kind: 'definitionOption',
				name: 'fileFormat',
				value: createNodeOfAt(node, matched.children[2].start, node.end, {
					kind: 'fileFormat',
					options: list === undefined
						? []
						: nodePartsOf(list, 'file_format_option').flatMap((option) => buildFileFormatOption(ctx, option)),
				}),
			});
		}
		case 'FILES definition_option_optional_equals_sign ( definition_option_file_specification_list )': {
			const files = nodePartsOf(matched, 'file_specification').map((file) =>
				createNodeOf(file, {
					kind: 'fileSpecification',
					attributes: nodePartsOf(file, 'file_attribute').map((attribute) => buildFileAttribute(ctx, attribute)),
				})
			);
			return createNodeOf(node, {
				kind: 'definitionOption',
				name: 'files',
				value: createNodeOfAt(node, matched.children[2].start, node.end, { kind: 'fileList', files }),
			});
		}
	}
}

function buildFileAttribute(ctx: BuildContext, node: CstNodes['file_attribute']): DefinitionOption {
	const [word, , value] = node.children;
	const optionValue: OptionValue = value.kind === 'STRING_LITERAL'
		? buildStringToken(ctx, value)
		: value.kind === 'DEFAULT'
		? createNodeOf(value, { kind: 'default' })
		: buildNumber(ctx, value, value, false);
	return createNodeOf(node, { kind: 'definitionOption', name: camelCase([word.kind]), value: optionValue });
}

/** The options of `definition_option_list`, in the written order. A comma between two options adds nothing. */
export function buildDefinitionOptions(
	ctx: BuildContext,
	node: CstNodes['definition_option_list'] | null,
): DefinitionOption[] {
	return node === null ? [] : nodePartsOf(node, 'definition_option').map((item) => buildDefinitionOption(ctx, item));
}

/** The current time of DEFAULT and ON UPDATE: CURRENT_TIMESTAMP, LOCALTIME, LOCALTIMESTAMP and NOW, with the precision. */
function buildCurrentTime(ctx: BuildContext, node: CstNodes['current_time_value']): FunctionCall {
	const precision = tokenPartsOf(node).find((token) => token.kind === 'NUM');
	return createNodeOf(node, {
		kind: 'functionCall',
		name: [nameOfToken(ctx, node.children[0])],
		arguments: precision === undefined ? [] : [buildNumber(ctx, precision, precision, false)],
		hasStar: false,
		isDistinct: false,
		orderBy: [],
		over: null,
		separator: null,
		characterSet: null,
		nullTreatment: null,
		isAbsentOnNull: false,
		isFromLast: false,
	});
}

/** The literal of DEFAULT: a constant, a signed number, an expression in parentheses or a parameter. */
function buildLiteralDefault(
	ctx: BuildContext,
	node: CstNodes['literal_default'],
): { expression: Expression; isExpression: boolean } {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'constant':
			return { expression: buildConstant(ctx, matched.children[0]), isExpression: false };
		case '( expression )':
			return { expression: buildExpression(ctx, matched.children[1]), isExpression: true };
		case 'PARAM_MARKER':
			return {
				expression: createNodeOf(node, { kind: 'parameter', number: ctx.parameters.get(matched.start) ?? 0 }),
				isExpression: false,
			};
		default:
			return {
				expression: buildNumber(ctx, node, matched.children[1], matched.children[0].kind === '-'),
				isExpression: false,
			};
	}
}

/** The items of `key_part_list`: a column with an optional prefix length, or `(expression)`, with a direction. */
function buildKeyParts(ctx: BuildContext, node: CstNodes['key_part_list']): IndexElement[] {
	return nodePartsOf(node, 'key_part').map((part) => {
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

function referentialActionOf(node: CstNodes['on_action_clause']): ReferentialAction {
	const words = tokenPartsOf(node).map((token) => token.kind);
	if (words.includes('RESTRICT')) return 'restrict';
	if (words.includes('CASCADE')) return 'cascade';
	if (words.includes('NULL')) return 'setNull';
	if (words.includes('SET') && words.includes('DEFAULT')) return 'setDefault';
	return 'noAction';
}

function matchOf(node: CstNodes['references_clause']): 'full' | 'partial' | 'simple' | null {
	const words = tokenPartsOf(node).map((token) => token.kind);
	return words.includes('FULL')
		? 'full'
		: words.includes('PARTIAL')
		? 'partial'
		: words.includes('SIMPLE')
		? 'simple'
		: null;
}

/** The actions of ON DELETE and ON UPDATE. Of two actions for the same event, the last decides. */
function actionsOf(
	actions: readonly CstNodes['on_action_clause'][],
): { onUpdate: ReferentialAction; onDelete: ReferentialAction } {
	const result: { onUpdate: ReferentialAction; onDelete: ReferentialAction } = {
		onUpdate: 'noAction',
		onDelete: 'noAction',
	};
	for (const action of actions) {
		if (tokenPartsOf(action)[1].kind === 'DELETE') result.onDelete = referentialActionOf(action);
		else result.onUpdate = referentialActionOf(action);
	}
	return result;
}

function isClauseOf<K extends ColumnClause['kind']>(
	clause: ColumnClause,
	kind: K,
): clause is Extract<ColumnClause, { readonly kind: K }> {
	return clause.kind === kind;
}

const columnFormats = { FIXED: 'fixed', DYNAMIC: 'dynamic', DEFAULT: 'default' } as const satisfies Record<
	string,
	ColumnDefinition['format']
>;
const columnStorages = { DISK: 'disk', MEMORY: 'memory', DEFAULT: 'default' } as const satisfies Record<
	string,
	ColumnDefinition['storage']
>;

function constraintNameOf(ctx: BuildContext, node: CstNodes['column_attribute' | 'table_constraint']): string | null {
	const constraint = findNode(node, 'constraint_name');
	const name = constraint === null ? null : findNode(constraint, 'identifier');
	return name === null ? null : nameOf(ctx, name);
}

/** The attributes of a column. The last one of a repeated attribute counts. An attribute that changes the one before it, such as ENFORCED, replaces that one with a wider range. */
function buildColumnAttributes(
	ctx: BuildContext,
	list: CstNodes['column_attribute_list'] | null,
): Omit<ColumnDefinition, 'kind' | 'start' | 'end' | 'cst' | 'name' | 'type'> {
	const clauses: ColumnClause[] = [];
	let collation: string[] | null = null;
	let isAutoIncrement = false;
	let comment: ColumnDefinition['comment'] = null;
	let format: ColumnDefinition['format'] = null;
	let storage: ColumnDefinition['storage'] = null;
	let engineAttribute: ColumnDefinition['engineAttribute'] = null;
	let secondaryEngineAttribute: ColumnDefinition['secondaryEngineAttribute'] = null;
	let isVisible: boolean | null = null;
	let onUpdate: ColumnDefinition['onUpdate'] = null;
	let srid: ColumnDefinition['srid'] = null;
	let maskingPolicy: string | null = null;
	let isInSecondaryEngine = true;
	const replaceLast = <K extends ColumnClause['kind']>(
		kind: K,
		attribute: CstNodes['column_attribute'],
		change: (clause: Extract<ColumnClause, { readonly kind: K }>) => Extract<ColumnClause, { readonly kind: K }>,
	): void => {
		for (let index = clauses.length - 1; index >= 0; index--) {
			const clause = clauses[index];
			if (!isClauseOf(clause, kind)) continue;
			const changed = change(clause);
			clauses[index] = createNodeAt<Extract<ColumnClause, { readonly kind: K }>>(
				changed.cst,
				changed.start,
				attribute.end,
				changed,
			);
			return;
		}
		throw unexpectedNode(attribute);
	};
	for (const attribute of list === null ? [] : nodePartsOf(list, 'column_attribute')) {
		const { text, matched } = matchProduction(ctx, attribute);
		switch (text) {
			case 'not_keyword NULL':
				clauses.push(createNodeOf(attribute, { kind: 'columnNotNull' }));
				break;
			case 'not_keyword SECONDARY':
				isInSecondaryEngine = false;
				break;
			case 'not_keyword ENFORCED':
				replaceLast('columnCheck', attribute, (check) => ({ ...check, isEnforced: false }));
				break;
			case 'ENFORCED':
				replaceLast('columnCheck', attribute, (check) => ({ ...check, isEnforced: true }));
				break;
			case 'NULL':
				clauses.push(createNodeOf(attribute, { kind: 'columnNull' }));
				break;
			case 'DEFAULT default_value': {
				const value = matched.children[1].children[0];
				const fields = value.kind === 'current_time_value'
					? { expression: buildCurrentTime(ctx, value), isExpression: false }
					: buildLiteralDefault(ctx, value);
				clauses.push(createNodeOf(attribute, { kind: 'columnDefault', ...fields }));
				break;
			}
			case 'on_action_clause': {
				const clause = matched.children[0];
				const time = findNode(clause, 'current_time_value');
				if (time !== null) onUpdate = buildCurrentTime(ctx, time);
				else {
					const action = referentialActionOf(clause);
					const isDelete = tokenPartsOf(clause)[1].kind === 'DELETE';
					replaceLast(
						'columnForeignKey',
						attribute,
						(key) => ({ ...key, ...(isDelete ? { onDelete: action } : { onUpdate: action }) }),
					);
				}
				break;
			}
			case 'AUTO_INCREMENT':
				isAutoIncrement = true;
				break;
			case 'SERIAL DEFAULT VALUE':
				// The manual: SERIAL DEFAULT VALUE is an alias for NOT NULL AUTO_INCREMENT UNIQUE.
				clauses.push(
					createNodeOf(attribute, { kind: 'columnNotNull' }),
					createNodeOf(attribute, { kind: 'columnUnique' }),
				);
				isAutoIncrement = true;
				break;
			case 'UNIQUE':
			case 'UNIQUE KEY':
				clauses.push(createNodeOf(attribute, { kind: 'columnUnique' }));
				break;
			case 'column_attribute_optional_PRIMARY KEY':
				clauses.push(createNodeOf(attribute, { kind: 'columnPrimaryKey' }));
				break;
			case 'COMMENT string_constant':
				comment = buildStringConstant(ctx, matched.children[1]);
				break;
			case 'COLLATE encoding_name':
				collation = [encodingNameOf(ctx, matched.children[1])];
				break;
			case 'COLUMN_FORMAT FIXED':
			case 'COLUMN_FORMAT DYNAMIC':
			case 'COLUMN_FORMAT DEFAULT':
				format = columnFormats[matched.children[1].kind];
				break;
			case 'ENGINE_ATTRIBUTE column_attribute_optional_equals_sign string_constant':
				engineAttribute = buildStringConstant(ctx, matched.children[2]);
				break;
			case 'SECONDARY_ENGINE_ATTRIBUTE column_attribute_optional_equals_sign string_constant':
				secondaryEngineAttribute = buildStringConstant(ctx, matched.children[2]);
				break;
			case 'STORAGE DISK':
			case 'STORAGE MEMORY':
			case 'STORAGE DEFAULT':
				storage = columnStorages[matched.children[1].kind];
				break;
			case 'VISIBLE':
			case 'INVISIBLE':
				isVisible = text === 'VISIBLE';
				break;
			case 'references_clause': {
				const clause = matched.children[0];
				const keys = findNode(clause, 'key_part_list');
				clauses.push(
					createNodeOf(attribute, {
						kind: 'columnForeignKey',
						table: qualifiedNameOf(ctx, nodeOf(clause, 'qualified_name')),
						columns: keys === null ? [] : buildKeyParts(ctx, keys),
						match: matchOf(clause),
						onUpdate: 'noAction',
						onDelete: 'noAction',
					}),
				);
				break;
			}
			case 'column_attribute_optional_constraint_name CHECK ( expression )':
				clauses.push(
					createNodeOf(attribute, {
						kind: 'columnCheck',
						name: constraintNameOf(ctx, attribute),
						expression: buildExpression(ctx, matched.children[3]),
						isEnforced: true,
					}),
				);
				break;
			case 'column_attribute_optional_GENERATED_ALWAYS AS ( expression )':
				clauses.push(
					createNodeOf(attribute, {
						kind: 'columnGenerated',
						expression: buildExpression(ctx, matched.children[3]),
						storage: 'virtual',
					}),
				);
				break;
			case 'VIRTUAL':
			case 'STORED':
				replaceLast(
					'columnGenerated',
					attribute,
					(generated) => ({ ...generated, storage: text === 'STORED' ? 'stored' : 'virtual' }),
				);
				break;
			case 'SRID NUM':
				srid = buildNumber(ctx, matched.children[1], matched.children[1], false);
				break;
			case 'SRID HEX_NUMBER': {
				const value = buildBinaryValue(ctx, matched.children[1], [matched.children[1]]);
				if (value.kind === 'bitValueLiteral') throw unexpectedNode(attribute);
				srid = value;
				break;
			}
			case 'MASKING POLICY identifier':
				maskingPolicy = nameOf(ctx, matched.children[2]);
				break;
		}
	}
	return {
		collation,
		default: lastClause(clauses, 'columnDefault'),
		generated: firstClause(clauses, 'columnGenerated'),
		notNull: firstClause(clauses, 'columnNotNull'),
		explicitNull: firstClause(clauses, 'columnNull'),
		checks: clausesOfKind(clauses, 'columnCheck'),
		primaryKey: firstClause(clauses, 'columnPrimaryKey'),
		unique: firstClause(clauses, 'columnUnique'),
		references: clausesOfKind(clauses, 'columnForeignKey'),
		isAutoIncrement,
		comment,
		format,
		storage,
		engineAttribute,
		secondaryEngineAttribute,
		isVisible,
		onUpdate,
		srid,
		maskingPolicy,
		isInSecondaryEngine,
	};
}

export function buildColumnDefinition(ctx: BuildContext, node: CstNodes['column_definition']): ColumnDefinition {
	return createNodeOf(node, {
		kind: 'columnDefinition',
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		type: buildDataType(ctx, nodeOf(node, 'data_type')),
		...buildColumnAttributes(ctx, findNode(node, 'column_attribute_list')),
	});
}

/** The index method and the options of an index. `TYPE` is `USING`, and of several methods, the last decides. */
function indexPropertiesOf(
	ctx: BuildContext,
	nameAndType: CstNodes['index_name_and_type' | 'index_type'] | null,
	optionList: CstNodes['index_option_list'] | null,
) {
	let method: 'btree' | 'hash' | 'rtree' | null = null;
	const options: DefinitionOption[] = [];
	let parser: string | null = null;
	let isVisible = true;
	const readMethod = (node: CstNodes['index_name_and_type' | 'index_type'] | null): void => {
		const index = node === null ? null : findNode(node, 'index_method');
		if (index !== null) method = tokenPartsOf(index)[0].kind.toLowerCase() as 'btree' | 'hash' | 'rtree';
	};
	readMethod(nameAndType === null ? null : (findNode(nameAndType, 'index_type') ?? nameAndType));
	for (const option of optionList === null ? [] : nodePartsOf(optionList, 'index_option')) {
		const first = partsOf(option)[0];
		if (isNodePart(first, 'definition_option')) options.push(buildDefinitionOption(ctx, first));
		else if (isNodePart(first, 'index_type')) readMethod(first);
		else if (isTokenPart(first, 'WITH')) parser = nameOf(ctx, nodeOf(option, 'identifier'));
		else isVisible = isTokenPart(first, 'VISIBLE');
	}
	return { method, options, parser, isVisible };
}

function indexNameOf(
	ctx: BuildContext,
	node: CstNodes['table_constraint' | 'index_name_and_type'] | null,
): string | null {
	const name = node === null ? null : findNode(node, 'identifier');
	return name === null ? null : nameOf(ctx, name);
}

function buildTableConstraint(ctx: BuildContext, node: CstNodes['table_constraint']): TableConstraint {
	const words = wordsOf(node);
	const keyword = words[0];
	const nameAndType = findNode(node, 'index_name_and_type');
	const keys = findNode(node, 'key_part_list');
	const columns = keys === null ? [] : buildKeyParts(ctx, keys);
	const properties = () => indexPropertiesOf(ctx, nameAndType, findNode(node, 'index_option_list'));
	switch (keyword) {
		case 'INDEX':
		case 'KEY':
			return createNodeOf(node, {
				kind: 'indexConstraint',
				indexType: 'index',
				name: indexNameOf(ctx, nameAndType),
				columns,
				...properties(),
			});
		case 'FULLTEXT':
		case 'SPATIAL':
			return createNodeOf(node, {
				kind: 'indexConstraint',
				indexType: keyword === 'FULLTEXT' ? 'fulltext' : 'spatial',
				name: indexNameOf(ctx, node),
				columns,
				...properties(),
			});
		case 'PRIMARY':
			return createNodeOf(node, {
				kind: 'primaryKeyConstraint',
				name: constraintNameOf(ctx, node),
				columns,
				...properties(),
			});
		case 'UNIQUE':
			return createNodeOf(node, {
				kind: 'uniqueConstraint',
				name: constraintNameOf(ctx, node),
				indexName: indexNameOf(ctx, nameAndType),
				columns,
				...properties(),
			});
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
				...actionsOf(nodePartsOf(node, 'on_action_clause')),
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

function buildTableElements(
	ctx: BuildContext,
	node: CstNodes['table_element_list' | 'alter_table_command'] | null,
): { columns: ColumnDefinition[]; constraints: TableConstraint[] } {
	const columns: ColumnDefinition[] = [];
	const constraints: TableConstraint[] = [];
	for (const element of node === null ? [] : nodePartsOf(node, 'table_element')) {
		const child = element.children[0];
		if (child.kind === 'column_definition') columns.push(buildColumnDefinition(ctx, child));
		else constraints.push(buildTableConstraint(ctx, child));
	}
	return { columns, constraints };
}

function buildPartitionMethod(
	ctx: BuildContext,
	node: CstNodes['partition_method' | 'hash_partition_method'],
): PartitionMethod {
	const hash = findNode(node, 'hash_partition_method') ?? node;
	const words = tokenPartsOf(hash).map((token) => token.kind);
	const expression = findNode(hash, 'bounded_expression');
	const names = findNode(hash, 'name_list_in_parentheses') ?? findNode(hash, 'name_list');
	const algorithm = words.includes('ALGORITHM') ? tokenPartsOf(hash).find((token) => token.kind === 'NUM') : undefined;
	const method = words.includes('HASH')
		? 'hash'
		: words.includes('KEY')
		? 'key'
		: words.includes('RANGE')
		? 'range'
		: 'list';
	return createNodeOf(hash, {
		kind: 'partitionMethod',
		method,
		isLinear: words.includes('LINEAR'),
		expression: expression === null ? null : buildExpression(ctx, expression),
		columns: names === null ? [] : nameListOf(ctx, names),
		algorithm: algorithm === undefined ? null : Number(textOf(ctx.source, algorithm)),
	});
}

function countAfter(ctx: BuildContext, parts: readonly CstElement[], keyword: string): number | null {
	const index = parts.findIndex((part) => isTokenPart(part, keyword));
	return index < 0 ? null : Number(textOf(ctx.source, parts[index + 1] as CstToken));
}

function buildPartitionDefinition(ctx: BuildContext, node: CstNodes['partition_definition']): PartitionDefinition {
	const values = findNode(node, 'partition_values');
	const options = findNode(node, 'partition_option_list');
	const optionsOf = (
		list: CstNodes['partition_option_list'] | null,
	) => (list === null
		? []
		: nodePartsOf(list, 'definition_option').map((option) => buildDefinitionOption(ctx, option)));
	return createNodeOf(node, {
		kind: 'partitionDefinition',
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		values: values === null
			? null
			: createNodeOf(values, {
				kind: 'partitionValues',
				operator: tokenPartsOf(values).some((token) => token.kind === 'LESS') ? 'lessThan' : 'in',
				values: partsOf(values).flatMap((part): (Expression | MaxValue)[] => {
					if (isTokenPart(part, 'MAXVALUE')) return [createNodeOf(part, { kind: 'maxValue' })];
					if (!isNodePart(part, 'partition_value')) return [];
					const value = part.children[0];
					return value.type === 'token' ? [createNodeOf(part, { kind: 'maxValue' })] : [buildExpression(ctx, value)];
				}),
			}),
		options: optionsOf(options),
		subpartitions: nodePartsOf(node, 'subpartition_definition').map((item) =>
			createNodeOf(item, {
				kind: 'subpartitionDefinition',
				name: nameOf(ctx, nodeOf(item, 'identifier')),
				options: optionsOf(findNode(item, 'partition_option_list')),
			})
		),
	});
}

function buildPartitionClause(ctx: BuildContext, node: CstNodes['partition_clause']): PartitionBy {
	const parts = partsOf(node);
	const subMethod = parts.findIndex((part) => isTokenPart(part, 'SUBPARTITION'));
	const definitions = findNode(node, 'partition_definition_list');
	return createNodeOf(node, {
		kind: 'partitionBy',
		method: buildPartitionMethod(ctx, nodeOf(node, 'partition_method')),
		partitionCount: countAfter(ctx, parts, 'PARTITIONS'),
		subpartitionMethod: subMethod < 0 ? null : buildPartitionMethod(ctx, nodeOf(node, 'hash_partition_method')),
		subpartitionCount: countAfter(ctx, parts, 'SUBPARTITIONS'),
		partitions: definitions === null
			? []
			: nodePartsOf(definitions, 'partition_definition').map((item) => buildPartitionDefinition(ctx, item)),
	});
}

/** The options that have a field. The last one of a repeated option counts. */
type TableOptions = Pick<
	CreateTable,
	'engine' | 'characterSet' | 'collation' | 'comment' | 'autoIncrement' | 'options'
>;

function buildTableOptions(ctx: BuildContext, node: CstNodes['definition_option_list'] | null): TableOptions {
	const options: DefinitionOption[] = [];
	const fields: { -readonly [Name in keyof TableOptions]: TableOptions[Name] } = {
		engine: null,
		characterSet: null,
		collation: null,
		comment: null,
		autoIncrement: null,
		options,
	};
	for (const option of buildDefinitionOptions(ctx, node)) {
		const { name, value } = option;
		const word = value?.kind === 'optionWord' ? value.word : value?.kind === 'stringLiteral' ? value.value : null;
		if (name === 'engine' && word !== null) fields.engine = word;
		else if (name === 'characterSet' && word !== null) fields.characterSet = word;
		else if (name === 'collate' && word !== null) fields.collation = word;
		else if (name === 'comment' && value?.kind === 'stringLiteral') fields.comment = value;
		else if (name === 'autoIncrement' && (value?.kind === 'integerLiteral' || value?.kind === 'numericLiteral')) {
			fields.autoIncrement = value;
		} else options.push(option);
	}
	return fields;
}

export function buildCreateTable(
	ctx: BuildContext,
	node: CstNodes['create_table_statement'],
): CreateTable | CreateTableAs | CreateTableLike {
	const head = tokenPartsOf(node).map((token) => token.kind);
	const body = nodeOf(node, 'create_table_body');
	const properties = {
		isTemporary: head.includes('TEMPORARY'),
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		hasIfNotExists: findNode(node, 'if_not_exists_clause') !== null,
	};
	const like = findNode(body, 'qualified_name');
	const partitioning = findNode(body, 'partition_clause');
	if (like !== null) {
		return createNodeOf(node, { kind: 'createTableLike', ...properties, table: qualifiedNameOf(ctx, like) });
	}
	const fields = {
		...properties,
		isExternal: head.includes('EXTERNAL'),
		...buildTableElements(ctx, findNode(body, 'table_element_list')),
		...buildTableOptions(ctx, findNode(body, 'definition_option_list')),
		partitionBy: partitioning === null ? null : buildPartitionClause(ctx, partitioning),
	};
	const query = findNode(body, 'table_query');
	if (query === null) return createNodeOf(node, { kind: 'createTable', ...fields });
	const duplicates = tokenPartsOf(query).find((token) => token.kind === 'IGNORE' || token.kind === 'REPLACE');
	return createNodeOf(node, {
		kind: 'createTableAs',
		...fields,
		query: buildSelectStatement(ctx, nodeOf(query, 'select_statement')),
		duplicates: duplicates === undefined ? null : duplicates.kind === 'IGNORE' ? 'ignore' : 'replace',
	});
}

/** The kinds of the nodes of a list of ALTER TABLE commands. Each nests once per item. */
const alterListKinds: ReadonlySet<string> = new Set([
	'alter_table_actions',
	'alter_table_command_list',
	'alter_command_items',
	'alter_option_items',
	'alter_order_items',
	'alter_table_actions_optional_partition_change',
]);
const alterItemKinds: ReadonlySet<string> = new Set([
	'alter_table_command',
	'definition_option',
	'order_by_command',
	'alter_table_single_command',
	'partition_change',
]);

type AlterItemNode = CstNodes[
	'alter_table_command' | 'alter_table_single_command' | 'partition_change' | 'definition_option' | 'order_by_command'
];

/** The commands of `alter_table_actions` in the written order, without recursion. */
function alterItemsOf(node: CstNodes['alter_table_actions']): AlterItemNode[] {
	const items: AlterItemNode[] = [];
	const pending: CstElement[] = [node];
	while (pending.length > 0) {
		const current = pending.pop() as CstElement;
		if (current.type !== 'node') continue;
		if (alterItemKinds.has(current.kind)) items.push(current as AlterItemNode);
		else if (alterListKinds.has(current.kind)) {
			for (let index = current.children.length - 1; index >= 0; index--) pending.push(current.children[index]);
		}
	}
	return items;
}

function buildColumnPosition(ctx: BuildContext, node: CstNodes['alter_table_command']): ColumnPosition | null {
	const position = findNode(node, 'column_position');
	if (position === null) return null;
	const after = findNode(position, 'identifier');
	return createNodeOf(position, { kind: 'columnPosition', after: after === null ? null : nameOf(ctx, after) });
}

function partitionNamesOf(
	ctx: BuildContext,
	node: CstNodes['partition_names'] | null,
): { partitions: string[]; isAllPartitions: boolean } {
	if (node === null) return { partitions: [], isAllPartitions: false };
	const names = findNode(node, 'name_list');
	return {
		partitions: names === null ? [] : nameListOf(ctx, names),
		isAllPartitions: names === null && tokenPartsOf(node).some((token) => token.kind === 'ALL'),
	};
}

function buildPartitionDefinitions(
	ctx: BuildContext,
	node: CstNodes['alter_table_single_command'],
): PartitionDefinition[] {
	const list = findNode(node, 'partition_definition_list');
	return list === null
		? []
		: nodePartsOf(list, 'partition_definition').map((item) => buildPartitionDefinition(ctx, item));
}

function buildPartitionMaintenance(
	ctx: BuildContext,
	node: CstNodes['alter_table_single_command'],
	operation: PartitionMaintenance['operation'],
	target: CstNodes['partition_target'],
): PartitionMaintenance {
	const isLocal = tokenPartsOf(target).length > 0;
	return createNodeOf(node, {
		kind: 'partitionMaintenance',
		operation,
		isLocal,
		...partitionNamesOf(ctx, nodeOf(target, 'partition_names')),
	});
}

function buildSingleCommand(ctx: BuildContext, node: CstNodes['alter_table_single_command']): AlterTableAction {
	const isLocal = findNode(node, 'binlog_modifier') !== null;
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'ADD PARTITION alter_table_single_command_optional_binlog_modifier alter_table_single_command_optional_choice': {
			const count = tokenPartsOf(matched).find((token) => token.kind === 'NUM');
			return createNodeOf(node, {
				kind: 'addPartition',
				isLocal,
				partitions: buildPartitionDefinitions(ctx, node),
				count: count === undefined ? null : Number(textOf(ctx.source, count)),
			});
		}
		case 'DROP PARTITION name_list':
			return createNodeOf(node, { kind: 'dropPartition', partitions: nameListOf(ctx, matched.children[2]) });
		case 'DISCARD PARTITION partition_names TABLESPACE':
			return createNodeOf(node, {
				kind: 'tablespaceAction',
				action: 'discard',
				...partitionNamesOf(ctx, matched.children[2]),
			});
		case 'IMPORT PARTITION partition_names TABLESPACE':
			return createNodeOf(node, {
				kind: 'tablespaceAction',
				action: 'import',
				...partitionNamesOf(ctx, matched.children[2]),
			});
		case 'DISCARD TABLESPACE':
			return createNodeOf(node, {
				kind: 'tablespaceAction',
				action: 'discard',
				partitions: [],
				isAllPartitions: false,
			});
		case 'IMPORT TABLESPACE':
			return createNodeOf(node, { kind: 'tablespaceAction', action: 'import', partitions: [], isAllPartitions: false });
		case 'TRUNCATE PARTITION partition_names':
			return createNodeOf(node, {
				kind: 'partitionMaintenance',
				operation: 'truncate',
				isLocal,
				...partitionNamesOf(ctx, matched.children[2]),
			});
		case 'CHECK PARTITION partition_names':
			return createNodeOf(node, {
				kind: 'partitionMaintenance',
				operation: 'check',
				isLocal,
				...partitionNamesOf(ctx, matched.children[2]),
			});
		case 'ANALYZE PARTITION partition_target':
			return buildPartitionMaintenance(ctx, node, 'analyze', matched.children[2]);
		case 'OPTIMIZE PARTITION partition_target':
			return buildPartitionMaintenance(ctx, node, 'optimize', matched.children[2]);
		case 'REBUILD PARTITION partition_target':
			return buildPartitionMaintenance(ctx, node, 'rebuild', matched.children[2]);
		case 'REPAIR PARTITION partition_target':
			return buildPartitionMaintenance(ctx, node, 'repair', matched.children[2]);
		case 'COALESCE PARTITION alter_table_single_command_optional_binlog_modifier NUM':
			return createNodeOf(node, {
				kind: 'coalescePartition',
				isLocal,
				count: Number(textOf(ctx.source, matched.children[3])),
			});
		case 'REORGANIZE PARTITION':
		case 'REORGANIZE PARTITION binlog_modifier':
		case 'REORGANIZE PARTITION name_list INTO partition_definition_list':
		case 'REORGANIZE PARTITION binlog_modifier name_list INTO partition_definition_list': {
			const names = findNode(node, 'name_list');
			return createNodeOf(node, {
				kind: 'reorganizePartition',
				isLocal,
				partitions: names === null ? [] : nameListOf(ctx, names),
				definitions: buildPartitionDefinitions(ctx, node),
			});
		}
		case 'EXCHANGE PARTITION identifier WITH TABLE qualified_name alter_table_single_command_optional_choice_VALIDATION': {
			const validation = matched.children[6].children[0];
			return createNodeOf(node, {
				kind: 'exchangePartition',
				partition: nameOf(ctx, matched.children[2]),
				table: qualifiedNameOf(ctx, matched.children[5]),
				isValidated: validation === undefined ? null : validation.kind === 'WITH',
			});
		}
		case 'SECONDARY_LOAD alter_table_single_command_optional_PARTITION_name_list_in_parentheses':
		case 'SECONDARY_UNLOAD alter_table_single_command_optional_PARTITION_name_list_in_parentheses': {
			const names = matched.children[1].children[1];
			return createNodeOf(node, {
				kind: 'secondaryEngineAction',
				action: matched.children[0].kind === 'SECONDARY_LOAD' ? 'load' : 'unload',
				partitions: names === undefined ? [] : nameListOf(ctx, names),
			});
		}
	}
}

function buildAlterCommand(ctx: BuildContext, node: CstNodes['alter_table_command']): AlterTableAction {
	const createColumnAttribute = (
		column: CstNodes['identifier'],
		action: AlterColumnAttribute['action'],
		value: ColumnDefault | null = null,
		policy: string | null = null,
	): AlterColumnAttribute =>
		createNodeOf(node, { kind: 'alterColumnAttribute', column: nameOf(ctx, column), action, default: value, policy });
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'ADD alter_table_command_optional_COLUMN column_definition alter_table_command_optional_column_position':
			return createNodeOf(node, {
				kind: 'addColumn',
				column: buildColumnDefinition(ctx, matched.children[2]),
				position: buildColumnPosition(ctx, node),
			});
		case 'ADD alter_table_command_optional_COLUMN ( alter_table_command_table_element_list )':
			return createNodeOf(node, { kind: 'addColumns', ...buildTableElements(ctx, matched) });
		case 'ADD table_constraint':
			return createNodeOf(node, { kind: 'addConstraint', constraint: buildTableConstraint(ctx, matched.children[1]) });
		case 'DROP CHECK identifier':
			return createNodeOf(node, {
				kind: 'dropConstraint',
				constraintType: 'check',
				name: nameOf(ctx, matched.children[2]),
			});
		case 'DROP CONSTRAINT identifier':
			return createNodeOf(node, {
				kind: 'dropConstraint',
				constraintType: 'constraint',
				name: nameOf(ctx, matched.children[2]),
			});
		case 'DROP INDEX identifier':
		case 'DROP KEY identifier':
			return createNodeOf(node, {
				kind: 'dropConstraint',
				constraintType: 'index',
				name: nameOf(ctx, matched.children[2]),
			});
		case 'DROP PRIMARY KEY':
			return createNodeOf(node, { kind: 'dropConstraint', constraintType: 'primaryKey', name: null });
		case 'DROP FOREIGN KEY identifier':
			return createNodeOf(node, {
				kind: 'dropConstraint',
				constraintType: 'foreignKey',
				name: nameOf(ctx, matched.children[3]),
			});
		case 'DROP alter_table_command_optional_COLUMN identifier alter_table_command_optional_drop_behavior': {
			const behavior = matched.children[3].children[0];
			return createNodeOf(node, {
				kind: 'dropColumn',
				column: nameOf(ctx, matched.children[2]),
				behavior: behavior === undefined ? null : behavior.children[0].kind === 'CASCADE' ? 'cascade' : 'restrict',
			});
		}
		case 'ALTER CHECK identifier alter_table_command_optional_not_keyword ENFORCED':
		case 'ALTER CONSTRAINT identifier alter_table_command_optional_not_keyword ENFORCED':
			return createNodeOf(node, {
				kind: 'alterConstraint',
				constraintType: matched.children[1].kind === 'CHECK' ? 'check' : 'constraint',
				name: nameOf(ctx, matched.children[2]),
				isEnforced: matched.children[3].children.length === 0,
			});
		case 'ALTER INDEX identifier VISIBLE':
		case 'ALTER INDEX identifier INVISIBLE':
			return createNodeOf(node, {
				kind: 'alterIndex',
				name: nameOf(ctx, matched.children[2]),
				isVisible: matched.children[3].kind === 'VISIBLE',
			});
		case 'ALTER alter_table_command_optional_COLUMN identifier SET DEFAULT literal_default': {
			const literal = matched.children[5];
			const value = createNodeOfAt(node, matched.children[4].start, literal.end, {
				kind: 'columnDefault',
				...buildLiteralDefault(ctx, literal),
			});
			return createColumnAttribute(matched.children[2], 'setDefault', value);
		}
		case 'ALTER alter_table_command_optional_COLUMN identifier DROP DEFAULT':
			return createColumnAttribute(matched.children[2], 'dropDefault');
		case 'ALTER alter_table_command_optional_COLUMN identifier SET VISIBLE':
			return createColumnAttribute(matched.children[2], 'setVisible');
		case 'ALTER alter_table_command_optional_COLUMN identifier SET INVISIBLE':
			return createColumnAttribute(matched.children[2], 'setInvisible');
		case 'ALTER alter_table_command_optional_COLUMN identifier SET MASKING POLICY identifier':
			return createColumnAttribute(matched.children[2], 'setMaskingPolicy', null, nameOf(ctx, matched.children[6]));
		case 'ALTER alter_table_command_optional_COLUMN identifier DROP MASKING POLICY':
			return createColumnAttribute(matched.children[2], 'dropMaskingPolicy');
		case 'CHANGE alter_table_command_optional_COLUMN identifier column_definition alter_table_command_optional_column_position':
			return createNodeOf(node, {
				kind: 'changeColumn',
				column: nameOf(ctx, matched.children[2]),
				definition: buildColumnDefinition(ctx, matched.children[3]),
				position: buildColumnPosition(ctx, node),
			});
		case 'MODIFY alter_table_command_optional_COLUMN column_definition alter_table_command_optional_column_position':
			return createNodeOf(node, {
				kind: 'modifyColumn',
				definition: buildColumnDefinition(ctx, matched.children[2]),
				position: buildColumnPosition(ctx, node),
			});
		case 'CONVERT TO CHARACTER SET encoding_name alter_table_command_optional_COLLATE_encoding_name':
		case 'CONVERT TO CHARACTER SET DEFAULT alter_table_command_optional_COLLATE_encoding_name':
		case 'CONVERT TO CHAR SET encoding_name alter_table_command_optional_COLLATE_encoding_name':
		case 'CONVERT TO CHAR SET DEFAULT alter_table_command_optional_COLLATE_encoding_name':
		case 'CONVERT TO CHARSET encoding_name alter_table_command_optional_COLLATE_encoding_name':
		case 'CONVERT TO CHARSET DEFAULT alter_table_command_optional_COLLATE_encoding_name': {
			const words = wordsOf(matched);
			const encodings = nodePartsOf(matched, 'encoding_name');
			return createNodeOf(node, {
				kind: 'convertCharacterSet',
				characterSet: words.includes('DEFAULT') ? null : encodingNameOf(ctx, encodings[0]),
				collation: words.includes('COLLATE') ? encodingNameOf(ctx, encodings[encodings.length - 1]) : null,
			});
		}
		case 'DISABLE KEYS':
		case 'ENABLE KEYS':
			return createNodeOf(node, { kind: 'alterKeys', isEnabled: matched.children[0].kind === 'ENABLE' });
		case 'FORCE':
			return createNodeOf(node, { kind: 'forceRebuild' });
		case 'RENAME COLUMN identifier TO identifier':
			return createNodeOf(node, {
				kind: 'renameColumn',
				column: nameOf(ctx, matched.children[2]),
				newName: nameOf(ctx, matched.children[4]),
			});
		case 'RENAME INDEX identifier TO identifier':
		case 'RENAME KEY identifier TO identifier':
			return createNodeOf(node, {
				kind: 'renameIndex',
				name: nameOf(ctx, matched.children[2]),
				newName: nameOf(ctx, matched.children[4]),
			});
		case 'RENAME alter_table_command_optional_choice qualified_name':
			return createNodeOf(node, { kind: 'renameTable', newName: qualifiedNameOf(ctx, matched.children[2]) });
		case 'WITH VALIDATION':
		case 'WITHOUT VALIDATION':
			return createNodeOf(node, { kind: 'validation', isValidated: matched.children[0].kind === 'WITH' });
	}
}

function buildAlterItem(ctx: BuildContext, node: AlterItemNode): AlterTableAction {
	switch (node.kind) {
		case 'alter_table_command':
			return buildAlterCommand(ctx, node);
		case 'definition_option':
			return buildDefinitionOption(ctx, node);
		case 'alter_table_single_command':
			return buildSingleCommand(ctx, node);
		case 'order_by_command':
			return createNodeOf(node, {
				kind: 'alterOrderBy',
				items: nodePartsOf(node, 'column_ref').map((column) => {
					const parts = partsOf(node);
					const next = parts[parts.indexOf(column) + 1];
					const word = next?.type === 'node' ? tokenPartsOf(next)[0] : undefined;
					return createNodeOfAt(column, column.start, word?.end ?? column.end, {
						kind: 'sortItem',
						expression: buildColumnReference(ctx, column),
						direction: word?.kind === 'DESC' ? 'desc' : 'asc',
					});
				}),
			});
		case 'partition_change': {
			const clause = findNode(node, 'partition_clause');
			return clause === null ? createNodeOf(node, { kind: 'removePartitioning' }) : buildPartitionClause(ctx, clause);
		}
	}
}

export function buildAlterTable(ctx: BuildContext, node: CstNodes['alter_table_statement']): AlterTable {
	const actions = findNode(node, 'alter_table_actions');
	return createNodeOf(node, {
		kind: 'alterTable',
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		actions: actions === null ? [] : alterItemsOf(actions).map((item) => buildAlterItem(ctx, item)),
	});
}

export function buildCreateIndex(ctx: BuildContext, node: CstNodes['create_index_statement']): CreateIndex {
	const words = wordsOf(node);
	const type = findNode(node, 'index_type');
	return createNodeOf(node, {
		kind: 'createIndex',
		isUnique: words.includes('UNIQUE'),
		indexType: words.includes('FULLTEXT') ? 'fulltext' : words.includes('SPATIAL') ? 'spatial' : null,
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		table: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		elements: buildKeyParts(ctx, nodeOf(node, 'key_part_list')),
		...indexPropertiesOf(ctx, type, findNode(node, 'index_option_list')),
	});
}
