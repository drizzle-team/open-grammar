// All imports from the parser library live in this file and in the files of the dialects, which load when a dialect is chosen.

import { AstBuildError, AstNotImplementedError } from '../../src/shared/ast/errors.ts';
import type { CstElement, ParsedStatement } from '../../src/core/types.ts';
import type { SqlDocument } from '../../src/shared/sql-document.ts';

export { cstText, lineColumnAt, rightSideOfRule } from '../../src/core/index.ts';
export { nameDiagnosticsOf, parseStatusOf, replacementSpec, sqlDocumentOf, sqlEditor, updateEditorOptions, type NameDiagnostic } from '../../src/codemirror/index.ts';
export type { Dialect } from '../../src/core/dialect.ts';
export type { CstElement, CstNode, CstToken, ParsedStatement, ParseError } from '../../src/core/types.ts';
export type {
	ArrangeSuggestions,
	DocumentKnowledge,
	KeywordCase,
	KnownRelation,
	SchemaColumn,
	SchemaDescription,
	SchemaForeignKey,
	SchemaNamespace,
	SchemaRelation,
	Suggestion,
	SuggestionContext,
} from '../../src/shared/completion/types.ts';
export type { NameProblem } from '../../src/shared/name-problems.ts';
export type { EditorDialect, SqlDocument } from '../../src/shared/sql-document.ts';

/** The trace code. It is a separate chunk, which loads when the Trace tab opens. */
export const loadTrace = () => import('../../src/core/trace.ts');
export type TraceModule = Awaited<ReturnType<typeof loadTrace>>;
export type { TerminalTexts, TraceStep } from '../../src/core/trace.ts';

export interface CstCounts {
	readonly tokens: number;
	readonly nodes: number;
}

export function countCst(statements: readonly ParsedStatement[]): CstCounts {
	let tokens = 0;
	let nodes = 0;
	for (const statement of statements) {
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

export function astOf(document: SqlDocument, statement: ParsedStatement): AstOutcome {
	if (statement.errors.length > 0 || statement.hasRepair) {
		return { kind: 'message', message: 'This statement has errors. A statement with errors has a CST and no AST.' };
	}
	try {
		return { kind: 'tree', tree: document.ast(statement) };
	} catch (error) {
		if (error instanceof AstNotImplementedError || error instanceof AstBuildError) return { kind: 'message', message: error.message };
		throw error;
	}
}
