import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import { unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	createNodeOf,
	createNodeOfAt,
	endOfParts,
	findNode,
	hasPart,
	nodeOf,
	nodePartsOf,
	partsOf,
	tokenOf,
	tokenPartsOf,
} from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type {
	AssignmentTarget,
	Delete,
	DeleteTarget,
	Insert,
	SetItem,
	Update,
	Values,
	WriteModifier,
} from '../types/queries.ts';
import { buildExpression, buildSortClause, buildValueList } from './expressions.ts';
import { nameListOf, nameOf, qualifiedNameOf } from './names.ts';
import { buildAlias, buildFromList, buildLimit, buildSelectStatement, buildWithClause } from './queries.ts';

const modifierNames: Readonly<Record<string, WriteModifier>> = {
	LOW_PRIORITY: 'lowPriority',
	DELAYED: 'delayed',
	HIGH_PRIORITY: 'highPriority',
	QUICK: 'quick',
	IGNORE: 'ignore',
};

const modifierOrder = Object.values(modifierNames);

/** The modifiers of a write statement in a fixed order, from all its `modifier_list` nodes and QUICK. */
function modifiersOf(nodes: readonly (CstNodes['delete_quick' | 'modifier_list'] | null)[]): WriteModifier[] {
	const words = nodes.flatMap((node) => (node === null ? [] : tokenPartsOf(node).map((token) => token.kind)));
	return modifierOrder.filter((modifier) => words.some((word) => modifierNames[word] === modifier));
}

function hintOf(
	ctx: BuildContext,
	node: CstNodes['insert_target' | 'update_statement' | 'delete_statement'],
): string | null {
	const hint = tokenPartsOf(node).find((token) => token.kind === 'HINT');
	return hint === undefined ? null : textOf(ctx.source, hint);
}

/** A column of an INSERT column list or of SET, with the table or the database and the table before it. */
function buildAssignmentTarget(ctx: BuildContext, node: CstNodes['column_ref']): AssignmentTarget {
	const name = qualifiedNameOf(ctx, node);
	return createNodeOf(node, { kind: 'assignmentTarget', name: name[name.length - 1], qualifier: name.slice(0, -1) });
}

/** The items of `set_clause_list`. `:=` is `=`, and DEFAULT is the default of the column. */
export function buildSetClauses(ctx: BuildContext, node: CstNodes['set_clause_list']): SetItem[] {
	return nodePartsOf(node, 'set_clause').map((item) => {
		const value = item.children[2];
		return createNodeOf(item, {
			kind: 'assignment',
			target: buildAssignmentTarget(ctx, item.children[0]),
			value: value.type === 'token' ? createNodeOf(value, { kind: 'default' }) : buildExpression(ctx, value),
		});
	});
}

/** The rows of `VALUES (...), (...)` as a `values` node. `VALUE` is `VALUES`. */
function buildInsertRows(ctx: BuildContext, node: CstNodes['insert_rest']): Values {
	const rows = nodePartsOf(node, 'insert_row');
	const keyword = tokenOf(node, hasPart(node, 'VALUES') ? 'VALUES' : 'VALUE');
	return createNodeOfAt(node, keyword.start, rows[rows.length - 1].end, {
		kind: 'values',
		rows: rows.map((row) => {
			const list = findNode(row, 'value_list');
			return list === null ? [] : buildValueList(ctx, list);
		}),
		with: null,
		orderBy: [],
		limit: null,
		offset: null,
		into: null,
		locking: [],
	});
}

/** INSERT and REPLACE. */
export function buildInsert(ctx: BuildContext, node: CstNodes['insert_statement' | 'replace_statement']): Insert {
	const target = nodeOf(node, 'insert_target');
	const rest = nodeOf(node, 'insert_rest');
	const name = nodeOf(target, 'qualified_name');
	const partition = findNode(target, 'name_list_in_parentheses');
	const columns = findNode(rest, 'insert_column_list');
	const query = findNode(rest, 'select_statement');
	const setList = findNode(rest, 'set_clause_list');
	const rowAlias = findNode(rest, 'row_alias');
	const rowColumns = rowAlias === null ? null : findNode(rowAlias, 'name_list_in_parentheses');
	const update = findNode(node, 'set_clause_list');
	return createNodeOf(node, {
		kind: 'insert',
		table: createNodeOf(name, { kind: 'insertTarget', name: qualifiedNameOf(ctx, name) }),
		columns: columns === null ? [] : nodePartsOf(columns, 'column_ref').map((item) => buildAssignmentTarget(ctx, item)),
		query: query !== null ? buildSelectStatement(ctx, query) : setList !== null ? null : buildInsertRows(ctx, rest),
		isReplace: node.kind === 'replace_statement',
		hint: hintOf(ctx, target),
		modifiers: modifiersOf([findNode(target, 'modifier_list')]),
		partitions: partition === null ? [] : nameListOf(ctx, partition),
		assignments: setList === null ? [] : buildSetClauses(ctx, setList),
		rowAlias: rowAlias === null
			? null
			: createNodeOf(rowAlias, {
				kind: 'rowAlias',
				name: nameOf(ctx, nodeOf(rowAlias, 'identifier')),
				columns: rowColumns === null ? [] : nameListOf(ctx, rowColumns),
			}),
		onDuplicateKeyUpdate: update === null ? [] : buildSetClauses(ctx, update),
	});
}

function optionalExpression(ctx: BuildContext, clause: CstNodes['where_clause'] | null): Expression | null {
	const expression = clause === null ? null : findNode(clause, 'expression');
	return expression === null ? null : buildExpression(ctx, expression);
}

/** ORDER BY and LIMIT of UPDATE and DELETE. A grammar check rejects an offset there, as the servers do. */
function sortAndLimit(
	ctx: BuildContext,
	node: CstNodes['update_statement' | 'delete_rest'],
): { orderBy: Update['orderBy']; limit: Expression | null } {
	const sort = findNode(node, 'sort_clause');
	const limit = findNode(node, 'select_limit');
	return {
		orderBy: sort === null ? [] : buildSortClause(ctx, sort),
		limit: limit === null ? null : buildLimit(ctx, limit).limit,
	};
}

export function buildUpdate(ctx: BuildContext, node: CstNodes['update_statement']): Update {
	const withNode = findNode(node, 'with_clause');
	return createNodeOf(node, {
		kind: 'update',
		with: withNode === null ? null : buildWithClause(ctx, withNode),
		hint: hintOf(ctx, node),
		modifiers: modifiersOf([findNode(node, 'modifier_list')]),
		tables: buildFromList(ctx, nodeOf(node, 'from_list')),
		assignments: buildSetClauses(ctx, nodeOf(node, 'set_clause_list')),
		where: optionalExpression(ctx, findNode(node, 'where_clause')),
		...sortAndLimit(ctx, node),
	});
}

/** A table of a DELETE of several tables. `.*` adds nothing. */
function buildDeleteTarget(ctx: BuildContext, node: CstNodes['delete_target']): DeleteTarget {
	return createNodeOf(node, {
		kind: 'deleteTarget',
		name: qualifiedNameOf(ctx, findNode(node, 'qualified_name') ?? node),
	});
}

export function buildDelete(ctx: BuildContext, node: CstNodes['delete_statement']): Delete {
	const withNode = findNode(node, 'with_clause');
	const rest = nodeOf(node, 'delete_rest');
	const quick = nodeOf(node, 'delete_quick');
	const fields = {
		kind: 'delete',
		with: withNode === null ? null : buildWithClause(ctx, withNode),
		hint: hintOf(ctx, node),
		modifiers: modifiersOf([findNode(node, 'modifier_list'), quick, findNode(quick, 'modifier_list')]),
		where: optionalExpression(ctx, findNode(rest, 'where_clause')),
		...sortAndLimit(ctx, rest),
	} as const;
	const list = findNode(rest, 'from_list');
	if (list !== null) {
		return createNodeOf(node, {
			...fields,
			targets: nodePartsOf(rest, 'delete_target').map((item) => buildDeleteTarget(ctx, item)),
			from: buildFromList(ctx, list),
		});
	}
	const parts = partsOf(rest);
	const name = nodeOf(rest, 'qualified_name');
	const partition = findNode(rest, 'name_list_in_parentheses');
	const where = parts.findIndex((part) => part.type === 'node' && part.kind === 'where_clause');
	if (where < 0) throw unexpectedNode(rest);
	const relation = createNodeOfAt(rest, name.start, endOfParts(rest, parts.slice(0, where)), {
		kind: 'relation',
		name: qualifiedNameOf(ctx, name),
		alias: buildAlias(ctx, findNode(rest, 'alias_clause')),
		partitions: partition === null ? [] : nameListOf(ctx, partition),
		indexHints: [],
		tableSample: null,
	});
	return createNodeOf(node, { ...fields, targets: [], from: [relation] });
}
