import type { KindsOf } from '../schema.ts';
import type { SqliteNodes } from './nodes.ts';

/** The AST of one statement. */
export type Statement = SqliteNodes[KindsOf<'statement'>];
