import type {
	Expression,
	FunctionExpression,
	IndirectionStep,
	JsonArgument,
	JsonBehavior,
	JsonFormat,
	JsonInput,
	JsonQuotes,
	JsonWrapper,
	SortItem,
	TypeName,
	WindowDefinition,
} from './expressions.ts';
import type {
	InsertTarget,
	SharedAlias,
	SharedAssignment,
	SharedAssignmentTarget,
	SharedCommonTableExpression,
	SharedConflictTarget,
	SharedDelete,
	SharedFunctionSource,
	SharedIndexElement,
	SharedInsert,
	SharedJoin,
	SharedMultipleAssignment,
	SharedOnConflict,
	SharedRelation,
	SharedReturningClause,
	SharedSelect,
	SharedSelectTail,
	SharedSetOperation,
	SharedSubquerySource,
	SharedTarget,
	SharedUpdate,
	SharedValues,
	SharedWithClause,
} from '../../../../../shared/ast/queries.ts';
import type { NodeBase, QualifiedName } from './node.ts';
import type { PostgresNodes } from './nodes.ts';
import type { DefinitionElement } from './options.ts';

export type { InsertTarget };

/** The clauses that every form of `SelectStmt` can have after its body. */
export interface SelectTail extends SharedSelectTail<PostgresNodes> {
	/** True for `FETCH ... WITH TIES`. */
	readonly hasTies: boolean;
	/** `FOR UPDATE` and the other locking clauses. `FOR READ ONLY` is an empty list. */
	readonly locking: readonly LockingClause[];
}

/** `SELECT ...`. `TABLE t` is `SELECT * FROM t`. */
export interface Select extends SharedSelect<PostgresNodes>, SelectTail {
	/** Null for no `DISTINCT` and for `ALL`. */
	readonly distinct: Distinct | null;
	readonly into: IntoClause | null;
	/** True for `GROUP BY DISTINCT`. */
	readonly isGroupByDistinct: boolean;
}

/** `VALUES (...), (...)`. */
export interface Values extends SharedValues<PostgresNodes>, SelectTail {}

/** `UNION`, `INTERSECT` and `EXCEPT`. A missing quantifier and `DISTINCT` give `isAll: false`. */
export interface SetOperation extends SharedSetOperation<PostgresNodes>, SelectTail {}

/** Parentheses around a select are dropped, and the clauses outside them go into the select node inside. */
export type SelectStatement = Select | Values | SetOperation;

/** `DISTINCT` or `DISTINCT ON (...)`. */
export interface Distinct extends NodeBase {
	readonly kind: 'distinct';
	readonly on: readonly Expression[];
}

/** An item of a select list or a RETURNING list: `expression [AS] alias`. */
export interface Target extends SharedTarget<PostgresNodes> {}

/** `INTO [TEMPORARY | UNLOGGED] [TABLE] name`. `TEMP`, `LOCAL` and `GLOBAL` spellings are `temporary`. */
export interface IntoClause extends NodeBase {
	readonly kind: 'into';
	readonly table: QualifiedName;
	readonly persistence: 'permanent' | 'temporary' | 'unlogged';
}

export interface WithClause extends SharedWithClause<PostgresNodes> {}

export interface CommonTableExpression extends SharedCommonTableExpression<PostgresNodes> {
	readonly materialized: 'materialized' | 'notMaterialized' | null;
	readonly search: SearchClause | null;
	readonly cycle: CycleClause | null;
}

/** `SEARCH DEPTH | BREADTH FIRST BY columns SET column`. */
export interface SearchClause extends NodeBase {
	readonly kind: 'searchClause';
	readonly isBreadthFirst: boolean;
	readonly columns: readonly string[];
	readonly sequenceColumn: string;
}

/** `CYCLE columns SET column [TO value DEFAULT value] USING column`. Without `TO`, the values are the implied `true` and `false`. */
export interface CycleClause extends NodeBase {
	readonly kind: 'cycleClause';
	readonly columns: readonly string[];
	readonly markColumn: string;
	readonly markValue: Expression;
	readonly markDefault: Expression;
	readonly pathColumn: string;
}

/** `AS name (columns)` after an item of FROM. */
export interface Alias extends SharedAlias {
	readonly columns: readonly string[];
}

/** A table, view or other relation in FROM or as the target of UPDATE, DELETE and MERGE. `t *` is `t`. */
export interface Relation extends SharedRelation<PostgresNodes> {
	/** True for `ONLY t`: the inheritance children are not included. */
	readonly isOnly: boolean;
	readonly tableSample: TableSample | null;
}

/** `TABLESAMPLE method (arguments) [REPEATABLE (seed)]`. */
export interface TableSample extends NodeBase {
	readonly kind: 'tableSample';
	readonly method: QualifiedName;
	readonly arguments: readonly Expression[];
	readonly repeatable: Expression | null;
}

/** `[LATERAL] (SELECT ...) [alias]`. */
export interface SubquerySource extends SharedSubquerySource<PostgresNodes> {
	readonly isLateral: boolean;
}

/** A column definition of a function in FROM: `name type [COLLATE collation]`. */
export interface FunctionColumn extends NodeBase {
	readonly kind: 'functionColumn';
	readonly name: string;
	readonly type: TypeName;
	readonly collation: QualifiedName | null;
}

/** `[LATERAL] f(x) [WITH ORDINALITY] [alias] [AS (column definitions)]`. */
export interface FunctionSource extends SharedFunctionSource<PostgresNodes> {
	readonly hasOrdinality: boolean;
	readonly isLateral: boolean;
	readonly columnDefinitions: readonly FunctionColumn[];
}

/** `[LATERAL] ROWS FROM (f(x) [AS (...)], ...) [WITH ORDINALITY] [alias] [AS (column definitions)]`. */
export interface RowsFrom extends NodeBase {
	readonly kind: 'rowsFrom';
	readonly functions: readonly RowsFromItem[];
	readonly hasOrdinality: boolean;
	readonly isLateral: boolean;
	readonly alias: Alias | null;
	/** The column definitions after the alias. Postgres rejects them later, in the analysis. */
	readonly columnDefinitions: readonly FunctionColumn[];
}

export interface RowsFromItem extends NodeBase {
	readonly kind: 'rowsFromItem';
	readonly function: FunctionExpression;
	readonly columnDefinitions: readonly FunctionColumn[];
}

/** `XMLTABLE([XMLNAMESPACES (...),] row PASSING document COLUMNS ...)`. */
export interface XmlTable extends NodeBase {
	readonly kind: 'xmlTable';
	readonly namespaces: readonly XmlNamespace[];
	readonly rowExpression: Expression;
	readonly document: Expression;
	readonly columns: readonly (XmlTableColumn | OrdinalityColumn)[];
	readonly isLateral: boolean;
	readonly alias: Alias | null;
}

/** `uri AS name`, or `DEFAULT uri` with a null name. */
export interface XmlNamespace extends NodeBase {
	readonly kind: 'xmlNamespace';
	readonly name: string | null;
	readonly uri: Expression;
}

export interface XmlTableColumn extends NodeBase {
	readonly kind: 'xmlTableColumn';
	readonly name: string;
	readonly type: TypeName;
	readonly path: Expression | null;
	readonly defaultValue: Expression | null;
	/** True for `NOT NULL`. `NULL` and a missing clause give false. */
	readonly isNotNull: boolean;
}

/** `name FOR ORDINALITY` in XMLTABLE and JSON_TABLE. */
export interface OrdinalityColumn extends NodeBase {
	readonly kind: 'ordinalityColumn';
	readonly name: string;
}

/** `[LATERAL] JSON_TABLE(context, path [AS name] [PASSING ...] COLUMNS (...) [ON ERROR])`. */
export interface JsonTable extends NodeBase {
	readonly kind: 'jsonTable';
	readonly context: JsonInput;
	readonly path: Expression;
	readonly pathName: string | null;
	readonly passing: readonly JsonArgument[];
	readonly columns: readonly JsonTableColumn[];
	readonly onError: JsonBehavior | null;
	readonly isLateral: boolean;
	readonly alias: Alias | null;
}

/** A value column of JSON_TABLE. A `FORMAT` clause makes it a formatted column. */
export interface JsonTableValueColumn extends NodeBase {
	readonly kind: 'jsonTableValueColumn';
	readonly name: string;
	readonly type: TypeName;
	readonly format: JsonFormat | null;
	/** The string of `PATH '...'`, or null. */
	readonly path: string | null;
	readonly wrapper: JsonWrapper | null;
	readonly quotes: JsonQuotes | null;
	readonly onEmpty: JsonBehavior | null;
	readonly onError: JsonBehavior | null;
}

/** `name type EXISTS [PATH '...'] [ON ERROR]`. */
export interface JsonTableExistsColumn extends NodeBase {
	readonly kind: 'jsonTableExistsColumn';
	readonly name: string;
	readonly type: TypeName;
	readonly path: string | null;
	readonly onError: JsonBehavior | null;
}

/** `NESTED [PATH] '...' [AS name] COLUMNS (...)`. */
export interface JsonTableNestedColumns extends NodeBase {
	readonly kind: 'jsonTableNestedColumns';
	readonly path: string;
	readonly pathName: string | null;
	readonly columns: readonly JsonTableColumn[];
}

export type JsonTableColumn = OrdinalityColumn | JsonTableValueColumn | JsonTableExistsColumn | JsonTableNestedColumns;

/**
 * A join. `JOIN` is `inner`, `LEFT OUTER JOIN` is `left`. Parentheses around a join are dropped,
 * and an alias after them goes into `alias`.
 */
export interface Join extends SharedJoin<PostgresNodes> {
	readonly joinType: 'inner' | 'left' | 'right' | 'full' | 'cross';
	/** The alias of `USING (...) AS name`. */
	readonly usingAlias: string | null;
	readonly alias: Alias | null;
}

export type FromItem = Relation | SubquerySource | FunctionSource | RowsFrom | XmlTable | JsonTable | Join;

/** `()` in GROUP BY. */
export interface EmptyGroupingSet extends NodeBase {
	readonly kind: 'emptyGroupingSet';
}

export interface Rollup extends NodeBase {
	readonly kind: 'rollup';
	readonly items: readonly Expression[];
}

export interface Cube extends NodeBase {
	readonly kind: 'cube';
	readonly items: readonly Expression[];
}

export interface GroupingSets extends NodeBase {
	readonly kind: 'groupingSets';
	readonly items: readonly GroupingElement[];
}

export type GroupingElement = Expression | EmptyGroupingSet | Rollup | Cube | GroupingSets;

export type LockingStrength = 'update' | 'noKeyUpdate' | 'share' | 'keyShare';

/** `FOR UPDATE [OF tables] [NOWAIT | SKIP LOCKED]` and the other strengths. */
export interface LockingClause extends NodeBase {
	readonly kind: 'lockingClause';
	readonly strength: LockingStrength;
	readonly tables: readonly QualifiedName[];
	readonly waitPolicy: 'wait' | 'noWait' | 'skipLocked';
}

/** A column with optional subscripts or field names, as the target of an INSERT column list or an UPDATE SET item. */
export interface AssignmentTarget extends SharedAssignmentTarget {
	readonly indirection: readonly IndirectionStep[];
}

/** `target = value` in SET. */
export interface Assignment extends SharedAssignment<PostgresNodes> {}

/** `(a, b) = value` in SET, also with one target in the parentheses. */
export interface MultipleAssignment extends SharedMultipleAssignment<PostgresNodes> {}

export type SetItem = Assignment | MultipleAssignment;

/** `RETURNING [WITH (OLD AS o, NEW AS n)] targets`. */
export interface ReturningClause extends SharedReturningClause<PostgresNodes> {
	readonly aliases: readonly ReturningAlias[];
}

export interface ReturningAlias extends NodeBase {
	readonly kind: 'returningAlias';
	readonly row: 'old' | 'new';
	readonly name: string;
}

/** An item of an index column list, as in `ON CONFLICT (...)` and `CREATE INDEX`. `(a)` is the column `a`. */
export interface IndexElement extends SharedIndexElement<PostgresNodes> {
	readonly collation: QualifiedName | null;
	readonly operatorClass: QualifiedName | null;
	readonly operatorClassOptions: readonly DefinitionElement[];
	readonly nulls: 'first' | 'last' | null;
}

/** `ON CONFLICT (elements) [WHERE ...]`. */
export interface ConflictTarget extends SharedConflictTarget<PostgresNodes> {}

/** `ON CONFLICT ON CONSTRAINT name`. */
export interface ConflictConstraint extends NodeBase {
	readonly kind: 'conflictConstraint';
	readonly name: string;
}

export interface OnConflict extends SharedOnConflict<PostgresNodes> {
	readonly target: ConflictTarget | ConflictConstraint | null;
	readonly action: 'nothing' | 'update' | 'select';
	/** The locking strength of `DO SELECT FOR ...`, or null. */
	readonly lockingStrength: LockingStrength | null;
}

export interface Insert extends SharedInsert<PostgresNodes> {
	readonly with: WithClause | null;
	readonly alias: string | null;
	readonly returning: ReturningClause | null;
	readonly overriding: 'user' | 'system' | null;
	readonly onConflict: OnConflict | null;
}

/** `WHERE CURRENT OF cursor` in UPDATE and DELETE. */
export interface CurrentOf extends NodeBase {
	readonly kind: 'currentOf';
	readonly cursorName: string;
}

export interface Update extends SharedUpdate<PostgresNodes> {
	readonly with: WithClause | null;
	readonly table: Relation;
	readonly from: readonly FromItem[];
	readonly returning: ReturningClause | null;
	readonly where: Expression | CurrentOf | null;
}

export interface Delete extends SharedDelete<PostgresNodes> {
	readonly with: WithClause | null;
	readonly table: Relation;
	readonly returning: ReturningClause | null;
	readonly using: readonly FromItem[];
	readonly where: Expression | CurrentOf | null;
}

export interface Merge extends NodeBase {
	readonly kind: 'merge';
	readonly with: WithClause | null;
	readonly target: Relation;
	readonly source: FromItem;
	readonly condition: Expression;
	readonly whenClauses: readonly MergeWhenClause[];
	readonly returning: ReturningClause | null;
}

/** `WHEN [NOT] MATCHED [BY SOURCE | BY TARGET] [AND condition] THEN action`. `NOT MATCHED` is `notMatchedByTarget`. */
export interface MergeWhenClause extends NodeBase {
	readonly kind: 'mergeWhenClause';
	readonly match: 'matched' | 'notMatchedBySource' | 'notMatchedByTarget';
	readonly condition: Expression | null;
	readonly action: MergeUpdate | MergeDelete | MergeInsert | MergeDoNothing;
}

export interface MergeUpdate extends NodeBase {
	readonly kind: 'mergeUpdate';
	readonly assignments: readonly SetItem[];
}

export interface MergeDelete extends NodeBase {
	readonly kind: 'mergeDelete';
}

export interface MergeInsert extends NodeBase {
	readonly kind: 'mergeInsert';
	readonly columns: readonly AssignmentTarget[];
	readonly overriding: 'user' | 'system' | null;
	/** The values, or null for `DEFAULT VALUES`. */
	readonly values: readonly Expression[] | null;
}

export interface MergeDoNothing extends NodeBase {
	readonly kind: 'mergeDoNothing';
}

/** The statements that can be inside a WITH query, EXPLAIN, PREPARE and similar statements. */
export type PreparableStatement = SelectStatement | Insert | Update | Delete | Merge;
