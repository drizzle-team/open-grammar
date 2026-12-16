// All imports from the parser library live in this file.

import { AstBuildError, AstNotImplementedError, type CstElement, type ParsedStatement, type SqlDocument } from '../../src/postgres/index.ts';

export { cstText, lineColumnAt, rightSideOfRule } from '../../src/core/index.ts';
export { createDocument, format, postgresDialect } from '../../src/postgres/index.ts';
export { nameDiagnosticsOf, parseStatusOf, postgresEditor, replacementSpec, sqlDocumentOf, updatePostgresOptions, type NameDiagnostic } from '../../src/codemirror/index.ts';
export type {
	ArrangeSuggestions,
	CstElement,
	CstNode,
	CstToken,
	DocumentKnowledge,
	KeywordCase,
	KnownRelation,
	NameProblem,
	ParsedStatement,
	ParseError,
	SchemaColumn,
	SchemaDescription,
	SchemaForeignKey,
	SchemaNamespace,
	SchemaRelation,
	SqlDocument,
	Suggestion,
	SuggestionContext,
} from '../../src/postgres/index.ts';

/** The trace code. It is a separate chunk, which loads when the Trace tab opens. */
export const loadTrace = () => import('../../src/postgres/trace/index.ts');
export type TraceModule = Awaited<ReturnType<typeof loadTrace>>;
export type { TraceStep } from '../../src/postgres/trace/index.ts';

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
