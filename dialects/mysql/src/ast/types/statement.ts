import type { KindsOf } from '../schema.ts';
import type { MysqlNodes } from './nodes.ts';

/** The AST of one statement. */
export type Statement = MysqlNodes[KindsOf<'statement'>];

/** The statements that EXPLAIN can hold. */
export type ExplainableStatement = MysqlNodes[KindsOf<'explainableStatement'>];
