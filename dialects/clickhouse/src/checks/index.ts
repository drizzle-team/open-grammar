import type { GrammarCheck } from '../../../../shared/parser/dialect.ts';
import { expressionChecks } from './expressions.ts';
import { statementChecks } from './statements.ts';

/** The grammar checks of all files. */
export const checks: Record<string, GrammarCheck> = { ...expressionChecks, ...statementChecks };
