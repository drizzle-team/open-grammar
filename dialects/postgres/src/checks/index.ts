import type { CheckedProduction } from './helpers.ts';
import { queryChecks } from './queries.ts';
import { statementChecks } from './statements.ts';

/** All grammar checks of gram.y. */
export const checkedProductions: readonly CheckedProduction[] = [...queryChecks, ...statementChecks];
