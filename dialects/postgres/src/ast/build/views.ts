import { childOf, createNode, findChild, hasToken } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import type { BuildContext } from '../cst.ts';
import type { CreateMaterializedView, CreateView } from '../types/tables.ts';
import { buildQualifiedName } from './names.ts';
import { buildSelectStatement } from './queries.ts';
import {
	buildHasData,
	buildOptionalColumns,
	buildOptionalRelationOptions,
	buildPersistence,
	buildTableAccessMethod,
	buildTablespace,
} from './relations.ts';

/** Builds a ViewStmt. */
export function buildCreateView(ctx: BuildContext, node: CstNodes['ViewStmt']): CreateView {
	const checkOption = childOf(node, 'opt_check_option');
	return createNode<CreateView>(node, {
		kind: 'createView',
		name: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		hasOrReplace: hasToken(node, 'REPLACE'),
		persistence: buildPersistence(childOf(node, 'OptTemp')),
		isRecursive: hasToken(node, 'RECURSIVE'),
		columns: buildOptionalColumns(ctx, findChild(node, 'opt_column_list') ?? node),
		options: buildOptionalRelationOptions(ctx, childOf(node, 'opt_reloptions')),
		query: buildSelectStatement(ctx, childOf(node, 'SelectStmt')),
		checkOption: checkOption.children.length === 0 ? null : hasToken(checkOption, 'LOCAL') ? 'local' : 'cascaded',
	});
}

/** Builds a CreateMatViewStmt. */
export function buildCreateMaterializedView(
	ctx: BuildContext,
	node: CstNodes['CreateMatViewStmt'],
): CreateMaterializedView {
	const target = childOf(node, 'create_mv_target');
	return createNode<CreateMaterializedView>(node, {
		kind: 'createMaterializedView',
		name: buildQualifiedName(ctx, childOf(target, 'qualified_name')),
		isUnlogged: hasToken(childOf(node, 'OptNoLog'), 'UNLOGGED'),
		hasIfNotExists: hasToken(node, 'IF_P'),
		columns: buildOptionalColumns(ctx, childOf(target, 'opt_column_list')),
		accessMethod: buildTableAccessMethod(ctx, childOf(target, 'table_access_method_clause')),
		options: buildOptionalRelationOptions(ctx, childOf(target, 'opt_reloptions')),
		tablespace: buildTablespace(ctx, childOf(target, 'OptTableSpace')),
		query: buildSelectStatement(ctx, childOf(node, 'SelectStmt')),
		hasData: buildHasData(childOf(node, 'opt_with_data')),
	});
}
