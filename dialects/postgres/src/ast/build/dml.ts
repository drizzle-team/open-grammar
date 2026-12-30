import {
	childOf,
	createNode,
	findChild,
	findFilledChild,
	hasToken,
	matchProduction,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type {
	Assignment,
	AssignmentTarget,
	ConflictConstraint,
	ConflictTarget,
	CurrentOf,
	Delete,
	IndexElement,
	Insert,
	InsertTarget,
	Merge,
	MergeDelete,
	MergeDoNothing,
	MergeInsert,
	MergeUpdate,
	MergeWhenClause,
	MultipleAssignment,
	OnConflict,
	ReturningAlias,
	ReturningClause,
	SetItem,
	Update,
} from '../types/queries.ts';
import { buildExpression, buildExpressionList, buildIndirectionSteps } from './expressions.ts';
import { buildFunctionExpression, buildNullsOrder } from './functions.ts';
import { buildQualifiedName } from './names.ts';
import { buildRelationOptions } from './options.ts';
import {
	buildFromList,
	buildLockingStrength,
	buildOptionalWithClause,
	buildRelationExpression,
	buildSelectStatement,
	buildTableReference,
	buildTargetList,
	buildWhere,
} from './queries.ts';

/** Builds an insert_column_item or set_target: a column with optional subscripts or field names. */
export function buildAssignmentTarget(
	ctx: BuildContext,
	node: CstNodes['set_target' | 'insert_column_item'],
): AssignmentTarget {
	return createNode<AssignmentTarget>(node, {
		kind: 'assignmentTarget',
		name: wordOf(ctx.source, childOf(node, 'ColId')),
		indirection: buildIndirectionSteps(ctx, childOf(node, 'opt_indirection')),
	});
}

function buildInsertColumns(ctx: BuildContext, node: CstNodes['insert_rest' | 'merge_insert']): AssignmentTarget[] {
	const list = findChild(node, 'insert_column_list');
	return list === null
		? []
		: childrenOfKind(list, 'insert_column_item').map((item) => buildAssignmentTarget(ctx, item));
}

function buildOverriding(node: CstNodes['insert_rest' | 'merge_insert']): 'user' | 'system' | null {
	const kind = findChild(node, 'override_kind');
	if (kind === null) return null;
	return hasToken(kind, 'USER') ? 'user' : 'system';
}

/** Builds a set_clause_list. */
export function buildSetClauses(ctx: BuildContext, list: CstNodes['set_clause_list']): SetItem[] {
	return childrenOfKind(list, 'set_clause').map((clause) => {
		const value = buildExpression(ctx, childOf(clause, 'a_expr'));
		const targets = findChild(clause, 'set_target_list');
		if (targets !== null) {
			return createNode<MultipleAssignment>(clause, {
				kind: 'multipleAssignment',
				targets: childrenOfKind(targets, 'set_target').map((target) => buildAssignmentTarget(ctx, target)),
				value,
			});
		}
		return createNode<Assignment>(clause, {
			kind: 'assignment',
			target: buildAssignmentTarget(ctx, childOf(clause, 'set_target')),
			value,
		});
	});
}

/** Builds a returning_option. */
export function buildReturningAlias(ctx: BuildContext, node: CstNodes['returning_option']): ReturningAlias {
	return createNode<ReturningAlias>(node, {
		kind: 'returningAlias',
		row: hasToken(childOf(node, 'returning_option_kind'), 'OLD') ? 'old' : 'new',
		name: wordOf(ctx.source, childOf(node, 'ColId')),
	});
}

/** Builds a returning_clause. An empty clause gives null. */
export function buildReturning(ctx: BuildContext, node: CstNodes['returning_clause']): ReturningClause | null {
	if (node.children.length === 0) return null;
	const options = findChild(childOf(node, 'returning_with_clause'), 'returning_options');
	return createNode<ReturningClause>(node, {
		kind: 'returning',
		aliases: options === null
			? []
			: childrenOfKind(options, 'returning_option').map((option) => buildReturningAlias(ctx, option)),
		targets: buildTargetList(ctx, childOf(node, 'target_list')),
	});
}

/** Builds a `CURRENT OF` condition from the node that has the cursor name as a child. */
export function buildCurrentOf(ctx: BuildContext, node: CstNodes['where_or_current_clause']): CurrentOf {
	return createNode<CurrentOf>(node, {
		kind: 'currentOf',
		cursorName: wordOf(ctx.source, childOf(node, 'cursor_name')),
	});
}

/** Builds a where_or_current_clause. */
export function buildWhereOrCurrent(
	ctx: BuildContext,
	node: CstNodes['where_or_current_clause'],
): Expression | CurrentOf | null {
	return findChild(node, 'cursor_name') === null ? buildWhere(ctx, node) : buildCurrentOf(ctx, node);
}

/** Builds an index_elem, as in `ON CONFLICT (...)` and in index definitions. */
export function buildIndexElement(ctx: BuildContext, node: CstNodes['index_elem']): IndexElement {
	const options = childOf(node, 'index_elem_options');
	const collation = findFilledChild(options, 'opt_collate');
	const operatorClass = findFilledChild(options, 'opt_qualified_name') ?? findChild(options, 'any_name');
	const relationOptions = findChild(options, 'reloptions');
	const direction = childOf(options, 'opt_asc_desc');
	let column: string | null = null;
	let expression: Expression | null = null;
	const name = findChild(node, 'ColId');
	if (name !== null) {
		column = wordOf(ctx.source, name);
	} else {
		const value = findChild(node, 'func_expr_windowless');
		expression = value === null ? buildExpression(ctx, childOf(node, 'a_expr')) : buildFunctionExpression(ctx, value);
		// `(a)` is the same as the column `a`.
		if (expression.kind === 'columnReference' && expression.name.length === 1) {
			column = expression.name[0];
			expression = null;
		}
	}
	return createNode<IndexElement>(node, {
		kind: 'indexElement',
		column,
		expression,
		collation: collation === null ? null : buildQualifiedName(ctx, childOf(collation, 'any_name')),
		operatorClass: operatorClass === null ? null : buildQualifiedName(ctx, operatorClass),
		operatorClassOptions: relationOptions === null ? [] : buildRelationOptions(ctx, relationOptions),
		direction: direction.children.length === 0 ? null : hasToken(direction, 'DESC') ? 'desc' : 'asc',
		nulls: buildNullsOrder(childOf(options, 'opt_nulls_order')),
	});
}

/** Builds an index_params or index_including_params. */
export function buildIndexElementList(
	ctx: BuildContext,
	node: CstNodes['index_params' | 'index_including_params'],
): IndexElement[] {
	return childrenOfKind(node, 'index_elem').map((item) => buildIndexElement(ctx, item));
}

/** Builds an opt_conf_expr. An empty target gives null. */
export function buildConflictTarget(
	ctx: BuildContext,
	node: CstNodes['opt_conf_expr'],
): ConflictTarget | ConflictConstraint | null {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case '( index_params ) where_clause':
			return createNode<ConflictTarget>(node, {
				kind: 'conflictTarget',
				elements: buildIndexElementList(ctx, childOf(matched, 'index_params')),
				where: buildWhere(ctx, childOf(matched, 'where_clause')),
			});
		case 'ON CONSTRAINT name':
			return createNode<ConflictConstraint>(node, {
				kind: 'conflictConstraint',
				name: wordOf(ctx.source, childOf(matched, 'name')),
			});
	}
	return null;
}

/** Builds an opt_on_conflict. An empty clause gives null. */
export function buildOnConflict(ctx: BuildContext, node: CstNodes['opt_on_conflict']): OnConflict | null {
	if (node.children.length === 0) return null;
	const assignments = findChild(node, 'set_clause_list');
	const strength = findFilledChild(node, 'opt_for_locking_strength');
	const where = findChild(node, 'where_clause');
	return createNode<OnConflict>(node, {
		kind: 'onConflict',
		target: buildConflictTarget(ctx, childOf(node, 'opt_conf_expr')),
		action: hasToken(node, 'NOTHING') ? 'nothing' : hasToken(node, 'UPDATE') ? 'update' : 'select',
		assignments: assignments === null ? [] : buildSetClauses(ctx, assignments),
		lockingStrength: strength === null ? null : buildLockingStrength(childOf(strength, 'for_locking_strength')),
		where: where === null ? null : buildWhere(ctx, where),
	});
}

/** Builds an insert_target. The node covers the name only, because the alias is a field of the INSERT node. */
export function buildInsertTarget(ctx: BuildContext, node: CstNodes['insert_target']): InsertTarget {
	const name = childOf(node, 'qualified_name');
	return createNode<InsertTarget>(name, { kind: 'insertTarget', name: buildQualifiedName(ctx, name) });
}

export function buildInsert(ctx: BuildContext, node: CstNodes['InsertStmt']): Insert {
	const target = childOf(node, 'insert_target');
	const alias = findChild(target, 'ColId');
	const rest = childOf(node, 'insert_rest');
	const query = findChild(rest, 'SelectStmt');
	return createNode<Insert>(node, {
		kind: 'insert',
		with: buildOptionalWithClause(ctx, childOf(node, 'opt_with_clause')),
		table: buildInsertTarget(ctx, target),
		alias: alias === null ? null : wordOf(ctx.source, alias),
		columns: buildInsertColumns(ctx, rest),
		overriding: buildOverriding(rest),
		query: query === null ? null : buildSelectStatement(ctx, query),
		onConflict: buildOnConflict(ctx, childOf(node, 'opt_on_conflict')),
		returning: buildReturning(ctx, childOf(node, 'returning_clause')),
	});
}

export function buildUpdate(ctx: BuildContext, node: CstNodes['UpdateStmt']): Update {
	const from = childOf(node, 'from_clause');
	return createNode<Update>(node, {
		kind: 'update',
		with: buildOptionalWithClause(ctx, childOf(node, 'opt_with_clause')),
		table: buildRelationExpression(ctx, childOf(node, 'relation_expr_opt_alias'), null, null),
		assignments: buildSetClauses(ctx, childOf(node, 'set_clause_list')),
		from: from.children.length === 0 ? [] : buildFromList(ctx, childOf(from, 'from_list')),
		where: buildWhereOrCurrent(ctx, childOf(node, 'where_or_current_clause')),
		returning: buildReturning(ctx, childOf(node, 'returning_clause')),
	});
}

export function buildDelete(ctx: BuildContext, node: CstNodes['DeleteStmt']): Delete {
	const using = childOf(node, 'using_clause');
	return createNode<Delete>(node, {
		kind: 'delete',
		with: buildOptionalWithClause(ctx, childOf(node, 'opt_with_clause')),
		table: buildRelationExpression(ctx, childOf(node, 'relation_expr_opt_alias'), null, null),
		using: using.children.length === 0 ? [] : buildFromList(ctx, childOf(using, 'from_list')),
		where: buildWhereOrCurrent(ctx, childOf(node, 'where_or_current_clause')),
		returning: buildReturning(ctx, childOf(node, 'returning_clause')),
	});
}

/** Builds a merge_update. */
export function buildMergeUpdate(ctx: BuildContext, node: CstNodes['merge_update']): MergeUpdate {
	return createNode<MergeUpdate>(node, {
		kind: 'mergeUpdate',
		assignments: buildSetClauses(ctx, childOf(node, 'set_clause_list')),
	});
}

/** Builds a merge_delete. */
export function buildMergeDelete(_ctx: BuildContext, node: CstNodes['merge_delete']): MergeDelete {
	return createNode<MergeDelete>(node, { kind: 'mergeDelete' });
}

/** Builds a merge_insert. */
export function buildMergeInsert(ctx: BuildContext, node: CstNodes['merge_insert']): MergeInsert {
	const values = findChild(node, 'merge_values_clause');
	return createNode<MergeInsert>(node, {
		kind: 'mergeInsert',
		columns: buildInsertColumns(ctx, node),
		overriding: buildOverriding(node),
		values: values === null ? null : buildExpressionList(ctx, childOf(values, 'expr_list')),
	});
}

/** Builds a merge_when_clause. */
export function buildMergeWhenClause(ctx: BuildContext, node: CstNodes['merge_when_clause']): MergeWhenClause {
	const matched = findChild(node, 'merge_when_tgt_matched');
	const match = matched !== null
		? (hasToken(matched, 'SOURCE') ? 'notMatchedBySource' : 'matched')
		: 'notMatchedByTarget';
	const condition = findChild(childOf(node, 'opt_merge_when_condition'), 'a_expr');
	const actionNode = node.children[node.children.length - 1];
	let action: MergeWhenClause['action'];
	if (actionNode.type === 'token') {
		action = createNode<MergeDoNothing>(actionNode, { kind: 'mergeDoNothing' });
	} else if (actionNode.kind === 'merge_update') {
		action = buildMergeUpdate(ctx, actionNode);
	} else if (actionNode.kind === 'merge_delete') {
		action = buildMergeDelete(ctx, actionNode);
	} else if (actionNode.kind === 'merge_insert') {
		action = buildMergeInsert(ctx, actionNode);
	} else {
		throw unexpectedNode(actionNode);
	}
	return createNode<MergeWhenClause>(node, {
		kind: 'mergeWhenClause',
		match,
		condition: condition === null ? null : buildExpression(ctx, condition),
		action,
	});
}

export function buildMerge(ctx: BuildContext, node: CstNodes['MergeStmt']): Merge {
	return createNode<Merge>(node, {
		kind: 'merge',
		with: buildOptionalWithClause(ctx, childOf(node, 'opt_with_clause')),
		target: buildRelationExpression(ctx, childOf(node, 'relation_expr_opt_alias'), null, null),
		source: buildTableReference(ctx, childOf(node, 'table_ref')),
		condition: buildExpression(ctx, childOf(node, 'a_expr')),
		whenClauses: childrenOfKind(childOf(node, 'merge_when_list'), 'merge_when_clause').map((clause) =>
			buildMergeWhenClause(ctx, clause)
		),
		returning: buildReturning(ctx, childOf(node, 'returning_clause')),
	});
}
