import { DialectParser } from '../core/parse.ts';
import type { ParsedStatement } from '../core/types.ts';
import { AstBuildError } from '../shared/ast/errors.ts';
import type { SchemaDescription } from '../shared/completion/types.ts';
import { findTextProblems, type NameProblem } from '../shared/name-problems.ts';
import { createParseDocument, type ParseDocument } from '../shared/parse-document.ts';
import { summarize, type StatementSummary } from '../shared/summary.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/statement.ts';
import { sqliteDialect } from './dialect.ts';
import { sqliteNameDialect } from './name-rules.ts';
import { sqliteGrammar } from './parse.ts';
import { summaryWords } from './summary.ts';

export interface DocumentOptions {
	/** The description of the database for the name problems. */
	readonly schema?: SchemaDescription;
}

/**
 * One SQLite SQL text with its statements, its errors, the AST and the summary of each statement, and the name problems.
 * The completion and the highlighting of SQLite are not part of it yet.
 */
export interface SqlDocument extends ParseDocument<Statement> {
	/** What a statement does. A statement without an AST, such as one with an error, has no `writes`. */
	summary(statement: ParsedStatement | number): StatementSummary;
	/** Set or replace the schema description. Pass undefined to remove it. */
	setSchema(schema: SchemaDescription | undefined): void;
	readonly schema: SchemaDescription | undefined;
	/**
	 * The names that SQLite rejects: unknown and ambiguous columns and tables, in input order. They are never in `errors`.
	 * Only what the schema description and the text prove is a problem. A statement with errors gives none.
	 */
	nameProblems(): readonly NameProblem[];
}

/**
 * A statement that can create a table or change its columns. When the document cannot read it, because it has errors or no AST,
 * the names of the whole text prove nothing.
 */
const unreadableDefinition = /^(?:create\s+(?:temp\s+|temporary\s+)?(?:table|view|virtual)|alter)\b/i;

class DocumentInstance implements SqlDocument {
	readonly #document: ParseDocument<Statement>;
	#schema: SchemaDescription | undefined;
	#nameProblems: readonly NameProblem[] | undefined;

	constructor(source: string, options: DocumentOptions) {
		this.#document = createParseDocument(new DialectParser(sqliteDialect, sqliteGrammar), buildAst, source);
		this.#schema = options.schema;
	}

	get source(): string {
		return this.#document.source;
	}

	get statements(): readonly ParsedStatement[] {
		return this.#document.statements;
	}

	get errors(): ParseDocument<Statement>['errors'] {
		return this.#document.errors;
	}

	get schema(): SchemaDescription | undefined {
		return this.#schema;
	}

	update(source: string): void {
		if (source === this.#document.source) return;
		this.#document.update(source);
		this.#nameProblems = undefined;
	}

	setSchema(schema: SchemaDescription | undefined): void {
		this.#schema = schema;
		this.#nameProblems = undefined;
	}

	ast(statement: ParsedStatement | number): Statement {
		return this.#document.ast(statement);
	}

	summary(statement: ParsedStatement | number): StatementSummary {
		const parsed = this.statements[typeof statement === 'number' ? statement : statement.index];
		return summarize(summaryWords, this.source, parsed, this.#astOrUndefined(statement));
	}

	nameProblems(): readonly NameProblem[] {
		this.#nameProblems ??= this.statements.some((statement) => this.#isUnreadableDefinition(statement))
			? []
			: findTextProblems(sqliteNameDialect, this.source, this.statements, (statement) => this.#astOrUndefined(statement), this.#schema);
		return this.#nameProblems;
	}

	#isUnreadableDefinition(statement: ParsedStatement): boolean {
		if (!unreadableDefinition.test(this.source.slice(statement.start, statement.end))) return false;
		return statement.errors.length > 0 || statement.hasRepair || this.#astOrUndefined(statement) === undefined;
	}

	#astOrUndefined(statement: ParsedStatement | number): Statement | undefined {
		try {
			return this.ast(statement);
		} catch (error) {
			if (error instanceof AstBuildError) return undefined;
			throw error;
		}
	}
}

/** Creates a document for a SQLite SQL text. */
export function createDocument(source: string, options: DocumentOptions = {}): SqlDocument {
	return new DocumentInstance(source, options);
}
