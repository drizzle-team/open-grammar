import { DialectParser } from '../../core/parse.ts';
import { grammarOf } from '../../core/parser.ts';
import type { LexResult, ParseResult } from '../../core/types.ts';
import { libsqlDialect } from './dialect.ts';

export const libsqlGrammar = grammarOf(libsqlDialect.tables);

/** Parses libSQL SQL into one CST per statement, with the errors that libSQL would report. */
export function parse(source: string): ParseResult {
	return new DialectParser(libsqlDialect, libsqlGrammar).parse(source);
}

/** Splits libSQL SQL into tokens, including whitespace and comments. */
export function tokenize(source: string): LexResult {
	return libsqlDialect.tokenize(source);
}
