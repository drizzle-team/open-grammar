import type { AdministrationStatement } from './administration.ts';
import type { DefinitionStatement } from './definitions.ts';
import type { ProgramDefinitionStatement } from './programs.ts';
import type { Delete, Insert, SelectStatement, Update } from './queries.ts';
import type { SecurityStatement } from './security.ts';
import type { SessionStatement } from './sessions.ts';
import type { TableStatement } from './tables.ts';

/** The AST of one statement. */
export type Statement =
	| SelectStatement
	| Insert
	| Update
	| Delete
	| TableStatement
	| DefinitionStatement
	| ProgramDefinitionStatement
	| SecurityStatement
	| SessionStatement
	| AdministrationStatement;

/** The statements that EXPLAIN can hold. */
export type ExplainableStatement = SelectStatement | Insert | Update | Delete;
