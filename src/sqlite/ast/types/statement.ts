import type { Delete, Insert, SelectStatement, Update } from './queries.ts';
import type { TableStatement } from './tables.ts';
import type { UtilityStatement } from './utility.ts';

/** The AST of one statement. */
export type Statement = SelectStatement | Insert | Update | Delete | TableStatement | UtilityStatement;
