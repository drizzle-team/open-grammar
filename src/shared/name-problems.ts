import type { CstElement } from '../core/types.ts';
import type { ColumnReference, AllColumns } from '../postgres/ast/types/expressions.ts';
import type { QualifiedName } from '../postgres/ast/types/node.ts';
import type { AssignmentTarget, FromItem, Insert, Relation } from '../postgres/ast/types/queries.ts';
import type { Statement } from '../postgres/ast/types/statement.ts';
import type { Operation } from './completion/document.ts';
import type { SchemaDescription, SchemaNamespace, SchemaRelation, TextRange } from './completion/types.ts';
import type { DocumentDialect } from './dialect.ts';
import { walk, type AstNode } from './utils/ast.ts';
import { cstOf, tokensOf } from './utils/cst.ts';
import { analyze, findRelation, type NameAnalysis, type QueryScope, type VisibleRelation } from './utils/names.ts';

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
	/** The error code of the database, such as the SQLSTATE 42703 of Postgres. */
	readonly code: string;
	/** The range of the name. `start` is the position that the database reports. */
	readonly start: number;
	readonly end: number;
	/** The index of the statement in the input. */
	readonly statement: number;
	readonly hint?: string;
	/** The closest existing names, one or two, in the order of the hint. */
	readonly replacements: readonly NameReplacement[];
}

/** The message of a name problem and its error code. */
export interface ProblemMessage {
	readonly message: string;
	readonly code: string;
}

/** The texts of the name problems. A name argument is the name as the text has it, without quotes. */
export interface ProblemMessages {
	/** A name of ORDER BY, GROUP BY or DISTINCT ON that two output columns have. `clause` is the clause in upper case. */
	ambiguousOutputColumn(clause: string, name: string): ProblemMessage;
	ambiguousColumn(name: string): ProblemMessage;
	ambiguousRelation(name: string): ProblemMessage;
	unknownColumn(name: string): ProblemMessage;
	unknownQualifiedColumn(qualifier: string, name: string): ProblemMessage;
	/** A column of SET or of the column list of an INSERT that the target relation does not have. */
	unknownTargetColumn(name: string, relation: string): ProblemMessage;
	/** A qualifier that no relation of the query has. */
	missingEntry(qualifier: string): ProblemMessage;
	/** A qualifier of a relation of the query that cannot be seen at the reference. */
	invalidEntry(qualifier: string): ProblemMessage;
	/** `name` is the qualified name with dots. */
	unknownRelation(name: string): ProblemMessage;
	/** The relation of a DROP. `objectType` is the object type of the AST, such as `materializedView`. */
	unknownDroppedRelation(objectType: string, name: string): ProblemMessage;
	/** The hint for an unqualified column that more than one relation has. */
	readonly qualifyColumnHint: string;
	/** The hint for a system column without a qualifier in a join. */
	readonly qualifySystemColumnHint: string;
	/** The hint for a column of a FROM item that a subquery without LATERAL cannot see. */
	readonly lateralColumnHint: string;
	readonly lateralTableHint: string;
	aliasHint(alias: string): string;
	/** The hint for one or two close columns. A label is `relation.column`. */
	columnHint(labels: readonly string[]): string | undefined;
	/** The hint for an unknown relation with a close name. */
	relationHint(name: string): string;
}

/** What the name problems read from a dialect beyond the name rules. */
export interface ProblemRules {
	/** The columns of every sequence. */
	readonly sequenceColumns: readonly string[];
	/** A statement text that changes the search path. It makes every unqualified name uncertain. */
	readonly searchPathChange: RegExp;
	/** A statement text that can create relations that the text does not name. */
	readonly hiddenDefinition: RegExp;
	/** The entry name of a subquery without an alias in a hint. */
	readonly unnamedSubquery: string;
	/** The CST of the written relation name of a relation or of the target of an INSERT, or null. Its last token is the relation name. */
	relationNameOf(node: Relation | Insert): CstElement | null;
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
	readonly columns: Set<string>;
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
	const flags = `${rules.searchPathChange.test(definitions.text) ? 'p' : ''}${rules.hiddenDefinition.test(definitions.text) ? 'h' : ''}`;
	const operations = definitions.operations.filter((operation) => definitionKinds.has(operation.kind));
	if (flags === '' && operations.length === 0) return '';
	return `${flags}${definitions.isReliable ? '' : '?'}${JSON.stringify(operations)}`;
}

function keyOf(reference: Reference): string {
	return `${reference.schema ?? ''}\u0000${reference.name}`;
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
	readonly dialect: DocumentDialect;
	readonly #hasDatabaseSchema: boolean;
	/** True when the text can change the meaning of unqualified names, or can create relations that it does not name. */
	readonly #isRelationSetUncertain: boolean;
	readonly #textRelationNames = new Map<string, (string | undefined)[]>();
	readonly #textSchemas = new Set<string>();

	constructor(dialect: DocumentDialect, databaseSchema: SchemaDescription | undefined, statements: Iterable<StatementDefinitions>) {
		this.dialect = dialect;
		const relations = new Map<string, DefinedRelation>();
		const types = new Map<string, Set<string> | null>();
		const functions = new Set<string>();
		let changesSearchPath = false;
		let hasHiddenDefinitions = false;
		const relationOf = (reference: Reference): DefinedRelation => {
			const key = keyOf(reference);
			let relation = relations.get(key);
			if (relation === undefined) {
				relation = { name: reference.name, ...(reference.schema !== undefined ? { schema: reference.schema } : {}), columns: new Set(), isDefined: false, definitionCount: 0, isChanged: false, isComplete: true, copies: [] };
				relations.set(key, relation);
			}
			return relation;
		};
		for (const statement of statements) {
			if (dialect.problems.searchPathChange.test(statement.text)) changesSearchPath = true;
			if (dialect.problems.hiddenDefinition.test(statement.text)) hasHiddenDefinitions = true;
			for (const operation of statement.operations) {
				switch (operation.kind) {
					case 'defineRelation': {
						const relation = relationOf(operation.target);
						relation.kind ??= operation.relationKind;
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
						const known = types.get(keyOf(operation.target));
						const names = operation.attributes.every((attribute) => 'name' in attribute) && known !== null ? new Set([...(known ?? []), ...operation.attributes.map((attribute) => ('name' in attribute ? attribute.name : ''))]) : null;
						types.set(keyOf(operation.target), names !== null && names.size > 0 ? names : null);
						break;
					}
					case 'defineSchema':
						this.#textSchemas.add(operation.name);
						break;
					case 'renameSchema':
						this.#textSchemas.add(operation.newName);
						hasHiddenDefinitions = true;
						break;
				}
			}
		}
		this.#hasDatabaseSchema = databaseSchema !== undefined;
		this.#isRelationSetUncertain = changesSearchPath || hasHiddenDefinitions;
		for (const relation of relations.values()) {
			const names = this.#textRelationNames.get(relation.name) ?? [];
			names.push(relation.schema);
			this.#textRelationNames.set(relation.name, names);
		}
		// After a change of the search path, an unqualified name can mean a relation of any schema, so only the text decides.
		const base = changesSearchPath ? undefined : databaseSchema;
		this.schema = mergeRelations(dialect, base, relations, types, functions);
	}

	/** The kind of a relation of the schema, or null when the schema does not have it. */
	kindOf(schemaName: string | null, name: string | null): SchemaRelation['kind'] | null {
		if (schemaName === null || name === null) return null;
		return this.schema?.schemas.find((namespace) => namespace.name === schemaName)?.relations.find((relation) => relation.name === name)?.kind ?? null;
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
		const relationName = name[name.length - 1];
		const schemaName = name.length === 2 ? name[0] : undefined;
		if (schemaName !== undefined && this.#textSchemas.has(schemaName)) return false;
		// The text can create the relation in another schema of the search path than the one that it names.
		for (const textSchema of this.#textRelationNames.get(relationName) ?? []) {
			if (schemaName === undefined || textSchema === undefined || textSchema === schemaName) return false;
		}
		return true;
	}
}

/** The schema description with the relations of the text. A relation of the text joins the database relation that the same name finds. */
function mergeRelations(
	dialect: DocumentDialect,
	databaseSchema: SchemaDescription | undefined,
	relations: ReadonlyMap<string, DefinedRelation>,
	types: ReadonlyMap<string, ReadonlySet<string> | null>,
	functions: ReadonlySet<string>,
): SchemaDescription | undefined {
	// A description can leave out the columns of a sequence.
	const isColumnlessSequence = (relation: SchemaRelation): boolean => relation.kind === 'sequence' && relation.columns.length === 0 && relation.isPartial !== true;
	const hasColumnlessSequence = databaseSchema?.schemas.some((namespace) => namespace.relations.some(isColumnlessSequence)) ?? false;
	if (relations.size === 0 && functions.size === 0 && !hasColumnlessSequence) return databaseSchema;
	const { catalogSchema, defaultSchema } = dialect.names;
	const searchPath = databaseSchema?.searchPath ?? [defaultSchema];
	const namespaces = new Map<string, Omit<SchemaNamespace, 'relations'> & { relations: SchemaRelation[] }>();
	// A function of the text can take a row, so `t.name` can call it. Its schema does not matter for that.
	for (const namespace of databaseSchema?.schemas ?? []) {
		const namespaceFunctions = namespace.functions === undefined || functions.size === 0 ? namespace.functions : [...namespace.functions, ...[...functions].map((name) => ({ name }))];
		const namespaceRelations = namespace.relations.map((relation) => (isColumnlessSequence(relation) ? { ...relation, isPartial: true } : relation));
		namespaces.set(namespace.name, { ...namespace, relations: namespaceRelations, ...(namespaceFunctions !== undefined ? { functions: namespaceFunctions } : {}) });
	}
	const findDatabaseRelation = (reference: Reference): { namespace: string; relation: SchemaRelation } | undefined => {
		const schemas = reference.schema !== undefined ? [reference.schema] : searchPath;
		for (const schemaName of schemas) {
			const relation = databaseSchema?.schemas.find((namespace) => namespace.name === schemaName)?.relations.find((item) => item.name === reference.name);
			if (relation !== undefined) return { namespace: schemaName, relation };
		}
		return undefined;
	};
	const resolved = new Map<DefinedRelation, { columns: Set<string>; isComplete: boolean }>();
	const visiting = new Set<DefinedRelation>();
	const columnsOf = (relation: DefinedRelation): { columns: Set<string>; isComplete: boolean } => {
		const known = resolved.get(relation);
		if (known !== undefined) return known;
		if (visiting.has(relation)) return { columns: new Set(), isComplete: false };
		visiting.add(relation);
		const database = findDatabaseRelation(relation);
		const columns = new Set(relation.columns);
		for (const column of database?.relation.columns ?? []) columns.add(column.name);
		let isComplete = relation.isDefined ? relation.isComplete : database !== undefined;
		for (const copy of relation.copies) {
			if (copy.from === 'type') {
				const attributes = types.get(keyOf(copy.reference));
				if (attributes === undefined || attributes === null) isComplete = false;
				else for (const name of attributes) columns.add(name);
				continue;
			}
			const source = relations.get(keyOf(copy.reference));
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
		const namespaceName = database?.namespace ?? relation.schema ?? searchPath.find((name) => name !== catalogSchema) ?? defaultSchema;
		let namespace = namespaces.get(namespaceName);
		if (namespace === undefined) {
			// The text proves only the relations that it names in a schema that the description does not hold.
			namespace = { name: namespaceName, relations: [], isPartial: true };
			namespaces.set(namespaceName, namespace);
		}
		const kind = relation.kind ?? database?.relation.kind ?? 'table';
		if (kind === 'sequence') for (const name of dialect.problems.sequenceColumns) columns.add(name);
		// The columns keep the order of their one source. Two sources, or a change, can give any order.
		const databaseNames = database?.relation.columns.map((column) => column.name).join('\u0000');
		const isOrdered = !relation.isChanged && relation.copies.length === 0 && (relation.definitionCount === 0 ? database !== undefined : relation.definitionCount === 1 && (databaseNames === undefined || databaseNames === [...relation.columns].join('\u0000')));
		const merged: SchemaRelation = { name: relation.name, kind, columns: [...columns].map((name) => ({ name })), ...(isComplete ? {} : { isPartial: true }), ...(isOrdered ? {} : { isColumnOrderKnown: false }) };
		const index = namespace.relations.findIndex((item) => item.name === relation.name);
		if (index >= 0) namespace.relations[index] = merged;
		else namespace.relations.push(merged);
	}
	return { ...databaseSchema, schemas: [...namespaces.values()], searchPath };
}

// Problems of one statement

/** A problem with offsets of the statement text, before the document places it. */
export type StatementProblem = Omit<NameProblem, 'statement'>;

/** The statements whose names Postgres resolves when it runs or prepares them. */
const queryStatementKinds: ReadonlySet<string> = new Set(['select', 'values', 'setOperation', 'insert', 'update', 'delete', 'merge', 'explain', 'prepare', 'declareCursor', 'createView', 'createMaterializedView', 'createTableAs', 'copy']);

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
		else if (item.kind === 'subquerySource') return !item.isLateral;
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
function closestColumns(candidates: readonly Candidate[], qualifier: string | null, written: string, systemColumns: ReadonlySet<string>, hasSystemColumns: (relation: VisibleRelation) => boolean = () => false): { readonly matches: FuzzyMatch[]; readonly exact: Candidate[] } {
	let best = maxFuzzyDistance + 1;
	let first: FuzzyMatch | null = null;
	let second: FuzzyMatch | null = null;
	const exact: Candidate[] = [];
	const half = Math.floor(byteLength(written) / 2);
	for (const candidate of candidates) {
		const name = candidate.name ?? '';
		const penalty = qualifier === null ? 0 : Math.min(distance(qualifier, name), maxFuzzyDistance + 1);
		if (penalty === 0 && systemColumns.has(written) && hasSystemColumns(candidate.relation)) exact.push(candidate);
		for (const column of candidate.relation.columns) {
			if (column === written && penalty === 0) exact.push(candidate);
			if (penalty > best) continue;
			const columnDistance = distance(column, written);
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

	#sqlName(name: string): string {
		return this.#context.dialect.needsQuotes(name) ? `"${name.replaceAll('"', '""')}"` : name;
	}

	run(): StatementProblem[] {
		const statement = this.#statement;
		if (queryStatementKinds.has(statement.kind)) {
			if ((statement.kind === 'createTableAs' || statement.kind === 'createMaterializedView') && statement.hasIfNotExists) return this.problems;
			walk(statement, {
				enter: (node, path) => this.#check(node, path.parent),
			});
			if (statement.kind === 'copy' && statement.relation !== null) this.#checkRelation(statement.relation);
		} else if (statement.kind === 'truncate' || statement.kind === 'lock') {
			for (const relation of statement.relations) this.#checkRelation(relation);
		} else if (statement.kind === 'vacuum' || statement.kind === 'analyze') {
			for (const item of statement.relations) this.#checkRelation(item.relation);
		} else if (statement.kind === 'refreshMaterializedView') {
			this.#checkRelation(statement.relation);
		} else if (statement.kind === 'drop' && !statement.hasIfExists && droppedRelationTypes.has(statement.objectType)) {
			for (const object of statement.objects) if (object.kind === 'objectName') this.#checkDrop(statement.objectType, object.name, object);
		}
		return this.problems;
	}

	#check(node: AstNode, parent: AstNode | null): void {
		switch (node.kind) {
			case 'columnReference':
				if (this.#analysis.scopeOf(node) !== null) this.#checkColumn(node, parent);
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
		}
	}

	#add(problem: Omit<StatementProblem, 'replacements'> & { readonly replacements?: readonly NameReplacement[] }): void {
		this.problems.push({ ...problem, replacements: problem.replacements ?? [] });
	}

	#checkColumn(node: ColumnReference, parent: AstNode | null): void {
		const parts = node.name;
		if (parts.length > 3) return;
		const result = this.#analysis.resolve(node);
		const written = parts[parts.length - 1];
		if (result.kind === 'ambiguous') {
			if (result.targets.length > 0) {
				const clause = parent?.kind === 'distinct' ? 'DISTINCT ON' : parent?.kind === 'sortItem' ? 'ORDER BY' : 'GROUP BY';
				this.#add({ kind: 'ambiguousColumn', ...this.#messages.ambiguousOutputColumn(clause, written), start: node.start, end: node.end });
				return;
			}
			if (parts.length > 1 && result.candidates.length > 1 && result.candidates.every((relation) => relation.referenceName === parts[parts.length - 2])) {
				this.#add({ kind: 'ambiguousRelation', ...this.#messages.ambiguousRelation(parts[parts.length - 2]), start: node.start, end: node.end });
				return;
			}
			// A relation that the text defines more than once, or changes, can lack the column in the database. A join or a subquery can hide it.
			if (this.#analysis.relations().some((usage) => usage.relation?.isColumnOrderKnown === false)) return;
			// A name that only some relations have as their own name is a whole-row reference.
			if (parts.length === 1 && result.candidates.every((relation) => relation.referenceName === written && !relation.columns.includes(written))) return;
			this.#add({ kind: 'ambiguousColumn', ...this.#messages.ambiguousColumn(written), start: node.start, end: node.end });
			return;
		}
		if (result.kind !== 'unresolved') return;
		if (parts.length === 1) {
			this.#addMissingColumn(node, null, written, this.#messages.unknownColumn(written));
			return;
		}
		const qualifier = parts[parts.length - 2];
		if (result.relation !== null) {
			this.#addMissingColumn(node, qualifier, written, this.#messages.unknownQualifiedColumn(qualifier, written));
			return;
		}
		if (parts.length === 2) this.#addMissingEntry(node, qualifier);
		else this.#addMissingEntry(node, qualifier, parts[0]);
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
		const { matches, exact } = closestColumns(candidates, qualifier, written, this.#context.dialect.names.systemColumns, hasSystemColumns);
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
			else if (qualifier === null && this.#context.dialect.names.systemColumns.has(written)) hint = this.#messages.qualifySystemColumnHint;
		} else if (isComplete && matches.every((match) => match.candidate.name !== null)) {
			found = matches;
			hint = this.#messages.columnHint(matches.map((match) => `${match.candidate.name}.${match.column}`));
		}
		const range = qualifier === null ? { start: node.start, end: node.end } : lastNameRange(node);
		const replacements = found.map((match): NameReplacement => {
			const entryName = match.candidate.name as string;
			const label = `${entryName}.${match.column}`;
			// An unqualified name needs the qualifier when two hints, or two entries, have the column.
			const isShared = qualifier === null && (found.length !== 1 || candidates.filter((candidate) => candidate.relation.columns.includes(match.column)).length > 1);
			if (isShared) return { start: node.start, end: node.end, text: `${this.#sqlName(entryName)}.${this.#sqlName(match.column)}`, label };
			return { ...range, text: this.#sqlName(match.column), label };
		});
		this.#add({ kind: 'unknownColumn', ...message, start: node.start, end: node.end, ...(hint !== undefined ? { hint } : {}), replacements });
	}

	/**
	 * A qualifier that no visible relation has, as `errorMissingRTE` of Postgres reports it. When a relation of the query
	 * has that name but cannot be seen here, Postgres says "invalid reference".
	 */
	#addMissingEntry(node: ColumnReference | AllColumns, qualifier: string, schemaName?: string): void {
		const { candidates } = rangeTableOf(this.#analysis, node, this.#rules.unnamedSubquery);
		// Postgres also finds the entry of the table that the name means, under any alias.
		const tableSchema = schemaName ?? this.#context.schemaOf([qualifier]);
		const isTableMatch = (relation: VisibleRelation): boolean => relation.kind === 'table' && relation.name === qualifier && tableSchema !== null && relation.schema === tableSchema;
		const match = schemaName !== undefined ? candidates.find(({ relation }) => isTableMatch(relation)) : candidates.find(({ relation }) => relation.referenceName === qualifier || (relation.kind === 'cte' && relation.name === qualifier) || isTableMatch(relation));
		// With a schema, only a match of the table proves the message.
		if (schemaName !== undefined && match === undefined) return;
		if (match === undefined) {
			this.#add({ kind: 'unknownRelation', ...this.#messages.missingEntry(qualifier), start: node.start, end: node.end });
			return;
		}
		const message = this.#messages.invalidEntry(qualifier);
		const alias = match.relation.alias;
		const isVisibleAlias = alias !== null && alias !== qualifier && !match.needsLateral && candidates.filter(({ relation }) => relation.referenceName === alias).length === 1;
		if (!isVisibleAlias) {
			const hint = match.needsLateral ? { hint: this.#messages.lateralTableHint } : {};
			this.#add({ kind: 'unknownRelation', ...message, start: node.start, end: node.end, ...hint });
			return;
		}
		const qualifierToken = tokensOf(cstOf(node))[0];
		this.#add({
			kind: 'unknownRelation',
			...message,
			start: node.start,
			end: node.end,
			hint: this.#messages.aliasHint(alias),
			replacements: qualifierToken === undefined ? [] : [{ start: qualifierToken.start, end: qualifierToken.end, text: this.#sqlName(alias), label: alias }],
		});
	}

	#checkAllColumns(node: AllColumns): void {
		if (node.qualifier.length !== 1) return;
		const result = this.#analysis.resolve(node);
		if (result.kind === 'unresolved') this.#addMissingEntry(node, node.qualifier[0]);
		else if (result.kind === 'ambiguous' && result.candidates.length > 1) this.#add({ kind: 'ambiguousRelation', ...this.#messages.ambiguousRelation(node.qualifier[0]), start: node.start, end: node.end });
	}

	#checkAssignment(node: AssignmentTarget): void {
		const result = this.#analysis.resolve(node);
		if (result.kind !== 'unresolved' || result.relation === null || result.relation.name === null) return;
		const relation = result.relation;
		const nameToken = tokensOf(cstOf(node))[0];
		const range = nameToken === undefined ? { start: node.start, end: node.end } : { start: nameToken.start, end: nameToken.end };
		const { matches } = closestColumns([{ relation, name: relation.name, needsLateral: false }], null, node.name, this.#context.dialect.names.systemColumns);
		this.#add({
			kind: 'unknownColumn',
			...this.#messages.unknownTargetColumn(node.name, relation.name as string),
			...range,
			replacements: matches.map((match) => ({ ...range, text: this.#sqlName(match.column), label: `${relation.name}.${match.column}` })),
		});
	}

	#checkRelation(node: Relation): void {
		const result = this.#analysis.resolve(node);
		if (result.kind !== 'relation' || result.status !== 'missing' || !this.#context.isMissingProven(node.name)) return;
		this.#addMissingRelation(node.name, this.#rules.relationNameOf(node) ?? cstOf(node));
	}

	#checkInsertTarget(node: Insert): void {
		const result = this.#analysis.resolve(node);
		if (result.kind !== 'relation' || result.status !== 'missing' || !this.#context.isMissingProven(node.table)) return;
		const name = this.#rules.relationNameOf(node);
		if (name !== null) this.#addMissingRelation(node.table, name);
	}

	/** `name` is the CST of the written name. Its last token is the relation name. */
	#addMissingRelation(name: QualifiedName, element: CstElement, message = this.#messages.unknownRelation(name.join('.'))): void {
		const tokens = tokensOf(element);
		const last = tokens[tokens.length - 1];
		const closest = this.#closestRelation(name);
		this.#add({
			kind: 'unknownRelation',
			...message,
			start: element.start,
			end: element.end,
			...(closest !== null && last !== undefined ? { hint: this.#messages.relationHint(closest), replacements: [{ start: last.start, end: last.end, text: this.#sqlName(closest), label: closest }] } : {}),
		});
	}

	/** The closest relation name of the schemas that the name searches, by the rule of the column hints. Postgres gives no hint here. */
	#closestRelation(name: QualifiedName): string | null {
		const schema = this.#context.schema;
		if (schema === undefined) return null;
		const written = name[name.length - 1];
		const schemas = name.length === 2 ? [name[0]] : schema.isSearchPathKnown === false ? schema.schemas.map((namespace) => namespace.name) : (schema.searchPath ?? [this.#context.dialect.names.defaultSchema]);
		const relations = schemas.flatMap((schemaName) => schema.schemas.find((namespace) => namespace.name === schemaName)?.relations ?? []);
		const half = Math.floor(byteLength(written) / 2);
		let best = maxFuzzyDistance + 1;
		let found: string[] = [];
		for (const relation of relations) {
			const relationDistance = distance(relation.name, written);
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
		this.#addMissingRelation(name, cstOf(node), this.#messages.unknownDroppedRelation(objectType, name.join('.')));
	}
}

/** The name problems of one statement that has an AST, with the offsets of the AST. */
export function findStatementProblems(statement: Statement, context: ProblemContext): StatementProblem[] {
	if (statement.kind === 'createSchema') return [];
	return new StatementChecker(statement, context).run();
}
