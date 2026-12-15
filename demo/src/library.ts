// All imports from the parser library live in this file.

import type { CstElement, ParsedStatement, ParseResult } from '../../src/core/types.ts';
import { AstBuildError, AstNotImplementedError, buildAst as buildStatementAst } from '../../src/postgres/ast/index.ts';

export { cstText, lineColumnAt } from '../../src/core/index.ts';
export type * from '../../src/core/types.ts';
export type * from '../../src/postgres/completion/types.ts';
export { completeScope, readDocument, suggest } from '../../src/postgres/completion/index.ts';
export { highlightTokens, parse, type HighlightClass, type HighlightToken } from '../../src/postgres/index.ts';

export interface CstCounts {
	readonly tokens: number;
	readonly nodes: number;
}

export function countCst(result: ParseResult): CstCounts {
	let tokens = 0;
	let nodes = 0;
	for (const statement of result.statements) {
		const pending: CstElement[] = [statement.cst];
		while (pending.length > 0) {
			const element = pending.pop()!;
			if (element.type === 'token') {
				tokens++;
			} else {
				nodes++;
				for (const child of element.children) pending.push(child);
			}
		}
		if (statement.terminator) tokens++;
	}
	return { tokens, nodes };
}

export type AstOutcome =
	| { readonly kind: 'tree'; readonly tree: unknown }
	| { readonly kind: 'message'; readonly message: string };

export function buildAst(source: string, statement: ParsedStatement): AstOutcome {
	if (statement.errors.length > 0 || statement.hasRepair) {
		return { kind: 'message', message: 'This statement has errors. A statement with errors has a CST and no AST.' };
	}
	try {
		return { kind: 'tree', tree: buildStatementAst(source, statement) };
	} catch (error) {
		if (error instanceof AstNotImplementedError || error instanceof AstBuildError) return { kind: 'message', message: error.message };
		throw error;
	}
}
