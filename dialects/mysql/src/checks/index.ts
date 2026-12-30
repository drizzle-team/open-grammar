import type { GrammarCheck } from '../../../../shared/parser/dialect.ts';
import { definitionChecks } from './definitions.ts';
import { programChecks } from './programs.ts';
import { mysqlChecks } from './queries.ts';
import { statementChecks } from './statements.ts';

/**
 * The checks of all files. The program checks replace the checks of the queries for LIMIT, INTO and the counts of window
 * functions, because a program body can name its local variables there. Two checks of one rule both run.
 */
export const checks: Record<string, GrammarCheck> = { ...mysqlChecks, ...programChecks };
for (const [rule, check] of [...Object.entries(statementChecks), ...Object.entries(definitionChecks)]) {
	const first = checks[rule];
	checks[rule] = first === undefined
		? check
		: (node, source, context) => first(node, source, context) ?? check(node, source, context);
}
