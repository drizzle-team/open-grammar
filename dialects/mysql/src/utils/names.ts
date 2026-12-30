import type { QualifiedName } from '../../../../shared/ast/node.ts';
import type { SchemaDescription } from '../../../../shared/names/index.ts';
import * as shared from '../../../../shared/names/index.ts';
import type { AstNode } from '../ast/types/nodes.ts';
import { type LowerCaseTableNames, nameRulesOf, schemaForRules } from '../names.ts';

export type { RelationAccess, VisibleRelationKind, VisibleRelationRole } from '../../../../shared/names/index.ts';
export type { LowerCaseTableNames };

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

export interface AnalyzeOptions extends shared.AnalyzeOptions {
	/** The value of lower_case_table_names of the server. The default is 1, so table names compare without their case. */
	readonly lowerCaseTableNames?: LowerCaseTableNames;
}

/**
 * Looks up a table name in the schema description, as MySQL does: an unqualified name in the current database, which is the
 * first schema of `searchPath`. The result is `missing` only when the description holds that database and it is complete.
 */
export function findRelation(
	name: QualifiedName,
	schema: SchemaDescription | undefined,
	lowerCaseTableNames: LowerCaseTableNames = 1,
): RelationResolution & { readonly kind: 'relation' } {
	return shared.findRelation(nameRulesOf(lowerCaseTableNames), name, schemaForRules(schema, lowerCaseTableNames));
}

/**
 * Reads what the names of a statement mean, with the rules of MySQL. The schema description gives the columns of the tables.
 * Without it, a name that depends on the columns of a table gives `unknown`. A statement of any kind works.
 */
export function analyze(statement: AstNode, options: AnalyzeOptions = {}): NameAnalysis {
	// The analysis gives only nodes of the statement that it reads, so they are MySQL nodes.
	const lowerCaseTableNames = options.lowerCaseTableNames ?? 1;
	return shared.analyze(nameRulesOf(lowerCaseTableNames), statement, {
		...options,
		schema: schemaForRules(options.schema, lowerCaseTableNames),
	}) as NameAnalysis;
}
