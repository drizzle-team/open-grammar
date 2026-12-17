import { DialectParser } from '../core/parse.ts';
import { createParseDocument, type ParseDocument } from '../shared/parse-document.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/statement.ts';
import { sqliteDialect } from './dialect.ts';
import { sqliteGrammar } from './parse.ts';

/**
 * One SQLite SQL text with its statements, its errors and the AST of each statement.
 * The completion, the highlighting, the name problems and the summary of SQLite are not part of it yet.
 */
export interface SqlDocument extends ParseDocument<Statement> {}

/** Creates a document for a SQLite SQL text. */
export function createDocument(source: string): SqlDocument {
	return createParseDocument(new DialectParser(sqliteDialect, sqliteGrammar), buildAst, source);
}
