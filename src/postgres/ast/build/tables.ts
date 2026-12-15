import type { CstNode } from '../../../core/types.ts';
import { childrenOfKind, wordOf } from '../../cst-helpers.ts';
import { type BuildContext, childOf, createNode, findChild, findFilledChild, hasToken, unexpectedNode } from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type { QualifiedName } from '../types/node.ts';
import type { DefinitionElement } from '../types/options.ts';
import type { CreateTable, CreateTableAs, OnCommitAction, PartitionElement, PartitionSpecification, RelationPersistence } from '../types/tables.ts';
import { buildPartitionBound, buildTableElementList } from './columns.ts';
import { buildExpression } from './expressions.ts';
import { buildFunctionExpression } from './functions.ts';
import { buildNameList, buildQualifiedName, buildQualifiedNameList } from './names.ts';
import { buildRelationOptions } from './options.ts';
import { buildRelationExpression, buildSelectStatement } from './queries.ts';

/** Builds an OptTemp or OptNoLog. */
export function buildPersistence(node: CstNode): RelationPersistence {
	if (hasToken(node, 'TEMPORARY', 'TEMP')) return 'temporary';
	return hasToken(node, 'UNLOGGED') ? 'unlogged' : 'permanent';
}

/** The name and the ONLY flag of a relation_expr. `name *` is `name`. */
export function buildRelationName(ctx: BuildContext, node: CstNode): { name: QualifiedName; isOnly: boolean } {
	const relation = buildRelationExpression(ctx, node, null, null);
	return { name: relation.name, isOnly: relation.isOnly };
}

/** The options of an opt_reloptions or OptWith. `WITHOUT OIDS` gives no options. */
export function buildOptionalRelationOptions(ctx: BuildContext, node: CstNode): DefinitionElement[] {
	const options = findChild(node, 'reloptions');
	return options === null ? [] : buildRelationOptions(ctx, options);
}

/** The name of a table_access_method_clause, or null. */
export function buildTableAccessMethod(ctx: BuildContext, node: CstNode): string | null {
	const name = findChild(node, 'name');
	return name === null ? null : wordOf(ctx.source, name);
}

/** The name of an OptTableSpace, or null. */
export function buildTablespace(ctx: BuildContext, node: CstNode): string | null {
	const name = findChild(node, 'name');
	return name === null ? null : wordOf(ctx.source, name);
}

export function buildOnCommit(node: CstNode): OnCommitAction | null {
	if (node.children.length === 0) return null;
	if (hasToken(node, 'DROP')) return 'drop';
	return hasToken(node, 'DELETE_P') ? 'deleteRows' : 'preserveRows';
}

/** The names of an opt_column_list, or an empty list. */
export function buildOptionalColumns(ctx: BuildContext, node: CstNode): string[] {
	const list = findChild(node, 'columnList');
	return list === null ? [] : buildNameList(ctx, list);
}

function buildPartitionSpecification(ctx: BuildContext, node: CstNode): PartitionSpecification | null {
	const spec = findChild(node, 'PartitionSpec');
	if (spec === null) return null;
	// Postgres compares the strategy without regard to case, so a quoted "LIST" is `list`.
	const strategy = wordOf(ctx.source, childOf(spec, 'ColId')).toLowerCase();
	if (strategy !== 'list' && strategy !== 'range' && strategy !== 'hash') throw unexpectedNode(spec);
	return createNode<PartitionSpecification>(spec, {
		kind: 'partitionSpecification',
		strategy,
		elements: childrenOfKind(childOf(spec, 'part_params'), 'part_elem').map((item) => buildPartitionElement(ctx, item)),
	});
}

function buildPartitionElement(ctx: BuildContext, node: CstNode): PartitionElement {
	const collation = findFilledChild(node, 'opt_collate');
	const operatorClass = findFilledChild(node, 'opt_qualified_name');
	let column: string | null = null;
	let expression: Expression | null = null;
	const name = findChild(node, 'ColId');
	if (name !== null) {
		column = wordOf(ctx.source, name);
	} else {
		const call = findChild(node, 'func_expr_windowless');
		expression = call === null ? buildExpression(ctx, childOf(node, 'a_expr')) : buildFunctionExpression(ctx, call);
		// `(a)` is the same as the column `a`.
		if (expression.kind === 'columnReference' && expression.name.length === 1) {
			column = expression.name[0];
			expression = null;
		}
	}
	return createNode<PartitionElement>(node, {
		kind: 'partitionElement',
		column,
		expression,
		collation: collation === null ? null : buildQualifiedName(ctx, childOf(collation, 'any_name')),
		operatorClass: operatorClass === null ? null : buildQualifiedName(ctx, childOf(operatorClass, 'any_name')),
	});
}

/** Builds a CreateStmt: CREATE TABLE with columns, `OF type` or `PARTITION OF parent`. */
export function buildCreateTable(ctx: BuildContext, node: CstNode): CreateTable {
	const names = childrenOfKind(node, 'qualified_name');
	const isPartition = hasToken(node, 'PARTITION');
	const ofType = !isPartition && hasToken(node, 'OF') ? childOf(node, 'any_name') : null;
	const elements = findChild(node, 'OptTableElementList') ?? childOf(node, 'OptTypedTableElementList');
	const inherits = findChild(node, 'OptInherit');
	const inheritList = inherits === null ? null : findChild(inherits, 'qualified_name_list');
	const bound = findChild(node, 'PartitionBoundSpec');
	return createNode<CreateTable>(node, {
		kind: 'createTable',
		name: buildQualifiedName(ctx, names[0]),
		persistence: buildPersistence(childOf(node, 'OptTemp')),
		hasIfNotExists: hasToken(node, 'IF_P'),
		ofType: ofType === null ? null : buildQualifiedName(ctx, ofType),
		partitionOf: isPartition ? buildQualifiedName(ctx, names[1]) : null,
		partitionBound: bound === null ? null : buildPartitionBound(ctx, bound),
		elements: buildTableElementList(ctx, elements),
		inherits: inheritList === null ? [] : buildQualifiedNameList(ctx, inheritList),
		partitionBy: buildPartitionSpecification(ctx, childOf(node, 'OptPartitionSpec')),
		accessMethod: buildTableAccessMethod(ctx, childOf(node, 'table_access_method_clause')),
		options: buildOptionalRelationOptions(ctx, childOf(node, 'OptWith')),
		onCommit: buildOnCommit(childOf(node, 'OnCommitOption')),
		tablespace: buildTablespace(ctx, childOf(node, 'OptTableSpace')),
	});
}

/** True unless an opt_with_data says `WITH NO DATA`. */
export function buildHasData(node: CstNode): boolean {
	return !hasToken(node, 'NO');
}

/** Builds a CreateAsStmt: `CREATE TABLE name AS query`. */
export function buildCreateTableAs(ctx: BuildContext, node: CstNode): CreateTableAs {
	const target = childOf(node, 'create_as_target');
	return createNode<CreateTableAs>(node, {
		kind: 'createTableAs',
		name: buildQualifiedName(ctx, childOf(target, 'qualified_name')),
		persistence: buildPersistence(childOf(node, 'OptTemp')),
		hasIfNotExists: hasToken(node, 'IF_P'),
		columns: buildOptionalColumns(ctx, childOf(target, 'opt_column_list')),
		accessMethod: buildTableAccessMethod(ctx, childOf(target, 'table_access_method_clause')),
		options: buildOptionalRelationOptions(ctx, childOf(target, 'OptWith')),
		onCommit: buildOnCommit(childOf(target, 'OnCommitOption')),
		tablespace: buildTablespace(ctx, childOf(target, 'OptTableSpace')),
		query: buildSelectStatement(ctx, childOf(node, 'SelectStmt')),
		hasData: buildHasData(childOf(node, 'opt_with_data')),
	});
}

