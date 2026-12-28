import type { KindsOf, NodeOf } from '../schema.ts';
import type { ClickhouseNodes } from './nodes.ts';

/** `a PARALLEL WITH b ...`: statements that the server runs at the same time. */
export interface Parallel extends NodeOf<'parallel'> {}

/** A query at the top level. A query in brackets is the query. */
export type Query = ClickhouseNodes[KindsOf<'query'>];

/**
 * The statements that take INTO OUTFILE, FORMAT and SETTINGS after them, as ParserQueryWithOutput reads them: the queries,
 * CREATE, ALTER, DROP, RENAME, EXPLAIN, DESCRIBE, EXISTS, CHECK, OPTIMIZE, KILL, SHOW, BACKUP and RESTORE.
 */
export type OutputStatement = ClickhouseNodes[KindsOf<'outputStatement'>];

/** The AST of one statement. */
export type Statement = ClickhouseNodes[KindsOf<'statement'>];
