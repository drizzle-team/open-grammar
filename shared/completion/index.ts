export {
	type CompletionDialect,
	type CompletionRules,
	type SyntaxAnalysis,
	SyntaxEngine,
	syntaxOf,
	type TokenizedText,
	wordRangeAt,
} from './engine.ts';
export {
	childOfKind,
	findFirst,
	hasMissingToken,
	pathTo,
	pushChildren,
	rangeOf,
	resolvedRelation,
	scopeOf,
} from './scope-tree.ts';
export { buildSuggestions, keywordCaseAt, SchemaIndex } from './suggestions.ts';
export type * from './types.ts';
