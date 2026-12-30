import type { Expression, SelectStatement } from '../ast/dialects.ts';
import type { ChildFields, NodeLike } from '../ast/walk.ts';

/**
 * The name rules of a dialect. Every comparison of two names goes through `nameKey`, with `isSameName` or with keys in a map,
 * because a dialect can take two spellings as one name. The sets of names hold keys.
 */
export interface NameRules {
	readonly childFields: ChildFields;
	/** The form of a relation, schema, alias or CTE name in which two names that the dialect takes as the same name are equal. */
	nameKey(name: string): string;
	/** The same for a column name, an alias of the select list and a window name, which a dialect can compare by another rule. */
	columnKey(name: string): string;
	/**
	 * True when the completion can take a schema, or a relation of the schema, whose name in the description differs from
	 * the written name only in case, after it finds no exact match. False where the dialect compares the names with their case.
	 */
	matchesOtherCase(schemaName: string): boolean;
	/**
	 * The schema that every search path holds. The search path starts with it when the path does not name it.
	 * Null when the dialect has none, and every schema has the relations of the catalog.
	 */
	readonly catalogSchema: string | null;
	/**
	 * The keys of the relation names of the catalog, which a description can leave out. Such a name is never missing,
	 * unless the description holds the catalog schema.
	 */
	readonly catalogRelationName: RegExp;
	/** The search path when the schema description gives none. `schemaNames` are the names of the described schemas. */
	defaultSearchPath(schemaNames: readonly string[]): readonly string[];
	/** The schema where an unqualified CREATE puts a relation. */
	creationSchemaOf(searchPath: readonly string[]): string;
	/** The columns that every table has without a definition, unless the table has a column of that name. */
	readonly systemColumns: ReadonlySet<string>;
	/** True when `t.name` can call `name(t)` when `t` has no column `name`. */
	readonly canCallFunctionWithRow: boolean;
	/** The functions of the catalog schema that accept a table row, so that `t.name` calls `name(t)` when `t` has no column `name`. */
	readonly rowFunctionNames: ReadonlySet<string>;
	/** True when a relation name alone, as in `select t from t`, is the whole row. */
	readonly hasWholeRowReferences: boolean;
	/** True when RETURNING sees the rows `old` and `new`. */
	readonly hasReturningRows: boolean;
	/** True when the columns of `excluded` in ON CONFLICT DO UPDATE are visible without the qualifier. */
	readonly areExcludedColumnsVisible: boolean;
	/** True when every CTE of a WITH clause sees all CTEs of the clause, also without RECURSIVE. */
	readonly isEveryCommonTableExpressionVisible: boolean;
	/** True when a CTE of WITH RECURSIVE sees the CTEs after it in the clause. Else it sees itself and the CTEs before it. */
	readonly areLaterCommonTableExpressionsVisibleWithRecursive: boolean;
	/**
	 * True when a query of a set operation or in parentheses that has its own WITH sees no CTE of the WITH clauses of the set
	 * operations and parentheses around it, and the WITH of the first query of a set operation counts for the whole set
	 * operation in place of its own WITH.
	 */
	readonly isWithOfQueryTermSeparate: boolean;
	/** True when `t.*` is ambiguous when more than one relation has the name `t`. Else it means the first of them. */
	readonly canStarQualifierBeAmbiguous: boolean;
	/**
	 * Whether a name in an expression of a field of a select can mean an alias of its select list: never, only when no column
	 * has the name, or before the columns. `isInSubquery` is true for a name in a subquery of that field.
	 * In ORDER BY, GROUP BY and DISTINCT ON a bare output name counts in every dialect.
	 */
	outputNameVisibility(field: string, isInSubquery: boolean): 'none' | 'afterColumns' | 'beforeColumns';
	/** True when a bare GROUP BY name that more than one column has means the output column with that name. */
	readonly canOutputNameResolveAmbiguousGroupName: boolean;
	/** True when the rows of INSERT ... VALUES and the values of INSERT ... SET see the columns of the target. */
	readonly areTargetColumnsVisibleInInsertValues: boolean;
	/** The column key of the function that reads a column of the proposed row in ON DUPLICATE KEY UPDATE, such as VALUES, or null. */
	readonly insertValueFunctionName: string | null;
	/** True when an ORDER BY name that two output columns have is an error. Else the first output column counts. */
	readonly canOutputNameBeAmbiguous: boolean;
	/**
	 * True when the ORDER BY of a set operation sees only the output columns of its first query. Else it can also name
	 * a column of any of its queries, or repeat the expression of one, so a name there is never proven unknown.
	 */
	readonly isSetOperationOrderLimitedToOutputs: boolean;
	/** True when an unqualified system column of a join means the system column of the one table of the join that has it. */
	readonly areSystemColumnsVisibleThroughJoins: boolean;
	/**
	 * The statement kinds besides the queries whose nested queries see no names besides their own. The queries of other
	 * statements may see more, such as the parameters of a function or the rows of a rule.
	 */
	readonly transparentStatements: ReadonlySet<string>;
	/** True when a database is a schema, so that CREATE DATABASE and DROP DATABASE create and drop a schema. */
	readonly isDatabaseSchema: boolean;
	/** The name of the column of VALUES at the index from 0. */
	valuesColumnName(index: number): string;
	/**
	 * The name of an output column without an alias, or undefined when the expression does not show it, as for a database
	 * that names the column by the text of its expression, such as `count(*)`. Then a list with the column is not complete.
	 * `firstOutputName` gives the name of the first output column of a query.
	 */
	outputName(
		expression: Expression,
		firstOutputName: (query: SelectStatement) => string | undefined,
	): string | undefined;
	/**
	 * The names that a node defines for the names inside it, besides the columns of the relations and the aliases of the
	 * select list, such as the parameters of a lambda or the aliases inside the expressions of a query. Such a name never
	 * means a column, so it is not checked.
	 */
	definedNames?(node: NodeLike): readonly string[];
	/**
	 * True when a name with dots can be a column with a path inside it, such as a field of a tuple or a subcolumn, or a
	 * column whose own name has a dot. Then a name with more than two parts is not checked.
	 */
	readonly hasColumnPaths?: boolean;
	/** True when an unqualified column that more than one relation has is no error, because the database can choose one. */
	readonly canJoinChooseSharedColumn?: boolean;
	/** True when the name of a table qualifies its columns also when the table has an alias. */
	readonly isTableNameVisibleWithAlias?: boolean;
}

/** True when the dialect takes the two names as one name. */
export function isSameName(rules: NameRules, left: string | null, right: string | null): boolean {
	return left === right || (left !== null && right !== null && rules.nameKey(left) === rules.nameKey(right));
}
