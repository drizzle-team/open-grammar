import { cstOf, find } from '../../../shared/ast/cst-walk.ts';
import { tokensOf } from '../../../shared/ast/cst.ts';
import type { NameRules } from '../../../shared/names/index.ts';
import type { Tables } from '../../../shared/parser/tables.ts';
import type { CstToken } from '../../../shared/parser/types.ts';
import type {
	NamedColumn,
	NameDialect,
	NamedRelation,
	ProblemMessage,
	ProblemRules,
	StatementNames,
} from '../../../shared/problems/name-problems.ts';
import { childFields } from './ast/schema.ts';
import type { Statement } from './ast/types/statement.ts';
import type { AlterTable, AlterTableAction, CreateIndex, CreateTrigger } from './ast/types/tables.ts';
import type { Drop } from './ast/types/utility.ts';
import { nameKey } from './lexer.ts';
import { nameFallbackTokensOf } from './token-filter.ts';

/** A statement whose names the database does not check, or that names nothing that the schema description holds. */
export const noNames: StatementNames = { hasQueries: false, relations: [] };

/** A statement whose names count where the name analysis places them in a query. */
export const queryNames: StatementNames = { hasQueries: true, relations: [] };

/**
 * True for a name that a dialect on parse.y reads back as another name or a keyword without quotes. `keywords` maps each keyword
 * in lower case to its token. The keyword tokens that the parser reads as a name where a name stands need no quotes: those with
 * a fallback to ID, the join words, INDEXED, and WINDOW, OVER and FILTER, which the token filter makes names. CAST and RAISE start
 * an expression, and the words of CTIME_KW are the current time where a value stands, so these need quotes.
 */
function needsQuotesOf(tables: Tables, keywords: ReadonlyMap<string, string>): (name: string) => boolean {
	const nameKeywordTokens: ReadonlySet<string> = new Set([
		...[...nameFallbackTokensOf(tables)].filter((token) =>
			token !== 'CAST' && token !== 'RAISE' && token !== 'CTIME_KW'
		),
		'JOIN_KW',
		'INDEXED',
		'WINDOW',
		'OVER',
		'FILTER',
	]);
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
	childFields,
	nameKey,
	columnKey: nameKey,
	matchesOtherCase: () => true,
	catalogSchema: null,
	catalogRelationName: /^(?:sqlite_|pragma_|(?:json_each|json_tree|jsonb_each|jsonb_tree|dbstat)$)/,
	defaultSearchPath: (
		schemaNames,
	) => ['temp', 'main', ...schemaNames.filter((name) => nameKey(name) !== 'temp' && nameKey(name) !== 'main')],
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
	transparentStatements: new Set(['explain', 'createView', 'createTableAs']),
	isDatabaseSchema: false,
	valuesColumnName: (index) => `column${index + 1}`,
	// The database names an output column by the text of its expression, which the analysis does not see.
	outputName: (
		expression,
	) => (expression.kind === 'columnReference' ? expression.name[expression.name.length - 1] : undefined),
};

function problem(message: string): ProblemMessage {
	return { message };
}

/** The table of CREATE INDEX or CREATE TRIGGER. SQLite names the schema in the message only for an object that is not temporary. */
function definitionTable(statement: CreateIndex | CreateTrigger): NamedRelation {
	const { table } = statement;
	return {
		name: table,
		tokens: problemRules.relationNameTokens(statement) ?? [],
		message: (_schema, creationSchema) =>
			problemRules.messages.unknownRelation(
				(table.length >= 2 || (statement.kind === 'createTrigger' && statement.isTemporary)
					? table
					: [creationSchema, ...table]).join('.'),
				null,
			),
	};
}

/** The index elements that name a column. A name in double quotes that no column has is a string, so it stays out. */
function indexColumns(elements: CreateIndex['elements']): NamedColumn[] {
	const columns: NamedColumn[] = [];
	for (const element of elements) {
		if (element.kind !== 'indexElement' || element.column === null || element.expression !== null) continue;
		// The CST of an element is the list up to the element, so the token of the name is the one at the start of the element.
		const token = tokensOf(cstOf(element)).find((item) => item.start === element.start);
		if (token !== undefined && token.tokenClass !== 'quoted_identifier') {
			columns.push({
				name: element.column,
				start: token.start,
				end: token.end,
				message: problem(`no such column: ${element.column}`),
			});
		}
	}
	return columns;
}

/**
 * ALTER TABLE: the table, and the column of DROP COLUMN, RENAME COLUMN, and ALTER COLUMN of libSQL. The column is the
 * first `nm` of the statement after the table name.
 */
export function alterTableNames(
	statement: Omit<AlterTable, 'actions'> & {
		readonly actions: readonly (AlterTableAction | { readonly kind: 'alterColumn' })[];
	},
): StatementNames {
	const cst = cstOf(statement);
	const columns: NamedColumn[] = [];
	for (const action of statement.actions) {
		if (action.kind !== 'dropColumn' && action.kind !== 'renameColumn' && action.kind !== 'alterColumn') continue;
		const name = cst.type === 'node'
			? cst.children.find((child) => child.type === 'node' && child.kind === 'nm')
			: undefined;
		const token = name === undefined ? undefined : tokensOf(name)[0];
		if (token !== undefined && action.kind !== 'alterColumn') {
			columns.push({
				name: action.column,
				start: token.start,
				end: token.end,
				message: problem(`no such column: "${action.column}"`),
			});
		}
	}
	const name = find(cst, 'fullname');
	return {
		hasQueries: false,
		relations: [{ name: statement.name, tokens: name === null ? [] : tokensOf(name), columns }],
	};
}

/** DROP TABLE and DROP VIEW without IF EXISTS. An index and a trigger are not in the schema description. */
export function dropNames(statement: Omit<Drop, 'objectType'> & { readonly objectType: string }): StatementNames {
	if (statement.hasIfExists || (statement.objectType !== 'table' && statement.objectType !== 'view')) return noNames;
	const relations: NamedRelation[] = [];
	for (const object of statement.objects) {
		if (object.kind !== 'objectName') continue;
		const written = object.name.join('.');
		relations.push({
			name: object.name,
			tokens: tokensOf(cstOf(object)),
			message: () => problemRules.messages.unknownDroppedRelation(statement.objectType, written, null),
		});
	}
	return { hasQueries: false, relations };
}

/** Shared with the statements of the same kind in libSQL. */
export function createIndexNames(statement: CreateIndex): StatementNames {
	return {
		hasQueries: false,
		relations: [{ ...definitionTable(statement), columns: indexColumns(statement.elements), expressions: [statement] }],
	};
}

export function createTriggerNames(statement: CreateTrigger): StatementNames {
	return { hasQueries: false, relations: [definitionTable(statement)] };
}

/**
 * The names that SQLite checks when it prepares a statement. A view is checked only when a statement uses it. ANALYZE and
 * REINDEX can name an index or a collation, which the schema description does not hold. SQLite does not check the
 * table of REFERENCES, and a virtual table gets its columns from its module.
 */
function statementNames(statement: Statement): StatementNames {
	switch (statement.kind) {
		case 'select':
		case 'values':
		case 'setOperation':
		case 'insert':
		case 'update':
		case 'delete':
		case 'explain':
			return queryNames;
		case 'createTableAs':
			return statement.hasIfNotExists ? noNames : queryNames;
		case 'createIndex':
			return createIndexNames(statement);
		case 'createTrigger':
			return createTriggerNames(statement);
		case 'alterTable':
			return alterTableNames(statement);
		case 'drop':
			return dropNames(statement);
		case 'createView':
		case 'createTable':
		case 'createVirtualTable':
		case 'analyze':
		case 'reindex':
		case 'pragma':
		case 'vacuum':
		case 'attach':
		case 'detach':
		case 'beginTransaction':
		case 'commitTransaction':
		case 'rollbackTransaction':
		case 'savepoint':
		case 'releaseSavepoint':
		case 'rollbackToSavepoint':
			return noNames;
	}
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
	isUnusedCommonTableExpressionChecked: false,
	statementNames,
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
			const start = children.findIndex((
				child,
			) => (node.kind === 'createIndex'
				? child.type === 'token' && child.kind === 'ON'
				: child.type === 'node' && child.kind === 'in_op')
			);
			const rest = children.slice(start + 1);
			const end = rest.findIndex((
				child,
			) => (child.type === 'token' ? child.kind !== 'DOT' : child.kind !== 'nm' && child.kind !== 'dbnm'));
			children = end < 0 ? rest : rest.slice(0, end);
		}
		const tokens: CstToken[] = [];
		for (const child of children) {
			if (child.type === 'token' && child.kind === 'AS') break;
			if (child.type === 'token' ? child.kind === 'DOT' : child.kind === 'nm' || child.kind === 'dbnm') {
				tokens.push(...tokensOf(child));
			}
		}
		return tokens.length > 0 ? tokens : null;
	},
	messages: {
		ambiguousOutputColumn: (_clause, name) => problem(`ambiguous column name: ${name}`),
		ambiguousColumn: (_name, reference) => problem(`ambiguous column name: ${reference.join('.')}`),
		ambiguousRelation: (_name, reference) => problem(`ambiguous column name: ${reference.join('.')}`),
		unknownColumn: (name) => problem(`no such column: ${name}`),
		unknownQualifiedColumn: (_qualifier, _name, reference) => problem(`no such column: ${reference.join('.')}`),
		unknownTargetColumn: (name, relation, statement) =>
			problem(statement === 'insert' ? `table ${relation} has no column named ${name}` : `no such column: ${name}`),
		missingEntry: (qualifier, reference) =>
			problem(reference.length === 1 ? `no such table: ${qualifier}` : `no such column: ${reference.join('.')}`),
		invalidEntry: (qualifier, reference) =>
			problem(reference.length === 1 ? `no such table: ${qualifier}` : `no such column: ${reference.join('.')}`),
		unknownRelation: (name) => problem(`no such table: ${name}`),
		unknownDroppedRelation: (objectType, name) =>
			problem(`no such ${objectType === 'view' ? 'view' : 'table'}: ${name}`),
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
