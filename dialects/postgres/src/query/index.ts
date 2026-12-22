import { ParseRunner } from '../../../../shared/parser/dialect-parser.ts';
import { grammarOf } from '../../../../shared/parser/parser.ts';
import type { ParsedStatement } from '../../../../shared/parser/types.ts';
import { createParseDocument, type ParseDocument } from '../../../../shared/document/parse-document.ts';
import { createAstBuilder } from '../ast/builder.ts';
import { buildSelectStatement } from '../ast/build/queries.ts';
import { buildCreateMaterializedView, buildCreateView } from '../ast/build/views.ts';
import type { SelectStatement } from '../ast/types/queries.ts';
import type { CreateMaterializedView, CreateView } from '../ast/types/tables.ts';
import type { SchemaDescription } from '../../../../shared/names/index.ts';
import { clauses, normalize, parseClause, type NormalizeContext } from './clauses.ts';
import { queryDialect } from './dialect.ts';
import { namesIn, type TextNames } from './names.ts';
import { isSameTree, resolvedQuery } from './resolve.ts';

export type * from '../../../../shared/parser/types.ts';
export type * from '../ast/types/expressions.ts';
export type * from '../ast/types/node.ts';
export type { AstNode } from '../ast/types/nodes.ts';
export type * from '../ast/types/options.ts';
export type * from '../ast/types/queries.ts';
export type { CreateMaterializedView, CreateView, RelationPersistence } from '../ast/types/tables.ts';
export { AstBuildError } from '../../../../shared/ast/errors.ts';
export { clauses, isSameClause, isSameNode, parseClause, type Clause, type ParsedClause, type SameClauseOptions } from './clauses.ts';
export { tokenize, tokenValue } from '../lexer.ts';
export { childrenOf, walk, type KindVisitor, type NodeLike, type NodeOfKind, type NodePath, type VisitFunction, type VisitResult, type Visitor } from '../utils/ast.ts';
export { applyEdits, type TextEdit } from '../../../../shared/ast/edits.ts';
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

export type { TextNames } from './names.ts';

/**
 * Reads the names of a text. A `query` is one query or one view definition. An `expression` is one expression or one
 * column of an index, such as `lower(email) desc`. The result is null for a text with a syntax error.
 *
 * @example
 * readNames('query', 'select id from app.users')?.relations; // [['app', 'users']]
 * readNames('expression', "nextval('seq') + price")?.sequences; // ['seq']
 */
export function readNames(kind: 'query' | 'expression', source: string): TextNames | null {
	try {
		if (kind === 'expression') {
			const ast = parseClause(clauses.a_expr, source).ast ?? parseClause(clauses.index_elem, source).ast;
			return ast === null ? null : namesIn(ast);
		}
		const document = createQueryDocument(source);
		return document.errors.length > 0 || document.statements.length !== 1 ? null : namesIn(document.ast(0));
	} catch {
		return null;
	}
}

export type { SchemaColumn, SchemaDescription, SchemaNamespace, SchemaRelation } from '../../../../shared/names/index.ts';

export interface SameQueryOptions {
	/** The tables of the database with their columns in order. It gives the columns of `*` and the table of a column without a qualifier. */
	readonly schema?: SchemaDescription;
}

/**
 * True if the two queries mean the same, for example the query of a view as the schema has it and as `pg_get_viewdef` gives it.
 * Postgres stores `*` as the list of columns, puts the relation before the name of a column, gives every output column
 * its name and adds casts. These rewrites make no difference. The result is null, which means that the comparison cannot
 * tell, if a text has a syntax error or is no single query, or if the schema description does not say what a name means.
 * Decide what null means for the caller before you use the result as a condition, because `!isSameQuery(...)` treats null as a difference.
 *
 * @example
 * isSameQuery('select * from users', 'SELECT id, name FROM users', { schema }); // true
 * isSameQuery('select id from users where id > 1', 'SELECT id FROM users WHERE id > 2'); // false
 * isSameQuery('select * from users', 'SELECT id FROM users'); // null
 * const canKeepView = isSameQuery(left, right) !== false; // keeps the view unless a difference is known
 * const isUnchanged = isSameQuery(left, right) === true; // needs proof that the queries are the same
 */
export function isSameQuery(left: string, right: string, options: SameQueryOptions = {}): boolean | null {
	const treeOf = (source: string): unknown | null => {
		const document = createQueryDocument(source);
		if (document.errors.length > 0 || document.statements.length !== 1) return null;
		const statement = document.ast(0);
		if (statement.kind === 'createView' || statement.kind === 'createMaterializedView') return null;
		const resolved = resolvedQuery(statement, options.schema);
		if (resolved === null) return null;
		const context: NormalizeContext = { columnTypes: {}, table: undefined, renamedColumns: {}, tablesByAlias: new Map() };
		const tree = normalize(resolved, context);
		// A subquery can use a column before the FROM clause that gives the alias, so the aliases need a second walk.
		return context.tablesByAlias.size > 0 ? normalize(tree, context) : tree;
	};
	const leftTree = treeOf(left);
	const rightTree = treeOf(right);
	if (leftTree === null || rightTree === null) return null;
	return isSameTree(leftTree, rightTree);
}
