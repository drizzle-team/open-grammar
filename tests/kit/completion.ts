import assert from 'node:assert/strict';
import type { SuggestionList } from '../../shared/completion/types.ts';
import type { ScopeRelation } from '../../shared/names/index.ts';

/** Splits a text with one "|" into the source and the cursor offset. */
export function cursor(text: string): [string, number] {
	const offset = text.indexOf('|');
	assert.ok(offset >= 0, 'The text has no cursor');
	return [text.slice(0, offset) + text.slice(offset + 1), offset];
}

/** The labels of the suggestions, of one kind when `kind` is given. */
export function labels(list: SuggestionList, kind?: string): string[] {
	return list.suggestions.filter((suggestion) => kind === undefined || suggestion.kind === kind).map((suggestion) =>
		suggestion.label
	);
}

/** Each relation of a scope as `kind:alias`, or `kind:name` without an alias. */
export function relationNames(relations: readonly ScopeRelation[]): string[] {
	return relations.map((relation) => `${relation.kind}:${relation.alias ?? relation.name ?? ''}`);
}

export function includesAll(found: readonly string[], expected: readonly string[]): void {
	for (const item of expected) {
		assert.ok(found.includes(item), `${item} is missing from ${JSON.stringify(found.slice(0, 60))}`);
	}
}

export function includesNone(found: readonly string[], unexpected: readonly string[]): void {
	for (const item of unexpected) {
		assert.ok(!found.includes(item), `${item} must not be in ${JSON.stringify(found.slice(0, 60))}`);
	}
}
