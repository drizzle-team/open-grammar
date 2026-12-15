/**
 * The types of the three completion modes.
 * Each mode is a separate function, and a higher mode calls the lower one.
 */

/** What kind of name the grammar accepts at the cursor. */
export type NamePosition =
	| 'relation'
	| 'column'
	| 'function'
	| 'type'
	| 'schema'
	| 'name';

export interface TextRange {
	readonly start: number;
	readonly end: number;
}

/** Mode "syntax": what the grammar accepts at the cursor. It needs no knowledge of the statement around the cursor. */
export interface SyntaxCompletion {
	/** The word that the cursor touches. A completion replaces this range. It is empty when the cursor touches no word. */
	readonly replace: TextRange;
	/** The text of the replace range before the cursor, as written. */
	readonly prefix: string;
	/** The names before the cursor that qualify the word, for example ["public", "users"] for `public.users.|`. */
	readonly qualifier: readonly string[];
	/** The keywords that the grammar accepts here, in upper case. A lookahead token of the filter is given as its keyword. */
	readonly keywords: readonly string[];
	/** The kinds of name that the grammar accepts here. */
	readonly positions: readonly NamePosition[];
}

export type ScopeRelationKind = 'table' | 'cte' | 'subquery' | 'function';

/** One relation that is visible at the cursor. */
export interface ScopeRelation {
	readonly kind: ScopeRelationKind;
	/** The name in the query text: the relation name for a table, the CTE name for a CTE. Absent for a subquery or a function call. */
	readonly name?: string;
	readonly schema?: string;
	/** The alias, if the query gives one. A column is qualified with the alias, or with the name if there is no alias. */
	readonly alias?: string;
	/** The column names that the query text itself fixes: a column alias list, or the output names of a CTE or a subquery. */
	readonly columns?: readonly string[];
}

/** Mode "scope": mode "syntax" plus the names that the statement text makes visible at the cursor. */
export interface ScopeCompletion extends SyntaxCompletion {
	/** The relations of the FROM clauses of the query at the cursor and of its enclosing queries, innermost first. */
	readonly relations: readonly ScopeRelation[];
	/** The names of the CTEs that are visible at the cursor. */
	readonly commonTableExpressions: readonly ScopeRelation[];
}

export interface SchemaColumn {
	readonly name: string;
	readonly type?: string;
}

export interface SchemaRelation {
	readonly name: string;
	readonly kind: 'table' | 'view' | 'materialized view' | 'foreign table' | 'sequence';
	readonly columns: readonly SchemaColumn[];
}

export interface SchemaFunction {
	readonly name: string;
	readonly signature?: string;
}

export interface SchemaNamespace {
	readonly name: string;
	readonly relations: readonly SchemaRelation[];
	readonly functions?: readonly SchemaFunction[];
	readonly types?: readonly string[];
}

/** The input of mode "schema". A consumer reads it from the database catalog. */
export interface SchemaDescription {
	readonly schemas: readonly SchemaNamespace[];
	/** The schemas whose objects need no qualifier. The default is ["public"]. */
	readonly searchPath?: readonly string[];
}

export type SuggestionKind =
	| 'keyword'
	| 'schema'
	| 'relation'
	| 'column'
	| 'function'
	| 'type'
	| 'alias'
	| 'cte';

export interface Suggestion {
	readonly kind: SuggestionKind;
	/** The text to show. */
	readonly label: string;
	/** The text to insert, when it differs from the label, for example a quoted identifier. */
	readonly insertText?: string;
	/** Extra text to show, for example the type of a column or the relation of a column. */
	readonly detail?: string;
}

export interface SuggestionList {
	readonly replace: TextRange;
	/** Sorted with the best match first. Filtered by the prefix. */
	readonly suggestions: readonly Suggestion[];
}

export type CompletionMode = 'syntax' | 'scope' | 'schema';
