import type { ArrangeSuggestions, Suggestion, SuggestionContext } from './library.ts';

const systemSchemas = new Set(['pg_catalog', 'information_schema']);

function isSystemSchema(name: string | undefined): boolean {
	return name !== undefined && systemSchemas.has(name);
}

/** True when the person asks for system objects: a system schema as the qualifier, or a prefix that starts like a system name. */
function wantsSystemObjects(context: SuggestionContext): boolean {
	const prefix = context.prefix.toLowerCase();
	return context.qualifier.some((name) => isSystemSchema(name.toLowerCase())) || prefix.startsWith('pg_')
		|| prefix.startsWith('information_schema');
}

function isSystemObject(suggestion: Suggestion, context: SuggestionContext): boolean {
	switch (suggestion.kind) {
		case 'schema':
			return isSystemSchema(suggestion.label);
		case 'relation':
			return isSystemSchema(suggestion.schema);
		case 'type':
			// The built-in types of `pg_catalog`, such as `text` and `int4`, stay. Its `pg_` types are internal.
			return suggestion.schema === 'information_schema'
				|| (suggestion.schema === 'pg_catalog' && suggestion.label.startsWith('pg_'));
		case 'column': {
			const owner = suggestion.relation;
			if (owner === undefined || !isSystemSchema(owner.schema)) return false;
			// A query that names `pg_class` has no schema in its scope, and the column still comes from `pg_catalog.pg_class`.
			const isInScope = context.relations.some((relation) =>
				relation.name === owner.name && (relation.schema === undefined || relation.schema === owner.schema)
			);
			return !isInScope;
		}
		default:
			return false;
	}
}

/**
 * Hides the relations, schemas and internal types of `pg_catalog` and `information_schema`, and the columns of a system relation
 * that the query does not use. All of them stay when the qualifier is a system schema, or when the prefix starts with `pg_` or `information_schema`.
 */
export const hideSystemObjects: ArrangeSuggestions = (suggestions, context) => {
	if (wantsSystemObjects(context)) return suggestions;
	return suggestions.filter((suggestion) => !isSystemObject(suggestion, context));
};
