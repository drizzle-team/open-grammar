import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import { matchProduction, tokensOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstElement, CstToken } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	createNodeOf,
	createNodeOfAt,
	descendantsOf,
	findNode,
	isNodePart,
	isTokenPart,
	nodeOf,
	nodePartsOf,
	partsOf,
	tokenOf,
	tokenPartsOf,
	wordsOf,
} from '../cst.ts';
import type {
	AlterView,
	CpuRange,
	CreateView,
	DefinitionStatement,
	Drop,
	DropObjectType,
	ObjectName,
	ServerOption,
	SpatialReferenceAttribute,
	TableRename,
	TablespaceOption,
} from '../types/definitions.ts';
import { buildNumber } from './expressions.ts';
import { buildStringToken, nameListOf, nameOf, qualifiedNameOf, stringOf } from './names.ts';
import { buildSelectStatement } from './queries.ts';
import { buildDefiner, hasIfExistsOf, hasIfNotExistsOf } from './security.ts';
import { buildDefinitionOption, buildDefinitionOptions, buildOptionValue, optionNameOf } from './tables.ts';

function buildObjectName(ctx: BuildContext, node: CstNodes['qualified_name']): ObjectName {
	return createNodeOf(node, { kind: 'objectName', name: qualifiedNameOf(ctx, node) });
}

/** A name of a server: a name or a string. */
function serverNameOf(ctx: BuildContext, node: CstNodes['server_name']): string {
	const [part] = node.children;
	return part.type === 'token' ? stringOf(ctx, part) : nameOf(ctx, part);
}

function buildCreateDatabase(ctx: BuildContext, node: CstNodes['create_database_statement']): DefinitionStatement {
	return createNodeOf(node, {
		kind: 'createDatabase',
		hasIfNotExists: hasIfNotExistsOf(node),
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		options: buildDefinitionOptions(ctx, findNode(node, 'definition_option_list')),
	});
}

function buildAlterDatabase(ctx: BuildContext, node: CstNodes['alter_database_statement']): DefinitionStatement {
	const name = findNode(node, 'identifier');
	const leading = findNode(node, 'leading_database_option');
	const options = buildDefinitionOptions(ctx, findNode(node, 'definition_option_list'));
	if (leading !== null) {
		const words = tokensOf(nodeOf(leading, 'reserved_option_name')).map((token) => token.kind);
		const first = createNodeOf(leading, {
			kind: 'definitionOption',
			name: optionNameOf(words),
			value: buildOptionValue(ctx, nodeOf(leading, 'option_value')),
		});
		return createNodeOf(node, { kind: 'alterDatabase', name: null, options: [first, ...options] });
	}
	return createNodeOf(node, { kind: 'alterDatabase', name: name === null ? null : nameOf(ctx, name), options });
}

const algorithms: Readonly<Record<string, 'undefined' | 'merge' | 'temptable'>> = {
	UNDEFINED: 'undefined',
	MERGE: 'merge',
	TEMPTABLE: 'temptable',
};

/** The words before VIEW, the kind of the view and the parts of `view_definition`. */
function viewPropertiesOf(ctx: BuildContext, node: CstNodes['create_view_statement' | 'alter_view_statement']) {
	const modifiers = findNode(node, 'view_modifier_list');
	const words = modifiers === null ? [] : tokensOf(modifiers).map((token) => token.kind);
	const definition = nodeOf(node, 'view_definition');
	const columns = findNode(definition, 'name_list_in_parentheses');
	const definitionWords = wordsOf(definition);
	const securityIndex = words.indexOf('SECURITY');
	return {
		name: qualifiedNameOf(ctx, nodeOf(definition, 'qualified_name')),
		columns: columns === null ? [] : nameListOf(ctx, columns),
		query: buildSelectStatement(ctx, nodeOf(definition, 'select_statement')),
		algorithm: algorithms[words[words.indexOf('ALGORITHM') + 2]] ?? null,
		definer: modifiers === null ? null : buildDefiner(ctx, descendantsOf(modifiers, 'definer_clause')[0] ?? null),
		security: securityIndex < 0
			? null
			: words[securityIndex + 1] === 'DEFINER'
			? ('definer' as const)
			: ('invoker' as const),
		isMaterialized: words.includes('MATERIALIZED'),
		isJsonDuality: wordsOf(nodeOf(node, 'view_kind')).includes('DUALITY'),
		checkOption: !definitionWords.includes('OPTION')
			? null
			: definitionWords.includes('LOCAL')
			? ('local' as const)
			: ('cascaded' as const),
		hasOrReplace: words.includes('REPLACE'),
	};
}

function buildCreateView(ctx: BuildContext, node: CstNodes['create_view_statement']): CreateView {
	return createNodeOf(node, {
		kind: 'createView',
		...viewPropertiesOf(ctx, node),
		hasIfNotExists: hasIfNotExistsOf(node),
	});
}

function buildAlterView(ctx: BuildContext, node: CstNodes['alter_view_statement']): AlterView {
	const { hasOrReplace, ...properties } = viewPropertiesOf(ctx, node);
	if (hasOrReplace) throw unexpectedNode(node);
	return createNodeOf(node, { kind: 'alterView', ...properties });
}

/** The words of a DROP before its names, and the type of object that they name. */
const dropTypes: Readonly<Record<string, DropObjectType>> = {
	TABLE: 'table',
	TABLES: 'table',
	VIEW: 'view',
	DATABASE: 'database',
	SCHEMA: 'database',
	TABLESPACE: 'tablespace',
	'UNDO TABLESPACE': 'undoTablespace',
	'LOGFILE GROUP': 'logfileGroup',
	'RESOURCE GROUP': 'resourceGroup',
	SERVER: 'server',
	PROCEDURE: 'procedure',
	FUNCTION: 'function',
	TRIGGER: 'trigger',
	EVENT: 'event',
	LIBRARY: 'library',
};

function buildDropObjects(ctx: BuildContext, node: CstNodes['drop_object_statement']): Drop {
	const kindWords = wordsOf(nodeOf(node, 'drop_object_kind'));
	const isTemporary = kindWords[0] === 'TEMPORARY';
	const options = findNode(node, 'drop_option_list');
	const optionParts = options === null ? [] : partsOf(options);
	return createNodeOf(node, {
		kind: 'drop',
		objectType: dropTypes[(isTemporary ? kindWords.slice(1) : kindWords).join(' ')],
		hasIfExists: hasIfExistsOf(node),
		isTemporary,
		objects: nodePartsOf(node, 'qualified_name').map((name) => buildObjectName(ctx, name)),
		isForced: optionParts.some((part) => isTokenPart(part, 'FORCE')),
		options: optionParts.filter((part) => isNodePart(part, 'definition_option')).map((part) =>
			buildDefinitionOption(ctx, part)
		),
	});
}

function buildDropProgram(ctx: BuildContext, node: CstNodes['drop_program']): Drop {
	return createNodeOf(node, {
		kind: 'drop',
		objectType: dropTypes[node.children[1].kind],
		hasIfExists: hasIfExistsOf(node),
		isTemporary: false,
		objects: [buildObjectName(ctx, nodeOf(node, 'qualified_name'))],
		isForced: false,
		options: [],
	});
}

function buildDropServer(ctx: BuildContext, node: CstNodes['drop_server_statement']): Drop {
	const name = nodeOf(node, 'server_name');
	return createNodeOf(node, {
		kind: 'drop',
		objectType: 'server',
		hasIfExists: hasIfExistsOf(node),
		isTemporary: false,
		objects: [createNodeOf(name, { kind: 'objectName', name: [serverNameOf(ctx, name)] })],
		isForced: false,
		options: [],
	});
}

function buildRenameTables(ctx: BuildContext, node: CstNodes['rename_table_statement']): DefinitionStatement {
	const names = nodePartsOf(node, 'qualified_name');
	const renames: TableRename[] = [];
	for (let index = 0; index + 1 < names.length; index += 2) {
		renames.push(
			createNodeOfAt(names[index], names[index].start, names[index + 1].end, {
				kind: 'tableRename',
				name: qualifiedNameOf(ctx, names[index]),
				newName: qualifiedNameOf(ctx, names[index + 1]),
			}),
		);
	}
	return createNodeOf(node, { kind: 'renameTables', renames });
}

/** The options of a tablespace or a log file group in the written order. */
function buildTablespaceOptions(
	ctx: BuildContext,
	node: CstNodes['tablespace_option_list'] | null,
): TablespaceOption[] {
	if (node === null) return [];
	return descendantsOf(node, 'tablespace_option').map((option): TablespaceOption => {
		const { text, matched } = matchProduction(ctx, option);
		const word = (value: CstElement, wordText: string) => createNodeOf(value, { kind: 'optionWord', word: wordText });
		switch (text) {
			case 'definition_option':
				return buildDefinitionOption(ctx, matched.children[0]);
			case 'USE LOGFILE GROUP identifier':
				return createNodeOf(option, {
					kind: 'definitionOption',
					name: 'useLogfileGroup',
					value: word(matched.children[3], nameOf(ctx, matched.children[3])),
				});
			case 'RENAME TO identifier':
				return createNodeOf(option, {
					kind: 'definitionOption',
					name: 'renameTo',
					value: word(matched.children[2], nameOf(ctx, matched.children[2])),
				});
			case 'SET ACTIVE':
			case 'SET INACTIVE':
				return createNodeOf(option, {
					kind: 'definitionOption',
					name: 'set',
					value: word(matched.children[1], matched.children[1].kind),
				});
			case 'NO_WAIT':
				return createNodeOf(option, { kind: 'definitionOption', name: 'noWait', value: null });
		}
	});
}

function textToken(node: CstNodes['datafile_clause' | 'alter_tablespace_statement']): CstToken | null {
	return tokenPartsOf(node).find((token) => token.kind === 'STRING_LITERAL') ?? null;
}

function buildCreateTablespace(ctx: BuildContext, node: CstNodes['create_tablespace_statement']): DefinitionStatement {
	const words = wordsOf(node);
	const dataFile = findNode(node, 'datafile_clause');
	const file = dataFile === null ? null : textToken(dataFile);
	return createNodeOf(node, {
		kind: 'createTablespace',
		isUndo: words.includes('UNDO'),
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		dataFile: file === null ? null : buildStringToken(ctx, file),
		options: buildTablespaceOptions(ctx, findNode(node, 'tablespace_option_list')),
	});
}

function buildAlterTablespace(ctx: BuildContext, node: CstNodes['alter_tablespace_statement']): DefinitionStatement {
	const words = wordsOf(node);
	const file = textToken(node);
	const fileAction = words.includes('DATAFILE') ? (words.includes('ADD') ? ('add' as const) : ('drop' as const)) : null;
	return createNodeOf(node, {
		kind: 'alterTablespace',
		isUndo: words.includes('UNDO'),
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		dataFileAction: fileAction,
		dataFile: file === null ? null : buildStringToken(ctx, file),
		state: words.includes('ACTIVE') ? 'active' : words.includes('INACTIVE') ? 'inactive' : null,
		options: buildTablespaceOptions(ctx, findNode(node, 'tablespace_option_list')),
	});
}

function buildLogfileGroup(ctx: BuildContext, node: CstNodes['logfile_group_statement']): DefinitionStatement {
	return createNodeOf(node, {
		kind: 'logfileGroup',
		isAlter: wordsOf(node)[0] === 'ALTER',
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		undoFile: buildStringToken(ctx, tokenOf(node, 'STRING_LITERAL')),
		options: buildTablespaceOptions(ctx, findNode(node, 'tablespace_option_list')),
	});
}

function buildServerOptions(
	ctx: BuildContext,
	node: CstNodes['create_server_statement' | 'alter_server_statement'],
): ServerOption[] {
	const list = nodeOf(node, 'server_option_list');
	const tokens = tokenPartsOf(list).filter((token) =>
		token.kind !== 'OPTIONS' && token.kind !== '(' && token.kind !== ')' && token.kind !== ','
	);
	const options: ServerOption[] = [];
	for (let index = 0; index + 1 < tokens.length; index += 2) {
		const value = tokens[index + 1];
		options.push(
			createNodeOfAt(list, tokens[index].start, value.end, {
				kind: 'serverOption',
				name: tokens[index].kind.toLowerCase() as ServerOption['name'],
				value: value.kind === 'STRING_LITERAL' ? buildStringToken(ctx, value) : buildNumber(ctx, value, value, false),
			}),
		);
	}
	return options;
}

function buildCreateServer(ctx: BuildContext, node: CstNodes['create_server_statement']): DefinitionStatement {
	const names = nodePartsOf(node, 'server_name');
	return createNodeOf(node, {
		kind: 'createServer',
		name: serverNameOf(ctx, names[0]),
		wrapper: serverNameOf(ctx, names[1]),
		options: buildServerOptions(ctx, node),
	});
}

function buildAlterServer(ctx: BuildContext, node: CstNodes['alter_server_statement']): DefinitionStatement {
	return createNodeOf(node, {
		kind: 'alterServer',
		name: serverNameOf(ctx, nodeOf(node, 'server_name')),
		options: buildServerOptions(ctx, node),
	});
}

function sridOf(
	ctx: BuildContext,
	node: CstNodes['create_spatial_reference_system_statement' | 'drop_spatial_reference_system_statement'],
): number {
	const token = tokenPartsOf(nodeOf(node, 'srid_value'))[0];
	return token.kind === 'HEX_NUMBER'
		? Number.parseInt(textOf(ctx.source, token).replace(/^0x|^x'|'$/gi, ''), 16)
		: Number(textOf(ctx.source, token));
}

function buildCreateSpatialReferenceSystem(
	ctx: BuildContext,
	node: CstNodes['create_spatial_reference_system_statement'],
): DefinitionStatement {
	const parts = partsOf(node);
	const attributes: SpatialReferenceAttribute[] = [];
	for (let index = 0; index < parts.length; index++) {
		const part = parts[index];
		if (!isTokenPart(part, 'NAME', 'DEFINITION', 'DESCRIPTION', 'ORGANIZATION')) continue;
		const value = parts[index + 1] as CstToken;
		const hasIdentifier = part.kind === 'ORGANIZATION';
		const end = hasIdentifier ? parts[index + 4].end : value.end;
		attributes.push(
			createNodeOfAt(node, part.start, end, {
				kind: 'spatialReferenceAttribute',
				name: part.kind.toLowerCase() as SpatialReferenceAttribute['name'],
				value: buildStringToken(ctx, value),
				identifier: hasIdentifier ? Number(textOf(ctx.source, parts[index + 4] as CstToken)) : null,
			}),
		);
	}
	return createNodeOf(node, {
		kind: 'createSpatialReferenceSystem',
		hasOrReplace: wordsOf(node).includes('REPLACE'),
		hasIfNotExists: hasIfNotExistsOf(node),
		srid: sridOf(ctx, node),
		attributes,
	});
}

/** The CPUs of `vcpu_clause`, a list that nests once per item. */
function cpusOf(ctx: BuildContext, node: CstNodes['vcpu_clause'] | null): CpuRange[] {
	if (node === null) return [];
	const numbers = tokensOf(node).filter((token) => token.kind === 'NUM' || token.kind === '-' || token.kind === ',');
	const ranges: CpuRange[] = [];
	for (let index = 0; index < numbers.length; index++) {
		const token = numbers[index];
		if (token.kind !== 'NUM') continue;
		const isRange = numbers[index + 1]?.kind === '-';
		const last = isRange ? numbers[index + 2] : null;
		ranges.push(
			createNodeOfAt(node, token.start, (last ?? token).end, {
				kind: 'cpuRange',
				first: Number(textOf(ctx.source, token)),
				last: last === null ? null : Number(textOf(ctx.source, last)),
			}),
		);
		if (isRange) index += 2;
	}
	return ranges;
}

function resourceGroupProperties(
	ctx: BuildContext,
	node: CstNodes['create_resource_group_statement' | 'alter_resource_group_statement'],
) {
	const words = wordsOf(node);
	const priority = findNode(node, 'thread_priority_clause');
	const priorityNumber = priority === null ? null : tokenOf(priority, 'NUM');
	const isNegative = priority !== null && tokensOf(priority).some((token) => token.kind === '-');
	return {
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		cpus: cpusOf(ctx, findNode(node, 'vcpu_clause')),
		threadPriority: priorityNumber === null ? null : Number(textOf(ctx.source, priorityNumber)) * (isNegative ? -1 : 1),
		isEnabled: words.includes('ENABLE') ? true : words.includes('DISABLE') ? false : null,
	};
}

export const definitionBuilders = {
	create_database_statement: buildCreateDatabase,
	alter_database_statement: buildAlterDatabase,
	create_view_statement: buildCreateView,
	alter_view_statement: buildAlterView,
	drop_object_statement: buildDropObjects,
	drop_program: buildDropProgram,
	drop_server_statement: buildDropServer,
	drop_index_statement: (ctx: BuildContext, node: CstNodes['drop_index_statement']) =>
		createNodeOf(node, {
			kind: 'dropIndex',
			name: nameOf(ctx, nodeOf(node, 'identifier')),
			table: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
			options: buildDefinitionOptions(ctx, findNode(node, 'definition_option_list')),
		}),
	rename_table_statement: buildRenameTables,
	truncate_statement: (ctx: BuildContext, node: CstNodes['truncate_statement']) =>
		createNodeOf(node, { kind: 'truncate', table: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')) }),
	create_tablespace_statement: buildCreateTablespace,
	alter_tablespace_statement: buildAlterTablespace,
	logfile_group_statement: buildLogfileGroup,
	create_server_statement: buildCreateServer,
	alter_server_statement: buildAlterServer,
	create_spatial_reference_system_statement: buildCreateSpatialReferenceSystem,
	drop_spatial_reference_system_statement: (
		ctx: BuildContext,
		node: CstNodes['drop_spatial_reference_system_statement'],
	) =>
		createNodeOf(node, {
			kind: 'dropSpatialReferenceSystem',
			hasIfExists: hasIfExistsOf(node),
			srid: sridOf(ctx, node),
		}),
	create_resource_group_statement: (ctx: BuildContext, node: CstNodes['create_resource_group_statement']) =>
		createNodeOf(node, {
			kind: 'createResourceGroup',
			...resourceGroupProperties(ctx, node),
			groupType: wordsOf(node).includes('SYSTEM') ? 'system' : 'user',
		}),
	alter_resource_group_statement: (ctx: BuildContext, node: CstNodes['alter_resource_group_statement']) =>
		createNodeOf(node, {
			kind: 'alterResourceGroup',
			...resourceGroupProperties(ctx, node),
			isForced: wordsOf(node).includes('FORCE'),
		}),
};
