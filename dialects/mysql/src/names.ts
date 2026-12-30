import { cstOf, find, findAll } from '../../../shared/ast/cst-walk.ts';
import { tokensOf } from '../../../shared/ast/cst.ts';
import type { QualifiedName } from '../../../shared/ast/node.ts';
import { walk } from '../../../shared/ast/walk.ts';
import type { NameRules, SchemaDescription } from '../../../shared/names/index.ts';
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
import { lexicalModeOfOptions } from './dialect.ts';
import { reservedKeywords } from './keywords.ts';
import { tokenize } from './lexer.ts';

/** A statement whose names the database does not check, or that names nothing that the schema description holds. */
const noNames: StatementNames = { hasQueries: false, relations: [] };

/** A statement whose names count where the name analysis places them in a query. */
const queryNames: StatementNames = { hasQueries: true, relations: [] };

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
		childFields,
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
		outputNameVisibility: (
			field,
			isInSubquery,
		) => (field === 'having'
			? 'beforeColumns'
			: aliasFields.has(field) || (isInSubquery && field === 'targets')
			? 'afterColumns'
			: 'none'),
		canOutputNameResolveAmbiguousGroupName: true,
		canOutputNameBeAmbiguous: true,
		isSetOperationOrderLimitedToOutputs: true,
		areSystemColumnsVisibleThroughJoins: false,
		// Outside a stored program, a query of SET, DO and CALL sees no variables of a program.
		transparentStatements: new Set([
			'explain',
			'createView',
			'createTableAs',
			'alterView',
			'setVariables',
			'doExpressions',
			'call',
		]),
		isDatabaseSchema: true,
		valuesColumnName: (index) => `column_${index}`,
		// The database names an output column by the text of its expression, which the analysis does not see.
		outputName: (
			expression,
		) => (expression.kind === 'columnReference' ? expression.name[expression.name.length - 1] : undefined),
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

/** The tokens of the first table name of the node. */
function nameTokens(node: AstNode): CstToken[] | null {
	const name = find(cstOf(node), 'qualified_name');
	return name === null ? null : tokensOf(name);
}

/** The tokens of the first identifier of the node, such as the column of an action of ALTER TABLE. */
function identifierTokens(node: AstNode): CstToken[] {
	const name = find(cstOf(node), 'identifier');
	return name === null ? [] : tokensOf(name);
}

function columnAt(name: string, tokens: readonly CstToken[], message: ProblemMessage): NamedColumn[] {
	const [first] = tokens;
	const last = tokens[tokens.length - 1];
	return first === undefined ? [] : [{ name, start: first.start, end: last.end, message }];
}

/** Error 1054 of a column of a table outside a query, such as RENAME COLUMN and the columns of GRANT. */
function unknownTableColumn(name: string, table: QualifiedName): ProblemMessage {
	return problem('42S22', `Unknown column '${name}' in '${table[table.length - 1]}'`);
}

/** Error 1072 of a column of an index. */
function unknownKeyColumn(name: string): ProblemMessage {
	return problem('42000', `Key column '${name}' doesn't exist in table`);
}

/** The tables of the node, each with the tokens of the qualified name at the same place. */
function tablesOf(node: AstNode, tables: readonly QualifiedName[]): NamedRelation[] {
	const names = findAll(cstOf(node), 'qualified_name');
	return tables.flatMap((
		name,
		index,
	) => (names[index] === undefined ? [] : [{ name, tokens: tokensOf(names[index]) }]));
}

function relations(...list: NamedRelation[]): StatementNames {
	return { hasQueries: false, relations: list };
}

function tableOf(node: AstNode, name: QualifiedName): NamedRelation {
	return { name, tokens: nameTokens(node) ?? [] };
}

function functionalIndexMessage(reference: QualifiedName): ProblemMessage {
	return problem('42S22', `Unknown column '${reference[reference.length - 1]}' in 'functional index'`);
}

/** The columns of the parts of a key, and the expressions of a functional key. */
function keyNames(elements: readonly AstNode[]): { readonly columns: NamedColumn[]; readonly expressions: AstNode[] } {
	return {
		columns: elements.flatMap((
			element,
		) => (element.kind === 'indexElement' && element.column !== null
			? columnAt(element.column, identifierTokens(element), unknownKeyColumn(element.column))
			: [])
		),
		expressions: elements.flatMap((
			element,
		) => (element.kind === 'indexElement' && element.expression !== null ? [element.expression] : [])),
	};
}

/** The table of an index, the columns of its key and its expressions. */
function indexNames(node: AstNode, table: QualifiedName, elements: readonly AstNode[]): NamedRelation {
	return { ...tableOf(node, table), ...keyNames(elements), expressionMessage: functionalIndexMessage };
}

/**
 * The table of CREATE TRIGGER, and the columns of the rows NEW and OLD in its body, which the server checks when it creates
 * the trigger. An INSERT trigger has no OLD row and a DELETE trigger no NEW row, which is another error.
 */
function triggerNames(statement: Extract<Statement, { kind: 'createTrigger' }>): StatementNames {
	const rows = new Set(
		statement.event === 'insert' ? ['new'] : statement.event === 'delete' ? ['old'] : ['new', 'old'],
	);
	const columns: NamedColumn[] = [];
	walk(childFields, statement.body, {
		enter(node) {
			if (node.kind === 'columnReference' && node.name.length === 2 && rows.has(node.name[0].toLowerCase())) {
				columns.push({
					name: node.name[1],
					start: node.start,
					end: node.end,
					message: problem('42S22', `Unknown column '${node.name[1]}' in '${node.name[0].toUpperCase()}'`),
				});
			}
		},
	});
	return relations(
		...tablesOf(statement, [statement.name, statement.table]).slice(1).map((table) => ({ ...table, columns })),
	);
}

/**
 * ALTER TABLE: the table, and the columns that the actions name. A column that an action of the statement adds can be in an
 * index of another action, so then the columns of the indexes are not checked.
 */
function alterTableNames(statement: Extract<Statement, { kind: 'alterTable' }>): StatementNames {
	const { name } = statement;
	const columns: NamedColumn[] = [];
	const addsColumns = statement.actions.some((action) =>
		action.kind === 'addColumn' || action.kind === 'addColumns' || action.kind === 'changeColumn'
		|| action.kind === 'renameColumn'
	);
	const expressions: AstNode[] = [];
	const others: NamedRelation[] = [];
	for (const action of statement.actions) {
		if (action.kind === 'dropColumn') {
			columns.push(
				...columnAt(
					action.column,
					identifierTokens(action),
					problem('42000', `Can't DROP '${action.column}'; check that column/key exists`),
				),
			);
		} else if (
			action.kind === 'renameColumn' || action.kind === 'changeColumn' || action.kind === 'alterColumnAttribute'
		) columns.push(...columnAt(action.column, identifierTokens(action), unknownTableColumn(action.column, name)));
		else if (action.kind === 'modifyColumn') {
			columns.push(
				...columnAt(action.definition.name, identifierTokens(action), unknownTableColumn(action.definition.name, name)),
			);
		} else if (action.kind === 'addConstraint' && !addsColumns && action.constraint.kind !== 'checkConstraint') {
			const own = keyNames(action.constraint.columns);
			columns.push(...own.columns);
			expressions.push(...own.expressions);
		} else if (action.kind === 'exchangePartition') {
			others.push(tableOf(action, action.table));
		}
		if (
			(action.kind === 'addColumn' || action.kind === 'changeColumn' || action.kind === 'modifyColumn')
			&& action.position !== null && action.position.after !== null
		) {
			columns.push(
				...columnAt(
					action.position.after,
					identifierTokens(action.position),
					unknownTableColumn(action.position.after, name),
				),
			);
		}
	}
	return relations({
		name,
		tokens: nameTokens(statement) ?? [],
		columns,
		expressions,
		expressionMessage: functionalIndexMessage,
	}, ...others);
}

/**
 * CREATE TABLE: the columns of its keys, and the referenced tables of FOREIGN KEY. InnoDB opens them when it creates the
 * table, and MyISAM ignores foreign keys. The missing columns of a referenced table are not checked, because the message
 * names the constraint name that the server makes.
 */
function createTableNames(statement: Extract<Statement, { kind: 'createTable' }>): StatementNames {
	if (statement.hasIfNotExists) return noNames;
	// The keys name columns of the new table, which the text defines.
	const own = keyNames(
		statement.constraints.flatMap((constraint) => (constraint.kind === 'checkConstraint' ? [] : constraint.columns)),
	);
	const table: NamedRelation = {
		name: statement.name,
		tokens: nameTokens(statement) ?? [],
		columns: own.columns,
		expressions: own.expressions,
		expressionMessage: functionalIndexMessage,
	};
	if (statement.isTemporary || (statement.engine !== null && statement.engine.toLowerCase() !== 'innodb')) {
		return relations(table);
	}
	const list: NamedRelation[] = [table];
	for (const constraint of statement.constraints) {
		if (constraint.kind !== 'foreignKeyConstraint') continue;
		const referenced = constraint.referencedTable;
		list.push({
			name: referenced,
			tokens: nameTokens(constraint) ?? [],
			message: () => problem('HY000', `Failed to open the referenced table '${referenced[referenced.length - 1]}'`),
		});
	}
	return relations(...list);
}

/** GRANT of privileges on a table. A grant of CREATE or ALL can name a table that does not exist yet. */
function grantNames(statement: Extract<Statement, { kind: 'grantPrivileges' }>): StatementNames {
	const { target } = statement;
	if (
		target.level !== 'object' || (target.objectType !== null && target.objectType !== 'table') || target.name === null
	) return noNames;
	if (
		statement.privileges.some((privilege) => ['CREATE', 'ALL', 'ALL PRIVILEGES'].includes(privilege.name.toUpperCase()))
	) return noNames;
	const name = target.database === null ? [target.name] : [target.database, target.name];
	const level = find(cstOf(target), 'privilege_level');
	const columns = statement.privileges.flatMap((privilege) => {
		const names = findAll(cstOf(privilege), 'identifier');
		return privilege.columns.flatMap((
			column,
			index,
		) => (names[index] === undefined
			? []
			: columnAt(column, tokensOf(names[index]), unknownTableColumn(column, name)))
		);
	});
	return relations({ name, tokens: level === null ? [] : tokensOf(level), columns });
}

/**
 * The names that MySQL checks when it prepares or runs a statement. The bodies of stored programs, events and triggers are
 * checked when they run. A procedure, an index, a handler and a grant are not in the schema description. REVOKE fails for a
 * missing grant, not for a missing table. ANALYZE, CHECK, OPTIMIZE and REPAIR TABLE, CACHE INDEX and LOAD INDEX report a missing
 * table in a row of their result.
 */
function statementNames(statement: Statement): StatementNames {
	switch (statement.kind) {
		case 'select':
		case 'values':
		case 'setOperation':
		case 'parenthesizedQuery':
		case 'insert':
		case 'update':
		case 'delete':
		case 'explain':
		case 'createView':
		// The knowledge takes ALTER VIEW for a definition of the view, so the view itself is not checked.
		case 'alterView':
		case 'setVariables':
		case 'doExpressions':
		case 'call':
			return queryNames;
		case 'createTableAs':
			return statement.hasIfNotExists ? noNames : queryNames;
		case 'alterTable':
			return alterTableNames(statement);
		case 'createTable':
			return createTableNames(statement);
		case 'createIndex':
			return relations(indexNames(statement, statement.table, statement.elements));
		case 'createTableLike':
			return relations(...tablesOf(statement, [statement.name, statement.table]).slice(1));
		case 'createTrigger':
			return triggerNames(statement);
		case 'drop': {
			if (statement.hasIfExists || (statement.objectType !== 'table' && statement.objectType !== 'view')) {
				return noNames;
			}
			const objectType = statement.objectType;
			return relations(
				...statement.objects.map((object) => ({
					name: object.name,
					tokens: tokensOf(cstOf(object)),
					message: (schema: string | null) =>
						problemRules.messages.unknownDroppedRelation(objectType, object.name.join('.'), schema),
				})),
			);
		}
		case 'dropIndex':
		case 'truncate':
		case 'describe':
		case 'handlerOpen':
			return relations(tableOf(statement, statement.table));
		case 'loadData':
			return relations({
				...tableOf(statement, statement.table),
				columns: [
					...statement.columns.flatMap((
						column,
					) => (column.kind === 'columnReference' && column.name.length === 1
						? [{
							name: column.name[0],
							start: column.start,
							end: column.end,
							message: unknownColumn(column.name, 'other'),
						}]
						: [])
					),
					...statement.assignments.flatMap((
						item,
					) => (item.kind === 'assignment' && item.target.qualifier.length === 0
						? [{
							name: item.target.name,
							start: item.target.start,
							end: item.target.end,
							message: unknownColumn([item.target.name], 'set'),
						}]
						: [])
					),
				],
			});
		case 'renameTables':
			return relations(...statement.renames.map((rename) => tableOf(rename, rename.name)));
		case 'lockTables':
			return relations(...statement.tables.map((lock) => tableOf(lock, lock.table)));
		case 'maintenance':
			return statement.operation === 'checksum' ? noNames : relations(...tablesOf(statement, statement.tables));
		case 'flushTables':
			return statement.mode === null ? noNames : relations(...tablesOf(statement, statement.tables));
		case 'cacheIndex':
		case 'loadIndex':
			return relations(...statement.tables.map((table) => tableOf(table, table.table)));
		case 'show':
			if ((statement.object !== 'columns' && statement.object !== 'indexes') || statement.name === null) return noNames;
			return relations(
				tableOf(
					statement,
					statement.database === null
						? statement.name
						: [statement.database, statement.name[statement.name.length - 1]],
				),
			);
		case 'showCreate':
			return (statement.objectType === 'table' || statement.objectType === 'view') && statement.name !== null
				? relations(tableOf(statement, statement.name))
				: noNames;
		case 'grantPrivileges':
			return grantNames(statement);
		case 'revokePrivileges':
		case 'handlerRead':
		case 'handlerClose':
		case 'createProcedure':
		case 'createStoredFunction':
		case 'createLoadableFunction':
		case 'createEvent':
		case 'alterEvent':
		case 'alterRoutine':
		case 'prepare':
		case 'execute':
		case 'deallocate':
		case 'importTable':
		case 'explainConnection':
		case 'alterDatabase':
		case 'alterInstance':
		case 'alterLibrary':
		case 'alterResourceGroup':
		case 'alterServer':
		case 'alterTablespace':
		case 'alterUser':
		case 'alterUserDefaultRole':
		case 'beginTransaction':
		case 'binlog':
		case 'changeReplication':
		case 'cloneInstance':
		case 'cloneLocal':
		case 'commitTransaction':
		case 'createDatabase':
		case 'createLibrary':
		case 'createMaskingPolicy':
		case 'createResourceGroup':
		case 'createRole':
		case 'createServer':
		case 'createSpatialReferenceSystem':
		case 'createTablespace':
		case 'createUser':
		case 'dropAccount':
		case 'dropSpatialReferenceSystem':
		case 'flush':
		case 'getDiagnostics':
		case 'grantProxy':
		case 'grantRoles':
		case 'groupReplication':
		case 'help':
		case 'install':
		case 'kill':
		case 'lockInstance':
		case 'logfileGroup':
		case 'purgeBinaryLogs':
		case 'releaseSavepoint':
		case 'renameUser':
		case 'resetPersist':
		case 'resetReplication':
		case 'resignal':
		case 'revokeProxy':
		case 'revokeRoles':
		case 'rollbackToSavepoint':
		case 'rollbackTransaction':
		case 'savepoint':
		case 'serverCommand':
		case 'setDefaultRole':
		case 'setPassword':
		case 'setResourceGroup':
		case 'setRole':
		case 'setTransaction':
		case 'showDiagnostics':
		case 'showEngine':
		case 'showGrants':
		case 'showLogEvents':
		case 'showProfile':
		case 'signal':
		case 'startReplica':
		case 'stopReplica':
		case 'uninstall':
		case 'unlock':
		case 'use':
		case 'xa':
			return noNames;
	}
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
	isUnusedCommonTableExpressionChecked: false,
	statementNames,
	relationNameTokens: nameTokens,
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
		unknownDroppedRelation: (_objectType, name, schema) =>
			problem('42S02', `Unknown table '${qualifiedName(name, schema)}'`),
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
	if (!/^[A-Za-z0-9_$\u0080-\uffff]+$/.test(name) || reservedKeywords.has(word) || selectOptionWords.has(word)) {
		return true;
	}
	const tokens = tokenize(name, defaultMode).tokens;
	return tokens.length !== 1 || (tokens[0].tokenClass !== 'identifier' && tokens[0].tokenClass !== 'keyword');
}

/**
 * The description as the rules of lower_case_table_names 0 can read it. information_schema compares its names without
 * case also with 0, so with 0 the description proves no name of it missing.
 */
export function schemaForRules(
	schema: SchemaDescription | undefined,
	lowerCaseTableNames: LowerCaseTableNames,
): SchemaDescription | undefined {
	if (schema === undefined || lowerCaseTableNames !== 0) return schema;
	return {
		...schema,
		schemas: schema.schemas.map((
			namespace,
		) => (namespace.name.toLowerCase() === 'information_schema' ? { ...namespace, isPartial: true } : namespace)),
	};
}

/** The name data of MySQL for a value of lower_case_table_names. */
export function nameDialectOf(lowerCaseTableNames: LowerCaseTableNames): NameDialect {
	return { names: nameRulesOf(lowerCaseTableNames), problems: problemRules, needsQuotes };
}
