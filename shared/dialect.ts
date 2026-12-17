import type { Dialect, RecoveryCosts } from './parser/dialect.ts';
import type { CstNode, CstToken, LexToken, ParsedStatement } from './parser/types.ts';
import type { Statement } from './ast/dialects.ts';
import type { CompletionRules } from './completion/engine.ts';
import type { JoinSides, LocalName, ScopeRelation, SelectAlias, SessionNameKind, UsingJoin } from './completion/types.ts';
import type { HighlightRules } from './highlight.ts';
import type { ProblemRules } from './name-problems.ts';
import type { SummaryWords } from './summary.ts';
import type { NameRules } from './utils/names.ts';

/** The relations and CTEs that the statement makes visible at one token. */
export interface Scope {
	readonly relations: ScopeRelation[];
	readonly commonTableExpressions: ScopeRelation[];
	readonly selectAliases: SelectAlias[];
	readonly usingJoins: UsingJoin[];
	readonly joinSides?: JoinSides;
	readonly usingSides?: JoinSides;
	readonly hiddenRelations?: ScopeRelation[];
	readonly localNames?: readonly LocalName[];
}

/** A change of a definition that a statement CST shows, in the order of the statement. */
export type StatementChange =
	| { readonly kind: 'addColumn'; readonly relation: ScopeRelation; readonly name: string; readonly type?: string }
	| { readonly kind: 'dropColumn'; readonly relation: ScopeRelation; readonly name: string }
	| { readonly kind: 'renameColumn'; readonly relation: ScopeRelation; readonly name: string; readonly newName: string }
	| { readonly kind: 'setColumnType'; readonly relation: ScopeRelation; readonly name: string; readonly type: string }
	| { readonly kind: 'renameRelation'; readonly relation: ScopeRelation; readonly newName: string }
	| { readonly kind: 'dropRelation'; readonly relation: ScopeRelation }
	/** A view, with the names of its columns and the relations whose columns a star in its query stands for. */
	| { readonly kind: 'defineView'; readonly relation: ScopeRelation; readonly columns: readonly string[]; readonly starRelations: readonly ScopeRelation[] }
	| { readonly kind: 'defineSchema'; readonly name: string }
	/** A routine, with its schema when the name has one. A procedure is no function of an expression. */
	| { readonly kind: 'defineFunction'; readonly name: string; readonly schema?: string; readonly isProcedure?: boolean }
	/** A name of the session that the statement defines, or removes. */
	| { readonly kind: 'addSessionName'; readonly category: SessionNameKind; readonly name: string }
	| { readonly kind: 'removeSessionName'; readonly category: SessionNameKind; readonly name: string };

/** What a statement CST shows about the database, for a statement that has no AST. */
export interface StatementNames {
	/** The real tables that the statement names. CTEs, subqueries and functions are not in the list. */
	readonly relations: readonly ScopeRelation[];
	/** The columns that the statement ties to one of its relations. */
	readonly columns: readonly { readonly relation: ScopeRelation; readonly name: string }[];
	/** The table and its columns, for CREATE TABLE. */
	readonly created?: { readonly relation: ScopeRelation; readonly columns: readonly { readonly name: string; readonly type?: string }[] };
	/** The changes of definitions that the CST shows, such as RENAME TABLE, for a dialect that reads them from a statement without an AST. */
	readonly changes?: readonly StatementChange[];
}

/**
 * A dialect with all that the document, the completion, the highlighting and the name problems need beyond the parse.
 * `S` is the statement type of the dialect, which its AST builder gives.
 */
export interface DocumentDialect<S extends Statement = Statement> extends Dialect {
	readonly recovery: RecoveryCosts;
	/** All keywords of the grammar: the SQL word and the token kind. */
	readonly keywords: readonly { readonly name: string; readonly token: string }[];
	/** The value of an identifier or a string token, without quotes and escapes. */
	tokenValue(source: string, token: LexToken): string;
	/** The AST of a statement without errors. Throws for a statement kind without an AST builder. */
	buildAst(source: string, statement: ParsedStatement): S;
	/** True when a name must be quoted to be read back as the same name. */
	needsQuotes(name: string): boolean;
	/** The relations, CTEs and aliases that the statement makes visible at the placeholder token. */
	scopeAt(source: string, root: CstNode, placeholder: CstToken): Scope;
	/** The names that the CST of a statement without an AST shows. */
	readStatementNames(source: string, root: CstNode): StatementNames;
	readonly completion: CompletionRules;
	readonly highlight: HighlightRules;
	readonly summary: SummaryWords;
	readonly names: NameRules;
	readonly problems: ProblemRules;
}

/** The part of a document dialect that the name problems read. */
export type NameDialect = Pick<DocumentDialect, 'names' | 'problems' | 'needsQuotes'>;
