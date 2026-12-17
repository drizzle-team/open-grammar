import type { CstNode } from '../../../../../shared/parser/types.ts';
import { childrenOfKind, nodeAt, wordOf, type BuildContext } from '../cst.ts';
import { childOf, createNode, findFilledChild, hasToken, productionOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { buildStatementNode } from '../builder.ts';
import type { CreateRule, RuleAction } from '../types/routines.ts';
import { buildQualifiedName } from './names.ts';
import { buildWhere } from './queries.ts';

const ruleEvents: Record<string, CreateRule['event']> = { SELECT: 'select', INSERT: 'insert', UPDATE: 'update', DELETE_P: 'delete' };

/** Builds a RuleStmt. `DO ALSO` and `DO` are one form, and `NOTHING` and `()` give no actions. */
export function buildCreateRule(ctx: BuildContext, node: CstNode): CreateRule {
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

function buildRuleActions(ctx: BuildContext, node: CstNode): RuleAction[] {
	switch (productionOf(ctx, node)) {
		case 'NOTHING':
			return [];
		case 'RuleActionStmt':
			return [buildRuleAction(ctx, childOf(node, 'RuleActionStmt'))];
		case '( RuleActionMulti )': {
			const actions: RuleAction[] = [];
			for (const item of childrenOfKind(childOf(node, 'RuleActionMulti'), 'RuleActionStmtOrEmpty')) {
				if (item.children.length > 0) actions.push(buildRuleAction(ctx, childOf(item, 'RuleActionStmt')));
			}
			return actions;
		}
	}
	throw unexpectedNode(node);
}

function buildRuleAction(ctx: BuildContext, node: CstNode): RuleAction {
	// RuleActionStmt allows only SELECT, INSERT, UPDATE, DELETE and NOTIFY, so the built statement is one of them.
	return buildStatementNode(ctx, nodeAt(node, 0)) as RuleAction;
}
