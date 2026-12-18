import type { GrammarCheck } from '../../../../shared/parser/dialect.ts';
import { checkStatementLists } from './batches.ts';
import { statementChecks } from './statements.ts';

/** The grammar checks of all files. */
export const checks: Record<string, GrammarCheck> = {
	...statementChecks,
	block_statement: checkStatementLists,
	try_statement: checkStatementLists,
	atomic_block_statement: checkStatementLists,
	module_body: checkStatementLists,
};
