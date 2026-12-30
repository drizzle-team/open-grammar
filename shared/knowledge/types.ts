import type { Statement } from '../ast/dialects.ts';
import type { NameRules, SchemaRelation, ScopeRelation } from '../names/index.ts';
import type { Dialect } from '../parser/dialect.ts';
import type { CstNode, ParsedStatement } from '../parser/types.ts';

/** A name that a statement creates for the session: a prepared statement, a cursor, a savepoint or a notification channel. */
export type SessionNameKind = 'preparedStatement' | 'cursor' | 'savepoint' | 'channel';

/** A change of a definition that a statement CST shows, in the order of the statement. */
export type StatementChange =
	| { readonly kind: 'addColumn'; readonly relation: ScopeRelation; readonly name: string; readonly type?: string }
	| { readonly kind: 'dropColumn'; readonly relation: ScopeRelation; readonly name: string }
	| { readonly kind: 'renameColumn'; readonly relation: ScopeRelation; readonly name: string; readonly newName: string }
	| { readonly kind: 'setColumnType'; readonly relation: ScopeRelation; readonly name: string; readonly type: string }
	| { readonly kind: 'renameRelation'; readonly relation: ScopeRelation; readonly newName: string }
	| { readonly kind: 'dropRelation'; readonly relation: ScopeRelation }
	/** A view, with the names of its columns and the relations whose columns a star in its query stands for. */
	| {
		readonly kind: 'defineView';
		readonly relation: ScopeRelation;
		readonly columns: readonly string[];
		readonly starRelations: readonly ScopeRelation[];
	}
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
	readonly created?: {
		readonly relation: ScopeRelation;
		readonly columns: readonly { readonly name: string; readonly type?: string }[];
	};
	/** The changes of definitions that the CST shows, such as RENAME TABLE, for a dialect that reads them from a statement without an AST. */
	readonly changes?: readonly StatementChange[];
}

/** The part of a document dialect that the knowledge reads. */
export interface KnowledgeDialect extends Pick<Dialect, 'tokenize' | 'splitStatements'> {
	/** The AST of a statement without errors. Throws for a statement kind without an AST builder. */
	buildAst(source: string, statement: ParsedStatement): Statement;
	/** The names that the CST of a statement without an AST shows. */
	readStatementNames(source: string, root: CstNode): StatementNames;
	readonly names: NameRules;
}

/** `definition`: the text creates or changes the object. `usage`: the text uses the object without a definition. */
export type KnowledgeOrigin = 'definition' | 'usage';

export interface KnownColumn {
	readonly name: string;
	/** The type as the text writes it, when the text defines the column. */
	readonly type?: string;
	readonly origin: KnowledgeOrigin;
}

/** A relation that the text defines or uses. Each name is the identifier as the dialect reads it. */
export interface KnownRelation {
	readonly name: string;
	/** Absent when the text names the relation without a schema. */
	readonly schema?: string;
	/** Absent for a relation that the text only uses. */
	readonly kind?: SchemaRelation['kind'];
	readonly origin: KnowledgeOrigin;
	readonly columns: readonly KnownColumn[];
	/**
	 * True when the text holds all columns of the definition. It is false for a relation that the text only uses,
	 * and for a definition that takes columns from an object that the text does not define, for example LIKE or INHERITS.
	 */
	readonly isComplete: boolean;
}

export interface KnownFunction {
	readonly name: string;
	readonly schema?: string;
	/** A short signature of a definition, for example `(id int) returns text`. */
	readonly signature?: string;
	/** True for a procedure of the text, which CALL runs and an expression cannot call. */
	readonly isProcedure?: boolean;
	readonly origin: KnowledgeOrigin;
}

export interface KnownType {
	readonly name: string;
	readonly schema?: string;
	readonly origin: KnowledgeOrigin;
}

export interface KnownSchema {
	readonly name: string;
	readonly origin: KnowledgeOrigin;
}

/** A name of the session. PREPARE, DECLARE and SAVEPOINT define one, LISTEN and NOTIFY use a channel. */
export interface KnownSessionName {
	readonly name: string;
	readonly origin: KnowledgeOrigin;
}

/** What all statements of a text show about the database and the session, in text order. */
export interface DocumentKnowledge {
	readonly relations: readonly KnownRelation[];
	readonly functions: readonly KnownFunction[];
	readonly types: readonly KnownType[];
	readonly schemas: readonly KnownSchema[];
	readonly preparedStatements: readonly KnownSessionName[];
	readonly cursors: readonly KnownSessionName[];
	readonly savepoints: readonly KnownSessionName[];
	readonly channels: readonly KnownSessionName[];
}
