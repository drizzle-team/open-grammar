import { baseGrammar, fallback, type Token } from '../../../generator/rules.ts';
import * as definitions from './definitions.ts';
import * as expressions from './expressions.ts';
import * as keywords from './keywords.ts';
import * as names from './names.ts';
import * as options from './options.ts';
import * as programs from './programs.ts';
import * as queries from './queries.ts';
import * as security from './security.ts';
import * as statements from './statements.ts';
import * as tables from './tables.ts';
import * as tokens from './tokens.ts';
import * as types from './types.ts';
import * as writes from './writes.ts';

const keywordTokens = Object.values(keywords) as Token[];

/**
 * The SQL Server grammar. The rules are our own, written from TSql180.g of ScriptDOM and the pages of the docs
 * (dialects/mssql/README.md). The places of the declarations give the numbers of the tokens and the rules: the
 * modules in the order of this list, then the lines.
 */
export const mssqlGrammar = baseGrammar({
	modules: [
		definitions,
		expressions,
		keywords,
		names,
		options,
		programs,
		queries,
		security,
		statements,
		tables,
		tokens,
		types,
		writes,
	],
	start: statements.statement_or_empty,
	precedence: [
		...statements.statementPrecedence,
		...programs.programPrecedence,
		...queries.queryPrecedence,
		...expressions.expressionPrecedence,
	],
	expectedConflicts: 0,
	// A keyword of a change set gets its fallback from its category.
	keywordCategories: {
		unreserved: { 'bare label': [tokens.IDENT], 'as label': [] },
		reserved: { 'bare label': [], 'as label': [] },
	},
	fallbacks: fallback(tokens.IDENT, ...keywordTokens.filter((token) => token.keyword!.category === 'unreserved')),
});
