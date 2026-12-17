import type { CstToken } from './parser/types.ts';
import type { AllColumns, AssignmentTarget, ColumnReference, FromItem, Insert, Relation, Statement } from './ast/dialects.ts';
import type { QualifiedName } from './ast/node.ts';
import type { Operation } from './completion/document.ts';
import type { SchemaDescription, SchemaNamespace, SchemaRelation, TextRange } from './completion/types.ts';
import type { NameDialect } from './dialect.ts';
import { walk, type AstNode } from './utils/ast.ts';
import { cstOf, tokensOf } from './utils/cst.ts';
import { analyze, findRelation, isSameName, searchPathOf, type NameAnalysis, type NameRules, type QueryScope, type VisibleRelation } from './utils/names.ts';

/**
 * `unknownColumn` and `unknownRelation` name something that does not exist. `ambiguousColumn` is a column name
 * that more than one relation holds, and `ambiguousRelation` is a qualifier that more than one relation has.
 */
export type NameProblemKind = 'unknownColumn' | 'unknownRelation' | 'ambiguousColumn' | 'ambiguousRelation';

/** A change of the text that makes the name the closest existing one. */
export interface NameReplacement extends TextRange {
	/** The text to insert, with quotes where the name needs them. */
	readonly text: string;
	/** The name as the hint writes it, for example `users.email`. */
	readonly label: string;
}

/** A name of a statement that the database rejects. The message, the code and the hint are the ones of the dialect. */
export interface NameProblem {
	readonly kind: NameProblemKind;
	readonly message: string;
	/** The error code of the database, such as the SQLSTATE 42703 of Postgres. SQLite has no codes. */
	readonly code?: string;
	/** The range of the name. `start` is the position that the database reports. */
	readonly start: number;
	readonly end: number;
	/** The index of the statement in the input. */
	readonly statement: number;
	readonly hint?: string;
	/** The closest existing names, one or two, in the order of the hint. */
	readonly replacements: readonly NameReplacement[];
}

/**
 * The clause that holds a name, for the messages that name it: the select list, WHERE, ON, GROUP BY, HAVING, ORDER BY,
 * DISTINCT ON, PARTITION BY and ORDER BY of a window, the arguments of a table function, the left operand of IN, ANY or ALL
 * with a subquery, the SET items and the rows of a write, or another place.
 */
export type NameClause = 'select' | 'where' | 'on' | 'groupBy' | 'having' | 'orderBy' | 'distinctOn' | 'windowPartitionBy' | 'windowOrderBy' | 'tableFunction' | 'subqueryOperand' | 'set' | 'values' | 'other';

/** The message of a name problem and its error code. */
export interface ProblemMessage {
	readonly message: string;
	readonly code?: string;
}

/**
 * The texts of the name problems. A name argument is the name as the text has it, without quotes.
 * `reference` is the whole written column reference, such as `['t', 'a']` for `t.a`. A hint is undefined when the dialect gives none.
 */
export interface ProblemMessages {
	/** A name of ORDER BY, GROUP BY or DISTINCT ON that two output columns have. */
	ambiguousOutputColumn(clause: NameClause, name: string): ProblemMessage;
	ambiguousColumn(name: string, reference: QualifiedName, clause: NameClause): ProblemMessage;
	ambiguousRelation(name: string, reference: QualifiedName, clause: NameClause): ProblemMessage;
	unknownColumn(name: string, clause: NameClause): ProblemMessage;
	unknownQualifiedColumn(qualifier: string, name: string, reference: QualifiedName, clause: NameClause): ProblemMessage;
	/** A column of SET or of the column list of an INSERT that the target relation does not have. `reference` is the written name. */
	unknownTargetColumn(name: string, relation: string, statement: 'insert' | 'update' | 'merge', reference: QualifiedName): ProblemMessage;
	/** A qualifier that no relation of the query has. `reference` is the qualifier alone for `t.*`. */
	missingEntry(qualifier: string, reference: QualifiedName, clause: NameClause): ProblemMessage;
	/** A qualifier of a relation of the query that cannot be seen at the reference. */
	invalidEntry(qualifier: string, reference: QualifiedName, clause: NameClause): ProblemMessage;
	/**
	 * `name` is the qualified name with dots. `schema` is the first schema of the search path for an unqualified name,
	 * or null for a qualified name.
	 */
	unknownRelation(name: string, schema: string | null): ProblemMessage;
	/** The relation of a DROP. `objectType` is the object type of the AST, such as `materializedView`. `schema` is as for `unknownRelation`. */
	unknownDroppedRelation(objectType: string, name: string, schema: string | null): ProblemMessage;
	/** The hint for an unqualified column that more than one relation has. */
	readonly qualifyColumnHint: string | undefined;
	/** The hint for a system column without a qualifier in a join. */
	readonly qualifySystemColumnHint: string | undefined;
	/** The hint for a column of a FROM item that a subquery without LATERAL cannot see. */
	readonly lateralColumnHint: string | undefined;
	readonly lateralTableHint: string | undefined;
	aliasHint(alias: string): string | undefined;
	/** The hint for one or two close columns. A label is `relation.column`. */
	columnHint(labels: readonly string[]): string | undefined;
	/** The hint for an unknown relation with a close name. */
	relationHint(name: string): string | undefined;
}

/** What the name problems read from a dialect beyond the name rules. */
export interface ProblemRules {
	/** The columns of every sequence. */
	readonly sequenceColumns: readonly string[];
	/** A statement text that changes the search path. It makes every unqualified name uncertain. */
	readonly searchPathChange: RegExp;
	/** A statement text that can create relations that the text does not name. */
	readonly hiddenDefinition: RegExp;
	/**
	 * A statement text that can create a relation or change its columns. When such a statement has errors, the text proves no
	 * name problem, because the relations and the columns that it defines are unknown.
	 */
	readonly brokenDefinition?: RegExp;
	/** The entry name of a subquery without an alias in a hint. */
	readonly unnamedSubquery: string;
	/** The character that quotes a name in a replacement. A quote in the name is written twice. */
	readonly nameQuote: string;
	/** True when CREATE VIEW fails for a name of its query. Else the names count only when a statement uses the view. */
	readonly isViewCheckedAtCreation: boolean;
	/** True when the names of a CTE count also when no query uses the CTE. */
	readonly isUnusedCommonTableExpressionChecked: boolean;
	/**
	 * The name of the missing table in the message of CREATE INDEX or CREATE TRIGGER, from the statement and the schema in which
	 * the statement creates its object. Absent when CREATE INDEX does not fail for a missing table or column, and CREATE TRIGGER
	 * not for a missing table.
	 */
	definitionTableName?(statement: Extract<Statement, { kind: 'createIndex' | 'createTrigger' }>, creationSchema: string): QualifiedName;
	/** The tokens of the written name of a relation, or of the table of CREATE INDEX, CREATE TRIGGER and `x IN table`, or null. The last token is the relation name. */
	relationNameTokens(node: AstNode): readonly CstToken[] | null;
	readonly messages: ProblemMessages;
}

// Definitions of the text

interface Reference {
	readonly schema?: string;
	readonly name: string;
}

/** A relation that the text defines, renames or changes, with every column that any statement gives it. */
interface DefinedRelation {
	readonly name: string;
	readonly schema?: string;
	kind?: SchemaRelation['kind'];
	hasSystemColumns?: false;
	readonly columns: NameSet;
	/** True when a statement defines the relation. A relation that is only changed or renamed to has no definition. */
	isDefined: boolean;
	/** The number of definitions. With more than one, or with changes, the order of the columns is not known. */
	definitionCount: number;
	/** True when a statement adds or renames a column. */
	isChanged: boolean;
	/** True when every definition lists all its columns. */
	isComplete: boolean;
	/** The relations and types whose columns the relation takes: LIKE, INHERITS, `SELECT *`, the source of a rename. */
	readonly copies: { readonly reference: Reference; readonly from: 'relation' | 'type' }[];
}

/** The facts of one statement that the name problems depend on. */
export interface StatementDefinitions {
	readonly operations: readonly Operation[];
	/** False for a statement with errors or a repair. Its definitions give relations with unknown columns. */
	readonly isReliable: boolean;
	/** The text of the statement. */
	readonly text: string;
}

const definitionKinds: ReadonlySet<string> = new Set(['defineRelation', 'addColumn', 'renameColumn', 'rename', 'move', 'defineType', 'defineFunction', 'defineSchema', 'renameSchema']);

/** The part of a statement that the name problems of the other statements depend on, as a string. Empty for most queries. */
export function definitionKeyOf(rules: ProblemRules, definitions: StatementDefinitions): string {
	const isBroken = !definitions.isReliable && rules.brokenDefinition?.test(definitions.text) === true;
	const flags = `${rules.searchPathChange.test(definitions.text) ? 'p' : ''}${rules.hiddenDefinition.test(definitions.text) ? 'h' : ''}${isBroken ? 'b' : ''}`;
	const operations = definitions.operations.filter((operation) => definitionKinds.has(operation.kind));
	if (flags === '' && operations.length === 0) return '';
	return `${flags}${definitions.isReliable ? '' : '?'}${JSON.stringify(operations)}`;
}

function keyOf(rules: NameRules, reference: Reference): string {
	return `${rules.nameKey(reference.schema ?? '')}\u0000${rules.nameKey(reference.name)}`;
}

/** A set of names with one spelling for each name of the dialect, the first one added, in the order of the first adds. */
class NameSet implements Iterable<string> {
	readonly #key: (name: string) => string;
	readonly #names = new Map<string, string>();

	constructor(key: (name: string) => string) {
		this.#key = key;
	}

	get size(): number {
		return this.#names.size;
	}

	add(name: string): void {
		const key = this.#key(name);
		if (!this.#names.has(key)) this.#names.set(key, name);
	}

	[Symbol.iterator](): Iterator<string> {
		return this.#names.values();
	}
}

/**
 * What the name problems of a document depend on: the schema description, and the relations that the text defines.
 * The order of the statements does not matter: a relation or a column that any statement defines, adds or renames to counts everywhere.
 */
export class ProblemContext {
	/**
	 * The schema description with the relations of the text, or undefined when neither gives a relation.
	 * A relation of the text whose columns are not all known is partial, and a schema that only the text names is partial.
	 */
	readonly schema: SchemaDescription | undefined;
	readonly dialect: NameDialect;
	/** False when a statement with errors can define relations or columns. Then the text proves no problem. */
	readonly isProofPossible: boolean;
	readonly #hasDatabaseSchema: boolean;
	/** True when the text can change the meaning of unqualified names, or can create relations that it does not name. */
	readonly #isRelationSetUncertain: boolean;
	readonly #textRelationNames = new Map<string, (string | undefined)[]>();
	readonly #textSchemas = new Set<string>();

	constructor(dialect: NameDialect, databaseSchema: SchemaDescription | undefined, statements: Iterable<StatementDefinitions>) {
		this.dialect = dialect;
		const rules = dialect.names;
		const relations = new Map<string, DefinedRelation>();
		const types = new Map<string, NameSet | null>();
		const functions = new Set<string>();
		let changesSearchPath = false;
		let hasHiddenDefinitions = false;
		let isProofPossible = true;
		const relationOf = (reference: Reference): DefinedRelation => {
			const key = keyOf(rules, reference);
			let relation = relations.get(key);
			if (relation === undefined) {
				relation = { name: reference.name, ...(reference.schema !== undefined ? { schema: reference.schema } : {}), columns: new NameSet(rules.columnKey), isDefined: false, definitionCount: 0, isChanged: false, isComplete: true, copies: [] };
				relations.set(key, relation);
			}
			return relation;
		};
		for (const statement of statements) {
			if (dialect.problems.searchPathChange.test(statement.text)) changesSearchPath = true;
			if (dialect.problems.hiddenDefinition.test(statement.text)) hasHiddenDefinitions = true;
			if (!statement.isReliable && dialect.problems.brokenDefinition?.test(statement.text) === true) isProofPossible = false;
			for (const operation of statement.operations) {
				switch (operation.kind) {
					case 'defineRelation': {
						const relation = relationOf(operation.target);
						relation.kind ??= operation.relationKind;
						if (operation.hasSystemColumns === false) relation.hasSystemColumns = false;
						relation.isDefined = true;
						relation.definitionCount++;
						if (!operation.isComplete || !statement.isReliable) relation.isComplete = false;
						for (const source of operation.columns) {
							if ('name' in source) relation.columns.add(source.name);
							else relation.copies.push({ reference: source.copy, from: source.from });
						}
						break;
					}
					case 'addColumn':
					case 'renameColumn': {
						const relation = relationOf(operation.target);
						relation.columns.add(operation.kind === 'addColumn' ? operation.name : operation.newName);
						relation.isChanged = true;
						break;
					}
					case 'rename':
					case 'move': {
						if (operation.category !== 'relation') break;
						const target: Reference = operation.kind === 'rename' ? { ...(operation.target.schema !== undefined ? { schema: operation.target.schema } : {}), name: operation.newName } : { schema: operation.newSchema, name: operation.target.name };
						relationOf(operation.target);
						relationOf(target).copies.push({ reference: operation.target, from: 'relation' });
						break;
					}
					case 'defineFunction':
						functions.add(operation.target.name);
						break;
					case 'defineType': {
						const known = types.get(keyOf(rules, operation.target));
						let names: NameSet | null = null;
						if (operation.attributes.every((attribute) => 'name' in attribute) && known !== null) {
							names = new NameSet(rules.columnKey);
							for (const name of [...(known ?? []), ...operation.attributes.map((attribute) => ('name' in attribute ? attribute.name : ''))]) names.add(name);
						}
						types.set(keyOf(rules, operation.target), names !== null && names.size > 0 ? names : null);
						break;
					}
					case 'defineSchema':
						this.#textSchemas.add(rules.nameKey(operation.name));
						break;
					case 'renameSchema':
						this.#textSchemas.add(rules.nameKey(operation.newName));
						hasHiddenDefinitions = true;
						break;
				}
			}
		}
		this.isProofPossible = isProofPossible;
		this.#hasDatabaseSchema = databaseSchema !== undefined;
		this.#isRelationSetUncertain = changesSearchPath || hasHiddenDefinitions;
		for (const relation of relations.values()) {
			const names = this.#textRelationNames.get(rules.nameKey(relation.name)) ?? [];
			names.push(relation.schema);
			this.#textRelationNames.set(rules.nameKey(relation.name), names);
		}
		// After a change of the search path, an unqualified name can mean a relation of any schema, so only the text decides.
		const base = changesSearchPath ? undefined : databaseSchema;
		this.schema = mergeRelations(dialect, base, relations, types, functions);
	}

	/** The kind of a relation of the schema, or null when the schema does not have it. */
	kindOf(schemaName: string | null, name: string | null): SchemaRelation['kind'] | null {
		if (schemaName === null || name === null) return null;
		const rules = this.dialect.names;
		return this.schema?.schemas.find((namespace) => isSameName(rules, namespace.name, schemaName))?.relations.find((relation) => isSameName(rules, relation.name, name))?.kind ?? null;
	}

	/** The schema where an unqualified name finds a relation, or null. */
	schemaOf(name: QualifiedName): string | null {
		const result = findRelation(this.dialect.names, name, this.schema);
		return name.length === 1 && result.status === 'found' ? result.schema : null;
	}

	/**
	 * True when the text does not prevent the proof that no relation has the name. The schema description gives the rest
	 * of the proof, through `findRelation`.
	 */
	isMissingProven(name: QualifiedName): boolean {
		if (!this.#hasDatabaseSchema || this.#isRelationSetUncertain || name.length > 2) return false;
		const rules = this.dialect.names;
		const relationName = name[name.length - 1];
		const schemaName = name.length === 2 ? name[0] : undefined;
		if (schemaName !== undefined && this.#textSchemas.has(rules.nameKey(schemaName))) return false;
		// The text can create the relation in another schema of the search path than the one that it names.
		for (const textSchema of this.#textRelationNames.get(rules.nameKey(relationName)) ?? []) {
			if (schemaName === undefined || textSchema === undefined || isSameName(rules, textSchema, schemaName)) return false;
		}
		return true;
	}
}

/** The schema description with the relations of the text. A relation of the text joins the database relation that the same name finds. */
function mergeRelations(
	dialect: NameDialect,
	databaseSchema: SchemaDescription | undefined,
	relations: ReadonlyMap<string, DefinedRelation>,
	types: ReadonlyMap<string, NameSet | null>,
	functions: ReadonlySet<string>,
): SchemaDescription | undefined {
	// A description can leave out the columns of a sequence.
	const isColumnlessSequence = (relation: SchemaRelation): boolean => relation.kind === 'sequence' && relation.columns.length === 0 && relation.isPartial !== true;
	const hasColumnlessSequence = databaseSchema?.schemas.some((namespace) => namespace.relations.some(isColumnlessSequence)) ?? false;
	if (relations.size === 0 && functions.size === 0 && !hasColumnlessSequence) return databaseSchema;
	const rules = dialect.names;
	const searchPath = searchPathOf(rules, databaseSchema);
	const namespaces = new Map<string, Omit<SchemaNamespace, 'relations'> & { relations: SchemaRelation[] }>();
	// A function of the text can take a row, so `t.name` can call it. Its schema does not matter for that.
	for (const namespace of databaseSchema?.schemas ?? []) {
		const namespaceFunctions = namespace.functions === undefined || functions.size === 0 ? namespace.functions : [...namespace.functions, ...[...functions].map((name) => ({ name }))];
		const namespaceRelations = namespace.relations.map((relation) => (isColumnlessSequence(relation) ? { ...relation, isPartial: true } : relation));
		namespaces.set(rules.nameKey(namespace.name), { ...namespace, relations: namespaceRelations, ...(namespaceFunctions !== undefined ? { functions: namespaceFunctions } : {}) });
	}
	const findDatabaseRelation = (reference: Reference): { namespace: string; relation: SchemaRelation } | undefined => {
		const schemas = reference.schema !== undefined ? [reference.schema] : searchPath;
		for (const schemaName of schemas) {
			const relation = databaseSchema?.schemas.find((namespace) => isSameName(rules, namespace.name, schemaName))?.relations.find((item) => isSameName(rules, item.name, reference.name));
			if (relation !== undefined) return { namespace: schemaName, relation };
		}
		return undefined;
	};
	const resolved = new Map<DefinedRelation, { columns: NameSet; isComplete: boolean }>();
	const visiting = new Set<DefinedRelation>();
	const columnsOf = (relation: DefinedRelation): { columns: NameSet; isComplete: boolean } => {
		const known = resolved.get(relation);
		if (known !== undefined) return known;
		if (visiting.has(relation)) return { columns: new NameSet(rules.columnKey), isComplete: false };
		visiting.add(relation);
		const database = findDatabaseRelation(relation);
		const columns = new NameSet(rules.columnKey);
		for (const name of relation.columns) columns.add(name);
		for (const column of database?.relation.columns ?? []) columns.add(column.name);
		let isComplete = relation.isDefined ? relation.isComplete : database !== undefined;
		for (const copy of relation.copies) {
			if (copy.from === 'type') {
				const attributes = types.get(keyOf(rules, copy.reference));
				if (attributes === undefined || attributes === null) isComplete = false;
				else for (const name of attributes) columns.add(name);
				continue;
			}
			const source = relations.get(keyOf(rules, copy.reference));
			const copied = source !== undefined ? columnsOf(source) : findDatabaseRelation(copy.reference);
			if (copied === undefined) {
				isComplete = false;
			} else if ('relation' in copied) {
				for (const column of copied.relation.columns) columns.add(column.name);
			} else {
				if (!copied.isComplete) isComplete = false;
				for (const name of copied.columns) columns.add(name);
			}
		}
		visiting.delete(relation);
		const result = { columns, isComplete };
		resolved.set(relation, result);
		return result;
	};
	for (const relation of relations.values()) {
		const { columns, isComplete } = columnsOf(relation);
		const database = findDatabaseRelation(relation);
		const namespaceName = database?.namespace ?? relation.schema ?? rules.creationSchemaOf(searchPath);
		let namespace = namespaces.get(rules.nameKey(namespaceName));
		if (namespace === undefined) {
			// The text proves only the relations that it names in a schema that the description does not hold.
			namespace = { name: namespaceName, relations: [], isPartial: true };
			namespaces.set(rules.nameKey(namespaceName), namespace);
		}
		const kind = relation.kind ?? database?.relation.kind ?? 'table';
		if (kind === 'sequence') for (const name of dialect.problems.sequenceColumns) columns.add(name);
		// The columns keep the order of their one source. Two sources, or a change, can give any order.
		const databaseNames = database?.relation.columns.map((column) => rules.nameKey(column.name)).join('\u0000');
		const isOrdered = !relation.isChanged && relation.copies.length === 0 && (relation.definitionCount === 0 ? database !== undefined : relation.definitionCount === 1 && (databaseNames === undefined || databaseNames === [...relation.columns].map((name) => rules.nameKey(name)).join('\u0000')));
		const hasSystemColumns = relation.hasSystemColumns ?? database?.relation.hasSystemColumns;
		const merged: SchemaRelation = {
			name: relation.name,
			kind,
			columns: [...columns].map((name) => ({ name })),
			...(isComplete ? {} : { isPartial: true }),
			...(isOrdered ? {} : { isColumnOrderKnown: false }),
			...(hasSystemColumns === false ? { hasSystemColumns } : {}),
		};
		const index = namespace.relations.findIndex((item) => isSameName(rules, item.name, relation.name));
		if (index >= 0) namespace.relations[index] = merged;
		else namespace.relations.push(merged);
	}
	return { ...databaseSchema, schemas: [...namespaces.values()], searchPath };
}

// Problems of one statement

/** A problem with offsets of the statement text, before the document places it. */
export type StatementProblem = Omit<NameProblem, 'statement'>;

/** The statements whose names Postgres resolves when it runs or prepares them. */
const queryStatementKinds: ReadonlySet<string> = new Set(['select', 'values', 'setOperation', 'parenthesizedQuery', 'insert', 'update', 'delete', 'merge', 'explain', 'prepare', 'declareCursor', 'createView', 'createMaterializedView', 'createTableAs', 'copy']);

/** The nodes that are one level of name lookup. */
const queryKinds: ReadonlySet<string> = new Set(['select', 'values', 'setOperation', 'parenthesizedQuery', 'insert', 'update', 'delete', 'merge']);

/** The clause of each field of a query node. */
const clauseFields: Readonly<Record<string, NameClause>> = {
	targets: 'select',
	where: 'where',
	groupBy: 'groupBy',
	having: 'having',
	orderBy: 'orderBy',
	assignments: 'set',
	onDuplicateKeyUpdate: 'set',
	columns: 'set',
	rows: 'values',
};

/** The object types of DROP whose relation must exist. */
const droppedRelationTypes: ReadonlySet<string> = new Set(['table', 'view', 'materializedView', 'foreignTable', 'sequence']);

/** Postgres gives no hint after this distance. */
const maxFuzzyDistance = 3;

function levenshtein(left: readonly string[], right: readonly string[]): number {
	let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
	for (let row = 1; row <= left.length; row++) {
		const current = [row];
		for (let column = 1; column <= right.length; column++) {
			current[column] = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1));
		}
		previous = current;
	}
	return previous[right.length];
}

function distance(left: string, right: string): number {
	return levenshtein([...left], [...right]);
}

/** The length in UTF-8 bytes, as `strlen` of Postgres counts it. */
function byteLength(text: string): number {
	let length = 0;
	for (const character of text) {
		const code = character.codePointAt(0) as number;
		length += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
	}
	return length;
}

/** The name that the dialect gives to a range table entry in a hint, or null when it is not known. */
function entryNameOf(relation: VisibleRelation, unnamedSubquery: string): string | null {
	switch (relation.kind) {
		case 'subquery':
			return relation.alias ?? unnamedSubquery;
		case 'excluded':
			return 'excluded';
		case 'join':
		case 'old':
		case 'new':
			return null;
		default:
			return relation.alias ?? relation.name;
	}
}

interface Candidate {
	readonly relation: VisibleRelation;
	/** The entry name of a hint, or null when it is not known. */
	readonly name: string | null;
	/** True when the node is in a subquery of FROM without LATERAL, and LATERAL would make the relation visible. */
	readonly needsLateral: boolean;
}

/** True when the node is inside a subquery of the FROM items that has no LATERAL. */
function isInPlainSubquery(items: readonly FromItem[], node: AstNode): boolean {
	const pending = [...items];
	while (pending.length > 0) {
		const item = pending.pop() as FromItem;
		if (item.start > node.start || item.end < node.end) continue;
		if (item.kind === 'join') pending.push(item.left, item.right);
		else if (item.kind === 'subquerySource') return !('isLateral' in item && item.isLateral);
	}
	return false;
}

/**
 * The range table entries of Postgres for a name error: the relations of the query level of the node and of the levels around it.
 * Inside a FROM list, Postgres knows only the items before the node. `isComplete` is false when an entry has columns
 * that are not all known, or a level has entries that the analysis does not list, because Postgres could then find another name.
 */
function rangeTableOf(analysis: NameAnalysis, node: AstNode, unnamedSubquery: string): { readonly candidates: readonly Candidate[]; readonly isComplete: boolean } {
	const candidates: Candidate[] = [];
	let isComplete = true;
	for (let scope: QueryScope | null = analysis.scopeOf(node); scope !== null; scope = scope.parent) {
		if (scope.node.kind === 'setOperation' || scope.node.kind === 'values') isComplete = false;
		const from = scope.node.kind === 'select' ? scope.node.from : [];
		const isInFrom = from.length > 0 && node.start >= from[0].start && node.end <= from[from.length - 1].end;
		const needsLateral = isInFrom && isInPlainSubquery(from, node);
		for (const relation of scope.relations) {
			if (isInFrom && relation.node.end > node.start) continue;
			if (relation.kind === 'join' || relation.kind === 'old' || relation.kind === 'new') continue;
			const name = entryNameOf(relation, unnamedSubquery);
			if (name === null || !relation.isComplete) isComplete = false;
			candidates.push({ relation, name, needsLateral });
		}
	}
	return { candidates, isComplete };
}

interface FuzzyMatch {
	readonly candidate: Candidate;
	readonly column: string;
}

/**
 * The closest columns as Postgres finds them in `searchRangeTableForCol`: the Levenshtein distance with all costs 1,
 * at most 3, at most half the length of the written name in bytes, plus the distance of the qualifier to the entry name.
 * Two matches at the best distance give two hints, and three give none. `exact` holds the entries that have the name itself.
 */
function closestColumns(rules: NameRules, candidates: readonly Candidate[], qualifier: string | null, written: string, hasSystemColumns: (relation: VisibleRelation) => boolean = () => false): { readonly matches: FuzzyMatch[]; readonly exact: Candidate[] } {
	let best = maxFuzzyDistance + 1;
	let first: FuzzyMatch | null = null;
	let second: FuzzyMatch | null = null;
	const exact: Candidate[] = [];
	const half = Math.floor(byteLength(written) / 2);
	const writtenKey = rules.columnKey(written);
	for (const candidate of candidates) {
		const name = candidate.name ?? '';
		const penalty = qualifier === null ? 0 : Math.min(distance(rules.nameKey(qualifier), rules.nameKey(name)), maxFuzzyDistance + 1);
		if (penalty === 0 && rules.systemColumns.has(writtenKey) && hasSystemColumns(candidate.relation)) exact.push(candidate);
		for (const column of candidate.relation.columns) {
			const columnKey = rules.columnKey(column);
			if (columnKey === writtenKey && penalty === 0) exact.push(candidate);
			if (penalty > best) continue;
			const columnDistance = distance(columnKey, writtenKey);
			if (columnDistance > half) continue;
			const total = columnDistance + penalty;
			if (total < best) {
				best = total;
				first = { candidate, column };
				second = null;
			} else if (total === best) {
				if (second !== null) {
					first = null;
					second = null;
				} else if (first !== null) {
					second = { candidate, column };
				}
			}
		}
	}
	return { matches: first === null ? [] : second === null ? [first] : [first, second], exact };
}

function hintOf(hint: string | undefined): { readonly hint?: string } {
	return hint === undefined ? {} : { hint };
}

/** The range of the last name of a reference, such as `email` in `u.email`. */
function lastNameRange(node: AstNode): TextRange {
	const tokens = tokensOf(cstOf(node));
	const last = tokens[tokens.length - 1];
	return last === undefined ? { start: node.start, end: node.end } : { start: last.start, end: last.end };
}

class StatementChecker {
	readonly #statement: Statement;
	readonly #context: ProblemContext;
	readonly #analysis: NameAnalysis;
	readonly #rules: ProblemRules;
	readonly #messages: ProblemMessages;
	readonly problems: StatementProblem[] = [];

	constructor(statement: Statement, context: ProblemContext) {
		this.#statement = statement;
		this.#context = context;
		this.#rules = context.dialect.problems;
		this.#messages = this.#rules.messages;
		this.#analysis = analyze(context.dialect.names, statement, { schema: context.schema });
	}

	#isSame(left: string | null, right: string | null): boolean {
		return isSameName(this.#context.dialect.names, left, right);
	}

	#isSameColumn(left: string, right: string): boolean {
		const { columnKey } = this.#context.dialect.names;
		return columnKey(left) === columnKey(right);
	}

	#sqlName(name: string): string {
		const quote = this.#rules.nameQuote;
		return this.#context.dialect.needsQuotes(name) ? `${quote}${name.replaceAll(quote, quote + quote)}${quote}` : name;
	}

	#parentInfo: Map<AstNode, { readonly parent: AstNode; readonly field: string }> | undefined;

	/** The clause that holds the node. The parents are read on the first use, because most statements have no problem. */
	#clauseOf(node: AstNode): NameClause {
		if (this.#parentInfo === undefined) {
			const parents = new Map<AstNode, { readonly parent: AstNode; readonly field: string }>();
			walk(this.#statement, {
				enter: (child, path) => {
					if (path.parent !== null) parents.set(child, { parent: path.parent, field: path.field as string });
				},
			});
			this.#parentInfo = parents;
		}
		for (let info = this.#parentInfo.get(node); info !== undefined; info = this.#parentInfo.get(info.parent)) {
			const { parent, field } = info;
			if (parent.kind === 'join' && field === 'on') return 'on';
			if (parent.kind === 'distinct') return 'distinctOn';
			if (parent.kind === 'windowSpecification' && (field === 'partitionBy' || field === 'orderBy')) return field === 'orderBy' ? 'windowOrderBy' : 'windowPartitionBy';
			if (parent.kind === 'jsonTable' && field === 'document') return 'tableFunction';
			if ((parent.kind === 'inSubquery' || parent.kind === 'subqueryComparison') && field === 'expression') return 'subqueryOperand';
			if (queryKinds.has(parent.kind)) return clauseFields[field] ?? 'other';
		}
		return 'other';
	}

	run(): StatementProblem[] {
		const statement = this.#statement;
		if (queryStatementKinds.has(statement.kind)) {
			if ((statement.kind === 'createTableAs' || statement.kind === 'createMaterializedView') && statement.hasIfNotExists) return this.problems;
			if (statement.kind === 'createView' && !this.#rules.isViewCheckedAtCreation) return this.problems;
			walk(statement, {
				enter: (node, path) => {
					if (node.kind === 'commonTableExpression' && !this.#rules.isUnusedCommonTableExpressionChecked && this.#analysis.referencesTo(node).length === 0) return 'skip';
					this.#check(node, path.parent);
					return undefined;
				},
			});
			if (statement.kind === 'copy' && statement.relation !== null) this.#checkRelation(statement.relation);
		} else if (statement.kind === 'truncate' || statement.kind === 'lock') {
			if ('relations' in statement) for (const relation of statement.relations) this.#checkRelation(relation);
		} else if (statement.kind === 'vacuum' || statement.kind === 'analyze') {
			if ('relations' in statement) for (const item of statement.relations) this.#checkRelation(item.relation);
		} else if (statement.kind === 'refreshMaterializedView') {
			this.#checkRelation(statement.relation);
		} else if (statement.kind === 'drop' && !statement.hasIfExists && droppedRelationTypes.has(statement.objectType)) {
			for (const object of statement.objects) if (object.kind === 'objectName') this.#checkDrop(statement.objectType, object.name, object);
		} else if ((statement.kind === 'createIndex' || statement.kind === 'createTrigger') && this.#rules.definitionTableName !== undefined) {
			this.#checkDefinitionTable(statement, this.#rules.definitionTableName);
		}
		return this.problems;
	}

	/** The table of CREATE INDEX or CREATE TRIGGER, and the columns of the index. `tableName` gives the name of a missing table in the message. */
	#checkDefinitionTable(statement: Extract<Statement, { kind: 'createIndex' | 'createTrigger' }>, tableName: NonNullable<ProblemRules['definitionTableName']>): void {
		const rules = this.#context.dialect.names;
		const name = statement.table;
		const result = findRelation(rules, name, this.#context.schema);
		if (result.status === 'missing' && this.#context.isMissingProven(name)) {
			const written = tableName(statement, rules.creationSchemaOf(searchPathOf(rules, this.#context.schema)));
			this.#addMissingRelation(name, this.#rules.relationNameTokens(statement) ?? [], this.#messages.unknownRelation(written.join('.'), null));
			return;
		}
		const table = result.relation;
		if (statement.kind !== 'createIndex' || result.status !== 'found' || table === null || table.isPartial === true) return;
		// An index cannot hold a system column.
		const hasColumn = (column: string): boolean => table.columns.some((item) => this.#isSameColumn(item.name, column));
		walk(statement, {
			enter: (node) => {
				if (node.kind === 'indexElement' && node.column !== null && node.expression === null && !hasColumn(node.column)) {
					const token = tokensOf(cstOf(node))[0];
					// A name in double quotes that no column has is a string.
					if (token !== undefined && token.tokenClass !== 'quoted_identifier') this.#add({ kind: 'unknownColumn', ...this.#messages.unknownColumn(node.column, 'other'), start: token.start, end: token.end });
				}
				if (node.kind !== 'columnReference' || node.name.length > 2 || ('withoutColumn' in node && node.withoutColumn !== null)) return undefined;
				const column = node.name[node.name.length - 1];
				const isOwnQualifier = node.name.length === 1 || this.#isSame(node.name[0], name[name.length - 1]);
				if (isOwnQualifier && hasColumn(column)) return undefined;
				const message = node.name.length === 1 ? this.#messages.unknownColumn(column, 'other') : this.#messages.unknownQualifiedColumn(node.name[0], column, node.name, 'other');
				this.#add({ kind: 'unknownColumn', ...message, start: node.start, end: node.end });
				return undefined;
			},
		});
	}

	/** `x IN table`: a table that is not a CTE of the statement. */
	#checkInTable(node: AstNode & { readonly table: QualifiedName }): void {
		const name = node.table;
		if (name.length === 1 && this.#hasCommonTableExpression(name[0])) return;
		const result = findRelation(this.#context.dialect.names, name, this.#context.schema);
		if (result.status !== 'missing' || !this.#context.isMissingProven(name)) return;
		this.#addMissingRelation(name, this.#rules.relationNameTokens(node) ?? []);
	}

	#hasCommonTableExpression(name: string): boolean {
		let isFound = false;
		walk(this.#statement, {
			enter: (node) => {
				if (node.kind === 'commonTableExpression' && this.#isSame(node.name, name)) isFound = true;
				return isFound ? 'stop' : undefined;
			},
		});
		return isFound;
	}

	#check(node: AstNode, parent: AstNode | null): void {
		switch (node.kind) {
			case 'columnReference':
				if (this.#analysis.scopeOf(node) !== null) this.#checkColumn(node);
				return;
			case 'allColumns':
				if (node.qualifier.length > 0 && this.#analysis.scopeOf(node) !== null) this.#checkAllColumns(node);
				return;
			case 'assignmentTarget':
				if (this.#analysis.scopeOf(node) !== null) this.#checkAssignment(node);
				return;
			case 'relation':
				if (this.#analysis.scopeOf(node) !== null) this.#checkRelation(node);
				return;
			case 'insert':
				this.#checkInsertTarget(node);
				return;
			case 'inTable':
				if (node.arguments === null) this.#checkInTable(node);
				return;
		}
	}

	#add(problem: Omit<StatementProblem, 'replacements'> & { readonly replacements?: readonly NameReplacement[] }): void {
		this.problems.push({ ...problem, replacements: problem.replacements ?? [] });
	}

	#checkColumn(node: ColumnReference): void {
		const parts = node.name;
		if (parts.length > 3) return;
		const result = this.#analysis.resolve(node);
		const written = parts[parts.length - 1];
		if (result.kind === 'ambiguous') {
			if (result.targets.length > 0) {
				this.#add({ kind: 'ambiguousColumn', ...this.#messages.ambiguousOutputColumn(this.#clauseOf(node), written), start: node.start, end: node.end });
				return;
			}
			if (parts.length > 1 && result.candidates.length > 1 && result.candidates.every((relation) => this.#isSame(relation.referenceName, parts[parts.length - 2]))) {
				this.#add({ kind: 'ambiguousRelation', ...this.#messages.ambiguousRelation(parts[parts.length - 2], parts, this.#clauseOf(node)), start: node.start, end: node.end });
				return;
			}
			// A relation that the text defines more than once, or changes, can lack the column in the database. A join or a subquery can hide it.
			if (this.#analysis.relations().some((usage) => usage.relation?.isColumnOrderKnown === false)) return;
			// A name that only some relations have as their own name is a whole-row reference.
			if (this.#context.dialect.names.hasWholeRowReferences && parts.length === 1 && result.candidates.every((relation) => this.#isSame(relation.referenceName, written) && !relation.columns.some((column) => this.#isSameColumn(column, written)))) return;
			this.#add({ kind: 'ambiguousColumn', ...this.#messages.ambiguousColumn(written, parts, this.#clauseOf(node)), start: node.start, end: node.end });
			return;
		}
		if (result.kind !== 'unresolved') return;
		// SQLite reads a name that no column has as a value: a name in double quotes as a string, and true and false as booleans.
		if ('withoutColumn' in node && node.withoutColumn !== null) return;
		if (parts.length === 1) {
			this.#addMissingColumn(node, null, written, this.#messages.unknownColumn(written, this.#clauseOf(node)));
			return;
		}
		const qualifier = parts[parts.length - 2];
		if (result.relation !== null) {
			this.#addMissingColumn(node, qualifier, written, this.#messages.unknownQualifiedColumn(qualifier, written, parts, this.#clauseOf(node)));
			return;
		}
		if (parts.length === 2) this.#addMissingEntry(node, qualifier, parts);
		else this.#addMissingEntry(node, qualifier, parts, parts[0]);
	}

	#addMissingColumn(node: ColumnReference, qualifier: string | null, written: string, message: ProblemMessage): void {
		const { candidates, isComplete } = rangeTableOf(this.#analysis, node, this.#rules.unnamedSubquery);
		let isSystemColumnKnown = true;
		const hasSystemColumns = (relation: VisibleRelation): boolean => {
			if (relation.kind !== 'table') return false;
			const kind = this.#context.kindOf(relation.schema, relation.name);
			if (kind === null) isSystemColumnKnown = false;
			return kind !== null && kind !== 'view';
		};
		const { matches, exact } = closestColumns(this.#context.dialect.names, candidates, qualifier, written, hasSystemColumns);
		let hint: string | undefined;
		let found: FuzzyMatch[] = [];
		if (!isSystemColumnKnown) {
			hint = undefined;
		} else if (exact.length > 1) {
			if (qualifier === null) hint = this.#messages.qualifyColumnHint;
		} else if (exact.length === 1) {
			// Postgres also gives a hint when the column is visible with a qualifier, which the analysis does not show.
			// Postgres also gives a hint for a column that a qualifier makes visible. The analysis shows it only for a system column through a join.
			if (exact[0].needsLateral) hint = this.#messages.lateralColumnHint;
			else if (qualifier === null && this.#context.dialect.names.systemColumns.has(this.#context.dialect.names.columnKey(written))) hint = this.#messages.qualifySystemColumnHint;
		} else if (isComplete && matches.every((match) => match.candidate.name !== null)) {
			found = matches;
			hint = this.#messages.columnHint(matches.map((match) => `${match.candidate.name}.${match.column}`));
		}
		const range = qualifier === null ? { start: node.start, end: node.end } : lastNameRange(node);
		const replacements = found.map((match): NameReplacement => {
			const entryName = match.candidate.name as string;
			const label = `${entryName}.${match.column}`;
			// An unqualified name needs the qualifier when two hints, or two entries, have the column.
			const isShared = qualifier === null && (found.length !== 1 || candidates.filter((candidate) => candidate.relation.columns.some((column) => this.#isSameColumn(column, match.column))).length > 1);
			if (isShared) return { start: node.start, end: node.end, text: `${this.#sqlName(entryName)}.${this.#sqlName(match.column)}`, label };
			return { ...range, text: this.#sqlName(match.column), label };
		});
		this.#add({ kind: 'unknownColumn', ...message, start: node.start, end: node.end, ...(hint !== undefined ? { hint } : {}), replacements });
	}

	/**
	 * A qualifier that no visible relation has, as `errorMissingRTE` of Postgres reports it. When a relation of the query
	 * has that name but cannot be seen here, Postgres says "invalid reference".
	 */
	#addMissingEntry(node: ColumnReference | AllColumns, qualifier: string, reference: QualifiedName, schemaName?: string): void {
		const { candidates } = rangeTableOf(this.#analysis, node, this.#rules.unnamedSubquery);
		// Postgres also finds the entry of the table that the name means, under any alias.
		const tableSchema = schemaName ?? this.#context.schemaOf([qualifier]);
		const isTableMatch = (relation: VisibleRelation): boolean => relation.kind === 'table' && this.#isSame(relation.name, qualifier) && tableSchema !== null && this.#isSame(relation.schema, tableSchema);
		const match =
			schemaName !== undefined
				? candidates.find(({ relation }) => isTableMatch(relation))
				: candidates.find(({ relation }) => this.#isSame(relation.referenceName, qualifier) || (relation.kind === 'cte' && this.#isSame(relation.name, qualifier)) || isTableMatch(relation));
		// With a schema, only a match of the table proves the message.
		if (schemaName !== undefined && match === undefined) return;
		if (match === undefined) {
			this.#add({ kind: 'unknownRelation', ...this.#messages.missingEntry(qualifier, reference, this.#clauseOf(node)), start: node.start, end: node.end });
			return;
		}
		const message = this.#messages.invalidEntry(qualifier, reference, this.#clauseOf(node));
		const alias = match.relation.alias;
		const isVisibleAlias = alias !== null && !this.#isSame(alias, qualifier) && !match.needsLateral && candidates.filter(({ relation }) => this.#isSame(relation.referenceName, alias)).length === 1;
		if (!isVisibleAlias) {
			this.#add({ kind: 'unknownRelation', ...message, start: node.start, end: node.end, ...(match.needsLateral ? hintOf(this.#messages.lateralTableHint) : {}) });
			return;
		}
		const qualifierToken = tokensOf(cstOf(node))[0];
		this.#add({
			kind: 'unknownRelation',
			...message,
			start: node.start,
			end: node.end,
			...hintOf(this.#messages.aliasHint(alias)),
			replacements: qualifierToken === undefined ? [] : [{ start: qualifierToken.start, end: qualifierToken.end, text: this.#sqlName(alias), label: alias }],
		});
	}

	#checkAllColumns(node: AllColumns): void {
		if (node.qualifier.length !== 1) return;
		const result = this.#analysis.resolve(node);
		if (result.kind === 'unresolved') this.#addMissingEntry(node, node.qualifier[0], node.qualifier);
		else if (result.kind === 'ambiguous' && result.candidates.length > 1) this.#add({ kind: 'ambiguousRelation', ...this.#messages.ambiguousRelation(node.qualifier[0], node.qualifier, this.#clauseOf(node)), start: node.start, end: node.end });
	}

	#checkAssignment(node: AssignmentTarget): void {
		const result = this.#analysis.resolve(node);
		// A MySQL UPDATE of several tables finds the table of each SET column as it finds the table of a column reference.
		const reference = 'qualifier' in node ? [...node.qualifier, node.name] : [node.name];
		if (result.kind === 'ambiguous') {
			this.#add({ kind: 'ambiguousColumn', ...this.#messages.ambiguousColumn(node.name, reference, 'set'), start: node.start, end: node.end });
			return;
		}
		if (result.kind !== 'unresolved') return;
		if (result.relation === null) {
			const message = reference.length > 1 ? this.#messages.missingEntry(reference[reference.length - 2], reference, 'set') : this.#messages.unknownColumn(node.name, 'set');
			this.#add({ kind: reference.length > 1 ? 'unknownRelation' : 'unknownColumn', ...message, start: node.start, end: node.end });
			return;
		}
		if (result.relation.name === null) return;
		const relation = result.relation;
		const nameToken = tokensOf(cstOf(node))[0];
		const range = nameToken === undefined ? { start: node.start, end: node.end } : { start: nameToken.start, end: nameToken.end };
		const { matches } = closestColumns(this.#context.dialect.names, [{ relation, name: relation.name, needsLateral: false }], null, node.name);
		const statement = relation.node.kind === 'insert' ? 'insert' : this.#analysis.scopeOf(node)?.node.kind === 'merge' ? 'merge' : 'update';
		this.#add({
			kind: 'unknownColumn',
			...this.#messages.unknownTargetColumn(node.name, relation.name as string, statement, reference),
			...(reference.length > 1 ? { start: node.start, end: node.end } : range),
			replacements: matches.map((match) => ({ ...range, text: this.#sqlName(match.column), label: `${relation.name}.${match.column}` })),
		});
	}

	#checkRelation(node: Relation): void {
		const result = this.#analysis.resolve(node);
		if (result.kind !== 'relation' || result.status !== 'missing' || !this.#context.isMissingProven(node.name)) return;
		this.#addMissingRelation(node.name, this.#rules.relationNameTokens(node) ?? tokensOf(cstOf(node)));
	}

	#checkInsertTarget(node: Insert): void {
		const result = this.#analysis.resolve(node);
		if (result.kind !== 'relation' || result.status !== 'missing' || !this.#context.isMissingProven(node.table.name)) return;
		this.#addMissingRelation(node.table.name, tokensOf(cstOf(node.table)));
	}

	/** `tokens` are the tokens of the written name. The last one is the relation name. */
	#addMissingRelation(name: QualifiedName, tokens: readonly CstToken[], message = this.#messages.unknownRelation(name.join('.'), this.#searchSchemaOf(name))): void {
		const first = tokens[0];
		const last = tokens[tokens.length - 1];
		if (first === undefined || last === undefined) return;
		const closest = this.#closestRelation(name);
		this.#add({
			kind: 'unknownRelation',
			...message,
			start: first.start,
			end: last.end,
			...(closest !== null ? { ...hintOf(this.#messages.relationHint(closest)), replacements: [{ start: last.start, end: last.end, text: this.#sqlName(closest), label: closest }] } : {}),
		});
	}

	/** The closest relation name of the schemas that the name searches, by the rule of the column hints. Postgres gives no hint here. */
	#closestRelation(name: QualifiedName): string | null {
		const schema = this.#context.schema;
		if (schema === undefined) return null;
		const written = name[name.length - 1];
		const rules = this.#context.dialect.names;
		const schemas = name.length === 2 ? [name[0]] : schema.isSearchPathKnown === false ? schema.schemas.map((namespace) => namespace.name) : searchPathOf(rules, schema);
		const relations = schemas.flatMap((schemaName) => schema.schemas.find((namespace) => this.#isSame(namespace.name, schemaName))?.relations ?? []);
		const half = Math.floor(byteLength(written) / 2);
		let best = maxFuzzyDistance + 1;
		let found: string[] = [];
		for (const relation of relations) {
			const relationDistance = distance(rules.nameKey(relation.name), rules.nameKey(written));
			if (relationDistance > half || relationDistance > best) continue;
			if (relationDistance < best) found = [];
			best = relationDistance;
			if (!found.includes(relation.name)) found.push(relation.name);
		}
		return found.length === 1 ? found[0] : null;
	}

	#checkDrop(objectType: string, name: QualifiedName, node: AstNode): void {
		// A relation of another kind gives another error.
		if (!this.#context.isMissingProven(name) || findRelation(this.#context.dialect.names, name, this.#context.schema).status !== 'missing') return;
		this.#addMissingRelation(name, tokensOf(cstOf(node)), this.#messages.unknownDroppedRelation(objectType, name.join('.'), this.#searchSchemaOf(name)));
	}

	/** The first schema that an unqualified name searches, or null for a qualified name. */
	#searchSchemaOf(name: QualifiedName): string | null {
		return name.length > 1 ? null : (searchPathOf(this.#context.dialect.names, this.#context.schema)[0] ?? null);
	}
}

/** The name problems of one statement that has an AST, with the offsets of the AST. */
export function findStatementProblems(statement: Statement, context: ProblemContext): StatementProblem[] {
	if (statement.kind === 'createSchema' || !context.isProofPossible) return [];
	return new StatementChecker(statement, context).run();
}

