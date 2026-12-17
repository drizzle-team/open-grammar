import type { Dialect, GrammarCheck, RecoveryCosts } from '../../../shared/parser/dialect.ts';
import type { Tables } from '../../../shared/parser/tables.ts';
import type { TokenClass } from '../../../shared/parser/types.ts';
import { createChecks } from './checks.ts';
import { keywords, type Keyword } from './generated/keywords.ts';
import { tables } from './generated/tables.ts';
import { createTokenizer, tokenize } from './lexer.ts';
import { splitStatements } from './split.ts';
import { checkedProductions } from './statement-checks.ts';
import { filterWithReadEnd, describeSyntaxError } from './syntax.ts';

/** Terminals of gram.y that the lexer and the filter never give to the parser from plain SQL text. */
const unproducedTerminals = new Set(['UIDENT', 'USCONST', 'UMINUS', 'FORMAT_LA', 'NOT_LA', 'NULLS_LA', 'WITH_LA', 'WITHOUT_LA']);
const operatorTerminals = new Set(['Op', 'TYPECAST', 'COLON_EQUALS', 'EQUALS_GREATER', 'LESS_EQUALS', 'GREATER_EQUALS', 'NOT_EQUALS', '<', '>', '=', '+', '-', '*', '/', '%', '^']);
const constantClasses: Readonly<Record<string, TokenClass>> = {
	ICONST: 'number',
	FCONST: 'number',
	SCONST: 'string',
	BCONST: 'string',
	XCONST: 'string',
	PARAM: 'parameter',
};

/** An identifier and a closing bracket are the cheapest insertions, and a keyword is the most expensive one. */
function createRecoveryCosts(keywordList: readonly Keyword[]): RecoveryCosts {
	const keywordTokens = new Set(keywordList.map((keyword) => keyword.token));
	return {
		insertion(kind) {
			if (unproducedTerminals.has(kind) || kind.startsWith('MODE_')) return Infinity;
			if (kind === 'IDENT' || kind === ')' || kind === ']') return 1;
			if (keywordTokens.has(kind)) return 3;
			return 2;
		},
		deletion() {
			return 2;
		},
		tokenClass(kind) {
			if (kind === 'IDENT') return 'identifier';
			if (keywordTokens.has(kind)) return 'keyword';
			if (operatorTerminals.has(kind)) return 'operator';
			return constantClasses[kind] ?? 'punctuation';
		},
	};
}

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
		tokenize: options.keywords === undefined ? tokenize : createTokenizer(options.keywords),
		splitStatements,
		filterTokens: filterWithReadEnd,
		checks: options.checks ?? createChecks(options.tables, checkedProductions, tables),
		syntaxError: describeSyntaxError,
		recovery: createRecoveryCosts(options.keywords ?? keywords),
	};
}

export const postgresDialect: PostgresDialect = createPostgresDialect({ tables });
