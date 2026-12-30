// The start rule and the statement kinds. The files of the other topics add their statements with `continueRule`:
// to `query_body` the statements that can have INTO OUTFILE, FORMAT and SETTINGS after them, as ParserQueryWithOutput
// reads them, and to `non_query_statement` the others.
import { choice, optional, rule, sequence } from '../../../generator/rules.ts';
import * as k from './keywords.ts';
import { output_clauses, select_statement } from './queries.ts';

/** One statement, or nothing between two semicolons. */
export const statement_or_empty = rule(() => optional(parallel_statements));

/** Statements joined by PARALLEL WITH, which run at the same time. */
export const parallel_statements = rule(() =>
	choice(statement, sequence(parallel_statements, k.PARALLEL, k.WITH, statement))
);

export const statement = rule(() => choice(query_statement, non_query_statement));

/** A statement with output: a query or another statement of ParserQueryWithOutput, with INTO OUTFILE, FORMAT and SETTINGS after it. */
export const query_statement = rule(() => sequence(query_body, output_clauses));

export const query_body = rule(() => choice(select_statement));

export const non_query_statement = rule(() => choice(sequence('(', ')')));
