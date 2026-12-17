import type { Dialect } from '../../../shared/parser/dialect.ts';
import { DialectParser } from '../../../shared/parser/parse.ts';
import { grammarOf, type Grammar } from '../../../shared/parser/parser.ts';
import type { LexResult, ParseResult } from '../../../shared/parser/types.ts';
import { createChecks } from './checks/index.ts';
import { keywords } from './generated/keywords.ts';
import { tables } from './generated/tables.ts';
import { tokenize as tokenizeDuckdb } from './lexer.ts';
import { splitStatements } from './split.ts';
import { createRecoveryCosts, describeSyntaxError, filterTokens } from './token-filter.ts';

/** The DuckDB dialect: the grammar of the legacy parser of DuckDB, which DuckDB 2.0 has as the extension legacy_parser. */
export const duckdbDialect: Dialect = {
	tables,
	tokenize: tokenizeDuckdb,
	splitStatements,
	filterTokens,
	checks: createChecks(tables),
	syntaxError: describeSyntaxError,
	recovery: createRecoveryCosts(keywords),
};

export const duckdbGrammar: Grammar = grammarOf(tables);

/** Parses DuckDB SQL into one CST per statement, with the errors that the legacy parser of DuckDB would report. */
export function parse(source: string): ParseResult {
	return new DialectParser(duckdbDialect, duckdbGrammar).parse(source);
}

/** Splits DuckDB SQL into tokens, including whitespace and comments. */
export function tokenize(source: string): LexResult {
	return tokenizeDuckdb(source);
}
