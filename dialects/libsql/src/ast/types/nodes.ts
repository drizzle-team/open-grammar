import type { NodeBase } from '../../../../../shared/ast/node.ts';
import type { SharedExplain } from '../../../../../shared/ast/utility.ts';
import type { BlobLiteral, StringLiteral } from '../../../../sqlite/src/ast/types/expressions.ts';
import type { AstNode as SqliteAstNode, SqliteNodes } from '../../../../sqlite/src/ast/types/nodes.ts';
import type { Statement as SqliteStatement } from '../../../../sqlite/src/ast/types/statement.ts';
import type * as sqlite from '../../../../sqlite/src/ast/types/tables.ts';
import type * as sqliteUtility from '../../../../sqlite/src/ast/types/utility.ts';

/** `BEGIN READONLY` is a deferred transaction with `isReadOnly`, because libSQL starts it as a DEFERRED one. */
export interface BeginTransaction extends sqliteUtility.BeginTransaction {
	readonly isReadOnly: boolean;
}

/** CREATE TABLE with the libSQL option `RANDOM ROWID`. */
export interface CreateTable extends sqlite.CreateTable {
	readonly hasRandomRowid: boolean;
}

/** CREATE INDEX with the names of `USING name, ...` after the index name. The list is empty without USING. */
export interface CreateIndex extends sqlite.CreateIndex {
	readonly indexType: readonly string[];
}

/** `ALTER COLUMN name TO definition`: the column gets the name, the type and the constraints of the definition. */
export interface AlterColumn extends NodeBase {
	readonly kind: 'alterColumn';
	readonly column: string;
	readonly definition: sqlite.ColumnDefinition;
}

export type AlterTableAction = sqlite.AlterTableAction | AlterColumn;

export interface AlterTable extends Omit<sqlite.AlterTable, 'actions'> {
	readonly actions: readonly AlterTableAction[];
}

/** DROP with the libSQL object type `function`. */
export interface Drop extends Omit<sqliteUtility.Drop, 'objectType'> {
	readonly objectType: sqliteUtility.Drop['objectType'] | 'function';
}

/**
 * `CREATE FUNCTION [IF NOT EXISTS] name LANGUAGE language AS body`: a function whose body is code in the language,
 * such as WebAssembly, in a string or a blob. It is no Postgres `createFunction`, because it has no parameters and no return type.
 */
export interface CreateUserFunction extends NodeBase {
	readonly kind: 'createUserFunction';
	readonly hasIfNotExists: boolean;
	readonly name: string;
	readonly language: string;
	readonly body: StringLiteral | BlobLiteral;
}

export interface Explain extends SharedExplain<LibsqlNodes> {
	readonly isQueryPlan: boolean;
}

/** The SQLite nodes that libSQL replaces with its own. */
type ReplacedNode = sqliteUtility.BeginTransaction | sqlite.CreateTable | sqlite.CreateIndex | sqlite.AlterTable | sqliteUtility.Drop | sqliteUtility.Explain;

/** The AST of one libSQL statement. */
export type Statement = Exclude<SqliteStatement, ReplacedNode> | BeginTransaction | CreateTable | CreateIndex | AlterTable | Drop | Explain | CreateUserFunction;

export type ExplainableStatement = Exclude<Statement, Explain>;

/** Every node type of the libSQL AST. */
export type AstNode = Exclude<SqliteAstNode, ReplacedNode> | BeginTransaction | CreateTable | CreateIndex | AlterTable | AlterColumn | Drop | Explain | CreateUserFunction;

/** The node types of libSQL, as the parameter of the shared nodes: those of SQLite with the statements of libSQL. */
export interface LibsqlNodes extends Omit<SqliteNodes, 'node' | 'statement' | 'explainableStatement'> {
	readonly node: AstNode;
	readonly statement: Statement;
	readonly explainableStatement: ExplainableStatement;
}
