import { unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { buildInlineAdministrationStatement } from '../build/administration.ts';
import { buildSecurityStatement } from '../build/security.ts';
import { buildInlineSessionStatement, sessionBuilders } from '../build/sessions.ts';
import type { BuildContext, BuildersByKind } from '../cst.ts';
import type { Statement } from '../types/statement.ts';

/** The statements that a file adds to `statement` without a rule of their own, by their first words. */
function buildInlineStatement(ctx: BuildContext, node: CstNodes['statement']): Statement {
	const statement = buildSecurityStatement(ctx, node) ?? buildInlineSessionStatement(ctx, node)
		?? buildInlineAdministrationStatement(ctx, node);
	if (statement === null) throw unexpectedNode(node);
	return statement;
}

export const sessionStatementBuilders: BuildersByKind = { ...sessionBuilders, statement: buildInlineStatement };
