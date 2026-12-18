import type { SharedBeginTransaction, SharedCommitTransaction, SharedRollbackTransaction } from '../../../../../shared/ast/utility.ts';
import type { NodeBase } from '../../../../../shared/ast/node.ts';
import type { Setting } from './queries.ts';

/** `SET name = value, ...`: the settings of the session. */
export interface SetSettings extends NodeBase {
	readonly kind: 'setSettings';
	readonly settings: readonly Setting[];
}

/** `SET TIME ZONE 'zone'`, the setting session_timezone. */
export interface SetTimeZone extends NodeBase {
	readonly kind: 'setTimeZone';
	readonly zone: string;
}

/** `USE database`. */
export interface Use extends NodeBase {
	readonly kind: 'use';
	readonly database: string;
}

/** `BEGIN [TRANSACTION]` and `START TRANSACTION`. */
export interface BeginTransaction extends SharedBeginTransaction {}
export interface CommitTransaction extends SharedCommitTransaction {}
export interface RollbackTransaction extends SharedRollbackTransaction {}

/** `SET TRANSACTION SNAPSHOT n`, the version of the data that the transaction reads. */
export interface SetTransactionSnapshot extends NodeBase {
	readonly kind: 'setTransactionSnapshot';
	readonly snapshot: string;
}

export type SessionStatement = SetSettings | SetTimeZone | Use | BeginTransaction | CommitTransaction | RollbackTransaction | SetTransactionSnapshot;
