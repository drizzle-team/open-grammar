// TRANSIENT as an expression conflicts with TRANSIENT as a column name, because the keyword is unreserved.
import { a_expr } from '../../../../dialects/postgres/grammar/postgres.ts';
import { addAlternatives, keyword } from '../../../../generator/rules.ts';

export const TRANSIENT = keyword('transient', 'unreserved', 'bare label');

export const transientExpression = addAlternatives(a_expr, TRANSIENT);
