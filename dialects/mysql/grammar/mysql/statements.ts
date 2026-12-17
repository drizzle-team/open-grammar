// The start rule and the statement kinds. A file of another topic adds its statements with `continueRule(statement, ...)`.
import { choice, optional, rule } from '../../../../generator/rules.ts';
import { select_statement } from './queries.ts';
import { delete_statement, insert_statement, replace_statement, update_statement } from './writes.ts';

/** One statement without its terminator. A text of only white space and comments is an empty statement. */
export const statement_or_empty = rule(() => optional(statement));

export const statement = rule(() => choice(select_statement, insert_statement, replace_statement, update_statement, delete_statement));
