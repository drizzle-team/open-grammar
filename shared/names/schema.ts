import type { QualifiedName } from '../ast/node.ts';
import type { RelationResolution } from './analysis.ts';
import { isSameName, type NameRules } from './rules.ts';

export interface SchemaColumn {
	readonly name: string;
	readonly type?: string;
	/** A primary key column comes first among the columns of its relation. */
	readonly isPrimaryKey?: boolean;
	/** Only for the card of the column. Absent means unknown. */
	readonly isNotNull?: boolean;
}

export interface SchemaForeignKey {
	readonly columns: readonly string[];
	/** The referenced relation and its columns, in the order of `columns`. Without `schema`, it is in the schema of the relation that has the key. */
	readonly references: { readonly schema?: string; readonly name: string; readonly columns: readonly string[] };
}

export interface SchemaRelation {
	readonly name: string;
	readonly kind: 'table' | 'view' | 'materialized view' | 'foreign table' | 'sequence';
	readonly columns: readonly SchemaColumn[];
	/** The completion offers the condition of a foreign key after ON. */
	readonly foreignKeys?: readonly SchemaForeignKey[];
	/** True when the relation can have columns that `columns` does not list, for example while its columns are not loaded. */
	readonly isPartial?: boolean;
	/** False when `columns` lists all columns, but not in the order of the table. A column alias list then gives unknown columns. The default is true. */
	readonly isColumnOrderKnown?: boolean;
	/**
	 * False when the table has none of the system columns of the dialect, such as a SQLite table WITHOUT ROWID, which has no
	 * `rowid`. The default is true. A view never has system columns.
	 */
	readonly hasSystemColumns?: boolean;
}

export interface SchemaFunction {
	readonly name: string;
	readonly signature?: string;
}

export interface SchemaNamespace {
	readonly name: string;
	readonly relations: readonly SchemaRelation[];
	/** True when the schema can have relations that `relations` does not list. */
	readonly isPartial?: boolean;
	readonly functions?: readonly SchemaFunction[];
	readonly types?: readonly string[];
}

/**
 * A description of the database. A consumer reads it from the database catalog. Each level is complete unless its
 * `isPartial` says otherwise: the completion uses all that is given, and the name check reports only what the description proves.
 */
export interface SchemaDescription {
	readonly schemas: readonly SchemaNamespace[];
	/** The schemas whose objects need no qualifier, in the order of the search. The default is ["public"] in Postgres, and in SQLite `temp`, `main` and then the other schemas of `schemas`. */
	readonly searchPath?: readonly string[];
	/** True when the database can have schemas that `schemas` does not list. */
	readonly isPartial?: boolean;
	/**
	 * False when the search path of the session can differ from `searchPath`, for example through a setting of the role.
	 * An unqualified relation name that more than one schema has is then unknown. The default is true.
	 */
	readonly isSearchPathKnown?: boolean;
}

/** The search path of the schema description, or the default path of the dialect for the schemas of the description. */
export function searchPathOf(rules: NameRules, schema: SchemaDescription | undefined): readonly string[] {
	return schema?.searchPath ?? rules.defaultSearchPath(schema?.schemas.map((namespace) => namespace.name) ?? []);
}

/** The schemas that an unqualified relation name searches, in order, with the catalog schema first when the path does not name it. */
export function searchedSchemasOf(rules: NameRules, schema: SchemaDescription | undefined): readonly string[] {
	const path = searchPathOf(rules, schema);
	const catalog = rules.catalogSchema;
	return catalog === null || path.some((name) => isSameName(rules, name, catalog)) ? path : [catalog, ...path];
}

const relationMaps = new WeakMap<
	NameRules,
	WeakMap<readonly SchemaRelation[], { readonly length: number; readonly map: Map<string, SchemaRelation> }>
>();

/**
 * The relation of the list with the key, or undefined. The map of the keys of a list is built on its first lookup, and again
 * when the length of the list changes. The lists of a description are read-only, so the map stays correct.
 */
function relationByKey(
	rules: NameRules,
	relations: readonly SchemaRelation[],
	key: string,
): SchemaRelation | undefined {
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
export function findRelation(
	rules: NameRules,
	name: QualifiedName,
	schema: SchemaDescription | undefined,
): RelationResolution & { readonly kind: 'relation' } {
	const relationName = name[name.length - 1];
	const schemaName = name.length >= 2 ? name[name.length - 2] : null;
	const result = (
		status: 'found' | 'missing' | 'unknown',
		resultSchema: string | null,
		relation: SchemaRelation | null = null,
	) => ({ kind: 'relation' as const, status, schema: resultSchema, name: relationName, relation });
	if (schema === undefined || name.length > 2) return result('unknown', schemaName);
	const relationKey = rules.nameKey(relationName);
	const relationIn = (namespace: SchemaNamespace): SchemaRelation | undefined =>
		relationByKey(rules, namespace.relations, relationKey);
	const namespaceOf = (name: string): SchemaNamespace | undefined =>
		schema.schemas.find((item) => isSameName(rules, item.name, name));
	const { catalogSchema } = rules;
	const isCatalogName = rules.catalogRelationName.test(relationKey);
	if (schemaName !== null) {
		const namespace = namespaceOf(schemaName);
		const relation = namespace === undefined ? undefined : relationIn(namespace);
		if (relation !== undefined) return result('found', schemaName, relation);
		const isCovered = namespace !== undefined && namespace.isPartial !== true
			&& !(isCatalogName && catalogSchema === null);
		return result(isCovered ? 'missing' : 'unknown', schemaName);
	}
	// The catalog schema is searched first. Its relation names have a pattern, so a description without it covers the other names.
	const isCatalogCovered = isCatalogName ? catalogSchema !== null && namespaceOf(catalogSchema) !== undefined : true;
	if (schema.isSearchPathKnown === false) {
		const found = schema.schemas.filter((namespace) => relationIn(namespace) !== undefined);
		if (found.length === 1) return result('found', found[0].name, relationIn(found[0]) as SchemaRelation);
		const isComplete = found.length === 0 && isCatalogCovered && schema.isPartial !== true
			&& schema.schemas.every((namespace) => namespace.isPartial !== true);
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
