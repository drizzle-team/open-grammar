import { childOf, createNode, createNodeAt, findChild, hasToken } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type { CreateTableAsExecute, Deallocate, Execute, Prepare } from '../types/utility.ts';
import { buildExpressionList } from './expressions.ts';
import { buildQualifiedName } from './names.ts';
import { buildPreparableStatement } from './queries.ts';
import {
	buildHasData,
	buildOptionalColumns,
	buildOptionalRelationOptions,
	buildPersistence,
	buildTableAccessMethod,
	buildTablespace,
} from './relations.ts';
import { buildOnCommit } from './tables.ts';
import { buildTypeName } from './type-names.ts';

/** Builds a PrepareStmt. */
export function buildPrepare(ctx: BuildContext, node: CstNodes['PrepareStmt']): Prepare {
	const types = findChild(childOf(node, 'prep_type_clause'), 'type_list');
	return createNode<Prepare>(node, {
		kind: 'prepare',
		name: wordOf(ctx.source, childOf(node, 'name')),
		parameterTypes: types === null ? [] : childrenOfKind(types, 'Typename').map((item) => buildTypeName(ctx, item)),
		statement: buildPreparableStatement(ctx, childOf(node, 'PreparableStmt')),
	});
}

/** Builds an ExecuteStmt: `EXECUTE name (parameters)`, also inside `CREATE TABLE ... AS EXECUTE`. */
export function buildExecuteStatement(
	ctx: BuildContext,
	node: CstNodes['ExecuteStmt'],
): Execute | CreateTableAsExecute {
	const execute = buildExecute(ctx, node);
	if (!hasToken(node, 'CREATE')) return execute;
	const target = childOf(node, 'create_as_target');
	return createNode<CreateTableAsExecute>(node, {
		kind: 'createTableAsExecute',
		name: buildQualifiedName(ctx, childOf(target, 'qualified_name')),
		persistence: buildPersistence(childOf(node, 'OptTemp')),
		hasIfNotExists: hasToken(node, 'IF_P'),
		columns: buildOptionalColumns(ctx, childOf(target, 'opt_column_list')),
		accessMethod: buildTableAccessMethod(ctx, childOf(target, 'table_access_method_clause')),
		options: buildOptionalRelationOptions(ctx, childOf(target, 'OptWith')),
		onCommit: buildOnCommit(childOf(target, 'OnCommitOption')),
		tablespace: buildTablespace(ctx, childOf(target, 'OptTableSpace')),
		execute,
		hasData: buildHasData(childOf(node, 'opt_with_data')),
	});
}

/** The `EXECUTE name (parameters)` part of an ExecuteStmt. */
function buildExecute(ctx: BuildContext, node: CstNodes['ExecuteStmt']): Execute {
	const keyword = node.children.find((child) => child.type === 'token' && child.kind === 'EXECUTE');
	const clause = childOf(node, 'execute_param_clause');
	const name = childOf(node, 'name');
	const parameters = findChild(clause, 'expr_list');
	return createNodeAt<Execute>(node, keyword?.start ?? node.start, clause.children.length > 0 ? clause.end : name.end, {
		kind: 'execute',
		name: wordOf(ctx.source, name),
		parameters: parameters === null ? [] : buildExpressionList(ctx, parameters),
	});
}

/** Builds a DeallocateStmt. `PREPARE` adds nothing. */
export function buildDeallocate(ctx: BuildContext, node: CstNodes['DeallocateStmt']): Deallocate {
	const name = findChild(node, 'name');
	return createNode<Deallocate>(node, { kind: 'deallocate', name: name === null ? null : wordOf(ctx.source, name) });
}
