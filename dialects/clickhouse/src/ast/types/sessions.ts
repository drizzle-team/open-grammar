import type { KindsOf, NodeOf } from '../schema.ts';
import type { ClickhouseNodes } from './nodes.ts';

/** `SET name = value, ...`: the settings of the session. */
export interface SetSettings extends NodeOf<'setSettings'> {}

/** `SET TIME ZONE 'zone'`, the setting session_timezone. */
export interface SetTimeZone extends NodeOf<'setTimeZone'> {}

/** `USE database`. */
export interface Use extends NodeOf<'use'> {}

/** `BEGIN [TRANSACTION]` and `START TRANSACTION`. */
export interface BeginTransaction extends NodeOf<'beginTransaction'> {}

export interface CommitTransaction extends NodeOf<'commitTransaction'> {}

export interface RollbackTransaction extends NodeOf<'rollbackTransaction'> {}

/** `SET TRANSACTION SNAPSHOT n`, the version of the data that the transaction reads. */
export interface SetTransactionSnapshot extends NodeOf<'setTransactionSnapshot'> {}

export type SessionStatement = ClickhouseNodes[KindsOf<'sessionStatement'>];
