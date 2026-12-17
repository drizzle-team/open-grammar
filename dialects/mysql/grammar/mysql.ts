import { baseGrammar } from '../../../generator/rules.ts';
import * as accounts from './mysql/accounts.ts';
import * as definitions from './mysql/definitions.ts';
import * as administration from './mysql/administration.ts';
import * as expressions from './mysql/expressions.ts';
import * as functions from './mysql/functions.ts';
import * as keywords from './mysql/keywords.ts';
import * as names from './mysql/names.ts';
import * as programs from './mysql/programs.ts';
import * as queries from './mysql/queries.ts';
import * as security from './mysql/security.ts';
import * as sessions from './mysql/sessions.ts';
import * as statements from './mysql/statements.ts';
import * as tables from './mysql/tables.ts';
import * as tokens from './mysql/tokens.ts';
import * as types from './mysql/types.ts';
import * as writes from './mysql/writes.ts';

/**
 * The MySQL grammar. The rules are our own, written from the syntax of the MySQL reference manual and checked against
 * real servers (dialects/mysql/mysql-sources.md). The places of the declarations give the numbers of the tokens and the rules:
 * the modules in the order of this list, then the lines.
 */
export const mysqlGrammar = baseGrammar({
	modules: [accounts, administration, definitions, expressions, functions, keywords, names, programs, queries, security, sessions, statements, tables, tokens, types, writes],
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
});
