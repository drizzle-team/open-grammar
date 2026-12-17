import type { Dialect, GrammarCheck } from '../../../shared/parser/dialect.ts';
import { DialectParser } from '../../../shared/parser/parse.ts';
import { grammarOf, type Grammar } from '../../../shared/parser/parser.ts';
import type { Tables } from '../../../shared/parser/tables.ts';
import type { LexResult, ParseResult } from '../../../shared/parser/types.ts';
import { checkedProductions } from './checks/index.ts';
import { createChecks } from './checks/helpers.ts';
import { keywords, type Keyword } from './generated/keywords.ts';
import { tables } from './generated/tables.ts';
import { createTokenizer, tokenize as tokenizePostgres } from './lexer.ts';
import { splitStatements } from './split.ts';
import { createRecoveryCosts, describeSyntaxError, filterWithReadEnd } from './token-filter.ts';

export interface PostgresDialectOptions {
	/** The tables of a grammar with grammar changes, as `node generator/main.ts --grammar <file>` writes them. */
	readonly tables: Tables;
	/** All keywords of the grammar, the Postgres keywords included. The default is the Postgres keyword list. */
	readonly keywords?: readonly Keyword[];
	/** The grammar checks keyed by rule name. The default is the Postgres checks for the tables. */
	readonly checks?: Readonly<Record<string, GrammarCheck>>;
}

/** A dialect that `createPostgresDialect` makes. The completion reads the keyword texts from it. */
export interface PostgresDialect extends Dialect {
	/** All keywords of the grammar, the Postgres keywords included. */
	readonly keywords: readonly Keyword[];
}

/**
 * A dialect with the lexer, the token filter, the splitter and the error messages of Postgres, and other tables.
 * The Postgres checks find their productions by text in the Postgres tables, so they stay correct when a grammar change removes or replaces alternatives.
 */
export function createPostgresDialect(options: PostgresDialectOptions): PostgresDialect {
	return {
		tables: options.tables,
		keywords: options.keywords ?? keywords,
		tokenize: options.keywords === undefined ? tokenizePostgres : createTokenizer(options.keywords),
		splitStatements,
		filterTokens: filterWithReadEnd,
		checks: options.checks ?? createChecks(options.tables, checkedProductions, tables),
		syntaxError: describeSyntaxError,
		recovery: createRecoveryCosts(options.keywords ?? keywords),
	};
}

export const postgresDialect: PostgresDialect = createPostgresDialect({ tables });

/** The grammar of the Postgres tables. It is built one time and never changes. */
export const postgresGrammar: Grammar = grammarOf(tables);

/** Parses Postgres SQL into one CST per statement, with the errors that Postgres would report. */
export function parse(source: string): ParseResult {
	return new DialectParser(postgresDialect, postgresGrammar).parse(source);
}

/** Splits Postgres SQL into tokens, including whitespace and comments. */
export function tokenize(source: string): LexResult {
	return tokenizePostgres(source);
}
