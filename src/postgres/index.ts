import { parseWith } from '../core/parse.ts';
import type { LexResult, ParseResult } from '../core/types.ts';
import { postgresDialect } from './dialect.ts';
import { tokenize as tokenizePostgres } from './lexer.ts';

export { postgresDialect } from './dialect.ts';

/** Parses Postgres SQL into one CST per statement, with the errors that Postgres would report. */
export function parse(source: string): ParseResult {
	return parseWith(postgresDialect, source);
}

/** Splits Postgres SQL into tokens, including whitespace and comments. */
export function tokenize(source: string): LexResult {
	return tokenizePostgres(source);
}
