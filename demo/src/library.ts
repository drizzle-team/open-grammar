// All imports from the parser library live in this file and in the files of the dialects, which load when a dialect is chosen.

import { AstBuildError, AstNotImplementedError } from '../../shared/ast/errors.ts';
import type { SqlDocument } from '../../shared/document/sql-document.ts';
import type { CstElement, ParsedStatement } from '../../shared/parser/types.ts';

export {
	type NameDiagnostic,
	nameDiagnosticsOf,
	parseStatusOf,
	replacementSpec,
	sqlDocumentOf,
	sqlEditor,
	updateEditorOptions,
} from '../../codemirror/index.ts';
export type { ArrangeSuggestions, KeywordCase, Suggestion, SuggestionContext } from '../../shared/completion/index.ts';
export type { EditorDialect, SqlDocument } from '../../shared/document/sql-document.ts';
export type { DocumentKnowledge, KnownRelation } from '../../shared/knowledge/index.ts';
export type {
	SchemaColumn,
	SchemaDescription,
	SchemaForeignKey,
	SchemaNamespace,
	SchemaRelation,
} from '../../shared/names/index.ts';
export type { Dialect } from '../../shared/parser/dialect.ts';
export { cstText, lineColumnAt, rightSideOfRule } from '../../shared/parser/index.ts';
export type { CstElement, CstNode, CstToken, ParsedStatement, ParseError } from '../../shared/parser/types.ts';
export type { NameProblem } from '../../shared/problems/name-problems.ts';

/** The trace code. It is a separate chunk, which loads when the Trace tab opens. */
export const loadTrace = () => import('../../shared/parser/trace.ts');
export type TraceModule = Awaited<ReturnType<typeof loadTrace>>;
export type { TerminalTexts, TraceStep } from '../../shared/parser/trace.ts';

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
		if (error instanceof AstNotImplementedError || error instanceof AstBuildError) {
			return { kind: 'message', message: error.message };
		}
		throw error;
	}
}
