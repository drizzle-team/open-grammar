import type { AccessStatement } from './access.ts';
import type { PreparableStatement } from './queries.ts';
import type { RoutineStatement } from './routines.ts';
import type { TableStatement } from './tables.ts';
import type { UtilityStatement } from './utility.ts';

/** The AST of one statement. */
export type Statement = PreparableStatement | TableStatement | RoutineStatement | AccessStatement | UtilityStatement;
