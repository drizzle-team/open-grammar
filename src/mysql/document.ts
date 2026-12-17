import { DialectParser } from '../core/parse.ts';
import { grammarOf } from '../core/parser.ts';
import { createParseDocument, type ParseDocument } from '../shared/parse-document.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/statement.ts';
import { createMysqlDialect, mysqlDialect, type MysqlOptions } from './dialect.ts';

/**
 * One MySQL SQL text with its statements, its errors and the AST of each statement. The options of the document decide
 * what the text means: with ANSI_QUOTES `"x"` is a name, with PIPES_AS_CONCAT `||` joins strings.
 * The completion, the highlighting, the name problems and the summary of MySQL are not part of it yet.
 */
export interface SqlDocument extends ParseDocument<Statement> {}

export type DocumentOptions = MysqlOptions;

const mysqlGrammar = grammarOf(mysqlDialect.tables);

/** Creates a document for a MySQL SQL text. */
export function createDocument(source: string, options: DocumentOptions = {}): SqlDocument {
	const dialect = options.sqlMode === undefined && options.version === undefined ? mysqlDialect : createMysqlDialect(options);
	return createParseDocument(new DialectParser(dialect, mysqlGrammar), (text, statement) => buildAst(text, statement, options), source);
}
