import type { NodeBase } from '../../../../../shared/ast/node.ts';
import type { AdministrationStatement } from './administration.ts';
import type { DefinitionStatement } from './definitions.ts';
import type { Delete, Insert, InsertIntoFunction, QueryOutput, Select, SetOperation, Update } from './queries.ts';
import type { SecurityStatement } from './security.ts';
import type { SessionStatement } from './sessions.ts';
import type { TableStatement } from './tables.ts';

/** `a PARALLEL WITH b ...`: statements that the server runs at the same time. */
export interface Parallel extends NodeBase {
	readonly kind: 'parallel';
	readonly statements: readonly Statement[];
}

/** A query at the top level. A query in brackets is the query. */
export type Query = Select | SetOperation;

/**
 * The statements that take INTO OUTFILE, FORMAT and SETTINGS after them, as ParserQueryWithOutput reads them: the queries,
 * CREATE, ALTER, DROP, RENAME, EXPLAIN, DESCRIBE, EXISTS, CHECK, OPTIMIZE, KILL, SHOW, BACKUP and RESTORE.
 */
export type OutputStatement = Exclude<Query | TableStatement | DefinitionStatement | AdministrationStatement, { readonly kind: OtherStatementKind }>;

type OtherStatementKind = 'system' | 'createSqlFunction' | 'createWasmFunction' | 'createIndex' | 'createProjection' | 'dropIndex' | 'createNamedObject' | 'alterNamedObject' | 'dropNamedObject';

/** The AST of one statement. */
export type Statement = Query | Insert | InsertIntoFunction | Update | Delete | TableStatement | DefinitionStatement | AdministrationStatement | SecurityStatement | SessionStatement | QueryOutput | Parallel;
