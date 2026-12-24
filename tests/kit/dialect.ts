import type { SqlDocument } from '../../shared/document/sql-document.ts';
import type { NodeTable } from '../../shared/ast/node-table.ts';
import type { FormatOptions } from '../../shared/format/format.ts';
import type { Tables } from '../../shared/parser/tables.ts';
import type { CstNode, CstToken, LexResult, ParsedStatement, ParseResult } from '../../shared/parser/types.ts';

/** A text of the corpus of a dialect, with the options that the dialect reads it with, such as the sql_mode of MySQL. */
export interface KitText<Options> {
	readonly sql: string;
	readonly options: Options;
	/** True when the database accepts the text. */
	readonly isAccepted: boolean;
}

/** A token of a statement that the AST must hold as a value, with the nodes above it from the statement node down. */
export interface SourceToken {
	readonly token: CstToken;
	/** The text of the token in the source. */
	readonly text: string;
	/** The value of the token as `tokenValue` of the dialect decodes it, or its text. */
	readonly value: string;
	/** The kind of the token before it in the statement, without the opening parentheses between them, or ''. */
	readonly previousKind: string;
	readonly ancestors: readonly CstNode[];
}

/**
 * A known normalization: under the given conditions, the AST holds the value of a token in another form. `alternatives` gives
 * the forms to look for in the AST, and an empty list means that the AST holds the word as a field or a boolean.
 * Every row says why the builder changes the value.
 */
export interface Normalization {
	readonly name: string;
	readonly reason: string;
	readonly applies: (token: SourceToken, source: string) => boolean;
	readonly alternatives: (token: SourceToken, source: string) => string[];
}

/** The keywords that add nothing to the AST, by the rule that holds them. Each row gives the reason why the statement without the keyword has the same AST. */
export type KeywordsWithoutEffect = Readonly<Record<string, { readonly keywords: readonly string[]; readonly reason: string }>>;

/** What the AST audit and the coverage of the productions need to know about the grammar and the builders of a dialect. */
export interface AstAuditRules {
	/** The node under which the audit reads the tokens of a statement, or null for an empty statement. */
	statementNode(statement: ParsedStatement): CstNode | null;
	/** The statement kind as the builders key it. */
	statementKind(statement: ParsedStatement): string;
	hasBuilder(kind: string): boolean;
	/** All statement kinds of the grammar, when the dialect can list them, for the report of the kinds. */
	grammarStatementKinds?(): string[];
	/** True for a token that the AST must hold as a value. */
	isValueToken(token: CstToken, ancestors: readonly CstNode[]): boolean;
	/** The decoded value of a token, when it differs from its text. */
	tokenValue?(source: string, token: CstToken): string;
	/** The operator tokens that the AST holds as an operator name. An operator that a normalization explains as a field takes no value of the AST. */
	readonly operatorKinds?: ReadonlySet<string>;
	readonly normalizations: readonly Normalization[];
	readonly keywordsWithoutEffect: KeywordsWithoutEffect;
	/** The rule whose row of `keywordsWithoutEffect` explains a keyword with these nodes above it, or null for a keyword that the audit does not check. */
	keywordRule(ancestors: readonly CstNode[]): string | null;
	/** True for a production whose rule has a builder for a statement kind. The coverage starts from these productions. */
	isStartProduction(production: number): boolean;
	/** False for a production that the coverage does not list, such as one of a rule of one token in each production. */
	isListedProduction?(production: number): boolean;
}

/** The part of a document that the checks of the AST and of the summary read. */
export type AstDocument = Pick<SqlDocument, 'statements' | 'errors' | 'ast' | 'summary'>;

/**
 * What a dialect gives the checks of the AST, of the summary and of the conformance. A dialect without a formatter and
 * an editor gives this part only. `Options` are the options of a reading, such as the sql_mode of MySQL. A dialect
 * without options uses `{}`.
 */
export interface AstKit<Options extends object = Record<never, never>> {
	readonly name: string;
	/** The texts of the corpus. The checks skip a text that the parser rejects. */
	corpus(): readonly KitText<Options>[];
	parse(sql: string, options: Options): ParseResult;
	tokenize(sql: string, options: Options): LexResult;
	createDocument(sql: string, options: Options): AstDocument;
	buildAst(sql: string, statement: ParsedStatement, options: Options): unknown;
	/** True for the error of a builder that the dialect does not have yet. */
	isNotImplemented(error: unknown): boolean;
	readonly tables: Tables;
	readonly nodeTable: NodeTable;
	readonly audit: AstAuditRules;
	/** The statements of the corpus whose AST has a wrong shape, each with the reason. The check of the corpus skips their shape. */
	readonly shapeDifferences?: Readonly<Record<string, string>>;
	/** The statements of tests/shared/constructs.test.ts whose shared nodes differ from those of Postgres, each with the reason. */
	readonly sharedNodeDifferences?: Readonly<Record<string, string>>;
	/** The statements of tests/shared/constructs.test.ts whose format differs from the layout of Postgres, each with the reason. */
	readonly formatDifferences?: Readonly<Record<string, string>>;
}

/** What a dialect gives the test kit. The checks of the kit take it and know no dialect. */
export interface DialectKit<Options extends object = Record<never, never>> extends AstKit<Options> {
	createDocument(sql: string, options: Options): SqlDocument;
	format(sql: string, options: Options & FormatOptions): string;
	/** The format that calls `onKept` when it keeps the text of a statement because the result would change its tokens. */
	formatText(sql: string, options: Options & FormatOptions, onKept: (text: string) => void): string;
}

/** The texts of the corpus that the database accepts and the parser accepts too. */
export function acceptedTexts<Options extends object>(kit: Pick<DialectKit<Options>, 'corpus' | 'parse'>): KitText<Options>[] {
	return kit.corpus().filter((text) => text.isAccepted && kit.parse(text.sql, text.options).errors.length === 0);
}
