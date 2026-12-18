import type { NameDialect, ProblemMessage, ProblemRules, StatementNames } from '../../../shared/problems/name-problems.ts';
import type { NameRules } from '../../../shared/names/index.ts';
import { keywordTokens } from './keywords.ts';

/** A statement whose names the name problems do not check. */
const noNames: StatementNames = { hasQueries: false, relations: [] };

/**
 * The name rules of ClickHouse. A name compares with its case. An unqualified name searches the current database, which is
 * `default` when the description gives no search path. The tables of the database `system` exist on every server.
 */
export const nameRules: NameRules = {
	nameKey: (name) => name,
	columnKey: (name) => name,
	matchesOtherCase: () => false,
	catalogSchema: null,
	catalogRelationName: /^$/,
	defaultSearchPath: () => ['default'],
	creationSchemaOf: (searchPath) => searchPath[0] ?? 'default',
	systemColumns: new Set(),
	canCallFunctionWithRow: false,
	rowFunctionNames: new Set(),
	hasWholeRowReferences: false,
	hasReturningRows: false,
	areExcludedColumnsVisible: false,
	isEveryCommonTableExpressionVisible: true,
	areLaterCommonTableExpressionsVisibleWithRecursive: true,
	isWithOfQueryTermSeparate: false,
	canStarQualifierBeAmbiguous: true,
	outputNameVisibility: () => 'beforeColumns',
	canOutputNameResolveAmbiguousGroupName: false,
	areTargetColumnsVisibleInInsertValues: false,
	insertValueFunctionName: null,
	canOutputNameBeAmbiguous: false,
	isSetOperationOrderLimitedToOutputs: false,
	areSystemColumnsVisibleThroughJoins: false,
	transparentStatements: new Set(),
	isDatabaseSchema: true,
	valuesColumnName: (index) => `c${index + 1}`,
	outputName: (expression) => (expression.kind === 'columnReference' ? expression.name[expression.name.length - 1] : undefined),
};

function problem(message: string): ProblemMessage {
	return { message };
}

/** The rules of the name problems. They check no ClickHouse statement, so the problems have no messages of the server. */
export const problemRules: ProblemRules = {
	sequenceColumns: [],
	searchPathChange: /^use\b/i,
	hiddenDefinition: /^$/,
	unnamedSubquery: 'subquery',
	nameQuote: '`',
	isUnusedCommonTableExpressionChecked: false,
	statementNames: () => noNames,
	relationNameTokens: () => null,
	messages: {
		ambiguousOutputColumn: (_clause, name) => problem(`ambiguous column: ${name}`),
		ambiguousColumn: (_name, reference) => problem(`ambiguous column: ${reference.join('.')}`),
		ambiguousRelation: (_name, reference) => problem(`ambiguous table: ${reference.join('.')}`),
		unknownColumn: (name) => problem(`unknown column: ${name}`),
		unknownQualifiedColumn: (_qualifier, _name, reference) => problem(`unknown column: ${reference.join('.')}`),
		unknownTargetColumn: (name) => problem(`unknown column: ${name}`),
		missingEntry: (qualifier) => problem(`unknown table: ${qualifier}`),
		invalidEntry: (qualifier) => problem(`unknown table: ${qualifier}`),
		unknownRelation: (name) => problem(`unknown table: ${name}`),
		unknownDroppedRelation: (_objectType, name) => problem(`unknown table: ${name}`),
		qualifyColumnHint: undefined,
		qualifySystemColumnHint: undefined,
		lateralColumnHint: undefined,
		lateralTableHint: undefined,
		aliasHint: () => undefined,
		columnHint: () => undefined,
		relationHint: () => undefined,
	},
};

/** True for a name that the lexer reads as another token or that is a keyword: such a name needs backquotes. */
export function needsQuotes(name: string): boolean {
	return !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || keywordTokens.has(name.toUpperCase());
}

/** The name data of ClickHouse. */
export const nameDialect: NameDialect = { names: nameRules, problems: problemRules, needsQuotes };
