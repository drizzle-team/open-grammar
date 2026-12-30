import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, createNodeOf, findNode, hasPart, nodeOf, tokenOf } from '../cst.ts';
import type { Statement } from '../types/statement.ts';
import { nameOrParameterOf, stringOfToken } from './names.ts';
import { buildSettingList } from './queries.ts';

/** `SET name = value, ...` and `SET TIME ZONE 'zone'`. */
export function buildSet(ctx: BuildContext, node: CstNodes['set_statement']): Statement {
	const list = findNode(node, 'setting_list');
	if (list !== null) return createNodeOf(node, { kind: 'setSettings', settings: buildSettingList(ctx, list) });
	return createNodeOf(node, { kind: 'setTimeZone', zone: stringOfToken(ctx, tokenOf(node, 'STRING')) });
}

export function buildUse(ctx: BuildContext, node: CstNodes['use_statement']): Statement {
	return createNodeOf(node, { kind: 'use', database: nameOrParameterOf(ctx, nodeOf(node, 'name_or_parameter')) });
}

/** BEGIN TRANSACTION and START TRANSACTION, COMMIT, ROLLBACK and SET TRANSACTION SNAPSHOT. */
export function buildTransaction(ctx: BuildContext, node: CstNodes['transaction_statement']): Statement {
	if (hasPart(node, 'BEGIN', 'START')) return createNodeOf(node, { kind: 'beginTransaction' });
	if (hasPart(node, 'COMMIT')) return createNodeOf(node, { kind: 'commitTransaction' });
	if (hasPart(node, 'ROLLBACK')) return createNodeOf(node, { kind: 'rollbackTransaction' });
	const snapshot = tokenOf(node, 'NUMBER');
	return createNodeOf(node, {
		kind: 'setTransactionSnapshot',
		snapshot: ctx.source.slice(snapshot.start, snapshot.end),
	});
}
