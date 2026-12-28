import type { KindsOf } from '../schema.ts';
import type { PostgresNodes } from './nodes.ts';

/** The AST of one statement. */
export type Statement = PostgresNodes[KindsOf<'statement'>];
