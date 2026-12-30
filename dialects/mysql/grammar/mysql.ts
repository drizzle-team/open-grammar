import { baseGrammar } from '../../../generator/rules.ts';
import * as accounts from './accounts.ts';
import * as administration from './administration.ts';
import * as definitions from './definitions.ts';
import * as expressions from './expressions.ts';
import * as functions from './functions.ts';
import * as keywords from './keywords.ts';
import * as names from './names.ts';
import * as programs from './programs.ts';
import * as queries from './queries.ts';
import * as security from './security.ts';
import * as sessions from './sessions.ts';
import * as statements from './statements.ts';
import * as tables from './tables.ts';
import * as tokens from './tokens.ts';
import * as types from './types.ts';
import * as writes from './writes.ts';

/**
 * The MySQL grammar. The rules are our own, written from the syntax of the MySQL reference manual and checked against
 * real servers (dialects/mysql/sources.md). The places of the declarations give the numbers of the tokens and the rules:
 * the modules in the order of this list, then the lines.
 */
export const mysqlGrammar = baseGrammar({
	modules: [
		accounts,
		administration,
		definitions,
		expressions,
		functions,
		keywords,
		names,
		programs,
		queries,
		security,
		sessions,
		statements,
		tables,
		tokens,
		types,
		writes,
	],
	start: statements.statement_or_empty,
	precedence: [
		...programs.programPrecedence,
		...sessions.sessionPrecedence,
		...administration.administrationPrecedence,
		...security.securityPrecedence,
		...tables.tablePrecedence,
		...expressions.expressionPrecedence,
		...queries.queryPrecedence,
	],
	expectedConflicts: 0,
	// alias_keyword is part of non_reserved_keyword, so a keyword that can be an alias stands only there.
	keywordCategories: {
		unreserved: { 'bare label': [keywords.alias_keyword], 'as label': [keywords.non_reserved_keyword] },
		reserved: { 'bare label': [], 'as label': [] },
	},
});
