import type { Dialect } from '../../../shared/parser/dialect.ts';
import { DialectParser } from '../../../shared/parser/parse.ts';
import { type Grammar, grammarOf } from '../../../shared/parser/parser.ts';
import type { LexResult, ParseResult } from '../../../shared/parser/types.ts';
import { sqliteChecks } from './checks/index.ts';
import { tables } from './generated/tables.ts';
import { keywordTokens } from './keywords.ts';
import { tokenize as tokenizeSqlite } from './lexer.ts';
import { splitStatements } from './split.ts';
import { createTokenFilter, describeSyntaxError, nameFallbackTokensOf, recoveryCostsOf } from './token-filter.ts';

/** The SQLite dialect of the default build. SQLite has no error codes, so its errors have no `code`. */
export const sqliteDialect: Dialect = {
	tables,
	tokenize: tokenizeSqlite,
	splitStatements,
	filterTokens: createTokenFilter(nameFallbackTokensOf(tables)),
	checks: sqliteChecks,
	syntaxError: describeSyntaxError,
	recovery: recoveryCostsOf(keywordTokens),
};

export const sqliteGrammar: Grammar = grammarOf(tables);

/** Parses SQLite SQL into one CST per statement, with the errors that SQLite would report. */
export function parse(source: string): ParseResult {
	return new DialectParser(sqliteDialect, sqliteGrammar).parse(source);
}

/** Splits SQLite SQL into tokens, including whitespace and comments. */
export function tokenize(source: string): LexResult {
	return tokenizeSqlite(source);
}
