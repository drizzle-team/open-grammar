import { ParseRunner } from '../../../../shared/parser/dialect-parser.ts';
import { grammarOf } from '../../../../shared/parser/parser.ts';
import type { ParsedStatement } from '../../../../shared/parser/types.ts';
import { createParseDocument, type ParseDocument } from '../../../../shared/document/parse-document.ts';
import { createAstBuilder } from '../ast/builder.ts';
import { buildSelectStatement } from '../ast/build/queries.ts';
import { buildCreateMaterializedView, buildCreateView } from '../ast/build/views.ts';
import type { SelectStatement } from '../ast/types/queries.ts';
import type { CreateMaterializedView, CreateView } from '../ast/types/tables.ts';
import { queryDialect } from './dialect.ts';

export type * from '../../../../shared/parser/types.ts';
export type * from '../ast/types/expressions.ts';
export type * from '../ast/types/node.ts';
export type { AstNode } from '../ast/types/nodes.ts';
export type * from '../ast/types/options.ts';
export type * from '../ast/types/queries.ts';
export type { CreateMaterializedView, CreateView, RelationPersistence } from '../ast/types/tables.ts';
export { AstBuildError } from '../../../../shared/ast/errors.ts';
export { isSameClause, parseClause, type ClauseName, type ClauseNodes, type ParsedClause, type SameClauseOptions } from './clauses.ts';
export { tokenValue } from '../lexer.ts';
export * as utils from '../utils/index.ts';

/** A statement that the query entry point parses: a query, a CREATE VIEW or a CREATE MATERIALIZED VIEW. */
export type QueryStatement = SelectStatement | CreateView | CreateMaterializedView;

/**
 * One SQL text of queries and view definitions. A statement of another kind is a syntax error.
 * A statement with an error has the first error as Postgres reports it, and its CST has an `error` root.
 */
export interface QueryDocument extends ParseDocument<QueryStatement> {}

const grammar = grammarOf(queryDialect.tables);
const astBuilder = createAstBuilder(queryDialect.tables, { SelectStmt: buildSelectStatement, ViewStmt: buildCreateView, CreateMatViewStmt: buildCreateMaterializedView });

// The builders of the entry point build only these three statement kinds.
const buildQueryAst = (source: string, statement: ParsedStatement): QueryStatement => astBuilder.build(source, statement) as QueryStatement;

/** Parses SQL that holds queries and view definitions, for example the definition of a view. */
export function createQueryDocument(source: string): QueryDocument {
	return createParseDocument(new ParseRunner(queryDialect, grammar), buildQueryAst, source);
}
