import type { DocumentKnowledge, KnowledgeOrigin, SessionNameKind } from '../knowledge/index.ts';
import {
	type JoinSides,
	type NameRules,
	type SchemaDescription,
	type SchemaNamespace,
	type SchemaRelation,
	type ScopeRelation,
	searchPathOf,
} from '../names/index.ts';
import type { LexToken } from '../parser/types.ts';
import type { CompletionDialect, SyntaxAnalysis } from './engine.ts';
import type {
	ForeignKeyEnd,
	KeywordCase,
	NamePosition,
	ScopeCompletion,
	ScopeName,
	Suggestion,
	SuggestionKind,
	SuggestionList,
	SuggestionOrigin,
	SyntaxCompletion,
} from './types.ts';

type NameKey = CompletionDialect['names']['nameKey'];

/** The schema of a relation, a function or a type, or the relation of a column. */
type SuggestionOwner = Pick<Suggestion, 'schema' | 'relation'>;

/** When a name needs quotes, and the quote character that the dialect writes for it, such as `"` or a backtick. */
interface NameQuoting {
	readonly needsQuotes: CompletionDialect['needsQuotes'];
	readonly quote: string;
}

/** The name as the text writes it: in quotes when it needs them. */
function writtenName(quoting: NameQuoting, name: string): string {
	return quoting.needsQuotes(name) ? quotedWith(name, quoting.quote, quoting.quote) : name;
}

function nameSuggestion(
	quoting: NameQuoting,
	kind: SuggestionKind,
	name: string,
	origin: SuggestionOrigin,
	detail?: string,
	owner?: SuggestionOwner,
): Suggestion {
	const suggestion: { -readonly [K in keyof Suggestion]: Suggestion[K] } = { kind, label: name };
	if (quoting.needsQuotes(name)) suggestion.insertText = quotedWith(name, quoting.quote, quoting.quote);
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

/**
 * The suggestions in the order of a column position, of a relation position, or of any other position.
 * The functions of a database are many, so they come after the keywords, and the schemas come last.
 */
const sessionOrder = { preparedStatement: 0, cursor: 0, savepoint: 0, channel: 0, label: 0 } as const;
const columnOrder: Readonly<Record<SuggestionKind, number>> = {
	...sessionOrder,
	allColumns: -1,
	join: -1,
	variable: 0,
	column: 0,
	alias: 1,
	cte: 2,
	relation: 2,
	keyword: 3,
	function: 4,
	type: 5,
	schema: 6,
};
const relationOrder: Readonly<Record<SuggestionKind, number>> = {
	...sessionOrder,
	allColumns: -1,
	join: -1,
	cte: 0,
	relation: 0,
	keyword: 1,
	schema: 2,
	function: 3,
	type: 4,
	alias: 5,
	column: 5,
	variable: 5,
};
const otherOrder: Readonly<Record<SuggestionKind, number>> = {
	...sessionOrder,
	allColumns: -1,
	join: -1,
	variable: 0,
	schema: 0,
	function: 1,
	type: 1,
	relation: 2,
	cte: 2,
	alias: 3,
	column: 3,
	keyword: 6,
};

/** About as many columns as `allColumns` gives. A longer list helps nobody, and each key press builds it again. */
const maxUnscopedColumns = 1000;

/** The order inside the relations: CTEs, the relations that a foreign key links to the query, tables, views, and the system relations. */
function relationRank(suggestion: Suggestion, systemSchemas: ReadonlySet<string>): number {
	if (suggestion.kind !== 'relation') return 0;
	if (suggestion.relatedTo !== undefined) return 1;
	if (suggestion.schema !== undefined && systemSchemas.has(suggestion.schema)) return 4;
	return /view|sequence/.test(suggestion.detail ?? '') ? 3 : 2;
}

/** The knowledge list and the detail of each kind of session name. */
const sessionNames: Readonly<
	Record<
		SessionNameKind,
		{ readonly list: 'preparedStatements' | 'cursors' | 'savepoints' | 'channels'; readonly detail: string }
	>
> = {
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
	'SELECT',
	'INSERT',
	'UPDATE',
	'DELETE',
	'WITH',
	'CREATE',
	'ALTER',
	'DROP',
	'VALUES',
	'TRUNCATE',
	'MERGE',
	'EXPLAIN',
	'BEGIN',
	'COMMIT',
	'ROLLBACK',
	'GRANT',
	'REVOKE',
	'SET',
	'SHOW',
	'COPY',
	'VACUUM',
	'ANALYZE',
	'FROM',
	'WHERE',
	'JOIN',
	'LEFT',
	'INNER',
	'ON',
	'AND',
	'OR',
	'NOT',
	'AS',
	'GROUP',
	'ORDER',
	'BY',
	'HAVING',
	'LIMIT',
	'OFFSET',
	'UNION',
	'DISTINCT',
	'INTO',
	'IN',
	'IS',
	'NULL',
	'LIKE',
	'BETWEEN',
	'CASE',
	'WHEN',
	'THEN',
	'ELSE',
	'END',
	'ASC',
	'DESC',
	'RETURNING',
	'TABLE',
	'USING',
	'RIGHT',
	'FULL',
	'CROSS',
];
const commonKeywordRanks: ReadonlyMap<string, number> = new Map(
	commonKeywords.map((keyword, index) => [keyword, index]),
);

function keywordRank(suggestion: Suggestion): number {
	return suggestion.kind === 'keyword'
		? (commonKeywordRanks.get(suggestion.label.split(' ', 1)[0].toUpperCase()) ?? commonKeywords.length)
		: 0;
}

/** The name in the quotes that open with `opening`. A closing character that is also the opening one is doubled inside. */
function quotedWith(name: string, opening: string, closing: string): string {
	return `${opening}${closing === opening ? name.replaceAll(closing, closing + closing) : name}${closing}`;
}

/**
 * Filters the suggestions by the prefix, case-insensitive, removes repeats, and sorts them:
 * a match of the prefix with the same case first, then by kind for the name positions at the cursor,
 * and the common keywords before the other keywords.
 * After an opening quote, the prefix is the name after it, no keyword fits, and each name is inserted with quotes.
 */
export function finish(
	syntax: SyntaxCompletion,
	suggestions: readonly Suggestion[],
	systemSchemas: ReadonlySet<string>,
	nameQuotes: Readonly<Record<string, string>>,
	quote: string,
): SuggestionList {
	const prefix = syntax.prefix;
	const opening = prefix[0] ?? '';
	const closing = nameQuotes[opening];
	const isQuoted = closing !== undefined;
	const namePrefix = isQuoted
		? (closing === opening ? prefix.slice(1).replaceAll(closing + closing, closing) : prefix.slice(1))
		: prefix;
	const lowerPrefix = namePrefix.toLowerCase();
	const order = syntax.positions.includes('column')
		? columnOrder
		: syntax.positions.includes('relation')
		? relationOrder
		: otherOrder;
	const seen = new Set<string>();
	const kept: { suggestion: Suggestion; rank: number; index: number }[] = [];
	for (const suggestion of suggestions) {
		if (
			!suggestion.label.toLowerCase().startsWith(lowerPrefix)
			|| (isQuoted && (suggestion.kind === 'keyword' || suggestion.kind === 'join'))
		) continue;
		const key = `${suggestion.kind}\u0000${suggestion.label}\u0000${suggestion.detail ?? ''}`;
		if (seen.has(key)) continue;
		seen.add(key);
		const rank = (suggestion.label.startsWith(namePrefix) ? 0 : 1000)
			+ order[suggestion.kind] * 100
			+ relationRank(suggestion, systemSchemas) * 10
			// A built-in function comes after those that the schema or the text names.
			+ (suggestion.origin !== undefined ? originOrder[suggestion.origin] : suggestion.kind === 'function' ? 3 : 0);
		const insertText = suggestion.insertText ?? suggestion.label;
		// A qualified insert text, as for an ambiguous column, keeps its form.
		const entry =
			isQuoted && (insertText === suggestion.label || insertText === quotedWith(suggestion.label, quote, quote))
				? { ...suggestion, insertText: quotedWith(suggestion.label, opening, closing) }
				: suggestion;
		kept.push({ suggestion: entry, rank, index: kept.length });
	}
	kept.sort((left, right) =>
		left.rank - right.rank || keywordRank(left.suggestion) - keywordRank(right.suggestion) || left.index - right.index
	);
	const { replace, qualifier, keywords, positions } = syntax;
	return {
		replace,
		suggestions: kept.map((entry) => entry.suggestion),
		syntax: { replace, prefix, qualifier, keywords, positions },
	};
}

/** The upper or lower case that a keyword case gives at the cursor. `tokens` are the tokens of the whole text. */
export function keywordCaseAt(
	keywordCase: KeywordCase,
	source: string,
	tokens: readonly LexToken[],
	syntax: SyntaxCompletion,
): 'upper' | 'lower' {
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

/** The phrases that people write most with a keyword, where the grammar lets other words follow it too. */
function commonPhrasesOf(keyword: string, keywords: readonly string[]): readonly string[] {
	switch (keyword) {
		case 'LEFT':
		case 'RIGHT':
		case 'FULL':
		case 'INNER':
		case 'CROSS':
		case 'NATURAL':
			return keywords.includes('JOIN') ? [`${keyword} JOIN`] : [keyword];
		case 'IS':
			return ['IS', 'IS NULL', 'IS NOT NULL'];
		case 'NOT':
			return keywords.includes('IN') ? ['NOT', 'NOT IN'] : ['NOT'];
		case 'NULLS':
			return ['NULLS FIRST', 'NULLS LAST'];
		case 'CREATE':
		case 'ALTER':
		case 'DROP':
			return keywords.includes('SELECT') ? [keyword, `${keyword} TABLE`] : [keyword];
		case 'INSERT':
			return keywords.includes('SELECT') ? ['INSERT INTO', 'INSERT'] : [keyword];
		default:
			return [keyword];
	}
}

/** The keywords with the words that follow them. A keyword that is called like a function is a function where a value or a table goes. */
function keywordSuggestions(
	syntax: SyntaxCompletion,
	analysis: SyntaxAnalysis,
	keywordCase: 'upper' | 'lower',
	classes: ReadonlyMap<string, string> | undefined,
): Suggestion[] {
	const inCase = (text: string): string => (keywordCase === 'lower' ? text.toLowerCase() : text);
	const isValuePlace = has(syntax.positions, 'function') || has(syntax.positions, 'relation');
	// A word after the cursor can be the second word of a phrase already.
	const isFollowedByWord = /^\s*[a-z]/i.test(
		analysis.cursor.source.slice(analysis.replace.end, analysis.cursor.statement.end),
	);
	return syntax.keywords.flatMap((keyword): Suggestion[] => {
		if (isValuePlace && analysis.callKeywords.has(keyword)) {
			const detail = classes?.get(keyword.toLowerCase());
			return [{ kind: 'function', label: inCase(keyword), ...(detail !== undefined ? { detail } : {}) }];
		}
		const phrase = analysis.phrases.get(keyword);
		const phrases = phrase !== undefined
			? [phrase]
			: isFollowedByWord
			? [keyword]
			: commonPhrasesOf(keyword, syntax.keywords);
		return phrases.map((label) => ({ kind: 'keyword', label: inCase(label) }));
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
function relationByQualifier(
	scope: ScopeCompletion,
	qualifier: readonly string[],
	key: NameKey,
): ScopeRelation | undefined {
	const name = key(qualifier[qualifier.length - 1]);
	const schema = qualifier.length >= 2 ? key(qualifier[qualifier.length - 2]) : undefined;
	return scope.relations.find((relation) => {
		if (relation.alias !== undefined) return schema === undefined && key(relation.alias) === name;
		return relation.name !== undefined && key(relation.name) === name
			&& (schema === undefined || (relation.schema !== undefined && key(relation.schema) === schema));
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

/** The item with the same name, or else, when the rules allow it in the schema, the first item whose name differs only in case. */
function findByName<T>(maps: NameMaps<T>, name: string, rules: NameRules, schemaName: string): T | undefined {
	return maps.exact.get(name)
		?? (rules.matchesOtherCase(schemaName) ? maps.lowerCase.get(name.toLowerCase()) : undefined);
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

	readonly quoting: NameQuoting;
	readonly systemSchemas: ReadonlySet<string>;
	readonly key: NameKey;
	readonly names: NameRules;
	readonly rules: CompletionDialect['completion'];

	constructor(dialect: CompletionDialect, description?: SchemaDescription) {
		this.names = dialect.names;
		this.quoting = { needsQuotes: dialect.needsQuotes, quote: dialect.problems.nameQuote };
		this.systemSchemas = dialect.completion.systemSchemas;
		this.key = dialect.names.nameKey;
		this.rules = dialect.completion;
		this.description = description ?? { schemas: [] };
		this.schemas = nameMapsOf(this.description.schemas);
		this.relations = new Map(this.description.schemas.map((schema) => [schema, nameMapsOf(schema.relations)]));
		const { catalogSchema } = dialect.names;
		const named = searchPathOf(dialect.names, this.description);
		const namedSchemas: SchemaNamespace[] = [];
		for (const name of named) {
			const schema = findByName(this.schemas, name, this.names, name);
			if (schema !== undefined) namedSchemas.push(schema);
		}
		// The catalog schema is searched first when the search path does not name it. Its relations still come last in the list.
		const catalog = catalogSchema === null ? undefined : this.schemas.exact.get(catalogSchema);
		const isCatalogImplicit = catalog !== undefined && !namedSchemas.includes(catalog);
		this.searchPath = isCatalogImplicit ? [catalog.name, ...named] : named;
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
	readonly quoting: NameQuoting;
	readonly systemSchemas: ReadonlySet<string>;
	readonly key: NameKey;

	constructor(knowledge: DocumentKnowledge, index: SchemaIndex) {
		this.knowledge = knowledge;
		this.index = index;
		this.key = index.key;
		this.quoting = index.quoting;
		this.systemSchemas = index.systemSchemas;
		this.description = index.description;
		this.searchPath = index.searchPath;
	}

	/** The schema namespaces in which an unqualified or a qualified name is looked up. */
	lookupSchemas(schemaName: string | undefined): readonly SchemaNamespace[] {
		if (schemaName === undefined) return this.index.searchPathSchemas;
		const schema = findByName(this.index.schemas, schemaName, this.index.names, schemaName);
		return schema !== undefined ? [schema] : [];
	}

	/** True when a text object is visible under the schema name: the same schema, or for no schema name, no schema or a schema of the search path. */
	isVisible(object: TextObject, schemaName: string | undefined): boolean {
		if (schemaName !== undefined) return object.schema !== undefined && sameName(object.schema, schemaName);
		return object.schema === undefined || this.#isOnSearchPath(object.schema);
	}

	#isOnSearchPath(schemaName: string): boolean {
		return this.searchPath.some((schema) => this.key(schema) === this.key(schemaName));
	}

	findSchemaRelation(
		schemaName: string | undefined,
		name: string,
	): { readonly relation: SchemaRelation; readonly schema: SchemaNamespace } | undefined {
		for (const schema of this.lookupSchemas(schemaName)) {
			const relation = findByName(
				this.index.relations.get(schema) as NameMaps<SchemaRelation>,
				name,
				this.index.names,
				schema.name,
			);
			if (relation !== undefined) return { relation, schema };
		}
		return undefined;
	}

	/**
	 * The relations of the text that a name stands for. A name without a schema in one place and with a schema
	 * of the search path in another place can be the same relation, so both count.
	 */
	findTextRelations(schemaName: string | undefined, name: string): DocumentKnowledge['relations'][number][] {
		const key = this.key;
		return this.knowledge.relations.filter(
			(relation) =>
				key(relation.name) === key(name)
				&& (schemaName === undefined
					? relation.schema === undefined || this.#isOnSearchPath(relation.schema)
					: relation.schema !== undefined
					? key(relation.schema) === key(schemaName)
					: this.#isOnSearchPath(schemaName)),
		);
	}

	/**
	 * True when the schema description holds every schema in which a relation name of the text is looked up, and each is complete.
	 * A relation that the text only uses, and that the description does not have, is then most likely misspelled.
	 */
	#isDescribed(schemaName: string | undefined): boolean {
		const isComplete = (name: string): boolean => {
			const schema = findByName(this.index.schemas, name, this.index.names, name);
			return schema !== undefined && schema.isPartial !== true;
		};
		if (schemaName !== undefined) return isComplete(schemaName);
		if (this.description.isSearchPathKnown === false) {
			return this.description.isPartial !== true
				&& this.description.schemas.every((schema) => schema.isPartial !== true);
		}
		return this.searchPath.every(isComplete);
	}

	/** The columns of a relation: the schema columns first, then the columns that the text defines. Without schema columns, also those that the text uses. */
	columnsOf(schemaName: string | undefined, name: string, label?: string): Suggestion[] {
		const result: Suggestion[] = [];
		const seen = new Set<string>();
		const found = this.findSchemaRelation(schemaName, name);
		const textRelations = this.findTextRelations(schemaName, name);
		const owner = found !== undefined
			? relationOwner(found.relation.name, found.schema.name)
			: relationOwner(name, schemaName ?? textRelations.find((relation) => relation.schema !== undefined)?.schema);
		const described = found?.relation.columns ?? [];
		for (
			const column of [
				...described.filter((item) => item.isPrimaryKey === true),
				...described.filter((item) => item.isPrimaryKey !== true),
			]
		) {
			seen.add(this.key(column.name));
			result.push(nameSuggestion(this.quoting, 'column', column.name, 'schema', column.type ?? label, owner));
		}
		for (const column of textRelations.flatMap((relation) => relation.columns)) {
			if (
				seen.has(this.key(column.name))
				|| (column.origin === 'usage' && found !== undefined && found.relation.columns.length > 0
					&& found.relation.isPartial !== true)
			) continue;
			seen.add(this.key(column.name));
			result.push(
				nameSuggestion(
					this.quoting,
					'column',
					column.name,
					column.origin,
					textDetail(column.origin, column.type),
					owner,
				),
			);
		}
		return result;
	}

	/** The columns of all relations outside the system schemas, each with its relation, for a query that has no FROM clause yet. */
	allColumns(): Suggestion[] {
		const result: Suggestion[] = [];
		for (const relation of this.relations(undefined)) {
			if (relation.schema !== undefined && this.systemSchemas.has(relation.schema)) continue;
			const qualifier = writtenName(this.quoting, relation.label);
			for (const column of this.columnsOf(relation.schema, relation.label)) {
				const detail = column.detail !== undefined ? `${column.detail}, in ${relation.label}` : `in ${relation.label}`;
				result.push({ ...column, insertText: `${qualifier}.${column.insertText ?? column.label}`, detail });
			}
			if (result.length > maxUnscopedColumns) break;
		}
		return result;
	}

	/** The columns of a scope relation: those of its stars and its own list from the query text, or the columns of the relation that it names. */
	scopeColumnsOf(relation: ScopeRelation, label = labelOf(relation)): Suggestion[] {
		if (relation.columns !== undefined) {
			const owner = relation.name !== undefined ? relationOwner(relation.name, relation.schema) : undefined;
			const starred = (relation.starRelations ?? []).flatMap((source) => this.scopeColumnsOf(source, label));
			const named = relation.columns.map((column) =>
				nameSuggestion(this.quoting, 'column', column, 'statement', label, owner)
			);
			const byName = new Map<string, Suggestion>();
			for (const column of [...starred, ...named]) if (!byName.has(column.label)) byName.set(column.label, column);
			return [...byName.values()];
		}
		if (relation.kind !== 'table' || relation.name === undefined) return [];
		return this.columnsOf(relation.schema, relation.name, label);
	}

	/** The table whose columns a scope relation gives under their own names: the table itself, or the only star of a CTE or a subquery. */
	#tableOf(
		relation: ScopeRelation,
	): { readonly relation: SchemaRelation; readonly schema: SchemaNamespace } | undefined {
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
			if (source === undefined || target === undefined || sourceLabel === undefined || targetLabel === undefined) {
				return;
			}
			const endOf = (table: typeof source, label: string, columns: readonly string[]): ForeignKeyEnd => ({
				relation: { name: table.relation.name, schema: table.schema.name },
				...(label !== table.relation.name ? { alias: label } : {}),
				columns,
			});
			const written = (label: string, column: string): string =>
				[label, column].map((name) => writtenName(this.quoting, name)).join('.');
			for (const { columns, references } of source.relation.foreignKeys ?? []) {
				if (
					references.name !== target.relation.name || (references.schema ?? source.schema.name) !== target.schema.name
					|| references.columns.length !== columns.length
				) continue;
				const label = columns.map((column, index) =>
					`${written(sourceLabel, column)} = ${written(targetLabel, references.columns[index])}`
				).join(keywordCase === 'lower' ? ' and ' : ' AND ');
				result.push({
					kind: 'join',
					label,
					detail: 'foreign key',
					origin: 'schema',
					foreignKey: {
						from: endOf(source, sourceLabel, columns),
						references: endOf(target, targetLabel, references.columns),
					},
				});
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

	/** The relations of the query that a foreign key links to a relation, in one direction or the other. */
	#relatedTo(relation: SchemaRelation, schema: SchemaNamespace, scopeRelations: readonly ScopeRelation[]): ScopeName[] {
		const refersTo = (
			from: SchemaRelation,
			fromSchema: SchemaNamespace,
			to: SchemaRelation,
			toSchema: SchemaNamespace,
		): boolean =>
			(from.foreignKeys ?? []).some(({ references }) =>
				references.name === to.name && (references.schema ?? fromSchema.name) === toSchema.name
			);
		return scopeRelations.flatMap((scopeRelation) => {
			const table = this.#tableOf(scopeRelation);
			const label = labelOf(scopeRelation);
			if (table === undefined || label === undefined) return [];
			if (
				!refersTo(relation, schema, table.relation, table.schema)
				&& !refersTo(table.relation, table.schema, relation, schema)
			) return [];
			return [{
				relation: { name: table.relation.name, schema: table.schema.name },
				...(label !== table.relation.name ? { alias: label } : {}),
			}];
		});
	}

	/**
	 * The relations of a schema. Without a schema name: those of the search path, and then those of the other schemas with their schema.
	 * `scopeRelations` are the relations of the query, for the mark of the related ones.
	 */
	relations(schemaName: string | undefined, scopeRelations: readonly ScopeRelation[] = []): Suggestion[] {
		const result: Suggestion[] = [];
		const seen = new Set<string>();
		const add = (relation: SchemaRelation, schema: SchemaNamespace, isQualified: boolean): void => {
			const relatedTo = this.#relatedTo(relation, schema, scopeRelations);
			const detail = `${relatedTo.length > 0 ? 'related ' : ''}${relation.kind} in ${schema.name}`;
			const suggestion = nameSuggestion(this.quoting, 'relation', relation.name, 'schema', detail, {
				schema: schema.name,
			});
			result.push({
				...suggestion,
				...(isQualified
					? { insertText: `${writtenName(this.quoting, schema.name)}.${suggestion.insertText ?? relation.name}` }
					: {}),
				...(relatedTo.length > 0 ? { relatedTo } : {}),
			});
		};
		const listed = schemaName === undefined ? this.index.relationListSchemas : this.lookupSchemas(schemaName);
		for (const schema of listed) {
			for (const relation of schema.relations) {
				if (seen.has(this.key(relation.name))) continue;
				seen.add(this.key(relation.name));
				add(relation, schema, false);
			}
		}
		for (const schema of schemaName === undefined ? this.description.schemas : []) {
			if (listed.includes(schema) || this.systemSchemas.has(schema.name)) continue;
			for (const relation of schema.relations) add(relation, schema, true);
		}
		for (const relation of this.knowledge.relations) {
			if (
				seen.has(this.key(relation.name)) || !this.isVisible(relation, schemaName)
				|| (relation.origin === 'usage' && this.#isDescribed(relation.schema))
			) continue;
			seen.add(this.key(relation.name));
			result.push(
				nameSuggestion(
					this.quoting,
					'relation',
					relation.name,
					relation.origin,
					textDetail(relation.origin, relation.origin === 'definition' ? relation.kind : undefined),
					relation,
				),
			);
		}
		return result;
	}

	functions(
		schemaName: string | undefined,
		keywordCase: 'upper' | 'lower' = 'lower',
		hasBuiltIns = true,
	): Suggestion[] {
		const result: Suggestion[] = [];
		const seen = new Set<string>();
		for (const schema of this.lookupSchemas(schemaName)) {
			for (const fn of schema.functions ?? []) {
				if (seen.has(this.key(fn.name))) continue;
				seen.add(this.key(fn.name));
				result.push(nameSuggestion(this.quoting, 'function', fn.name, 'schema', fn.signature, { schema: schema.name }));
			}
		}
		for (const fn of this.knowledge.functions) {
			if (seen.has(this.key(fn.name)) || !this.isVisible(fn, schemaName) || (hasBuiltIns && fn.isProcedure === true)) {
				continue;
			}
			seen.add(this.key(fn.name));
			result.push(
				nameSuggestion(this.quoting, 'function', fn.name, fn.origin, textDetail(fn.origin, fn.signature), fn),
			);
		}
		const isDescribed = this.description.schemas.some((schema) => schema.functions !== undefined);
		const builtIn = this.index.rules.builtInFunctions;
		if (hasBuiltIns && schemaName === undefined && (builtIn.isInEveryDatabase || !isDescribed)) {
			for (const name of builtIn.names) {
				if (seen.has(this.key(name))) continue;
				const detail = builtIn.classes?.get(name);
				result.push({
					kind: 'function',
					label: keywordCase === 'upper' && builtIn.keepsSpelling !== true ? name.toUpperCase() : name,
					...(detail !== undefined ? { detail } : {}),
				});
			}
		}
		return result;
	}

	types(schemaName: string | undefined): Suggestion[] {
		const result: Suggestion[] = [];
		const seen = new Set<string>();
		for (const schema of this.lookupSchemas(schemaName)) {
			for (const type of schema.types ?? []) {
				if (seen.has(this.key(type))) continue;
				seen.add(this.key(type));
				result.push(nameSuggestion(this.quoting, 'type', type, 'schema', schema.name, { schema: schema.name }));
			}
		}
		for (const type of this.knowledge.types) {
			if (seen.has(this.key(type.name)) || !this.isVisible(type, schemaName)) continue;
			seen.add(this.key(type.name));
			result.push(nameSuggestion(this.quoting, 'type', type.name, type.origin, textDetail(type.origin), type));
		}
		return result;
	}

	schemas(): Suggestion[] {
		const result: Suggestion[] = [];
		const seen = new Set<string>();
		for (const schema of this.description.schemas) {
			seen.add(this.key(schema.name));
			result.push(nameSuggestion(this.quoting, 'schema', schema.name, 'schema'));
		}
		for (const schema of this.knowledge.schemas) {
			if (seen.has(this.key(schema.name))) continue;
			seen.add(this.key(schema.name));
			result.push(nameSuggestion(this.quoting, 'schema', schema.name, schema.origin, textDetail(schema.origin)));
		}
		return result;
	}
}

/**
 * The columns of the relations in scope. A name that two sources give is ambiguous, so it gets one entry per relation:
 * the relation in the detail, and with `isQualified` the insert text qualified with its alias or name. A source is a relation,
 * or the outermost USING join that merges the name for the relations inside it.
 */
function qualifyAmbiguous(
	quoting: NameQuoting,
	key: NameKey,
	scope: ScopeCompletion,
	columnLists: readonly Suggestion[][],
	hiddenLists: readonly Suggestion[][],
	isQualified: boolean,
): Suggestion[] {
	const sourceOf = (index: number, name: string): string => {
		const relation = scope.relations[index];
		let source = `relation ${index}`;
		let width = -1;
		scope.usingJoins.forEach((join, joinIndex) => {
			if (
				join.columns.includes(name) && relation.start >= join.start && relation.end <= join.end
				&& join.end - join.start > width
			) {
				source = `join ${joinIndex}`;
				width = join.end - join.start;
			}
		});
		return source;
	};
	const sources = new Map<string, Set<string>>();
	columnLists.forEach((list, index) => {
		for (const name of new Set(list.map((column) => column.label))) {
			sources.set(key(name), (sources.get(key(name)) ?? new Set()).add(sourceOf(index, name)));
		}
	});
	hiddenLists.forEach((list, index) => {
		for (const column of list) sources.get(key(column.label))?.add(`hidden ${index}`);
	});
	const seen = new Set<string>();
	const result: Suggestion[] = [];
	for (let index = 0; index < columnLists.length; index++) {
		const qualifier = labelOf(scope.relations[index]);
		for (const column of columnLists[index]) {
			if ((sources.get(key(column.label))?.size ?? 0) < 2 || qualifier === undefined) {
				// A merged column gets one entry for its join.
				const entry = `${sourceOf(index, column.label)}\u0000${key(column.label)}`;
				if (!seen.has(entry)) result.push(column);
				seen.add(entry);
				continue;
			}
			const name = column.insertText ?? column.label;
			const detail = column.detail !== undefined && column.detail !== qualifier
				? `${column.detail}, in ${qualifier}`
				: `in ${qualifier}`;
			result.push(
				isQualified
					? { ...column, insertText: `${writtenName(quoting, qualifier)}.${name}`, detail }
					: { ...column, detail },
			);
		}
	}
	return result;
}

/**
 * The words of the dialect at the cursor, and the suggestions without the keywords that they replace: all keywords, or the
 * keyword that is the first word of a phrase of the dialect.
 */
function withDialectWords(
	catalog: Catalog,
	analysis: SyntaxAnalysis,
	keywordCase: 'upper' | 'lower',
	suggestions: readonly Suggestion[],
): Suggestion[] {
	const found = catalog.index.rules.wordsAt?.(analysis);
	if (found === undefined) return [...suggestions];
	const words: Suggestion[] = found.words.map((word) => ({
		kind: word.kind,
		label: word.kind === 'keyword' && word.isExact !== true && keywordCase === 'lower'
			? word.label.toLowerCase()
			: word.label,
		...(word.detail !== undefined ? { detail: word.detail } : {}),
	}));
	const replaced = new Set(words.filter((word) => word.kind === 'keyword').map((word) => word.label.split(' ', 1)[0]));
	return [
		...suggestions.filter((suggestion) =>
			suggestion.kind !== 'keyword' || (!found.replacesKeywords && !replaced.has(suggestion.label))
		),
		...words,
	];
}

/**
 * The system columns of the tables among the relations, when the prefix is the start of their name. A column is never offered
 * without a typed letter, because each table has it.
 */
function typedSystemColumns(
	catalog: Catalog,
	scope: ScopeCompletion,
	relations: readonly ScopeRelation[],
): Suggestion[] {
	const prefix = scope.prefix.toLowerCase();
	const names = catalog.index.rules.typedSystemColumns.filter((name) => prefix !== '' && name.startsWith(prefix));
	if (names.length === 0) return [];
	const tables = relations.filter((relation) => {
		if (relation.kind !== 'table' || relation.name === undefined) return false;
		const table = catalog.findSchemaRelation(relation.schema, relation.name)?.relation;
		return table === undefined || (table.kind === 'table' && table.hasSystemColumns !== false);
	});
	// Each table has the column, so with two tables the name needs the qualifier.
	return tables.flatMap((relation) => {
		const label = labelOf(relation) as string;
		const owner = relationOwner(
			catalog.findSchemaRelation(relation.schema, relation.name as string)?.relation.name ?? (relation.name as string),
			relation.schema,
		);
		const qualifier = writtenName(catalog.quoting, label);
		return names.map((name) => ({
			...nameSuggestion(catalog.quoting, 'column', name, 'schema', label, owner),
			...(tables.length > 1 ? { insertText: `${qualifier}.${name}` } : {}),
		}));
	});
}

/**
 * The suggestion list from the scope at the cursor, the knowledge of the whole text and an optional schema description.
 * For a relation that both know, the schema gives the columns first, and a column that only the text shows follows.
 */
export function buildSuggestions(
	scope: ScopeCompletion,
	analysis: SyntaxAnalysis,
	knowledge: DocumentKnowledge,
	schema: SchemaIndex,
	keywordCase: 'upper' | 'lower',
): SuggestionList {
	const catalog = new Catalog(knowledge, schema);
	const positions = scope.positions;
	const result: Suggestion[] = [];
	const qualifier = scope.qualifier;

	if (qualifier.length > 0) {
		const last = qualifier[qualifier.length - 1];
		if (has(positions, 'column')) {
			const relation = relationByQualifier(scope, qualifier, catalog.key);
			if (relation !== undefined) {
				result.push(...catalog.scopeColumnsOf(relation), ...typedSystemColumns(catalog, scope, [relation]));
			} else {result.push(
					...catalog.columnsOf(qualifier.length >= 2 ? qualifier[qualifier.length - 2] : undefined, last),
				);}
			if (relation === undefined) result.push(...catalog.relations(last));
		}
		if (has(positions, 'relation')) result.push(...catalog.relations(last));
		if (has(positions, 'function') || has(positions, 'routine')) result.push(...catalog.functions(last));
		if (has(positions, 'type')) result.push(...catalog.types(last));
		return finish(
			scope,
			withDialectWords(catalog, analysis, keywordCase, result),
			catalog.systemSchemas,
			catalog.index.rules.nameQuotes,
			catalog.quoting.quote,
		);
	}

	for (const kind of Object.keys(sessionNames) as SessionNameKind[]) {
		if (!has(positions, kind)) continue;
		for (const name of knowledge[sessionNames[kind].list]) {
			result.push(nameSuggestion(catalog.quoting, kind, name.name, name.origin, sessionNames[kind].detail));
		}
	}
	for (const local of scope.localNames ?? []) {
		const isVariable = local.kind === 'parameter' || local.kind === 'variable';
		const kind: SuggestionKind | undefined = isVariable && (has(positions, 'variable') || has(positions, 'column'))
			? 'variable'
			: local.kind === 'cursor' && has(positions, 'cursor')
			? 'cursor'
			: local.kind === 'label' && has(positions, 'label')
			? 'label'
			: undefined;
		if (kind !== undefined) result.push(nameSuggestion(catalog.quoting, kind, local.name, 'statement', local.kind));
	}
	if (has(positions, 'relation')) {
		for (const expression of scope.commonTableExpressions) {
			result.push(nameSuggestion(catalog.quoting, 'cte', expression.name as string, 'statement'));
		}
		result.push(...catalog.relations(undefined, scope.relations));
	}
	if (has(positions, 'column')) {
		if (scope.joinSides !== undefined) result.push(...catalog.joinConditions(scope.joinSides, keywordCase));
		const before = analysis.cursor.before;
		if (scope.prefix === '' && before[before.length - 1]?.kind === 'SELECT') {
			result.push({ kind: 'allColumns', label: '*' });
		}
		const hiddenLists = (scope.hiddenRelations ?? []).map((relation) => catalog.scopeColumnsOf(relation));
		const columnLists = scope.relations.map((relation) => catalog.scopeColumnsOf(relation));
		// A place without a function position takes a plain column name, which has no qualifier.
		const isExpression = has(positions, 'function');
		const qualified = qualifyAmbiguous(catalog.quoting, catalog.key, scope, columnLists, hiddenLists, isExpression);
		let columns = isExpression
			? qualified
			: qualified.filter((suggestion, index, all) =>
				all.findIndex((other) => catalog.key(other.label) === catalog.key(suggestion.label)) === index
			);
		if (scope.usingSides !== undefined) {
			const keysOf = (relations: readonly ScopeRelation[]) =>
				new Set(
					relations.flatMap((relation) =>
						catalog.scopeColumnsOf(relation).map((suggestion) => catalog.key(suggestion.label))
					),
				);
			const [left, right] = [keysOf(scope.usingSides.left), keysOf(scope.usingSides.right)];
			columns = columns.filter((suggestion) =>
				left.has(catalog.key(suggestion.label)) && right.has(catalog.key(suggestion.label))
			);
		}
		const columnNames = new Set(columns.map((suggestion) => suggestion.label));
		for (const { name } of scope.selectAliases) {
			if (!columnNames.has(name)) {
				result.push(nameSuggestion(catalog.quoting, 'column', name, 'statement', 'alias in the select list'));
			}
		}
		result.push(...columns, ...typedSystemColumns(catalog, scope, scope.relations));
		if (scope.relations.length === 0 && (before[0]?.kind === 'SELECT' || before[0]?.kind === 'WITH')) {
			result.push(...catalog.allColumns());
		}
		for (const relation of isExpression ? scope.relations : []) {
			const label = labelOf(relation);
			if (label !== undefined) {
				result.push(nameSuggestion(catalog.quoting, relationLabelKind(relation), label, 'statement'));
			}
		}
	}
	if (has(positions, 'relation') || has(positions, 'schema')) result.push(...catalog.schemas());
	// Where a relation goes, the functions that can stand for one come only with a typed letter. The whole list would hide the relations.
	const namePrefix = catalog.index.rules.nameQuotes[scope.prefix[0] ?? ''] !== undefined
		? scope.prefix.slice(1)
		: scope.prefix;
	const hidesCalls = has(positions, 'relation') && namePrefix === '';
	if (has(positions, 'function') && !hidesCalls) result.push(...catalog.functions(undefined, keywordCase));
	else if (has(positions, 'routine')) result.push(...catalog.functions(undefined, keywordCase, false));
	if (has(positions, 'relation') && !hidesCalls) {
		for (const name of catalog.index.rules.tableFunctions) {
			result.push({
				kind: 'function',
				label: keywordCase === 'upper' && catalog.index.rules.builtInFunctions.keepsSpelling !== true
					? name.toUpperCase()
					: name,
			});
		}
	}
	if (has(positions, 'type')) result.push(...catalog.types(undefined));
	result.push(
		...keywordSuggestions(scope, analysis, keywordCase, catalog.index.rules.builtInFunctions.classes).filter((
			suggestion,
		) => !(hidesCalls && suggestion.kind === 'function')),
	);
	return finish(
		scope,
		withDialectWords(catalog, analysis, keywordCase, result),
		catalog.systemSchemas,
		catalog.index.rules.nameQuotes,
		catalog.quoting.quote,
	);
}
