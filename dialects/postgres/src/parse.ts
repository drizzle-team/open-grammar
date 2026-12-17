import { DialectParser } from '../../../shared/parser/parse.ts';
import type { LexResult, ParseResult } from '../../../shared/parser/types.ts';
import { postgresDialect } from './dialect.ts';
import { postgresGrammar } from './grammar.ts';
import { tokenize as tokenizePostgres } from './lexer.ts';

/** Parses Postgres SQL into one CST per statement, with the errors that Postgres would report. */
export function parse(source: string): ParseResult {
	return new DialectParser(postgresDialect, postgresGrammar).parse(source);
}

/** Splits Postgres SQL into tokens, including whitespace and comments. */
export function tokenize(source: string): LexResult {
	return tokenizePostgres(source);
}
