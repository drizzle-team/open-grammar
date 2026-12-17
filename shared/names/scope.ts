import type { TextRange } from '../ast/node.ts';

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

/** The relations to the left of a JOIN and those of the joined side, in source order. */
export interface JoinSides {
	readonly left: readonly ScopeRelation[];
	readonly right: readonly ScopeRelation[];
}

/** A join with USING. `start` and `end` are the range of the whole join, as offsets of the text of the document. */
export interface UsingJoin extends TextRange {
	readonly columns: readonly string[];
}
