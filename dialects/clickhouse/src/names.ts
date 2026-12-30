import { cstOf, findAll } from '../../../shared/ast/cst-walk.ts';
import { tokensOf } from '../../../shared/ast/cst.ts';
import type { QualifiedName } from '../../../shared/ast/node.ts';
import { type NodeLike, walk } from '../../../shared/ast/walk.ts';
import type { NameRules } from '../../../shared/names/index.ts';
import type { CstToken } from '../../../shared/parser/types.ts';
import type {
	NameClause,
	NamedColumn,
	NameDialect,
	NamedRelation,
	ProblemMessage,
	ProblemRules,
	StatementNames,
} from '../../../shared/problems/name-problems.ts';
import { childFields } from './ast/schema.ts';
import type { AstNode } from './ast/types/nodes.ts';
import type { Statement } from './ast/types/statement.ts';
import type { AlterTable } from './ast/types/tables.ts';
import { virtualColumns } from './completion/data.ts';
import { keywords } from './generated/keywords.ts';

/** A statement whose names the server does not check, or that names nothing that the schema description holds. */
const noNames: StatementNames = { hasQueries: false, relations: [] };

/** A statement whose names count where the name analysis places them in a query. */
const queryNames: StatementNames = { hasQueries: true, relations: [] };

const queryKinds: ReadonlySet<string> = new Set(['select', 'setOperation', 'insert', 'update', 'delete']);

/**
 * The functions that the analyzer calls for a name without brackets when no column has the name, in the spellings that
 * the server takes (EXPLAIN QUERY TREE of `SELECT name` for each function of system.functions).
 */
const bareFunctions: readonly string[] = [
	'DATABASE',
	'database',
	'SCHEMA',
	'schema',
	'curdate',
	'CURDATE',
	'currentDatabase',
	'currentHandler',
	'currentRequestURL',
	'currentUser',
	'current_database',
	'CURRENT_DATABASE',
	'current_date',
	'CURRENT_DATE',
	'current_schema',
	'CURRENT_SCHEMA',
	'current_timestamp',
	'CURRENT_TIMESTAMP',
	'current_user',
	'CURRENT_USER',
	'localtime',
	'LOCALTIME',
	'localtimestamp',
	'LOCALTIMESTAMP',
	'now',
	'NOW',
	'session_user',
	'SESSION_USER',
	'today',
	'TODAY',
	'user',
	'USER',
];

/** The first part of each name inside the node. */
function namesInside(node: NodeLike): string[] {
	const names: string[] = [];
	walk(childFields, node as AstNode, {
		enter(child) {
			if (child.kind === 'columnReference') names.push(child.name[0]);
			else if (child.kind === 'allColumns' || child.kind === 'columnsMatcher') {
				names.push(...child.qualifier.slice(0, 1));
			}
		},
	});
	return names;
}

/** The names of WITH expressions of a query, and of the first query of a set operation, which counts for all its queries. */
function withNames(query: AstNode): string[] {
	let first = query;
	while (first.kind === 'setOperation') first = first.left;
	return first.kind === 'select'
		? (first.with?.expressions ?? []).flatMap((expression) => (expression.alias === null ? [] : [expression.alias]))
		: [];
}

/**
 * The names that a node defines for the names inside it, or the names inside it that no column needs to have. A lambda
 * defines its parameters. A query defines the aliases inside its expressions, the names of `WITH expr AS name` and the
 * aliases of ARRAY JOIN, which every part of the query and its subqueries can use, also before the alias. A query without
 * FROM reads `system.one` with its column `dummy`, and a query with STREAM has the column `_time_attribute`. The server
 * puts a WITH expression in the place of its alias and resolves its names there, so they are not checked where it stands.
 * The arguments of a table function name tables, indexes and expressions of another table. The set of `x IN name` and
 * `x IN (name)` can be a table, the names of EXCEPT and COLUMNS after a star and the function of APPLY need not be
 * columns, `ARRAY[x]` builds an array, and the operands of `|` are functions. The pipe syntax names the columns of its
 * steps, which the analysis does not follow.
 */
function definedNames(node: NodeLike): readonly string[] {
	const item = node as AstNode;
	if (item.kind.startsWith('pipe')) return namesInside(item);
	switch (item.kind) {
		case 'lambda':
			return item.parameters.flatMap((
				parameter,
			) => (parameter.alias === null ? [parameter.name] : [parameter.name, parameter.alias]));
		case 'withExpression':
		case 'functionSource':
		case 'streamClause':
			return namesInside(item);
		case 'binaryExpression':
			return item.operator.length === 1 && item.operator[0] === '|' ? namesInside(item) : [];
		case 'inExpression':
			return item.set.kind === 'columnReference' ? [item.set.name[0]] : [];
		case 'inList':
			return item.values.length === 1 && item.values[0].kind === 'columnReference' ? [item.values[0].name[0]] : [];
		case 'arrayElement':
			return item.expression.kind === 'columnReference' && item.expression.name.length === 1
					&& item.expression.name[0].toUpperCase() === 'ARRAY'
				? [item.expression.name[0]]
				: [];
		case 'columnsExcept':
		case 'columnsMatcher':
		case 'columnsApply':
			return (item.kind === 'columnsApply' ? [item.function] : item.columns).flatMap((
				column,
			) => (column.kind === 'columnReference' ? [column.name[0]] : []));
		case 'setOperation':
			return withNames(item);
		case 'select': {
			const names = [...bareFunctions, ...withNames(item)];
			if (item.from.length === 0) names.push('dummy');
			walk(childFields, item, {
				enter(child) {
					if (child !== item && queryKinds.has(child.kind)) return 'skip';
					if (child.kind === 'aliasedExpression') names.push(child.alias);
					else if (child.kind === 'arrayJoin') {
						names.push(...child.targets.flatMap((target) => (target.alias === null ? [] : [target.alias])));
					} else if (
						(child.kind === 'relation' || child.kind === 'subquerySource' || child.kind === 'functionSource')
						&& 'stream' in child && child.stream !== null
					) names.push('_time_attribute');
					return undefined;
				},
			});
			return names;
		}
		default:
			return [];
	}
}

/**
 * The name rules of ClickHouse. Names compare with their case. An unqualified name searches the current database, which is
 * `default` when the description gives no search path. An alias counts before a column of the same name, because the
 * setting prefer_column_name_to_alias is 0 by default, and it counts in every clause and in the subqueries. A star gives
 * no MATERIALIZED and ALIAS columns, which the description does not tell apart, so such a column is a miss.
 */
export const nameRules: NameRules = {
	childFields,
	nameKey: (name) => name,
	columnKey: (name) => name,
	matchesOtherCase: () => false,
	catalogSchema: null,
	catalogRelationName: /(?!)/,
	defaultSearchPath: () => ['default'],
	creationSchemaOf: (searchPath) => searchPath[0] ?? 'default',
	systemColumns: new Set(virtualColumns),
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
	areSystemColumnsVisibleThroughJoins: true,
	transparentStatements: new Set(['explain', 'createView', 'createTableAs', 'queryOutput', 'insertIntoFunction']),
	isDatabaseSchema: true,
	valuesColumnName: (index) => `c${index + 1}`,
	// A qualified name names its column `a` for a table `t.a`, and `n.a` for a nested column, which the expression does not tell apart.
	outputName: (
		expression,
	) => (expression.kind === 'columnReference' && expression.name.length === 1 ? expression.name[0] : undefined),
	definedNames,
	hasColumnPaths: true,
	canJoinChooseSharedColumn: true,
	isTableNameVisibleWithAlias: true,
};

function problem(code: number, message: string): ProblemMessage {
	return { message, code: String(code) };
}

/** Error 47, UNKNOWN_IDENTIFIER. Inside the argument of a function the server writes "expression or function". */
function unknownIdentifier(reference: readonly string[]): ProblemMessage {
	return problem(47, `Unknown expression identifier \`${reference.join('.')}\``);
}

/** Error 60, UNKNOWN_TABLE, of a statement outside a query, with the current database for an unqualified name. */
function missingTable(name: QualifiedName, schema: string | null): ProblemMessage {
	return problem(60, `Table ${name.length > 1 ? name.join('.') : `${schema ?? 'default'}.${name[0]}`} does not exist`);
}

/** Error 60 of RENAME and EXCHANGE, with backquotes. */
function missingRenamedTable(name: QualifiedName, schema: string | null): ProblemMessage {
	const parts = name.length > 1 ? name : [schema ?? 'default', name[0]];
	return problem(60, `Table ${parts.map((part) => `\`${part}\``).join('.')} doesn't exist`);
}

/** The tokens of the qualified names of the node, in order. */
function nameTokensOf(node: AstNode): CstToken[][] {
	return findAll(cstOf(node), 'qualified_name').map((name) => tokensOf(name));
}

function relations(...list: NamedRelation[]): StatementNames {
	return { hasQueries: false, relations: list };
}

/** The relation of the first qualified name of the node, with the message of the statement. */
function relationOf(
	node: AstNode,
	name: QualifiedName,
	message: (name: QualifiedName, schema: string | null) => ProblemMessage = missingTable,
	index = 0,
): NamedRelation {
	return { name, tokens: nameTokensOf(node)[index] ?? [], message: (schema) => message(name, schema) };
}

/** The column at the index among the column names of the node, such as the second column of `DROP COLUMN a, b`. */
function columnAt(node: AstNode, index: number, column: string, message: ProblemMessage): NamedColumn[] {
	const cst = cstOf(node);
	const names = findAll(cst, 'column_name');
	const name = names[index] ?? findAll(cst, 'name')[index];
	const tokens = name === undefined ? [] : tokensOf(name);
	const first = tokens[0];
	return first === undefined ? [] : [{ name: column, start: first.start, end: tokens[tokens.length - 1].end, message }];
}

/**
 * ALTER TABLE: the table, the columns that DROP, CLEAR, RENAME, MODIFY and COMMENT name without IF EXISTS, the column of
 * AFTER, and the names of the expressions of UPDATE and DELETE. A column that an action of the statement adds can be named
 * by another action, so then only the columns of AFTER are checked.
 */
function alterTableNames(statement: AlterTable): StatementNames {
	const columns: NamedColumn[] = [];
	const positions: NamedColumn[] = [];
	const expressions: AstNode[] = [];
	const addsColumns = statement.actions.some((action) =>
		action.kind === 'addElement' && action.element.kind === 'columnDefinition'
	);
	const missing = (verb: string) => (column: string) =>
		problem(10, `Wrong column name. Cannot find column \`${column}\` to ${verb}`);
	for (const action of statement.actions) {
		switch (action.kind) {
			case 'alterElement':
				if (action.objectType === 'column' && action.action !== 'materialize' && !action.hasIfExists) {
					for (const [index, column] of action.names.entries()) {
						columns.push(...columnAt(action, index, column, missing('drop')(column)));
					}
				}
				break;
			case 'renameColumn':
				if (!action.hasIfExists) columns.push(...columnAt(action, 0, action.column, missing('rename')(action.column)));
				break;
			case 'commentColumn':
				if (!action.hasIfExists) columns.push(...columnAt(action, 0, action.column, missing('comment')(action.column)));
				break;
			case 'modifyElement':
				if (action.element.kind === 'columnDefinition' && !action.hasIfExists) {
					columns.push(
						...columnAt(
							action,
							0,
							action.element.name,
							problem(10, `Wrong column. Cannot find column \`${action.element.name}\` to modify`),
						),
					);
				}
				break;
			case 'deleteMutation':
				expressions.push(action.where);
				break;
			case 'updateMutation':
				expressions.push(action.where, ...action.assignments.map((assignment) => assignment.value));
				break;
		}
		if (
			(action.kind === 'addElement' || action.kind === 'modifyElement') && action.position !== null
			&& action.position.after !== null
		) {
			const after = action.position.after;
			positions.push(
				...columnAt(
					action.position,
					0,
					after,
					problem(16, `Wrong column name. Cannot find column ${after} to insert after`),
				),
			);
		}
	}
	return relations({
		...relationOf(statement, statement.name, (name) => problem(60, `Could not find table: ${name[name.length - 1]}`)),
		columns: [...(addsColumns ? [] : columns), ...positions],
		expressions,
		expressionMessage: (reference) =>
			problem(47, `Unknown expression or function identifier \`${reference.join('.')}\``),
	});
}

/**
 * The names that the server checks for each statement kind, from its answers to the statements of
 * tests/clickhouse/conformance/names.json. A query is checked where the name analysis places its names. Outside a query,
 * DROP, DETACH, TRUNCATE, OPTIMIZE, CHECK, DESCRIBE, RENAME, EXCHANGE, ALTER TABLE, CREATE INDEX and DROP INDEX need their
 * table. EXISTS answers 0 for a missing table, and SHOW gives an empty list or another error. A lightweight UPDATE fails
 * first for a table without the block number columns. The objects of access management, functions, settings profiles and
 * named collections are not in the schema description.
 */
function statementNames(statement: Statement): StatementNames {
	switch (statement.kind) {
		case 'select':
		case 'setOperation':
		case 'insert':
		case 'insertIntoFunction':
		case 'delete':
		case 'createView':
		case 'createTableAs':
			return queryNames;
		case 'queryOutput':
			return statementNames(statement.statement);
		case 'explain':
			return statement.explainType === 'ast' || statement.explainType === 'syntax'
					|| (statement.statement.kind !== 'select' && statement.statement.kind !== 'setOperation')
				? noNames
				: queryNames;
		case 'createTable':
			return statement.likeTable === null
				? noNames
				: relations(
					relationOf(
						statement,
						statement.likeTable,
						(name) => problem(390, `Table \`${name[name.length - 1]}\` doesn't exist`),
						1,
					),
				);
		case 'drop':
		case 'detach':
			if (statement.hasIfExists || statement.objectType === 'database' || statement.objectType === 'function') {
				return noNames;
			}
			return relations(
				...statement.objects.map((object) => ({
					name: object.name,
					tokens: tokensOf(cstOf(object)),
					message: (schema: string | null) => missingTable(object.name, schema),
				})),
			);
		case 'truncate':
			return statement.hasIfExists || statement.objectType === 'database' || statement.objectType === 'allTables'
				? noNames
				: relations(relationOf(statement, statement.name));
		case 'optimize':
			return relations(relationOf(statement, statement.name));
		case 'checkTable':
			return statement.name === null ? noNames : relations(relationOf(statement, statement.name));
		case 'describe':
			return statement.table?.kind === 'relation' ? relations(relationOf(statement, statement.table.name)) : noNames;
		case 'renameObjects':
			return statement.hasIfExists || statement.objectType === 'database'
				? noNames
				: relations(
					...statement.pairs.map((pair, index) => relationOf(statement, pair.from, missingRenamedTable, index * 2)),
				);
		case 'exchange':
			return relations(
				relationOf(statement, statement.left, missingRenamedTable),
				relationOf(statement, statement.right, missingRenamedTable, 1),
			);
		case 'alterTable':
			return alterTableNames(statement);
		case 'createIndex':
			return relations(
				relationOf(statement, statement.table, (name) => problem(60, `Could not find table: ${name[name.length - 1]}`)),
			);
		case 'dropIndex':
			return statement.hasIfExists
				? noNames
				: relations(
					relationOf(
						statement,
						statement.table,
						(name) => problem(60, `Could not find table: ${name[name.length - 1]}`),
					),
				);
		case 'update':
		case 'existsObject':
		case 'show':
		case 'parallel':
		case 'alterDatabase':
		case 'createDatabase':
		case 'createDictionary':
		case 'createSqlFunction':
		case 'createWasmFunction':
		case 'createProjection':
		case 'undrop':
		case 'createNamedObject':
		case 'alterNamedObject':
		case 'dropNamedObject':
		case 'explainTransaction':
		case 'kill':
		case 'system':
		case 'backup':
		case 'createAccess':
		case 'alterAccess':
		case 'dropAccess':
		case 'moveAccess':
		case 'grant':
		case 'revoke':
		case 'setRole':
		case 'setDefaultRole':
		case 'checkGrant':
		case 'executeAs':
		case 'setSettings':
		case 'setTimeZone':
		case 'use':
		case 'beginTransaction':
		case 'commitTransaction':
		case 'rollbackTransaction':
		case 'setTransactionSnapshot':
			return noNames;
	}
}

/** The messages and the error codes of ClickHouse. The server adds the scope of the name, which the messages leave out. */
export const problemRules: ProblemRules = {
	sequenceColumns: [],
	searchPathChange: /^use\b/i,
	// RESTORE, ATTACH of a database and a database engine such as MySQL or Replicated can create tables that the text does not name.
	hiddenDefinition: /^(?:restore|attach\s+database|create\s+(?:or\s+replace\s+)?database)\b/i,
	brokenDefinition: /^(?:create|alter|rename|attach|exchange)\b/i,
	unnamedSubquery: '',
	nameQuote: '`',
	isUnusedCommonTableExpressionChecked: false,
	statementNames,
	relationNameTokens: (node) => nameTokensOf(node as AstNode)[0] ?? null,
	messages: {
		ambiguousOutputColumn: (_clause: NameClause, name) => problem(207, `ambiguous identifier '${name}'`),
		ambiguousColumn: (_name, reference) => problem(207, `ambiguous identifier '${reference.join('.')}'`),
		ambiguousRelation: (_name, reference) => problem(207, `ambiguous identifier '${reference.join('.')}'`),
		unknownColumn: (name) => unknownIdentifier([name]),
		unknownQualifiedColumn: (_qualifier, _name, reference) => unknownIdentifier(reference),
		unknownTargetColumn: (name, relation) => problem(16, `No such column ${name} in table ${relation}`),
		missingEntry: (_qualifier, reference) => unknownIdentifier(reference),
		invalidEntry: (_qualifier, reference) => unknownIdentifier(reference),
		unknownRelation: (name) => problem(60, `Unknown table expression identifier '${name}'`),
		unknownDroppedRelation: (_objectType, name, schema) => missingTable(name.split('.'), schema),
		qualifyColumnHint: undefined,
		qualifySystemColumnHint: undefined,
		lateralColumnHint: undefined,
		lateralTableHint: undefined,
		aliasHint: () => undefined,
		columnHint: () => undefined,
		relationHint: () => undefined,
	},
};

/**
 * The words that stand for something else where a name can stand: the words that cannot be an alias without AS, and the
 * words that start a construct in an operand, such as NOT, CASE and DATE before a string, and the modifiers DISTINCT and
 * TOP after SELECT.
 */
const breakingWords: ReadonlySet<string> = new Set([
	...keywords.filter((keyword) => !keyword.isBareLabel).map((keyword) => keyword.name.toUpperCase()),
	'NOT',
	'INTERVAL',
	'CASE',
	'DATE',
	'TIMESTAMP',
	'EXISTS',
	'SOME',
	'NULL',
	'TRUE',
	'FALSE',
	'DISTINCT',
	'TOP',
]);

/** True for a name that the lexer does not read as one plain word, or that the parser reads as something else. */
export function needsQuotes(name: string): boolean {
	return !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || breakingWords.has(name.toUpperCase());
}

/** The name data of ClickHouse. */
export const nameDialect: NameDialect = { names: nameRules, problems: problemRules, needsQuotes };
