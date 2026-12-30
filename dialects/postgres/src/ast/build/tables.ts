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
import type { Expression } from '../types/expressions.ts';
import type { QualifiedName } from '../types/node.ts';
import type {
	CreateTable,
	CreateTableAs,
	OnCommitAction,
	PartitionElement,
	PartitionSpecification,
} from '../types/tables.ts';
import { buildPartitionBound, buildTableElements } from './columns.ts';
import { buildExpression } from './expressions.ts';
import { buildFunctionExpression } from './functions.ts';
import { buildQualifiedName, buildQualifiedNameList } from './names.ts';
import { buildRelationExpression, buildSelectStatement } from './queries.ts';
import {
	buildHasData,
	buildOptionalColumns,
	buildOptionalRelationOptions,
	buildPersistence,
	buildTableAccessMethod,
	buildTablespace,
} from './relations.ts';

/** The name and the ONLY flag of a relation_expr. `name *` is `name`. */
export function buildRelationName(
	ctx: BuildContext,
	node: CstNodes['relation_expr'],
): { name: QualifiedName; isOnly: boolean } {
	const relation = buildRelationExpression(ctx, node, null, null);
	return { name: relation.name, isOnly: relation.isOnly };
}

export function buildOnCommit(node: CstNodes['OnCommitOption']): OnCommitAction | null {
	if (node.children.length === 0) return null;
	if (hasToken(node, 'DROP')) return 'drop';
	return hasToken(node, 'DELETE_P') ? 'deleteRows' : 'preserveRows';
}

function buildPartitionSpecification(
	ctx: BuildContext,
	node: CstNodes['OptPartitionSpec'],
): PartitionSpecification | null {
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

function buildPartitionElement(ctx: BuildContext, node: CstNodes['part_elem']): PartitionElement {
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
export function buildCreateTable(ctx: BuildContext, node: CstNodes['CreateStmt']): CreateTable {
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
		...buildTableElements(ctx, elements),
		inherits: inheritList === null ? [] : buildQualifiedNameList(ctx, inheritList),
		partitionBy: buildPartitionSpecification(ctx, childOf(node, 'OptPartitionSpec')),
		accessMethod: buildTableAccessMethod(ctx, childOf(node, 'table_access_method_clause')),
		options: buildOptionalRelationOptions(ctx, childOf(node, 'OptWith')),
		onCommit: buildOnCommit(childOf(node, 'OnCommitOption')),
		tablespace: buildTablespace(ctx, childOf(node, 'OptTableSpace')),
	});
}

/** Builds a CreateAsStmt: `CREATE TABLE name AS query`. */
export function buildCreateTableAs(ctx: BuildContext, node: CstNodes['CreateAsStmt']): CreateTableAs {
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
