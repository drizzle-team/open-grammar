import { DialectParser } from '../../../shared/parser/parse.ts';
import { grammarOf } from '../../../shared/parser/parser.ts';
import type { LexResult, ParseResult } from '../../../shared/parser/types.ts';
import { sqliteDialect } from './dialect.ts';
import { tokenize as tokenizeSqlite } from './lexer.ts';

export const sqliteGrammar = grammarOf(sqliteDialect.tables);

/** Parses SQLite SQL into one CST per statement, with the errors that SQLite would report. */
export function parse(source: string): ParseResult {
	return new DialectParser(sqliteDialect, sqliteGrammar).parse(source);
}

/** Splits SQLite SQL into tokens, including whitespace and comments. */
export function tokenize(source: string): LexResult {
	return tokenizeSqlite(source);
}
