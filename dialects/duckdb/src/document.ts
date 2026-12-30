import { AstBuildError } from '../../../shared/ast/errors.ts';
import { createParseDocument, type ParseDocument } from '../../../shared/document/parse-document.ts';
import { DialectParser } from '../../../shared/parser/parse.ts';
import type { ParsedStatement } from '../../../shared/parser/types.ts';
import type { StatementSummary } from '../../../shared/summary.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/statement.ts';
import { duckdbDialect, duckdbGrammar } from './dialect.ts';
import { summarizeDuckdb } from './summary.ts';

/**
 * One DuckDB SQL text with its statements, its errors, the AST of each statement and its summary.
 * The completion, the highlighting and the name problems of DuckDB are not part of it yet.
 */
export interface SqlDocument extends ParseDocument<Statement> {
	/** What the statement does: its command, the parts that write or leave the database, and whether it gives rows. */
	summary(statement: ParsedStatement | number): StatementSummary;
}

class DuckdbDocument implements SqlDocument {
	readonly #document: ParseDocument<Statement>;

	constructor(source: string) {
		this.#document = createParseDocument(new DialectParser(duckdbDialect, duckdbGrammar), buildAst, source);
	}

	get source(): string {
		return this.#document.source;
	}

	get statements(): SqlDocument['statements'] {
		return this.#document.statements;
	}

	get errors(): SqlDocument['errors'] {
		return this.#document.errors;
	}

	update(source: string): void {
		this.#document.update(source);
	}

	ast(statement: ParsedStatement | number): Statement {
		return this.#document.ast(statement);
	}

	summary(statement: ParsedStatement | number): StatementSummary {
		const parsed = typeof statement === 'number' ? this.statements[statement] : statement;
		if (parsed === undefined) throw new RangeError('The statement is not part of the current text.');
		let ast: Statement | undefined;
		if (parsed.errors.length === 0 && !parsed.hasRepair) {
			try {
				ast = this.ast(parsed);
			} catch (error) {
				if (!(error instanceof AstBuildError)) throw error;
			}
		}
		return summarizeDuckdb(this.source, parsed, ast);
	}
}

/** Creates a document for a DuckDB SQL text. */
export function createDocument(source: string): SqlDocument {
	return new DuckdbDocument(source);
}
