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
import type {
	AlterPublication,
	CreatePublication,
	PublicationAllSequences,
	PublicationAllTables,
	PublicationObject,
	PublicationSchema,
	PublicationTable,
} from '../types/access.ts';
import type { DefinitionElement } from '../types/options.ts';
import { buildOptionalExpression } from './expressions.ts';
import { buildNameList, buildQualifiedName } from './names.ts';
import { buildDefinition } from './options.ts';

/** Builds an opt_definition: `WITH definition` or empty. */
export function buildOptionalDefinition(ctx: BuildContext, node: CstNodes['opt_definition']): DefinitionElement[] {
	const definition = findChild(node, 'definition');
	return definition === null ? [] : buildDefinition(ctx, definition);
}

/** Builds a relation_expr or extended_relation_expr as a table name and its ONLY flag. `t *` is `t`. */
function buildTableName(
	ctx: BuildContext,
	node: CstNodes['relation_expr' | 'extended_relation_expr'],
): Pick<PublicationTable, 'name' | 'isOnly'> {
	const extended = node.kind === 'extended_relation_expr' ? node : findChild(node, 'extended_relation_expr');
	const holder = extended ?? node;
	return {
		name: buildQualifiedName(ctx, childOf(holder, 'qualified_name')),
		isOnly: extended !== null && hasToken(extended, 'ONLY'),
	};
}

function buildPublicationTable(
	ctx: BuildContext,
	node: CstNodes['PublicationObjSpec'],
	name: Pick<PublicationTable, 'name' | 'isOnly'>,
): PublicationTable {
	const columns = findChild(childOf(node, 'opt_column_list'), 'columnList');
	return createNode<PublicationTable>(node, {
		kind: 'publicationTable',
		...name,
		columns: columns === null ? [] : buildNameList(ctx, columns),
		where: buildOptionalExpression(ctx, findChild(childOf(node, 'OptWhereClause'), 'a_expr')),
	});
}

/**
 * Builds a pub_obj_list. An entry without `TABLE` or `TABLES IN SCHEMA` takes the kind of the entry before it,
 * as `preprocess_pubobj_list` in gram.y does. The grammar check rejects a list that starts with such an entry,
 * and the entries that do not fit the kind before them.
 */
export function buildPublicationObjects(ctx: BuildContext, list: CstNodes['pub_obj_list']): PublicationObject[] {
	let isTableKind = true;
	return childrenOfKind(list, 'PublicationObjSpec').map((item): PublicationObject => {
		const { text: production, matched } = matchProduction(ctx, item);
		switch (production) {
			case 'TABLE relation_expr opt_column_list OptWhereClause':
				isTableKind = true;
				return buildPublicationTable(ctx, item, buildTableName(ctx, childOf(matched, 'relation_expr')));
			case 'TABLES IN_P SCHEMA ColId':
				isTableKind = false;
				return createNode<PublicationSchema>(item, {
					kind: 'publicationSchema',
					name: wordOf(ctx.source, childOf(matched, 'ColId')),
				});
			case 'TABLES IN_P SCHEMA CURRENT_SCHEMA':
				isTableKind = false;
				return createNode<PublicationSchema>(item, { kind: 'publicationSchema', name: null });
			case 'ColId opt_column_list OptWhereClause': {
				const name = wordOf(ctx.source, childOf(matched, 'ColId'));
				if (isTableKind) return buildPublicationTable(ctx, item, { name: [name], isOnly: false });
				if (
					findFilledChild(matched, 'opt_column_list') !== null || findFilledChild(matched, 'OptWhereClause') !== null
				) throw unexpectedNode(item);
				return createNode<PublicationSchema>(item, { kind: 'publicationSchema', name });
			}
			case 'ColId indirection opt_column_list OptWhereClause':
			case 'extended_relation_expr opt_column_list OptWhereClause': {
				if (!isTableKind) throw unexpectedNode(item);
				const extended = findChild(matched, 'extended_relation_expr');
				const name = extended === null
					? {
						name: [
							wordOf(ctx.source, childOf(matched, 'ColId')),
							...buildQualifiedName(ctx, childOf(matched, 'indirection')),
						],
						isOnly: false,
					}
					: buildTableName(ctx, extended);
				return buildPublicationTable(ctx, item, name);
			}
			case 'CURRENT_SCHEMA':
				if (isTableKind) throw unexpectedNode(item);
				return createNode<PublicationSchema>(item, { kind: 'publicationSchema', name: null });
		}
		throw unexpectedNode(item);
	});
}

/** Builds a pub_all_obj_type_list: `ALL TABLES [EXCEPT (...)]` and `ALL SEQUENCES`. `TABLE` before a later except table adds nothing. */
function buildAllObjects(ctx: BuildContext, list: CstNodes['pub_all_obj_type_list']): PublicationObject[] {
	return childrenOfKind(list, 'PublicationAllObjSpec').map((item) => {
		if (hasToken(item, 'SEQUENCES')) {
			return createNode<PublicationAllSequences>(item, { kind: 'publicationAllSequences' });
		}
		const except = findChild(childOf(item, 'opt_pub_except_clause'), 'pub_except_obj_list');
		return createNode<PublicationAllTables>(item, {
			kind: 'publicationAllTables',
			exceptTables: except === null
				? []
				: childrenOfKind(except, 'PublicationExceptObjSpec').map((table) =>
					createNode<PublicationTable>(table, {
						kind: 'publicationTable',
						...buildTableName(ctx, childOf(table, 'relation_expr')),
						columns: [],
						where: null,
					})
				),
		});
	});
}

function buildObjects(
	ctx: BuildContext,
	node: CstNodes['CreatePublicationStmt' | 'AlterPublicationStmt'],
): PublicationObject[] {
	const objects = findChild(node, 'pub_obj_list');
	if (objects !== null) return buildPublicationObjects(ctx, objects);
	const all = findChild(node, 'pub_all_obj_type_list');
	return all === null ? [] : buildAllObjects(ctx, all);
}

export function buildCreatePublication(ctx: BuildContext, node: CstNodes['CreatePublicationStmt']): CreatePublication {
	return createNode<CreatePublication>(node, {
		kind: 'createPublication',
		name: wordOf(ctx.source, childOf(node, 'name')),
		objects: buildObjects(ctx, node),
		options: buildOptionalDefinition(ctx, childOf(node, 'opt_definition')),
	});
}

export function buildAlterPublication(ctx: BuildContext, node: CstNodes['AlterPublicationStmt']): AlterPublication {
	const definition = findChild(node, 'definition');
	let action: AlterPublication['action'] = 'set';
	if (definition !== null) action = 'setOptions';
	else if (hasToken(node, 'ADD_P')) action = 'add';
	else if (hasToken(node, 'DROP')) action = 'drop';
	return createNode<AlterPublication>(node, {
		kind: 'alterPublication',
		name: wordOf(ctx.source, childOf(node, 'name')),
		action,
		objects: buildObjects(ctx, node),
		options: definition === null ? [] : buildDefinition(ctx, definition),
	});
}
