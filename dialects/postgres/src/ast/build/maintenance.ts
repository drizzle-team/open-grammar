import {
	childOf,
	createNode,
	findChild,
	findFilledChild,
	hasToken,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { ChildKind, ProductionText } from '../../../../../shared/ast/typed-cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type { Relation } from '../types/queries.ts';
import type {
	Analyze,
	Checkpoint,
	Discard,
	Lock,
	LockMode,
	RefreshMaterializedView,
	Reindex,
	Repack,
	Truncate,
	UtilityOption,
	Vacuum,
	VacuumRelation,
} from '../types/utility.ts';
import { buildOptionalNameList } from './names.ts';
import { buildDropBehavior } from './object-types.ts';
import { buildRelationExpression } from './queries.ts';
import { buildRelationReference } from './utility-objects.ts';
import { buildOptionalUtilityOptions, buildUtilityOptionList, flagOption } from './utility-options.ts';

/** The options of `( utility_option_list )` or `opt_utility_option_list` in the node, or an empty list. */
function buildOptions(
	ctx: BuildContext,
	node: CstNodes['AnalyzeStmt' | 'VacuumStmt' | 'RepackStmt' | 'ReindexStmt' | 'CheckPointStmt'],
): UtilityOption[] {
	const list = findChild(node, 'utility_option_list');
	if (list !== null) return buildUtilityOptionList(ctx, list);
	const optional = findChild(node, 'opt_utility_option_list');
	return optional === null ? [] : buildOptionalUtilityOptions(ctx, optional);
}

/** The option of a keyword such as `VERBOSE` in an optional rule such as opt_verbose, or of a direct token. */
function pushFlag(
	options: UtilityOption[],
	node: CstNodes['AnalyzeStmt' | 'VacuumStmt' | 'RepackStmt' | 'ReindexStmt'],
	ruleKind: ChildKind<CstNodes['AnalyzeStmt' | 'VacuumStmt' | 'RepackStmt' | 'ReindexStmt']>,
	tokenKind: string,
	name: string,
): void {
	const rule = findFilledChild(node, ruleKind);
	if (rule !== null) {
		options.push(flagOption(rule, name));
		return;
	}
	const token = node.children.find((child) => child.type === 'token' && child.kind === tokenKind);
	if (token !== undefined) options.push(flagOption(token, name));
}

function buildVacuumRelations(ctx: BuildContext, node: CstNodes['AnalyzeStmt' | 'VacuumStmt']): VacuumRelation[] {
	const list = findChild(childOf(node, 'opt_vacuum_relation_list'), 'vacuum_relation_list');
	if (list === null) return [];
	return childrenOfKind(list, 'vacuum_relation').map((item) =>
		createNode<VacuumRelation>(item, {
			kind: 'vacuumRelation',
			relation: buildRelationExpression(ctx, childOf(item, 'relation_expr'), null, null),
			columns: buildOptionalNameList(ctx, childOf(item, 'opt_name_list')),
		})
	);
}

/** Builds a VacuumStmt. The keywords of the old syntax are options in the order of Postgres: full, freeze, verbose, analyze. */
export function buildVacuum(ctx: BuildContext, node: CstNodes['VacuumStmt']): Vacuum {
	const options = buildOptions(ctx, node);
	pushFlag(options, node, 'opt_full', 'FULL', 'full');
	pushFlag(options, node, 'opt_freeze', 'FREEZE', 'freeze');
	pushFlag(options, node, 'opt_verbose', 'VERBOSE', 'verbose');
	pushFlag(options, node, 'opt_analyze', 'ANALYZE', 'analyze');
	return createNode<Vacuum>(node, { kind: 'vacuum', options, relations: buildVacuumRelations(ctx, node) });
}

/** Builds an AnalyzeStmt. */
export function buildAnalyze(ctx: BuildContext, node: CstNodes['AnalyzeStmt']): Analyze {
	const options = buildOptions(ctx, node);
	pushFlag(options, node, 'opt_verbose', 'VERBOSE', 'verbose');
	return createNode<Analyze>(node, { kind: 'analyze', options, relations: buildVacuumRelations(ctx, node) });
}

/** Builds a RepackStmt: REPACK or CLUSTER. */
export function buildRepack(ctx: BuildContext, node: CstNodes['RepackStmt']): Repack {
	const isCluster = hasToken(node, 'CLUSTER');
	const options = buildOptions(ctx, node);
	pushFlag(options, node, 'opt_verbose', 'VERBOSE', 'verbose');
	const relation = findChild(node, 'qualified_name');
	const columns = findChild(node, 'opt_name_list');
	const specification = findChild(node, 'cluster_index_specification');
	const indexName = findChild(node, 'name') ?? (specification === null ? null : findChild(specification, 'name'));
	return createNode<Repack>(node, {
		kind: 'repack',
		command: isCluster ? 'cluster' : 'repack',
		options,
		relation: relation === null ? null : buildRelationReference(ctx, relation),
		columns: columns === null ? [] : buildOptionalNameList(ctx, columns),
		indexName: indexName === null ? null : wordOf(ctx.source, indexName),
		usesIndex: isCluster || hasToken(node, 'INDEX') || findFilledChild(node, 'opt_usingindex') !== null,
	});
}

/** Builds a ReindexStmt. `CONCURRENTLY` after the target is the option `concurrently` at the end of the list, as in Postgres. */
export function buildReindex(ctx: BuildContext, node: CstNodes['ReindexStmt']): Reindex {
	const options = buildOptions(ctx, node);
	pushFlag(options, node, 'opt_concurrently', 'CONCURRENTLY', 'concurrently');
	const relationTarget = findChild(node, 'reindex_target_relation');
	const allTarget = findChild(node, 'reindex_target_all');
	let target: Reindex['target'];
	let relation: Relation | null = null;
	let name: CstNodes['ColId' | 'name'] | null = null;
	if (relationTarget !== null) {
		target = hasToken(relationTarget, 'INDEX') ? 'index' : 'table';
		relation = buildRelationReference(ctx, childOf(node, 'qualified_name'));
	} else if (allTarget !== null) {
		target = hasToken(allTarget, 'SYSTEM_P') ? 'system' : 'database';
		name = findChild(childOf(node, 'opt_single_name'), 'ColId');
	} else if (hasToken(node, 'SCHEMA')) {
		target = 'schema';
		name = childOf(node, 'name');
	} else {
		throw unexpectedNode(node);
	}
	return createNode<Reindex>(node, {
		kind: 'reindex',
		target,
		options,
		relation,
		name: name === null ? null : wordOf(ctx.source, name),
	});
}

/** Builds a CheckPointStmt. */
export function buildCheckpoint(ctx: BuildContext, node: CstNodes['CheckPointStmt']): Checkpoint {
	return createNode<Checkpoint>(node, { kind: 'checkpoint', options: buildOptions(ctx, node) });
}

function buildRelationList(ctx: BuildContext, node: CstNodes['TruncateStmt' | 'LockStmt']): Relation[] {
	return childrenOfKind(childOf(node, 'relation_expr_list'), 'relation_expr').map((item) =>
		buildRelationExpression(ctx, item, null, null)
	);
}

/** Builds a TruncateStmt. */
export function buildTruncate(ctx: BuildContext, node: CstNodes['TruncateStmt']): Truncate {
	return createNode<Truncate>(node, {
		kind: 'truncate',
		relations: buildRelationList(ctx, node),
		restartsIdentity: hasToken(childOf(node, 'opt_restart_seqs'), 'RESTART'),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}

const lockModes: Partial<Record<ProductionText<CstNodes['lock_type']>, LockMode>> = {
	'ACCESS SHARE': 'accessShare',
	'ROW SHARE': 'rowShare',
	'ROW EXCLUSIVE': 'rowExclusive',
	'SHARE UPDATE EXCLUSIVE': 'shareUpdateExclusive',
	SHARE: 'share',
	'SHARE ROW EXCLUSIVE': 'shareRowExclusive',
	EXCLUSIVE: 'exclusive',
	'ACCESS EXCLUSIVE': 'accessExclusive',
};

/** Builds a LockStmt. */
export function buildLock(ctx: BuildContext, node: CstNodes['LockStmt']): Lock {
	const type = findChild(childOf(node, 'opt_lock'), 'lock_type');
	const mode = type === null ? 'accessExclusive' : lockModes[productionOf(ctx, type)];
	if (mode === undefined) throw unexpectedNode(node);
	return createNode<Lock>(node, {
		kind: 'lock',
		relations: buildRelationList(ctx, node),
		mode,
		waitPolicy: hasToken(childOf(node, 'opt_nowait'), 'NOWAIT') ? 'noWait' : 'wait',
	});
}

/** Builds a RefreshMatViewStmt. */
export function buildRefreshMaterializedView(
	ctx: BuildContext,
	node: CstNodes['RefreshMatViewStmt'],
): RefreshMaterializedView {
	return createNode<RefreshMaterializedView>(node, {
		kind: 'refreshMaterializedView',
		isConcurrent: hasToken(childOf(node, 'opt_concurrently'), 'CONCURRENTLY'),
		relation: buildRelationReference(ctx, childOf(node, 'qualified_name')),
		hasData: !hasToken(childOf(node, 'opt_with_data'), 'NO'),
	});
}

/** Builds a DiscardStmt. */
export function buildDiscard(ctx: BuildContext, node: CstNodes['DiscardStmt']): Discard {
	const production = productionOf(ctx, node);
	const targets: Partial<Record<ProductionText<CstNodes['DiscardStmt']>, Discard['target']>> = {
		'DISCARD ALL': 'all',
		'DISCARD TEMP': 'temporary',
		'DISCARD TEMPORARY': 'temporary',
		'DISCARD PLANS': 'plans',
		'DISCARD SEQUENCES': 'sequences',
	};
	const target = targets[production];
	if (target === undefined) throw unexpectedNode(node);
	return createNode<Discard>(node, { kind: 'discard', target });
}
