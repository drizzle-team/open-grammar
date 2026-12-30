import {
	childOf,
	createNode,
	findFilledChild,
	hasToken,
	matchProduction,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { ProductionText } from '../../../../../shared/ast/typed-cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { buildStatementNode } from '../builder.ts';
import { type BuildContext, childrenOfKind, nodeAt, wordOf } from '../cst.ts';
import type { CreateRule, RuleAction } from '../types/routines.ts';
import { buildQualifiedName } from './names.ts';
import { buildWhere } from './queries.ts';

const ruleEvents: Partial<Record<ProductionText<CstNodes['event']>, CreateRule['event']>> = {
	SELECT: 'select',
	INSERT: 'insert',
	UPDATE: 'update',
	DELETE_P: 'delete',
};

/** Builds a RuleStmt. `DO ALSO` and `DO` are one form, and `NOTHING` and `()` give no actions. */
export function buildCreateRule(ctx: BuildContext, node: CstNodes['RuleStmt']): CreateRule {
	const event = ruleEvents[productionOf(ctx, childOf(node, 'event'))];
	if (event === undefined) throw unexpectedNode(node);
	return createNode<CreateRule>(node, {
		kind: 'createRule',
		hasOrReplace: findFilledChild(node, 'opt_or_replace') !== null,
		name: wordOf(ctx.source, childOf(node, 'name')),
		event,
		table: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		where: buildWhere(ctx, childOf(node, 'where_clause')),
		isInstead: hasToken(childOf(node, 'opt_instead'), 'INSTEAD'),
		actions: buildRuleActions(ctx, childOf(node, 'RuleActionList')),
	});
}

function buildRuleActions(ctx: BuildContext, node: CstNodes['RuleActionList']): RuleAction[] {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'NOTHING':
			return [];
		case 'RuleActionStmt':
			return [buildRuleAction(ctx, childOf(matched, 'RuleActionStmt'))];
		case '( RuleActionMulti )': {
			const actions: RuleAction[] = [];
			for (const item of childrenOfKind(childOf(matched, 'RuleActionMulti'), 'RuleActionStmtOrEmpty')) {
				if (item.children.length > 0) actions.push(buildRuleAction(ctx, childOf(item, 'RuleActionStmt')));
			}
			return actions;
		}
	}
	throw unexpectedNode(node);
}

function buildRuleAction(ctx: BuildContext, node: CstNodes['RuleActionStmt']): RuleAction {
	// RuleActionStmt allows only SELECT, INSERT, UPDATE, DELETE and NOTIFY, so the built statement is one of them.
	return buildStatementNode(ctx, nodeAt(node, 0)) as RuleAction;
}
