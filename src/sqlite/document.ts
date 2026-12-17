import { DialectParser } from '../core/parse.ts';
import type { ParsedStatement } from '../core/types.ts';
import { AstBuildError } from '../shared/ast/errors.ts';
import { createParseDocument, type ParseDocument } from '../shared/parse-document.ts';
import { summarize, type StatementSummary } from '../shared/summary.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/statement.ts';
import { sqliteDialect } from './dialect.ts';
import { sqliteGrammar } from './parse.ts';
import { summaryWords } from './summary.ts';

/**
 * One SQLite SQL text with its statements, its errors, the AST and the summary of each statement.
 * The completion, the highlighting and the name problems of SQLite are not part of it yet.
 */
export interface SqlDocument extends ParseDocument<Statement> {
	/** What a statement does. A statement without an AST, such as one with an error, has no `writes`. */
	summary(statement: ParsedStatement | number): StatementSummary;
}

/** Creates a document for a SQLite SQL text. */
export function createDocument(source: string): SqlDocument {
	const document = createParseDocument(new DialectParser(sqliteDialect, sqliteGrammar), buildAst, source);
	return Object.assign(document, {
		summary(statement: ParsedStatement | number): StatementSummary {
			const parsed = document.statements[typeof statement === 'number' ? statement : statement.index];
			let ast: Statement | undefined;
			try {
				ast = document.ast(statement);
			} catch (error) {
				if (!(error instanceof AstBuildError)) throw error;
			}
			return summarize(summaryWords, document.source, parsed, ast);
		},
	});
}
