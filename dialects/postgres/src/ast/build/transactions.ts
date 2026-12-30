import { childOf, createNode, findChild, hasToken, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, wordOf } from '../cst.ts';
import type {
	BeginTransaction,
	CommitPrepared,
	CommitTransaction,
	PrepareTransaction,
	ReleaseSavepoint,
	RollbackPrepared,
	RollbackToSavepoint,
	RollbackTransaction,
	Savepoint,
	TransactionStatement,
} from '../types/utility.ts';
import { buildTransactionModes } from './settings.ts';

/** Builds a TransactionStmt or TransactionStmtLegacy. `BEGIN` and `START TRANSACTION`, `COMMIT` and `END`, `ROLLBACK` and `ABORT` give one form each. */
export function buildTransaction(
	ctx: BuildContext,
	node: CstNodes['TransactionStmtLegacy' | 'TransactionStmt'],
): TransactionStatement {
	const first = node.children[0];
	if (first.type !== 'token') throw unexpectedNode(node);
	const savepoint = findChild(node, 'ColId');
	const transactionId = findChild(node, 'Sconst');
	switch (first.kind) {
		case 'BEGIN_P':
		case 'START':
			return createNode<BeginTransaction>(node, {
				kind: 'beginTransaction',
				...buildTransactionModes(ctx, childOf(node, 'transaction_mode_list_or_empty')),
			});
		case 'COMMIT':
		case 'END_P':
			if (transactionId !== null) {
				return createNode<CommitPrepared>(node, {
					kind: 'commitPrepared',
					transactionId: wordOf(ctx.source, transactionId),
				});
			}
			return createNode<CommitTransaction>(node, { kind: 'commitTransaction', isChained: isChained(node) });
		case 'ROLLBACK':
		case 'ABORT_P':
			if (transactionId !== null) {
				return createNode<RollbackPrepared>(node, {
					kind: 'rollbackPrepared',
					transactionId: wordOf(ctx.source, transactionId),
				});
			}
			if (savepoint !== null) {
				return createNode<RollbackToSavepoint>(node, {
					kind: 'rollbackToSavepoint',
					name: wordOf(ctx.source, savepoint),
				});
			}
			return createNode<RollbackTransaction>(node, { kind: 'rollbackTransaction', isChained: isChained(node) });
		case 'SAVEPOINT':
			return createNode<Savepoint>(node, { kind: 'savepoint', name: wordOf(ctx.source, childOf(node, 'ColId')) });
		case 'RELEASE':
			return createNode<ReleaseSavepoint>(node, {
				kind: 'releaseSavepoint',
				name: wordOf(ctx.source, childOf(node, 'ColId')),
			});
		case 'PREPARE':
			return createNode<PrepareTransaction>(node, {
				kind: 'prepareTransaction',
				transactionId: wordOf(ctx.source, childOf(node, 'Sconst')),
			});
	}
	throw unexpectedNode(node);
}

/** True for `AND CHAIN`. `AND NO CHAIN` and a missing clause are false. */
function isChained(node: CstNodes['TransactionStmt' | 'TransactionStmtLegacy']): boolean {
	const chain = childOf(node, 'opt_transaction_chain');
	return hasToken(chain, 'CHAIN') && !hasToken(chain, 'NO');
}
