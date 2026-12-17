/**
 * The types of the completion. `syntaxAt` of a document reads the grammar at the cursor, `scopeAt` adds the names
 * of the statement at the cursor, `knowledge` holds what the whole text shows about the database,
 * and `suggest` merges all of it with an optional schema description.
 */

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

/** A name that a statement creates for the session: a prepared statement, a cursor, a savepoint or a notification channel. */
export type SessionNameKind = 'preparedStatement' | 'cursor' | 'savepoint' | 'channel';

export interface TextRange {
	readonly start: number;
	readonly end: number;
}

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

export type ScopeRelationKind = 'table' | 'cte' | 'subquery' | 'function';

/**
 * One relation that is visible at the cursor. `start` and `end` are the range of the whole FROM item, CTE or target,
 * as offsets of the text that the document or `completeScope` holds.
 */
export interface ScopeRelation extends TextRange {
	readonly kind: ScopeRelationKind;
	/** The name in the query text: the relation name for a table, the CTE name for a CTE. Absent for a subquery or a function call. */
	readonly name?: string;
	readonly schema?: string;
	/** The alias, if the query gives one. A column is qualified with the alias, or with the name if there is no alias. */
	readonly alias?: string;
	/** The column names that the query text itself fixes: a column alias list, or the output names of a CTE or a subquery. */
	readonly columns?: readonly string[];
	/**
	 * The relations whose columns a CTE or a subquery also gives, through `*` or `orders.*` in its output list.
	 * `columns` does not hold their names, because the query text does not fix them. Absent when the output list has no star.
	 */
	readonly starRelations?: readonly ScopeRelation[];
	/** The range of the name, with its schema: `public.users` in `public.users AS u`. Absent for a subquery or a function call. */
	readonly nameRange?: TextRange;
}

/** A name that a stored program defines for its body: a parameter, a local variable, a cursor or a label. */
export interface LocalName {
	readonly name: string;
	readonly kind: 'parameter' | 'variable' | 'cursor' | 'label';
}

/** An alias of the select list: `total` in `SELECT price * 2 AS total`. */
export interface SelectAlias {
	readonly name: string;
	/** The range of the expression that the alias names, without AS and the alias, as offsets of the same text as in `ScopeRelation`. */
	readonly expression: TextRange;
}

/** The grammar result plus the names that the statement text makes visible at the cursor. */
export interface ScopeCompletion extends SyntaxCompletion {
	/**
	 * The relations that a name at the cursor can see, by the rule of Postgres: the query at the cursor first, then its enclosing queries.
	 * Inside one query, they are in source order. In ON or USING, only the two sides of that join are visible,
	 * and a LATERAL subquery or a function in FROM sees only the items to its left.
	 */
	readonly relations: readonly ScopeRelation[];
	/** The names of the CTEs that are visible at the cursor. */
	readonly commonTableExpressions: readonly ScopeRelation[];
	/**
	 * The aliases of the select list that the word at the cursor can name. Postgres takes them only as a whole item
	 * of ORDER BY or GROUP BY, so the list is empty everywhere else.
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

/** The relations to the left of a JOIN and those of the joined side, in source order. */
export interface JoinSides {
	readonly left: readonly ScopeRelation[];
	readonly right: readonly ScopeRelation[];
}

/** A join with USING. `start` and `end` are the range of the whole join, as offsets of the text of the document. */
export interface UsingJoin extends TextRange {
	readonly columns: readonly string[];
}

export interface SchemaColumn {
	readonly name: string;
	readonly type?: string;
	/** A primary key column comes first among the columns of its relation. */
	readonly isPrimaryKey?: boolean;
	/** Only for the card of the column. Absent means unknown. */
	readonly isNotNull?: boolean;
}

export interface SchemaForeignKey {
	readonly columns: readonly string[];
	/** The referenced relation and its columns, in the order of `columns`. Without `schema`, it is in the schema of the relation that has the key. */
	readonly references: { readonly schema?: string; readonly name: string; readonly columns: readonly string[] };
}

export interface SchemaRelation {
	readonly name: string;
	readonly kind: 'table' | 'view' | 'materialized view' | 'foreign table' | 'sequence';
	readonly columns: readonly SchemaColumn[];
	/** The completion offers the condition of a foreign key after ON. */
	readonly foreignKeys?: readonly SchemaForeignKey[];
	/** True when the relation can have columns that `columns` does not list, for example while its columns are not loaded. */
	readonly isPartial?: boolean;
	/** False when `columns` lists all columns, but not in the order of the table. A column alias list then gives unknown columns. The default is true. */
	readonly isColumnOrderKnown?: boolean;
	/**
	 * False when the table has none of the system columns of the dialect, such as a SQLite table WITHOUT ROWID, which has no
	 * `rowid`. The default is true. A view never has system columns.
	 */
	readonly hasSystemColumns?: boolean;
}

export interface SchemaFunction {
	readonly name: string;
	readonly signature?: string;
}

export interface SchemaNamespace {
	readonly name: string;
	readonly relations: readonly SchemaRelation[];
	/** True when the schema can have relations that `relations` does not list. */
	readonly isPartial?: boolean;
	readonly functions?: readonly SchemaFunction[];
	readonly types?: readonly string[];
}

/**
 * A description of the database. A consumer reads it from the database catalog. Each level is complete unless its
 * `isPartial` says otherwise: the completion uses all that is given, and the name check reports only what the description proves.
 */
export interface SchemaDescription {
	readonly schemas: readonly SchemaNamespace[];
	/** The schemas whose objects need no qualifier, in the order of the search. The default is ["public"] in Postgres, and in SQLite `temp`, `main` and then the other schemas of `schemas`. */
	readonly searchPath?: readonly string[];
	/** True when the database can have schemas that `schemas` does not list. */
	readonly isPartial?: boolean;
	/**
	 * False when the search path of the session can differ from `searchPath`, for example through a setting of the role.
	 * An unqualified relation name that more than one schema has is then unknown. The default is true.
	 */
	readonly isSearchPathKnown?: boolean;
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
export type ArrangeSuggestions = (suggestions: readonly Suggestion[], context: SuggestionContext) => readonly Suggestion[];

/** `definition`: the text creates or changes the object. `usage`: the text uses the object without a definition. */
export type KnowledgeOrigin = 'definition' | 'usage';

export interface KnownColumn {
	readonly name: string;
	/** The type as the text writes it, when the text defines the column. */
	readonly type?: string;
	readonly origin: KnowledgeOrigin;
}

/** A relation that the text defines or uses. Each name is the identifier as Postgres sees it. */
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
