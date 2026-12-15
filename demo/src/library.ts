// All imports from the parser library live in this file.

import type { CstElement, ParsedStatement, ParseResult } from '../../src/core/types.ts';
import { AstBuildError, AstNotImplementedError, buildAst as buildStatementAst } from '../../src/postgres/ast/index.ts';
import type { CompletionMode, SchemaDescription, ScopeCompletion, SuggestionList, SyntaxCompletion } from '../../src/postgres/completion/index.ts';
import { completeSchema, completeScope, completeSyntax } from '../../src/postgres/completion/index.ts';

export { cstText, lineColumnAt } from '../../src/core/index.ts';
export type * from '../../src/core/types.ts';
export type * from '../../src/postgres/completion/types.ts';
export { suggest } from '../../src/postgres/completion/index.ts';
export { highlightTokens, parse, type HighlightClass, type HighlightToken } from '../../src/postgres/index.ts';

export const GRAMMAR_VERSION = '19.0';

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

/** The raw result of one mode at the cursor, before it becomes a list of suggestions. */
export interface ModeResult {
	readonly syntax?: SyntaxCompletion;
	readonly scope?: ScopeCompletion;
	readonly schema?: SuggestionList;
}

export function completeMode(source: string, offset: number, mode: CompletionMode, schema: SchemaDescription): ModeResult {
	if (mode === 'syntax') return { syntax: completeSyntax(source, offset) };
	if (mode === 'scope') return { scope: completeScope(source, offset) };
	return { scope: completeScope(source, offset), schema: completeSchema(source, offset, schema) };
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
