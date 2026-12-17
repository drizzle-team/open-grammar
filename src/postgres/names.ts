import type { SchemaDescription } from '../shared/completion/types.ts';
import type { AstNode } from '../shared/utils/ast.ts';
import { analyze as analyzeWith, findRelation as findRelationWith, type AnalyzeOptions, type NameAnalysis, type RelationResolution } from '../shared/utils/names.ts';
import type { QualifiedName } from './ast/types/node.ts';
import { nameRules } from './name-rules.ts';

export type {
	AnalyzeOptions,
	ColumnResolution,
	NameAnalysis,
	QueryNode,
	QueryScope,
	RelationAccess,
	RelationReference,
	RelationResolution,
	RelationUsage,
	VisibleRelation,
	VisibleRelationKind,
	VisibleRelationRole,
	WindowResolution,
} from '../shared/utils/names.ts';

/**
 * Looks up a relation name in the schema description, as Postgres does for a table name.
 * The result is `missing` only when the description proves it: every schema that the lookup searches is described and complete.
 * A schema that the description does not hold is not proof, and neither is a name with a database, such as `db.public.users`.
 */
export function findRelation(name: QualifiedName, schema: SchemaDescription | undefined): RelationResolution & { readonly kind: 'relation' } {
	return findRelationWith(nameRules, name, schema);
}

/**
 * Reads what the names of a statement mean, with the rules of Postgres. The schema description gives the columns of the tables.
 * Without it, a name that depends on the columns of a table gives `unknown`. A statement of any kind works.
 * For a statement that is no query or view, the result covers the queries inside it.
 */
export function analyze(statement: AstNode, options: AnalyzeOptions = {}): NameAnalysis {
	return analyzeWith(nameRules, statement, options);
}
