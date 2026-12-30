import { cstOf } from '../ast/cst-walk.ts';
import { tokensOf } from '../ast/cst.ts';
import type {
	AllColumns,
	AssignmentTarget,
	AstNode,
	ColumnReference,
	Insert,
	Relation,
	Statement,
} from '../ast/dialects.ts';
import type { QualifiedName, TextRange } from '../ast/node.ts';
import { type NodeLike, type NodeOfKind, walk } from '../ast/walk.ts';
import type { Operation } from '../knowledge/index.ts';
import {
	analyze,
	findRelation,
	isSameName,
	type NameAnalysis,
	type NameRules,
	type SchemaDescription,
	type SchemaNamespace,
	type SchemaRelation,
	searchPathOf,
	type VisibleRelation,
} from '../names/index.ts';
import type { CstToken } from '../parser/types.ts';
import { closestColumns, closestRelationName, type FuzzyMatch, rangeTableOf } from './similar-names.ts';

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
export type NameClause =
	| 'select'
	| 'where'
	| 'on'
	| 'groupBy'
	| 'having'
	| 'orderBy'
	| 'distinctOn'
	| 'windowPartitionBy'
	| 'windowOrderBy'
	| 'tableFunction'
	| 'subqueryOperand'
	| 'set'
	| 'values'
	| 'other';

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
	unknownTargetColumn(
		name: string,
		relation: string,
		statement: 'insert' | 'update' | 'merge',
		reference: QualifiedName,
	): ProblemMessage;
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
	/** True when the names of a CTE count also when no query uses the CTE. */
	readonly isUnusedCommonTableExpressionChecked: boolean;
	/** What the name problems check in a statement. Each dialect decides it for each of its statement kinds. */
	statementNames(statement: Statement): StatementNames;
	/** The tokens of the written name of a relation or of the table of `x IN table`, or null. The last token is the relation name. */
	relationNameTokens(node: AstNode): readonly CstToken[] | null;
	readonly messages: ProblemMessages;
}

/** A column that a statement names in a relation, and that must exist there. */
export interface NamedColumn extends TextRange {
	readonly name: string;
	readonly message: ProblemMessage;
}

/** A relation that a statement names and that must exist, with the names in it that must exist too. */
export interface NamedRelation {
	readonly name: QualifiedName;
	/** The tokens of the written name. The last one is the relation name. */
	readonly tokens: readonly CstToken[];
	/**
	 * The message for a missing relation, from the first schema that an unqualified name searches, or null for a qualified
	 * name, and the schema in which the statement creates its object. The default is `unknownRelation`.
	 */
	readonly message?: (searchSchema: string | null, creationSchema: string) => ProblemMessage;
	readonly columns?: readonly NamedColumn[];
	/** True when the name can also be a composite type, as for LIKE and COMMENT ON COLUMN. Then a missing relation needs proof that no such type exists. */
	readonly canBeType?: boolean;
	/** True when the columns can name system columns of the dialect, such as `ctid` in GRANT of Postgres. */
	readonly canNameSystemColumns?: boolean;
	/** Expressions whose column references, unqualified or with the name of the relation, name columns of the relation. */
	readonly expressions?: readonly AstNode[];
	/** The message for a column of `expressions`. The default is `unknownColumn` or `unknownQualifiedColumn` in `other`. */
	readonly expressionMessage?: (reference: QualifiedName) => ProblemMessage;
}

/**
 * What the name problems check in a statement: the names of its queries, as the name analysis places them, and the
 * relations and columns that the statement names outside a query.
 */
export interface StatementNames {
	readonly hasQueries: boolean;
	readonly relations: readonly NamedRelation[];
}

/** The part of a document dialect that the name problems read. */
export interface NameDialect {
	readonly names: NameRules;
	readonly problems: ProblemRules;
	/** True when a name must be quoted to be read back as the same name. */
	needsQuotes(name: string): boolean;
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

const definitionKinds: ReadonlySet<string> = new Set([
	'defineRelation',
	'addColumn',
	'renameColumn',
	'rename',
	'move',
	'defineType',
	'defineFunction',
	'defineSchema',
	'renameSchema',
]);

/** The part of a statement that the name problems of the other statements depend on, as a string. Empty for most queries. */
export function definitionKeyOf(rules: ProblemRules, definitions: StatementDefinitions): string {
	const isBroken = !definitions.isReliable && rules.brokenDefinition?.test(definitions.text) === true;
	const flags = `${rules.searchPathChange.test(definitions.text) ? 'p' : ''}${
		rules.hiddenDefinition.test(definitions.text) ? 'h' : ''
	}${isBroken ? 'b' : ''}`;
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
	/** For each relation name of the text: its schemas, and whether the text defines the relation or renames another one to it. */
	readonly #textRelationNames = new Map<
		string,
		{ readonly schema: string | undefined; readonly isDefined: boolean }[]
	>();
	readonly #databaseSchema: SchemaDescription | undefined;
	readonly #textTypeNames = new Set<string>();
	readonly #textSchemas = new Set<string>();

	constructor(
		dialect: NameDialect,
		databaseSchema: SchemaDescription | undefined,
		statements: Iterable<StatementDefinitions>,
	) {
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
				relation = {
					name: reference.name,
					...(reference.schema !== undefined ? { schema: reference.schema } : {}),
					columns: new NameSet(rules.columnKey),
					isDefined: false,
					definitionCount: 0,
					isChanged: false,
					isComplete: true,
					copies: [],
				};
				relations.set(key, relation);
			}
			return relation;
		};
		for (const statement of statements) {
			if (dialect.problems.searchPathChange.test(statement.text)) changesSearchPath = true;
			if (dialect.problems.hiddenDefinition.test(statement.text)) hasHiddenDefinitions = true;
			if (!statement.isReliable && dialect.problems.brokenDefinition?.test(statement.text) === true) {
				isProofPossible = false;
			}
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
						const target: Reference = operation.kind === 'rename'
							? {
								...(operation.target.schema !== undefined ? { schema: operation.target.schema } : {}),
								name: operation.newName,
							}
							: { schema: operation.newSchema, name: operation.target.name };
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
							for (
								const name of [
									...(known ?? []),
									...operation.attributes.map((attribute) => ('name' in attribute ? attribute.name : '')),
								]
							) names.add(name);
						}
						types.set(keyOf(rules, operation.target), names !== null && names.size > 0 ? names : null);
						this.#textTypeNames.add(rules.nameKey(operation.target.name));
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
			names.push({ schema: relation.schema, isDefined: relation.isDefined || relation.copies.length > 0 });
			this.#textRelationNames.set(rules.nameKey(relation.name), names);
		}
		// After a change of the search path, an unqualified name can mean a relation of any schema, so only the text decides.
		const base = changesSearchPath ? undefined : databaseSchema;
		this.#databaseSchema = base;
		this.schema = mergeRelations(dialect, base, relations, types, functions);
	}

	/** The kind of a relation of the schema, or null when the schema does not have it. */
	kindOf(schemaName: string | null, name: string | null): SchemaRelation['kind'] | null {
		if (schemaName === null || name === null) return null;
		const rules = this.dialect.names;
		return this.schema?.schemas.find((namespace) => isSameName(rules, namespace.name, schemaName))?.relations.find((
			relation,
		) => isSameName(rules, relation.name, name))?.kind ?? null;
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
	isMissingProven(name: QualifiedName, isChangeIgnored = false): boolean {
		if (!this.#hasDatabaseSchema || this.#isRelationSetUncertain || name.length > 2) return false;
		const rules = this.dialect.names;
		const relationName = name[name.length - 1];
		const schemaName = name.length === 2 ? name[0] : undefined;
		if (schemaName !== undefined && this.#textSchemas.has(rules.nameKey(schemaName))) return false;
		// The text can create the relation in another schema of the search path than the one that it names.
		for (const { schema: textSchema, isDefined } of this.#textRelationNames.get(rules.nameKey(relationName)) ?? []) {
			if (isChangeIgnored && !isDefined) continue;
			if (schemaName === undefined || textSchema === undefined || isSameName(rules, textSchema, schemaName)) {
				return false;
			}
		}
		return true;
	}

	/** True when a composite type can have the name: the text defines one, or the description does not list the types of a schema that the name searches. */
	mayBeType(name: QualifiedName): boolean {
		const rules = this.dialect.names;
		const typeName = name[name.length - 1];
		if (this.#textTypeNames.has(rules.nameKey(typeName))) return true;
		const schemaNames = name.length === 2 ? [name[0]] : searchPathOf(rules, this.#databaseSchema);
		return schemaNames.some((schemaName) => {
			const namespace = this.#databaseSchema?.schemas.find((item) => isSameName(rules, item.name, schemaName));
			return namespace?.types === undefined || namespace.types.some((item) => isSameName(rules, item, typeName));
		});
	}

	/**
	 * True when the relation is missing although the text changes it: the description lacks it, and no statement defines it or
	 * renames another relation to it. A statement that changes a relation does not create it.
	 */
	isMissingDespiteChanges(name: QualifiedName): boolean {
		return this.isMissingProven(name, true)
			&& findRelation(this.dialect.names, name, this.#databaseSchema).status === 'missing';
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
	const isColumnlessSequence = (relation: SchemaRelation): boolean =>
		relation.kind === 'sequence' && relation.columns.length === 0 && relation.isPartial !== true;
	const hasColumnlessSequence =
		databaseSchema?.schemas.some((namespace) => namespace.relations.some(isColumnlessSequence)) ?? false;
	if (relations.size === 0 && functions.size === 0 && !hasColumnlessSequence) return databaseSchema;
	const rules = dialect.names;
	const searchPath = searchPathOf(rules, databaseSchema);
	const namespaces = new Map<string, Omit<SchemaNamespace, 'relations'> & { relations: SchemaRelation[] }>();
	// A function of the text can take a row, so `t.name` can call it. Its schema does not matter for that.
	for (const namespace of databaseSchema?.schemas ?? []) {
		const namespaceFunctions = namespace.functions === undefined || functions.size === 0
			? namespace.functions
			: [...namespace.functions, ...[...functions].map((name) => ({ name }))];
		const namespaceRelations = namespace.relations.map((
			relation,
		) => (isColumnlessSequence(relation) ? { ...relation, isPartial: true } : relation));
		namespaces.set(rules.nameKey(namespace.name), {
			...namespace,
			relations: namespaceRelations,
			...(namespaceFunctions !== undefined ? { functions: namespaceFunctions } : {}),
		});
	}
	const findDatabaseRelation = (reference: Reference): { namespace: string; relation: SchemaRelation } | undefined => {
		const schemas = reference.schema !== undefined ? [reference.schema] : searchPath;
		for (const schemaName of schemas) {
			const relation = databaseSchema?.schemas.find((namespace) => isSameName(rules, namespace.name, schemaName))
				?.relations.find((item) => isSameName(rules, item.name, reference.name));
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
		if (kind === 'sequence') { for (const name of dialect.problems.sequenceColumns) columns.add(name); }
		// The columns keep the order of their one source. Two sources, or a change, can give any order.
		const databaseNames = database?.relation.columns.map((column) => rules.nameKey(column.name)).join('\u0000');
		const isOrdered = !relation.isChanged && relation.copies.length === 0
			&& (relation.definitionCount === 0
				? database !== undefined
				: relation.definitionCount === 1
					&& (databaseNames === undefined
						|| databaseNames === [...relation.columns].map((name) => rules.nameKey(name)).join('\u0000')));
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

/** The nodes that are one level of name lookup. */
const queryKinds: ReadonlySet<string> = new Set([
	'select',
	'values',
	'setOperation',
	'parenthesizedQuery',
	'insert',
	'update',
	'delete',
	'merge',
]);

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

	#parentInfo: Map<NodeLike, { readonly parent: NodeLike; readonly field: string }> | undefined;

	/** The clause that holds the node. The parents are read on the first use, because most statements have no problem. */
	#clauseOf(node: AstNode): NameClause {
		if (this.#parentInfo === undefined) {
			const parents = new Map<NodeLike, { readonly parent: NodeLike; readonly field: string }>();
			walk(this.#context.dialect.names.childFields, this.#statement, {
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
			if (parent.kind === 'windowSpecification' && (field === 'partitionBy' || field === 'orderBy')) {
				return field === 'orderBy' ? 'windowOrderBy' : 'windowPartitionBy';
			}
			if (parent.kind === 'jsonTable' && field === 'document') return 'tableFunction';
			if ((parent.kind === 'inSubquery' || parent.kind === 'subqueryComparison') && field === 'expression') {
				return 'subqueryOperand';
			}
			if (queryKinds.has(parent.kind)) return clauseFields[field] ?? 'other';
		}
		return 'other';
	}

	run(): StatementProblem[] {
		const names = this.#rules.statementNames(this.#statement);
		if (names.hasQueries) {
			walk(this.#context.dialect.names.childFields, this.#statement, {
				enter: (node) => {
					if (
						node.kind === 'commonTableExpression' && !this.#rules.isUnusedCommonTableExpressionChecked
						&& this.#analysis.referencesTo(node).length === 0
					) return 'skip';
					this.#check(node);
					return undefined;
				},
			});
		}
		for (const relation of names.relations) this.#checkNamedRelation(relation);
		return this.problems;
	}

	/** A relation that the statement names outside a query, and the names of its columns. */
	#checkNamedRelation(named: NamedRelation): void {
		const rules = this.#context.dialect.names;
		const { name } = named;
		const result = findRelation(rules, name, this.#context.schema);
		if (result.status === 'missing' || this.#context.isMissingDespiteChanges(name)) {
			if (!this.#context.isMissingProven(name, true) || (named.canBeType === true && this.#context.mayBeType(name))) {
				return;
			}
			const message = named.message?.(
				this.#searchSchemaOf(name),
				rules.creationSchemaOf(searchPathOf(rules, this.#context.schema)),
			);
			this.#addMissingRelation(name, named.tokens, message);
			return;
		}
		const table = result.relation;
		if (result.status !== 'found' || table === null || table.isPartial === true) return;
		const names = this.#context.dialect.names;
		const hasColumn = (column: string): boolean => table.columns.some((item) => this.#isSameColumn(item.name, column));
		const isSystemColumn = (column: string): boolean =>
			table.kind !== 'view' && table.hasSystemColumns !== false && names.systemColumns.has(names.columnKey(column));
		const first = this.problems.length;
		for (const column of named.columns ?? []) {
			if (!hasColumn(column.name) && !(named.canNameSystemColumns === true && isSystemColumn(column.name))) {
				this.#add({ kind: 'unknownColumn', ...column.message, start: column.start, end: column.end });
			}
		}
		for (const expression of named.expressions ?? []) {
			walk(this.#context.dialect.names.childFields, expression, {
				enter: (node) => {
					// A subquery names the columns of its own relations.
					if (queryKinds.has(node.kind)) return 'skip';
					if (
						node.kind !== 'columnReference' || node.name.length > 2
						|| ('withoutColumn' in node && node.withoutColumn !== null)
					) return undefined;
					const column = node.name[node.name.length - 1];
					const isOwnQualifier = node.name.length === 1 || this.#isSame(node.name[0], name[name.length - 1]);
					if (
						isOwnQualifier && (hasColumn(column) || (named.canNameSystemColumns === true && isSystemColumn(column)))
					) return undefined;
					// The name of the relation alone is its whole row.
					if (node.name.length === 1 && names.hasWholeRowReferences && this.#isSame(column, name[name.length - 1])) {
						return undefined;
					}
					const message = named.expressionMessage?.(node.name)
						?? (node.name.length === 1
							? this.#messages.unknownColumn(column, 'other')
							: this.#messages.unknownQualifiedColumn(node.name[0], column, node.name, 'other'));
					this.#add({ kind: 'unknownColumn', ...message, start: node.start, end: node.end });
					return undefined;
				},
			});
		}
		this.problems.splice(
			first,
			Infinity,
			...this.problems.slice(first).sort((left, right) => left.start - right.start),
		);
	}

	/** `x IN table`: a table that is not a CTE of the statement. */
	#checkInTable(node: NodeOfKind<'inTable'>): void {
		const name = node.table;
		if (name.length === 1 && this.#hasCommonTableExpression(name[0])) return;
		const result = findRelation(this.#context.dialect.names, name, this.#context.schema);
		if (result.status !== 'missing' || !this.#context.isMissingProven(name)) return;
		this.#addMissingRelation(name, this.#rules.relationNameTokens(node) ?? []);
	}

	#hasCommonTableExpression(name: string): boolean {
		let isFound = false;
		walk(this.#context.dialect.names.childFields, this.#statement, {
			enter: (node) => {
				if (node.kind === 'commonTableExpression' && this.#isSame(node.name, name)) isFound = true;
				return isFound ? 'stop' : undefined;
			},
		});
		return isFound;
	}

	#check(node: AstNode): void {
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
				this.#add({
					kind: 'ambiguousColumn',
					...this.#messages.ambiguousOutputColumn(this.#clauseOf(node), written),
					start: node.start,
					end: node.end,
				});
				return;
			}
			if (
				parts.length > 1 && result.candidates.length > 1
				&& result.candidates.every((relation) => this.#isSame(relation.referenceName, parts[parts.length - 2]))
			) {
				this.#add({
					kind: 'ambiguousRelation',
					...this.#messages.ambiguousRelation(parts[parts.length - 2], parts, this.#clauseOf(node)),
					start: node.start,
					end: node.end,
				});
				return;
			}
			// A relation that the text defines more than once, or changes, can lack the column in the database. A join or a subquery can hide it.
			if (this.#analysis.relations().some((usage) => usage.relation?.isColumnOrderKnown === false)) return;
			// A name that only some relations have as their own name is a whole-row reference.
			if (
				this.#context.dialect.names.hasWholeRowReferences && parts.length === 1
				&& result.candidates.every((relation) =>
					this.#isSame(relation.referenceName, written)
					&& !relation.columns.some((column) => this.#isSameColumn(column, written))
				)
			) return;
			this.#add({
				kind: 'ambiguousColumn',
				...this.#messages.ambiguousColumn(written, parts, this.#clauseOf(node)),
				start: node.start,
				end: node.end,
			});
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
			this.#addMissingColumn(
				node,
				qualifier,
				written,
				this.#messages.unknownQualifiedColumn(qualifier, written, parts, this.#clauseOf(node)),
			);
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
		const { matches, exact } = closestColumns(
			this.#context.dialect.names,
			candidates,
			qualifier,
			written,
			hasSystemColumns,
		);
		let hint: string | undefined;
		let found: FuzzyMatch[] = [];
		if (!isSystemColumnKnown) {
			hint = undefined;
		} else if (exact.length > 1) {
			if (qualifier === null) hint = this.#messages.qualifyColumnHint;
		} else if (exact.length === 1) {
			// A database can also give a hint for a column that a qualifier makes visible. The analysis shows it only for a system column through a join.
			if (exact[0].needsLateral) hint = this.#messages.lateralColumnHint;
			else if (
				qualifier === null
				&& this.#context.dialect.names.systemColumns.has(this.#context.dialect.names.columnKey(written))
			) hint = this.#messages.qualifySystemColumnHint;
		} else if (isComplete && matches.every((match) => match.candidate.name !== null)) {
			found = matches;
			hint = this.#messages.columnHint(matches.map((match) => `${match.candidate.name}.${match.column}`));
		}
		const range = qualifier === null ? { start: node.start, end: node.end } : lastNameRange(node);
		const replacements = found.map((match): NameReplacement => {
			const entryName = match.candidate.name as string;
			const label = `${entryName}.${match.column}`;
			// An unqualified name needs the qualifier when two hints, or two entries, have the column.
			const isShared = qualifier === null
				&& (found.length !== 1
					|| candidates.filter((candidate) =>
							candidate.relation.columns.some((column) => this.#isSameColumn(column, match.column))
						).length > 1);
			if (isShared) {
				return {
					start: node.start,
					end: node.end,
					text: `${this.#sqlName(entryName)}.${this.#sqlName(match.column)}`,
					label,
				};
			}
			return { ...range, text: this.#sqlName(match.column), label };
		});
		this.#add({
			kind: 'unknownColumn',
			...message,
			start: node.start,
			end: node.end,
			...(hint !== undefined ? { hint } : {}),
			replacements,
		});
	}

	/**
	 * A qualifier that no visible relation has. When a relation of the query has that name but cannot be seen here, the
	 * message is `invalidEntry`, as "invalid reference" of Postgres.
	 */
	#addMissingEntry(
		node: ColumnReference | AllColumns,
		qualifier: string,
		reference: QualifiedName,
		schemaName?: string,
	): void {
		const { candidates } = rangeTableOf(this.#analysis, node, this.#rules.unnamedSubquery);
		// The entry of the table that the name means counts too, under any alias.
		const tableSchema = schemaName ?? this.#context.schemaOf([qualifier]);
		const isTableMatch = (relation: VisibleRelation): boolean =>
			relation.kind === 'table' && this.#isSame(relation.name, qualifier) && tableSchema !== null
			&& this.#isSame(relation.schema, tableSchema);
		const match = schemaName !== undefined
			? candidates.find(({ relation }) => isTableMatch(relation))
			: candidates.find(({ relation }) =>
				this.#isSame(relation.referenceName, qualifier)
				|| (relation.kind === 'cte' && this.#isSame(relation.name, qualifier)) || isTableMatch(relation)
			);
		// With a schema, only a match of the table proves the message.
		if (schemaName !== undefined && match === undefined) return;
		if (match === undefined) {
			this.#add({
				kind: 'unknownRelation',
				...this.#messages.missingEntry(qualifier, reference, this.#clauseOf(node)),
				start: node.start,
				end: node.end,
			});
			return;
		}
		const message = this.#messages.invalidEntry(qualifier, reference, this.#clauseOf(node));
		const alias = match.relation.alias;
		const isVisibleAlias = alias !== null && !this.#isSame(alias, qualifier) && !match.needsLateral
			&& candidates.filter(({ relation }) => this.#isSame(relation.referenceName, alias)).length === 1;
		if (!isVisibleAlias) {
			this.#add({
				kind: 'unknownRelation',
				...message,
				start: node.start,
				end: node.end,
				...(match.needsLateral ? hintOf(this.#messages.lateralTableHint) : {}),
			});
			return;
		}
		const qualifierToken = tokensOf(cstOf(node))[0];
		this.#add({
			kind: 'unknownRelation',
			...message,
			start: node.start,
			end: node.end,
			...hintOf(this.#messages.aliasHint(alias)),
			replacements: qualifierToken === undefined
				? []
				: [{ start: qualifierToken.start, end: qualifierToken.end, text: this.#sqlName(alias), label: alias }],
		});
	}

	#checkAllColumns(node: AllColumns): void {
		if (node.qualifier.length !== 1) return;
		const result = this.#analysis.resolve(node);
		if (result.kind === 'unresolved') this.#addMissingEntry(node, node.qualifier[0], node.qualifier);
		else if (result.kind === 'ambiguous' && result.candidates.length > 1) {
			this.#add({
				kind: 'ambiguousRelation',
				...this.#messages.ambiguousRelation(node.qualifier[0], node.qualifier, this.#clauseOf(node)),
				start: node.start,
				end: node.end,
			});
		}
	}

	#checkAssignment(node: AssignmentTarget): void {
		const result = this.#analysis.resolve(node);
		// A MySQL UPDATE of several tables finds the table of each SET column as it finds the table of a column reference.
		const reference = 'qualifier' in node ? [...node.qualifier, node.name] : [node.name];
		if (result.kind === 'ambiguous') {
			this.#add({
				kind: 'ambiguousColumn',
				...this.#messages.ambiguousColumn(node.name, reference, 'set'),
				start: node.start,
				end: node.end,
			});
			return;
		}
		if (result.kind !== 'unresolved') return;
		if (result.relation === null) {
			const message = reference.length > 1
				? this.#messages.missingEntry(reference[reference.length - 2], reference, 'set')
				: this.#messages.unknownColumn(node.name, 'set');
			this.#add({
				kind: reference.length > 1 ? 'unknownRelation' : 'unknownColumn',
				...message,
				start: node.start,
				end: node.end,
			});
			return;
		}
		if (result.relation.name === null) return;
		const relation = result.relation;
		const nameToken = tokensOf(cstOf(node))[0];
		const range = nameToken === undefined
			? { start: node.start, end: node.end }
			: { start: nameToken.start, end: nameToken.end };
		const { matches } = closestColumns(
			this.#context.dialect.names,
			[{ relation, name: relation.name, needsLateral: false }],
			null,
			node.name,
		);
		const statement = relation.node.kind === 'insert'
			? 'insert'
			: this.#analysis.scopeOf(node)?.node.kind === 'merge'
			? 'merge'
			: 'update';
		this.#add({
			kind: 'unknownColumn',
			...this.#messages.unknownTargetColumn(node.name, relation.name as string, statement, reference),
			...(reference.length > 1 ? { start: node.start, end: node.end } : range),
			replacements: matches.map((match) => ({
				...range,
				text: this.#sqlName(match.column),
				label: `${relation.name}.${match.column}`,
			})),
		});
	}

	#checkRelation(node: Relation): void {
		const result = this.#analysis.resolve(node);
		if (result.kind !== 'relation' || result.status !== 'missing' || !this.#context.isMissingProven(node.name)) return;
		this.#addMissingRelation(node.name, this.#rules.relationNameTokens(node) ?? tokensOf(cstOf(node)));
	}

	#checkInsertTarget(node: Insert): void {
		const result = this.#analysis.resolve(node);
		if (result.kind !== 'relation' || result.status !== 'missing' || !this.#context.isMissingProven(node.table.name)) {
			return;
		}
		this.#addMissingRelation(node.table.name, tokensOf(cstOf(node.table)));
	}

	/** `tokens` are the tokens of the written name. The last one is the relation name. */
	#addMissingRelation(
		name: QualifiedName,
		tokens: readonly CstToken[],
		message = this.#messages.unknownRelation(name.join('.'), this.#searchSchemaOf(name)),
	): void {
		const first = tokens[0];
		const last = tokens[tokens.length - 1];
		if (first === undefined || last === undefined) return;
		const closest = this.#closestRelation(name);
		this.#add({
			kind: 'unknownRelation',
			...message,
			start: first.start,
			end: last.end,
			...(closest !== null
				? {
					...hintOf(this.#messages.relationHint(closest)),
					replacements: [{ start: last.start, end: last.end, text: this.#sqlName(closest), label: closest }],
				}
				: {}),
		});
	}

	/** The closest relation name of the schemas that the name searches, by the rule of the column hints. No database gives a hint here. */
	#closestRelation(name: QualifiedName): string | null {
		const schema = this.#context.schema;
		if (schema === undefined) return null;
		const written = name[name.length - 1];
		const rules = this.#context.dialect.names;
		const schemas = name.length === 2
			? [name[0]]
			: schema.isSearchPathKnown === false
			? schema.schemas.map((namespace) => namespace.name)
			: searchPathOf(rules, schema);
		const relations = schemas.flatMap((schemaName) =>
			schema.schemas.find((namespace) => this.#isSame(namespace.name, schemaName))?.relations ?? []
		);
		return closestRelationName(rules, relations, written);
	}

	/** The first schema that an unqualified name searches, or null for a qualified name. */
	#searchSchemaOf(name: QualifiedName): string | null {
		return name.length > 1 ? null : (searchPathOf(this.#context.dialect.names, this.#context.schema)[0] ?? null);
	}
}

/** The name problems of one statement that has an AST, with the offsets of the AST. */
export function findStatementProblems(statement: Statement, context: ProblemContext): StatementProblem[] {
	if (!context.isProofPossible) return [];
	return new StatementChecker(statement, context).run();
}
