import {
	childOf,
	createNode,
	findChild,
	findFilledChild,
	hasToken,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { buildStatementNode } from '../builder.ts';
import { type BuildContext, childrenOfKind, nodeAt, wordOf } from '../cst.ts';
import type { CreateSchema, SchemaElement } from '../types/access.ts';
import { buildRoleSpecification } from './roles.ts';

/** Builds a CreateSchemaStmt. The schema elements are statements of other families. */
export function buildCreateSchema(ctx: BuildContext, node: CstNodes['CreateSchemaStmt']): CreateSchema {
	const name = findChild(node, 'ColId') ?? findFilledChild(node, 'opt_single_name');
	const role = findChild(node, 'RoleSpec');
	return createNode<CreateSchema>(node, {
		kind: 'createSchema',
		name: name === null ? null : wordOf(ctx.source, name),
		authorization: role === null ? null : buildRoleSpecification(ctx, role),
		hasIfNotExists: hasToken(node, 'IF_P'),
		elements: childrenOfKind(childOf(node, 'OptSchemaEltList'), 'schema_stmt').map((item) =>
			buildSchemaElement(ctx, nodeAt(item, 0))
		),
	});
}

const schemaElementKinds = new Set([
	'createTable',
	'createIndex',
	'createSequence',
	'createTrigger',
	'grant',
	'createView',
]);

function buildSchemaElement(
	ctx: BuildContext,
	node: CstNodes['CreateSeqStmt' | 'CreateStmt' | 'ViewStmt' | 'IndexStmt' | 'CreateTrigStmt' | 'GrantStmt'],
): SchemaElement {
	const statement = buildStatementNode(ctx, node);
	if (!schemaElementKinds.has(statement.kind)) throw unexpectedNode(node);
	return statement as SchemaElement;
}
