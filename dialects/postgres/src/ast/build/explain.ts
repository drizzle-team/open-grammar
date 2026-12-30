import { childOf, createNode, findChild, findFilledChild } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { buildStatementNode } from '../builder.ts';
import { type BuildContext, nodeAt } from '../cst.ts';
import type { Explain, ExplainableStatement, UtilityOption } from '../types/utility.ts';
import { buildUtilityOptionList, flagOption } from './utility-options.ts';

/** Builds an ExplainStmt. The keywords `ANALYZE` and `VERBOSE` of the old syntax are options without a value. */
export function buildExplain(ctx: BuildContext, node: CstNodes['ExplainStmt']): Explain {
	const list = findChild(node, 'utility_option_list');
	let options: UtilityOption[];
	if (list !== null) {
		options = buildUtilityOptionList(ctx, list);
	} else {
		options = [];
		const analyze = findChild(node, 'analyze_keyword');
		if (analyze !== null) options.push(flagOption(analyze, 'analyze'));
		const verbose = findFilledChild(node, 'opt_verbose')
			?? node.children.find((child) => child.type === 'token' && child.kind === 'VERBOSE');
		if (verbose !== null && verbose !== undefined) options.push(flagOption(verbose, 'verbose'));
	}
	const statement = buildStatementNode(ctx, nodeAt(childOf(node, 'ExplainableStmt'), 0)) as ExplainableStatement;
	return createNode<Explain>(node, { kind: 'explain', options, statement });
}
