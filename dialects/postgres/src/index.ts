export { childOf, findChild, findFilledChild, hasToken } from '../../../shared/ast/cst.ts';
export { AstBuildError, AstNotImplementedError } from '../../../shared/ast/errors.ts';
export type { TextRange } from '../../../shared/ast/node.ts';
export { createCstTransform } from '../../../shared/ast/typed-cst.ts';
export type {
	ChildAt,
	ChildKind,
	ChildOf,
	ChildTokenKind,
	CstProduction,
	CstTerminal,
	CstTransform,
	CstTransformFunctions,
	FilledChildOf,
	ProductionText,
} from '../../../shared/ast/typed-cst.ts';
export type * from '../../../shared/completion/types.ts';
export type { EditorDialect } from '../../../shared/document/sql-document.ts';
export type {
	DocumentKnowledge,
	KnowledgeOrigin,
	KnownColumn,
	KnownFunction,
	KnownRelation,
	KnownSchema,
	KnownSessionName,
	KnownType,
	SessionNameKind,
} from '../../../shared/knowledge/index.ts';
export type {
	JoinSides,
	LocalName,
	SchemaColumn,
	SchemaDescription,
	SchemaForeignKey,
	SchemaFunction,
	SchemaNamespace,
	SchemaRelation,
	ScopeRelation,
	ScopeRelationKind,
	SelectAlias,
	UsingJoin,
} from '../../../shared/names/index.ts';
export type * from '../../../shared/parser/types.ts';
export type { NameProblemKind, NameReplacement } from '../../../shared/problems/name-problems.ts';
export type { StatementSummary, StatementWrite } from '../../../shared/summary.ts';
export type * from './ast/types/index.ts';
export type { AstNode } from './ast/types/nodes.ts';
export {
	createPostgresDialect,
	parse,
	type PostgresDialect,
	postgresDialect,
	type PostgresDialectOptions,
	tokenize,
} from './dialect.ts';
export {
	createDocument,
	createDocumentWith,
	type DocumentOptions,
	type NameProblem,
	postgresEditorDialect,
	type SqlDocument,
} from './document.ts';
export { format, type FormatOptions } from './format.ts';
export type { CstNodes } from './generated/cst.ts';
export type { Keyword, KeywordCategory } from './generated/keywords.ts';
export {
	type FragmentHighlight,
	type FragmentKind,
	type HighlightClass,
	highlightFragment,
	type HighlightToken,
} from './highlight.ts';
export { tokenValue } from './lexer.ts';
export * as utils from './utils/index.ts';
