import type { SqliteNodes } from '../../../../sqlite/src/ast/types/nodes.ts';
import type { KindsOf, NodeKind, NodeOf } from '../schema.ts';

/** `BEGIN READONLY` is a deferred transaction with `isReadOnly`, because libSQL starts it as a DEFERRED one. */
export interface BeginTransaction extends NodeOf<'beginTransaction'> {}

/** CREATE TABLE with the libSQL option `RANDOM ROWID`. */
export interface CreateTable extends NodeOf<'createTable'> {}

/** CREATE INDEX with the names of `USING name, ...` after the index name. The list is empty without USING. */
export interface CreateIndex extends NodeOf<'createIndex'> {}

/** `ALTER COLUMN name TO definition`: the column gets the name, the type and the constraints of the definition. */
export interface AlterColumn extends NodeOf<'alterColumn'> {}

export type AlterTableAction = LibsqlNodes[KindsOf<'alterTableAction'>];

export interface AlterTable extends NodeOf<'alterTable'> {}

/** DROP with the libSQL object type `function`. */
export interface Drop extends NodeOf<'drop'> {}

/**
 * `CREATE FUNCTION [IF NOT EXISTS] name LANGUAGE language AS body`: a function whose body is code in the language,
 * such as WebAssembly, in a string or a blob. It is no Postgres `createFunction`, because it has no parameters and no return type.
 */
export interface CreateUserFunction extends NodeOf<'createUserFunction'> {}

export interface Explain extends NodeOf<'explain'> {}

/** The AST of one libSQL statement. */
export type Statement = LibsqlNodes[KindsOf<'statement'>];

export type ExplainableStatement = LibsqlNodes[KindsOf<'explainableStatement'>];

/** Every node type of the libSQL AST. */
export type AstNode = LibsqlNodes[NodeKind];

/** The nodes and groups that have other fields or members than in SQLite, also those that only hold such a node. */
interface ChangedNodes {
	readonly node: AstNode;

	readonly alterTableAction: AlterTableAction;
	readonly explainableStatement: ExplainableStatement;
	readonly functionCode: LibsqlNodes[KindsOf<'functionCode'>];
	readonly statement: Statement;
	readonly tableStatement: LibsqlNodes[KindsOf<'tableStatement'>];
	readonly utilityStatement: LibsqlNodes[KindsOf<'utilityStatement'>];

	readonly alterColumn: AlterColumn;
	readonly alterTable: AlterTable;
	readonly beginTransaction: BeginTransaction;
	readonly createIndex: CreateIndex;
	readonly createTable: CreateTable;
	readonly createUserFunction: CreateUserFunction;
	readonly drop: Drop;
	readonly explain: Explain;
}

/** The type of each kind and each group of the libSQL schema by its name there. The other nodes are those of SQLite. */
export interface LibsqlNodes extends Omit<SqliteNodes, keyof ChangedNodes>, ChangedNodes {}
