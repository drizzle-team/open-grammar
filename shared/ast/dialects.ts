import type { PostgresNodes } from '../../dialects/postgres/src/ast/types/nodes.ts';
import type { LibsqlNodes } from '../../dialects/libsql/src/ast/types/nodes.ts';
import type { MysqlNodes } from '../../dialects/mysql/src/ast/types/nodes.ts';
import type { ClickhouseNodes } from '../../dialects/clickhouse/src/ast/types/nodes.ts';
import type { SqliteNodes } from '../../dialects/sqlite/src/ast/types/nodes.ts';
import type { DuckdbNodes } from '../../dialects/duckdb/src/ast/types/nodes.ts';
import type { NodeOfKind } from './walk.ts';

/**
 * The node types of every dialect. The shared parts read the unions of this file, so a node of any dialect fits them.
 * A field that only some dialects have needs a check before it is read. This file is the only one of the shared parts
 * that names the dialects, and it imports their types only, so it loads no code of a dialect.
 */
export type AllDialectNodes = PostgresNodes | SqliteNodes | LibsqlNodes | MysqlNodes | DuckdbNodes | ClickhouseNodes;

export type AstNode = AllDialectNodes['node'];
export type Statement = AllDialectNodes['statement'];
export type Expression = AllDialectNodes['expression'];
export type SelectStatement = AllDialectNodes['selectStatement'];
export type FromItem = AllDialectNodes['fromItem'];
export type SetItem = AllDialectNodes['setItem'];
export type TypeName = AllDialectNodes['typeName'];
export type TableConstraint = AllDialectNodes['tableConstraint'];

export type AllColumns = NodeOfKind<'allColumns'>;
export type AssignmentTarget = NodeOfKind<'assignmentTarget'>;
export type ColumnDefinition = NodeOfKind<'columnDefinition'>;
export type ColumnReference = NodeOfKind<'columnReference'>;
export type CommonTableExpression = NodeOfKind<'commonTableExpression'>;
export type CreateTable = NodeOfKind<'createTable'>;
export type CreateView = NodeOfKind<'createView'>;
export type Delete = NodeOfKind<'delete'>;
export type FunctionParameter = NodeOfKind<'functionParameter'>;
export type FunctionSource = NodeOfKind<'functionSource'>;
export type Insert = NodeOfKind<'insert'>;
export type InsertTarget = NodeOfKind<'insertTarget'>;
export type Join = NodeOfKind<'join'>;
export type JsonTableColumn = NodeOfKind<'jsonTable'>['columns'][number];
export type Merge = NodeOfKind<'merge'>;
export type MergeWhenClause = NodeOfKind<'mergeWhenClause'>;
export type Relation = NodeOfKind<'relation'>;
export type RowsFrom = NodeOfKind<'rowsFrom'>;
export type Select = NodeOfKind<'select'>;
export type SetOperation = NodeOfKind<'setOperation'>;
export type TableLike = NodeOfKind<'tableLike'>;
export type Target = NodeOfKind<'target'>;
export type Update = NodeOfKind<'update'>;
export type Values = NodeOfKind<'values'>;
export type WindowDefinition = NodeOfKind<'windowDefinition'>;
export type WindowReference = NodeOfKind<'windowReference'>;
export type WindowSpecification = NodeOfKind<'windowSpecification'>;
