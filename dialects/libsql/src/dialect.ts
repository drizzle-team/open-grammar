import type { Dialect } from '../../../shared/parser/dialect.ts';
import { DialectParser } from '../../../shared/parser/parse.ts';
import { type Grammar, grammarOf } from '../../../shared/parser/parser.ts';
import type { LexResult, ParseResult } from '../../../shared/parser/types.ts';
import { tokenizeWith } from '../../sqlite/src/lexer.ts';
import { splitStatements } from '../../sqlite/src/split.ts';
import {
	createTokenFilter,
	describeSyntaxError,
	nameFallbackTokensOf,
	recoveryCostsOf,
} from '../../sqlite/src/token-filter.ts';
import { libsqlChecks } from './checks/index.ts';
import { tables } from './generated/tables.ts';
import { libsqlKeywordTokens } from './keywords.ts';

/** The libSQL dialect: SQLite with the syntax and the keywords that libSQL adds. */
export const libsqlDialect: Dialect = {
	tables,
	tokenize: (source) => tokenizeWith(libsqlKeywordTokens, source),
	splitStatements,
	filterTokens: createTokenFilter(nameFallbackTokensOf(tables)),
	checks: libsqlChecks,
	syntaxError: describeSyntaxError,
	recovery: recoveryCostsOf(libsqlKeywordTokens),
};

export const libsqlGrammar: Grammar = grammarOf(tables);

/** Parses libSQL SQL into one CST per statement, with the errors that libSQL would report. */
export function parse(source: string): ParseResult {
	return new DialectParser(libsqlDialect, libsqlGrammar).parse(source);
}

/** Splits libSQL SQL into tokens, including whitespace and comments. */
export function tokenize(source: string): LexResult {
	return libsqlDialect.tokenize(source);
}
