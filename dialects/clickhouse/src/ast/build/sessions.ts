import type { CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { createNodeOf, findNode, hasPart, nodeOf, partsOf, type BuildContext } from '../cst.ts';
import type { Statement } from '../types/statement.ts';
import { nameOrParameterOf, stringOfToken } from './names.ts';
import { buildSettingList } from './queries.ts';

/** `SET name = value, ...` and `SET TIME ZONE 'zone'`. */
export function buildSet(ctx: BuildContext, node: CstNode): Statement {
	const list = findNode(node, 'setting_list');
	if (list !== null) return createNodeOf(node, { kind: 'setSettings', settings: buildSettingList(ctx, list) });
	const zone = partsOf(node).at(-1) as CstToken;
	return createNodeOf(node, { kind: 'setTimeZone', zone: stringOfToken(ctx, zone) });
}

export function buildUse(ctx: BuildContext, node: CstNode): Statement {
	return createNodeOf(node, { kind: 'use', database: nameOrParameterOf(ctx, nodeOf(node, 'name_or_parameter')) });
}

/** BEGIN TRANSACTION and START TRANSACTION, COMMIT, ROLLBACK and SET TRANSACTION SNAPSHOT. */
export function buildTransaction(ctx: BuildContext, node: CstNode): Statement {
	if (hasPart(node, 'BEGIN', 'START')) return createNodeOf(node, { kind: 'beginTransaction' });
	if (hasPart(node, 'COMMIT')) return createNodeOf(node, { kind: 'commitTransaction' });
	if (hasPart(node, 'ROLLBACK')) return createNodeOf(node, { kind: 'rollbackTransaction' });
	const snapshot = partsOf(node).at(-1) as CstToken;
	return createNodeOf(node, { kind: 'setTransactionSnapshot', snapshot: ctx.source.slice(snapshot.start, snapshot.end) });
}
