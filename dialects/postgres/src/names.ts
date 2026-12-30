import { cstOf, find, findAll } from '../../../shared/ast/cst-walk.ts';
import { tokensOf } from '../../../shared/ast/cst.ts';
import type { SelectStatement } from '../../../shared/ast/dialects.ts';
import type { QualifiedName } from '../../../shared/ast/node.ts';
import type { NameRules } from '../../../shared/names/index.ts';
import type { CstToken } from '../../../shared/parser/types.ts';
import type {
	NamedColumn,
	NamedRelation,
	ProblemMessage,
	ProblemRules,
	StatementNames,
} from '../../../shared/problems/name-problems.ts';
import { childFields } from './ast/schema.ts';
import type { Expression } from './ast/types/expressions.ts';
import type { AstNode } from './ast/types/nodes.ts';
import type { Statement } from './ast/types/statement.ts';
import { keywords } from './generated/keywords.ts';

/** A statement whose names the database does not check, or that names nothing that the schema description holds. */
const noNames: StatementNames = { hasQueries: false, relations: [] };

/** A statement whose names count where the name analysis places them in a query. */
const queryNames: StatementNames = { hasQueries: true, relations: [] };

const systemColumns: ReadonlySet<string> = new Set(['ctid', 'xmin', 'cmin', 'xmax', 'cmax', 'tableoid']);

/**
 * The functions of `pg_catalog` in Postgres 19 that accept a table row, so that `t.name` calls `name(t)` when `t` has no column `name`.
 * The list comes from a test of every function name of `pg_catalog` against Postgres.
 */
const rowFunctionNames: ReadonlySet<string> = new Set([
	'any_out',
	'any_value',
	'anycompatible_out',
	'anycompatiblenonarray_out',
	'anyelement_out',
	'anynonarray_out',
	'array_agg',
	'concat',
	'count',
	'error_on_null',
	'hash_record',
	'json_agg',
	'json_agg_strict',
	'json_build_array',
	'json_build_object',
	'jsonb_agg',
	'jsonb_agg_strict',
	'jsonb_build_array',
	'jsonb_build_object',
	'max',
	'min',
	'num_nonnulls',
	'num_nulls',
	'pg_collation_for',
	'pg_column_compression',
	'pg_column_size',
	'pg_column_toast_chunk_id',
	'pg_restore_attribute_stats',
	'pg_restore_extended_stats',
	'pg_restore_relation_stats',
	'pg_typeof',
	'quote_literal',
	'quote_nullable',
	'record_out',
	'record_send',
	'row_to_json',
	'to_json',
	'to_jsonb',
]);

const sqlValueFunctionNames: Readonly<Record<string, string>> = {
	currentDate: 'current_date',
	currentTime: 'current_time',
	currentTimestamp: 'current_timestamp',
	localTime: 'localtime',
	localTimestamp: 'localtimestamp',
	currentRole: 'current_role',
	currentUser: 'current_user',
	user: 'user',
	sessionUser: 'session_user',
	systemUser: 'system_user',
	currentCatalog: 'current_catalog',
	currentSchema: 'current_schema',
};

/** The column names that Postgres gives to these expressions. */
const fixedNames: Readonly<Record<string, string>> = {
	arrayConstructor: 'array',
	arraySubquery: 'array',
	row: 'row',
	exists: 'exists',
	coalesce: 'coalesce',
	greatest: 'greatest',
	least: 'least',
	nullIf: 'nullif',
	grouping: 'grouping',
	mergeAction: 'merge_action',
	extract: 'extract',
	overlay: 'overlay',
	position: 'position',
	substring: 'substring',
	substringSimilar: 'substring',
	normalize: 'normalize',
	collationFor: 'pg_collation_for',
	atTimeZone: 'timezone',
	atLocal: 'timezone',
	normalizedTest: 'is_normalized',
	overlaps: 'overlaps',
	xmlConcat: 'xmlconcat',
	xmlElement: 'xmlelement',
	xmlExists: 'xmlexists',
	xmlForest: 'xmlforest',
	xmlParse: 'xmlparse',
	xmlProcessingInstruction: 'xmlpi',
	xmlRoot: 'xmlroot',
	xmlSerialize: 'xmlserialize',
	jsonObject: 'json_object',
	jsonArray: 'json_array',
	jsonArrayQuery: 'json_array',
	jsonParse: 'json',
	jsonScalar: 'json_scalar',
	jsonSerialize: 'json_serialize',
	jsonQuery: 'json_query',
	jsonValue: 'json_value',
	jsonExists: 'json_exists',
	jsonObjectAggregate: 'json_objectagg',
	jsonArrayAggregate: 'json_arrayagg',
};

/**
 * The column name that Postgres gives to an expression, with the strength of the choice, as `FigureColnameInternal` of
 * Postgres finds it. A weak name of a cast or CASE gives way to a strong name inside it. Strength 2 without a name means
 * that the name depends on columns that are not known.
 */
function figureName(
	expression: Expression,
	firstOutputName: (query: SelectStatement) => string | undefined,
): [string | undefined, number] {
	switch (expression.kind) {
		case 'columnReference':
			return [expression.name[expression.name.length - 1], 2];
		case 'allColumns':
			return expression.qualifier.length > 0
				? [expression.qualifier[expression.qualifier.length - 1], 2]
				: [undefined, 0];
		case 'indirection':
			for (let index = expression.path.length - 1; index >= 0; index--) {
				const step = expression.path[index];
				if (step.kind === 'fieldSelection') return [step.name, 2];
			}
			return figureName(expression.base, firstOutputName);
		case 'functionCall':
			return [expression.name[expression.name.length - 1], 2];
		case 'cast': {
			const inner = figureName(expression.expression, firstOutputName);
			const typeName = expression.type.name;
			return inner[1] <= 1 ? [typeof typeName === 'string' ? typeName : typeName[typeName.length - 1], 1] : inner;
		}
		case 'treat':
			return [expression.type.name[expression.type.name.length - 1], 2];
		case 'collate':
			return figureName(expression.expression, firstOutputName);
		case 'case': {
			const inner: [string | undefined, number] = expression.defaultResult === null
				? [undefined, 0]
				: figureName(expression.defaultResult, firstOutputName);
			return inner[1] <= 1 ? ['case', 1] : inner;
		}
		case 'scalarSubquery':
			return [firstOutputName(expression.query), 2];
		case 'sqlValueFunction':
			return [sqlValueFunctionNames[expression.function], 2];
		case 'trim':
			return [expression.side === 'both' ? 'btrim' : expression.side === 'leading' ? 'ltrim' : 'rtrim', 2];
		default: {
			const name = fixedNames[expression.kind];
			return name === undefined ? [undefined, 0] : [name, 2];
		}
	}
}

export const nameRules: NameRules = {
	childFields,
	nameKey: (name) => name,
	columnKey: (name) => name,
	matchesOtherCase: () => true,
	catalogSchema: 'pg_catalog',
	catalogRelationName: /^pg_/,
	defaultSearchPath: () => ['public'],
	creationSchemaOf: (searchPath) => searchPath.find((name) => name !== 'pg_catalog') ?? 'public',
	systemColumns,
	canCallFunctionWithRow: true,
	rowFunctionNames,
	hasWholeRowReferences: true,
	hasReturningRows: true,
	areExcludedColumnsVisible: true,
	isEveryCommonTableExpressionVisible: false,
	areLaterCommonTableExpressionsVisibleWithRecursive: true,
	isWithOfQueryTermSeparate: false,
	canStarQualifierBeAmbiguous: true,
	outputNameVisibility: () => 'none',
	canOutputNameResolveAmbiguousGroupName: false,
	areTargetColumnsVisibleInInsertValues: false,
	insertValueFunctionName: null,
	canOutputNameBeAmbiguous: true,
	isSetOperationOrderLimitedToOutputs: true,
	areSystemColumnsVisibleThroughJoins: false,
	transparentStatements: new Set([
		'explain',
		'prepare',
		'declareCursor',
		'createView',
		'createMaterializedView',
		'createTableAs',
		'createSchema',
	]),
	isDatabaseSchema: false,
	valuesColumnName: (index) => `column${index + 1}`,
	outputName(expression: Expression, firstOutputName) {
		const [name, strength] = figureName(expression, firstOutputName);
		return name ?? (strength === 0 ? '?column?' : undefined);
	},
};

/** `"name"` with quotes, as the messages of Postgres write an identifier. */
function quotedName(name: string): string {
	return `"${name}"`;
}

function problem(code: string, message: string): ProblemMessage {
	return { message, code };
}

const droppedObjectWords: Readonly<Record<string, string>> = {
	table: 'table',
	view: 'view',
	materializedView: 'materialized view',
	foreignTable: 'foreign table',
	sequence: 'sequence',
};

/** The hint of an unknown relation with a close name. It is the only text of the name problems that Postgres does not give. */
function relationHint(name: string): string {
	return `Perhaps you meant the relation ${quotedName(name)}.`;
}

/** The tokens of the first relation name of the node. */
function nameTokens(node: AstNode): CstToken[] | null {
	const name = find(cstOf(node), 'qualified_name');
	return name === null ? null : tokensOf(name);
}

/** The tokens of each node of the rule in the CST of the node, in the range of the node. The CST of an item of a list can hold the items before it. */
function ruleTokens(node: AstNode, ruleName: string): CstToken[][] {
	return findAll(cstOf(node), ruleName)
		.map(tokensOf)
		.filter((tokens) =>
			tokens.length > 0 && tokens[0].start >= node.start && tokens[tokens.length - 1].end <= node.end
		);
}

/** The relation kinds of the schema description. An index is not in it. */
const relationTypes: ReadonlySet<string> = new Set(['table', 'view', 'materializedView', 'foreignTable', 'sequence']);

/** The relation kinds whose names only a statement of the text creates. A serial or identity column creates its sequence without a statement that names it. */
const namedRelationTypes: ReadonlySet<string> = new Set(['table', 'view', 'materializedView', 'foreignTable']);

/** Error 42703 for a column of a relation outside a query, such as DROP COLUMN, GRANT and COPY. */
function columnOfRelation(name: string, relation: QualifiedName): ProblemMessage {
	return problemRules.messages.unknownTargetColumn(name, relation[relation.length - 1], 'update', [name]);
}

function foreignKeyColumn(name: string): ProblemMessage {
	return problem('42703', `column ${quotedName(name)} referenced in foreign key constraint does not exist`);
}

/** The columns with the tokens of the nodes of the rule in the node, in the same order. */
function columnsAt(
	node: AstNode,
	ruleName: string,
	names: readonly string[],
	message: (name: string) => ProblemMessage,
): NamedColumn[] {
	const places = ruleTokens(node, ruleName);
	return names.flatMap((name, index) => {
		const tokens = places[index];
		return tokens === undefined
			? []
			: [{ name, start: tokens[0].start, end: tokens[tokens.length - 1].end, message: message(name) }];
	});
}

/** A relation of a `relation` node. */
function relationNode(
	node: Extract<AstNode, { kind: 'relation' }>,
	columns: readonly NamedColumn[] = [],
): NamedRelation {
	return { name: node.name, tokens: nameTokens(node) ?? tokensOf(cstOf(node)), columns };
}

/** The relation with the name at the place of the `qualified_name` of the node with the index. */
function relationAt(
	node: AstNode,
	name: QualifiedName,
	index = 0,
	message?: NamedRelation['message'],
): NamedRelation[] {
	const tokens = ruleTokens(node, 'qualified_name')[index];
	return tokens === undefined ? [] : [{ name, tokens, ...(message === undefined ? {} : { message }) }];
}

function relations(list: readonly NamedRelation[], hasQueries = false): StatementNames {
	return { hasQueries, relations: list };
}

/** The referenced tables and columns of the foreign keys of a column or a table constraint. */
function foreignKeyNames(node: AstNode): NamedRelation[] {
	if (node.kind === 'columnForeignKey') {
		return relationAt(node, node.table).map((relation) => ({
			...relation,
			columns: columnsAt(node, 'columnElem', node.columns, foreignKeyColumn),
		}));
	}
	if (node.kind === 'foreignKeyConstraint') {
		// The referenced columns are the last column names of the constraint.
		const places = ruleTokens(node, 'columnElem').slice(node.columns.length);
		const columns = node.referencedColumns.flatMap((
			name,
			index,
		) => (places[index] === undefined
			? []
			: [{
				name,
				start: places[index][0].start,
				end: places[index][places[index].length - 1].end,
				message: foreignKeyColumn(name),
			}])
		);
		return relationAt(node, node.referencedTable).map((relation) => ({ ...relation, columns }));
	}
	if (node.kind === 'columnDefinition') return node.references.flatMap(foreignKeyNames);
	return [];
}

function alterTableNames(statement: Extract<Statement, { kind: 'alterTable' }>): StatementNames {
	if (statement.hasIfExists || !namedRelationTypes.has(statement.objectType)) return noNames;
	const { name } = statement;
	const columns: NamedColumn[] = [];
	const others: NamedRelation[] = [];
	// ALTER TABLE takes an index too for the actions that do not name a column, such as RENAME and SET TABLESPACE.
	let needsTable = false;
	for (const action of statement.actions) {
		if ('column' in action && typeof action.column === 'string') {
			needsTable = true;
			if (!(action.kind === 'dropColumn' && action.hasIfExists)) {
				columns.push(...columnsAt(action, 'ColId', [action.column], (column) => columnOfRelation(column, name)));
			}
			continue;
		}
		if (
			action.kind === 'addConstraint' || action.kind === 'addColumn' || action.kind === 'alterInherit'
			|| action.kind === 'attachPartition'
		) needsTable = true;
		if (action.kind === 'addConstraint') {
			others.push(...foreignKeyNames(action.constraint));
		} else if (action.kind === 'addColumn') {
			others.push(...foreignKeyNames(action.column));
		} else if (action.kind === 'alterInherit') {
			others.push(...relationAt(action, action.parent));
		} else if (action.kind === 'attachPartition') {
			others.push(...relationAt(action, action.partition));
		}
	}
	return relations([...(needsTable ? [{ name, tokens: nameTokens(statement) ?? [], columns }] : []), ...others]);
}

function renameNames(statement: Extract<Statement, { kind: 'rename' | 'alterObjectSchema' }>): StatementNames {
	if (statement.hasIfExists) return noNames;
	const { object } = statement;
	if (
		statement.kind === 'rename' && statement.objectType === 'column' && object.kind === 'objectMember'
		&& object.relation.kind === 'relation'
	) {
		const relation = object.relation;
		return relations([
			relationNode(
				relation,
				columnsAt(statement, 'name', [object.name], (column) => problemRules.messages.unknownColumn(column, 'other'))
					.slice(-1),
			),
		]);
	}
	// ALTER TABLE can rename an index too, and the description holds no index.
	return namedRelationTypes.has(statement.objectType) && statement.objectType !== 'table' && object.kind === 'relation'
		? relations([relationNode(object)])
		: noNames;
}

function commentNames(statement: Extract<Statement, { kind: 'comment' }>): StatementNames {
	const { object } = statement;
	if (object.kind !== 'objectName') return noNames;
	const tokens = ruleTokens(statement, 'any_name')[0] ?? [];
	if (namedRelationTypes.has(statement.objectType)) return relations([{ name: object.name, tokens }]);
	if (statement.objectType !== 'column' || object.name.length < 2) return noNames;
	const relation = object.name.slice(0, -1);
	const column = object.name[object.name.length - 1];
	const last = tokens[tokens.length - 1];
	return relations([{
		name: relation,
		tokens: tokens.slice(0, -2),
		canBeType: true,
		canNameSystemColumns: true,
		columns: last === undefined
			? []
			: [{ name: column, start: last.start, end: last.end, message: columnOfRelation(column, relation) }],
	}]);
}

function grantNames(statement: Extract<Statement, { kind: 'grant' | 'revoke' }>): StatementNames {
	const { target } = statement;
	if (target.kind !== 'grantObjects' || target.objectType !== 'table') return noNames;
	return relations(
		target.names.flatMap((name, index) =>
			relationAt(statement, name, index).map((relation) => ({
				...relation,
				canNameSystemColumns: true,
				columns: statement.privileges.flatMap((privilege) =>
					columnsAt(privilege, 'columnElem', privilege.columns, (column) => columnOfRelation(column, name))
				),
			}))
		),
	);
}

function createIndexNames(statement: Extract<Statement, { kind: 'createIndex' }>): StatementNames {
	const table: NamedRelation = { name: statement.table, tokens: nameTokens(statement) ?? [] };
	// With IF NOT EXISTS and an index of the name, Postgres stops after it checks the table.
	if (statement.hasIfNotExists) return relations([table]);
	const elements = [...statement.elements, ...statement.include];
	// An expression of the table name alone, as in `((t))`, is the whole row, and the AST gives it as a column.
	const tableName = statement.table[statement.table.length - 1];
	const columns = elements.flatMap((
		element,
	) => (element.column === null || element.column === tableName
		? []
		: columnsAt(element, 'ColId', [element.column], (column) => problemRules.messages.unknownColumn(column, 'other')))
	);
	const expressions = [
		...elements.flatMap((element) => (element.expression === null ? [] : [element.expression])),
		...(statement.where === null ? [] : [statement.where]),
	];
	return relations([{ ...table, columns, expressions }]);
}

function createTableNames(
	statement: Extract<Statement, { kind: 'createTable' | 'createForeignTable' }>,
): StatementNames {
	if (statement.hasIfNotExists) return noNames;
	const list: NamedRelation[] = [];
	let index = 1;
	if (statement.partitionOf !== null) list.push(...relationAt(statement, statement.partitionOf, index++));
	for (
		const item of [...statement.columns, ...statement.constraints, ...statement.likes].sort((left, right) =>
			left.start - right.start
		)
	) {
		if (item.kind === 'tableLike') {
			list.push(...relationAt(item, item.table).map((relation) => ({ ...relation, canBeType: true })));
		} else list.push(...foreignKeyNames(item));
	}
	const inheritTokens = ruleTokens(statement, 'qualified_name').slice(-statement.inherits.length);
	statement.inherits.forEach((name, position) => {
		const tokens = inheritTokens[position];
		if (statement.inherits.length > 0 && tokens !== undefined) list.push({ name, tokens });
	});
	return relations(list);
}

function sequenceOwnerNames(node: Extract<Statement, { kind: 'createSequence' | 'alterSequence' }>): NamedRelation[] {
	if (node.options === null) return [];
	const { ownedBy } = node.options;
	const option = findAll(cstOf(node.options), 'SeqOptElem').find((item) => item.children[0].kind === 'OWNED');
	if (ownedBy === null || ownedBy.length < 2 || option === undefined) return [];
	const relation = ownedBy.slice(0, -1);
	const column = ownedBy[ownedBy.length - 1];
	const tokens = tokensOf(option).slice(2);
	const last = tokens[tokens.length - 1];
	return [{
		name: relation,
		tokens: tokens.slice(0, -2),
		columns: [{ name: column, start: last.start, end: last.end, message: columnOfRelation(column, relation) }],
	}];
}

/**
 * The names that Postgres checks when it runs or prepares a statement. An index, a constraint, a type, a function and a
 * role are not in the schema description. The body of a function and of DO is a string. The elements of CREATE SCHEMA
 * name the new schema. A security label needs a provider first, and ALTER EXTENSION an extension.
 */
function statementNames(statement: Statement): StatementNames {
	switch (statement.kind) {
		case 'select':
		case 'values':
		case 'setOperation':
		case 'insert':
		case 'update':
		case 'delete':
		case 'merge':
		case 'explain':
		case 'prepare':
		case 'declareCursor':
		case 'createView':
			return queryNames;
		case 'createTableAs':
		case 'createMaterializedView':
			return statement.hasIfNotExists ? noNames : queryNames;
		case 'copy':
			return relations(
				statement.relation === null
					? []
					: [relationNode(
						statement.relation,
						columnsAt(
							statement,
							'columnElem',
							statement.columns,
							(column) => columnOfRelation(column, statement.relation?.name ?? []),
						),
					)],
				true,
			);
		case 'truncate':
		case 'lock':
			return relations(statement.relations.map((relation) => relationNode(relation)));
		case 'vacuum':
		case 'analyze':
			return relations(
				statement.relations.map((item) =>
					relationNode(
						item.relation,
						columnsAt(item, 'name', item.columns, (column) => columnOfRelation(column, item.relation.name)),
					)
				),
			);
		case 'refreshMaterializedView':
			return relations([relationNode(statement.relation)]);
		case 'reindex':
		case 'repack':
			return statement.relation !== null && (statement.kind === 'repack' || statement.target === 'table')
				? relations([relationNode(statement.relation)])
				: noNames;
		case 'drop': {
			if (statement.hasIfExists || !relationTypes.has(statement.objectType)) return noNames;
			const objectType = statement.objectType;
			return relations(
				statement.objects.flatMap((object) => (object.kind === 'objectName'
					? [{
						name: object.name,
						tokens: tokensOf(cstOf(object)),
						message: () => problemRules.messages.unknownDroppedRelation(objectType, object.name.join('.'), null),
					}]
					: [])
				),
			);
		}
		case 'alterTable':
			return alterTableNames(statement);
		case 'rename':
		case 'alterObjectSchema':
			return renameNames(statement);
		case 'comment':
			return commentNames(statement);
		case 'grant':
		case 'revoke':
			return grantNames(statement);
		case 'createIndex':
			return createIndexNames(statement);
		case 'createTrigger':
			return relations(
				relationAt(statement, statement.table).map((relation) => ({
					...relation,
					columns: columnsAt(
						statement,
						'columnElem',
						statement.updateColumns,
						(column) => columnOfRelation(column, statement.table),
					),
				})),
			);
		case 'createTable':
		case 'createForeignTable':
			return createTableNames(statement);
		case 'createPolicy':
			return relations([{
				name: statement.table,
				tokens: nameTokens(statement) ?? [],
				canNameSystemColumns: true,
				expressions: [statement.using, statement.withCheck].filter((item) => item !== null),
			}]);
		case 'alterPolicy':
		case 'createRule':
			return relations([{ name: statement.table, tokens: nameTokens(statement) ?? [] }]);
		case 'createStatistics': {
			const [from] = statement.from;
			if (statement.hasIfNotExists || statement.from.length !== 1 || from.kind !== 'relation') return noNames;
			const columns = statement.elements.flatMap((
				element,
			) => (element.column === null
				? []
				: columnsAt(
					element,
					'ColId',
					[element.column],
					(column) => problemRules.messages.unknownColumn(column, 'other'),
				))
			);
			return relations([relationNode(from, columns)]);
		}
		case 'createPublication':
			return relations(
				statement.objects.flatMap((object) => (object.kind === 'publicationTable'
					? [{
						name: object.name,
						tokens: nameTokens(object) ?? [],
						columns: columnsAt(object, 'columnElem', object.columns, (column) => columnOfRelation(column, object.name)),
					}]
					: [])
				),
			);
		case 'createSequence':
			return statement.hasIfNotExists ? noNames : relations(sequenceOwnerNames(statement));
		case 'alterSequence':
			// A serial or identity column creates its sequence without a statement that names it.
			return statement.hasIfExists ? noNames : relations(sequenceOwnerNames(statement));
		case 'createSchema':
		case 'createFunction':
		case 'do':
		case 'call':
		case 'execute':
		case 'createTableAsExecute':
		case 'securityLabel':
		case 'alterExtensionMembers':
		case 'alterTableMoveAll':
		case 'importForeignSchema':
		case 'alterOwner':
		case 'alterObjectDepends':
		case 'alterStatistics':
		case 'alterCollationRefreshVersion':
		case 'alterCompositeType':
		case 'alterDatabase':
		case 'alterDatabaseRefreshCollation':
		case 'alterDatabaseSetting':
		case 'alterDefaultPrivileges':
		case 'alterDomain':
		case 'alterEnumAddValue':
		case 'alterEnumRenameValue':
		case 'alterEventTrigger':
		case 'alterExtensionUpdate':
		case 'alterForeignDataWrapper':
		case 'alterForeignServer':
		case 'alterFunction':
		case 'alterOperator':
		case 'alterOperatorFamilyAdd':
		case 'alterOperatorFamilyDrop':
		case 'alterPublication':
		case 'alterRole':
		case 'alterRoleSetting':
		case 'alterSubscription':
		case 'alterSystem':
		case 'alterTablespace':
		case 'alterTextSearchConfiguration':
		case 'alterTextSearchDictionary':
		case 'alterTypeOptions':
		case 'alterUserMapping':
		case 'beginTransaction':
		case 'checkpoint':
		case 'closeCursor':
		case 'commitPrepared':
		case 'commitTransaction':
		case 'createAccessMethod':
		case 'createAggregate':
		case 'createBaseType':
		case 'createCast':
		case 'createCollation':
		case 'createCompositeType':
		case 'createConversion':
		case 'createDatabase':
		case 'createDomain':
		case 'createEnumType':
		case 'createEventTrigger':
		case 'createExtension':
		case 'createForeignDataWrapper':
		case 'createForeignServer':
		case 'createLanguage':
		case 'createOperator':
		case 'createOperatorClass':
		case 'createOperatorFamily':
		case 'createRangeType':
		case 'createRole':
		case 'createShellType':
		case 'createSubscription':
		case 'createTablespace':
		case 'createTextSearchConfiguration':
		case 'createTextSearchDictionary':
		case 'createTextSearchParser':
		case 'createTextSearchTemplate':
		case 'createTransform':
		case 'createUserMapping':
		case 'deallocate':
		case 'discard':
		case 'dropAggregate':
		case 'dropCast':
		case 'dropDatabase':
		case 'dropFunction':
		case 'dropOperator':
		case 'dropOperatorClass':
		case 'dropOwned':
		case 'dropRole':
		case 'dropSubscription':
		case 'dropTablespace':
		case 'dropTransform':
		case 'dropUserMapping':
		case 'fetch':
		case 'grantRole':
		case 'listen':
		case 'load':
		case 'notify':
		case 'prepareTransaction':
		case 'reassignOwned':
		case 'releaseSavepoint':
		case 'reset':
		case 'revokeRole':
		case 'rollbackPrepared':
		case 'rollbackToSavepoint':
		case 'rollbackTransaction':
		case 'savepoint':
		case 'set':
		case 'setConstraints':
		case 'show':
		case 'unlisten':
		case 'waitForLsn':
			return noNames;
	}
}

/** The messages, the SQLSTATE codes and the hints of Postgres. */
export const problemRules: ProblemRules = {
	sequenceColumns: ['last_value', 'log_cnt', 'is_called'],
	searchPathChange: /search_path|^set\s+(?:(?:session|local)\s+)?schema\b/i,
	hiddenDefinition: /^(?:do|call|create\s+extension|alter\s+extension|import\s+foreign\s+schema)\b/i,
	unnamedSubquery: 'unnamed_subquery',
	nameQuote: '"',
	isUnusedCommonTableExpressionChecked: true,
	statementNames,
	relationNameTokens: nameTokens,
	messages: {
		ambiguousOutputColumn: (clause, name) =>
			problem(
				'42702',
				`${clause === 'distinctOn' ? 'DISTINCT ON' : clause === 'orderBy' ? 'ORDER BY' : 'GROUP BY'} ${
					quotedName(name)
				} is ambiguous`,
			),
		ambiguousColumn: (name) => problem('42702', `column reference ${quotedName(name)} is ambiguous`),
		ambiguousRelation: (name) => problem('42P09', `table reference ${quotedName(name)} is ambiguous`),
		unknownColumn: (name) => problem('42703', `column ${quotedName(name)} does not exist`),
		unknownQualifiedColumn: (qualifier, name) => problem('42703', `column ${qualifier}.${name} does not exist`),
		unknownTargetColumn: (name, relation) =>
			problem('42703', `column ${quotedName(name)} of relation ${quotedName(relation)} does not exist`),
		missingEntry: (qualifier) => problem('42P01', `missing FROM-clause entry for table ${quotedName(qualifier)}`),
		invalidEntry: (qualifier) =>
			problem('42P01', `invalid reference to FROM-clause entry for table ${quotedName(qualifier)}`),
		unknownRelation: (name) => problem('42P01', `relation ${quotedName(name)} does not exist`),
		unknownDroppedRelation: (objectType, name) =>
			problem('42P01', `${droppedObjectWords[objectType]} ${quotedName(name)} does not exist`),
		qualifyColumnHint: 'Try using a table-qualified name.',
		qualifySystemColumnHint: 'To reference that column, you must use a table-qualified name.',
		lateralColumnHint: 'To reference that column, you must mark this subquery with LATERAL.',
		lateralTableHint: 'To reference that table, you must mark this subquery with LATERAL.',
		aliasHint: (alias) => `Perhaps you meant to reference the table alias ${quotedName(alias)}.`,
		columnHint(labels) {
			const quoted = labels.map(quotedName);
			if (quoted.length === 1) return `Perhaps you meant to reference the column ${quoted[0]}.`;
			if (quoted.length === 2) {
				return `Perhaps you meant to reference the column ${quoted[0]} or the column ${quoted[1]}.`;
			}
			return undefined;
		},
		relationHint,
	},
};

/** Keywords that cannot be a table or column name without quotes. */
const quotedKeywords = new Set(
	keywords.filter((keyword) => keyword.category === 'reserved' || keyword.category === 'type_function_name').map((
		keyword,
	) => keyword.name),
);

/** A name that the lexer reads back as the same identifier without quotes. */
export function needsQuotes(name: string): boolean {
	return !/^[a-z_][a-z0-9_$]*$/.test(name) || quotedKeywords.has(name);
}
