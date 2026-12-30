import { buildStatementWith } from '../../../../shared/ast/cst.ts';
import type { CstElement, CstNode } from '../../../../shared/parser/types.ts';
import type { BuildContext } from './cst.ts';
import type { Statement } from './types/statement.ts';

/** The number of each `?` in the order of the text, from 1. */
export function numberParameters(root: CstNode): Map<number, number> {
	const parameters = new Map<number, number>();
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'node') {
			for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
		} else if (element.kind === 'PARAM_MARKER') {
			parameters.set(element.start, parameters.size + 1);
		}
	}
	return parameters;
}

/**
 * Builds a `statement` node, at the top level or in a program body. A statement that a file adds to `statement` without
 * a rule of its own has the builder of the kind `statement`.
 */
export function buildStatementNode(ctx: BuildContext, node: CstNode): Statement {
	const child = node.children[0];
	if (child.type === 'node') return buildStatementWith<BuildContext, Statement>(ctx, child.kind, child);
	return buildStatementWith<BuildContext, Statement>(ctx, 'statement', node);
}
