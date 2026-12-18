import type { CstNode, CstToken } from '../../../../shared/parser/types.ts';
import type { Scope } from '../../../../shared/names/index.ts';
import type { StatementNames } from '../../../../shared/knowledge/index.ts';

/** The relations at the placeholder. The CST of ClickHouse shows none to the completion, so the scope is empty. */
export function scopeAt(_source: string, _root: CstNode, _placeholder: CstToken): Scope {
	return { relations: [], commonTableExpressions: [], selectAliases: [], usingJoins: [] };
}

/** The names of a statement without an AST. The CST of ClickHouse shows none to the knowledge. */
export function readStatementNames(_source: string, _root: CstNode): StatementNames {
	return { relations: [], columns: [] };
}
