import type { NodeFrom } from './node-schema.ts';

/** ORDER BY and LIMIT after the body of a select. */
export const sharedSortAndLimit = {
	orderBy: 'sortItem[]',
	/** `LIMIT n` and `FETCH FIRST n ROWS`. `LIMIT ALL` is null. */
	limit: 'expression?',
	offset: 'expression?',
} as const;

/** The clauses that every form of a select can have after its body. */
export const sharedSelectTail = {
	...sharedSortAndLimit,
	with: 'with?',
} as const;

/** `SELECT ...`. `DISTINCT` is a field of the dialect. */
export const sharedSelect = {
	...sharedSelectTail,
	targets: 'target[]',
	from: 'fromItem[]',
	where: 'expression?',
	groupBy: 'groupingElement[]',
	having: 'expression?',
	windows: 'windowDefinition[]',
} as const;

/** `VALUES (...), (...)`. WITH, ORDER BY and LIMIT are fields of the dialect, because SQLite has no ORDER BY on VALUES and ClickHouse no WITH. */
export const sharedValues = {
	rows: 'expression[][]',
} as const;

/**
 * `UNION`, `INTERSECT` and `EXCEPT`. A missing quantifier and `DISTINCT` give `isAll: false`. WITH, ORDER BY and LIMIT of
 * the set operation are fields of the dialect, because ClickHouse gives them to the queries.
 */
export const sharedSetOperation = {
	operator: ['union', 'intersect', 'except'],
	isAll: 'boolean',
	left: 'selectStatement',
	right: 'selectStatement',
} as const;

/** An item of a select list or a RETURNING list: `expression [AS] alias`. */
export const sharedTarget = {
	expression: 'expression',
	alias: 'string?',
} as const;

export const sharedWith = {
	isRecursive: 'boolean',
	queries: 'commonTableExpression[]',
} as const;

export const sharedCommonTableExpression = {
	name: 'string',
	columns: 'string[]',
	query: 'preparableStatement',
} as const;

/** `AS name` after an item of FROM. */
export const sharedAlias = {
	name: 'string',
} as const;

/** A table, view or other relation in FROM or as the target of UPDATE and DELETE. */
export const sharedRelation = {
	name: 'qualifiedName',
	alias: 'alias?',
} as const;

/** `(SELECT ...) [alias]`. */
export const sharedSubquerySource = {
	query: 'selectStatement',
	alias: 'alias?',
} as const;

/** `f(x) [alias]`. */
export const sharedFunctionSource = {
	function: 'functionExpression',
	alias: 'alias?',
} as const;

/** A join. The join types are a field of the dialect. */
export const sharedJoin = {
	isNatural: 'boolean',
	left: 'fromItem',
	right: 'fromItem',
	on: 'expression?',
	using: 'string[]',
} as const;

/** A column as the target of an INSERT column list or an UPDATE SET item. */
export const sharedAssignmentTarget = {
	name: 'string',
} as const;

/** `target = value` in SET. */
export const sharedAssignment = {
	target: 'assignmentTarget',
	value: 'expression',
} as const;

/** `(a, b) = value` in SET, also with one target in the parentheses. */
export const sharedMultipleAssignment = {
	targets: 'assignmentTarget[]',
	value: 'expression',
} as const;

/** `RETURNING targets`. */
export const sharedReturning = {
	targets: 'target[]',
} as const;

/** An item of an index column list, as in `ON CONFLICT (...)` and `CREATE INDEX`. `(a)` is the column `a`. */
export const sharedIndexElement = {
	/** The column name, or null for an expression. */
	column: 'string?',
	/** The expression, or null for a column. */
	expression: 'expression?',
	/** Null when not written. */
	direction: ['asc', 'desc', null],
} as const;

/** `ON CONFLICT (elements) [WHERE ...]`. */
export const sharedConflictTarget = {
	elements: 'indexElement[]',
	where: 'expression?',
} as const;

/** `ON CONFLICT ...`. The target and the action are fields of the dialect. */
export const sharedOnConflict = {
	/** The SET items of `DO UPDATE`. */
	assignments: 'setItem[]',
	where: 'expression?',
} as const;

export const insertTarget = {
	name: 'qualifiedName',
} as const;

/** The table of INSERT, with the range of its written name. */
export interface InsertTarget extends NodeFrom<'insertTarget', typeof insertTarget> {}

/** INSERT. WITH, the alias of the table and RETURNING are fields of the dialect. */
export const sharedInsert = {
	table: 'insertTarget',
	columns: 'assignmentTarget[]',
	/** The rows to insert, or null for `DEFAULT VALUES`. */
	query: 'selectStatement?',
} as const;

/** UPDATE. WITH, the tables and RETURNING are fields of the dialect. */
export const sharedUpdate = {
	assignments: 'setItem[]',
} as const;
