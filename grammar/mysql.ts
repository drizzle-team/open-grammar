import { baseGrammar } from '../generator/rules.ts';
import * as expressions from './mysql/expressions.ts';
import * as functions from './mysql/functions.ts';
import * as keywords from './mysql/keywords.ts';
import * as names from './mysql/names.ts';
import * as queries from './mysql/queries.ts';
import * as statements from './mysql/statements.ts';
import * as tokens from './mysql/tokens.ts';
import * as writes from './mysql/writes.ts';

/**
 * The MySQL grammar. The rules are our own, written from the syntax of the MySQL reference manual and checked against
 * real servers (docs/mysql-sources.md). The places of the declarations give the numbers of the tokens and the rules:
 * the files in the order of their names, then the lines.
 */
export const mysqlGrammar = baseGrammar({
	modules: [tokens, keywords, names, expressions, functions, queries, writes, statements],
	start: statements.statement_or_empty,
	precedence: [...expressions.expressionPrecedence, ...queries.queryPrecedence],
	expectedConflicts: 0,
});
