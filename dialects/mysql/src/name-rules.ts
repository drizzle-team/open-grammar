import type { SchemaDescription } from '../../../shared/completion/types.ts';
import type { NameDialect } from '../../../shared/dialect.ts';
import type { NameClause, ProblemMessage, ProblemRules } from '../../../shared/name-problems.ts';
import type { NameRules } from '../../../shared/utils/names.ts';
import { cstOf, find, tokensOf } from '../../../shared/utils/cst.ts';
import { lexicalModeOfOptions } from './dialect.ts';
import { reservedKeywords } from './keywords.ts';
import { tokenize } from './lexer.ts';

/**
 * The value of the server variable lower_case_table_names. With 0, database, table and alias names and CTE names compare with
 * their case. With 1 and 2 they compare without it. Column names, column aliases and window names never compare with their case.
 */
export type LowerCaseTableNames = 0 | 1 | 2;

/** The databases of the server. An unqualified name never means a relation of one of them. */
const systemDatabases: ReadonlySet<string> = new Set(['information_schema', 'mysql', 'performance_schema', 'sys']);

const lowerCase = (name: string): string => name.toLowerCase();

/** Fields of a select whose expressions see the aliases of its select list. A subquery of the select list sees them too. */
const aliasFields: ReadonlySet<string> = new Set(['groupBy', 'having', 'orderBy']);

/** The name rules of MySQL for a value of lower_case_table_names. */
export function nameRulesOf(lowerCaseTableNames: LowerCaseTableNames): NameRules {
	return {
		nameKey: lowerCaseTableNames === 0 ? (name) => name : lowerCase,
		columnKey: lowerCase,
		// The server compares the names of information_schema without case for every value of lower_case_table_names.
		matchesOtherCase: (schemaName) => lowerCaseTableNames !== 0 || schemaName.toLowerCase() === 'information_schema',
		catalogSchema: null,
		// Every relation of the system databases needs the database name, so no unqualified name is one of them.
		catalogRelationName: /(?!)/,
		// The search path is the current database. Without a searchPath, a description with one database besides the system
		// databases makes it the current database. Else the current database is unknown, and the empty name stands for it.
		defaultSearchPath(schemaNames) {
			const databases = schemaNames.filter((name) => !systemDatabases.has(name.toLowerCase()));
			return databases.length === 1 ? databases : [''];
		},
		creationSchemaOf: (searchPath) => searchPath[0] ?? '',
		systemColumns: new Set(),
		canCallFunctionWithRow: false,
		rowFunctionNames: new Set(),
		hasWholeRowReferences: false,
		hasReturningRows: false,
		areExcludedColumnsVisible: true,
		isEveryCommonTableExpressionVisible: false,
		areLaterCommonTableExpressionsVisibleWithRecursive: false,
		isWithOfQueryTermSeparate: true,
		canStarQualifierBeAmbiguous: false,
		// HAVING searches the select list first for a name that a GROUP BY column does not have. The analysis does not limit
		// HAVING to the columns of GROUP BY, so the select list counts first there.
		outputNameVisibility: (field, isInSubquery) => (field === 'having' ? 'beforeColumns' : aliasFields.has(field) || (isInSubquery && field === 'targets') ? 'afterColumns' : 'none'),
		canOutputNameResolveAmbiguousGroupName: true,
		canOutputNameBeAmbiguous: true,
		isSetOperationOrderLimitedToOutputs: true,
		areSystemColumnsVisibleThroughJoins: false,
		isOutputNameFromText: true,
		isDatabaseSchema: true,
		unnamedColumn: '',
		valuesColumnName: (index) => `column_${index}`,
		expressionName: () => undefined,
		areTargetColumnsVisibleInInsertValues: true,
		insertValueFunctionName: 'values',
	};
}

/** The words of the clauses in the messages of the server. */
const clauseWords: Readonly<Record<NameClause, string>> = {
	select: 'field list',
	set: 'field list',
	values: 'field list',
	other: 'field list',
	distinctOn: 'field list',
	where: 'where clause',
	on: 'on clause',
	groupBy: 'group statement',
	having: 'having clause',
	orderBy: 'order clause',
	windowPartitionBy: 'window partition by',
	windowOrderBy: 'window order by',
	tableFunction: 'a table function argument',
	subqueryOperand: 'IN/ALL/ANY subquery',
};

function problem(code: string, message: string): ProblemMessage {
	return { message, code };
}

/** Error 1054, ER_BAD_FIELD_ERROR. */
function unknownColumn(reference: readonly string[], clause: NameClause): ProblemMessage {
	return problem('42S22', `Unknown column '${reference.join('.')}' in '${clauseWords[clause]}'`);
}

/** Error 1052, ER_NON_UNIQ_ERROR. The server writes this clause without quotes. */
function ambiguousColumn(reference: readonly string[], clause: NameClause): ProblemMessage {
	return problem('23000', `Column '${reference.join('.')}' in ${clauseWords[clause]} is ambiguous`);
}

/** Error 1051 for `t.*`, ER_BAD_TABLE_ERROR, and 1054 for a column. */
function missingEntry(qualifier: string, reference: readonly string[], clause: NameClause): ProblemMessage {
	return reference.length === 1 ? problem('42S02', `Unknown table '${qualifier}'`) : unknownColumn(reference, clause);
}

function qualifiedName(name: string, schema: string | null): string {
	return schema === null ? name : `${schema}.${name}`;
}

/** The messages and the SQLSTATE codes of MySQL. MySQL gives no hints. */
export const problemRules: ProblemRules = {
	sequenceColumns: [],
	searchPathChange: /^use\b/i,
	// A procedure, a prepared statement and IMPORT TABLE can create relations that the text does not name.
	hiddenDefinition: /^(?:call|execute|prepare|import)\b/i,
	brokenDefinition: /^(?:create|alter|rename)\b/i,
	unnamedSubquery: '',
	nameQuote: '`',
	isViewCheckedAtCreation: true,
	isUnusedCommonTableExpressionChecked: false,
	relationNameTokens(node) {
		const name = find(cstOf(node), 'qualified_name');
		return name === null ? null : tokensOf(name);
	},
	messages: {
		ambiguousOutputColumn: (clause, name) => ambiguousColumn([name], clause),
		ambiguousColumn: (_name, reference, clause) => ambiguousColumn(reference, clause),
		ambiguousRelation: (_name, reference, clause) => ambiguousColumn(reference, clause),
		unknownColumn: (name, clause) => unknownColumn([name], clause),
		unknownQualifiedColumn: (_qualifier, _name, reference, clause) => unknownColumn(reference, clause),
		unknownTargetColumn: (_name, _relation, _statement, reference) => unknownColumn(reference, 'set'),
		missingEntry,
		invalidEntry: missingEntry,
		// Error 1146, ER_NO_SUCH_TABLE.
		unknownRelation: (name, schema) => problem('42S02', `Table '${qualifiedName(name, schema)}' doesn't exist`),
		unknownDroppedRelation: (_objectType, name, schema) => problem('42S02', `Unknown table '${qualifiedName(name, schema)}'`),
		qualifyColumnHint: undefined,
		qualifySystemColumnHint: undefined,
		lateralColumnHint: undefined,
		lateralTableHint: undefined,
		aliasHint: () => undefined,
		columnHint: () => undefined,
		relationHint: () => undefined,
	},
};

/** The keywords that the servers do not reserve, but that stand for an option of SELECT where a column can stand. */
const selectOptionWords: ReadonlySet<string> = new Set(['SQL_BUFFER_RESULT', 'SQL_NO_CACHE']);

const defaultMode = lexicalModeOfOptions({});

/**
 * True when a name needs backticks to be read back as the same name: a name that the lexer does not read as one word, such as
 * `a b` or the number `1e5`, a keyword that some supported version reserves, and the two options of SELECT that are no
 * reserved words. A name that starts with a digit and is no number, such as `1a`, needs none.
 */
export function needsQuotes(name: string): boolean {
	const word = name.toUpperCase();
	if (!/^[A-Za-z0-9_$\u0080-\uffff]+$/.test(name) || reservedKeywords.has(word) || selectOptionWords.has(word)) return true;
	const tokens = tokenize(name, defaultMode).tokens;
	return tokens.length !== 1 || (tokens[0].tokenClass !== 'identifier' && tokens[0].tokenClass !== 'keyword');
}

/**
 * The description as the rules of lower_case_table_names 0 can read it. information_schema compares its names without
 * case also with 0, so with 0 the description proves no name of it missing.
 */
export function schemaForRules(schema: SchemaDescription | undefined, lowerCaseTableNames: LowerCaseTableNames): SchemaDescription | undefined {
	if (schema === undefined || lowerCaseTableNames !== 0) return schema;
	return { ...schema, schemas: schema.schemas.map((namespace) => (namespace.name.toLowerCase() === 'information_schema' ? { ...namespace, isPartial: true } : namespace)) };
}

/** The name data of MySQL for a value of lower_case_table_names. */
export function nameDialectOf(lowerCaseTableNames: LowerCaseTableNames): NameDialect {
	return { names: nameRulesOf(lowerCaseTableNames), problems: problemRules, needsQuotes };
}
