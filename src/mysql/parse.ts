import { DialectParser } from '../core/parse.ts';
import { grammarOf } from '../core/parser.ts';
import type { LexResult, ParseResult } from '../core/types.ts';
import { createMysqlDialect, defaultVersion, mysqlDialect, type MysqlOptions } from './dialect.ts';
import { lexicalModeOf, tokenize as tokenizeMysql } from './lexer.ts';

const mysqlGrammar = grammarOf(mysqlDialect.tables);

/** Parses MySQL SQL into one CST per statement, with the first error of each statement that the server would report. */
export function parse(source: string, options: MysqlOptions = {}): ParseResult {
	const dialect = options.sqlMode === undefined && options.version === undefined ? mysqlDialect : createMysqlDialect(options);
	return new DialectParser(dialect, mysqlGrammar).parse(source);
}

/** Splits MySQL SQL into tokens, including white space and comments. */
export function tokenize(source: string, options: MysqlOptions = {}): LexResult {
	return tokenizeMysql(source, lexicalModeOf(options.sqlMode ?? '', options.version ?? defaultVersion));
}
