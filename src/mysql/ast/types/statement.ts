import type { Delete, Insert, SelectStatement, Update } from './queries.ts';
import type { TableStatement } from './tables.ts';

/** The AST of one statement. The other statement kinds throw AstNotImplementedError. */
export type Statement = SelectStatement | Insert | Update | Delete | TableStatement;
