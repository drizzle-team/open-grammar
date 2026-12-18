import type { CstElement, CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { createNodeOf, createNodeOfAt, findNode, findToken, hasPart, isNodePart, isTokenPart, itemsOf, nodeOf, nodePartsOf, partsOf, type BuildContext } from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type { AssignmentTarget, Delete, Insert, InsertInfile, InsertIntoFunction, Relation, Setting, Update, Values } from '../types/queries.ts';
import type { Partition } from '../types/tables.ts';
import { parse } from '../../dialect.ts';
import { buildElementExpression, buildExpression, buildQueryParameter } from './expressions.ts';
import { clusterOf, nameOf, qualifiedNameOf, stringOfToken } from './names.ts';
import { buildAssignments, buildQueryInBrackets, buildSelectStatement, buildSettingList, buildTableFunction, buildWithClause } from './queries.ts';

/** The settings of a `settings_clause`, which can be empty. */
function settingsOf(ctx: BuildContext, node: CstNode | null): Setting[] {
	return node === null ? [] : buildSettingList(ctx, findNode(node, 'setting_list'));
}

/**
 * The rows of the inline data of VALUES, read as expressions, or null when the data is no list of rows in brackets. The
 * server reads them with the input format Values, which takes values and expressions in each row.
 */
function buildValuesRows(ctx: BuildContext, data: CstToken): Values | null {
	const prefix = 'SELECT ';
	if (data.start < prefix.length) return null;
	const source = ' '.repeat(data.start - prefix.length) + prefix + ctx.source.slice(data.start, data.end);
	const result = parse(source, ctx.options);
	const statement = result.statements.find((item) => item.cst.children.length > 0);
	if (result.errors.length > 0 || result.statements.filter((item) => item.cst.children.length > 0).length !== 1 || statement === undefined) return null;
	const rowsContext: BuildContext = { ...ctx, source };
	const items: CstNode[] = [];
	const pending: CstElement[] = [statement.cst];
	while (pending.length > 0) {
		const current = pending.pop() as CstElement;
		if (current.type !== 'node') continue;
		if (current.kind === 'aliased_expression') {
			items.push(current);
			continue;
		}
		for (let index = current.children.length - 1; index >= 0; index--) pending.push(current.children[index]);
	}
	const rows: Expression[][] = [];
	for (const item of items) {
		if (item.children.length !== 1) return null;
		let operand: CstElement = item.children[0];
		while (operand.type === 'node' && operand.kind !== 'operand' && operand.children.length === 1) operand = operand.children[0];
		while (operand.type === 'node' && operand.kind === 'operand' && operand.children.length === 1 && isNodePart(operand.children[0], 'operand')) operand = operand.children[0];
		if (!isNodePart(operand, 'operand') || !isTokenPart(operand.children[0], '(')) return null;
		const elements: CstNode[] = [];
		for (const child of operand.children) {
			if (isNodePart(child, 'bracket_element')) elements.push(child);
			else if (child.type === 'node') elements.push(...nodePartsOf(child, 'bracket_element'));
		}
		rows.push(elements.map((element) => buildElementExpression(rowsContext, element)));
	}
	return createNodeOf(data, { kind: 'values', rows });
}

/** The columns of the list in brackets: the names, and the other expressions, such as `* EXCEPT (a)`. */
function insertColumnsOf(ctx: BuildContext, node: CstNode): { columns: AssignmentTarget[]; matchers: Expression[] } {
	const columns: AssignmentTarget[] = [];
	const matchers: Expression[] = [];
	for (const element of itemsOf(node, 'element')) {
		const expression = buildElementExpression(ctx, element);
		if (expression.kind === 'columnReference') columns.push(createNodeOf(element, { kind: 'assignmentTarget', name: expression.name.join('.') }));
		else matchers.push(expression);
	}
	return { columns, matchers };
}

/**
 * `INSERT INTO [TABLE] target [(columns)] ...`, and `INSERT INTO FUNCTION f(...)`. A query in the brackets after the table
 * is the query of the INSERT.
 */
export function buildInsert(ctx: BuildContext, node: CstNode): Insert | InsertIntoFunction {
	const target = nodeOf(node, 'insert_target');
	const columnsNode = nodeOf(node, 'insert_columns');
	const source = nodeOf(node, 'insert_source');
	const withNode = findNode(node, 'with_clause');
	const { columns, matchers } = insertColumnsOf(ctx, columnsNode);
	const bracketQuery = findNode(columnsNode, 'select_no_parens') ?? findNode(columnsNode, 'select_with_parens');
	const returning = findNode(node, 'select_with_parens');
	const infileToken = findToken(node, 'FROM_INFILE');
	const parts = partsOf(node);
	const strings = parts.filter((part): part is CstToken => isTokenPart(part, 'STRING'));
	const infile: InsertInfile | null =
		infileToken === null
			? null
			: createNodeOfAt(infileToken, infileToken.start, (strings[1] ?? strings[0]).end, { kind: 'insertInfile', file: stringOfToken(ctx, strings[0]), compression: strings[1] === undefined ? null : stringOfToken(ctx, strings[1]) });
	const settings = settingsOf(ctx, findNode(node, 'settings_clause'));
	const sourceParts = partsOf(source);
	const first = sourceParts[0];
	const dataToken = findDataToken(source);
	let query: Insert['query'] = bracketQuery === null ? null : buildQueryInBrackets(ctx, bracketQuery);
	let format: string | null = null;
	let formatSettings: Setting[] = [];
	if (isTokenPart(first, 'VALUES')) {
		format = 'Values';
		formatSettings = settingsOf(ctx, findNode(source, 'settings_clause'));
		query = dataToken === null ? null : buildValuesRows(ctx, dataToken);
	} else if (isNodePart(first, 'format_clause')) {
		format = nameOf(ctx, nodeOf(first, 'name'));
		formatSettings = settingsOf(ctx, findNode(source, 'settings_clause'));
	} else if (isNodePart(first, 'select_statement')) {
		query = buildSelectStatement(ctx, first);
		const formatClause = findNode(nodeOf(source, 'insert_format'), 'format_clause');
		if (formatClause !== null) format = nameOf(ctx, nodeOf(formatClause, 'name'));
	}
	const parts2 = {
		with: withNode === null ? null : buildWithClause(ctx, withNode),
		columns,
		columnMatchers: matchers,
		infile,
		settings,
		format,
		formatSettings,
		data: dataToken === null ? null : ctx.source.slice(dataToken.start, dataToken.end),
		returningQuery: returning === null ? null : buildQueryInBrackets(ctx, returning),
		query,
	};
	if (hasPart(target, 'FUNCTION')) {
		const call = buildTableFunction(ctx, target);
		const partition = findNode(target, 'expression');
		return createNodeOf(node, { kind: 'insertIntoFunction', function: call, partitionBy: partition === null ? null : buildExpression(ctx, partition), ...parts2 });
	}
	const name = nodeOf(target, 'qualified_name');
	return createNodeOf(node, { kind: 'insert', table: createNodeOf(name, { kind: 'insertTarget', name: qualifiedNameOf(ctx, name) }), ...parts2 });
}

/** The INSERT_DATA token of the source of an INSERT, also after the format of its query. */
function findDataToken(node: CstNode): CstToken | null {
	const pending: CstElement[] = [node];
	while (pending.length > 0) {
		const current = pending.pop() as CstElement;
		if (current.type === 'token') {
			if (current.kind === 'INSERT_DATA') return current;
			continue;
		}
		if (current.kind === 'select_statement') continue;
		pending.push(...current.children);
	}
	return null;
}

/** The partitions of `IN PARTITION p, ...`. */
export function buildInPartition(ctx: BuildContext, node: CstNode | null): Partition[] {
	if (node === null) return [];
	const inPartition = node.kind === 'in_partition' ? node : findNode(node, 'in_partition');
	if (inPartition === null) return [];
	return itemsOf(inPartition, 'partition').map((item) => buildPartition(ctx, item));
}

/** A partition: an expression, `ID 'id'` or ALL. */
export function buildPartition(ctx: BuildContext, node: CstNode): Partition {
	const [first, second] = node.children;
	if (isTokenPart(first, 'ALL')) return createNodeOf(node, { kind: 'partition', value: null, id: null, isAll: true });
	if (isTokenPart(first, 'ID')) {
		const id = isTokenPart(second, 'STRING') ? createNodeOf(second, { kind: 'stringLiteral', value: stringOfToken(ctx, second) }) : buildQueryParameter(ctx, second as CstNode);
		return createNodeOf(node, { kind: 'partition', value: null, id, isAll: false });
	}
	if (isNodePart(first, 'expression')) return createNodeOf(node, { kind: 'partition', value: buildExpression(ctx, first), id: null, isAll: false });
	throw unexpectedNode(node);
}

/** The table of DELETE and UPDATE. */
function relationOf(ctx: BuildContext, node: CstNode): Relation {
	return createNodeOf(node, { kind: 'relation', name: qualifiedNameOf(ctx, node), alias: null, uuid: null, isFinal: false, sample: null, stream: null });
}

/** `DELETE FROM t [ON CLUSTER c] [IN PARTITION p] WHERE expr [SETTINGS ...]`. */
export function buildDelete(ctx: BuildContext, node: CstNode): Delete {
	return createNodeOf(node, {
		kind: 'delete',
		table: relationOf(ctx, nodeOf(node, 'qualified_name')),
		cluster: clusterOf(ctx, node),
		partitions: buildInPartition(ctx, node),
		where: buildExpression(ctx, nodeOf(node, 'expression')),
		settings: settingsOf(ctx, findNode(node, 'settings_clause')),
	});
}

/** `UPDATE t [ON CLUSTER c] SET a = expr, ... [IN PARTITION p] WHERE expr [SETTINGS ...]`. */
export function buildUpdate(ctx: BuildContext, node: CstNode): Update {
	const where = nodePartsOf(node, 'expression');
	return createNodeOf(node, {
		kind: 'update',
		table: relationOf(ctx, nodeOf(node, 'qualified_name')),
		cluster: clusterOf(ctx, node),
		assignments: buildAssignments(ctx, nodeOf(node, 'assignment_list')),
		partitions: buildInPartition(ctx, node),
		where: buildExpression(ctx, where[where.length - 1]),
		settings: settingsOf(ctx, findNode(node, 'settings_clause')),
	});
}
