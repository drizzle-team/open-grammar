import { childOf, createNode, findChild, hasToken } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, integerOf, wordOf } from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type { AlterStatistics, CreateStatistics, StatisticsElement } from '../types/tables.ts';
import { buildExpression } from './expressions.ts';
import { buildFunctionExpression } from './functions.ts';
import { buildOptionalNameList, buildQualifiedName } from './names.ts';
import { buildFromList } from './queries.ts';

/** Builds a CreateStatsStmt. */
export function buildCreateStatistics(ctx: BuildContext, node: CstNodes['CreateStatsStmt']): CreateStatistics {
	const name = findChild(node, 'any_name') ?? findChild(childOf(node, 'opt_qualified_name'), 'any_name');
	return createNode<CreateStatistics>(node, {
		kind: 'createStatistics',
		name: name === null ? null : buildQualifiedName(ctx, name),
		hasIfNotExists: hasToken(node, 'IF_P'),
		statisticsKinds: buildOptionalNameList(ctx, childOf(node, 'opt_name_list')),
		elements: childrenOfKind(childOf(node, 'stats_params'), 'stats_param').map((item) =>
			buildStatisticsElement(ctx, item)
		),
		from: buildFromList(ctx, childOf(node, 'from_list')),
	});
}

function buildStatisticsElement(ctx: BuildContext, node: CstNodes['stats_param']): StatisticsElement {
	const name = findChild(node, 'ColId');
	if (name !== null) {
		return createNode<StatisticsElement>(node, {
			kind: 'statisticsElement',
			column: wordOf(ctx.source, name),
			expression: null,
		});
	}
	const call = findChild(node, 'func_expr_windowless');
	const expression: Expression = call === null
		? buildExpression(ctx, childOf(node, 'a_expr'))
		: buildFunctionExpression(ctx, call);
	// `(a)` is the same as the column `a`.
	if (expression.kind === 'columnReference' && expression.name.length === 1) {
		return createNode<StatisticsElement>(node, {
			kind: 'statisticsElement',
			column: expression.name[0],
			expression: null,
		});
	}
	return createNode<StatisticsElement>(node, { kind: 'statisticsElement', column: null, expression });
}

/** Builds an AlterStatsStmt. */
export function buildAlterStatistics(ctx: BuildContext, node: CstNodes['AlterStatsStmt']): AlterStatistics {
	return createNode<AlterStatistics>(node, {
		kind: 'alterStatistics',
		name: buildQualifiedName(ctx, childOf(node, 'any_name')),
		hasIfExists: hasToken(node, 'IF_P'),
		target: buildSetStatisticsValue(ctx, childOf(node, 'set_statistics_value')),
	});
}

/** The value of a set_statistics_value: a signed integer, or null for DEFAULT. */
export function buildSetStatisticsValue(ctx: BuildContext, node: CstNodes['set_statistics_value']): number | null {
	const value = findChild(node, 'SignedIconst');
	if (value === null) return null;
	const magnitude = integerOf(ctx.source, childOf(value, 'Iconst'));
	return hasToken(value, '-') ? -magnitude : magnitude;
}
