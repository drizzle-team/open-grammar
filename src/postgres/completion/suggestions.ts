import type { LexToken } from '../../core/types.ts';
import { keywords } from '../generated/keywords.ts';
import type {
	DocumentKnowledge,
	ForeignKeyEnd,
	JoinSides,
	KeywordCase,
	KnowledgeOrigin,
	NamePosition,
	SchemaDescription,
	SchemaNamespace,
	SchemaRelation,
	ScopeCompletion,
	SessionNameKind,
	ScopeRelation,
	Suggestion,
	SuggestionKind,
	SuggestionList,
	SuggestionOrigin,
	SyntaxCompletion,
} from './types.ts';

/** Keywords that cannot be a table or column name without quotes. */
const quotedKeywords = new Set(keywords.filter((keyword) => keyword.category === 'reserved' || keyword.category === 'type_function_name').map((keyword) => keyword.name));

/** A name that the lexer reads back as the same identifier without quotes. */
export function needsQuotes(name: string): boolean {
	return !/^[a-z_][a-z0-9_$]*$/.test(name) || quotedKeywords.has(name);
}

/** The schema of a relation, a function or a type, or the relation of a column. */
type SuggestionOwner = Pick<Suggestion, 'schema' | 'relation'>;

function nameSuggestion(kind: SuggestionKind, name: string, origin: SuggestionOrigin, detail?: string, owner?: SuggestionOwner): Suggestion {
	const suggestion: { -readonly [K in keyof Suggestion]: Suggestion[K] } = { kind, label: name };
	if (needsQuotes(name)) suggestion.insertText = `"${name.replaceAll('"', '""')}"`;
	if (detail !== undefined) suggestion.detail = detail;
	suggestion.origin = origin;
	if (owner?.schema !== undefined) suggestion.schema = owner.schema;
	if (owner?.relation !== undefined) suggestion.relation = owner.relation;
	return suggestion;
}

function relationOwner(name: string, schema: string | undefined): SuggestionOwner {
	return { relation: schema !== undefined ? { name, schema } : { name } };
}

/** A fact of the schema or of the statement comes first, then a definition in the text, then a use in the text. */
const originOrder: Readonly<Record<SuggestionOrigin, number>> = { schema: 0, statement: 0, definition: 1, usage: 2 };

/** The detail of a fact from the text: what the text tells, then where it comes from. */
function textDetail(origin: KnowledgeOrigin, fact?: string): string {
	const source = origin === 'definition' ? 'defined in this text' : 'used in this text';
	return fact !== undefined ? `${fact}, ${source}` : source;
}

/** The suggestions in the order of a column position, of a relation position, or of any other position. */
const sessionOrder = { preparedStatement: 0, cursor: 0, savepoint: 0, channel: 0 } as const;
const columnOrder: Readonly<Record<SuggestionKind, number>> = { ...sessionOrder, join: -1, column: 0, alias: 1, cte: 2, relation: 2, schema: 3, function: 4, type: 5, keyword: 6 };
const relationOrder: Readonly<Record<SuggestionKind, number>> = { ...sessionOrder, join: -1, cte: 0, relation: 0, schema: 1, function: 2, type: 3, alias: 4, column: 4, keyword: 6 };
const otherOrder: Readonly<Record<SuggestionKind, number>> = { ...sessionOrder, join: -1, schema: 0, function: 1, type: 1, relation: 2, cte: 2, alias: 3, column: 3, keyword: 6 };

/** The knowledge list and the detail of each kind of session name. */
const sessionNames: Readonly<Record<SessionNameKind, { readonly list: 'preparedStatements' | 'cursors' | 'savepoints' | 'channels'; readonly detail: string }>> = {
	preparedStatement: { list: 'preparedStatements', detail: 'prepared in this text' },
	cursor: { list: 'cursors', detail: 'declared in this text' },
	savepoint: { list: 'savepoints', detail: 'set in this text' },
	channel: { list: 'channels', detail: 'used in this text' },
};

/**
 * The keywords that people write most, in this order: the statement keywords, then the clause keywords.
 * They come before the other keywords, which stay in alphabetical order.
 */
const commonKeywords: readonly string[] = [
	'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'WITH', 'CREATE', 'ALTER', 'DROP', 'VALUES', 'TRUNCATE', 'MERGE', 'EXPLAIN',
	'BEGIN', 'COMMIT', 'ROLLBACK', 'GRANT', 'REVOKE', 'SET', 'SHOW', 'COPY', 'VACUUM', 'ANALYZE',
	'FROM', 'WHERE', 'JOIN', 'LEFT', 'INNER', 'ON', 'AND', 'OR', 'NOT', 'AS', 'GROUP', 'ORDER', 'BY', 'HAVING', 'LIMIT', 'OFFSET',
	'UNION', 'DISTINCT', 'INTO', 'IN', 'IS', 'NULL', 'LIKE', 'BETWEEN', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'ASC', 'DESC',
	'RETURNING', 'TABLE', 'USING', 'RIGHT', 'FULL', 'CROSS',
];
const commonKeywordRanks: ReadonlyMap<string, number> = new Map(commonKeywords.map((keyword, index) => [keyword, index]));

function keywordRank(suggestion: Suggestion): number {
	return suggestion.kind === 'keyword' ? (commonKeywordRanks.get(suggestion.label.split(' ', 1)[0].toUpperCase()) ?? commonKeywords.length) : 0;
}

function quoted(name: string): string {
	return `"${name.replaceAll('"', '""')}"`;
}

/**
 * Filters the suggestions by the prefix, case-insensitive, removes repeats, and sorts them:
 * a match of the prefix with the same case first, then by kind for the name positions at the cursor,
 * and the common keywords before the other keywords.
 * After an opening quote, the prefix is the name after it, no keyword fits, and each name is inserted with quotes.
 */
export function finish(syntax: SyntaxCompletion, suggestions: readonly Suggestion[]): SuggestionList {
	const prefix = syntax.prefix;
	const isQuoted = prefix.startsWith('"');
	const namePrefix = isQuoted ? prefix.slice(1).replaceAll('""', '"') : prefix;
	const lowerPrefix = namePrefix.toLowerCase();
	const order = syntax.positions.includes('column') ? columnOrder : syntax.positions.includes('relation') ? relationOrder : otherOrder;
	const seen = new Set<string>();
	const kept: { suggestion: Suggestion; rank: number; index: number }[] = [];
	for (const suggestion of suggestions) {
		if (!suggestion.label.toLowerCase().startsWith(lowerPrefix) || (isQuoted && (suggestion.kind === 'keyword' || suggestion.kind === 'join'))) continue;
		const key = `${suggestion.kind}\u0000${suggestion.label}\u0000${suggestion.detail ?? ''}`;
		if (seen.has(key)) continue;
		seen.add(key);
		const rank = (suggestion.label.startsWith(namePrefix) ? 0 : 100) + order[suggestion.kind] * 10 + (suggestion.origin !== undefined ? originOrder[suggestion.origin] : 0);
		const insertText = suggestion.insertText ?? suggestion.label;
		// A qualified insert text, as for an ambiguous column, keeps its form.
		const entry = isQuoted && (insertText === suggestion.label || insertText === quoted(suggestion.label)) ? { ...suggestion, insertText: quoted(suggestion.label) } : suggestion;
		kept.push({ suggestion: entry, rank, index: kept.length });
	}
	kept.sort((left, right) => left.rank - right.rank || keywordRank(left.suggestion) - keywordRank(right.suggestion) || left.index - right.index);
	const { replace, qualifier, keywords, positions } = syntax;
	return { replace, suggestions: kept.map((entry) => entry.suggestion), syntax: { replace, prefix, qualifier, keywords, positions } };
}

/** The upper or lower case that a keyword case gives at the cursor. `tokens` are the tokens of the whole text. */
export function keywordCaseAt(keywordCase: KeywordCase, source: string, tokens: readonly LexToken[], syntax: SyntaxCompletion): 'upper' | 'lower' {
	if (keywordCase !== 'typed') return keywordCase;
	const isLower = (letter: string): boolean => letter !== letter.toUpperCase();
	const letters = syntax.prefix.replace(/[^\p{L}]/gu, '');
	if (letters.length > 0) return letters === letters.toLowerCase() && isLower(letters) ? 'lower' : 'upper';
	for (let index = tokens.length - 1; index >= 0; index--) {
		const token = tokens[index];
		if (token.end > syntax.replace.start || token.tokenClass !== 'keyword') continue;
		const first = /\p{L}/u.exec(source.slice(token.start, token.end));
		return first !== null && isLower(first[0]) ? 'lower' : 'upper';
	}
	return 'upper';
}

function keywordSuggestions(syntax: SyntaxCompletion, phrases: ReadonlyMap<string, string>, keywordCase: 'upper' | 'lower'): Suggestion[] {
	return syntax.keywords.map((keyword) => {
		const phrase = phrases.get(keyword) ?? keyword;
		return { kind: 'keyword', label: keywordCase === 'lower' ? phrase.toLowerCase() : phrase };
	});
}

function labelOf(relation: ScopeRelation): string | undefined {
	return relation.alias ?? relation.name;
}

function relationLabelKind(relation: ScopeRelation): SuggestionKind {
	if (relation.alias !== undefined) return 'alias';
	return relation.kind === 'cte' ? 'cte' : 'relation';
}

/** The scope relation that a qualifier names: by its alias, or by its name if it has no alias. */
function relationByQualifier(scope: ScopeCompletion, qualifier: readonly string[]): ScopeRelation | undefined {
	const name = qualifier[qualifier.length - 1];
	const schema = qualifier.length >= 2 ? qualifier[qualifier.length - 2] : undefined;
	return scope.relations.find((relation) => {
		if (relation.alias !== undefined) return schema === undefined && relation.alias === name;
		return relation.name === name && (schema === undefined || relation.schema === schema);
	});
}

function has(positions: readonly NamePosition[], position: NamePosition): boolean {
	return positions.includes(position);
}

function sameName(left: string, right: string): boolean {
	return left === right || left.toLowerCase() === right.toLowerCase();
}

/** A named object of the text: a relation, a function or a type. */
interface TextObject {
	readonly name: string;
	readonly schema?: string;
}

/** A map from a name to the first item with that name, and one from the lower-case name to the first item with it. */
interface NameMaps<T> {
	readonly exact: ReadonlyMap<string, T>;
	readonly lowerCase: ReadonlyMap<string, T>;
}

function nameMapsOf<T extends { readonly name: string }>(items: readonly T[]): NameMaps<T> {
	const exact = new Map<string, T>();
	const lowerCase = new Map<string, T>();
	for (const item of items) {
		if (!exact.has(item.name)) exact.set(item.name, item);
		const lower = item.name.toLowerCase();
		if (!lowerCase.has(lower)) lowerCase.set(lower, item);
	}
	return { exact, lowerCase };
}

/** The item with the same name, or else the first item whose name differs only in case. */
function findByName<T>(maps: NameMaps<T>, name: string): T | undefined {
	return maps.exact.get(name) ?? maps.lowerCase.get(name.toLowerCase());
}

/** The lookup maps of a schema description. They depend only on the description, so a caller can keep them. */
export class SchemaIndex {
	readonly description: SchemaDescription;
	readonly searchPath: readonly string[];
	readonly schemas: NameMaps<SchemaNamespace>;
	readonly relations: ReadonlyMap<SchemaNamespace, NameMaps<SchemaRelation>>;
	/** The schemas of the search path in the order of name resolution, as the description has them. */
	readonly searchPathSchemas: readonly SchemaNamespace[];
	/** The schemas of the search path in the order of the relation list. */
	readonly relationListSchemas: readonly SchemaNamespace[];

	constructor(description?: SchemaDescription) {
		this.description = description ?? { schemas: [] };
		this.schemas = nameMapsOf(this.description.schemas);
		this.relations = new Map(this.description.schemas.map((schema) => [schema, nameMapsOf(schema.relations)]));
		const named = this.description.searchPath ?? ['public'];
		const namedSchemas: SchemaNamespace[] = [];
		for (const name of named) {
			const schema = findByName(this.schemas, name);
			if (schema !== undefined) namedSchemas.push(schema);
		}
		// Postgres searches pg_catalog first when the search path does not name it. Its relations still come last in the list.
		const catalog = this.schemas.exact.get('pg_catalog');
		const isCatalogImplicit = catalog !== undefined && !namedSchemas.includes(catalog);
		this.searchPath = isCatalogImplicit ? ['pg_catalog', ...named] : named;
		this.searchPathSchemas = isCatalogImplicit ? [catalog, ...namedSchemas] : namedSchemas;
		this.relationListSchemas = isCatalogImplicit ? [...namedSchemas, catalog] : namedSchemas;
	}
}

/** The schema description and the document knowledge, read together. */
class Catalog {
	readonly description: SchemaDescription;
	readonly knowledge: DocumentKnowledge;
	readonly searchPath: readonly string[];
	readonly index: SchemaIndex;

	constructor(knowledge: DocumentKnowledge, index: SchemaIndex) {
		this.knowledge = knowledge;
		this.index = index;
		this.description = index.description;
		this.searchPath = index.searchPath;
	}

	/** The schema namespaces in which an unqualified or a qualified name is looked up. */
	lookupSchemas(schemaName: string | undefined): readonly SchemaNamespace[] {
		if (schemaName === undefined) return this.index.searchPathSchemas;
		const schema = findByName(this.index.schemas, schemaName);
		return schema !== undefined ? [schema] : [];
	}

	/** True when a text object is visible under the schema name: the same schema, or for no schema name, no schema or a schema of the search path. */
	isVisible(object: TextObject, schemaName: string | undefined): boolean {
		if (schemaName !== undefined) return object.schema !== undefined && sameName(object.schema, schemaName);
		return object.schema === undefined || this.searchPath.includes(object.schema);
	}

	findSchemaRelation(schemaName: string | undefined, name: string): { readonly relation: SchemaRelation; readonly schema: SchemaNamespace } | undefined {
		for (const schema of this.lookupSchemas(schemaName)) {
			const relation = findByName(this.index.relations.get(schema) as NameMaps<SchemaRelation>, name);
			if (relation !== undefined) return { relation, schema };
		}
		return undefined;
	}

	/**
	 * The relations of the text that a name stands for. A name without a schema in one place and with a schema
	 * of the search path in another place can be the same relation, so both count.
	 */
	findTextRelations(schemaName: string | undefined, name: string): DocumentKnowledge['relations'][number][] {
		return this.knowledge.relations.filter(
			(relation) =>
				relation.name === name &&
				(relation.schema === schemaName ||
					(schemaName === undefined ? relation.schema !== undefined && this.searchPath.includes(relation.schema) : relation.schema === undefined && this.searchPath.includes(schemaName))),
		);
	}

	/**
	 * True when the schema description holds every schema in which a relation name of the text is looked up, and each is complete.
	 * A relation that the text only uses, and that the description does not have, is then most likely misspelled.
	 */
	#isDescribed(schemaName: string | undefined): boolean {
		const isComplete = (name: string): boolean => {
			const schema = findByName(this.index.schemas, name);
			return schema !== undefined && schema.isPartial !== true;
		};
		if (schemaName !== undefined) return isComplete(schemaName);
		if (this.description.isSearchPathKnown === false) return this.description.isPartial !== true && this.description.schemas.every((schema) => schema.isPartial !== true);
		return this.searchPath.every(isComplete);
	}

	/** The columns of a relation: the schema columns first, then the columns that the text defines. Without schema columns, also those that the text uses. */
	columnsOf(schemaName: string | undefined, name: string, label?: string): Suggestion[] {
		const result: Suggestion[] = [];
		const seen = new Set<string>();
		const found = this.findSchemaRelation(schemaName, name);
		const textRelations = this.findTextRelations(schemaName, name);
		const owner = found !== undefined ? relationOwner(found.relation.name, found.schema.name) : relationOwner(name, schemaName ?? textRelations.find((relation) => relation.schema !== undefined)?.schema);
		for (const column of found?.relation.columns ?? []) {
			seen.add(column.name);
			result.push(nameSuggestion('column', column.name, 'schema', column.type ?? label, owner));
		}
		for (const column of textRelations.flatMap((relation) => relation.columns)) {
			if (seen.has(column.name) || (column.origin === 'usage' && found !== undefined && found.relation.columns.length > 0 && found.relation.isPartial !== true)) continue;
			seen.add(column.name);
			result.push(nameSuggestion('column', column.name, column.origin, textDetail(column.origin, column.type), owner));
		}
		return result;
	}

	/** The columns of a scope relation: those of its stars and its own list from the query text, or the columns of the relation that it names. */
	scopeColumnsOf(relation: ScopeRelation, label = labelOf(relation)): Suggestion[] {
		if (relation.columns !== undefined) {
			const owner = relation.name !== undefined ? relationOwner(relation.name, relation.schema) : undefined;
			const starred = (relation.starRelations ?? []).flatMap((source) => this.scopeColumnsOf(source, label));
			const named = relation.columns.map((column) => nameSuggestion('column', column, 'statement', label, owner));
			const byName = new Map<string, Suggestion>();
			for (const column of [...starred, ...named]) if (!byName.has(column.label)) byName.set(column.label, column);
			return [...byName.values()];
		}
		if (relation.kind !== 'table' || relation.name === undefined) return [];
		return this.columnsOf(relation.schema, relation.name, label);
	}

	/** The table whose columns a scope relation gives under their own names: the table itself, or the only star of a CTE or a subquery. */
	#tableOf(relation: ScopeRelation): { readonly relation: SchemaRelation; readonly schema: SchemaNamespace } | undefined {
		if (relation.starRelations?.length === 1) return this.#tableOf(relation.starRelations[0]);
		if (relation.kind !== 'table' || relation.name === undefined || relation.columns !== undefined) return undefined;
		return this.findSchemaRelation(relation.schema, relation.name);
	}

	/** The conditions that the foreign keys between the two sides of a join give, the nearest relation of the left side first. */
	joinConditions(sides: JoinSides, keywordCase: 'upper' | 'lower'): Suggestion[] {
		const result: Suggestion[] = [];
		const add = (from: ScopeRelation, to: ScopeRelation): void => {
			const source = this.#tableOf(from);
			const target = this.#tableOf(to);
			const [sourceLabel, targetLabel] = [labelOf(from), labelOf(to)];
			if (source === undefined || target === undefined || sourceLabel === undefined || targetLabel === undefined) return;
			const endOf = (table: typeof source, label: string, columns: readonly string[]): ForeignKeyEnd => ({
				relation: { name: table.relation.name, schema: table.schema.name },
				...(label !== table.relation.name ? { alias: label } : {}),
				columns,
			});
			const written = (label: string, column: string): string => [label, column].map((name) => (needsQuotes(name) ? quoted(name) : name)).join('.');
			for (const { columns, references } of source.relation.foreignKeys ?? []) {
				if (references.name !== target.relation.name || (references.schema ?? source.schema.name) !== target.schema.name || references.columns.length !== columns.length) continue;
				const label = columns.map((column, index) => `${written(sourceLabel, column)} = ${written(targetLabel, references.columns[index])}`).join(keywordCase === 'lower' ? ' and ' : ' AND ');
				result.push({ kind: 'join', label, detail: 'foreign key', origin: 'schema', foreignKey: { from: endOf(source, sourceLabel, columns), references: endOf(target, targetLabel, references.columns) } });
			}
		};
		for (const joined of sides.right) {
			for (const other of sides.left.slice().reverse()) {
				add(joined, other);
				add(other, joined);
			}
		}
		return result;
	}

	relations(schemaName: string | undefined): Suggestion[] {
		const result: Suggestion[] = [];
		const seen = new Set<string>();
		for (const schema of schemaName === undefined ? this.index.relationListSchemas : this.lookupSchemas(schemaName)) {
			for (const relation of schema.relations) {
				if (seen.has(relation.name)) continue;
				seen.add(relation.name);
				result.push(nameSuggestion('relation', relation.name, 'schema', `${relation.kind} in ${schema.name}`, { schema: schema.name }));
			}
		}
		for (const relation of this.knowledge.relations) {
			if (seen.has(relation.name) || !this.isVisible(relation, schemaName) || (relation.origin === 'usage' && this.#isDescribed(relation.schema))) continue;
			seen.add(relation.name);
			result.push(nameSuggestion('relation', relation.name, relation.origin, textDetail(relation.origin, relation.origin === 'definition' ? relation.kind : undefined), relation));
		}
		return result;
	}

	functions(schemaName: string | undefined): Suggestion[] {
		const result: Suggestion[] = [];
		const seen = new Set<string>();
		for (const schema of this.lookupSchemas(schemaName)) {
			for (const fn of schema.functions ?? []) {
				if (seen.has(fn.name)) continue;
				seen.add(fn.name);
				result.push(nameSuggestion('function', fn.name, 'schema', fn.signature, { schema: schema.name }));
			}
		}
		for (const fn of this.knowledge.functions) {
			if (seen.has(fn.name) || !this.isVisible(fn, schemaName)) continue;
			seen.add(fn.name);
			result.push(nameSuggestion('function', fn.name, fn.origin, textDetail(fn.origin, fn.signature), fn));
		}
		return result;
	}

	types(schemaName: string | undefined): Suggestion[] {
		const result: Suggestion[] = [];
		const seen = new Set<string>();
		for (const schema of this.lookupSchemas(schemaName)) {
			for (const type of schema.types ?? []) {
				if (seen.has(type)) continue;
				seen.add(type);
				result.push(nameSuggestion('type', type, 'schema', schema.name, { schema: schema.name }));
			}
		}
		for (const type of this.knowledge.types) {
			if (seen.has(type.name) || !this.isVisible(type, schemaName)) continue;
			seen.add(type.name);
			result.push(nameSuggestion('type', type.name, type.origin, textDetail(type.origin), type));
		}
		return result;
	}

	schemas(): Suggestion[] {
		const result: Suggestion[] = [];
		const seen = new Set<string>();
		for (const schema of this.description.schemas) {
			seen.add(schema.name);
			result.push(nameSuggestion('schema', schema.name, 'schema'));
		}
		for (const schema of this.knowledge.schemas) {
			if (seen.has(schema.name)) continue;
			seen.add(schema.name);
			result.push(nameSuggestion('schema', schema.name, schema.origin, textDetail(schema.origin)));
		}
		return result;
	}
}

/**
 * The columns of the relations in scope. A name that two sources give is ambiguous, so it gets one entry per relation:
 * the relation in the detail, and the insert text qualified with its alias or name. A source is a relation,
 * or the outermost USING join that merges the name for the relations inside it.
 */
function qualifyAmbiguous(scope: ScopeCompletion, columnLists: readonly Suggestion[][]): Suggestion[] {
	const sourceOf = (index: number, name: string): string => {
		const relation = scope.relations[index];
		let source = `relation ${index}`;
		let width = -1;
		scope.usingJoins.forEach((join, joinIndex) => {
			if (join.columns.includes(name) && relation.start >= join.start && relation.end <= join.end && join.end - join.start > width) {
				source = `join ${joinIndex}`;
				width = join.end - join.start;
			}
		});
		return source;
	};
	const sources = new Map<string, Set<string>>();
	columnLists.forEach((list, index) => {
		for (const name of new Set(list.map((column) => column.label))) sources.set(name, (sources.get(name) ?? new Set()).add(sourceOf(index, name)));
	});
	const seen = new Set<string>();
	const result: Suggestion[] = [];
	for (let index = 0; index < columnLists.length; index++) {
		const qualifier = labelOf(scope.relations[index]);
		for (const column of columnLists[index]) {
			if ((sources.get(column.label)?.size ?? 0) < 2 || qualifier === undefined) {
				// A merged column gets one entry for its join.
				const key = `${sourceOf(index, column.label)}\u0000${column.label}`;
				if (!seen.has(key)) result.push(column);
				seen.add(key);
				continue;
			}
			const name = column.insertText ?? column.label;
			const detail = column.detail !== undefined && column.detail !== qualifier ? `${column.detail}, in ${qualifier}` : `in ${qualifier}`;
			result.push({ ...column, insertText: `${needsQuotes(qualifier) ? quoted(qualifier) : qualifier}.${name}`, detail });
		}
	}
	return result;
}

/**
 * The suggestion list from the scope at the cursor, the knowledge of the whole text and an optional schema description.
 * For a relation that both know, the schema gives the columns first, and a column that only the text shows follows.
 */
export function buildSuggestions(scope: ScopeCompletion, phrases: ReadonlyMap<string, string>, knowledge: DocumentKnowledge, schema: SchemaIndex, keywordCase: 'upper' | 'lower'): SuggestionList {
	const catalog = new Catalog(knowledge, schema);
	const positions = scope.positions;
	const result: Suggestion[] = [];
	const qualifier = scope.qualifier;

	if (qualifier.length > 0) {
		const last = qualifier[qualifier.length - 1];
		if (has(positions, 'column')) {
			const relation = relationByQualifier(scope, qualifier);
			if (relation !== undefined) result.push(...catalog.scopeColumnsOf(relation));
			else result.push(...catalog.columnsOf(qualifier.length >= 2 ? qualifier[qualifier.length - 2] : undefined, last));
			if (relation === undefined) result.push(...catalog.relations(last));
		}
		if (has(positions, 'relation')) result.push(...catalog.relations(last));
		if (has(positions, 'function')) result.push(...catalog.functions(last));
		if (has(positions, 'type')) result.push(...catalog.types(last));
		return finish(scope, result);
	}

	for (const kind of Object.keys(sessionNames) as SessionNameKind[]) {
		if (!has(positions, kind)) continue;
		for (const name of knowledge[sessionNames[kind].list]) result.push(nameSuggestion(kind, name.name, name.origin, sessionNames[kind].detail));
	}
	if (has(positions, 'relation')) {
		for (const expression of scope.commonTableExpressions) result.push(nameSuggestion('cte', expression.name as string, 'statement'));
		result.push(...catalog.relations(undefined));
	}
	if (has(positions, 'column')) {
		if (scope.joinSides !== undefined) result.push(...catalog.joinConditions(scope.joinSides, keywordCase));
		const columnLists = scope.relations.map((relation) => catalog.scopeColumnsOf(relation));
		result.push(...qualifyAmbiguous(scope, columnLists));
		const columnNames = new Set(result.map((suggestion) => suggestion.label));
		for (const { name } of scope.selectAliases) {
			if (!columnNames.has(name)) result.push(nameSuggestion('column', name, 'statement', 'alias in the select list'));
		}
		for (const relation of scope.relations) {
			const label = labelOf(relation);
			if (label !== undefined) result.push(nameSuggestion(relationLabelKind(relation), label, 'statement'));
		}
	}
	if (has(positions, 'relation') || has(positions, 'schema')) result.push(...catalog.schemas());
	if (has(positions, 'function') || has(positions, 'column')) result.push(...catalog.functions(undefined));
	if (has(positions, 'type')) result.push(...catalog.types(undefined));
	result.push(...keywordSuggestions(scope, phrases, keywordCase));
	return finish(scope, result);
}
