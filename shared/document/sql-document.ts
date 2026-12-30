import type { Statement } from '../ast/dialects.ts';
import { AstBuildError } from '../ast/errors.ts';
import type { TextRange } from '../ast/node.ts';
import {
	type ArrangeSuggestions,
	buildSuggestions,
	type KeywordCase,
	keywordCaseAt,
	SchemaIndex,
	type ScopeCompletion,
	scopeOf,
	type SuggestionContext,
	type SuggestionList,
	type SyntaxCompletion,
	SyntaxEngine,
	syntaxOf,
	type TokenizedText,
	wordRangeAt,
} from '../completion/index.ts';
import { highlightStatement, type HighlightToken, highlightTrailing } from '../highlight.ts';
import {
	type DocumentKnowledge,
	foldKnowledge,
	isPlaceholderIn,
	isPlaceholderPlaced,
	type Operation,
	placeholderText,
	readAstOperations,
	readStatement,
} from '../knowledge/index.ts';
import type { SchemaDescription } from '../names/index.ts';
import { DialectParser, type SplitText, trailingTrivia } from '../parser/parse.ts';
import type { Grammar } from '../parser/parser.ts';
import type { CstElement, ParsedStatement, ParseError, Trivia } from '../parser/types.ts';
import {
	definitionKeyOf,
	findStatementProblems,
	type NameProblem,
	ProblemContext,
	type StatementDefinitions,
	type StatementProblem,
} from '../problems/name-problems.ts';
import { type StatementSummary, summarize } from '../summary.ts';
import type { DocumentDialect } from './document-dialect.ts';

export interface DocumentOptions {
	/** The description of the database for the completion. */
	readonly schema?: SchemaDescription;
	/** The case of the keyword suggestions, see `KeywordCase`. The default is `upper`. */
	readonly keywordCase?: KeywordCase;
	/** A function that removes, reorders, changes or adds suggestions. See `ArrangeSuggestions`. */
	readonly arrangeSuggestions?: ArrangeSuggestions;
}

/**
 * One SQL text with all results about it. An editor creates it one time, calls `update` when the text changes,
 * and asks it for statements, errors, highlighting, trees and suggestions. All offsets are absolute.
 * The objects that it returns stay valid until the next `update`, which can change their offsets.
 * `S` is the statement type of the dialect.
 */
export interface SqlDocument<S extends Statement = Statement> {
	/** The current text. */
	readonly source: string;
	/** Replace the text. The work of every statement whose text did not change is reused. */
	update(source: string): void;
	/** Set or replace the schema description. Pass undefined to remove it. */
	setSchema(schema: SchemaDescription | undefined): void;
	readonly schema: SchemaDescription | undefined;
	/** Set the case of the keyword suggestions. */
	setKeywordCase(keywordCase: KeywordCase): void;
	readonly keywordCase: KeywordCase;
	/** Set or replace the function that arranges the suggestions. Pass undefined to remove it. */
	setArrangeSuggestions(arrangeSuggestions: ArrangeSuggestions | undefined): void;
	readonly arrangeSuggestions: ArrangeSuggestions | undefined;

	readonly statements: readonly ParsedStatement[];
	/** All lexical, syntax and check errors of all statements, in input order. */
	readonly errors: readonly ParseError[];
	/**
	 * The names that the database rejects: unknown and ambiguous columns and relations, in input order. They are never in `errors`.
	 * Only what the schema description and the text prove is a problem. A statement with errors gives none.
	 */
	nameProblems(): readonly NameProblem[];
	/** Trivia after the last token of the text. */
	readonly trailing: readonly Trivia[];
	/** What all statements of the text show about the database. */
	readonly knowledge: DocumentKnowledge;
	/** What all statements of the text show about the database, without the word at the offset. The completion uses this. */
	knowledgeAt(offset: number): DocumentKnowledge;

	/** The tokens and the trivia of the text in input order, with a class for each. */
	highlight(): readonly HighlightToken[];
	/** The statement that holds the offset, or the nearest one before it. Undefined before the first statement. */
	statementAt(offset: number): ParsedStatement | undefined;
	/** The AST of a statement. Throws AstBuildError for a statement with errors. The result is cached. */
	ast(statement: ParsedStatement | number): S;
	/** The command of a statement, what it writes, and whether it gives rows. */
	summary(statement: ParsedStatement | number): StatementSummary;
	/** The kinds of the source tokens that the grammar accepts at the offset. For a syntax error, pass the start of the error. */
	expectedAt(offset: number): string[];
	/**
	 * The suggestion list at the offset, from the grammar, the statement, the text and the schema description.
	 * The function `arrangeSuggestions`, if it is set, gets the finished list last, and its result is the list.
	 */
	suggest(offset: number): SuggestionList;
	/** The keywords and the kinds of name that the grammar accepts at the offset. */
	syntaxAt(offset: number): SyntaxCompletion;
	/** The grammar result plus the relations and CTEs that the statement makes visible at the offset. */
	scopeAt(offset: number): ScopeCompletion;
}

/**
 * What an editor needs of a dialect: its documents, and the quotes and the search path of its names. Each dialect entry point
 * exports one, for example `sqliteEditorDialect`.
 */
export interface EditorDialect {
	createDocument(source: string, options?: DocumentOptions): SqlDocument;
	/** The characters that open a quoted name, each with the character that closes it. */
	readonly nameQuotes: Readonly<Record<string, string>>;
	/** The text that starts a line comment, which toggling a comment puts before a line. */
	readonly lineComment: string;
	/** The schemas that an unqualified name searches when the description gives no search path. */
	defaultSearchPath(schemaNames: readonly string[]): readonly string[];
	/** The hint of a name problem of an unknown relation with a close name, or undefined when the dialect gives none. */
	relationHint(name: string): string | undefined;
}

/**
 * The results of one statement. The key is the text from the end of the previous terminator to the end of this terminator,
 * or to the end of the text for a last statement without one. The parse of a statement depends only on its key,
 * so a statement with the same key in a new text gets the same results, moved by the difference of the two bases.
 */
interface StatementRecord<S extends Statement> {
	/** The offset where the key starts. */
	base: number;
	readonly keyLength: number;
	statement: ParsedStatement;
	/** The range of the statement tokens relative to `base`, or -1 for a statement without tokens. */
	readonly textStart: number;
	readonly textEnd: number;
	/** The facts for the knowledge. They hold no offsets. */
	operations?: readonly Operation[];
	/** True when the facts come from the AST. The CST of a statement without an AST shows less than the statement defines. */
	isReadFromAst?: boolean;
	ast?: S;
	/** The base for which the offsets of `ast` are correct. The AST moves on its next use. */
	astBase: number;
	highlight?: HighlightToken[];
	highlightBase: number;
	/** The part of the facts that the name problems of other statements depend on. */
	definitionKey?: string;
	/** The name problems with offsets relative to `base`, for the problem context of `problemsVersion`. */
	problems?: readonly StatementProblem[];
	problemsVersion: number;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Adds `delta` to every offset of a CST element in place. */
function shiftElement(root: CstElement, delta: number): void {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as Mutable<CstElement>;
		element.start += delta;
		element.end += delta;
		if (element.type === 'token') {
			for (const trivia of element.leading as Mutable<Trivia>[]) {
				trivia.start += delta;
				trivia.end += delta;
			}
		} else {
			for (const child of element.children) pending.push(child);
		}
	}
}

/** Adds `delta` to the offsets of every AST node in place. The link to the CST is not enumerable, so the walk skips it. */
function shiftAst(root: unknown, delta: number): void {
	const pending: unknown[] = [root];
	while (pending.length > 0) {
		const value = pending.pop();
		if (typeof value !== 'object' || value === null) continue;
		if (Array.isArray(value)) {
			for (const item of value) pending.push(item);
			continue;
		}
		const node = value as Record<string, unknown>;
		if (typeof node.start === 'number' && typeof node.end === 'number') {
			node.start += delta;
			node.end += delta;
		}
		for (const key in node) pending.push(node[key]);
	}
}

/**
 * A record can outlive the text that it was read from, and a slice of a string can keep the whole string in memory.
 * The concatenation and the slice give a new string that holds only its own characters, in the engines that share slices.
 */
function copyString(text: string): string {
	return text.length < 13 ? text : ` ${text}`.slice(1);
}

/** Replaces each string in the plain data of a record by a copy, in place. The link of an AST node to the CST is not enumerable, so the walk skips it. */
function detachStrings(root: unknown): void {
	const pending: unknown[] = [root];
	while (pending.length > 0) {
		const value = pending.pop();
		if (typeof value !== 'object' || value === null) continue;
		const container = value as Record<string, unknown>;
		for (const key in container) {
			const field = container[key];
			if (typeof field === 'string') container[key] = copyString(field);
			else if (typeof field === 'object' && field !== null) pending.push(field);
		}
	}
}

function shiftError(error: ParseError, delta: number, statement: number): ParseError {
	return { ...error, start: error.start + delta, end: error.end + delta, statement };
}

class DocumentInstance<S extends Statement> implements SqlDocument<S> {
	readonly #dialect: DocumentDialect<S>;
	readonly #parser: DialectParser;
	readonly #engine: SyntaxEngine;
	#source = '';
	#text: TokenizedText = { tokens: [], ranges: [] };
	#records: StatementRecord<S>[] = [];
	#statements: readonly ParsedStatement[] = [];
	#errors: readonly ParseError[] = [];
	#trailing: readonly Trivia[] = [];
	#schema: SchemaDescription | undefined;
	#schemaIndex: SchemaIndex | undefined;
	#keywordCase: KeywordCase;
	#arrangeSuggestions: ArrangeSuggestions | undefined;
	#knowledge: DocumentKnowledge | undefined;
	#cursorKnowledge:
		| { readonly index: number; readonly text: string; readonly knowledge: DocumentKnowledge }
		| undefined;
	#highlight: readonly HighlightToken[] | undefined;
	#problemContext: {
		readonly schema: SchemaDescription | undefined;
		readonly key: string;
		readonly context: ProblemContext;
		readonly version: number;
	} | undefined;
	#problemContextCount = 0;
	#nameProblems: readonly NameProblem[] | undefined;

	constructor(dialect: DocumentDialect<S>, grammar: Grammar, source: string, options: DocumentOptions) {
		this.#dialect = dialect;
		this.#parser = new DialectParser(dialect, grammar);
		this.#engine = new SyntaxEngine(dialect, grammar);
		this.#schema = options.schema;
		this.#keywordCase = options.keywordCase ?? 'upper';
		this.#arrangeSuggestions = options.arrangeSuggestions;
		this.#load(source);
	}

	get source(): string {
		return this.#source;
	}

	get schema(): SchemaDescription | undefined {
		return this.#schema;
	}

	get statements(): readonly ParsedStatement[] {
		return this.#statements;
	}

	get errors(): readonly ParseError[] {
		return this.#errors;
	}

	get trailing(): readonly Trivia[] {
		return this.#trailing;
	}

	get keywordCase(): KeywordCase {
		return this.#keywordCase;
	}

	setKeywordCase(keywordCase: KeywordCase): void {
		this.#keywordCase = keywordCase;
	}

	get arrangeSuggestions(): ArrangeSuggestions | undefined {
		return this.#arrangeSuggestions;
	}

	setArrangeSuggestions(arrangeSuggestions: ArrangeSuggestions | undefined): void {
		this.#arrangeSuggestions = arrangeSuggestions;
	}

	update(source: string): void {
		if (source !== this.#source) this.#load(source);
	}

	setSchema(schema: SchemaDescription | undefined): void {
		this.#schema = schema;
		this.#schemaIndex = undefined;
		this.#nameProblems = undefined;
	}

	#load(source: string): void {
		const lexed = this.#dialect.tokenize(source);
		const tokens = lexed.tokens;
		const ranges = this.#dialect.splitStatements(tokens, source);
		const input: SplitText = { tokens, lexicalErrors: lexed.errors, ranges };
		// The keys come from the previous text when they are needed, so that no record keeps a slice of an old text alive.
		const previousSource = this.#source;
		const previous = new Map<string, StatementRecord<S>[]>();
		for (const record of this.#records) {
			const key = previousSource.slice(record.base, record.base + record.keyLength);
			const list = previous.get(key);
			if (list === undefined) previous.set(key, [record]);
			else list.push(record);
		}
		const records: StatementRecord<S>[] = [];
		const statements: ParsedStatement[] = [];
		const errors: ParseError[] = [];
		let lexicalIndex = 0;
		for (let index = 0; index < ranges.length; index++) {
			const range = ranges[index];
			// A statement can end without a terminator before the next one, as an INSERT with inline data of ClickHouse.
			const previousEnd = index === 0 ? 0 : (ranges[index - 1].terminator ?? ranges[index - 1].end - 1) + 1;
			const base = index === 0 ? 0 : tokens[previousEnd - 1].end;
			const keyEnd = range.terminator !== undefined
				? tokens[range.terminator].end
				: index < ranges.length - 1
				? tokens[range.end - 1].end
				: source.length;
			let record = previous.get(source.slice(base, keyEnd))?.shift();
			if (record === undefined) {
				while (lexicalIndex < lexed.errors.length && lexed.errors[lexicalIndex].start < base) lexicalIndex++;
				const cursor = previousEnd;
				const statement = this.#parser.parseStatement(source, input, index, cursor, lexicalIndex).statement;
				detachStrings(statement.errors);
				const hasText = range.end > range.start;
				record = {
					base,
					keyLength: keyEnd - base,
					statement,
					textStart: hasText ? tokens[range.start].start - base : -1,
					textEnd: hasText ? tokens[range.end - 1].end - base : -1,
					astBase: base,
					highlightBase: base,
					problemsVersion: -1,
				};
			} else {
				const delta = base - record.base;
				const old = record.statement;
				if (delta !== 0) {
					shiftElement(old.cst, delta);
					if (old.terminator !== undefined) shiftElement(old.terminator, delta);
					record.base = base;
				}
				if (delta !== 0 || old.index !== index) {
					record.statement = {
						...old,
						index,
						start: old.start + delta,
						end: old.end + delta,
						errors: old.errors.map((error) => shiftError(error, delta, index)),
					};
				}
			}
			records.push(record);
			statements.push(record.statement);
			for (const error of record.statement.errors) errors.push(error);
		}
		const last = ranges[ranges.length - 1];
		const cursor = last === undefined ? 0 : last.terminator !== undefined ? last.terminator + 1 : last.end;
		this.#source = source;
		this.#text = { tokens, ranges };
		this.#records = records;
		this.#statements = statements;
		this.#errors = errors;
		this.#trailing = trailingTrivia(tokens, cursor);
		this.#knowledge = undefined;
		this.#cursorKnowledge = undefined;
		this.#highlight = undefined;
		this.#nameProblems = undefined;
	}

	#recordOf(statement: ParsedStatement | number): StatementRecord<S> {
		const index = typeof statement === 'number' ? statement : statement.index;
		const record = this.#records[index];
		if (record === undefined || (typeof statement !== 'number' && record.statement !== statement)) {
			throw new RangeError(
				'The statement is not part of the current text. Take the statement from `statements` after the last update.',
			);
		}
		return record;
	}

	ast(statement: ParsedStatement | number): S {
		const record = this.#recordOf(statement);
		if (record.ast === undefined) {
			const ast = this.#dialect.buildAst(this.#source, record.statement);
			detachStrings(ast);
			record.ast = ast;
			record.astBase = record.base;
		} else if (record.astBase !== record.base) {
			shiftAst(record.ast, record.base - record.astBase);
			record.astBase = record.base;
		}
		return record.ast;
	}

	summary(statement: ParsedStatement | number): StatementSummary {
		const parsed = this.#recordOf(statement).statement;
		return summarize(this.#dialect.summary, this.#source, parsed, this.#astOrUndefined(parsed));
	}

	/** The AST, or undefined for a statement with errors and for one that the AST cannot hold. */
	#astOrUndefined(statement: ParsedStatement): S | undefined {
		if (statement.errors.length > 0 || statement.hasRepair) return undefined;
		try {
			return this.ast(statement);
		} catch (error) {
			if (error instanceof AstBuildError) return undefined;
			throw error;
		}
	}

	statementAt(offset: number): ParsedStatement | undefined {
		const statements = this.#statements;
		let low = 0;
		let high = statements.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if (statements[middle].start <= offset) low = middle + 1;
			else high = middle;
		}
		return statements[low - 1];
	}

	highlight(): readonly HighlightToken[] {
		if (this.#highlight !== undefined) return this.#highlight;
		const output: HighlightToken[] = [];
		for (const record of this.#records) {
			if (record.highlight === undefined) {
				record.highlight = [];
				highlightStatement(this.#dialect.highlight, this.#source, record.statement, record.highlight);
				record.highlightBase = record.base;
			} else if (record.highlightBase !== record.base) {
				const delta = record.base - record.highlightBase;
				for (const token of record.highlight as Mutable<HighlightToken>[]) {
					token.start += delta;
					token.end += delta;
				}
				record.highlightBase = record.base;
			}
			for (const token of record.highlight) output.push(token);
		}
		highlightTrailing(this.#trailing, output);
		this.#highlight = output;
		return output;
	}

	#operationsOf(record: StatementRecord<S>): readonly Operation[] {
		if (record.operations !== undefined) return record.operations;
		const statement = record.statement;
		// A statement without errors parses to the same tree alone, so its own AST gives the same facts as a parse of its text.
		if (statement.errors.length === 0 && !statement.hasRepair) {
			try {
				const operations = readAstOperations(this.#dialect, this.#source, this.ast(statement));
				detachStrings(operations);
				record.operations = operations;
				record.isReadFromAst = true;
				return operations;
			} catch {
				// The parse of the text alone reads the CST instead.
			}
		}
		const operations = readStatement(
			this.#dialect,
			this.#parser,
			this.#source.slice(record.base + record.textStart, record.base + record.textEnd),
		);
		detachStrings(operations);
		record.operations = operations;
		return operations;
	}

	get knowledge(): DocumentKnowledge {
		this.#knowledge ??= foldKnowledge(
			this.#records.filter((record) => record.textStart >= 0).map((record) => this.#operationsOf(record)),
			this.#dialect.names.nameKey,
		);
		return this.#knowledge;
	}

	#definitionsOf(record: StatementRecord<S>): StatementDefinitions {
		const statement = record.statement;
		return {
			operations: this.#operationsOf(record),
			isReliable: statement.errors.length === 0 && !statement.hasRepair && record.isReadFromAst === true,
			text: this.#source.slice(record.base + record.textStart, record.base + record.textEnd),
		};
	}

	nameProblems(): readonly NameProblem[] {
		if (this.#nameProblems !== undefined) return this.#nameProblems;
		const records = this.#records.filter((record) => record.textStart >= 0);
		for (const record of records) {
			record.definitionKey ??= definitionKeyOf(this.#dialect.problems, this.#definitionsOf(record));
		}
		const key = records.map((record) => record.definitionKey).join('\u0001');
		let current = this.#problemContext;
		if (current === undefined || current.schema !== this.#schema || current.key !== key) {
			current = {
				schema: this.#schema,
				key,
				context: new ProblemContext(this.#dialect, this.#schema, records.map((record) => this.#definitionsOf(record))),
				version: ++this.#problemContextCount,
			};
			this.#problemContext = current;
		}
		const output: NameProblem[] = [];
		for (const record of records) {
			if (record.problemsVersion !== current.version) {
				record.problems = this.#findProblems(record, current.context);
				record.problemsVersion = current.version;
			}
			const base = record.base;
			const index = record.statement.index;
			for (const problem of record.problems ?? []) {
				output.push({
					...problem,
					start: problem.start + base,
					end: problem.end + base,
					statement: index,
					replacements: problem.replacements.map((replacement) => ({
						...replacement,
						start: replacement.start + base,
						end: replacement.end + base,
					})),
				});
			}
		}
		this.#nameProblems = output;
		return output;
	}

	/** The problems of one statement, relative to its base. */
	#findProblems(record: StatementRecord<S>, context: ProblemContext): readonly StatementProblem[] {
		const statement = record.statement;
		if (statement.errors.length > 0 || statement.hasRepair) return [];
		let ast: Statement;
		try {
			ast = this.ast(statement);
		} catch {
			return [];
		}
		const base = record.base;
		return findStatementProblems(ast, context).map((problem) => ({
			...problem,
			start: problem.start - base,
			end: problem.end - base,
			replacements: problem.replacements.map((replacement) => ({
				...replacement,
				start: replacement.start - base,
				end: replacement.end - base,
			})),
		}));
	}

	/** The knowledge with the placeholder in place of the word at the cursor, so that the word does not suggest itself. */
	#knowledgeWithout(ignore: TextRange): DocumentKnowledge {
		const source = this.#source;
		if (!isPlaceholderPlaced(source, ignore)) return this.knowledge;
		const records = this.#records;
		const index = records.findIndex((record) =>
			record.textStart >= 0 && isPlaceholderIn(ignore, record.base + record.textStart, record.base + record.textEnd)
		);
		if (index < 0) return this.knowledge;
		const record = records[index];
		const start = record.base + record.textStart;
		const text = placeholderText(source.slice(start, record.base + record.textEnd), start, ignore);
		const cached = this.#cursorKnowledge;
		if (cached !== undefined && cached.index === index && cached.text === text) return cached.knowledge;
		const operations = readStatement(this.#dialect, this.#parser, text);
		const knowledge = foldKnowledge(
			records.filter((other) => other.textStart >= 0).map((
				other,
			) => (other === record ? operations : this.#operationsOf(other))),
			this.#dialect.names.nameKey,
		);
		this.#cursorKnowledge = { index, text, knowledge };
		return knowledge;
	}

	knowledgeAt(offset: number): DocumentKnowledge {
		return this.#knowledgeWithout(
			wordRangeAt(
				this.#source,
				this.#text.tokens,
				offset,
				this.#dialect.completion.nameQuotes,
				this.#dialect.completion.wordTokenKinds,
			),
		);
	}

	expectedAt(offset: number): string[] {
		return this.#engine.expectedAt(this.#source, this.#text, offset);
	}

	syntaxAt(offset: number): SyntaxCompletion {
		return syntaxOf(this.#engine.analyze(this.#source, this.#text, offset));
	}

	scopeAt(offset: number): ScopeCompletion {
		const analysis = this.#engine.analyze(this.#source, this.#text, offset);
		return {
			...syntaxOf(analysis),
			...scopeOf(this.#dialect, this.#parser, this.#source, analysis.replace, analysis.cursor.statement),
		};
	}

	suggest(offset: number): SuggestionList {
		const analysis = this.#engine.analyze(this.#source, this.#text, offset);
		const scope: ScopeCompletion = {
			...syntaxOf(analysis),
			...scopeOf(this.#dialect, this.#parser, this.#source, analysis.replace, analysis.cursor.statement),
		};
		this.#schemaIndex ??= new SchemaIndex(this.#dialect, this.#schema);
		const list = buildSuggestions(
			scope,
			analysis,
			this.#knowledgeWithout(analysis.replace),
			this.#schemaIndex,
			keywordCaseAt(this.#keywordCase, this.#source, this.#text.tokens, scope),
		);
		const arrange = this.#arrangeSuggestions;
		if (arrange === undefined) return list;
		const context: SuggestionContext = {
			prefix: scope.prefix,
			qualifier: scope.qualifier,
			positions: scope.positions,
			relations: scope.relations,
			offset,
		};
		return { ...list, suggestions: arrange(list.suggestions, context) };
	}
}

/** Creates a document for a text of the dialect. `grammar` is the grammar of the tables of the dialect. */
export function createSqlDocument<S extends Statement>(
	dialect: DocumentDialect<S>,
	grammar: Grammar,
	source: string,
	options: DocumentOptions = {},
): SqlDocument<S> {
	return new DocumentInstance(dialect, grammar, source, options);
}
