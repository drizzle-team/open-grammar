import type { BuildContext as SharedBuildContext } from '../../../../shared/ast/cst.ts';
import type { Statement } from './types/statement.ts';

export { childOf, createImpliedNode, createNode, createNodeAt, findChild, findFilledChild, hasToken, productionOf, sourceText, tokenAt, unexpectedNode } from '../../../../shared/ast/cst.ts';

/** The data that every Postgres builder needs. */
export type BuildContext = SharedBuildContext<Statement>;
