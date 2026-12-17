import type { DialectNodes, NodeBase, QualifiedName } from './node.ts';

/** `BEGIN`. The modes of the transaction are fields of the dialect. */
export interface SharedBeginTransaction extends NodeBase {
	readonly kind: 'beginTransaction';
}

/** `COMMIT` and `END`. */
export interface SharedCommitTransaction extends NodeBase {
	readonly kind: 'commitTransaction';
}

/** `ROLLBACK` without `TO`. */
export interface SharedRollbackTransaction extends NodeBase {
	readonly kind: 'rollbackTransaction';
}

/** `SAVEPOINT name`. */
export interface Savepoint extends NodeBase {
	readonly kind: 'savepoint';
	readonly name: string;
}

/** `RELEASE [SAVEPOINT] name`. */
export interface ReleaseSavepoint extends NodeBase {
	readonly kind: 'releaseSavepoint';
	readonly name: string;
}

/** `ROLLBACK [TRANSACTION] TO [SAVEPOINT] name`. */
export interface RollbackToSavepoint extends NodeBase {
	readonly kind: 'rollbackToSavepoint';
	readonly name: string;
}

/** A dotted or single name of an object, such as a schema, a collation or a column `t.a`. */
export interface ObjectName extends NodeBase {
	readonly kind: 'objectName';
	readonly name: QualifiedName;
}

/** `DROP type [IF EXISTS] objects`. The object types and the objects are fields of the dialect. */
export interface SharedDrop extends NodeBase {
	readonly kind: 'drop';
	readonly hasIfExists: boolean;
}

/** `EXPLAIN statement`. */
export interface SharedExplain<D extends DialectNodes> extends NodeBase {
	readonly kind: 'explain';
	readonly statement: D['explainableStatement'];
}
