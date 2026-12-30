import type { SchemaDescription } from '../../../../shared/names/index.ts';
import * as shared from '../../../../shared/names/index.ts';
import type { Expression } from '../ast/types/expressions.ts';
import type { QualifiedName } from '../ast/types/node.ts';
import type { AstNode } from '../ast/types/nodes.ts';
import { nameRules } from '../names.ts';

export type {
	AnalyzeOptions,
	RelationAccess,
	VisibleRelationKind,
	VisibleRelationRole,
} from '../../../../shared/names/index.ts';

/** A node that is one level of name lookup. */
export type QueryNode = shared.QueryNode<AstNode>;
/** A relation that a query level makes visible. */
export type VisibleRelation = shared.VisibleRelation<AstNode>;
/** One query level: the relations that it brings into the scope, its CTEs, and the level around it. */
export type QueryScope = shared.QueryScope<AstNode>;
/** What a column reference means. */
export type ColumnResolution = shared.ColumnResolution<AstNode>;
/** What a relation name means. */
export type RelationResolution = shared.RelationResolution<AstNode>;
export type WindowResolution = shared.WindowResolution<AstNode>;
export type RelationReference = shared.RelationReference<AstNode>;
/** A relation of the database that the statement uses. CTEs are not relations of the database. */
export type RelationUsage = shared.RelationUsage<AstNode>;
/** What the names of a statement mean. */
export type NameAnalysis = shared.NameAnalysis<AstNode>;

/**
 * Looks up a relation name in the schema description, as Postgres does for a table name.
 * The result is `missing` only when the description proves it: every schema that the lookup searches is described and complete.
 * A schema that the description does not hold is not proof, and neither is a name with a database, such as `db.public.users`.
 */
export function findRelation(
	name: QualifiedName,
	schema: SchemaDescription | undefined,
): RelationResolution & { readonly kind: 'relation' } {
	return shared.findRelation(nameRules, name, schema);
}

/**
 * Reads what the names of a statement mean, with the rules of Postgres. The schema description gives the columns of the tables.
 * Without it, a name that depends on the columns of a table gives `unknown`. A statement of any kind works.
 * For a statement that is no query or view, the result covers the queries inside it.
 */
export function analyze(statement: AstNode, options: shared.AnalyzeOptions = {}): NameAnalysis {
	// The analysis gives only nodes of the statement that it reads, so they are Postgres nodes.
	return shared.analyze(nameRules, statement, options) as NameAnalysis;
}

/** The name that Postgres gives to a select list column without an alias: null for `?column?`, and undefined when the name depends on the columns of a table. */
export function outputColumnName(expression: Expression): string | null | undefined {
	const isStar = expression.kind === 'allColumns'
		|| (expression.kind === 'indirection' && expression.path.at(-1)?.kind === 'allFieldsSelection');
	if (isStar) return undefined;
	const name = shared.outputName(nameRules, expression);
	return name === '?column?' ? null : name;
}
