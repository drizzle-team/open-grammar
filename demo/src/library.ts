// All imports from the parser library live in this file.
// The completion, highlight and AST modules are loaded through `import.meta.glob`, so the page
// builds and runs when one of them is not in the library yet, and uses it as soon as it exists.

import * as postgres from '../../src/postgres/index.ts';
import type { CstElement, CstNode, CstToken, ParsedStatement, ParseResult, Trivia } from '../../src/core/types.ts';
import type {
	CompletionMode,
	SchemaDescription,
	ScopeCompletion,
	SuggestionList,
	SyntaxCompletion,
} from '../../src/postgres/completion/types.ts';

export { lineColumnAt, cstText } from '../../src/core/index.ts';
export type * from '../../src/core/types.ts';
export type * from '../../src/postgres/completion/types.ts';

export const parse = postgres.parse;

export const GRAMMAR_VERSION = '19.0';

// Highlighting

export type HighlightClass =
	| 'keyword'
	| 'identifier'
	| 'quoted_identifier'
	| 'string'
	| 'number'
	| 'operator'
	| 'punctuation'
	| 'parameter'
	| 'comment'
	| 'invalid'
	| 'function'
	| 'type';

export interface HighlightSpan {
	readonly start: number;
	readonly end: number;
	readonly tokenClass: HighlightClass;
}

type LibraryHighlight = (result: ParseResult) => readonly Record<string, unknown>[];

const libraryHighlight = (postgres as Record<string, unknown>).highlightTokens as LibraryHighlight | undefined;

export const isHighlightFromLibrary = typeof libraryHighlight === 'function';

/** The highlight spans of a parse. Whitespace gets no span. */
export function highlight(result: ParseResult): HighlightSpan[] {
	if (libraryHighlight) {
		return libraryHighlight(result).map((span) => ({
			start: span.start as number,
			end: span.end as number,
			tokenClass: (span.tokenClass ?? span.class ?? span.kind) as HighlightClass,
		}));
	}
	return highlightFromCst(result);
}

// A keyword that a grammar rule of this form wraps is used as a name, for example `unreserved_keyword`.
const keywordAsNameRule = /_keyword$/;

/** Colors a token from its lexer class and from the rules above it in the CST. */
function highlightFromCst(result: ParseResult): HighlightSpan[] {
	const spans: HighlightSpan[] = [];
	const addTrivia = (trivia: readonly Trivia[]) => {
		for (const item of trivia) {
			if (item.kind !== 'whitespace') spans.push({ start: item.start, end: item.end, tokenClass: 'comment' });
		}
	};
	const addToken = (token: CstToken, context: HighlightClass | undefined, isName: boolean) => {
		addTrivia(token.leading);
		if (token.isMissing || token.start === token.end) return;
		let tokenClass: HighlightClass = token.tokenClass === 'whitespace' ? 'invalid' : token.tokenClass;
		const isWord = tokenClass === 'keyword' || tokenClass === 'identifier' || tokenClass === 'quoted_identifier';
		if (isWord && context) tokenClass = context;
		else if (tokenClass === 'keyword' && isName) tokenClass = 'identifier';
		spans.push({ start: token.start, end: token.end, tokenClass });
	};
	for (const statement of result.statements) {
		// The walk uses its own stack, because some rules nest once per list item.
		const pending: { element: CstElement; context: HighlightClass | undefined; isName: boolean }[] = [
			{ element: statement.cst, context: undefined, isName: false },
		];
		while (pending.length > 0) {
			const { element, context, isName } = pending.pop()!;
			if (element.type === 'token') {
				addToken(element, context, isName);
				continue;
			}
			let childContext = context;
			if (element.kind === 'func_name') childContext = 'function';
			else if (element.kind === 'Typename') childContext = 'type';
			else if (element.kind === 'a_expr' || element.kind === 'func_arg_expr') childContext = undefined;
			const childIsName = isName || keywordAsNameRule.test(element.kind);
			for (let index = element.children.length - 1; index >= 0; index--) {
				pending.push({ element: element.children[index], context: childContext, isName: childIsName });
			}
		}
		if (statement.terminator) addToken(statement.terminator, undefined, false);
	}
	addTrivia(result.trailing);
	spans.sort((left, right) => left.start - right.start);
	return spans;
}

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

export function isCstNode(element: CstElement): element is CstNode {
	return element.type === 'node';
}

// Completion

interface CompletionModule {
	suggest(source: string, offset: number, mode: CompletionMode, schema?: SchemaDescription): SuggestionList;
	completeSyntax?(source: string, offset: number): SyntaxCompletion;
	completeScope?(source: string, offset: number): ScopeCompletion;
	completeSchema?(source: string, offset: number, schema: SchemaDescription): unknown;
}

const completionModule = Object.values(
	import.meta.glob('../../src/postgres/completion/index.ts', { eager: true }),
)[0] as CompletionModule | undefined;

export const isCompletionAvailable = typeof completionModule?.suggest === 'function';

const emptySchema: SchemaDescription = { schemas: [] };

export function suggest(source: string, offset: number, mode: CompletionMode, schema?: SchemaDescription): SuggestionList {
	if (!completionModule) return { replace: { start: offset, end: offset }, suggestions: [] };
	return completionModule.suggest(source, offset, mode, mode === 'schema' ? (schema ?? emptySchema) : schema);
}

/** The raw result of one mode at the cursor, before it becomes a list of suggestions. */
export interface ModeResult {
	readonly syntax?: SyntaxCompletion;
	readonly scope?: ScopeCompletion;
	readonly schema?: unknown;
}

export function completeMode(source: string, offset: number, mode: CompletionMode, schema?: SchemaDescription): ModeResult {
	if (!completionModule) return {};
	if (mode === 'syntax') return { syntax: completionModule.completeSyntax?.(source, offset) };
	if (mode === 'scope') return { scope: completionModule.completeScope?.(source, offset) };
	return {
		scope: completionModule.completeScope?.(source, offset),
		schema: completionModule.completeSchema?.(source, offset, schema ?? emptySchema),
	};
}

// AST

interface AstModule {
	buildAst(source: string, statement: ParsedStatement): unknown;
	AstNotImplementedError?: new (...args: never[]) => Error;
	AstBuildError?: new (...args: never[]) => Error;
}

const astModule = Object.values(import.meta.glob('../../src/postgres/ast/index.ts', { eager: true }))[0] as
	| AstModule
	| undefined;

export const isAstAvailable = typeof astModule?.buildAst === 'function';

export type AstOutcome =
	| { readonly kind: 'tree'; readonly tree: unknown }
	| { readonly kind: 'message'; readonly message: string };

export function buildAst(source: string, statement: ParsedStatement): AstOutcome {
	if (statement.errors.length > 0 || statement.hasRepair) {
		return { kind: 'message', message: 'This statement has errors. A statement with errors has a CST and no AST.' };
	}
	if (!astModule) return { kind: 'message', message: 'The AST builder is not part of this build of the library.' };
	try {
		return { kind: 'tree', tree: astModule.buildAst(source, statement) };
	} catch (error) {
		if (!(error instanceof Error)) throw error;
		const isNotImplemented =
			(astModule.AstNotImplementedError && error instanceof astModule.AstNotImplementedError) ||
			error.name === 'AstNotImplementedError';
		const isBuildError =
			(astModule.AstBuildError && error instanceof astModule.AstBuildError) || error.name === 'AstBuildError';
		if (isNotImplemented) return { kind: 'message', message: `The AST does not cover this statement kind yet. ${error.message}` };
		if (isBuildError) return { kind: 'message', message: `The AST could not be built. ${error.message}` };
		throw error;
	}
}
