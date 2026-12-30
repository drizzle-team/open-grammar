import { setOnce } from '../../../../../shared/ast/clauses.ts';
import { childOf, createNode, findChild, hasToken } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type {
	AlterForeignDataWrapper,
	AlterForeignServer,
	AlterUserMapping,
	CreateForeignDataWrapper,
	CreateForeignServer,
	CreateForeignTable,
	CreateUserMapping,
	DropUserMapping,
	ForeignDataWrapperFunction,
	ImportForeignSchema,
} from '../types/access.ts';
import type { DefinitionElement } from '../types/options.ts';
import type { GenericOptionChange } from '../types/tables.ts';
import { buildGenericOptions, buildPartitionBound, buildTableElements } from './columns.ts';
import { buildQualifiedName, buildQualifiedNameList } from './names.ts';
import { buildRelationExpression } from './queries.ts';
import { buildAuthorizationIdentifier } from './roles.ts';
import { buildGenericOptionChanges } from './table-alter.ts';

function namesOf(ctx: BuildContext, node: CstNodes['CreateForeignServerStmt' | 'ImportForeignSchemaStmt']): string[] {
	return childrenOfKind(node, 'name').map((item) => wordOf(ctx.source, item));
}

/** Builds a create_generic_options: `OPTIONS (name 'value', ...)` or empty. */
function buildCreateOptions(
	ctx: BuildContext,
	node: CstNodes[
		| 'CreateFdwStmt'
		| 'CreateForeignServerStmt'
		| 'CreateForeignTableStmt'
		| 'CreateUserMappingStmt'
		| 'ImportForeignSchemaStmt'
	],
): DefinitionElement[] {
	const list = findChild(childOf(node, 'create_generic_options'), 'generic_option_list');
	return list === null ? [] : buildGenericOptions(ctx, list);
}

function buildAlterOptions(
	ctx: BuildContext,
	node: CstNodes['AlterFdwStmt' | 'AlterForeignServerStmt' | 'AlterUserMappingStmt'],
): GenericOptionChange[] {
	const options = findChild(node, 'alter_generic_options');
	return options === null ? [] : buildGenericOptionChanges(ctx, options);
}

type WrapperFunctions = Pick<CreateForeignDataWrapper, 'handler' | 'validator' | 'connection'>;

/** Builds an opt_fdw_options or fdw_options. */
function buildWrapperFunctions(ctx: BuildContext, node: CstNodes['opt_fdw_options' | 'fdw_options']): WrapperFunctions {
	const fields: { -readonly [Name in keyof WrapperFunctions]: WrapperFunctions[Name] } = {
		handler: null,
		validator: null,
		connection: null,
	};
	const list = node.kind === 'fdw_options' ? node : findChild(node, 'fdw_options');
	for (const item of list === null ? [] : childrenOfKind(list, 'fdw_option')) {
		const name = findChild(item, 'handler_name');
		const value = createNode<ForeignDataWrapperFunction>(item, {
			kind: 'foreignDataWrapperFunction',
			function: name === null ? null : buildHandlerName(ctx, name),
		});
		if (hasToken(item, 'HANDLER')) setOnce(fields, 'handler', value, 'HANDLER');
		else if (hasToken(item, 'VALIDATOR')) setOnce(fields, 'validator', value, 'VALIDATOR');
		else setOnce(fields, 'connection', value, 'CONNECTION');
	}
	return fields;
}

/** Builds a handler_name: `name [attrs]`. */
function buildHandlerName(ctx: BuildContext, node: CstNodes['handler_name']): string[] {
	const attributes = findChild(node, 'attrs');
	return [
		wordOf(ctx.source, childOf(node, 'name')),
		...(attributes === null ? [] : buildQualifiedName(ctx, attributes)),
	];
}

export function buildCreateForeignDataWrapper(
	ctx: BuildContext,
	node: CstNodes['CreateFdwStmt'],
): CreateForeignDataWrapper {
	return createNode<CreateForeignDataWrapper>(node, {
		kind: 'createForeignDataWrapper',
		name: wordOf(ctx.source, childOf(node, 'name')),
		...buildWrapperFunctions(ctx, childOf(node, 'opt_fdw_options')),
		options: buildCreateOptions(ctx, node),
	});
}

export function buildAlterForeignDataWrapper(
	ctx: BuildContext,
	node: CstNodes['AlterFdwStmt'],
): AlterForeignDataWrapper {
	return createNode<AlterForeignDataWrapper>(node, {
		kind: 'alterForeignDataWrapper',
		name: wordOf(ctx.source, childOf(node, 'name')),
		...buildWrapperFunctions(ctx, findChild(node, 'opt_fdw_options') ?? childOf(node, 'fdw_options')),
		options: buildAlterOptions(ctx, node),
	});
}

/** The string of `VERSION 'v'`, or null for `VERSION NULL` and a missing clause. */
function buildVersion(ctx: BuildContext, node: CstNodes['foreign_server_version'] | null): string | null {
	const version = node === null ? null : findChild(node, 'Sconst');
	return version === null ? null : wordOf(ctx.source, version);
}

/** Builds a CreateForeignServerStmt. `VERSION NULL` is no version. */
export function buildCreateForeignServer(
	ctx: BuildContext,
	node: CstNodes['CreateForeignServerStmt'],
): CreateForeignServer {
	const [name, wrapper] = namesOf(ctx, node);
	const serverType = findChild(childOf(node, 'opt_type'), 'Sconst');
	return createNode<CreateForeignServer>(node, {
		kind: 'createForeignServer',
		name,
		hasIfNotExists: hasToken(node, 'IF_P'),
		serverType: serverType === null ? null : wordOf(ctx.source, serverType),
		version: buildVersion(ctx, findChild(childOf(node, 'opt_foreign_server_version'), 'foreign_server_version')),
		wrapper,
		options: buildCreateOptions(ctx, node),
	});
}

export function buildAlterForeignServer(
	ctx: BuildContext,
	node: CstNodes['AlterForeignServerStmt'],
): AlterForeignServer {
	const version = findChild(node, 'foreign_server_version');
	return createNode<AlterForeignServer>(node, {
		kind: 'alterForeignServer',
		name: wordOf(ctx.source, childOf(node, 'name')),
		hasVersion: version !== null,
		version: buildVersion(ctx, version),
		options: buildAlterOptions(ctx, node),
	});
}

/** Builds a CreateForeignTableStmt, with its column list or its PARTITION OF form. */
export function buildCreateForeignTable(
	ctx: BuildContext,
	node: CstNodes['CreateForeignTableStmt'],
): CreateForeignTable {
	const [table, parent] = childrenOfKind(node, 'qualified_name');
	const inherit = findChild(node, 'OptInherit');
	const inherits = inherit === null ? null : findChild(inherit, 'qualified_name_list');
	const bound = findChild(node, 'PartitionBoundSpec');
	return createNode<CreateForeignTable>(node, {
		kind: 'createForeignTable',
		name: buildQualifiedName(ctx, table),
		hasIfNotExists: hasToken(node, 'IF_P'),
		...buildTableElements(ctx, findChild(node, 'OptTableElementList') ?? childOf(node, 'OptTypedTableElementList')),
		inherits: inherits === null ? [] : buildQualifiedNameList(ctx, inherits),
		partitionOf: parent === undefined ? null : buildQualifiedName(ctx, parent),
		partitionBound: bound === null ? null : buildPartitionBound(ctx, bound),
		server: wordOf(ctx.source, childOf(node, 'name')),
		options: buildCreateOptions(ctx, node),
	});
}

export function buildImportForeignSchema(
	ctx: BuildContext,
	node: CstNodes['ImportForeignSchemaStmt'],
): ImportForeignSchema {
	const [remoteSchema, server, localSchema] = namesOf(ctx, node);
	const qualification = childOf(node, 'import_qualification');
	const type = findChild(qualification, 'import_qualification_type');
	const tables = findChild(qualification, 'relation_expr_list');
	return createNode<ImportForeignSchema>(node, {
		kind: 'importForeignSchema',
		remoteSchema,
		qualification: type === null ? 'all' : hasToken(type, 'EXCEPT') ? 'except' : 'limitTo',
		tables: tables === null
			? []
			: childrenOfKind(tables, 'relation_expr').map((item) => buildRelationExpression(ctx, item, null, null)),
		server,
		localSchema,
		options: buildCreateOptions(ctx, node),
	});
}

export function buildCreateUserMapping(ctx: BuildContext, node: CstNodes['CreateUserMappingStmt']): CreateUserMapping {
	return createNode<CreateUserMapping>(node, {
		kind: 'createUserMapping',
		user: buildAuthorizationIdentifier(ctx, childOf(node, 'auth_ident')),
		server: wordOf(ctx.source, childOf(node, 'name')),
		hasIfNotExists: hasToken(node, 'IF_P'),
		options: buildCreateOptions(ctx, node),
	});
}

export function buildAlterUserMapping(ctx: BuildContext, node: CstNodes['AlterUserMappingStmt']): AlterUserMapping {
	return createNode<AlterUserMapping>(node, {
		kind: 'alterUserMapping',
		user: buildAuthorizationIdentifier(ctx, childOf(node, 'auth_ident')),
		server: wordOf(ctx.source, childOf(node, 'name')),
		options: buildAlterOptions(ctx, node),
	});
}

export function buildDropUserMapping(ctx: BuildContext, node: CstNodes['DropUserMappingStmt']): DropUserMapping {
	return createNode<DropUserMapping>(node, {
		kind: 'dropUserMapping',
		user: buildAuthorizationIdentifier(ctx, childOf(node, 'auth_ident')),
		server: wordOf(ctx.source, childOf(node, 'name')),
		hasIfExists: hasToken(node, 'IF_P'),
	});
}
