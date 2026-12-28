import type { KindsOf } from '../schema.ts';
import type { DuckdbNodes } from './nodes.ts';

/** The AST of one statement. */
export type Statement = DuckdbNodes[KindsOf<'statement'>];
