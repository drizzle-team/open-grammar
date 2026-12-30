import type {
	ColumnDefinition,
	CreateTable,
	FromItem,
	FunctionParameter,
	InsertTarget,
	Relation,
	SelectStatement,
	SetItem,
	Statement,
	TableConstraint,
	TableLike,
} from '../ast/dialects.ts';
import type { QualifiedName } from '../ast/node.ts';
import type { NodeLike } from '../ast/walk.ts';
import type { NameRules, SchemaRelation } from '../names/index.ts';
import type { DialectParser } from '../parser/parse.ts';
import type { ParsedStatement } from '../parser/types.ts';
import type { KnowledgeDialect, KnowledgeOrigin, SessionNameKind } from './types.ts';

export interface Reference {
	readonly schema?: string;
	readonly name: string;
}

/** A column of a definition, or all columns of a relation or a composite type at that point of the text. */
export type ColumnSource = { readonly name: string; readonly type?: string } | {
	readonly copy: Reference;
	readonly from: 'relation' | 'type';
};

export type Category = 'relation' | 'type' | 'function';

/** One fact of a statement. The facts of all statements are applied in text order. Facts hold no offsets. */
export type Operation =
	| {
		readonly kind: 'defineRelation';
		readonly target: Reference;
		readonly relationKind: SchemaRelation['kind'];
		readonly columns: readonly ColumnSource[];
		readonly isComplete: boolean;
		readonly hasSystemColumns?: false;
	}
	| { readonly kind: 'useRelation'; readonly target: Reference; readonly columns: readonly string[] }
	| { readonly kind: 'addColumn'; readonly target: Reference; readonly name: string; readonly type?: string }
	| { readonly kind: 'dropColumn'; readonly target: Reference; readonly name: string }
	| { readonly kind: 'renameColumn'; readonly target: Reference; readonly name: string; readonly newName: string }
	| { readonly kind: 'setColumnType'; readonly target: Reference; readonly name: string; readonly type: string }
	| { readonly kind: 'defineType'; readonly target: Reference; readonly attributes: readonly ColumnSource[] }
	| {
		readonly kind: 'defineFunction';
		readonly target: Reference;
		readonly signature: string;
		readonly isProcedure?: boolean;
	}
	| { readonly kind: 'useFunction'; readonly target: Reference }
	| { readonly kind: 'rename'; readonly category: Category; readonly target: Reference; readonly newName: string }
	| { readonly kind: 'move'; readonly category: Category; readonly target: Reference; readonly newSchema: string }
	| { readonly kind: 'drop'; readonly category: Category; readonly target: Reference }
	| { readonly kind: 'defineSchema'; readonly name: string }
	| { readonly kind: 'renameSchema'; readonly name: string; readonly newName: string }
	| { readonly kind: 'dropSchema'; readonly name: string }
	| {
		readonly kind: 'addSessionName';
		readonly category: SessionNameKind;
		readonly name: string;
		readonly origin: KnowledgeOrigin;
	}
	/** A null name removes all names of the category. */
	| { readonly kind: 'removeSessionName'; readonly category: SessionNameKind; readonly name: string | null };

/** The column names of a key, whose items are names or index elements, as a dialect writes them. An expression item has no name. */
function columnNamesOf(columns: readonly (string | { readonly column: string | null })[]): string[] {
	const names: string[] = [];
	for (const item of columns) {
		const name = typeof item === 'string' ? item : item.column;
		if (name !== null) names.push(name);
	}
	return names;
}

function referenceOf(name: QualifiedName, defaultSchema?: string): Reference | undefined {
	if (name.length === 0) return undefined;
	const last = name[name.length - 1];
	if (name.length >= 2) return { schema: name[name.length - 2], name: last };
	return defaultSchema !== undefined ? { schema: defaultSchema, name: last } : { name: last };
}

const relationObjectTypes: Readonly<Record<string, SchemaRelation['kind']>> = {
	table: 'table',
	view: 'view',
	materializedView: 'materialized view',
	foreignTable: 'foreign table',
	sequence: 'sequence',
};

function categoryOf(objectType: string): Category | undefined {
	if (relationObjectTypes[objectType] !== undefined) return 'relation';
	if (objectType === 'type' || objectType === 'domain') return 'type';
	if (
		objectType === 'function' || objectType === 'procedure' || objectType === 'routine' || objectType === 'aggregate'
	) return 'function';
	return undefined;
}

/** A node of the AST as plain data, for the walk over all fields. */
type AnyNode =
	& { readonly kind: string; readonly start: number; readonly end: number }
	& Readonly<Record<string, unknown>>;

function isNode(value: unknown): value is AnyNode {
	return typeof value === 'object' && value !== null && typeof (value as { kind?: unknown }).kind === 'string';
}

/**
 * The names that one query level makes visible: each qualifier maps to a real relation, or to null for a CTE, a subquery or a function.
 * The keys of the map and of the set are name keys of the dialect.
 */
interface Level {
	readonly names: Map<string, Reference | null>;
	/** The relation of a level whose FROM holds exactly one item, a real relation. */
	readonly single: Reference | null;
	/** The aliases of the select list. ORDER BY and GROUP BY can name them. */
	readonly outputNames: ReadonlySet<string>;
}

const emptyNames: ReadonlySet<string> = new Set();

/** Reads the facts of one statement from its AST. */
class AstReader {
	readonly text: string;
	readonly operations: Operation[] = [];
	readonly commonTableExpressions = new Set<string>();
	/** The column names of the CTEs. An unqualified column with one of these names can belong to a CTE. */
	readonly commonTableExpressionColumns = new Set<string>();
	/** The knowledge leaves out the calls of the functions of this schema. */
	readonly catalogSchema: string | null;
	readonly outputName: NameRules['outputName'];
	readonly isDatabaseSchema: boolean;
	readonly key: NameRules['nameKey'];
	readonly systemColumns: ReadonlySet<string>;
	readonly names: NameRules;
	isInRoutine = false;

	constructor(text: string, names: NameRules) {
		this.text = text;
		this.catalogSchema = names.catalogSchema;
		this.outputName = names.outputName;
		this.isDatabaseSchema = names.isDatabaseSchema;
		this.key = names.nameKey;
		this.systemColumns = names.systemColumns;
		this.names = names;
	}

	textOf(node: { readonly start: number; readonly end: number }): string {
		return this.text.slice(node.start, node.end).replace(/\s+/g, ' ');
	}

	use(target: Reference, columns: readonly string[] = []): void {
		this.operations.push({ kind: 'useRelation', target, columns });
	}

	isCommonTableExpression(name: QualifiedName): boolean {
		return name.length === 1 && this.commonTableExpressions.has(this.key(name[0]));
	}

	/** Also collects the output names of the CTEs and of the subqueries in FROM, because a correlated subquery can name them without a qualifier. */
	collectCommonTableExpressions(root: unknown): void {
		const pending: { value: unknown; isInSource: boolean }[] = [{ value: root, isInSource: false }];
		while (pending.length > 0) {
			const { value, isInSource } = pending.pop() as { value: unknown; isInSource: boolean };
			if (Array.isArray(value)) {
				for (const item of value) pending.push({ value: item, isInSource });
				continue;
			}
			if (!isNode(value)) continue;
			if (value.kind === 'commonTableExpression') {
				this.commonTableExpressions.add(this.key(value.name as string));
				for (const column of value.columns as string[]) this.commonTableExpressionColumns.add(this.key(column));
			}
			if (isInSource && value.kind === 'target' && typeof value.alias === 'string') {
				this.commonTableExpressionColumns.add(this.key(value.alias));
			}
			const isSource = isInSource || value.kind === 'commonTableExpression' || value.kind === 'subquerySource';
			for (const key in value) {
				const field = value[key];
				if (typeof field === 'object' && field !== null) pending.push({ value: field, isInSource: isSource });
			}
		}
	}

	statement(node: Statement, defaultSchema?: string): void {
		switch (node.kind) {
			case 'createTable':
				this.createTable(
					node.name,
					'table',
					node,
					'inherits' in node ? node.inherits : [],
					'partitionOf' in node ? node.partitionOf : null,
					'ofType' in node ? node.ofType : null,
					defaultSchema,
					!('hasRowid' in node) || node.hasRowid,
				);
				return;
			case 'createForeignTable':
				this.createTable(node.name, 'foreign table', node, node.inherits, node.partitionOf, null, defaultSchema);
				return;
			case 'createTableAs': {
				// The columns are names for the columns of the query. In MySQL and ClickHouse they are definitions, which come before the columns of the query.
				const columns: readonly (string | ColumnDefinition)[] = 'columns' in node ? node.columns : [];
				const names = columns.filter((column) => typeof column === 'string');
				const definitions = columns.filter((column) => typeof column !== 'string');
				this.createFromQuery(
					node.name,
					'table',
					names,
					node.query,
					defaultSchema,
					definitions.map((column) => this.column(column)),
				);
				return;
			}
			case 'createTableLike': {
				const target = referenceOf(node.name, defaultSchema);
				const copy = referenceOf(node.table);
				if (target !== undefined && copy !== undefined) {
					this.operations.push({
						kind: 'defineRelation',
						target,
						relationKind: 'table',
						columns: [{ copy, from: 'relation' }],
						isComplete: true,
					});
				}
				return;
			}
			case 'createMaterializedView':
				this.createFromQuery(node.name, 'materialized view', node.columns, node.query, defaultSchema);
				return;
			case 'createView':
				this.createFromQuery(node.name, 'view', node.columns, node.query, defaultSchema);
				return;
			case 'createTableAsExecute': {
				const target = referenceOf(node.name, defaultSchema);
				if (target !== undefined) {
					this.operations.push({
						kind: 'defineRelation',
						target,
						relationKind: 'table',
						columns: node.columns.map((name) => ({ name })),
						isComplete: false,
					});
				}
				return;
			}
			case 'select':
				if ('into' in node && node.into !== null && 'table' in node.into) {
					this.createFromQuery(node.into.table, 'table', [], node, defaultSchema);
				} else this.walk(node, []);
				return;
			case 'createSequence': {
				const target = referenceOf(node.name, defaultSchema);
				if (target !== undefined) {
					this.operations.push({
						kind: 'defineRelation',
						target,
						relationKind: 'sequence',
						columns: [],
						isComplete: true,
					});
				}
				return;
			}
			case 'createSchema':
				if (node.name !== null) this.operations.push({ kind: 'defineSchema', name: node.name });
				for (const element of node.elements) this.statement(element, node.name ?? defaultSchema);
				return;
			case 'createShellType':
			case 'createBaseType':
			case 'createEnumType':
			case 'createRangeType':
			case 'createDomain':
				this.defineType(node.name, [], defaultSchema);
				return;
			case 'createCompositeType':
				this.defineType(
					node.name,
					node.attributes.map((attribute) => ({ name: attribute.name, type: this.textOf(attribute.type) })),
					defaultSchema,
				);
				return;
			case 'createFunction': {
				const returns = node.returns === null ? '' : ` returns ${this.textOf(node.returns)}`;
				this.defineFunction(
					node.name,
					`${this.parameters(node.parameters)}${node.isProcedure ? '' : returns}`,
					defaultSchema,
				);
				this.isInRoutine = true;
				this.walk(node.body, []);
				return;
			}
			case 'createUserFunction':
				this.defineFunction([node.name], '', defaultSchema);
				return;
			case 'createAggregate':
				this.defineFunction(node.name, this.parameters([...node.parameters, ...node.orderedParameters]), defaultSchema);
				return;
			case 'alterTable':
				this.alterTable(node);
				return;
			case 'rename':
				this.rename(node.objectType, node.object, node.newName);
				return;
			case 'alterObjectSchema': {
				const category = categoryOf(node.objectType);
				const target = this.objectReference(node.object);
				if (category !== undefined && target !== undefined) {
					this.operations.push({ kind: 'move', category, target, newSchema: node.newSchema });
				}
				return;
			}
			case 'drop':
				for (const object of node.objects) {
					if (node.objectType === 'schema' || (node.objectType === 'database' && this.isDatabaseSchema)) {
						if (object.kind === 'objectName' && object.name.length === 1) {
							this.operations.push({ kind: 'dropSchema', name: object.name[0] });
						}
						continue;
					}
					const category = categoryOf(node.objectType);
					const target = this.objectReference(object);
					if (category !== undefined && target !== undefined) this.operations.push({ kind: 'drop', category, target });
				}
				return;
			case 'dropFunction':
			case 'dropAggregate':
				for (const signature of node.kind === 'dropFunction' ? node.functions : node.aggregates) {
					const target = referenceOf(signature.name);
					if (target !== undefined) this.operations.push({ kind: 'drop', category: 'function', target });
				}
				return;
			case 'comment':
				if (
					node.object.kind === 'objectName'
					&& (node.objectType === 'column' || relationObjectTypes[node.objectType] !== undefined)
				) {
					const name = node.object.name;
					const isColumn = node.objectType === 'column';
					const target = referenceOf(isColumn ? name.slice(0, -1) : name);
					if (target !== undefined) this.use(target, isColumn ? [name[name.length - 1]] : []);
				}
				return;
			case 'createIndex': {
				const target = referenceOf(node.table);
				if (target === undefined) return;
				const columns = [...node.elements, ...('include' in node ? node.include : [])].map((element) => element.column)
					.filter((column) => column !== null);
				this.use(target, columns);
				const level: Level = {
					names: new Map([[this.key(target.name), target]]),
					single: target,
					outputNames: emptyNames,
				};
				this.walk(node.elements, [level]);
				this.walk('where' in node ? node.where : null, [level]);
				return;
			}
			case 'prepare':
				this.operations.push({
					kind: 'addSessionName',
					category: 'preparedStatement',
					name: node.name,
					origin: 'definition',
				});
				if ('statement' in node) this.walk(node.statement, []);
				return;
			case 'deallocate':
				this.operations.push({ kind: 'removeSessionName', category: 'preparedStatement', name: node.name });
				return;
			case 'declareCursor':
				this.operations.push({ kind: 'addSessionName', category: 'cursor', name: node.name, origin: 'definition' });
				this.walk(node.query, []);
				return;
			case 'closeCursor':
				this.operations.push({ kind: 'removeSessionName', category: 'cursor', name: node.name });
				return;
			case 'savepoint':
				this.operations.push({ kind: 'addSessionName', category: 'savepoint', name: node.name, origin: 'definition' });
				return;
			case 'listen':
			case 'notify':
				this.operations.push({ kind: 'addSessionName', category: 'channel', name: node.channel, origin: 'usage' });
				return;
			case 'copy':
				if (node.relation !== null) {
					const target = referenceOf(node.relation.name);
					if (target !== undefined) this.use(target, node.columns);
				}
				this.walk(node.query, []);
				return;
			default:
				if (!this.otherDefinition(node as unknown as AnyNode, defaultSchema)) this.walk(node, []);
		}
	}

	/** The definitions whose kinds the cases above do not cover, such as RENAME TABLE and CREATE DATABASE. False for any other statement. */
	otherDefinition(node: AnyNode, defaultSchema?: string): boolean {
		switch (node.kind) {
			case 'createDatabase':
				if (this.isDatabaseSchema) this.operations.push({ kind: 'defineSchema', name: node.name as string });
				return true;
			case 'alterView':
				this.createFromQuery(
					node.name as QualifiedName,
					'view',
					node.columns as string[],
					node.query as SelectStatement,
					defaultSchema,
				);
				return true;
			case 'createLoadableFunction':
				this.defineFunction(node.name as QualifiedName, '', defaultSchema);
				return true;
			case 'createTrigger':
				// The steps of a SQLite trigger have no local variables, so they teach columns as any statement.
				if (!('body' in node)) return false;
				this.isInRoutine = true;
				this.walk(node, []);
				return true;
			case 'createProcedure':
			case 'createStoredFunction':
			case 'createEvent':
			case 'alterEvent':
				// A name in a body can be a parameter or a local variable, so the body teaches no column.
				if ((node.kind === 'createProcedure' || node.kind === 'createStoredFunction') && Array.isArray(node.name)) {
					this.defineFunction(node.name as QualifiedName, '', defaultSchema, node.kind === 'createProcedure');
				}
				this.isInRoutine = true;
				this.walk(node, []);
				return true;
			case 'renameTables':
				for (const rename of node.renames as readonly AnyNode[]) {
					const target = referenceOf(rename.name as QualifiedName);
					const newName = (rename.newName as QualifiedName).at(-1);
					if (target !== undefined && newName !== undefined) {
						this.operations.push({ kind: 'rename', category: 'relation', target, newName });
					}
				}
				return true;
		}
		return false;
	}

	parameters(parameters: readonly FunctionParameter[]): string {
		const written = parameters.map((parameter) =>
			[
				parameter.mode === 'out' || parameter.mode === 'inOut' || parameter.mode === 'variadic'
					? parameter.mode.replace('inOut', 'inout')
					: null,
				parameter.name,
				this.textOf(parameter.type),
			].filter((part) => part !== null).join(' ')
		);
		return `(${written.join(', ')})`;
	}

	defineType(name: QualifiedName, attributes: readonly ColumnSource[], defaultSchema?: string): void {
		const target = referenceOf(name, defaultSchema);
		if (target !== undefined) this.operations.push({ kind: 'defineType', target, attributes });
	}

	defineFunction(name: QualifiedName, signature: string, defaultSchema?: string, isProcedure = false): void {
		const target = referenceOf(name, defaultSchema);
		if (target !== undefined) {
			this.operations.push({ kind: 'defineFunction', target, signature, ...(isProcedure ? { isProcedure } : {}) });
		}
	}

	objectReference(object: { readonly kind: string; readonly name?: unknown }): Reference | undefined {
		if (!Array.isArray(object.name)) return undefined;
		return referenceOf(object.name as QualifiedName);
	}

	rename(objectType: string, object: AnyNode | { readonly kind: string }, newName: string): void {
		const node = object as AnyNode;
		if (objectType === 'schema') {
			const name = node.name as QualifiedName;
			if (name.length === 1) this.operations.push({ kind: 'renameSchema', name: name[0], newName });
			return;
		}
		if (objectType === 'column' && node.kind === 'objectMember') {
			const target = referenceOf((node.relation as Relation).name);
			if (target !== undefined) {
				this.operations.push({ kind: 'renameColumn', target, name: node.name as string, newName });
			}
			return;
		}
		const category = categoryOf(objectType);
		const target = this.objectReference(node);
		if (category !== undefined && target !== undefined) {
			this.operations.push({ kind: 'rename', category, target, newName });
		}
	}

	foreignKeys(elements: readonly (ColumnDefinition | TableConstraint)[], columnOwner?: Reference): void {
		for (const element of elements) {
			if (element.kind === 'foreignKeyConstraint') {
				const target = referenceOf(element.referencedTable);
				if (target !== undefined) {
					this.use(
						target,
						element.referencedColumns.flatMap((
							column,
						) => (typeof column === 'string' ? [column] : column.column === null ? [] : [column.column])),
					);
				}
			}
			if (element.kind === 'columnDefinition') {
				for (const reference of 'references' in element ? element.references : []) {
					const target = referenceOf(reference.table);
					if (target !== undefined) {
						this.use(
							target,
							reference.columns.flatMap((
								column,
							) => (typeof column === 'string' ? [column] : column.column === null ? [] : [column.column])),
						);
					}
				}
			}
			if (columnOwner !== undefined) {
				const columns = element.kind === 'uniqueConstraint' || element.kind === 'primaryKeyConstraint'
						|| element.kind === 'foreignKeyConstraint'
					? columnNamesOf(element.columns)
					: element.kind === 'notNullConstraint'
					? [element.column]
					: [];
				if (columns.length > 0) this.use(columnOwner, columns);
			}
		}
	}

	createTable(
		name: QualifiedName,
		relationKind: SchemaRelation['kind'],
		items: Pick<CreateTable, 'columns' | 'constraints'> & { readonly likes?: readonly TableLike[] },
		inherits: readonly QualifiedName[],
		partitionOf: QualifiedName | null,
		ofType: QualifiedName | null,
		defaultSchema?: string,
		hasSystemColumns = true,
	): void {
		const target = referenceOf(name, defaultSchema);
		if (target === undefined) return;
		const columns: ColumnSource[] = [];
		for (const parent of [...inherits, ...(partitionOf !== null ? [partitionOf] : [])]) {
			const copy = referenceOf(parent);
			if (copy !== undefined) columns.push({ copy, from: 'relation' });
		}
		const type = ofType !== null ? referenceOf(ofType) : undefined;
		if (type !== undefined) columns.push({ copy: type, from: 'type' });
		for (const item of [...items.columns, ...(items.likes ?? [])].sort((left, right) => left.start - right.start)) {
			const copy = item.kind === 'tableLike' ? referenceOf(item.table) : undefined;
			if (item.kind === 'columnDefinition') columns.push(this.column(item));
			else if (copy !== undefined) columns.push({ copy, from: 'relation' });
		}
		this.operations.push({
			kind: 'defineRelation',
			target,
			relationKind,
			columns,
			isComplete: true,
			...(hasSystemColumns ? {} : { hasSystemColumns }),
		});
		this.foreignKeys([...items.columns, ...items.constraints]);
	}

	column(definition: ColumnDefinition): ColumnSource {
		return definition.type !== null
			? { name: definition.name, type: this.textOf(definition.type) }
			: { name: definition.name };
	}

	/** CREATE TABLE AS, CREATE VIEW, CREATE MATERIALIZED VIEW and SELECT INTO: the output names of the query. */
	createFromQuery(
		name: QualifiedName,
		relationKind: SchemaRelation['kind'],
		names: readonly string[],
		query: SelectStatement,
		defaultSchema?: string,
		ownColumns: readonly ColumnSource[] = [],
	): void {
		const target = referenceOf(name, defaultSchema);
		this.collectCommonTableExpressions(query);
		this.walk(query, []);
		if (target === undefined) return;
		const output = this.outputColumns(query);
		let columns = output.columns;
		let isComplete = output.isComplete;
		if (names.length > 0) {
			// The column list names the first columns of the query.
			isComplete = isComplete && !columns.some((column) => 'copy' in column) && columns.length <= names.length;
			columns = [
				...names.map((column) => ({ name: column })),
				...columns.slice(names.length).filter((column) => !('copy' in column)),
			];
		}
		this.operations.push({
			kind: 'defineRelation',
			target,
			relationKind,
			columns: [...ownColumns, ...columns],
			isComplete,
		});
	}

	outputColumns(query: SelectStatement): { columns: ColumnSource[]; isComplete: boolean } {
		while (query.kind === 'setOperation' || query.kind === 'parenthesizedQuery') {
			query = query.kind === 'setOperation'
				? query.left
				: query.query;
		}
		if (query.kind === 'values') {
			return { columns: (query.rows[0] ?? []).map((_, index) => ({ name: `column${index + 1}` })), isComplete: true };
		}
		const columns: ColumnSource[] = [];
		let isComplete = true;
		const fromNames = new Map<string, Reference | null>();
		const pending: FromItem[] = query.from.slice().reverse();
		while (pending.length > 0) {
			const item = pending.pop() as FromItem;
			if (item.kind === 'join') {
				pending.push(item.right, item.left);
				continue;
			}
			// ARRAY JOIN of ClickHouse adds the columns of its targets to the tables on its left.
			if (item.kind === 'arrayJoin') {
				pending.push(item.left);
				continue;
			}
			const reference = item.kind === 'relation' && !this.isCommonTableExpression(item.name)
				? (referenceOf(item.name) ?? null)
				: null;
			const label = ('alias' in item ? item.alias?.name : undefined)
				?? (item.kind === 'relation' ? item.name[item.name.length - 1] : undefined);
			if (label !== undefined) fromNames.set(this.key(label), reference);
		}
		for (const target of query.targets) {
			if (target.alias !== null) {
				columns.push({ name: target.alias });
				continue;
			}
			const expression = target.expression;
			if (expression.kind === 'allColumns') {
				const qualifier = expression.qualifier;
				const references = qualifier.length === 0
					? [...fromNames.values()]
					: [fromNames.get(this.key(qualifier[qualifier.length - 1])) ?? null];
				if (references.length === 0) isComplete = false;
				for (const reference of references) {
					if (reference === null) isComplete = false;
					else columns.push({ copy: reference, from: 'relation' });
				}
				continue;
			}
			const name = this.outputName(expression, () => undefined);
			if (name === undefined) isComplete = false;
			else columns.push({ name });
		}
		return { columns, isComplete };
	}

	alterTable(node: Extract<Statement, { kind: 'alterTable' }>): void {
		if ('objectType' in node && relationObjectTypes[node.objectType] === undefined) return;
		const target = referenceOf(node.name);
		if (target === undefined) return;
		this.use(target);
		for (const action of node.actions) {
			switch (action.kind) {
				case 'addColumn':
					this.operations.push({
						kind: 'addColumn',
						target,
						name: action.column.name,
						...(action.column.type !== null ? { type: this.textOf(action.column.type) } : {}),
					});
					this.foreignKeys([action.column]);
					break;
				case 'dropColumn':
					this.operations.push({ kind: 'dropColumn', target, name: action.column });
					break;
				case 'renameColumn':
					this.operations.push({ kind: 'renameColumn', target, name: action.column, newName: action.newName });
					break;
				case 'renameTable':
					this.operations.push({
						kind: 'rename',
						category: 'relation',
						target,
						newName: typeof action.newName === 'string' ? action.newName : action.newName[action.newName.length - 1],
					});
					break;
				case 'alterColumnType':
					this.use(target, [action.column]);
					if (action.type !== null) {
						this.operations.push({
							kind: 'setColumnType',
							target,
							name: action.column,
							type: this.textOf(action.type),
						});
					}
					break;
				case 'addConstraint':
					this.foreignKeys([action.constraint], target);
					break;
				case 'alterColumn': {
					const { definition } = action;
					this.use(target, [action.column]);
					if (this.key(action.column) !== this.key(definition.name)) {
						this.operations.push({ kind: 'renameColumn', target, name: action.column, newName: definition.name });
					}
					if (definition.type !== null) {
						this.operations.push({
							kind: 'setColumnType',
							target,
							name: definition.name,
							type: this.textOf(definition.type),
						});
					}
					this.foreignKeys([definition]);
					break;
				}
				default:
					this.otherAlterAction(target, action as unknown as AnyNode);
			}
		}
	}

	/** The commands of ALTER TABLE that the cases of `alterTable` do not cover, such as CHANGE and MODIFY. Any other command uses its column. */
	otherAlterAction(target: Reference, action: AnyNode): void {
		const definition = action.definition as ColumnDefinition | undefined;
		switch (action.kind) {
			case 'addColumns': {
				const { columns, constraints } = action as unknown as Pick<CreateTable, 'columns' | 'constraints'>;
				for (const column of columns) {
					this.operations.push({
						kind: 'addColumn',
						target,
						name: column.name,
						...(column.type !== null ? { type: this.textOf(column.type) } : {}),
					});
				}
				this.foreignKeys([...columns, ...constraints], target);
				return;
			}
			case 'changeColumn':
			case 'modifyColumn': {
				if (definition === undefined) return;
				const column = action.kind === 'changeColumn' ? (action.column as string) : definition.name;
				this.use(target, [column]);
				if (this.key(column) !== this.key(definition.name)) {
					this.operations.push({ kind: 'renameColumn', target, name: column, newName: definition.name });
				}
				if (definition.type !== null) {
					this.operations.push({
						kind: 'setColumnType',
						target,
						name: definition.name,
						type: this.textOf(definition.type),
					});
				}
				return;
			}
		}
		if (typeof action.column === 'string') this.use(target, [action.column]);
	}

	/** The level of a FROM list. It records each real relation as used, and walks the subqueries and function calls. */
	level(
		items: readonly FromItem[],
		outer: readonly Level[],
		outputNames: ReadonlySet<string> = emptyNames,
	): { level: Level; joins: FromItem[] } {
		const names = new Map<string, Reference | null>();
		const joins: FromItem[] = [];
		// A join comes out of the stack a second time, after its two sides, to keep the inner joins first.
		const pending: { item: FromItem; isDone: boolean }[] = items.map((item) => ({ item, isDone: false })).reverse();
		while (pending.length > 0) {
			const { item, isDone } = pending.pop() as { item: FromItem; isDone: boolean };
			switch (item.kind) {
				case 'join':
					if (isDone) joins.push(item);
					else {pending.push({ item, isDone: true }, { item: item.right, isDone: false }, {
							item: item.left,
							isDone: false,
						});}
					break;
				case 'relation': {
					const reference = this.isCommonTableExpression(item.name) ? undefined : referenceOf(item.name);
					if (reference !== undefined) this.use(reference);
					names.set(this.key(item.alias?.name ?? item.name[item.name.length - 1]), reference ?? null);
					break;
				}
				case 'subquerySource':
					this.walk(item.query, outer);
					if (item.alias !== null) names.set(this.key(item.alias.name), null);
					break;
				case 'arrayJoin':
					pending.push({ item: item.left, isDone: false });
					this.walk(item.targets, outer);
					break;
				default:
					this.walk(item, outer);
					if ('alias' in item && item.alias !== null) names.set(this.key(item.alias.name), null);
			}
		}
		const first = items[0];
		const single = items.length === 1 && first.kind === 'relation'
			? (names.get(this.key(first.alias?.name ?? first.name[first.name.length - 1])) ?? null)
			: null;
		return { level: { names, single, outputNames }, joins };
	}

	assignments(target: Reference | null, items: readonly SetItem[], levels: readonly Level[]): void {
		for (const item of items) {
			const targets = item.kind === 'assignment' ? [item.target] : item.targets;
			if (target !== null) this.use(target, targets.map((assignment) => assignment.name));
			this.walk(item.value, levels);
		}
	}

	/** The SET items of an UPDATE of several tables: a qualified target belongs to the table that its qualifier names. */
	qualifiedAssignments(level: Level, items: readonly SetItem[], levels: readonly Level[]): void {
		for (const item of items) {
			const targets = item.kind === 'assignment' ? [item.target] : item.targets;
			for (const assignment of targets) {
				const qualifier = 'qualifier' in assignment ? (assignment.qualifier as QualifiedName) : [];
				const target = qualifier.length === 0
					? level.single
					: (level.names.get(this.key(qualifier[qualifier.length - 1])) ?? null);
				if (target !== null) this.use(target, [assignment.name]);
			}
			this.walk(item.value, levels);
		}
	}

	/**
	 * Walks the fields of the value in source order. Expressions and set operations go on an explicit stack, because they can nest
	 * once per item of a long list. A statement node calls `walk` for its parts, so the calls nest only as deep as the subqueries.
	 */
	walk(root: unknown, levels: readonly Level[]): void {
		const pending: unknown[] = [root];
		while (pending.length > 0) {
			const value = pending.pop();
			if (Array.isArray(value)) {
				for (let index = value.length - 1; index >= 0; index--) pending.push(value[index]);
				continue;
			}
			if (!isNode(value)) continue;
			this.walkNode(value, levels, pending);
		}
	}

	/** Reads one node. The fields that the node does not read itself go on `pending`. */
	walkNode(value: AnyNode, levels: readonly Level[], pending: unknown[]): void {
		switch (value.kind) {
			case 'typeName':
				return;
			case 'columnReference':
				this.learnColumn(value.name as QualifiedName, levels);
				return;
			case 'functionCall': {
				const name = value.name as QualifiedName;
				if (name.length >= 2 && name[name.length - 2] !== this.catalogSchema) {
					const target = referenceOf(name);
					if (target !== undefined) this.operations.push({ kind: 'useFunction', target });
				}
				break;
			}
			case 'relation': {
				const name = value.name as QualifiedName;
				const target = this.isCommonTableExpression(name) ? undefined : referenceOf(name);
				if (target !== undefined) this.use(target);
				return;
			}
			case 'vacuumRelation': {
				const target = referenceOf((value.relation as Relation).name);
				if (target !== undefined) this.use(target, value.columns as string[]);
				return;
			}
			case 'select': {
				this.walk(value.with, levels);
				const { level, joins } = this.level(value.from as FromItem[], levels);
				// ORDER BY and GROUP BY can name an output column, and every clause where the dialect lets the names of the
				// select list and the names that the query defines count first. An alias that repeats the name of the column it
				// selects stays a column.
				const outputNames = new Set<string>();
				for (const target of value.targets as readonly { alias: string | null; expression: AnyNode }[]) {
					if (
						target.alias !== null
						&& !(target.expression.kind === 'columnReference'
							&& (target.expression.name as QualifiedName).at(-1) === target.alias)
					) outputNames.add(this.key(target.alias));
				}
				const ordered = [{ ...level, outputNames }, ...levels];
				const isEveryClauseNamed = this.names.outputNameVisibility('where', false) === 'beforeColumns';
				if (isEveryClauseNamed) {
					for (const name of this.names.definedNames?.(value as NodeLike) ?? []) outputNames.add(this.key(name));
				}
				const inner = isEveryClauseNamed ? ordered : [level, ...levels];
				for (const join of joins) this.walk((join as Extract<FromItem, { kind: 'join' }>).on, inner);
				for (const key of ['distinct', 'targets', 'where', 'having', 'windows', 'limit', 'offset']) {
					this.walk(value[key], inner);
				}
				this.walk(value.groupBy, ordered);
				this.walk(value.orderBy, ordered);
				return;
			}
			case 'setOperation':
				pending.push(value.offset, value.limit, value.right, value.left, value.with);
				return;
			case 'insert': {
				this.walk(value.with, levels);
				const name = (value.table as InsertTarget).name;
				const target = this.isCommonTableExpression(name) ? null : (referenceOf(name) ?? null);
				if (target !== null) {
					this.use(
						target,
						(value.columns as readonly { name: string }[]).map((column) => column.name),
					);
				}
				this.walk(value.query, levels);
				const names = new Map<string, Reference | null>([[
					this.key((value.alias as string | null | undefined) ?? name[name.length - 1]),
					target,
				]]);
				names.set('excluded', null);
				// The row alias of MySQL names the new row, whose columns are the columns of the target.
				const rowAlias = value.rowAlias as { readonly name: string } | null | undefined;
				if (rowAlias !== null && rowAlias !== undefined) names.set(this.key(rowAlias.name), target);
				const inner = [{ names, single: target, outputNames: emptyNames }, ...levels];
				// MySQL has INSERT ... SET and ON DUPLICATE KEY UPDATE.
				for (const key of ['assignments', 'onDuplicateKeyUpdate']) {
					if (Array.isArray(value[key])) this.assignments(target, value[key] as SetItem[], inner);
				}
				// Postgres has one ON CONFLICT clause, and SQLite a list of them.
				const conflicts = ('upserts' in value
					? value.upserts
					: value.onConflict === null || value.onConflict === undefined
					? []
					: [value.onConflict]) as readonly AnyNode[];
				for (const conflict of conflicts) {
					const conflictTarget = conflict.target as AnyNode | null;
					if (conflictTarget !== null && conflictTarget.kind === 'conflictTarget') {
						const elements = conflictTarget.elements as readonly { column: string | null }[];
						if (target !== null) {
							this.use(
								target,
								elements.map((element) => element.column).filter((column) => column !== null),
							);
						}
						this.walk(conflictTarget.elements, inner);
						this.walk(conflictTarget.where, inner);
					}
					this.assignments(target, conflict.assignments as SetItem[], inner);
					this.walk(conflict.where, inner);
				}
				this.walk(value.returning, inner);
				return;
			}
			case 'update':
			case 'delete':
			case 'merge': {
				this.walk(value.with, levels);
				// A MySQL UPDATE has its tables in `tables`, and a MySQL DELETE in `from`, without a single target.
				const tables = (value.kind === 'update'
					? value.tables
					: value.kind === 'delete'
					? (Array.isArray(value.from) ? value.from : undefined)
					: undefined) as FromItem[] | undefined;
				const table = (value.kind === 'merge' ? value.target : value.table) as Relation | undefined;
				const others = (tables
					?? (value.kind === 'update'
						? value.from
						: value.kind === 'delete'
						? (value.using ?? [])
						: [value.source])) as FromItem[];
				const { level, joins } = this.level(table !== undefined ? [table, ...others] : others, levels);
				const target = table !== undefined
					? (level.names.get(this.key(table.alias?.name ?? table.name[table.name.length - 1])) ?? null)
					: level.single;
				const inner = [level, ...levels];
				for (const join of joins) this.walk((join as Extract<FromItem, { kind: 'join' }>).on, inner);
				if (value.kind === 'update' && table === undefined) {
					this.qualifiedAssignments(level, value.assignments as SetItem[], inner);
				} else if (value.kind === 'update') this.assignments(target, value.assignments as SetItem[], inner);
				if (value.kind === 'merge') {
					this.walk(value.condition, inner);
					for (const clause of value.whenClauses as readonly AnyNode[]) {
						this.walk(clause.condition, inner);
						const action = clause.action as AnyNode;
						if (action.kind === 'mergeUpdate') this.assignments(target, action.assignments as SetItem[], inner);
						if (action.kind === 'mergeInsert') {
							if (target !== null) {
								this.use(
									target,
									(action.columns as readonly { name: string }[]).map((column) => column.name),
								);
							}
							this.walk(action.values, inner);
						}
					}
				}
				this.walk(value.where, inner);
				this.walk(value.returning, inner);
				return;
			}
		}
		const fields: unknown[] = [];
		for (const key in value) {
			const field = value[key];
			if (typeof field === 'object' && field !== null) fields.push(field);
		}
		for (let index = fields.length - 1; index >= 0; index--) pending.push(fields[index]);
	}

	learnColumn(name: QualifiedName, levels: readonly Level[]): void {
		const column = name[name.length - 1];
		// A system column is in every table, so it says nothing about the table.
		if (this.systemColumns.has(this.key(column))) return;
		if (name.length === 1) {
			const level = levels[0];
			if (level === undefined || level.single === null || this.isInRoutine) return;
			if (level.outputNames.has(this.key(column)) || this.commonTableExpressionColumns.has(this.key(column))) return;
			this.use(level.single, [column]);
			return;
		}
		if (name.length === 2) {
			for (const level of levels) {
				if (!level.names.has(this.key(name[0]))) continue;
				const target = level.names.get(this.key(name[0]));
				if (target !== null && target !== undefined) this.use(target, [column]);
				return;
			}
			return;
		}
		if (name.length === 3) {
			for (const level of levels) {
				for (const [label, target] of level.names) {
					if (
						target !== null && label === this.key(target.name) && this.key(target.name) === this.key(name[1])
						&& target.schema !== undefined && this.key(target.schema) === this.key(name[0])
					) {
						this.use(target, [column]);
						return;
					}
				}
			}
		}
	}
}

/** Reads the facts of a statement that has no AST, from its CST. */
function cstOperations(dialect: KnowledgeDialect, text: string, statement: ParsedStatement): Operation[] {
	const names = dialect.readStatementNames(text, statement.cst);
	const operations: Operation[] = [];
	const referenceOfRelation = (relation: { readonly schema?: string; readonly name?: string }): Reference | undefined =>
		relation.name === undefined
			? undefined
			: relation.schema !== undefined
			? { schema: relation.schema, name: relation.name }
			: { name: relation.name };
	if (names.created !== undefined) {
		const target = referenceOfRelation(names.created.relation);
		if (target !== undefined) {
			operations.push({
				kind: 'defineRelation',
				target,
				relationKind: 'table',
				columns: names.created.columns,
				isComplete: false,
			});
		}
	}
	for (const relation of names.relations) {
		const target = referenceOfRelation(relation);
		if (target !== undefined) operations.push({ kind: 'useRelation', target, columns: [] });
	}
	for (const column of names.columns) {
		const target = referenceOfRelation(column.relation);
		if (target !== undefined) operations.push({ kind: 'useRelation', target, columns: [column.name] });
	}
	for (const change of names.changes ?? []) {
		if (change.kind === 'defineSchema') {
			operations.push({ kind: 'defineSchema', name: change.name });
			continue;
		}
		if (change.kind === 'defineFunction') {
			operations.push({
				kind: 'defineFunction',
				target: change.schema !== undefined ? { schema: change.schema, name: change.name } : { name: change.name },
				signature: '',
				...(change.isProcedure === true ? { isProcedure: true } : {}),
			});
			continue;
		}
		if (change.kind === 'addSessionName') {
			operations.push({ kind: 'addSessionName', category: change.category, name: change.name, origin: 'definition' });
			continue;
		}
		if (change.kind === 'removeSessionName') {
			operations.push({ kind: 'removeSessionName', category: change.category, name: change.name });
			continue;
		}
		const target = referenceOfRelation(change.relation);
		if (target === undefined) continue;
		switch (change.kind) {
			case 'addColumn':
				operations.push({
					kind: 'addColumn',
					target,
					name: change.name,
					...(change.type !== undefined ? { type: change.type } : {}),
				});
				break;
			case 'dropColumn':
				operations.push({ kind: 'dropColumn', target, name: change.name });
				break;
			case 'renameColumn':
				operations.push({ kind: 'renameColumn', target, name: change.name, newName: change.newName });
				break;
			case 'setColumnType':
				operations.push({ kind: 'setColumnType', target, name: change.name, type: change.type });
				break;
			case 'renameRelation':
				operations.push({ kind: 'rename', category: 'relation', target, newName: change.newName });
				break;
			case 'dropRelation':
				operations.push({ kind: 'drop', category: 'relation', target });
				break;
			case 'defineView': {
				const copies = change.starRelations.map(referenceOfRelation).filter((reference) => reference !== undefined).map(
					(copy) => ({ copy, from: 'relation' as const }),
				);
				operations.push({
					kind: 'defineRelation',
					target,
					relationKind: 'view',
					columns: [...change.columns.map((name) => ({ name })), ...copies],
					isComplete: false,
				});
				break;
			}
		}
	}
	return operations;
}

/** The facts of a statement from its AST. `source` is the text that the offsets of the AST point into. */
export function readAstOperations(
	dialect: Pick<KnowledgeDialect, 'names'>,
	source: string,
	ast: Statement,
): Operation[] {
	const reader = new AstReader(source, dialect.names);
	reader.collectCommonTableExpressions(ast);
	reader.statement(ast);
	return reader.operations;
}

/** The facts of one statement text. A statement that gives nothing, or that fails to give anything, has no facts. */
export function readStatement(dialect: KnowledgeDialect, parser: DialectParser, text: string): readonly Operation[] {
	const operations: Operation[] = [];
	for (const statement of parser.parse(text).statements) {
		if (statement.end <= statement.start) continue;
		if (statement.errors.length === 0 && !statement.hasRepair) {
			try {
				operations.push(...readAstOperations(dialect, text, dialect.buildAst(text, statement)));
				continue;
			} catch {
				// A statement kind without an AST builder still has a CST to read.
			}
		}
		try {
			operations.push(...cstOperations(dialect, text, statement));
		} catch {
			// A statement that the reader cannot read gives no facts.
		}
	}
	return operations;
}
