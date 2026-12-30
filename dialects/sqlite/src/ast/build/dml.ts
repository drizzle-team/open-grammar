import {
	childOf,
	findChild,
	findFilledChild,
	hasToken,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { ChildKind } from '../../../../../shared/ast/typed-cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, type CommandNode, createNodeOf, createNodeOfAt, type TriggerCommandNode } from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type {
	ConflictAction,
	Delete,
	Insert,
	OnConflict,
	Relation,
	ReturningClause,
	SetItem,
	Update,
	WithClause,
} from '../types/queries.ts';
import { buildExpression } from './expressions.ts';
import { childNodes, firstToken, levelsOf, nameOf, tokenOf } from './names.ts';
import {
	buildFrom,
	buildIndexElements,
	buildOptionalWithClause,
	buildSelectStatement,
	buildTargetList,
} from './queries.ts';

type DeleteNode =
	| CommandNode<'with DELETE FROM xfullname indexed_opt where_opt_ret'>
	| TriggerCommandNode<'DELETE FROM xfullname tridxby where_opt scanpt'>;

type UpdateNode =
	| CommandNode<'with UPDATE orconf xfullname indexed_opt SET setlist from where_opt_ret'>
	| TriggerCommandNode<'UPDATE orconf xfullname tridxby SET setlist from where_opt scanpt'>;

type InsertNode =
	| CommandNode<
		| 'with insert_cmd INTO xfullname idlist_opt select upsert'
		| 'with insert_cmd INTO xfullname idlist_opt DEFAULT VALUES returning'
	>
	| TriggerCommandNode<'scanpt insert_cmd INTO xfullname idlist_opt select upsert scanpt'>;

/** The action of `resolvetype`. */
export function conflictActionOf(node: CstNodes['resolvetype']): ConflictAction {
	const token = firstToken(node.kind === 'resolvetype' && node.children[0].type === 'node' ? node.children[0] : node);
	switch (token.kind) {
		case 'ROLLBACK':
			return 'rollback';
		case 'ABORT':
			return 'abort';
		case 'FAIL':
			return 'fail';
		case 'IGNORE':
			return 'ignore';
		case 'REPLACE':
			return 'replace';
	}
	throw unexpectedNode(node);
}

/** The action of `orconf` or `onconf`, or null when the clause is empty. */
export function optionalConflictAction(node: CstNodes['orconf' | 'onconf']): ConflictAction | null {
	const action = findChild(node, 'resolvetype');
	return action === null ? null : conflictActionOf(action);
}

/** `xfullname`: `name`, `schema.name`, and either with `AS alias`. */
function targetName(
	ctx: BuildContext,
	node: CstNodes['xfullname'],
): { readonly name: string[]; readonly nameEnd: number; readonly alias: CstNodes['nm'] | null } {
	const parts = childNodes(node, 'nm');
	const alias = hasToken(node, 'AS') ? parts.pop()! : null;
	return { name: parts.map((part) => nameOf(ctx, part)), nameEnd: parts[parts.length - 1].end, alias };
}

/** The table of UPDATE and DELETE, with the index clause after it. */
function buildTargetRelation(
	ctx: BuildContext,
	node: CstNodes['xfullname'],
	indexClause: CstNodes['indexed_opt' | 'tridxby'],
): Relation {
	const { name, alias } = targetName(ctx, node);
	const index = findFilledChild(indexClause, 'indexed_by');
	return createNodeOfAt(node, node.start, index === null ? node.end : index.end, {
		kind: 'relation',
		name,
		alias: alias === null ? null : createNodeOf(alias, { kind: 'alias', name: nameOf(ctx, alias) }),
		indexedBy: index !== null && hasToken(index, 'BY') ? nameOf(ctx, childOf(index, 'nm')) : null,
		canUseIndex: index === null || !hasToken(index, 'NOT'),
	});
}

/** `RETURNING selcollist` in the node, or null. */
function buildReturning(
	ctx: BuildContext,
	node: CstNodes['where_opt_ret' | 'where_opt' | 'returning' | 'upsert'],
): ReturningClause | null {
	const list = findChild(node, 'selcollist');
	if (list === null) return null;
	return createNodeOfAt(node, tokenOf(node, 'RETURNING').start, list.end, {
		kind: 'returning',
		targets: buildTargetList(ctx, list),
	});
}

/** The items of `setlist`, which nests once per item. */
export function buildSetList(ctx: BuildContext, node: CstNodes['setlist']): SetItem[] {
	return levelsOf(node).map((level): SetItem => {
		const value = buildExpression(ctx, childOf(level, 'expr'));
		const names = findChild(level, 'idlist');
		if (names !== null) {
			const targets = childNodes(names, 'nm').map((item) =>
				createNodeOf(item, { kind: 'assignmentTarget', name: nameOf(ctx, item) })
			);
			return createNodeOfAt(level, tokenOf(level, 'LP').start, level.end, {
				kind: 'multipleAssignment',
				targets,
				value,
			});
		}
		const name = childOf(level, 'nm');
		return createNodeOfAt(level, name.start, level.end, {
			kind: 'assignment',
			target: createNodeOf(name, { kind: 'assignmentTarget', name: nameOf(ctx, name) }),
			value,
		});
	});
}

/**
 * `where_opt_ret`, or `where_opt` in a trigger step: the WHERE condition and the RETURNING clause.
 * A step of a trigger has `tridxby` for the index clause, which a grammar check keeps empty, and no WITH.
 */
function whereAndReturning(
	ctx: BuildContext,
	node: DeleteNode | UpdateNode,
): { readonly where: Expression | null; readonly returning: ReturningClause | null } {
	const clause = findChild(node, 'where_opt_ret') ?? childOf(node, 'where_opt');
	const where = findChild(clause, 'expr');
	return { where: where === null ? null : buildExpression(ctx, where), returning: buildReturning(ctx, clause) };
}

function optionalWith(ctx: BuildContext, node: DeleteNode | UpdateNode | InsertNode): WithClause | null {
	const clause = findChild(node, 'with');
	return clause === null ? null : buildOptionalWithClause(ctx, clause);
}

function targetRelation(ctx: BuildContext, node: DeleteNode | UpdateNode): Relation {
	return buildTargetRelation(
		ctx,
		childOf(node, 'xfullname'),
		findChild(node, 'indexed_opt') ?? childOf(node, 'tridxby'),
	);
}

export function buildDelete(ctx: BuildContext, node: DeleteNode): Delete {
	return createNodeOf(node, {
		kind: 'delete',
		with: optionalWith(ctx, node),
		table: targetRelation(ctx, node),
		...whereAndReturning(ctx, node),
	});
}

export function buildUpdate(ctx: BuildContext, node: UpdateNode): Update {
	return createNodeOf(node, {
		kind: 'update',
		with: optionalWith(ctx, node),
		table: targetRelation(ctx, node),
		assignments: buildSetList(ctx, childOf(node, 'setlist')),
		from: buildFrom(ctx, childOf(node, 'from')),
		...whereAndReturning(ctx, node),
		conflictAction: optionalConflictAction(childOf(node, 'orconf')),
	});
}

/** The end of the children of the node before the first child of the kind. */
function endBeforeKind(node: CstNodes['upsert'], kind: ChildKind<CstNodes['upsert']>): number {
	let end = node.start;
	for (const child of node.children) {
		if (child.type === 'node' && child.kind === kind) break;
		if (child.type === 'token' || child.children.length > 0) end = child.end;
	}
	return end;
}

/** One ON CONFLICT clause of `upsert`, without the clauses after it. */
function buildOnConflict(ctx: BuildContext, node: CstNodes['upsert']): OnConflict {
	const sorting = findChild(node, 'sortlist');
	const wheres = childNodes(node, 'where_opt');
	const isUpdate = hasToken(node, 'UPDATE');
	const whereOf = (
		where: CstNodes['where_opt'] | undefined,
	):
		| Expression
		| null => (where === undefined || where.children.length === 0
			? null
			: buildExpression(ctx, childOf(where, 'expr')));
	let target = null;
	if (sorting !== null) {
		const targetWhere = wheres[0];
		target = createNodeOfAt(
			node,
			tokenOf(node, 'LP').start,
			targetWhere.children.length > 0 ? targetWhere.end : tokenOf(node, 'RP').end,
			{ kind: 'conflictTarget', elements: buildIndexElements(ctx, sorting, false), where: whereOf(targetWhere) },
		);
	}
	return createNodeOfAt(
		node,
		node.start,
		endBeforeKind(
			node,
			node.children.some((child) => child.type === 'node' && child.kind === 'upsert') ? 'upsert' : 'returning',
		),
		{
			kind: 'onConflict',
			target,
			action: isUpdate ? 'update' : 'nothing',
			assignments: isUpdate ? buildSetList(ctx, childOf(node, 'setlist')) : [],
			where: isUpdate ? whereOf(wheres[sorting === null ? 0 : 1]) : null,
		},
	);
}

export function buildInsert(ctx: BuildContext, node: InsertNode): Insert {
	const command = childOf(node, 'insert_cmd');
	const tableNode = childOf(node, 'xfullname');
	const { name, nameEnd, alias } = targetName(ctx, tableNode);
	const columns = findFilledChild(node, 'idlist_opt');
	const query = findChild(node, 'select');
	const upserts: OnConflict[] = [];
	let returning: ReturningClause | null = null;
	// The clauses nest on the right, one level per ON CONFLICT clause, so the walk is a loop.
	for (
		let current: CstNodes['upsert' | 'returning'] | null = findChild(node, 'upsert') ?? childOf(node, 'returning');
		current !== null;
	) {
		if (current.kind === 'returning' || productionOf(ctx, current) === 'RETURNING selcollist') {
			returning = buildReturning(ctx, current);
			break;
		}
		if (current.children.length === 0) break;
		upserts.push(buildOnConflict(ctx, current));
		current = findChild(current, 'upsert') ?? childOf(current, 'returning');
	}
	return createNodeOf(node, {
		kind: 'insert',
		with: optionalWith(ctx, node),
		table: createNodeOfAt(tableNode, tableNode.start, nameEnd, { kind: 'insertTarget', name }),
		alias: alias === null ? null : nameOf(ctx, alias),
		columns: columns === null
			? []
			: childNodes(childOf(columns, 'idlist'), 'nm').map((item) =>
				createNodeOf(item, { kind: 'assignmentTarget', name: nameOf(ctx, item) })
			),
		query: query === null ? null : buildSelectStatement(ctx, query),
		returning,
		conflictAction: hasToken(command, 'REPLACE') ? 'replace' : optionalConflictAction(childOf(command, 'orconf')),
		upserts,
	});
}
