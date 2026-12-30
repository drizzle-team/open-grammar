import {
	childOf,
	createNode,
	findChild,
	findFilledChild,
	hasToken,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type {
	AlterDatabase,
	AlterDatabaseRefreshCollation,
	AlterDatabaseSetting,
	AlterTablespace,
	CreateDatabase,
	CreateTablespace,
	DatabaseOption,
	DropDatabase,
	DropTablespace,
} from '../types/access.ts';
import type { StringLiteral } from '../types/expressions.ts';
import { buildNumericOnly, buildRelationOptions } from './options.ts';
import { buildRoleSpecification } from './roles.ts';
import { buildBooleanOrString, buildSetResetClause } from './settings.ts';

function nameOf(
	ctx: BuildContext,
	node: CstNodes[
		| 'CreatedbStmt'
		| 'DropdbStmt'
		| 'CreateTableSpaceStmt'
		| 'DropTableSpaceStmt'
		| 'AlterTblSpcStmt'
		| 'AlterDatabaseSetStmt'
	],
): string {
	return wordOf(ctx.source, childOf(node, 'name'));
}

/** Builds a createdb_opt_list. `=` adds nothing. */
function buildDatabaseOptions(ctx: BuildContext, node: CstNodes['createdb_opt_list']): DatabaseOption[] {
	const items = findChild(node, 'createdb_opt_items');
	if (items === null) return [];
	return childrenOfKind(items, 'createdb_opt_item').map((item) => {
		const optionName = childOf(item, 'createdb_opt_name');
		const name = hasToken(optionName, 'CONNECTION') ? 'connection_limit' : wordOf(ctx.source, optionName);
		const number = findChild(item, 'NumericOnly');
		const text = findChild(item, 'opt_boolean_or_string');
		let value: DatabaseOption['value'] = null;
		if (number !== null) value = buildNumericOnly(ctx, number);
		else if (text !== null) value = buildBooleanOrString(ctx, text);
		else if (!hasToken(item, 'DEFAULT')) throw unexpectedNode(item);
		return createNode<DatabaseOption>(item, { kind: 'databaseOption', name, value });
	});
}

export function buildCreateDatabase(ctx: BuildContext, node: CstNodes['CreatedbStmt']): CreateDatabase {
	return createNode<CreateDatabase>(node, {
		kind: 'createDatabase',
		name: nameOf(ctx, node),
		options: buildDatabaseOptions(ctx, childOf(node, 'createdb_opt_list')),
	});
}

/** Builds an AlterDatabaseStmt. `SET TABLESPACE t` is the option `tablespace` with the string `t`, as in Postgres. */
export function buildAlterDatabase(
	ctx: BuildContext,
	node: CstNodes['AlterDatabaseStmt'],
): AlterDatabase | AlterDatabaseRefreshCollation {
	const [name, tablespace] = childrenOfKind(node, 'name');
	const databaseName = wordOf(ctx.source, name);
	if (hasToken(node, 'REFRESH')) {
		return createNode<AlterDatabaseRefreshCollation>(node, {
			kind: 'alterDatabaseRefreshCollation',
			name: databaseName,
		});
	}
	if (tablespace !== undefined) {
		const option = createNode<DatabaseOption>(tablespace, {
			kind: 'databaseOption',
			name: 'tablespace',
			value: createNode<StringLiteral>(tablespace, { kind: 'stringLiteral', value: wordOf(ctx.source, tablespace) }),
		});
		return createNode<AlterDatabase>(node, { kind: 'alterDatabase', name: databaseName, options: [option] });
	}
	return createNode<AlterDatabase>(node, {
		kind: 'alterDatabase',
		name: databaseName,
		options: buildDatabaseOptions(ctx, childOf(node, 'createdb_opt_list')),
	});
}

export function buildAlterDatabaseSetting(
	ctx: BuildContext,
	node: CstNodes['AlterDatabaseSetStmt'],
): AlterDatabaseSetting {
	return createNode<AlterDatabaseSetting>(node, {
		kind: 'alterDatabaseSetting',
		name: nameOf(ctx, node),
		setting: buildSetResetClause(ctx, childOf(node, 'SetResetClause')),
	});
}

/** Builds a DropdbStmt. `WITH` adds nothing, and FORCE is the only option of the grammar. */
export function buildDropDatabase(ctx: BuildContext, node: CstNodes['DropdbStmt']): DropDatabase {
	return createNode<DropDatabase>(node, {
		kind: 'dropDatabase',
		name: nameOf(ctx, node),
		hasIfExists: hasToken(node, 'IF_P'),
		isForced: findChild(node, 'drop_option_list') !== null,
	});
}

export function buildCreateTablespace(ctx: BuildContext, node: CstNodes['CreateTableSpaceStmt']): CreateTablespace {
	const owner = findChild(childOf(node, 'OptTableSpaceOwner'), 'RoleSpec');
	const options = findFilledChild(node, 'opt_reloptions');
	return createNode<CreateTablespace>(node, {
		kind: 'createTablespace',
		name: nameOf(ctx, node),
		owner: owner === null ? null : buildRoleSpecification(ctx, owner),
		location: wordOf(ctx.source, childOf(node, 'Sconst')),
		options: options === null ? [] : buildRelationOptions(ctx, childOf(options, 'reloptions')),
	});
}

export function buildAlterTablespace(ctx: BuildContext, node: CstNodes['AlterTblSpcStmt']): AlterTablespace {
	return createNode<AlterTablespace>(node, {
		kind: 'alterTablespace',
		name: nameOf(ctx, node),
		action: hasToken(node, 'RESET') ? 'reset' : 'set',
		options: buildRelationOptions(ctx, childOf(node, 'reloptions')),
	});
}

export function buildDropTablespace(ctx: BuildContext, node: CstNodes['DropTableSpaceStmt']): DropTablespace {
	return createNode<DropTablespace>(node, {
		kind: 'dropTablespace',
		name: nameOf(ctx, node),
		hasIfExists: hasToken(node, 'IF_P'),
	});
}
