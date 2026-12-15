import { ParseRunner } from '../../core/dialect-parser.ts';
import { grammarOf } from '../../core/parser.ts';
import type { ParsedStatement, ParseError, ParseResult } from '../../core/types.ts';
import { createAstBuilder } from '../ast/builder.ts';
import { buildSelectStatement } from '../ast/build/queries.ts';
import { buildCreateMaterializedView, buildCreateView } from '../ast/build/views.ts';
import type { SelectStatement } from '../ast/types/queries.ts';
import type { CreateMaterializedView, CreateView } from '../ast/types/tables.ts';
import { queryDialect } from './dialect.ts';

export type * from '../../core/types.ts';
export type * from '../ast/types/expressions.ts';
export type * from '../ast/types/node.ts';
export type { AstNode } from '../ast/types/nodes.ts';
export type * from '../ast/types/options.ts';
export type * from '../ast/types/queries.ts';
export type { CreateMaterializedView, CreateView, RelationPersistence } from '../ast/types/tables.ts';
export { AstBuildError } from '../ast/errors.ts';
export { tokenValue } from '../lexer.ts';
export * as utils from '../utils/index.ts';

/** A statement that the query entry point parses: a query, a CREATE VIEW or a CREATE MATERIALIZED VIEW. */
export type QueryStatement = SelectStatement | CreateView | CreateMaterializedView;

/**
 * One SQL text of queries and view definitions. A statement of another kind is a syntax error.
 * A statement with an error has the first error as Postgres reports it, and its CST has an `error` root.
 */
export interface QueryDocument {
	readonly source: string;
	/** Replace the text. The whole text is parsed again. */
	update(source: string): void;
	readonly statements: readonly ParsedStatement[];
	/** All lexical, syntax and check errors of all statements, in input order. */
	readonly errors: readonly ParseError[];
	/** The AST of a statement. Throws AstBuildError for a statement with errors. The result is cached. */
	ast(statement: ParsedStatement | number): QueryStatement;
}

const grammar = grammarOf(queryDialect.tables);
const astBuilder = createAstBuilder(queryDialect.tables, { SelectStmt: buildSelectStatement, ViewStmt: buildCreateView, CreateMatViewStmt: buildCreateMaterializedView });

class QueryDocumentInstance implements QueryDocument {
	readonly #parser = new ParseRunner(queryDialect, grammar);
	#result: ParseResult;
	#asts: (QueryStatement | undefined)[] = [];

	constructor(source: string) {
		this.#result = this.#parser.parse(source);
	}

	get source(): string {
		return this.#result.source;
	}

	get statements(): readonly ParsedStatement[] {
		return this.#result.statements;
	}

	get errors(): readonly ParseError[] {
		return this.#result.errors;
	}

	update(source: string): void {
		if (source === this.#result.source) return;
		this.#result = this.#parser.parse(source);
		this.#asts = [];
	}

	ast(statement: ParsedStatement | number): QueryStatement {
		const index = typeof statement === 'number' ? statement : statement.index;
		const current = this.#result.statements[index];
		if (current === undefined || (typeof statement !== 'number' && current !== statement)) {
			throw new RangeError('The statement is not part of the current text. Take the statement from `statements` after the last update.');
		}
		return (this.#asts[index] ??= astBuilder.build(this.#result.source, current) as QueryStatement);
	}
}

/** Parses SQL that holds queries and view definitions, for example the definition of a view. */
export function createQueryDocument(source: string): QueryDocument {
	return new QueryDocumentInstance(source);
}
