// Adds the statement PURGE TABLE name, with the new unreserved keyword PURGE.
import { addAlternatives, keyword, rule, sequence } from '../../../../generator/rules.ts';
import { qualified_name, stmt, TABLE } from '../../../../dialects/postgres/grammar/postgres.ts';

export const PURGE = keyword('purge', 'unreserved', 'bare label');

export const PurgeStmt = rule(() => sequence(PURGE, TABLE, qualified_name));

export const purgeStatement = addAlternatives(stmt, PurgeStmt);
