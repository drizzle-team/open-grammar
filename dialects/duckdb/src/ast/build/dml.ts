import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	childOf,
	childrenOfKind,
	createNode,
	findChild,
	findFilledChild,
	hasToken,
	matchProduction,
	nodeAt,
	wordOf,
} from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type {
	AssignmentTarget,
	Delete,
	IndexElement,
	Insert,
	Merge,
	MergeAction,
	MergeWhenClause,
	OnConflict,
	ReturningClause,
	SetItem,
	Truncate,
	Update,
} from '../types/queries.ts';
import { buildExpression, buildExpressionList, buildOptionalExpression } from './expressions.ts';
import { buildFunctionCall } from './functions.ts';
import { attributeNames, buildNames, buildQualifiedName } from './names.ts';
import {
	buildFromList,
	buildOptionalWith,
	buildRelationWithAlias,
	buildSelectStatement,
	buildTableReference,
	buildTargetList,
} from './queries.ts';

/** `insert_column_item` and `set_target`: a column with the fields of `a.b.c`. A subscript cannot be a target. */
function buildAssignmentTarget(
	ctx: BuildContext,
	node: CstNodes['insert_column_item' | 'set_target'],
): AssignmentTarget {
	const indirection = childOf(node, 'opt_indirection');
	return createNode(node, 'assignmentTarget', {
		name: wordOf(ctx, childOf(node, 'ColId')),
		fields: attributeNames(ctx, indirection),
	});
}

export function buildInsertColumns(ctx: BuildContext, node: CstNodes['insert_column_list'] | null): AssignmentTarget[] {
	return node === null
		? []
		: childrenOfKind(node, 'insert_column_item').map((item) => buildAssignmentTarget(ctx, item));
}

/** `set_clause_list_opt_comma`. */
export function buildSetClauses(ctx: BuildContext, node: CstNodes['set_clause_list_opt_comma']): SetItem[] {
	return childrenOfKind(childOf(node, 'set_clause_list'), 'set_clause').map((clause) => {
		const value = buildExpression(ctx, childOf(clause, 'a_expr'));
		const list = findChild(clause, 'set_target_list');
		if (list === null) {
			return createNode(clause, 'assignment', {
				target: buildAssignmentTarget(ctx, childOf(clause, 'set_target')),
				value,
			});
		}
		return createNode(clause, 'multipleAssignment', {
			targets: childrenOfKind(list, 'set_target').map((item) => buildAssignmentTarget(ctx, item)),
			value,
		});
	});
}

/** `returning_clause`, or null. */
export function buildReturning(ctx: BuildContext, node: CstNodes['returning_clause']): ReturningClause | null {
	if (node.children.length === 0) return null;
	return createNode(node, 'returning', { targets: buildTargetList(ctx, childOf(node, 'target_list')) });
}

/** `index_elem`. `(a)` is the column `a`. */
export function buildIndexElement(ctx: BuildContext, node: CstNodes['index_elem']): IndexElement {
	const collation = childOf(node, 'opt_collate');
	const operatorClass = childOf(node, 'opt_class');
	const direction = childOf(node, 'opt_asc_desc');
	const nulls = childOf(node, 'opt_nulls_order');
	const column = findChild(node, 'ColId');
	const call = findChild(node, 'func_expr_windowless');
	let expression: Expression | null = null;
	let columnName: string | null = column === null ? null : wordOf(ctx, column);
	if (call !== null) expression = buildFunctionCall(ctx, call);
	else if (column === null) {
		expression = buildExpression(ctx, childOf(node, 'a_expr'));
		if (expression.kind === 'columnReference' && expression.name.length === 1) {
			columnName = expression.name[0];
			expression = null;
		}
	}
	return createNode(node, 'indexElement', {
		column: columnName,
		expression,
		direction: direction.children.length === 0 ? null : hasToken(direction, 'DESC_P') ? 'desc' : 'asc',
		collation: collation.children.length === 0 ? null : buildQualifiedName(ctx, childOf(collation, 'any_name')),
		operatorClass: operatorClass.children.length === 0
			? null
			: buildQualifiedName(ctx, childOf(operatorClass, 'any_name')),
		nulls: nulls.children.length === 0 ? null : hasToken(nulls, 'FIRST_P') ? 'first' : 'last',
	});
}

function buildOnConflict(ctx: BuildContext, node: CstNodes['opt_on_conflict']): OnConflict | null {
	if (node.children.length === 0) return null;
	const target = childOf(node, 'opt_conf_expr');
	const params = findChild(target, 'index_params');
	const constraint = findChild(target, 'name');
	const isUpdate = hasToken(node, 'UPDATE');
	return createNode(node, 'onConflict', {
		target: params === null
			? null
			: createNode(target, 'conflictTarget', {
				elements: childrenOfKind(params, 'index_elem').map((item) => buildIndexElement(ctx, item)),
				where: buildOptionalExpression(ctx, childOf(target, 'where_clause')),
			}),
		constraint: constraint === null ? null : wordOf(ctx, constraint),
		action: isUpdate ? 'update' : 'nothing',
		assignments: isUpdate ? buildSetClauses(ctx, childOf(node, 'set_clause_list_opt_comma')) : [],
		where: isUpdate ? buildOptionalExpression(ctx, childOf(node, 'where_clause')) : null,
	});
}

/** `InsertStmt`. `BY POSITION` is the default. */
export function buildInsert(ctx: BuildContext, node: CstNodes['InsertStmt']): Insert {
	const target = childOf(node, 'insert_target');
	const name = childOf(target, 'qualified_name');
	const alias = findChild(target, 'ColId');
	const rest = childOf(node, 'insert_rest');
	const query = findChild(rest, 'SelectStmt');
	const action = childOf(node, 'opt_or_action');
	const override = findChild(rest, 'override_kind');
	return createNode(node, 'insert', {
		table: createNode(name, 'insertTarget', { name: buildQualifiedName(ctx, name) }),
		columns: buildInsertColumns(ctx, findChild(rest, 'insert_column_list')),
		query: query === null ? null : buildSelectStatement(ctx, query),
		with: buildOptionalWith(ctx, findChild(node, 'opt_with_clause')),
		alias: alias === null ? null : wordOf(ctx, alias),
		orAction: action.children.length === 0 ? null : hasToken(action, 'REPLACE') ? 'replace' : 'ignore',
		isByName: hasToken(childOf(node, 'opt_by_name_or_position'), 'NAME_P'),
		overriding: override === null ? null : hasToken(override, 'USER') ? 'user' : 'system',
		onConflict: buildOnConflict(ctx, childOf(node, 'opt_on_conflict')),
		returning: buildReturning(ctx, childOf(node, 'returning_clause')),
	});
}

export function buildUpdate(ctx: BuildContext, node: CstNodes['UpdateStmt']): Update {
	const from = childOf(node, 'from_clause');
	return createNode(node, 'update', {
		with: buildOptionalWith(ctx, findChild(node, 'opt_with_clause')),
		assignments: buildSetClauses(ctx, childOf(node, 'set_clause_list_opt_comma')),
		table: buildRelationWithAlias(ctx, childOf(node, 'relation_expr_opt_alias')),
		from: from.children.length === 0 ? [] : buildFromList(ctx, childOf(from, 'from_list_opt_comma')),
		where: buildOptionalExpression(ctx, childOf(node, 'where_or_current_clause')),
		returning: buildReturning(ctx, childOf(node, 'returning_clause')),
	});
}

/** `DeleteStmt` with DELETE. */
export function buildDelete(ctx: BuildContext, node: CstNodes['DeleteStmt']): Delete {
	if (hasToken(node, 'TRUNCATE')) throw new AstBuildError('DuckDB does not take TRUNCATE in a WITH query.');
	const using = childOf(node, 'using_clause');
	return createNode(node, 'delete', {
		with: buildOptionalWith(ctx, findChild(node, 'opt_with_clause')),
		table: buildRelationWithAlias(ctx, childOf(node, 'relation_expr_opt_alias')),
		using: using.children.length === 0 ? [] : buildFromList(ctx, childOf(using, 'from_list_opt_comma')),
		where: buildOptionalExpression(ctx, childOf(node, 'where_or_current_clause')),
		returning: buildReturning(ctx, childOf(node, 'returning_clause')),
	});
}

/** `TRUNCATE [TABLE] name`. An alias adds nothing. */
export function buildTruncate(ctx: BuildContext, node: CstNodes['DeleteStmt']): Truncate {
	return createNode(node, 'truncate', {
		table: buildQualifiedName(
			ctx,
			childOf(childOf(childOf(node, 'relation_expr_opt_alias'), 'relation_expr'), 'qualified_name'),
		),
	});
}

function buildMergeAction(ctx: BuildContext, node: CstNodes['matched_clause_action']): MergeAction {
	const { text, matched } = matchProduction(ctx, node);
	const byName = findChild(node, 'opt_by_name_or_position');
	const isByName = byName !== null && hasToken(byName, 'NAME_P');
	switch (text) {
		case 'UPDATE SET set_clause_list_opt_comma':
			return createNode(node, 'mergeUpdate', {
				assignments: buildSetClauses(ctx, childOf(matched, 'set_clause_list_opt_comma')),
				isAllColumns: false,
				isByName: false,
			});
		case 'UPDATE SET *':
		case 'UPDATE opt_by_name_or_position':
			return createNode(node, 'mergeUpdate', { assignments: [], isAllColumns: true, isByName });
		case 'INSERT opt_insert_column_list VALUES ( expr_list_opt_comma )': {
			const columns = findFilledChild(matched, 'opt_insert_column_list');
			return createNode(node, 'mergeInsert', {
				columns: buildInsertColumns(ctx, columns === null ? null : childOf(columns, 'insert_column_list')),
				values: buildExpressionList(ctx, childOf(matched, 'expr_list_opt_comma')),
				isDefaultValues: false,
				isByName: false,
			});
		}
		case 'INSERT opt_by_name_or_position opt_star_expr':
			return createNode(node, 'mergeInsert', { columns: [], values: null, isDefaultValues: false, isByName });
		case 'INSERT DEFAULT VALUES':
			return createNode(node, 'mergeInsert', { columns: [], values: null, isDefaultValues: true, isByName: false });
		case 'DELETE_P':
			return createNode(node, 'mergeOtherAction', { action: 'delete', message: null });
		case 'DO NOTHING':
			return createNode(node, 'mergeOtherAction', { action: 'doNothing', message: null });
		default:
			return createNode(node, 'mergeOtherAction', {
				action: 'error',
				message: buildOptionalExpression(ctx, childOf(matched, 'opt_error_message')),
			});
	}
}

function buildMergeWhen(ctx: BuildContext, node: CstNodes['matched_or_not_matched_clause']): MergeWhenClause {
	const clause = nodeAt(node, 0);
	const source = findChild(clause, 'opt_source_or_target');
	const match = clause.kind === 'matched_clause'
		? 'matched'
		: source !== null && hasToken(source, 'SOURCE_P')
		? 'notMatchedBySource'
		: 'notMatchedByTarget';
	return createNode(clause, 'mergeWhenClause', {
		match,
		condition: buildOptionalExpression(ctx, childOf(clause, 'opt_and_clause')),
		action: buildMergeAction(ctx, childOf(clause, 'matched_clause_action')),
	});
}

/** `MergeIntoStmt`. */
export function buildMerge(ctx: BuildContext, node: CstNodes['MergeIntoStmt']): Merge {
	const qualifier = childOf(node, 'join_qual');
	const names = findChild(qualifier, 'name_list_opt_comma');
	return createNode(node, 'merge', {
		with: buildOptionalWith(ctx, findChild(node, 'opt_with_clause')),
		target: buildRelationWithAlias(ctx, childOf(node, 'relation_expr_opt_alias')),
		source: buildTableReference(ctx, childOf(node, 'table_ref')),
		on: names === null ? buildExpression(ctx, childOf(qualifier, 'a_expr')) : null,
		using: names === null ? [] : buildNames(ctx, names),
		whenClauses: childrenOfKind(childOf(node, 'merge_match_list'), 'matched_or_not_matched_clause').map((item) =>
			buildMergeWhen(ctx, item)
		),
		returning: buildReturning(ctx, childOf(node, 'returning_clause')),
	});
}
