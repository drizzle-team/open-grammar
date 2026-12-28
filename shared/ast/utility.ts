import type { NodeFrom } from './node-schema.ts';

export const savepoint = {
	name: 'string',
} as const;

/** `SAVEPOINT name`. */
export interface Savepoint extends NodeFrom<'savepoint', typeof savepoint> {}

export const releaseSavepoint = {
	name: 'string',
} as const;

/** `RELEASE [SAVEPOINT] name`. */
export interface ReleaseSavepoint extends NodeFrom<'releaseSavepoint', typeof releaseSavepoint> {}

export const rollbackToSavepoint = {
	name: 'string',
} as const;

/** `ROLLBACK [TRANSACTION] TO [SAVEPOINT] name`. */
export interface RollbackToSavepoint extends NodeFrom<'rollbackToSavepoint', typeof rollbackToSavepoint> {}

export const objectName = {
	name: 'qualifiedName',
} as const;

/** A dotted or single name of an object, such as a schema, a collation or a column `t.a`. */
export interface ObjectName extends NodeFrom<'objectName', typeof objectName> {}

/** `DROP type [IF EXISTS] objects`. The object types and the objects are fields of the dialect. */
export const sharedDrop = {
	hasIfExists: 'boolean',
} as const;

/** `EXPLAIN statement`. */
export const sharedExplain = {
	statement: 'explainableStatement',
} as const;
