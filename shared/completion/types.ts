/**
 * The types of the completion. `syntaxAt` of a document reads the grammar at the cursor, `scopeAt` adds the names
 * of the statement at the cursor, and `suggest` merges both with the knowledge of the text and an optional schema description.
 */

import type { TextRange } from '../ast/node.ts';
import type { SessionNameKind } from '../knowledge/index.ts';
import type { JoinSides, LocalName, ScopeRelation, SelectAlias, UsingJoin } from '../names/index.ts';

/** What kind of name the grammar accepts at the cursor. */
export type NamePosition =
	| 'relation'
	| 'column'
	| 'function'
	/** A function or a procedure that the database or the text defines, as after CALL. The built-in functions do not go there. */
	| 'routine'
	| 'type'
	| 'schema'
	| 'name'
	/** A label of a block or a loop of a stored program, after LEAVE and ITERATE. */
	| 'label'
	/** A variable: a local variable or a parameter of a stored program, a user variable or a system variable. */
	| 'variable'
	| SessionNameKind;

/** What the grammar accepts at the cursor. It needs no knowledge of the statement around the cursor. */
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

/** The grammar result plus the names that the statement text makes visible at the cursor. */
export interface ScopeCompletion extends SyntaxCompletion {
	/**
	 * The relations that a name at the cursor can see: the query at the cursor first, then its enclosing queries.
	 * Inside one query, they are in source order. In ON or USING, only the two sides of that join are visible,
	 * and a LATERAL subquery or a function in FROM sees only the items to its left.
	 */
	readonly relations: readonly ScopeRelation[];
	/** The names of the CTEs that are visible at the cursor. */
	readonly commonTableExpressions: readonly ScopeRelation[];
	/**
	 * The aliases of the select list that the word at the cursor can name. A dialect such as Postgres takes them only as a
	 * whole item of ORDER BY or GROUP BY, and then the list is empty everywhere else.
	 */
	readonly selectAliases: readonly SelectAlias[];
	/** The USING joins whose relations are in scope. Each column of `columns` is a single column of the join, so the name alone does not name two of its relations. */
	readonly usingJoins: readonly UsingJoin[];
	/** The two sides of the join whose whole condition after ON is the word at the cursor. Absent everywhere else. */
	readonly joinSides?: JoinSides;
	/** The two sides of the join whose USING list holds the word at the cursor. A column there must be a column of both sides. */
	readonly usingSides?: JoinSides;
	/**
	 * The relations that the word at the cursor cannot name, but whose columns make a plain column name ambiguous, such as the
	 * FROM items after an ON of an outer join in SQLite. Absent when there are none.
	 */
	readonly hiddenRelations?: readonly ScopeRelation[];
	/** The parameters, the local variables, the cursors and the labels of the stored program around the cursor. Absent outside of one. */
	readonly localNames?: readonly LocalName[];
}

/**
 * The case of the keyword suggestions. `typed` follows the letters of the prefix: all lower case gives lower case,
 * any other gives upper case. Without a letter in the prefix, it follows the nearest keyword before the cursor by its first letter,
 * and upper case when the text before the cursor has no keyword. The prefix filter ignores the case.
 */
export type KeywordCase = 'upper' | 'lower' | 'typed';

export type SuggestionKind =
	| 'keyword'
	| 'schema'
	| 'relation'
	| 'column'
	| 'function'
	| 'type'
	| 'alias'
	| 'cte'
	/** A whole join condition from a foreign key. */
	| 'join'
	/** The `*` of a select list. */
	| 'allColumns'
	/** A variable: a parameter or a local variable of a stored program, a user variable `@name` or a system variable `@@name`. */
	| 'variable'
	/** A label of a block or a loop of a stored program. */
	| 'label'
	| SessionNameKind;

/**
 * Where the fact of a suggestion comes from: the schema description, a definition in the text, a use in the text,
 * or the statement at the cursor (an alias, a CTE, a relation in scope, or a column that the statement fixes).
 */
export type SuggestionOrigin = 'schema' | 'definition' | 'usage' | 'statement';

export interface Suggestion {
	readonly kind: SuggestionKind;
	/** The text to show. */
	readonly label: string;
	/** The text to insert, when it differs from the label, for example a quoted identifier. */
	readonly insertText?: string;
	/** Extra text to show, for example the type of a column, or where the fact comes from when it is not from the schema. */
	readonly detail?: string;
	/** Absent for a keyword. */
	readonly origin?: SuggestionOrigin;
	/** The schema of a relation, a function or a type, when the schema description or the text gives it. */
	readonly schema?: string;
	/** The relation of a column, with its schema when it is known. Absent for a column of a subquery or a function call. */
	readonly relation?: SuggestionRelation;
	/** For a relation after JOIN: the relations of the query that a foreign key links to it, each with its alias. */
	readonly relatedTo?: readonly ScopeName[];
	/** The two ends of the foreign key of a join condition. */
	readonly foreignKey?: { readonly from: ForeignKeyEnd; readonly references: ForeignKeyEnd };
}

/** A relation of the query. */
export interface ScopeName {
	readonly relation: SuggestionRelation;
	/** The name that the query uses for the relation, when it is not the name of the relation. */
	readonly alias?: string;
}

export interface ForeignKeyEnd extends ScopeName {
	readonly columns: readonly string[];
}

export interface SuggestionRelation {
	readonly name: string;
	readonly schema?: string;
}

export interface SuggestionList {
	readonly replace: TextRange;
	/** Sorted with the best match first. Filtered by the prefix. */
	readonly suggestions: readonly Suggestion[];
	/** What the grammar accepts at the cursor, as `syntaxAt` gives it. `arrangeSuggestions` does not change it. */
	readonly syntax: SyntaxCompletion;
}

/** What a function that arranges the suggestions knows about the cursor. */
export interface SuggestionContext extends Pick<ScopeCompletion, 'prefix' | 'qualifier' | 'positions' | 'relations'> {
	/** The offset that `suggest` was called with. */
	readonly offset: number;
}

/**
 * Takes the finished suggestion list and returns the list that `suggest` gives. It can remove, reorder, change and add entries.
 * The document calls it for every `suggest` call, also when the list is empty.
 */
export type ArrangeSuggestions = (
	suggestions: readonly Suggestion[],
	context: SuggestionContext,
) => readonly Suggestion[];
