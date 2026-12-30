import type { Dialect } from '../../../shared/parser/dialect.ts';
import { DialectParser } from '../../../shared/parser/parse.ts';
import { type Grammar, grammarOf } from '../../../shared/parser/parser.ts';
import type { LexResult, ParseResult } from '../../../shared/parser/types.ts';
import { checks } from './checks/index.ts';
import { tables } from './generated/tables.ts';
import { type LexicalMode, lexicalModeOf, mysqlLexicon, tokenize as tokenizeMysql } from './lexer.ts';
import { createSplitter, startsStoredProgram } from './split.ts';
import { describeSyntaxError, filterTokens, recoveryCosts } from './token-filter.ts';

export interface MysqlOptions {
	/** The sql_mode of the session. Only ANSI_QUOTES, NO_BACKSLASH_ESCAPES, PIPES_AS_CONCAT, HIGH_NOT_PRECEDENCE, IGNORE_SPACE and ANSI change the parse. The default is the default of the servers, which changes nothing. */
	readonly sqlMode?: string;
	/** The server version that decides which version comments `/*!NNNNN ... *\/` hold SQL. The default is 9.7.4. */
	readonly version?: string;
}

export const defaultVersion = '9.7.4';

/** The lexical mode of the options. An option that is not given has the value of the servers by default. */
export function lexicalModeOfOptions(options: MysqlOptions): LexicalMode {
	return lexicalModeOf(options.sqlMode ?? '', options.version ?? defaultVersion);
}

const splitStatements = createSplitter({
	tables,
	filterTokens,
	isVersionCommentStart: (source, start) => mysqlLexicon.versionComment(source, start, 0) !== null,
	startsProgram: startsStoredProgram,
});

/** The MySQL dialect for a sql_mode and a server version. */
export function createMysqlDialect(options: MysqlOptions = {}): Dialect {
	const mode = lexicalModeOfOptions(options);
	return {
		tables,
		tokenize: (source) => tokenizeMysql(source, mode),
		splitStatements,
		filterTokens,
		checks,
		syntaxError: describeSyntaxError,
		recovery: recoveryCosts,
	};
}

/** The MySQL dialect with the default sql_mode of the servers and the version 9.7.4. */
export const mysqlDialect: Dialect = createMysqlDialect();

export const mysqlGrammar: Grammar = grammarOf(tables);

/** Parses MySQL SQL into one CST per statement, with the first error of each statement that the server would report. */
export function parse(source: string, options: MysqlOptions = {}): ParseResult {
	const dialect = options.sqlMode === undefined && options.version === undefined
		? mysqlDialect
		: createMysqlDialect(options);
	return new DialectParser(dialect, mysqlGrammar).parse(source);
}

/** Splits MySQL SQL into tokens, including white space and comments. */
export function tokenize(source: string, options: MysqlOptions = {}): LexResult {
	return tokenizeMysql(source, lexicalModeOfOptions(options));
}
