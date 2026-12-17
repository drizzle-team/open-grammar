import type { Tables } from '../../../shared/parser/tables.ts';
import type { CstToken } from '../../../shared/parser/types.ts';
import type { NameDialect, ProblemMessage, ProblemRules } from '../../../shared/problems/name-problems.ts';
import type { NameRules } from '../../../shared/names/index.ts';
import { cstOf, find } from '../../../shared/ast/cst-walk.ts';
import { tokensOf } from '../../../shared/ast/cst.ts';
import { nameFallbackTokensOf } from './token-filter.ts';
import { nameKey } from './lexer.ts';

/**
 * True for a name that a dialect on parse.y reads back as another name or a keyword without quotes. `keywords` maps each keyword
 * in lower case to its token. The keyword tokens that the parser reads as a name where a name stands need no quotes: those with
 * a fallback to ID, the join words, INDEXED, and WINDOW, OVER and FILTER, which the token filter makes names. CAST and RAISE start
 * an expression, and the words of CTIME_KW are the current time where a value stands, so these need quotes.
 */
function needsQuotesOf(tables: Tables, keywords: ReadonlyMap<string, string>): (name: string) => boolean {
	const nameKeywordTokens: ReadonlySet<string> = new Set([...[...nameFallbackTokensOf(tables)].filter((token) => token !== 'CAST' && token !== 'RAISE' && token !== 'CTIME_KW'), 'JOIN_KW', 'INDEXED', 'WINDOW', 'OVER', 'FILTER']);
	return (name) => {
		if (!/^[A-Za-z_\u0080-￿][A-Za-z0-9_$\u0080-￿]*$/.test(name)) return true;
		const token = keywords.get(nameKey(name));
		return token !== undefined && !nameKeywordTokens.has(token);
	};
}

/**
 * The name rules of SQLite, as `lookupName` in resolve.c applies them. An unqualified name searches `temp`, then `main`,
 * then the attached databases in their order. The tables `sqlite_schema` and `sqlite_master`, the pragma functions such as
 * `pragma_table_list`, the JSON table functions and `dbstat` exist in every database, so their names are never missing.
 */
export const nameRules: NameRules = {
	nameKey,
	columnKey: nameKey,
	matchesOtherCase: () => true,
	catalogSchema: null,
	catalogRelationName: /^(?:sqlite_|pragma_|(?:json_each|json_tree|jsonb_each|jsonb_tree|dbstat)$)/,
	defaultSearchPath: (schemaNames) => ['temp', 'main', ...schemaNames.filter((name) => nameKey(name) !== 'temp' && nameKey(name) !== 'main')],
	creationSchemaOf: () => 'main',
	systemColumns: new Set(['rowid', 'oid', '_rowid_']),
	canCallFunctionWithRow: false,
	rowFunctionNames: new Set(),
	hasWholeRowReferences: false,
	hasReturningRows: false,
	areExcludedColumnsVisible: false,
	isEveryCommonTableExpressionVisible: true,
	areLaterCommonTableExpressionsVisibleWithRecursive: true,
	isWithOfQueryTermSeparate: false,
	canStarQualifierBeAmbiguous: true,
	outputNameVisibility: (field) => (field === 'targets' ? 'none' : 'afterColumns'),
	canOutputNameResolveAmbiguousGroupName: false,
	areTargetColumnsVisibleInInsertValues: false,
	insertValueFunctionName: null,
	canOutputNameBeAmbiguous: false,
	isSetOperationOrderLimitedToOutputs: false,
	areSystemColumnsVisibleThroughJoins: true,
	isOutputNameFromText: true,
	isDatabaseSchema: false,
	unnamedColumn: '',
	valuesColumnName: (index) => `column${index + 1}`,
	expressionName: () => undefined,
};

function problem(message: string): ProblemMessage {
	return { message };
}

/** The messages of SQLite. SQLite has no error codes and gives no hints. */
export const problemRules: ProblemRules = {
	sequenceColumns: [],
	// A database that ATTACH adds is searched for an unqualified name, and the description may not hold it.
	searchPathChange: /^attach\b/i,
	// A virtual table gets its columns from its module, which the text does not show.
	hiddenDefinition: /^create\s+virtual\b/i,
	brokenDefinition: /^(?:create\s+(?:temp\s+|temporary\s+)?(?:table|view|virtual)|alter)\b/i,
	unnamedSubquery: 'subquery',
	nameQuote: '"',
	isViewCheckedAtCreation: false,
	isUnusedCommonTableExpressionChecked: false,
	// SQLite names the schema only for an object that is not temporary.
	definitionTableName: (statement, creationSchema) => (statement.table.length >= 2 || ('isTemporary' in statement && statement.isTemporary) ? statement.table : [creationSchema, ...statement.table]),
	/**
	 * The name is `nm dbnm` in a FROM item, the names before AS in the target of UPDATE and DELETE, the names after ON in
	 * CREATE INDEX, `fullname` in CREATE TRIGGER, and the names after IN in `x IN table`.
	 */
	relationNameTokens(node) {
		const cst = cstOf(node);
		if (cst.type !== 'node') return null;
		if (node.kind === 'createTrigger') {
			const name = find(cst, 'fullname');
			return name === null ? null : tokensOf(name);
		}
		let children = cst.children;
		if (node.kind === 'createIndex' || node.kind === 'inTable') {
			const start = children.findIndex((child) => (node.kind === 'createIndex' ? child.type === 'token' && child.kind === 'ON' : child.type === 'node' && child.kind === 'in_op'));
			const rest = children.slice(start + 1);
			const end = rest.findIndex((child) => (child.type === 'token' ? child.kind !== 'DOT' : child.kind !== 'nm' && child.kind !== 'dbnm'));
			children = end < 0 ? rest : rest.slice(0, end);
		}
		const tokens: CstToken[] = [];
		for (const child of children) {
			if (child.type === 'token' && child.kind === 'AS') break;
			if (child.type === 'token' ? child.kind === 'DOT' : child.kind === 'nm' || child.kind === 'dbnm') tokens.push(...tokensOf(child));
		}
		return tokens.length > 0 ? tokens : null;
	},
	messages: {
		ambiguousOutputColumn: (_clause, name) => problem(`ambiguous column name: ${name}`),
		ambiguousColumn: (_name, reference) => problem(`ambiguous column name: ${reference.join('.')}`),
		ambiguousRelation: (_name, reference) => problem(`ambiguous column name: ${reference.join('.')}`),
		unknownColumn: (name) => problem(`no such column: ${name}`),
		unknownQualifiedColumn: (_qualifier, _name, reference) => problem(`no such column: ${reference.join('.')}`),
		unknownTargetColumn: (name, relation, statement) => problem(statement === 'insert' ? `table ${relation} has no column named ${name}` : `no such column: ${name}`),
		missingEntry: (qualifier, reference) => problem(reference.length === 1 ? `no such table: ${qualifier}` : `no such column: ${reference.join('.')}`),
		invalidEntry: (qualifier, reference) => problem(reference.length === 1 ? `no such table: ${qualifier}` : `no such column: ${reference.join('.')}`),
		unknownRelation: (name) => problem(`no such table: ${name}`),
		unknownDroppedRelation: (objectType, name) => problem(`no such ${objectType === 'view' ? 'view' : 'table'}: ${name}`),
		qualifyColumnHint: undefined,
		qualifySystemColumnHint: undefined,
		lateralColumnHint: undefined,
		lateralTableHint: undefined,
		aliasHint: () => undefined,
		columnHint: () => undefined,
		relationHint: () => undefined,
	},
};

/** The name data of a dialect on parse.y with its tables and keywords. */
export function nameDialectOf(tables: Tables, keywords: ReadonlyMap<string, string>): NameDialect {
	return { names: nameRules, problems: problemRules, needsQuotes: needsQuotesOf(tables, keywords) };
}
