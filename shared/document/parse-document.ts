import type { ParseRunner } from '../parser/dialect-parser.ts';
import type { ParsedStatement, ParseError, ParseResult } from '../parser/types.ts';

/** A SQL text with its statements, its errors and the AST of each statement of the type `S`. */
export interface ParseDocument<S> {
	readonly source: string;
	/** Replace the text. The whole text is parsed again. */
	update(source: string): void;
	readonly statements: readonly ParsedStatement[];
	/** All lexical, syntax and check errors of all statements, in input order. */
	readonly errors: readonly ParseError[];
	/** The AST of a statement. Throws AstBuildError for a statement with errors. The result is cached. */
	ast(statement: ParsedStatement | number): S;
}

class ParseDocumentInstance<S> implements ParseDocument<S> {
	readonly #parser: ParseRunner;
	readonly #buildAst: (source: string, statement: ParsedStatement) => S;
	#result: ParseResult;
	#asts: (S | undefined)[] = [];

	constructor(parser: ParseRunner, buildAst: (source: string, statement: ParsedStatement) => S, source: string) {
		this.#parser = parser;
		this.#buildAst = buildAst;
		this.#result = parser.parse(source);
	}

	get source(): string {
		return this.#result.source;
	}

	get statements(): readonly ParsedStatement[] {
		return this.#result.statements;
	}

	get errors(): readonly ParseError[] {
		return this.#result.errors;
	}

	update(source: string): void {
		if (source === this.#result.source) return;
		this.#result = this.#parser.parse(source);
		this.#asts = [];
	}

	ast(statement: ParsedStatement | number): S {
		const index = typeof statement === 'number' ? statement : statement.index;
		const current = this.#result.statements[index];
		if (current === undefined || (typeof statement !== 'number' && current !== statement)) {
			throw new RangeError(
				'The statement is not part of the current text. Take the statement from `statements` after the last update.',
			);
		}
		return (this.#asts[index] ??= this.#buildAst(this.#result.source, current));
	}
}

/** Creates a document that parses the whole text on each update and builds the AST of a statement on request. */
export function createParseDocument<S>(
	parser: ParseRunner,
	buildAst: (source: string, statement: ParsedStatement) => S,
	source: string,
): ParseDocument<S> {
	return new ParseDocumentInstance(parser, buildAst, source);
}
