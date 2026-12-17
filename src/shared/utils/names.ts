import type {
	AllColumns,
	AssignmentTarget,
	ColumnReference,
	CommonTableExpression,
	CreateView,
	Delete,
	Expression,
	FromItem,
	FunctionSource,
	Insert,
	Join,
	JsonTableColumn,
	Merge,
	MergeWhenClause,
	Relation,
	RowsFrom,
	Select,
	SetOperation,
	Target,
	Update,
	WindowReference,
	WindowSpecification,
} from '../ast/dialects.ts';
import type { QualifiedName } from '../ast/node.ts';
import type { SchemaDescription, SchemaNamespace, SchemaRelation } from '../completion/types.ts';
import { walk, type AstNode, type NodeLike, type NodeOfKind } from './ast.ts';

/** A node that is one level of name lookup in Postgres. */
export type QueryNode<N extends NodeLike = AstNode> = NodeOfKind<'select' | 'values' | 'setOperation' | 'parenthesizedQuery' | 'insert' | 'update' | 'delete' | 'merge', N>;

/**
 * `table` is a table, view or other relation of the database. `tableFunction` is XMLTABLE or JSON_TABLE.
 * `join` is a join with an alias, or the alias of `JOIN ... USING (...) AS name`.
 * `excluded` is the proposed row of `ON CONFLICT DO UPDATE`, and `old` and `new` are the rows of RETURNING.
 */
export type VisibleRelationKind = 'table' | 'cte' | 'subquery' | 'function' | 'tableFunction' | 'join' | 'excluded' | 'old' | 'new';

/** `target` is the table that INSERT, UPDATE, DELETE or MERGE changes, and the rows `excluded`, `old` and `new` of it. */
export type VisibleRelationRole = 'from' | 'target' | 'mergeSource';

/** A relation that a query level makes visible. */
export interface VisibleRelation<N extends NodeLike = AstNode> {
	readonly kind: VisibleRelationKind;
	readonly role: VisibleRelationRole;
	/** The table or CTE name, or the function name. Null for a subquery and a join. */
	readonly name: string | null;
	/** The schema as written, or the schema where the schema description found the table. Null when neither gives one. */
	readonly schema: string | null;
	readonly alias: string | null;
	/** The name that qualifies a column of the relation, or null when no name can. */
	readonly referenceName: string | null;
	/** The column names that are known, in order. */
	readonly columns: readonly string[];
	/** True when `columns` holds all columns. */
	readonly isComplete: boolean;
	/** The FROM item, the target relation, or the INSERT, UPDATE, DELETE or MERGE statement for a target without a relation node. */
	readonly node: N;
}

/** One query level: the relations that it brings into the scope, its CTEs, and the level around it. */
export interface QueryScope<N extends NodeLike = AstNode> {
	readonly node: QueryNode<N>;
	/** The relations in source order, then `excluded`, `old` and `new`. A join without an alias is not in the list. */
	readonly relations: readonly VisibleRelation<N>[];
	readonly commonTableExpressions: readonly NodeOfKind<'commonTableExpression', N>[];
	readonly parent: QueryScope<N> | null;
}

/**
 * What a column reference means. `unknown` means that the statement and the schema do not give enough information,
 * for example a relation whose columns are not known. `unresolved` means that Postgres rejects the reference.
 */
export type ColumnResolution<N extends NodeLike = AstNode> =
	| {
			readonly kind: 'column';
			/** The relation that holds the column. Through a join, it is the joined relation. */
			readonly relation: VisibleRelation<N>;
			readonly column: string;
			/** The field names after the column, as in `(t.c).f`. */
			readonly fields: readonly string[];
			readonly isSystemColumn: boolean;
			/** The other relations of a column that `JOIN ... USING` merges. */
			readonly mergedWith: readonly VisibleRelation<N>[];
	  }
	| { readonly kind: 'wholeRow'; readonly relation: VisibleRelation<N> }
	| { readonly kind: 'allColumns'; readonly relations: readonly VisibleRelation<N>[] }
	/** A name in ORDER BY, GROUP BY or DISTINCT ON that means an output column of the query. */
	| { readonly kind: 'output'; readonly query: QueryNode<N>; readonly column: string; readonly target: NodeOfKind<'target', N> | null }
	| { readonly kind: 'ambiguous'; readonly candidates: readonly VisibleRelation<N>[]; readonly targets: readonly NodeOfKind<'target', N>[] }
	/** `relation` is the relation that the name qualifies, when Postgres finds it. */
	| { readonly kind: 'unresolved'; readonly relation: VisibleRelation<N> | null }
	| { readonly kind: 'unknown'; readonly candidates: readonly VisibleRelation<N>[] };

/**
 * What a relation name means. `found` and `missing` come from the schema description.
 * `unknown` means that no schema is given, or that the description does not cover the schemas that Postgres searches.
 */
export type RelationResolution<N extends NodeLike = AstNode> =
	| { readonly kind: 'cte'; readonly definition: NodeOfKind<'commonTableExpression' | 'createView', N> }
	| {
			readonly kind: 'relation';
			readonly status: 'found' | 'missing' | 'unknown';
			readonly schema: string | null;
			readonly name: string;
			readonly relation: SchemaRelation | null;
	  };

export type WindowResolution<N extends NodeLike = AstNode> = { readonly kind: 'window'; readonly definition: NodeOfKind<'windowDefinition', N> } | { readonly kind: 'unresolved' };

export type RelationAccess = 'read' | 'write';

export interface RelationReference<N extends NodeLike = AstNode> {
	/** The relation node, or the INSERT statement for its target. */
	readonly node: NodeOfKind<'relation' | 'insert', N>;
	readonly access: RelationAccess;
}

/** A relation of the database that the statement uses. CTEs are not relations of the database. */
export interface RelationUsage<N extends NodeLike = AstNode> {
	readonly schema: string | null;
	readonly name: string;
	readonly status: 'found' | 'missing' | 'unknown';
	readonly relation: SchemaRelation | null;
	readonly access: readonly RelationAccess[];
	readonly references: readonly RelationReference<N>[];
}

export interface AnalyzeOptions {
	/** The description of the database. Its `isPartial` flags and `isSearchPathKnown` decide what is `unknown`. */
	readonly schema?: SchemaDescription;
}

export interface NameAnalysis<N extends NodeLike = AstNode> {
	readonly statement: N;
	/** The innermost query level that holds the node, or null when the node is outside all queries. */
	scopeOf(node: N): QueryScope<N> | null;
	resolve(reference: NodeOfKind<'columnReference' | 'allColumns' | 'assignmentTarget', N>): ColumnResolution<N>;
	/** A relation in FROM or a target of UPDATE, DELETE and MERGE, or the target of an INSERT. */
	resolve(reference: NodeOfKind<'relation' | 'insert', N>): RelationResolution<N>;
	resolve(reference: NodeOfKind<'windowReference' | 'windowSpecification', N>): WindowResolution<N>;
	/** The relations of the database that the statement reads and writes, in the order of their first reference. */
	relations(): readonly RelationUsage<N>[];
	/** The nodes that refer to a CTE, to a relation of a scope (by its alias or name), or to a relation of the database. */
	referencesTo(target: NodeOfKind<'commonTableExpression', N> | VisibleRelation<N> | RelationUsage<N> | { readonly schema?: string | null; readonly name: string }): N[];
}

const queryKinds: ReadonlySet<string> = new Set(['select', 'values', 'setOperation', 'parenthesizedQuery', 'insert', 'update', 'delete', 'merge']);

/** Statements whose nested queries see no names besides their own. The queries of other statements may see more, such as function parameters or the rows of a rule. */
const transparentKinds: ReadonlySet<string> = new Set([...queryKinds, 'explain', 'prepare', 'declareCursor', 'createView', 'createMaterializedView', 'createTableAs', 'createSchema']);

/**
 * The name rules of a dialect. Every comparison of two names goes through `nameKey`, with `isSameName` or with keys in a map,
 * because a dialect can take two spellings as one name. The sets of names hold keys.
 */
export interface NameRules {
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
	 * True when an output column without an alias, other than a column, has the text of its expression as its name, such as
	 * `count(*)`. The analysis does not see the text, so a list with such a column is not complete.
	 */
	readonly isOutputNameFromText: boolean;
	/** True when a database is a schema, so that CREATE DATABASE and DROP DATABASE create and drop a schema. */
	readonly isDatabaseSchema: boolean;
	/** The name of an output column whose expression gives no name. */
	readonly unnamedColumn: string;
	/** The name of the column of VALUES at the index from 0. */
	valuesColumnName(index: number): string;
	/** The column name that an expression gives by its kind alone, such as `coalesce` for COALESCE, or undefined. */
	expressionName(expression: Expression): string | undefined;
}

interface Entry {
	readonly name: string;
	/** The relation that holds the column. For a column of a join, it is the joined relation. */
	readonly relation: RelationInstance;
	readonly column: string;
	readonly mergedWith: readonly RelationInstance[];
	/** The select item of an output column. */
	readonly target: Target | null;
}

interface ColumnList {
	readonly entries: readonly Entry[];
	readonly isComplete: boolean;
	/** The number of leading entries whose positions are known. A complete list can have all names and not all positions. */
	readonly prefix: number;
}

const unknownList: ColumnList = { entries: [], isComplete: false, prefix: 0 };

/** The relation of an output column of a query. A FROM item that uses the query replaces it with itself. */
const outputRelation = undefined as unknown as RelationInstance;

/** A namespace item of Postgres: a relation with the visibility of its name and of its columns. */
interface Item {
	readonly relation: RelationInstance;
	readonly isNameVisible: boolean;
	readonly areColumnsVisible: boolean;
}

interface CommonTableExpressionEntry {
	readonly name: string;
	readonly definition: CommonTableExpression | CreateView;
}

interface Level {
	readonly query: QueryNode | null;
	readonly items: readonly Item[];
	readonly commonTableExpressions: readonly CommonTableExpressionEntry[];
	/** True for the level around the queries of a statement that can give them other names, such as function parameters. */
	readonly isOpaque: boolean;
}

/** The levels that a name sees, the innermost first. */
interface Chain {
	readonly level: Level;
	readonly outer: Chain | null;
}

/** The context of a node: the levels for a name in it, or the position of a FROM item, whose visibility depends on the path into it. */
type Context =
	| { readonly kind: 'expression'; readonly chain: Chain | null }
	| { readonly kind: 'from'; readonly query: QueryNode; readonly lateral: readonly Item[]; readonly commonTableExpressions: readonly CommonTableExpressionEntry[]; readonly outer: Chain | null };

interface ParentInfo {
	readonly parent: AstNode;
	readonly field: string;
	readonly index: number | null;
}

class RelationInstance implements VisibleRelation {
	readonly kind: VisibleRelationKind;
	readonly role: VisibleRelationRole;
	readonly name: string | null;
	readonly schema: string | null;
	readonly alias: string | null;
	readonly referenceName: string | null;
	readonly node: AstNode;
	/** The schema relation of a found table. */
	readonly schemaRelation: SchemaRelation | null;
	readonly #analysis: Analysis;

	constructor(analysis: Analysis, fields: Omit<VisibleRelation, 'columns' | 'isComplete'> & { readonly schemaRelation?: SchemaRelation | null }) {
		this.#analysis = analysis;
		this.kind = fields.kind;
		this.role = fields.role;
		this.name = fields.name;
		this.schema = fields.schema;
		this.alias = fields.alias;
		this.referenceName = fields.referenceName;
		this.node = fields.node;
		this.schemaRelation = fields.schemaRelation ?? null;
	}

	get columns(): readonly string[] {
		return this.#analysis.columnListOf(this).entries.map((entry) => entry.name);
	}

	get isComplete(): boolean {
		return this.#analysis.columnListOf(this).isComplete;
	}
}

class QueryScopeInstance implements QueryScope {
	readonly node: QueryNode;
	readonly relations: readonly VisibleRelation[];
	readonly #findParent: () => QueryScope | null;

	constructor(node: QueryNode, relations: readonly VisibleRelation[], findParent: () => QueryScope | null) {
		this.node = node;
		this.relations = relations;
		this.#findParent = findParent;
	}

	get commonTableExpressions(): readonly CommonTableExpression[] {
		return ('with' in this.node ? this.node.with?.queries : undefined) ?? [];
	}

	/** The parent is found on first use, so that a scope in a deep chain of set operations needs no deep recursion. */
	get parent(): QueryScope | null {
		return this.#findParent();
	}
}

/** The column names of `AS name (columns)`, which only some dialects have. */
function aliasColumnsOf(alias: NodeOfKind<'alias'> | null): readonly string[] {
	return alias !== null && 'columns' in alias ? alias.columns : [];
}

/**
 * The FROM items of a write statement besides its target: FROM of UPDATE, USING of DELETE and the source of MERGE. A MySQL
 * UPDATE has the list `tables` and a MySQL DELETE the list `from`, which hold the target too.
 */
function joinedItemsOf(query: QueryNode): readonly FromItem[] {
	if (query.kind === 'update') return 'from' in query ? query.from : query.tables;
	if (query.kind === 'delete') return 'using' in query ? query.using : 'from' in query ? query.from : [];
	return query.kind === 'merge' ? [query.source] : [];
}

/**
 * The target of UPDATE and DELETE, or null for a MySQL UPDATE or DELETE. Its list of tables holds the targets: each SET item
 * finds the table of its column, and DELETE names its tables.
 */
function targetOf(query: Update | Delete): FromItem | null {
	return 'table' in query ? query.table : null;
}

function lastOf(name: QualifiedName): string {
	return name[name.length - 1];
}

/** True when the dialect takes the two names as one name. */
export function isSameName(rules: NameRules, left: string | null, right: string | null): boolean {
	return left === right || (left !== null && right !== null && rules.nameKey(left) === rules.nameKey(right));
}

/** The search path of the schema description, or the default path of the dialect for the schemas of the description. */
export function searchPathOf(rules: NameRules, schema: SchemaDescription | undefined): readonly string[] {
	return schema?.searchPath ?? rules.defaultSearchPath(schema?.schemas.map((namespace) => namespace.name) ?? []);
}

/** The schemas that an unqualified relation name searches, in order, with the catalog schema first when the path does not name it. */
function searchedSchemasOf(rules: NameRules, schema: SchemaDescription | undefined): readonly string[] {
	const path = searchPathOf(rules, schema);
	const catalog = rules.catalogSchema;
	return catalog === null || path.some((name) => isSameName(rules, name, catalog)) ? path : [catalog, ...path];
}

function entriesOf(relation: RelationInstance, names: readonly string[]): Entry[] {
	return names.map((name) => ({ name, relation, column: name, mergedWith: [], target: null }));
}

function completeList(entries: readonly Entry[]): ColumnList {
	return { entries, isComplete: true, prefix: entries.length };
}

/** An alias column list renames the first columns. */
function renameColumns(list: ColumnList, names: readonly string[], owner: RelationInstance): ColumnList {
	if (names.length === 0) return list;
	if (list.isComplete && list.prefix >= names.length) return { entries: list.entries.map((entry, index) => (index < names.length ? { ...entry, name: names[index] } : entry)), isComplete: true, prefix: list.prefix };
	const renamed: Entry[] = [];
	for (let index = 0; index < names.length; index++) {
		const entry = index < list.prefix ? list.entries[index] : undefined;
		renamed.push(entry === undefined ? { name: names[index], relation: owner, column: names[index], mergedWith: [], target: null } : { ...entry, name: names[index] });
	}
	for (let index = names.length; index < list.prefix; index++) renamed.push(list.entries[index]);
	return { entries: renamed, isComplete: false, prefix: renamed.length };
}

function jsonTableColumnNames(columns: readonly JsonTableColumn[], into: string[] = []): string[] {
	for (const column of columns) {
		if (column.kind === 'jsonTableNestedColumns') jsonTableColumnNames(column.columns, into);
		else into.push(column.name);
	}
	return into;
}

function withoutPositions(key: string, value: unknown): unknown {
	return key === 'start' || key === 'end' ? undefined : value;
}

class Analysis implements NameAnalysis {
	readonly statement: AstNode;
	readonly #rules: NameRules;
	readonly #schema: SchemaDescription | undefined;
	readonly #namespaces = new Map<string, SchemaNamespace>();
	readonly #searchPath: readonly string[];
	readonly #parents = new Map<AstNode, ParentInfo>();
	readonly #contexts = new Map<AstNode, Context>();
	readonly #relations = new Map<AstNode, RelationInstance>();
	readonly #rowRelations = new Map<string, RelationInstance>();
	readonly #usingAliases = new Set<RelationInstance>();
	readonly #namespaceItems = new Map<AstNode, readonly Item[]>();
	readonly #columnLists = new Map<RelationInstance, ColumnList>();
	readonly #outputs = new Map<AstNode, ColumnList>();
	readonly #computing = new Set<unknown>();
	readonly #scopes = new Map<AstNode, QueryScope>();
	readonly #resolutions = new Map<AstNode, ColumnResolution | RelationResolution | WindowResolution>();
	/** The relation in which a column reference found its name, which differs from the result for a column of a join. */
	readonly #boundTo = new Map<AstNode, RelationInstance>();
	readonly #schemaLookups = new Map<string, RelationResolution & { readonly kind: 'relation' }>();
	#usages: readonly RelationUsage[] | undefined;

	constructor(rules: NameRules, statement: AstNode, options: AnalyzeOptions) {
		this.statement = statement;
		this.#rules = rules;
		this.#schema = options.schema;
		for (const namespace of options.schema?.schemas ?? []) this.#namespaces.set(rules.nameKey(namespace.name), namespace);
		this.#searchPath = searchedSchemasOf(rules, options.schema);
		walk(statement, {
			enter: (node, path) => {
				if (path.parent !== null) this.#parents.set(node, { parent: path.parent, field: path.field as string, index: path.index });
			},
		});
		const isOpaque = !transparentKinds.has(statement.kind);
		const commonTableExpressions: CommonTableExpressionEntry[] = statement.kind === 'createView' && 'isRecursive' in statement && statement.isRecursive ? [{ name: lastOf(statement.name), definition: statement }] : [];
		const chain = isOpaque || commonTableExpressions.length > 0 ? { level: { query: null, items: [], commonTableExpressions, isOpaque }, outer: null } : null;
		this.#contexts.set(statement, { kind: 'expression', chain });
	}

	#isSame(left: string | null, right: string | null): boolean {
		return isSameName(this.#rules, left, right);
	}

	#isSameColumn(left: string | null, right: string | null): boolean {
		return left === right || (left !== null && right !== null && this.#rules.columnKey(left) === this.#rules.columnKey(right));
	}

	// Contexts.

	#contextOf(node: AstNode): Context {
		const known = this.#contexts.get(node);
		if (known !== undefined) return known;
		// The path up is collected first, so that a deep tree needs no deep recursion.
		const pending: AstNode[] = [];
		let current: AstNode = node;
		while (!this.#contexts.has(current)) {
			pending.push(current);
			const info = this.#parents.get(current);
			if (info === undefined) {
				this.#contexts.set(current, { kind: 'expression', chain: null });
				pending.pop();
				break;
			}
			current = info.parent;
		}
		for (let index = pending.length - 1; index >= 0; index--) {
			const child = pending[index];
			const info = this.#parents.get(child) as ParentInfo;
			this.#contexts.set(child, this.#childContext(info.parent, this.#contexts.get(info.parent) as Context, child, info.field, info.index));
		}
		return this.#contexts.get(node) as Context;
	}

	#chainOf(node: AstNode): Chain | null {
		const context = this.#contextOf(node);
		return context.kind === 'expression' ? context.chain : this.#pushLevel(context.query, [], context.commonTableExpressions, context.outer);
	}

	#pushLevel(query: QueryNode | null, items: readonly Item[], commonTableExpressions: readonly CommonTableExpressionEntry[], outer: Chain | null): Chain {
		return { level: { query, items, commonTableExpressions, isOpaque: false }, outer };
	}

	#commonTableExpressionsOf(query: QueryNode): CommonTableExpressionEntry[] {
		let owner: QueryNode = query;
		if (this.#rules.isWithOfQueryTermSeparate) {
			for (let first: QueryNode = query; first.kind === 'setOperation' || first.kind === 'parenthesizedQuery'; ) {
				first = first.kind === 'setOperation' ? first.left : first.query;
				if ('with' in first && first.with !== null) {
					owner = first;
					break;
				}
			}
		}
		return (('with' in owner ? owner.with?.queries : undefined) ?? []).map((definition) => ({ name: definition.name, definition }));
	}

	#childContext(parent: AstNode, context: Context, child: AstNode, field: string, index: number | null): Context {
		if (context.kind === 'from') return this.#fromChildContext(parent as FromItem, context, field);
		const outer = context.chain;
		if (parent.kind === 'with') {
			const owner = (this.#parents.get(parent) as ParentInfo).parent as QueryNode;
			const queries = parent.queries;
			const isAllVisible = this.#rules.isEveryCommonTableExpressionVisible || (parent.isRecursive && this.#rules.areLaterCommonTableExpressionsVisibleWithRecursive);
			const visible = isAllVisible ? queries : queries.slice(0, (index ?? 0) + (parent.isRecursive ? 1 : 0));
			return { kind: 'expression', chain: this.#pushLevel(owner, [], visible.map((definition) => ({ name: definition.name, definition })), outer) };
		}
		if (parent.kind === 'onConflict') {
			const insert = (this.#parents.get(parent) as ParentInfo).parent as Insert;
			const items = field === 'target' ? [this.#targetItem(insert)] : [this.#targetItem(insert), this.#rowItem(insert, 'excluded', 'excluded')];
			return { kind: 'expression', chain: this.#pushLevel(insert, items, this.#commonTableExpressionsOf(insert), this.#chainOf(insert)) };
		}
		if (parent.kind === 'functionCall' && parent.name.length === 1 && this.#rules.insertValueFunctionName !== null && this.#rules.columnKey(parent.name[0]) === this.#rules.insertValueFunctionName) {
			// VALUES(a) in ON DUPLICATE KEY UPDATE names a column of the target, also when another relation has the name.
			const insert = outer?.level.query;
			if (insert?.kind === 'insert') return { kind: 'expression', chain: this.#pushLevel(insert, [this.#targetItem(insert)], [], this.#chainOf(insert)) };
		}
		if (!queryKinds.has(parent.kind)) return context;
		const query = parent as QueryNode;
		if (field === 'with') return context;
		if (this.#rules.isWithOfQueryTermSeparate && (query.kind === 'setOperation' || query.kind === 'parenthesizedQuery') && field !== 'orderBy' && 'with' in child && child.with !== null) {
			let chain = outer;
			while (chain !== null && (chain.level.query?.kind === 'setOperation' || chain.level.query?.kind === 'parenthesizedQuery')) chain = chain.outer;
			return { kind: 'expression', chain };
		}
		const commonTableExpressions = this.#commonTableExpressionsOf(query);
		const level = (items: readonly Item[]): Context => ({ kind: 'expression', chain: this.#pushLevel(query, items, commonTableExpressions, outer) });
		const from = (lateral: readonly Item[]): Context => ({ kind: 'from', query, lateral, commonTableExpressions, outer });
		switch (query.kind) {
			case 'select':
				return field === 'from' ? from(query.from.slice(0, index ?? 0).flatMap((item) => this.#namespaceOf(item))) : level(this.#fullNamespace(query));
			case 'values':
				return level([]);
			case 'parenthesizedQuery':
				return level([]);
			case 'setOperation':
				if (field === 'orderBy' && !this.#rules.isSetOperationOrderLimitedToOutputs) return { kind: 'expression', chain: { level: { query, items: [], commonTableExpressions, isOpaque: true }, outer } };
				return level([]);
			case 'insert':
				if (field === 'returning') return level(this.#withReturningRows(query, [this.#targetItem(query)]));
				if (field === 'onConflict' || field === 'upserts') return level([this.#targetItem(query), this.#rowItem(query, 'excluded', 'excluded')]);
				if (field === 'onDuplicateKeyUpdate') return level(this.#duplicateKeyItems(query));
				if (this.#rules.areTargetColumnsVisibleInInsertValues && (field === 'assignments' || (field === 'query' && child.kind === 'values'))) return level([this.#targetItem(query)]);
				return level([]);
			case 'update':
			case 'delete': {
				const list = joinedItemsOf(query);
				if (field === 'from' || field === 'using' || field === 'tables') return from(list.slice(0, index ?? 0).flatMap((item) => this.#namespaceOf(item)));
				if (field === 'table') return level([]);
				const items = [...this.#targetItems(query), ...list.flatMap((item) => this.#namespaceOf(item))];
				return level(field === 'returning' ? this.#withReturningRows(query, items) : items);
			}
			case 'merge': {
				if (field === 'source') return from([]);
				if (field === 'target') return level([]);
				const target = this.#targetItem(query);
				const source = this.#namespaceOf(query.source);
				if (field === 'whenClauses') {
					const match = (child as MergeWhenClause).match;
					return level(match === 'matched' ? [target, ...source] : match === 'notMatchedByTarget' ? source : [target]);
				}
				const items = [target, ...source];
				return level(field === 'returning' ? this.#withReturningRows(query, items) : items);
			}
		}
	}

	#fromChildContext(parent: FromItem, context: Context & { readonly kind: 'from' }, field: string): Context {
		const level = (items: readonly Item[]): Context => ({ kind: 'expression', chain: this.#pushLevel(context.query, items, context.commonTableExpressions, context.outer) });
		switch (parent.kind) {
			case 'join':
				if (field === 'left') return context;
				if (field === 'right') return parent.joinType === 'right' || parent.joinType === 'full' ? context : { ...context, lateral: [...context.lateral, ...this.#namespaceOf(parent.left)] };
				if (field === 'on') return level([...this.#namespaceOf(parent.left), ...this.#namespaceOf(parent.right)]);
				return level([]);
			case 'subquerySource':
				return level('isLateral' in parent && parent.isLateral ? context.lateral : []);
			case 'relation':
				return level([]);
			default:
				// Functions, ROWS FROM, XMLTABLE and JSON_TABLE in FROM are lateral without the keyword.
				return level(context.lateral);
		}
	}

	// Relations and namespaces.

	#namespaceOf(item: FromItem): readonly Item[] {
		const known = this.#namespaceItems.get(item);
		if (known !== undefined) return known;
		let items: Item[];
		if (item.kind === 'join') {
			const hasAlias = 'alias' in item && item.alias !== null;
			items = [...this.#namespaceOf(item.left), ...this.#namespaceOf(item.right)].map((inner) => ({ relation: inner.relation, isNameVisible: inner.isNameVisible && !hasAlias, areColumnsVisible: false }));
			items.push({ relation: this.#relationOf(item), isNameVisible: hasAlias, areColumnsVisible: true });
			if ('usingAlias' in item && item.usingAlias !== null) items.push({ relation: this.#usingAliasRelation(item, item.usingAlias), isNameVisible: true, areColumnsVisible: false });
		} else {
			items = [{ relation: this.#relationOf(item), isNameVisible: true, areColumnsVisible: true }];
		}
		this.#namespaceItems.set(item, items);
		return items;
	}

	#fullNamespace(select: Select): Item[] {
		return select.from.flatMap((item) => this.#namespaceOf(item));
	}

	#roleOf(node: AstNode): VisibleRelationRole {
		const info = this.#parents.get(node);
		return info?.parent.kind === 'merge' && info.field === 'source' ? 'mergeSource' : 'from';
	}

	#relationOf(item: FromItem): RelationInstance {
		const known = this.#relations.get(item);
		if (known !== undefined) return known;
		const alias = ('alias' in item ? item.alias?.name : null) ?? null;
		const role = this.#roleOf(item);
		let relation: RelationInstance;
		switch (item.kind) {
			case 'relation': {
				const resolution = this.#resolveRelation(item);
				const name = lastOf(item.name);
				const isTarget = this.#isTargetRelation(item);
				const schema = resolution.kind === 'relation' ? resolution.schema : null;
				relation = new RelationInstance(this, {
					kind: resolution.kind === 'cte' ? 'cte' : 'table',
					role: isTarget ? 'target' : role,
					name,
					schema,
					alias,
					referenceName: alias ?? name,
					node: item,
					schemaRelation: resolution.kind === 'relation' ? resolution.relation : null,
				});
				break;
			}
			case 'subquerySource':
				relation = new RelationInstance(this, { kind: 'subquery', role, name: null, schema: null, alias, referenceName: alias, node: item });
				break;
			case 'functionSource': {
				const name = item.function.kind === 'functionCall' ? lastOf(item.function.name) : this.#outputName(item.function);
				relation = new RelationInstance(this, { kind: 'function', role, name, schema: item.function.kind === 'functionCall' && item.function.name.length > 1 ? item.function.name[item.function.name.length - 2] : null, alias, referenceName: alias ?? name, node: item });
				break;
			}
			case 'rowsFrom':
				relation = new RelationInstance(this, { kind: 'function', role, name: null, schema: null, alias, referenceName: alias, node: item });
				break;
			case 'xmlTable':
			case 'jsonTable': {
				const name = item.kind === 'xmlTable' ? 'xmltable' : 'json_table';
				relation = new RelationInstance(this, { kind: 'tableFunction', role, name, schema: null, alias, referenceName: alias ?? name, node: item });
				break;
			}
			case 'join':
				relation = new RelationInstance(this, { kind: 'join', role, name: null, schema: null, alias, referenceName: alias, node: item });
				break;
		}
		this.#relations.set(item, relation);
		return relation;
	}

	#usingAliasRelation(join: Join, usingAlias: string): RelationInstance {
		const key = `using:${join.start}:${join.end}`;
		let relation = this.#rowRelations.get(key);
		if (relation === undefined) {
			relation = new RelationInstance(this, { kind: 'join', role: this.#roleOf(join), name: null, schema: null, alias: usingAlias, referenceName: usingAlias, node: join });
			this.#rowRelations.set(key, relation);
			this.#usingAliases.add(relation);
		}
		return relation;
	}

	#isTargetRelation(node: AstNode): boolean {
		const info = this.#parents.get(node);
		if (info === undefined) return false;
		return ((info.parent.kind === 'update' || info.parent.kind === 'delete') && info.field === 'table') || (info.parent.kind === 'merge' && info.field === 'target');
	}

	/** The target relation, or null for an UPDATE or DELETE whose list of tables holds its targets. */
	/**
	 * True for a table of the list of a MySQL UPDATE that a SET item changes, for a table that a MySQL DELETE names, and for
	 * the one table of a MySQL DELETE without names.
	 */
	#isListTarget(node: Relation): boolean {
		let info = this.#parents.get(node);
		while (info !== undefined && info.parent.kind === 'join') info = this.#parents.get(info.parent);
		if (info === undefined) return false;
		const owner = info.parent;
		if (owner.kind === 'update' && info.field === 'tables' && targetOf(owner) === null) {
			const relation = this.#relationOf(node);
			return owner.assignments.some((item) => {
				if (!('target' in item) || item.target.kind !== 'assignmentTarget') return false;
				const result = this.resolve(item.target);
				return result.kind === 'column' && result.relation === relation;
			});
		}
		if (owner.kind !== 'delete' || info.field !== 'from' || !('targets' in owner)) return false;
		if (owner.targets.length === 0) return true;
		const relation = this.#relationOf(node);
		return owner.targets.some((target) => (target.name.length === 1 ? this.#isSame(relation.referenceName, target.name[0]) : relation.alias === null && this.#isSame(relation.name, lastOf(target.name)) && this.#isSame(relation.schema, target.name[0])));
	}

	#targetRelation(query: Insert | Merge): RelationInstance;
	#targetRelation(query: Insert | Update | Delete | Merge): RelationInstance | null;
	#targetRelation(query: Insert | Update | Delete | Merge): RelationInstance | null {
		if (query.kind === 'update' || query.kind === 'delete') {
			const target = targetOf(query);
			return target === null ? null : this.#relationOf(target);
		}
		if (query.kind === 'merge') return this.#relationOf(query.target);
		const known = this.#relations.get(query);
		if (known !== undefined) return known;
		const resolution = this.#resolveRelation(query);
		const name = lastOf(query.table.name);
		const relation = new RelationInstance(this, {
			kind: 'table',
			role: 'target',
			name,
			schema: resolution.kind === 'relation' ? resolution.schema : null,
			alias: 'alias' in query ? query.alias : null,
			referenceName: ('alias' in query ? query.alias : null) ?? name,
			node: query,
			schemaRelation: resolution.kind === 'relation' ? resolution.relation : null,
		});
		this.#relations.set(query, relation);
		return relation;
	}

	#targetItem(query: Insert | Merge): Item {
		return { relation: this.#targetRelation(query), isNameVisible: true, areColumnsVisible: true };
	}

	#targetItems(query: Insert | Update | Delete | Merge): Item[] {
		const relation = this.#targetRelation(query);
		return relation === null ? [] : [{ relation, isNameVisible: true, areColumnsVisible: true }];
	}

	/**
	 * ON DUPLICATE KEY UPDATE sees the target, the row alias, and the FROM items of an INSERT ... SELECT whose query is one
	 * select without GROUP BY.
	 */
	#duplicateKeyItems(insert: Insert): Item[] {
		const items = [this.#targetItem(insert)];
		if ('rowAlias' in insert && insert.rowAlias !== null) items.push(this.#rowItem(insert, 'excluded', insert.rowAlias.name));
		const query = insert.query;
		if (query?.kind === 'select' && query.groupBy.length === 0) items.push(...this.#fullNamespace(query));
		return items;
	}

	/** `excluded`, `old` or `new`: a row of the target. The columns of `excluded` are visible without its name, as in Postgres. */
	#rowItem(query: Insert | Update | Delete | Merge, kind: 'excluded' | 'old' | 'new', name: string): Item {
		const key = `${kind}:${name}:${query.start}:${query.end}`;
		let relation = this.#rowRelations.get(key);
		if (relation === undefined) {
			relation = new RelationInstance(this, { kind, role: 'target', name, schema: null, alias: null, referenceName: name, node: query });
			this.#rowRelations.set(key, relation);
		}
		return { relation, isNameVisible: true, areColumnsVisible: kind === 'excluded' && this.#rules.areExcludedColumnsVisible };
	}

	/** RETURNING sees `old` and `new`, by the names of `WITH (OLD AS o, NEW AS n)` or by their own names when no other relation has them. */
	#withReturningRows(query: Insert | Update | Delete | Merge, items: readonly Item[]): Item[] {
		const result = [...items];
		if (!this.#rules.hasReturningRows) return result;
		const aliases = 'returning' in query && query.returning !== null && 'aliases' in query.returning ? query.returning.aliases : [];
		for (const row of ['old', 'new'] as const) {
			const alias = aliases.find((item) => item.row === row);
			if (alias !== undefined) result.push(this.#rowItem(query, row, alias.name));
			else if (!items.some((item) => item.isNameVisible && this.#isSame(item.relation.referenceName, row))) result.push(this.#rowItem(query, row, row));
		}
		return result;
	}

	// Columns.

	columnListOf(relation: RelationInstance): ColumnList {
		const known = this.#columnLists.get(relation);
		if (known !== undefined) return known;
		if (this.#computing.has(relation)) return unknownList;
		this.#computing.add(relation);
		let list: ColumnList;
		try {
			list = this.#computeColumnList(relation);
		} finally {
			this.#computing.delete(relation);
		}
		this.#columnLists.set(relation, list);
		return list;
	}

	#computeColumnList(relation: RelationInstance): ColumnList {
		const node = relation.node;
		switch (relation.kind) {
			case 'excluded':
			case 'old':
			case 'new': {
				if (relation.kind === 'excluded' && node.kind === 'insert' && 'rowAlias' in node && node.rowAlias !== null) {
					// A row alias names the inserted columns, and its column list renames them.
					const written = node.columns.length > 0 ? node.columns.map((column) => column.name) : node.assignments.map((assignment) => assignment.target.name);
					const names = node.rowAlias.columns.length > 0 ? node.rowAlias.columns : written;
					if (names.length > 0) return completeList(entriesOf(relation, names));
				}
				const targetRelation = this.#targetRelation(node as Insert | Update | Delete | Merge);
				if (targetRelation === null) return unknownList;
				const target = this.columnListOf(targetRelation);
				return { ...target, entries: entriesOf(relation, target.entries.map((entry) => entry.name)) };
			}
			case 'table': {
				const schemaRelation = relation.schemaRelation;
				const names = schemaRelation === null ? [] : schemaRelation.columns.map((column) => column.name);
				let base = schemaRelation === null ? unknownList : completeList(entriesOf(relation, names));
				if (schemaRelation?.isPartial === true) base = { ...base, isComplete: false, prefix: 0 };
				else if (schemaRelation?.isColumnOrderKnown === false) base = { ...base, prefix: 0 };
				return node.kind === 'relation' ? renameColumns(base, aliasColumnsOf(node.alias), relation) : base;
			}
			case 'cte': {
				const item = node as Relation;
				const resolution = this.#resolveRelation(item);
				const names = resolution.kind === 'cte' ? this.#commonTableExpressionColumns(resolution.definition) : unknownList;
				return renameColumns(this.#asColumnsOf(relation, names), aliasColumnsOf(item.alias), relation);
			}
			case 'subquery': {
				const item = node as FromItem & { readonly kind: 'subquerySource' };
				return renameColumns(this.#asColumnsOf(relation, this.#outputsOf(item.query)), aliasColumnsOf(item.alias), relation);
			}
			case 'function':
				return this.#functionColumns(relation, node as FunctionSource | RowsFrom);
			case 'tableFunction': {
				const item = node as FromItem & { readonly kind: 'xmlTable' | 'jsonTable' };
				const names = item.kind === 'xmlTable' ? item.columns.map((column) => column.name) : jsonTableColumnNames(item.columns);
				return renameColumns(completeList(entriesOf(relation, names)), item.alias?.columns ?? [], relation);
			}
			case 'join':
				return this.#usingAliases.has(relation) ? this.#usingColumns(node as Join) : this.#joinColumns(relation, node as Join);
		}
	}

	#asColumnsOf(relation: RelationInstance, list: ColumnList): ColumnList {
		return { ...list, entries: list.entries.map((entry) => ({ name: entry.name, relation, column: entry.name, mergedWith: [], target: null })) };
	}

	#functionColumns(relation: RelationInstance, item: FunctionSource | RowsFrom): ColumnList {
		const ownDefinitions = 'columnDefinitions' in item ? item.columnDefinitions : [];
		const hasOrdinality = 'hasOrdinality' in item && item.hasOrdinality;
		const definitionLists = item.kind === 'functionSource' ? [ownDefinitions] : item.functions.map((call) => call.columnDefinitions);
		const hasAllDefinitions = item.kind === 'functionSource' ? ownDefinitions.length > 0 : item.functions.every((call) => call.columnDefinitions.length > 0) || ownDefinitions.length > 0;
		const aliasColumns = aliasColumnsOf(item.alias);
		if (!hasAllDefinitions) {
			const known = aliasColumns.length === 0 && hasOrdinality ? [{ name: 'ordinality', relation, column: 'ordinality', mergedWith: [], target: null }] : [];
			return renameColumns({ entries: known, isComplete: false, prefix: 0 }, aliasColumns, relation);
		}
		const names = (item.kind === 'rowsFrom' && ownDefinitions.length > 0 ? [ownDefinitions] : definitionLists).flatMap((list) => list.map((column) => column.name));
		if (hasOrdinality) names.push('ordinality');
		return renameColumns(completeList(entriesOf(relation, names)), aliasColumns, relation);
	}

	#joinColumns(relation: RelationInstance, join: Join): ColumnList {
		const left = this.columnListOf(this.#relationOf(join.left));
		const right = this.columnListOf(this.#relationOf(join.right));
		let using: readonly string[] | null = join.using;
		if (join.isNatural) {
			const rightNames = new Set(right.entries.map((entry) => this.#rules.columnKey(entry.name)));
			const leftNames = new Map<string, string>();
			for (const entry of left.entries) if (rightNames.has(this.#rules.columnKey(entry.name))) leftNames.set(this.#rules.columnKey(entry.name), entry.name);
			using = left.isComplete && right.isComplete ? [...leftNames.values()] : null;
		}
		let list: ColumnList;
		if (using === null) {
			list = unknownList;
		} else {
			// Postgres rejects a USING name that one side does not have, so such a name gives no column.
			const usable = using.filter((name) => (!left.isComplete || left.entries.some((entry) => this.#isSameColumn(entry.name, name))) && (!right.isComplete || right.entries.some((entry) => this.#isSameColumn(entry.name, name))));
			const usingNames = new Set(usable.map((name) => this.#rules.columnKey(name)));
			const merged = usable.map((name): Entry => {
				const fromLeft = left.entries.find((entry) => this.#isSameColumn(entry.name, name));
				const fromRight = right.entries.find((entry) => this.#isSameColumn(entry.name, name));
				const [first, second] = join.joinType === 'right' ? [fromRight, fromLeft] : [fromLeft, fromRight];
				const main = first ?? second;
				const others = [first === main ? second : undefined].filter((entry) => entry !== undefined).map((entry) => entry.relation);
				return { name, relation: main?.relation ?? relation, column: main?.column ?? name, mergedWith: others, target: null };
			});
			const rest = [...left.entries.filter((entry) => !usingNames.has(this.#rules.columnKey(entry.name))), ...right.entries.filter((entry) => !usingNames.has(this.#rules.columnKey(entry.name)))];
			const isComplete = left.isComplete && right.isComplete;
			const isLeftOrdered = left.isComplete && left.prefix === left.entries.length;
			const isOrdered = isComplete && isLeftOrdered && right.prefix === right.entries.length;
			list = { entries: [...merged, ...rest], isComplete, prefix: isOrdered ? merged.length + rest.length : merged.length + (isLeftOrdered ? left.entries.length - usable.length : 0) };
		}
		return renameColumns(list, aliasColumnsOf('alias' in join ? join.alias : null), relation);
	}

	/** The alias of `JOIN ... USING (...) AS name` has only the merged columns. */
	#usingColumns(join: Join): ColumnList {
		const joined = this.columnListOf(this.#relationOf(join));
		return completeList(joined.entries.slice(0, join.using.length).map((entry, index) => ({ ...entry, name: join.using[index] })));
	}

	#commonTableExpressionColumns(definition: CommonTableExpression | CreateView): ColumnList {
		if (definition.kind === 'createView') return completeList(definition.columns.map((name) => ({ name, relation: outputRelation, column: name, mergedWith: [], target: null })));
		const base = this.#outputsOf(definition.query);
		const renamed = definition.columns.length === 0 ? base : this.#renameOutputs(base, definition.columns);
		const extra: string[] = [];
		if ('search' in definition && definition.search !== null) extra.push(definition.search.sequenceColumn);
		if ('cycle' in definition && definition.cycle !== null) extra.push(definition.cycle.markColumn, definition.cycle.pathColumn);
		if (extra.length === 0) return renamed;
		const entries = [...renamed.entries, ...extra.map((name) => ({ name, relation: outputRelation, column: name, mergedWith: [], target: null }))];
		return { entries, isComplete: renamed.isComplete, prefix: renamed.isComplete && renamed.prefix === renamed.entries.length ? entries.length : renamed.prefix };
	}

	#renameOutputs(list: ColumnList, names: readonly string[]): ColumnList {
		if (list.isComplete && list.prefix >= names.length) return completeList(list.entries.map((entry, index) => (index < names.length ? { ...entry, name: names[index] } : entry)));
		const entries = names.map((name, index) => (index < list.prefix ? { ...list.entries[index], name } : { name, relation: outputRelation, column: name, mergedWith: [], target: null }));
		for (let index = names.length; index < list.prefix; index++) entries.push(list.entries[index]);
		return { entries, isComplete: false, prefix: entries.length };
	}

	// Outputs.

	#outputsOf(query: QueryNode): ColumnList {
		let current: QueryNode = query;
		while (current.kind === 'setOperation' || current.kind === 'parenthesizedQuery') current = current.kind === 'setOperation' ? current.left : current.query;
		const known = this.#outputs.get(current);
		if (known !== undefined) return known;
		if (this.#computing.has(current)) return unknownList;
		this.#computing.add(current);
		let list: ColumnList;
		try {
			list = this.#computeOutputs(current);
		} finally {
			this.#computing.delete(current);
		}
		this.#outputs.set(current, list);
		return list;
	}

	#computeOutputs(query: Exclude<QueryNode, SetOperation | NodeOfKind<'parenthesizedQuery'>>): ColumnList {
		if (query.kind === 'values') {
			const count = query.rows[0]?.length ?? 0;
			return completeList(Array.from({ length: count }, (_, index) => ({ name: this.#rules.valuesColumnName(index), relation: outputRelation, column: this.#rules.valuesColumnName(index), mergedWith: [], target: null })));
		}
		let targets: readonly Target[];
		let starItems: () => readonly Item[];
		if (query.kind === 'select') {
			targets = query.targets;
			starItems = () => this.#fullNamespace(query);
		} else {
			if (!('returning' in query) || query.returning === null) return completeList([]);
			targets = query.returning.targets;
			const list = joinedItemsOf(query);
			starItems = () => [...this.#targetItems(query), ...list.flatMap((item) => this.#namespaceOf(item))];
		}
		const entries: Entry[] = [];
		let isComplete = true;
		let prefix = -1;
		/** The first position whose column is not known, because a list of all names had no order. */
		let orderedLength = -1;
		const markIncomplete = (): void => {
			if (isComplete) prefix = orderedLength >= 0 ? orderedLength : entries.length;
			isComplete = false;
		};
		for (const target of targets) {
			const expression = target.expression;
			if (expression.kind === 'allColumns') {
				const items = expression.qualifier.length === 0 ? starItems().filter((item) => item.areColumnsVisible) : this.#starRelation(expression);
				if (items === null) {
					markIncomplete();
					continue;
				}
				for (const item of items) {
					const list = this.columnListOf(item.relation);
					if (!list.isComplete) markIncomplete();
					else if (list.prefix < list.entries.length && orderedLength < 0) orderedLength = entries.length + list.prefix;
					for (const entry of list.entries) entries.push({ ...entry, target: null });
				}
			} else if (expression.kind === 'indirection' && expression.path[expression.path.length - 1]?.kind === 'allFieldsSelection') {
				markIncomplete();
			} else if (target.alias === null && expression.kind !== 'columnReference' && this.#rules.isOutputNameFromText) {
				markIncomplete();
			} else {
				entries.push({ name: target.alias ?? this.#outputName(expression), relation: outputRelation, column: '', mergedWith: [], target });
			}
		}
		return { entries, isComplete, prefix: isComplete ? (orderedLength >= 0 ? orderedLength : entries.length) : prefix };
	}

	/** The items of `t.*`, or null when the name does not give one item. */
	#starRelation(expression: AllColumns): Item[] | null {
		const found = this.#lookupQualifier(this.#chainOf(expression), expression.qualifier);
		return found.kind === 'item' ? [found.item] : null;
	}

	#outputName(expression: Expression): string {
		return this.#figureName(expression)[0] ?? this.#rules.unnamedColumn;
	}

	/** The column name that Postgres gives to an expression, with the strength of the choice as in `FigureColnameInternal`. */
	#figureName(expression: Expression): [string | null, number] {
		switch (expression.kind) {
			case 'columnReference':
				return [lastOf(expression.name), 2];
			case 'allColumns':
				return expression.qualifier.length > 0 ? [lastOf(expression.qualifier), 2] : [null, 0];
			case 'indirection':
				for (let index = expression.path.length - 1; index >= 0; index--) {
					const step = expression.path[index];
					if (step.kind === 'fieldSelection') return [step.name, 2];
				}
				return this.#figureName(expression.base);
			case 'functionCall':
				return [lastOf(expression.name), 2];
			case 'cast': {
				const inner = this.#figureName(expression.expression);
				return inner[1] <= 1 ? [typeof expression.type.name === 'string' ? expression.type.name : lastOf(expression.type.name), 1] : inner;
			}
			case 'treat':
				return [lastOf(expression.type.name), 2];
			case 'collate':
				return this.#figureName(expression.expression);
			case 'case': {
				const inner: [string | null, number] = expression.defaultResult === null ? [null, 0] : this.#figureName(expression.defaultResult);
				return inner[1] <= 1 ? ['case', 1] : inner;
			}
			case 'scalarSubquery': {
				const first = this.#outputsOf(expression.query).entries[0];
				return first === undefined ? [null, 0] : [first.name, 2];
			}
			default: {
				const name = this.#rules.expressionName(expression);
				return name === undefined ? [null, 0] : [name, 2];
			}
		}
	}

	// Lookup.

	/** A table has system columns, and so do the rows `old` and `new` of a table. A view, a join and `excluded` have none. */
	#isSystemColumnOf(relation: RelationInstance, name: string): boolean {
		if (!this.#rules.systemColumns.has(this.#rules.columnKey(name))) return false;
		const table = relation.kind === 'old' || relation.kind === 'new' ? this.#targetRelation(relation.node as Insert | Update | Delete | Merge) : relation;
		return table !== null && table.kind === 'table' && table.schemaRelation !== null && table.schemaRelation.kind !== 'view' && table.schemaRelation.hasSystemColumns !== false;
	}

	/** True when `name(row)` may be a function of the database, so that `t.name` is no error although `t` has no column `name`. */
	#mayBeRowFunction(name: string): boolean {
		if (!this.#rules.canCallFunctionWithRow) return false;
		if (this.#schema === undefined) return true;
		for (const schemaName of this.#searchPath) {
			const namespace = this.#namespaces.get(this.#rules.nameKey(schemaName));
			if (namespace === undefined) {
				if (this.#isSame(schemaName, this.#rules.catalogSchema) ? this.#rules.rowFunctionNames.has(this.#rules.nameKey(name)) : true) return true;
			} else if (namespace.functions === undefined || namespace.functions.some((schemaFunction) => this.#isSame(schemaFunction.name, name))) {
				return true;
			}
		}
		return false;
	}

	#lookupQualifier(chain: Chain | null, qualifier: QualifiedName): { kind: 'item'; item: Item } | { kind: 'ambiguous'; items: Item[] } | { kind: 'unknown'; items: Item[] } | { kind: 'none' } {
		if (qualifier.length === 0 || qualifier.length > 3) return { kind: 'none' };
		const name = lastOf(qualifier);
		const schema = qualifier.length >= 2 ? qualifier[qualifier.length - 2] : null;
		for (let current = chain; current !== null; current = current.outer) {
			if (current.level.isOpaque) return { kind: 'unknown', items: [] };
			const matches: Item[] = [];
			const possible: Item[] = [];
			for (const item of current.level.items) {
				if (!item.isNameVisible) continue;
				const relation = item.relation;
				if (schema === null) {
					if (this.#isSame(relation.referenceName, name)) matches.push(item);
				} else if (relation.kind === 'table' && relation.alias === null && this.#isSame(relation.name, name)) {
					if (this.#isSame(relation.schema, schema)) matches.push(item);
					else if (relation.schema === null) possible.push(item);
				}
			}
			if (matches.length > 1) return { kind: 'ambiguous', items: matches };
			if (possible.length > 0) return { kind: 'unknown', items: [...matches, ...possible] };
			if (matches.length === 1) return qualifier.length === 3 ? { kind: 'unknown', items: matches } : { kind: 'item', item: matches[0] };
		}
		return { kind: 'none' };
	}

	#columnIn(item: Item, name: string, fields: readonly string[], isQualified: boolean): ColumnResolution | null {
		const relation = item.relation;
		const list = this.columnListOf(relation);
		const matches = list.entries.filter((entry) => this.#isSameColumn(entry.name, name));
		if (matches.length > 1) return { kind: 'ambiguous', candidates: [relation], targets: [] };
		if (matches.length === 1 && list.isComplete) {
			const [entry] = matches;
			return { kind: 'column', relation: entry.relation, column: entry.column, fields, isSystemColumn: false, mergedWith: entry.mergedWith };
		}
		if (this.#isSystemColumnOf(relation, name)) return { kind: 'column', relation, column: name, fields, isSystemColumn: true, mergedWith: [] };
		if (relation.kind === 'join' && !isQualified && this.#rules.areSystemColumnsVisibleThroughJoins && this.#rules.systemColumns.has(this.#rules.columnKey(name))) {
			const tables = this.#namespaceOf(relation.node as Join).filter((inner) => this.#isSystemColumnOf(inner.relation, name));
			if (tables.length === 1) return { kind: 'column', relation: tables[0].relation, column: name, fields, isSystemColumn: true, mergedWith: [] };
			if (tables.length > 1) return { kind: 'ambiguous', candidates: tables.map((inner) => inner.relation), targets: [] };
		}
		if (!list.isComplete) return matches.length === 1 || isQualified ? { kind: 'unknown', candidates: [relation] } : null;
		if (isQualified) return this.#mayBeRowFunction(name) ? { kind: 'unknown', candidates: [relation] } : { kind: 'unresolved', relation };
		return null;
	}

	#fieldsAfter(reference: AstNode): string[] {
		const info = this.#parents.get(reference);
		if (info === undefined || info.parent.kind !== 'indirection' || info.field !== 'base') return [];
		return info.parent.path.filter((step) => step.kind === 'fieldSelection').map((step) => step.name);
	}

	#resolveColumnReference(reference: ColumnReference): ColumnResolution {
		return this.#resolveParts(reference, reference.name, this.#fieldsAfter(reference), this.#chainOf(reference), true);
	}

	/** A name of the written parts. `canBeOutput` is false for a name that cannot mean an output column, such as a SET target. */
	#resolveParts(reference: AstNode, parts: QualifiedName, fields: readonly string[], chain: Chain | null, canBeOutput: boolean): ColumnResolution {
		if (parts.length === 1) {
			const output = canBeOutput ? this.#resolveOutputName(reference, parts[0], chain) : null;
			if (output !== null) return output;
			return this.#resolveUnqualified(reference, parts[0], fields, chain, false);
		}
		if (parts.length > 4) return { kind: 'unresolved', relation: null };
		const qualifier = parts.length === 4 ? parts.slice(0, 3) : parts.slice(0, -1);
		const found = this.#lookupQualifier(chain, parts.length === 4 ? qualifier.slice(1) : qualifier);
		if (found.kind === 'none') return { kind: 'unresolved', relation: null };
		if (found.kind === 'ambiguous') return { kind: 'ambiguous', candidates: found.items.map((item) => item.relation), targets: [] };
		if (found.kind === 'unknown') return { kind: 'unknown', candidates: found.items.map((item) => item.relation) };
		this.#boundTo.set(reference, found.item.relation);
		const result = this.#columnIn(found.item, lastOf(parts), fields, true) as ColumnResolution;
		return parts.length === 4 && result.kind === 'column' ? { kind: 'unknown', candidates: [found.item.relation] } : result;
	}

	#resolveUnqualified(reference: AstNode, name: string, fields: readonly string[], chain: Chain | null, isLocal: boolean): ColumnResolution {
		for (let current = chain; current !== null; current = current.outer) {
			if (current.level.isOpaque) return { kind: 'unknown', candidates: [] };
			const output = isLocal ? null : this.#outputNameInExpression(reference, name, current.level.query);
			if (output?.isFirst === true) return output.resolution;
			const found: { item: Item; result: ColumnResolution }[] = [];
			const incomplete: RelationInstance[] = [];
			for (const item of current.level.items) {
				if (!item.areColumnsVisible) continue;
				const result = this.#columnIn(item, name, fields, false);
				if (result !== null) found.push({ item, result });
				if (!this.columnListOf(item.relation).isComplete) incomplete.push(item.relation);
			}
			const certain = found.filter((match) => match.result.kind === 'column' || match.result.kind === 'ambiguous');
			if (certain.length > 1 || certain.some((match) => match.result.kind === 'ambiguous')) {
				return { kind: 'ambiguous', candidates: [...new Set(certain.map((match) => match.item.relation))], targets: [] };
			}
			if (incomplete.length > 0) return { kind: 'unknown', candidates: [...new Set([...certain.map((match) => match.item.relation), ...incomplete])] };
			if (certain.length === 1) {
				this.#boundTo.set(reference, certain[0].item.relation);
				return certain[0].result;
			}
			if (isLocal) return { kind: 'unresolved', relation: null };
			if (output !== null) return output.resolution;
		}
		if (!this.#rules.hasWholeRowReferences) return { kind: 'unresolved', relation: null };
		// A name that is no column can be a whole-row reference to a relation.
		const found = this.#lookupQualifier(chain, [name]);
		if (found.kind === 'item') {
			this.#boundTo.set(reference, found.item.relation);
			return { kind: 'wholeRow', relation: found.item.relation };
		}
		if (found.kind === 'ambiguous') return { kind: 'ambiguous', candidates: found.items.map((item) => item.relation), targets: [] };
		if (found.kind === 'unknown') return { kind: 'unknown', candidates: found.items.map((item) => item.relation) };
		return { kind: 'unresolved', relation: null };
	}

	/**
	 * The output column of the select with the name, when the dialect lets the field of the select that holds the reference
	 * name it. `isFirst` is true when the output column counts before the columns of the relations.
	 */
	#outputNameInExpression(reference: AstNode, name: string, query: QueryNode | null): { readonly resolution: ColumnResolution; readonly isFirst: boolean } | null {
		if (query === null || query.kind !== 'select') return null;
		let child = reference;
		let info = this.#parents.get(child);
		let isInSubquery = false;
		while (info !== undefined && info.parent !== query) {
			if (queryKinds.has(info.parent.kind)) isInSubquery = true;
			child = info.parent;
			info = this.#parents.get(child);
		}
		if (info === undefined) return null;
		const visibility = this.#rules.outputNameVisibility(info.field, isInSubquery);
		if (visibility === 'none') return null;
		const target = query.targets.find((item) => this.#isSameColumn(item.alias, name));
		return target === undefined ? null : { resolution: { kind: 'output', query, column: name, target }, isFirst: visibility === 'beforeColumns' };
	}

	/**
	 * A bare name as an item of ORDER BY or DISTINCT ON means an output column first, and as an item of GROUP BY an input column first.
	 * The ORDER BY of a set operation or of VALUES sees only the output columns. Returns null when the name is no output column.
	 */
	#resolveOutputName(reference: AstNode, name: string, chain: Chain | null): ColumnResolution | null {
		const info = this.#parents.get(reference);
		if (info === undefined) return null;
		let query: AstNode | undefined;
		let clause: 'orderBy' | 'groupBy' | undefined;
		if (info.parent.kind === 'sortItem' && info.field === 'expression') {
			const sortInfo = this.#parents.get(info.parent);
			if (sortInfo !== undefined && sortInfo.field === 'orderBy' && queryKinds.has(sortInfo.parent.kind)) [query, clause] = [sortInfo.parent, 'orderBy'];
		} else if (info.parent.kind === 'distinct') {
			query = this.#parents.get(info.parent)?.parent;
			clause = 'orderBy';
		} else if (info.parent.kind === 'select' && info.field === 'groupBy') {
			[query, clause] = [info.parent, 'groupBy'];
		} else if (info.parent.kind === 'rollup' || info.parent.kind === 'cube' || info.parent.kind === 'groupingSets') {
			let current: ParentInfo | undefined = info;
			while (current !== undefined && current.parent.kind !== 'select') current = this.#parents.get(current.parent);
			if (current !== undefined && current.field === 'groupBy') [query, clause] = [current.parent, 'groupBy'];
		}
		if (query === undefined || clause === undefined) return null;
		const queryNode = query as QueryNode;
		if (clause === 'groupBy') {
			const local = this.#resolveUnqualified(reference, name, [], chain, true);
			if (local.kind !== 'unresolved' && !(local.kind === 'ambiguous' && this.#rules.canOutputNameResolveAmbiguousGroupName)) return local;
		}
		const outputs = this.#outputsOf(queryNode);
		const matches = outputs.entries.filter((entry) => this.#isSameColumn(entry.name, name));
		if (matches.length === 0) return null;
		if (matches.length > 1 && this.#rules.canOutputNameBeAmbiguous && new Set(matches.map((entry) => this.#outputKey(entry))).size > 1) return { kind: 'ambiguous', candidates: [], targets: matches.map((entry) => entry.target).filter((target) => target !== null) };
		return { kind: 'output', query: queryNode, column: name, target: matches[0].target };
	}

	/** Two output columns with one key are the same expression, so that ORDER BY of their name is not ambiguous. */
	#outputKey(entry: Entry): string {
		if (entry.target === null) return `column:${this.#relationKey(entry.relation)}:${entry.column}`;
		const expression = entry.target.expression;
		if (expression.kind === 'columnReference') {
			const result = this.resolve(expression);
			if (result.kind === 'column') return `column:${this.#relationKey(result.relation as RelationInstance)}:${result.column}`;
		}
		return `expression:${JSON.stringify(expression, withoutPositions)}`;
	}

	#relationKeys = new Map<RelationInstance, number>();

	#relationKey(relation: RelationInstance): number {
		let key = this.#relationKeys.get(relation);
		if (key === undefined) {
			key = this.#relationKeys.size;
			this.#relationKeys.set(relation, key);
		}
		return key;
	}

	#resolveAllColumns(reference: AllColumns): ColumnResolution {
		const chain = this.#chainOf(reference);
		if (reference.qualifier.length === 0) {
			for (let current = chain; current !== null; current = current.outer) {
				if (current.level.isOpaque) return { kind: 'unknown', candidates: [] };
				if (current.level.query === null) continue;
				return { kind: 'allColumns', relations: current.level.items.filter((item) => item.areColumnsVisible).map((item) => item.relation) };
			}
			return { kind: 'allColumns', relations: [] };
		}
		const found = this.#lookupQualifier(chain, reference.qualifier);
		if (found.kind === 'item') {
			this.#boundTo.set(reference, found.item.relation);
			return { kind: 'allColumns', relations: [found.item.relation] };
		}
		if (found.kind === 'ambiguous') {
			if (!this.#rules.canStarQualifierBeAmbiguous) return { kind: 'allColumns', relations: [found.items[0].relation] };
			return { kind: 'ambiguous', candidates: found.items.map((item) => item.relation), targets: [] };
		}
		if (found.kind === 'unknown') return { kind: 'unknown', candidates: found.items.map((item) => item.relation) };
		return { kind: 'unresolved', relation: null };
	}

	#resolveAssignmentTarget(reference: AssignmentTarget): ColumnResolution {
		let current = this.#parents.get(reference);
		while (current !== undefined && !(current.parent.kind === 'insert' || current.parent.kind === 'update' || current.parent.kind === 'merge')) current = this.#parents.get(current.parent);
		if (current === undefined) return { kind: 'unknown', candidates: [] };
		const fields = 'indirection' in reference ? reference.indirection.filter((step) => step.kind === 'fieldSelection').map((step) => step.name) : [];
		const relation = this.#targetRelation(current.parent as Insert | Update | Merge);
		if (relation === null) return this.#resolveParts(reference, 'qualifier' in reference ? [...reference.qualifier, reference.name] : [reference.name], fields, this.#chainOf(reference), false);
		const list = this.columnListOf(relation);
		if (list.entries.some((entry) => this.#isSameColumn(entry.name, reference.name)) && list.isComplete) return { kind: 'column', relation, column: reference.name, fields, isSystemColumn: false, mergedWith: [] };
		if (this.#isSystemColumnOf(relation, reference.name)) return { kind: 'column', relation, column: reference.name, fields, isSystemColumn: true, mergedWith: [] };
		return list.isComplete ? { kind: 'unresolved', relation } : { kind: 'unknown', candidates: [relation] };
	}

	#resolveWindow(reference: WindowReference | WindowSpecification): WindowResolution {
		const name = reference.kind === 'windowReference' ? reference.name : reference.referenceName;
		if (name === null) return { kind: 'unresolved' };
		let child: AstNode = reference;
		let info = this.#parents.get(child);
		while (info !== undefined && info.parent.kind !== 'select') {
			child = info.parent;
			info = this.#parents.get(child);
		}
		if (info === undefined) return { kind: 'unresolved' };
		const select = info.parent as Select;
		const windows = info.field === 'windows' ? select.windows.slice(0, info.index ?? 0) : select.windows;
		const definition = windows.find((window) => this.#isSameColumn(window.name, name));
		return definition === undefined ? { kind: 'unresolved' } : { kind: 'window', definition };
	}

	// Relations of the database.

	#resolveRelation(node: Relation | Insert): RelationResolution {
		const name = node.kind === 'insert' ? node.table.name : node.name;
		if (node.kind === 'relation' && name.length === 1 && !this.#isTargetRelation(node)) {
			for (let current = this.#chainOf(node); current !== null; current = current.outer) {
				const definition = current.level.commonTableExpressions.find((entry) => this.#isSame(entry.name, name[0]));
				if (definition !== undefined) return { kind: 'cte', definition: definition.definition };
			}
		}
		return this.#lookupSchema(name);
	}

	#lookupSchema(name: QualifiedName): RelationResolution & { readonly kind: 'relation' } {
		const key = name.map((part) => this.#rules.nameKey(part)).join('\u0000');
		const known = this.#schemaLookups.get(key);
		if (known !== undefined) return known;
		const result = findRelation(this.#rules, name, this.#schema);
		this.#schemaLookups.set(key, result);
		return result;
	}

	// Public API.

	scopeOf(node: AstNode): QueryScope | null {
		let current: AstNode | undefined = node;
		while (current !== undefined && !queryKinds.has(current.kind)) current = this.#parents.get(current)?.parent;
		return current === undefined ? null : this.#scopeOfQuery(current as QueryNode);
	}

	#scopeOfQuery(query: QueryNode): QueryScope {
		const known = this.#scopes.get(query);
		if (known !== undefined) return known;
		const relations: RelationInstance[] = [];
		const add = (items: readonly Item[]): void => {
			for (const item of items) {
				if (item.relation.kind === 'join' && item.relation.referenceName === null) continue;
				if (!relations.includes(item.relation)) relations.push(item.relation);
			}
		};
		if (query.kind === 'select') add(this.#fullNamespace(query));
		if (query.kind === 'insert' || query.kind === 'update' || query.kind === 'delete' || query.kind === 'merge') {
			const list = joinedItemsOf(query);
			add([...this.#targetItems(query), ...list.flatMap((item) => this.#namespaceOf(item))]);
			relations.sort((left, right) => left.node.start - right.node.start);
			if (query.kind === 'insert' && (('onConflict' in query ? [query.onConflict] : 'upserts' in query ? query.upserts : []).some((clause) => clause?.action === 'update'))) add([this.#rowItem(query, 'excluded', 'excluded')]);
			if ('returning' in query && query.returning !== null) add(this.#withReturningRows(query, this.#targetItems(query)).slice(1));
		}
		const parentNode = this.#parents.get(query)?.parent;
		const scope = new QueryScopeInstance(query, relations, () => (parentNode === undefined ? null : this.scopeOf(parentNode)));
		this.#scopes.set(query, scope);
		return scope;
	}

	resolve(reference: ColumnReference | AllColumns | AssignmentTarget): ColumnResolution;
	resolve(reference: Relation | Insert): RelationResolution;
	resolve(reference: WindowReference | WindowSpecification): WindowResolution;
	resolve(reference: ColumnReference | AllColumns | AssignmentTarget | Relation | Insert | WindowReference | WindowSpecification): ColumnResolution | RelationResolution | WindowResolution {
		const known = this.#resolutions.get(reference);
		if (known !== undefined) return known;
		let result: ColumnResolution | RelationResolution | WindowResolution;
		switch (reference.kind) {
			case 'columnReference':
				result = this.#resolveColumnReference(reference);
				break;
			case 'allColumns':
				result = this.#resolveAllColumns(reference);
				break;
			case 'assignmentTarget':
				result = this.#resolveAssignmentTarget(reference);
				break;
			case 'relation':
			case 'insert':
				result = this.#resolveRelation(reference);
				break;
			default:
				result = this.#resolveWindow(reference);
		}
		this.#resolutions.set(reference, result);
		return result;
	}

	relations(): readonly RelationUsage[] {
		if (this.#usages !== undefined) return this.#usages;
		const usages = new Map<string, { usage: RelationUsage; access: Set<RelationAccess>; references: RelationReference[] }>();
		walk(this.statement, {
			enter: (node) => {
				if (node.kind !== 'relation' && node.kind !== 'insert') return;
				const resolution = this.resolve(node);
				if (resolution.kind !== 'relation') return;
				const access: RelationAccess = node.kind === 'insert' || this.#isTargetRelation(node) || this.#isListTarget(node) ? 'write' : 'read';
				const key = `${resolution.status}\u0000${this.#rules.nameKey(resolution.schema ?? '')}\u0000${this.#rules.nameKey(resolution.name)}`;
				let entry = usages.get(key);
				if (entry === undefined) {
					const accessList = new Set<RelationAccess>();
					const references: RelationReference[] = [];
					entry = { usage: { schema: resolution.schema, name: resolution.name, status: resolution.status, relation: resolution.relation, access: [], references }, access: accessList, references };
					usages.set(key, entry);
				}
				entry.access.add(access);
				entry.references.push({ node, access });
			},
		});
		this.#usages = [...usages.values()].map(({ usage, access }) => ({ ...usage, access: (['read', 'write'] as const).filter((item) => access.has(item)) }));
		return this.#usages;
	}

	referencesTo(target: CommonTableExpression | VisibleRelation | RelationUsage | { readonly schema?: string | null; readonly name: string }): AstNode[] {
		const found: AstNode[] = [];
		if (target instanceof RelationInstance) {
			walk(this.statement, {
				enter: (node) => {
					if (node.kind !== 'columnReference' && node.kind !== 'allColumns') return;
					const result = this.resolve(node);
					const isMatch =
						this.#boundTo.get(node) === target ||
						(result.kind === 'column' && (result.relation === target || result.mergedWith.includes(target))) ||
						(result.kind === 'wholeRow' && result.relation === target) ||
						(result.kind === 'allColumns' && result.relations.includes(target));
					if (isMatch) found.push(node);
				},
			});
			return found;
		}
		if ('kind' in target && target.kind === 'commonTableExpression') {
			walk(this.statement, {
				enter: (node) => {
					if (node.kind !== 'relation') return;
					const result = this.resolve(node);
					if (result.kind === 'cte' && result.definition === target) found.push(node);
				},
			});
			return found;
		}
		const wanted = target as { readonly schema?: string | null; readonly name: string };
		for (const usage of this.relations()) {
			if (usage === target || (this.#isSame(usage.name, wanted.name) && (wanted.schema === undefined || this.#isSame(usage.schema, wanted.schema)))) found.push(...usage.references.map((reference) => reference.node));
		}
		return found.sort((left, right) => left.start - right.start);
	}
}

const relationMaps = new WeakMap<NameRules, WeakMap<readonly SchemaRelation[], { readonly length: number; readonly map: Map<string, SchemaRelation> }>>();

/**
 * The relation of the list with the key, or undefined. The map of the keys of a list is built on its first lookup, and again
 * when the length of the list changes. The lists of a description are read-only, so the map stays correct.
 */
function relationByKey(rules: NameRules, relations: readonly SchemaRelation[], key: string): SchemaRelation | undefined {
	let maps = relationMaps.get(rules);
	if (maps === undefined) {
		maps = new WeakMap();
		relationMaps.set(rules, maps);
	}
	let known = maps.get(relations);
	if (known === undefined || known.length !== relations.length) {
		const map = new Map<string, SchemaRelation>();
		for (const relation of relations) {
			const relationKey = rules.nameKey(relation.name);
			if (!map.has(relationKey)) map.set(relationKey, relation);
		}
		known = { length: relations.length, map };
		maps.set(relations, known);
	}
	return known.map.get(key);
}

/**
 * Looks up a relation name in the schema description, as the dialect does for a table name.
 * The result is `missing` only when the description proves it: every schema that the lookup searches is described and complete.
 * A schema that the description does not hold is not proof, and neither is a name with a database, such as `db.public.users`.
 */
export function findRelation(rules: NameRules, name: QualifiedName, schema: SchemaDescription | undefined): RelationResolution & { readonly kind: 'relation' } {
	const relationName = lastOf(name);
	const schemaName = name.length >= 2 ? name[name.length - 2] : null;
	const result = (status: 'found' | 'missing' | 'unknown', resultSchema: string | null, relation: SchemaRelation | null = null) => ({ kind: 'relation' as const, status, schema: resultSchema, name: relationName, relation });
	if (schema === undefined || name.length > 2) return result('unknown', schemaName);
	const relationKey = rules.nameKey(relationName);
	const relationIn = (namespace: SchemaNamespace): SchemaRelation | undefined => relationByKey(rules, namespace.relations, relationKey);
	const namespaceOf = (name: string): SchemaNamespace | undefined => schema.schemas.find((item) => isSameName(rules, item.name, name));
	const { catalogSchema } = rules;
	const isCatalogName = rules.catalogRelationName.test(relationKey);
	if (schemaName !== null) {
		const namespace = namespaceOf(schemaName);
		const relation = namespace === undefined ? undefined : relationIn(namespace);
		if (relation !== undefined) return result('found', schemaName, relation);
		const isCovered = namespace !== undefined && namespace.isPartial !== true && !(isCatalogName && catalogSchema === null);
		return result(isCovered ? 'missing' : 'unknown', schemaName);
	}
	// The catalog schema is searched first. Its relation names have a pattern, so a description without it covers the other names.
	const isCatalogCovered = isCatalogName ? catalogSchema !== null && namespaceOf(catalogSchema) !== undefined : true;
	if (schema.isSearchPathKnown === false) {
		const found = schema.schemas.filter((namespace) => relationIn(namespace) !== undefined);
		if (found.length === 1) return result('found', found[0].name, relationIn(found[0]) as SchemaRelation);
		const isComplete = found.length === 0 && isCatalogCovered && schema.isPartial !== true && schema.schemas.every((namespace) => namespace.isPartial !== true);
		return result(isComplete ? 'missing' : 'unknown', null);
	}
	let isCovered = isCatalogCovered;
	for (const searched of searchedSchemasOf(rules, schema)) {
		const namespace = namespaceOf(searched);
		if (namespace === undefined) {
			if (!isSameName(rules, searched, catalogSchema) || !isCatalogCovered) isCovered = false;
			continue;
		}
		const relation = relationIn(namespace);
		if (relation !== undefined) return result('found', searched, relation);
		if (namespace.isPartial === true) isCovered = false;
	}
	return result(isCovered ? 'missing' : 'unknown', null);
}

/**
 * Reads what the names of a statement mean, with the name rules of the dialect. The schema description gives the columns of the tables.
 * Without it, a name that depends on the columns of a table gives `unknown`. A statement of any kind works.
 * For a statement that is no query or view, the result covers the queries inside it.
 */
export function analyze(rules: NameRules, statement: AstNode, options: AnalyzeOptions = {}): NameAnalysis {
	return new Analysis(rules, statement, options);
}
