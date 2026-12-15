import { parseWith } from '../core/parse.ts';
import type { LexResult, ParseResult } from '../core/types.ts';
import { postgresDialect } from './dialect.ts';
import { tokenize as tokenizePostgres } from './lexer.ts';

export { createPostgresDialect, postgresDialect, type PostgresDialectOptions } from './dialect.ts';
export type { Keyword, KeywordCategory } from './generated/keywords.ts';
export { expectedAt } from './completion/engine.ts';
export { highlightTokens, type HighlightClass, type HighlightToken } from './highlight.ts';

/** Parses Postgres SQL into one CST per statement, with the errors that Postgres would report. */
export function parse(source: string): ParseResult {
	return parseWith(postgresDialect, source);
}

/** Splits Postgres SQL into tokens, including whitespace and comments. */
export function tokenize(source: string): LexResult {
	return tokenizePostgres(source);
}
