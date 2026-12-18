import type { GrammarCheck } from '../../../../shared/parser/dialect.ts';
import { checks as mysqlChecks } from '../../../mysql/src/checks/index.ts';
import { checkGrant } from './security.ts';

/** The grammar checks of MariaDB: the checks of MySQL, with the checks of MariaDB in place of some of them. */
export const checks: Record<string, GrammarCheck> = {
	...mysqlChecks,
	grant_statement: checkGrant,
	revoke_statement: checkGrant,
};
