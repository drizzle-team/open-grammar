import { keywords } from '../generated/keywords.ts';
import type {
	NamePosition,
	SchemaDescription,
	SchemaNamespace,
	SchemaRelation,
	ScopeCompletion,
	ScopeRelation,
	Suggestion,
	SuggestionKind,
	SuggestionList,
	SyntaxCompletion,
} from './types.ts';

/** Keywords that cannot be a table or column name without quotes. */
const quotedKeywords = new Set(keywords.filter((keyword) => keyword.category === 'reserved' || keyword.category === 'type_function_name').map((keyword) => keyword.name));

/** A name that the lexer reads back as the same identifier without quotes. */
function needsQuotes(name: string): boolean {
	return !/^[a-z_][a-z0-9_$]*$/.test(name) || quotedKeywords.has(name);
}

function nameSuggestion(kind: SuggestionKind, name: string, detail?: string): Suggestion {
	const suggestion: { -readonly [K in keyof Suggestion]: Suggestion[K] } = { kind, label: name };
	if (needsQuotes(name)) suggestion.insertText = `"${name.replaceAll('"', '""')}"`;
	if (detail !== undefined) suggestion.detail = detail;
	return suggestion;
}

/** The suggestions in the order of a column position, of a relation position, or of any other position. */
const columnOrder: Readonly<Record<SuggestionKind, number>> = { column: 0, alias: 1, cte: 2, relation: 2, schema: 3, function: 4, type: 5, keyword: 6 };
const relationOrder: Readonly<Record<SuggestionKind, number>> = { cte: 0, relation: 0, schema: 1, function: 2, type: 3, alias: 4, column: 4, keyword: 6 };
const otherOrder: Readonly<Record<SuggestionKind, number>> = { schema: 0, function: 1, type: 1, relation: 2, cte: 2, alias: 3, column: 3, keyword: 6 };

/**
 * Filters the suggestions by the prefix, case-insensitive, removes repeats, and sorts them:
 * a match of the prefix with the same case first, then by kind for the name positions at the cursor.
 */
export function finish(syntax: SyntaxCompletion, suggestions: readonly Suggestion[]): SuggestionList {
	const prefix = syntax.prefix;
	const lowerPrefix = prefix.toLowerCase();
	const order = syntax.positions.includes('column') ? columnOrder : syntax.positions.includes('relation') ? relationOrder : otherOrder;
	const seen = new Set<string>();
	const kept: { suggestion: Suggestion; rank: number; index: number }[] = [];
	for (const suggestion of suggestions) {
		if (!suggestion.label.toLowerCase().startsWith(lowerPrefix)) continue;
		const key = `${suggestion.kind}\u0000${suggestion.label}\u0000${suggestion.detail ?? ''}`;
		if (seen.has(key)) continue;
		seen.add(key);
		const rank = (suggestion.label.startsWith(prefix) ? 0 : 10) + order[suggestion.kind];
		kept.push({ suggestion, rank, index: kept.length });
	}
	kept.sort((left, right) => left.rank - right.rank || left.index - right.index);
	return { replace: syntax.replace, suggestions: kept.map((entry) => entry.suggestion) };
}

function keywordSuggestions(syntax: SyntaxCompletion): Suggestion[] {
	return syntax.keywords.map((keyword) => ({ kind: 'keyword', label: keyword }));
}

export function syntaxSuggestions(syntax: SyntaxCompletion): SuggestionList {
	return finish(syntax, keywordSuggestions(syntax));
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

export function scopeSuggestions(scope: ScopeCompletion): SuggestionList {
	const result: Suggestion[] = [];
	if (scope.qualifier.length > 0) {
		const relation = has(scope.positions, 'column') ? relationByQualifier(scope, scope.qualifier) : undefined;
		for (const column of relation?.columns ?? []) result.push(nameSuggestion('column', column, labelOf(relation as ScopeRelation)));
		return finish(scope, result);
	}
	if (has(scope.positions, 'column')) {
		for (const relation of scope.relations) {
			const label = labelOf(relation);
			for (const column of relation.columns ?? []) result.push(nameSuggestion('column', column, label));
		}
		for (const relation of scope.relations) {
			const label = labelOf(relation);
			if (label !== undefined) result.push(nameSuggestion(relationLabelKind(relation), label));
		}
	}
	if (has(scope.positions, 'relation')) {
		for (const expression of scope.commonTableExpressions) result.push(nameSuggestion('cte', expression.name as string));
	}
	result.push(...keywordSuggestions(scope));
	return finish(scope, result);
}

function sameName(left: string, right: string): boolean {
	return left === right || left.toLowerCase() === right.toLowerCase();
}

function findSchema(description: SchemaDescription, name: string): SchemaNamespace | undefined {
	return description.schemas.find((schema) => schema.name === name) ?? description.schemas.find((schema) => sameName(schema.name, name));
}

function searchPathOf(description: SchemaDescription): SchemaNamespace[] {
	const result: SchemaNamespace[] = [];
	for (const name of description.searchPath ?? ['public']) {
		const schema = findSchema(description, name);
		if (schema !== undefined) result.push(schema);
	}
	return result;
}

function findRelation(description: SchemaDescription, schemaName: string | undefined, name: string): SchemaRelation | undefined {
	const schemas = schemaName !== undefined ? [findSchema(description, schemaName)].filter((schema) => schema !== undefined) : searchPathOf(description);
	for (const schema of schemas) {
		const relation = schema.relations.find((candidate) => candidate.name === name) ?? schema.relations.find((candidate) => sameName(candidate.name, name));
		if (relation !== undefined) return relation;
	}
	return undefined;
}

/** The columns of a scope relation: its own list from the query text, or the columns of the schema relation. */
function columnsOf(description: SchemaDescription, relation: ScopeRelation): Suggestion[] {
	const label = labelOf(relation);
	if (relation.columns !== undefined) return relation.columns.map((column) => nameSuggestion('column', column, label));
	if (relation.kind !== 'table' || relation.name === undefined) return [];
	const found = findRelation(description, relation.schema, relation.name);
	return (found?.columns ?? []).map((column) => nameSuggestion('column', column.name, column.type ?? label));
}

function relationsOfSchema(schema: SchemaNamespace): Suggestion[] {
	return schema.relations.map((relation) => nameSuggestion('relation', relation.name, `${relation.kind} in ${schema.name}`));
}

function functionsOfSchema(schema: SchemaNamespace): Suggestion[] {
	return (schema.functions ?? []).map((fn) => nameSuggestion('function', fn.name, fn.signature));
}

function typesOfSchema(schema: SchemaNamespace): Suggestion[] {
	return (schema.types ?? []).map((type) => nameSuggestion('type', type, schema.name));
}

export function schemaSuggestions(scope: ScopeCompletion, description: SchemaDescription): SuggestionList {
	const positions = scope.positions;
	const result: Suggestion[] = [];
	const searchPath = searchPathOf(description);
	const qualifier = scope.qualifier;

	if (qualifier.length > 0) {
		const qualifiedSchema = findSchema(description, qualifier[qualifier.length - 1]);
		if (has(positions, 'column')) {
			const relation = relationByQualifier(scope, qualifier);
			if (relation !== undefined) {
				result.push(...columnsOf(description, relation));
			} else if (qualifier.length >= 2) {
				const found = findRelation(description, qualifier[qualifier.length - 2], qualifier[qualifier.length - 1]);
				for (const column of found?.columns ?? []) result.push(nameSuggestion('column', column.name, column.type));
			}
			if (relation === undefined && qualifiedSchema !== undefined) result.push(...relationsOfSchema(qualifiedSchema));
		}
		if (qualifiedSchema !== undefined) {
			if (has(positions, 'relation')) result.push(...relationsOfSchema(qualifiedSchema));
			if (has(positions, 'function')) result.push(...functionsOfSchema(qualifiedSchema));
			if (has(positions, 'type')) result.push(...typesOfSchema(qualifiedSchema));
		}
		return finish(scope, result);
	}

	if (has(positions, 'relation')) {
		for (const expression of scope.commonTableExpressions) result.push(nameSuggestion('cte', expression.name as string));
		for (const schema of searchPath) result.push(...relationsOfSchema(schema));
	}
	if (has(positions, 'column')) {
		for (const relation of scope.relations) result.push(...columnsOf(description, relation));
		for (const relation of scope.relations) {
			const label = labelOf(relation);
			if (label !== undefined) result.push(nameSuggestion(relationLabelKind(relation), label));
		}
	}
	if (has(positions, 'relation') || has(positions, 'schema')) {
		for (const schema of description.schemas) result.push(nameSuggestion('schema', schema.name));
	}
	if (has(positions, 'function') || has(positions, 'column')) {
		for (const schema of searchPath) result.push(...functionsOfSchema(schema));
	}
	if (has(positions, 'type')) {
		for (const schema of searchPath) result.push(...typesOfSchema(schema));
	}
	result.push(...keywordSuggestions(scope));
	return finish(scope, result);
}
