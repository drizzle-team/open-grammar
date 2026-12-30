export {
	analyze,
	type AnalyzeOptions,
	type ColumnResolution,
	type NameAnalysis,
	outputName,
	type QueryNode,
	type QueryScope,
	type RelationAccess,
	type RelationReference,
	type RelationResolution,
	type RelationUsage,
	type VisibleRelation,
	type VisibleRelationKind,
	type VisibleRelationRole,
	type WindowResolution,
} from './analysis.ts';
export { isSameName, type NameRules } from './rules.ts';
export {
	findRelation,
	type SchemaColumn,
	type SchemaDescription,
	type SchemaForeignKey,
	type SchemaFunction,
	type SchemaNamespace,
	type SchemaRelation,
	searchPathOf,
} from './schema.ts';
export type { JoinSides, LocalName, Scope, ScopeRelation, ScopeRelationKind, SelectAlias, UsingJoin } from './scope.ts';
