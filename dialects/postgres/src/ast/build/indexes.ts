import type { CstNode } from '../../../../../shared/parser/types.ts';
import { childrenOfKind, wordOf, type BuildContext } from '../cst.ts';
import { childOf, createNode, findChild, hasToken } from '../../../../../shared/ast/cst.ts';
import type { CreateIndex } from '../types/tables.ts';
import { buildAccessMethod, buildNullsDistinct } from './columns.ts';
import { buildIndexElement } from './dml.ts';
import { buildWhere } from './queries.ts';
import { buildOptionalRelationOptions, buildTablespace } from './relations.ts';
import { buildRelationName } from './tables.ts';

/** Builds an IndexStmt. */
export function buildCreateIndex(ctx: BuildContext, node: CstNode): CreateIndex {
	const name = findChild(node, 'name') ?? findChild(childOf(node, 'opt_single_name'), 'ColId');
	const relation = buildRelationName(ctx, childOf(node, 'relation_expr'));
	const include = findChild(childOf(node, 'opt_include'), 'index_including_params');
	return createNode<CreateIndex>(node, {
		kind: 'createIndex',
		isUnique: hasToken(childOf(node, 'opt_unique'), 'UNIQUE'),
		isConcurrent: hasToken(childOf(node, 'opt_concurrently'), 'CONCURRENTLY'),
		hasIfNotExists: hasToken(node, 'IF_P'),
		name: name === null ? null : wordOf(ctx.source, name),
		table: relation.name,
		isOnly: relation.isOnly,
		accessMethod: buildAccessMethod(ctx, childOf(node, 'access_method_clause')),
		elements: childrenOfKind(childOf(node, 'index_params'), 'index_elem').map((item) => buildIndexElement(ctx, item)),
		include: include === null ? [] : childrenOfKind(include, 'index_elem').map((item) => buildIndexElement(ctx, item)),
		areNullsDistinct: buildNullsDistinct(childOf(node, 'opt_unique_null_treatment')),
		options: buildOptionalRelationOptions(ctx, childOf(node, 'opt_reloptions')),
		tablespace: buildTablespace(ctx, childOf(node, 'OptTableSpace')),
		where: buildWhere(ctx, childOf(node, 'where_clause')),
	});
}
