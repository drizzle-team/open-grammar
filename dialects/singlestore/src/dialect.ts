import type { Dialect } from '../../../shared/parser/dialect.ts';
import { DialectParser } from '../../../shared/parser/parse.ts';
import { type Grammar, grammarOf } from '../../../shared/parser/parser.ts';
import type { LexResult, ParseResult } from '../../../shared/parser/types.ts';
import { describeSyntaxError, recoveryCostsOf } from '../../mysql/src/token-filter.ts';
import { checks } from './checks/index.ts';
import { tables } from './generated/tables.ts';
import { keywords, tokenize as tokenizeSinglestore } from './lexer.ts';
import { splitStatements } from './split.ts';
import { filterTokens } from './token-filter.ts';

/** The SingleStore dialect: MySQL with the syntax that SingleStore adds. */
export const singlestoreDialect: Dialect = {
	tables,
	tokenize: tokenizeSinglestore,
	splitStatements,
	filterTokens,
	checks,
	syntaxError: describeSyntaxError,
	recovery: recoveryCostsOf(keywords),
};

export const singlestoreGrammar: Grammar = grammarOf(tables);

/** Parses SingleStore SQL into one CST per statement, with the first error of each statement. */
export function parse(source: string): ParseResult {
	return new DialectParser(singlestoreDialect, singlestoreGrammar).parse(source);
}

/** Splits SingleStore SQL into tokens, including white space and comments. */
export function tokenize(source: string): LexResult {
	return tokenizeSinglestore(source);
}
