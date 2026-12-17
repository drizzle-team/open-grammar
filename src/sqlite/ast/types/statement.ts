import type { Delete, Insert, SelectStatement, Update } from './queries.ts';
import type { TableStatement } from './tables.ts';

/** The AST of one statement. */
export type Statement = SelectStatement | Insert | Update | Delete | TableStatement;
