import { DialectParser } from '../../core/parse.ts';
import type { ParsedStatement } from '../../core/types.ts';
import { AstBuildError } from '../../shared/ast/errors.ts';
import { createParseDocument, type ParseDocument } from '../../shared/parse-document.ts';
import { summarize, type StatementSummary, type SummaryWords } from '../../shared/summary.ts';
import { summaryWords } from '../summary.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/nodes.ts';
import { libsqlDialect } from './dialect.ts';
import { libsqlGrammar } from './parse.ts';

const libsqlSummaryWords: SummaryWords = { ...summaryWords, objectWords: new Set([...summaryWords.objectWords, 'FUNCTION']) };

/** One libSQL SQL text with its statements, its errors, the AST and the summary of each statement. */
export interface SqlDocument extends ParseDocument<Statement> {
	/** What a statement does. A statement without an AST, such as one with an error, has no `writes`. */
	summary(statement: ParsedStatement | number): StatementSummary;
}

/** Creates a document for a libSQL SQL text. */
export function createDocument(source: string): SqlDocument {
	const document = createParseDocument(new DialectParser(libsqlDialect, libsqlGrammar), buildAst, source);
	return Object.assign(document, {
		summary(statement: ParsedStatement | number): StatementSummary {
			const parsed = document.statements[typeof statement === 'number' ? statement : statement.index];
			let ast: Statement | undefined;
			try {
				ast = document.ast(statement);
			} catch (error) {
				if (!(error instanceof AstBuildError)) throw error;
			}
			return summarize(libsqlSummaryWords, document.source, parsed, ast);
		},
	});
}
