import {
	allColumns,
	booleanLiteral,
	columnReference,
	frameExclusion,
	integerLiteral,
	numericLiteral,
	parameter,
	sharedAnd,
	sharedBetween,
	sharedBinaryExpression,
	sharedCase,
	sharedCast,
	sharedCollate,
	sharedDistinctFrom,
	sharedExists,
	sharedFrameBound,
	sharedFunctionCall,
	sharedInList,
	sharedInSubquery,
	sharedLike,
	sharedNot,
	sharedNullTest,
	sharedOr,
	sharedRow,
	sharedScalarSubquery,
	sharedSortItem,
	sharedUnaryExpression,
	sharedWhenClause,
	sharedWindowDefinition,
	sharedWindowFrame,
	sharedWindowSpecification,
	stringLiteral,
	windowReference,
} from '../../../../shared/ast/expressions.ts';
import {
	childFieldsOf,
	defineNodes,
	type FieldsFrom,
	type NodeFrom,
	type NodeTypesOf,
} from '../../../../shared/ast/node-schema.ts';
import {
	insertTarget,
	sharedAlias,
	sharedAssignment,
	sharedAssignmentTarget,
	sharedCommonTableExpression,
	sharedConflictTarget,
	sharedFunctionSource,
	sharedIndexElement,
	sharedInsert,
	sharedJoin,
	sharedMultipleAssignment,
	sharedOnConflict,
	sharedRelation,
	sharedReturning,
	sharedSelect,
	sharedSetOperation,
	sharedSubquerySource,
	sharedTarget,
	sharedUpdate,
	sharedValues,
	sharedWith,
} from '../../../../shared/ast/queries.ts';
import {
	referentialAction,
	sharedCheckConstraint,
	sharedColumnCheck,
	sharedColumnDefault,
	sharedColumnDefinition,
	sharedColumnGenerated,
	sharedCreateIndex,
	sharedCreateTable,
	sharedCreateTableAs,
	sharedCreateTrigger,
	sharedCreateView,
	sharedSequenceOptions,
} from '../../../../shared/ast/tables.ts';
import {
	objectName,
	releaseSavepoint,
	rollbackToSavepoint,
	savepoint,
	sharedDrop,
	sharedExplain,
} from '../../../../shared/ast/utility.ts';
import type { DuckdbNodes } from './types/nodes.ts';

export const intervalUnit = [
	'year',
	'month',
	'day',
	'hour',
	'minute',
	'second',
	'millisecond',
	'microsecond',
	'week',
	'quarter',
	'decade',
	'century',
	'millennium',
	'yearToMonth',
	'dayToHour',
	'dayToMinute',
	'dayToSecond',
	'hourToMinute',
	'hourToSecond',
	'minuteToSecond',
] as const;
export const persistence = ['temporary', 'unlogged', 'persistent'] as const;
export const constraintAttribute = [
	'deferrable',
	'notDeferrable',
	'initiallyDeferred',
	'initiallyImmediate',
	'notValid',
	'noInherit',
] as const;
export const dropObjectType = [
	'table',
	'sequence',
	'function',
	'macro',
	'macroTable',
	'view',
	'materializedView',
	'index',
	'foreignTable',
	'collation',
	'conversion',
	'schema',
	'statistics',
	'textSearchParser',
	'textSearchDictionary',
	'textSearchTemplate',
	'textSearchConfiguration',
	'type',
	'accessMethod',
	'eventTrigger',
	'extension',
	'foreignDataWrapper',
	'publication',
	'server',
	'policy',
	'rule',
	'trigger',
	'extensionRepository',
] as const;
export const settingScope = ['local', 'session', 'global', 'variable'] as const;

/** The fields of `QueryTail`. */
export const queryTail = {
	with: 'with?',
	orderBy: 'sortItem[]',
	/** `LIMIT n` and `FETCH FIRST n ROWS`. `LIMIT ALL` is null. */
	limit: 'expression?',
	/** True for `LIMIT 10%` and `LIMIT 10 PERCENT`. */
	isLimitPercent: 'boolean',
	offset: 'expression?',
	locking: 'lockingClause[]',
} as const;

/** The fields of `TableOptions`. */
export const tableOptions = {
	persistence: [...persistence, null],
	hasOrReplace: 'boolean',
	partitionedBy: 'expression[]',
	sortedBy: 'expression[]',
	options: 'utilityOption[]',
	onCommit: ['drop', 'deleteRows', 'preserveRows', null],
} as const;

/** The nodes of the DuckDB AST. The schema is the only source of their shapes: the types in `types/` and the checks of the tests read it. */
export const schema = defineNodes({
	groups: {
		expression: [
			'integerLiteral',
			'numericLiteral',
			'stringLiteral',
			'bitStringLiteral',
			'hexStringLiteral',
			'booleanLiteral',
			'nullLiteral',
			'columnReference',
			'allColumns',
			'columns',
			'unpack',
			'parameter',
			'positionalReference',
			'binaryExpression',
			'unaryExpression',
			'postfixExpression',
			'and',
			'or',
			'not',
			'nullTest',
			'booleanTest',
			'distinctFrom',
			'like',
			'patternMatch',
			'between',
			'inList',
			'inSubquery',
			'inExpression',
			'quantifiedComparison',
			'isOfType',
			'overlaps',
			'exists',
			'scalarSubquery',
			'arraySubquery',
			'row',
			'listLiteral',
			'arrayConstructor',
			'structLiteral',
			'mapLiteral',
			'listComprehension',
			'lambda',
			'subscript',
			'slice',
			'fieldAccess',
			'default',
			'case',
			'cast',
			'collate',
			'atTimeZone',
			'interval',
			'coalesce',
			'grouping',
			'collationFor',
			'treat',
			'functionCall',
		],
		selectStatement: ['select', 'values', 'setOperation'],
		type: [
			'typeName',
			'structType',
			'unionType',
			'mapType',
			'tupleType',
			'listType',
			'arrayType',
			'enumType',
			'columnTypeReference',
		],
		functionArgument: ['expression', 'namedArgument'],
		fromItem: ['relation', 'subquerySource', 'functionSource', 'join', 'pivot', 'unpivot', 'showSource'],
		setItem: ['assignment', 'multipleAssignment'],
		mergeAction: ['mergeUpdate', 'mergeInsert', 'mergeOtherAction'],
		preparableStatement: ['selectStatement', 'insert', 'update', 'delete', 'merge', 'copy'],
		groupingElement: ['expression', 'emptyGroupingSet', 'rollup', 'cube', 'groupingSets'],
		utilityOptionValue: ['expression', 'sortList'],
		columnClause: [
			'columnNotNull',
			'columnNull',
			'columnUnique',
			'columnPrimaryKey',
			'columnCheck',
			'columnDefault',
			'columnGenerated',
			'columnIdentity',
			'columnForeignKey',
		],
		tableConstraint: ['checkConstraint', 'uniqueConstraint', 'primaryKeyConstraint', 'foreignKeyConstraint'],
		schemaElement: ['createTable', 'createIndex', 'createSequence', 'createView'],
		macroBody: ['expression', 'selectStatement'],
		triggerStatement: ['insert', 'update', 'delete', 'merge'],
		alterTableAction: [
			'addColumn',
			'dropColumn',
			'alterColumnType',
			'alterColumnDefault',
			'alterColumnNotNull',
			'alterColumnSetting',
			'alterColumnIdentity',
			'alterGenericOptions',
			'addConstraint',
			'constraintAction',
			'setPartitionedBy',
			'setSortedBy',
			'setTableOption',
			'renameTable',
			'renameColumn',
			'renameConstraint',
			'setSchema',
		],
		schemaAction: ['renameTable', 'setTableOption'],
		tableStatement: [
			'createTable',
			'createTableAs',
			'createTableAsExecute',
			'createView',
			'createIndex',
			'createSequence',
			'alterSequence',
			'createSchema',
			'createMacro',
			'createType',
			'createSecret',
			'dropSecret',
			'createTrigger',
			'drop',
			'alterTable',
			'alterSchema',
			'alterDatabase',
			'comment',
		],
		preparedStatement: ['selectStatement', 'insert', 'update', 'delete', 'copy'],
		utilityStatement: [
			'copy',
			'copyDatabase',
			'exportDatabase',
			'importDatabase',
			'attach',
			'detach',
			'use',
			'loadExtension',
			'installExtension',
			'updateExtensions',
			'createExtensionRepository',
			'pragma',
			'call',
			'setVariable',
			'resetVariable',
			'checkpoint',
			'vacuum',
			'beginTransaction',
			'commitTransaction',
			'rollbackTransaction',
			'prepare',
			'execute',
			'deallocate',
			'explain',
			'createExternalResource',
			'registerExternalResource',
			'destroyExternalResource',
			'attachExternalResource',
			'connect',
			'disconnect',
			'truncate',
		],
		explainableStatement: [
			'selectStatement',
			'insert',
			'update',
			'delete',
			'merge',
			'createTable',
			'createTableAs',
			'createTableAsExecute',
			'createView',
			'createIndex',
			'createSequence',
			'alterSequence',
			'createSchema',
			'createMacro',
			'createType',
			'createSecret',
			'dropSecret',
			'createTrigger',
			'drop',
			'alterTable',
			'alterSchema',
			'alterDatabase',
			'copy',
			'copyDatabase',
			'loadExtension',
			'installExtension',
			'updateExtensions',
			'pragma',
			'call',
			'setVariable',
			'resetVariable',
			'checkpoint',
			'vacuum',
			'beginTransaction',
			'commitTransaction',
			'rollbackTransaction',
			'prepare',
			'execute',
			'deallocate',
			'truncate',
		],
		statement: ['selectStatement', 'insert', 'update', 'delete', 'merge', 'tableStatement', 'utilityStatement'],
		dataType: ['type'],
		windowTarget: ['windowReference', 'windowSpecification'],
		functionExpression: ['functionCall'],
		numberValue: ['expression'],
	},
	nodes: {
		booleanLiteral,
		columnReference,
		integerLiteral,
		nullLiteral: {},
		numericLiteral,
		stringLiteral,
		windowReference,
		bitStringLiteral: {
			/** The binary digits. */
			value: 'string',
		},
		hexStringLiteral: {
			/** The hexadecimal digits as written. */
			value: 'string',
		},
		parameter: {
			...parameter,
			/** The name of `$name`, or null for a numbered parameter. */
			name: 'string?',
		},
		positionalReference: {
			index: 'number',
		},
		starRename: {
			column: 'qualifiedName',
			name: 'string',
		},
		starReplace: {
			expression: 'expression',
			name: 'string',
		},
		allColumns: {
			...allColumns,
			exclude: 'qualifiedName[]',
			replace: 'starReplace[]',
			rename: 'starRename[]',
		},
		columns: {
			expression: 'expression',
		},
		unpack: {
			expression: 'expression',
		},
		binaryExpression: sharedBinaryExpression,
		unaryExpression: sharedUnaryExpression,
		postfixExpression: {
			operator: 'qualifiedName',
			operand: 'expression',
		},
		and: sharedAnd,
		or: sharedOr,
		not: sharedNot,
		nullTest: sharedNullTest,
		booleanTest: {
			expression: 'expression',
			value: ['true', 'false', 'unknown'],
			isNegated: 'boolean',
		},
		distinctFrom: sharedDistinctFrom,
		like: {
			...sharedLike,
			isCaseInsensitive: 'boolean',
		},
		patternMatch: {
			operator: ['glob', 'similarTo'],
			expression: 'expression',
			pattern: 'expression',
			escape: 'expression?',
			isNegated: 'boolean',
		},
		between: {
			...sharedBetween,
			isSymmetric: 'boolean',
		},
		inList: sharedInList,
		inSubquery: sharedInSubquery,
		inExpression: {
			expression: 'expression',
			list: 'expression',
			isNegated: 'boolean',
		},
		quantifiedComparison: {
			expression: 'expression',
			/** The operator, such as `['=']`, or `['~~']` for LIKE, `['!~~']` for NOT LIKE, `['~~*']` for ILIKE and `['~~~']` for GLOB. */
			operator: 'qualifiedName',
			quantifier: ['any', 'all'],
			query: 'selectStatement?',
			list: 'expression?',
		},
		isOfType: {
			expression: 'expression',
			types: 'type[]',
			isNegated: 'boolean',
		},
		overlaps: {
			left: 'row',
			right: 'row',
		},
		exists: sharedExists,
		scalarSubquery: sharedScalarSubquery,
		arraySubquery: {
			query: 'selectStatement',
		},
		row: sharedRow,
		listLiteral: {
			items: 'expression[]',
		},
		arrayConstructor: {
			elements: 'expression[]',
		},
		structField: {
			name: 'string',
			value: 'expression',
		},
		structLiteral: {
			fields: 'structField[]',
		},
		mapEntry: {
			key: 'expression',
			value: 'expression',
		},
		mapLiteral: {
			entries: 'mapEntry[]',
		},
		listComprehension: {
			expression: 'expression',
			variables: 'string[]',
			list: 'expression',
			condition: 'expression?',
		},
		lambda: {
			parameters: 'string[]',
			body: 'expression',
		},
		subscript: {
			expression: 'expression',
			index: 'expression',
		},
		slice: {
			expression: 'expression',
			lower: 'expression?',
			upper: 'expression?',
			step: 'expression?',
		},
		fieldAccess: {
			expression: 'expression',
			field: 'string',
		},
		default: {},
		case: sharedCase,
		whenClause: sharedWhenClause,
		cast: {
			...sharedCast,
			/** True for TRY_CAST, which gives NULL when the value does not convert. */
			isTry: 'boolean',
		},
		collate: sharedCollate,
		atTimeZone: {
			expression: 'expression',
			zone: 'expression',
		},
		interval: {
			value: 'expression',
			unit: intervalUnit,
		},
		coalesce: {
			arguments: 'expression[]',
		},
		grouping: {
			arguments: 'expression[]',
		},
		collationFor: {
			expression: 'expression',
		},
		treat: {
			expression: 'expression',
			type: 'type',
		},
		namedArgument: {
			name: 'string',
			value: 'expression',
		},
		functionCall: {
			...sharedFunctionCall,
			/** The `ORDER BY` inside the argument list. */
			orderBy: 'sortItem[]',
			filter: 'expression?',
			/** The `ORDER BY` of `WITHIN GROUP (...)`. */
			withinGroup: 'sortItem[]',
			nullTreatment: ['ignoreNulls', 'respectNulls', null],
			/** True for `EXPORT_STATE`, which gives the state of the aggregate. */
			isExportState: 'boolean',
			/** The `VARIADIC` argument, or null. */
			variadic: 'functionArgument?',
		},
		sortItem: {
			...sharedSortItem,
			direction: ['asc', 'desc', null],
			nulls: ['first', 'last', null],
			/** The operator of `USING op`, which only the legacy parser reads, or null. */
			usingOperator: 'qualifiedName?',
		},
		windowSpecification: sharedWindowSpecification,
		windowFrame: {
			...sharedWindowFrame,
			exclusion: frameExclusion,
			unit: ['rows', 'range', 'groups'],
		},
		frameBound: sharedFrameBound,
		windowDefinition: sharedWindowDefinition,
		typeName: {
			name: 'qualifiedName',
			modifiers: 'expression[]',
		},
		typeField: {
			name: 'string',
			type: 'type',
		},
		structType: {
			fields: 'typeField[]',
		},
		unionType: {
			fields: 'typeField[]',
		},
		mapType: {
			types: 'type[]',
		},
		tupleType: {
			types: 'type[]',
		},
		listType: {
			elementType: 'type',
		},
		arrayType: {
			elementType: 'type',
			size: 'expression',
		},
		enumType: {
			values: 'expression[]',
			query: 'selectStatement?',
		},
		columnTypeReference: {
			name: 'qualifiedName',
		},

		insertTarget,
		lockingClause: {
			strength: ['update', 'noKeyUpdate', 'share', 'keyShare'],
			tables: 'qualifiedName[]',
			waitPolicy: ['noWait', 'skipLocked', null],
		},
		sample: {
			/** The method, such as `reservoir` or `bernoulli`, or null when the text names none. */
			method: 'string?',
			size: 'expression',
			/** `percent` for `%` and `PERCENT`, `rows` for `ROWS`, and null for a number alone, which DuckDB reads by its value. */
			unit: ['percent', 'rows', null],
			seed: 'expression?',
		},
		into: {
			name: 'qualifiedName',
			isTemporary: 'boolean',
			isUnlogged: 'boolean',
		},
		select: {
			...sharedSelect,
			...queryTail,
			isDistinct: 'boolean',
			/** The expressions of `DISTINCT ON (...)`. */
			distinctOn: 'expression[]',
			into: 'into?',
			/** True for `GROUP BY ALL`, which groups by every target without an aggregate. `GROUP BY *` and `GROUP BY t.*` are GROUP BY ALL. */
			isGroupByAll: 'boolean',
			qualify: 'expression?',
			sample: 'sample?',
		},
		values: {
			...sharedValues,
			...queryTail,
		},
		setOperation: {
			...sharedSetOperation,
			...queryTail,
			/** True for `UNION BY NAME`, which matches the columns by their names. */
			isByName: 'boolean',
		},
		target: sharedTarget,
		with: sharedWith,
		commonTableExpression: {
			...sharedCommonTableExpression,
			materialized: ['materialized', 'notMaterialized', null],
			/** The key of `USING KEY (...)` of a recursive query. */
			usingKey: 'target[]',
		},
		alias: {
			...sharedAlias,
			columns: 'string[]',
		},
		atClause: {
			unit: ['timestamp', 'version'],
			value: 'expression',
		},
		relation: {
			...sharedRelation,
			at: 'atClause?',
			sample: 'sample?',
		},
		subquerySource: {
			...sharedSubquerySource,
			isLateral: 'boolean',
			sample: 'sample?',
		},
		columnDefinitionItem: {
			name: 'string',
			type: 'type',
			collation: 'qualifiedName?',
		},
		functionSource: {
			...sharedFunctionSource,
			isLateral: 'boolean',
			hasOrdinality: 'boolean',
			/** The other calls of `ROWS FROM (f(), g())` after the first one. */
			otherFunctions: 'functionCall[]',
			/** The column definitions of `AS (a int)` or `alias (a int)`. */
			columnDefinitions: 'columnDefinitionItem[]',
			sample: 'sample?',
		},
		nearest: {
			method: ['approx', 'exact', null],
			count: 'expression?',
			measure: ['distance', 'similarity'],
			expression: 'expression',
		},
		join: {
			...sharedJoin,
			/** `mark`, `single`, `rightSemi` and `rightAnti` come only from `JOIN BY (TYPE ...)`, which names the joins of the planner. */
			joinType: [
				'inner',
				'left',
				'right',
				'full',
				'semi',
				'anti',
				'cross',
				'positional',
				'mark',
				'single',
				'rightSemi',
				'rightAnti',
			],
			/** True for `ASOF JOIN`, which joins each row with the nearest row of an inequality. */
			isAsof: 'boolean',
			nearest: 'nearest?',
			alias: 'alias?',
		},
		pivotValue: {
			columns: 'expression[]',
			values: 'target[]',
			enumName: 'string?',
			/** The query of `IN (SELECT ...)`, or null. */
			query: 'selectStatement?',
		},
		pivot: {
			source: 'fromItem',
			aggregates: 'target[]',
			values: 'pivotValue[]',
			groupBy: 'string[]',
			alias: 'alias?',
		},
		unpivotValue: {
			names: 'string[]',
			columns: 'target[]',
		},
		unpivot: {
			source: 'fromItem',
			/** True for `INCLUDE NULLS`. `EXCLUDE NULLS` is the default. */
			isIncludeNulls: 'boolean',
			valueColumns: 'string[]',
			values: 'unpivotValue[]',
			alias: 'alias?',
		},
		showSource: {
			command: ['show', 'describe', 'summarize'],
			object: [
				'query',
				'relation',
				'tablesFrom',
				'timeZone',
				'transactionIsolationLevel',
				'all',
				'allTables',
				'externalResources',
				'allExternalResources',
				'externalResourceTypes',
			],
			/** The name of `SHOW name` and of `SHOW TABLES FROM name`, or null. `SHOW TABLES` has the name `tables`. */
			name: 'qualifiedName?',
			query: 'selectStatement?',
			/** The type of `WITH TYPE type` of the external resources, or null. */
			resourceType: 'string?',
		},
		assignmentTarget: {
			...sharedAssignmentTarget,
			fields: 'string[]',
		},
		assignment: sharedAssignment,
		multipleAssignment: sharedMultipleAssignment,
		returning: sharedReturning,
		indexElement: {
			...sharedIndexElement,
			collation: 'qualifiedName?',
			operatorClass: 'qualifiedName?',
			nulls: ['first', 'last', null],
		},
		conflictTarget: sharedConflictTarget,
		onConflict: {
			...sharedOnConflict,
			target: 'conflictTarget?',
			/** The constraint of `ON CONFLICT ON CONSTRAINT name`, or null. */
			constraint: 'string?',
			action: ['nothing', 'update'],
		},
		insert: {
			...sharedInsert,
			with: 'with?',
			alias: 'string?',
			orAction: ['replace', 'ignore', null],
			/** `BY NAME` matches the columns by their names, and `BY POSITION` and no clause by their order. */
			isByName: 'boolean',
			overriding: ['user', 'system', null],
			onConflict: 'onConflict?',
			returning: 'returning?',
		},
		update: {
			...sharedUpdate,
			with: 'with?',
			table: 'relation',
			from: 'fromItem[]',
			where: 'expression?',
			returning: 'returning?',
		},
		delete: {
			with: 'with?',
			table: 'relation',
			using: 'fromItem[]',
			where: 'expression?',
			returning: 'returning?',
		},
		truncate: {
			table: 'qualifiedName',
		},
		mergeUpdate: {
			assignments: 'setItem[]',
			/** True for `UPDATE SET *` and `UPDATE` without SET, which set every column from the source. */
			isAllColumns: 'boolean',
			isByName: 'boolean',
		},
		mergeInsert: {
			columns: 'assignmentTarget[]',
			/** The values, or null for the columns of the source and for `DEFAULT VALUES`. */
			values: 'expression[]?',
			isDefaultValues: 'boolean',
			isByName: 'boolean',
		},
		mergeOtherAction: {
			action: ['delete', 'doNothing', 'error'],
			/** The message of ERROR, or null. */
			message: 'expression?',
		},
		mergeWhenClause: {
			match: ['matched', 'notMatchedByTarget', 'notMatchedBySource'],
			condition: 'expression?',
			action: 'mergeAction',
		},
		merge: {
			with: 'with?',
			target: 'relation',
			source: 'fromItem',
			on: 'expression?',
			using: 'string[]',
			whenClauses: 'mergeWhenClause[]',
			returning: 'returning?',
		},
		emptyGroupingSet: {},
		rollup: {
			items: 'expression[]',
		},
		cube: {
			items: 'expression[]',
		},
		groupingSets: {
			items: 'groupingElement[]',
		},

		objectName,
		utilityOption: {
			/** The name, such as `format`, or `namespace.name` for a dotted name. */
			name: 'string',
			value: 'utilityOptionValue?',
		},
		sortList: {
			items: 'sortItem[]',
		},
		columnDefinition: {
			...sharedColumnDefinition,
			/** The method of `USING COMPRESSION method`. A name of the clause adds nothing. */
			compression: 'string?',
			generated: 'columnGenerated?',
			identity: 'columnIdentity?',
			checks: 'columnCheck[]',
			unique: 'columnUnique?',
			references: 'columnForeignKey[]',
		},
		columnNotNull: {
			name: 'string?',
		},
		columnNull: {
			name: 'string?',
		},
		columnUnique: {
			name: 'string?',
			options: 'utilityOption[]',
			attributes: { listOf: constraintAttribute },
		},
		columnPrimaryKey: {
			name: 'string?',
			options: 'utilityOption[]',
			attributes: { listOf: constraintAttribute },
		},
		columnCheck: {
			...sharedColumnCheck,
			isInheritable: 'boolean',
		},
		columnDefault: {
			...sharedColumnDefault,
			name: 'string?',
		},
		columnGenerated: {
			...sharedColumnGenerated,
			name: 'string?',
		},
		columnIdentity: {
			name: 'string?',
			generation: ['always', 'byDefault'],
			options: 'sequenceOptions?',
		},
		columnForeignKey: {
			name: 'string?',
			table: 'qualifiedName',
			columns: 'string[]',
			match: ['full', 'partial', 'simple'],
			onUpdate: referentialAction,
			onDelete: referentialAction,
			attributes: { listOf: constraintAttribute },
		},
		checkConstraint: {
			...sharedCheckConstraint,
			attributes: { listOf: constraintAttribute },
		},
		uniqueConstraint: {
			name: 'string?',
			columns: 'string[]',
			/** The index of `USING INDEX name`, or null. */
			index: 'string?',
			options: 'utilityOption[]',
			attributes: { listOf: constraintAttribute },
		},
		primaryKeyConstraint: {
			name: 'string?',
			columns: 'string[]',
			index: 'string?',
			options: 'utilityOption[]',
			attributes: { listOf: constraintAttribute },
		},
		foreignKeyConstraint: {
			name: 'string?',
			columns: 'string[]',
			referencedTable: 'qualifiedName',
			referencedColumns: 'string[]',
			match: ['full', 'partial', 'simple'],
			onUpdate: referentialAction,
			onDelete: referentialAction,
			attributes: { listOf: constraintAttribute },
		},
		tableLikeOption: {
			isIncluded: 'boolean',
			option: ['comments', 'constraints', 'defaults', 'identity', 'indexes', 'statistics', 'storage', 'all'],
		},
		tableLike: {
			table: 'qualifiedName',
			options: 'tableLikeOption[]',
		},
		createTable: {
			...sharedCreateTable,
			...tableOptions,
			likes: 'tableLike[]',
		},
		createTableAs: {
			...sharedCreateTableAs,
			...tableOptions,
			columns: 'string[]',
			/** False for `WITH NO DATA`. */
			hasData: 'boolean',
		},
		createTableAsExecute: {
			...tableOptions,
			name: 'qualifiedName',
			hasIfNotExists: 'boolean',
			columns: 'string[]',
			execute: 'execute',
			hasData: 'boolean',
		},
		createView: {
			...sharedCreateView,
			persistence: [...persistence, null],
			hasOrReplace: 'boolean',
			hasIfNotExists: 'boolean',
			isRecursive: 'boolean',
			isSecure: 'boolean',
			options: 'utilityOption[]',
			checkOption: ['local', 'cascaded', null],
		},
		createIndex: {
			...sharedCreateIndex,
			name: 'string?',
			hasIfNotExists: 'boolean',
			isTemporary: 'boolean',
			isConcurrent: 'boolean',
			method: 'string?',
			options: 'utilityOption[]',
			where: 'expression?',
		},
		sequenceOptions: sharedSequenceOptions,
		createSequence: {
			name: 'qualifiedName',
			persistence: [...persistence, null],
			hasOrReplace: 'boolean',
			hasIfNotExists: 'boolean',
			options: 'sequenceOptions?',
		},
		alterSequence: {
			name: 'qualifiedName',
			hasIfExists: 'boolean',
			options: 'sequenceOptions',
		},
		createSchema: {
			name: 'string',
			/** The parts of the name before the schema: the catalog, and the parent schemas of a schema in a schema. */
			qualifier: 'qualifiedName',
			hasIfNotExists: 'boolean',
			hasOrReplace: 'boolean',
			isTemporary: 'boolean',
			options: 'utilityOption[]',
			elements: 'schemaElement[]',
		},
		macroParameter: {
			name: 'string',
			type: 'type?',
			defaultValue: 'expression?',
		},
		macroDefinition: {
			parameters: 'macroParameter[]',
			body: 'macroBody',
		},
		createMacro: {
			name: 'qualifiedName',
			persistence: [...persistence, null],
			hasOrReplace: 'boolean',
			hasIfNotExists: 'boolean',
			/** True for `AS TABLE`, a macro that gives a table. */
			isTableMacro: 'boolean',
			definitions: 'macroDefinition[]',
		},
		createType: {
			name: 'qualifiedName',
			persistence: [...persistence, null],
			hasOrReplace: 'boolean',
			hasIfNotExists: 'boolean',
			type: 'type',
		},
		createSecret: {
			name: 'string?',
			persistence: ['temporary', 'persistent', null],
			hasOrReplace: 'boolean',
			hasIfNotExists: 'boolean',
			storage: 'string?',
			options: 'utilityOption[]',
		},
		dropSecret: {
			name: 'string',
			persistence: ['temporary', 'persistent', null],
			hasIfExists: 'boolean',
			storage: 'string?',
			behavior: ['cascade', 'restrict', null],
		},
		triggerReference: {
			isNew: 'boolean',
			name: 'string',
		},
		createTrigger: {
			...sharedCreateTrigger,
			name: 'string',
			persistence: [...persistence, null],
			hasOrReplace: 'boolean',
			hasIfNotExists: 'boolean',
			timing: ['before', 'after', 'insteadOf'],
			event: ['insert', 'delete', 'update'],
			/** The columns of `UPDATE OF columns`. */
			columns: 'string[]',
			referencing: 'triggerReference[]',
			/** Null without FOR EACH. */
			forEach: ['row', 'statement', null],
			body: 'triggerStatement',
		},
		drop: {
			...sharedDrop,
			objectType: dropObjectType,
			objects: 'objectName[]',
			/** The table of `DROP TRIGGER | POLICY | RULE name ON table`, or null. */
			table: 'qualifiedName?',
			behavior: ['cascade', 'restrict', null],
		},
		addColumn: {
			column: 'columnDefinition',
			/** The parts of the name after the first one, for a field of a struct column. */
			path: 'string[]',
			hasIfNotExists: 'boolean',
		},
		dropColumn: {
			column: 'string',
			/** The fields of `a.b.c` after the column, for a field of a struct column. */
			path: 'string[]',
			hasIfExists: 'boolean',
			behavior: ['cascade', 'restrict', null],
		},
		alterColumnType: {
			column: 'string',
			path: 'string[]',
			/** Null for `TYPE` without a type, as in `TYPE COLLATE c USING x`. */
			type: 'type?',
			collation: 'qualifiedName?',
			using: 'expression?',
		},
		alterColumnDefault: {
			column: 'string',
			path: 'string[]',
			expression: 'expression?',
		},
		alterColumnNotNull: {
			column: 'string',
			path: 'string[]',
			isNotNull: 'boolean',
		},
		alterColumnSetting: {
			column: 'string',
			setting: ['statistics', 'storage', 'options', 'resetOptions'],
			/** The number of STATISTICS or the word of STORAGE as a string, or null for the options. */
			value: 'expression?',
			options: 'utilityOption[]',
		},
		alterColumnIdentity: {
			column: 'string',
			action: ['add', 'set', 'drop'],
			/** The `GENERATED` of ADD and `SET GENERATED`, or null. */
			generation: ['always', 'byDefault', null],
			/** The options, or null for ADD without options and for DROP. */
			options: 'sequenceOptions?',
			hasIfExists: 'boolean',
		},
		genericOptionChange: {
			action: ['add', 'set', 'drop'],
			name: 'string',
			value: 'string?',
		},
		alterGenericOptions: {
			/** The column, or null for the table. */
			column: 'string?',
			options: 'genericOptionChange[]',
		},
		addConstraint: {
			constraint: 'tableConstraint',
		},
		constraintAction: {
			action: ['alter', 'validate', 'drop'],
			name: 'string',
			attributes: { listOf: constraintAttribute },
			hasIfExists: 'boolean',
			behavior: ['cascade', 'restrict', null],
		},
		setPartitionedBy: {
			expressions: 'expression[]',
		},
		setSortedBy: {
			items: 'sortItem[]',
		},
		setTableOption: {
			action: ['logged', 'unlogged', 'set', 'reset'],
			options: 'utilityOption[]',
		},
		renameTable: {
			newName: 'string',
		},
		renameColumn: {
			column: 'string',
			path: 'string[]',
			newName: 'string',
		},
		renameConstraint: {
			name: 'string',
			newName: 'string',
		},
		setSchema: {
			schema: 'string',
		},
		alterTable: {
			objectType: ['table', 'view', 'sequence', 'index'],
			name: 'qualifiedName',
			hasIfExists: 'boolean',
			actions: 'alterTableAction[]',
		},
		alterSchema: {
			name: 'qualifiedName',
			hasIfExists: 'boolean',
			action: 'schemaAction',
		},
		alterDatabase: {
			name: 'string',
			hasIfExists: 'boolean',
			option: 'string',
			value: 'string',
		},
		comment: {
			objectType: [
				'table',
				'sequence',
				'function',
				'macro',
				'macroTable',
				'view',
				'database',
				'index',
				'schema',
				'type',
				'column',
			],
			/** The object. A column has its table before it. */
			object: 'objectName',
			comment: 'string?',
		},

		releaseSavepoint,
		rollbackToSavepoint,
		savepoint,
		copy: {
			relation: 'objectName?',
			query: 'selectStatement?',
			columns: 'string[]',
			/** True for COPY FROM and false for COPY TO. */
			isFrom: 'boolean',
			/** The file, or null for STDIN and STDOUT. */
			file: 'expression?',
			/** True for `PROGRAM`, which only the legacy parser reads. */
			isProgram: 'boolean',
			options: 'utilityOption[]',
		},
		copyDatabase: {
			source: 'string',
			target: 'string',
			/** Null for both the schema and the data. */
			only: ['schema', 'data', null],
		},
		exportDatabase: {
			database: 'string?',
			path: 'string',
			options: 'utilityOption[]',
		},
		importDatabase: {
			path: 'string',
		},
		attach: {
			path: 'expression',
			alias: 'string?',
			hasOrReplace: 'boolean',
			hasIfNotExists: 'boolean',
			options: 'utilityOption[]',
		},
		detach: {
			name: 'string',
			hasIfExists: 'boolean',
		},
		use: {
			name: 'qualifiedName',
		},
		loadExtension: {
			name: 'string',
			source: 'string?',
			alias: 'string?',
		},
		installExtension: {
			name: 'string',
			source: 'string?',
			version: 'string?',
			isForce: 'boolean',
			/** True for `INSTALL AND LOAD`. */
			isAndLoad: 'boolean',
		},
		updateExtensions: {
			names: 'string[]',
		},
		createExtensionRepository: {
			/** The text of a dotted name, or the name. */
			name: 'string',
			hasOrReplace: 'boolean',
			hasIfNotExists: 'boolean',
			prefix: 'string?',
			keys: 'string[]',
		},
		pragma: {
			name: 'string',
			arguments: 'functionArgument[]',
			/** True for `PRAGMA name = value`, which sets a setting as SET does. */
			isAssignment: 'boolean',
		},
		call: {
			function: 'functionCall',
		},
		setVariable: {
			scope: [...settingScope, null],
			name: 'string',
			values: 'expression[]',
			/** True for `SET name FROM CURRENT`, which only the legacy parser reads. */
			isFromCurrent: 'boolean',
		},
		resetVariable: {
			scope: [...settingScope, null],
			name: 'string',
		},
		checkpoint: {
			isForce: 'boolean',
			database: 'string?',
		},
		vacuum: {
			command: ['vacuum', 'analyze'],
			options: 'string[]',
			table: 'qualifiedName?',
			columns: 'string[]',
		},
		beginTransaction: {
			/** `READ ONLY` is true and `READ WRITE` is false. */
			isReadOnly: 'boolean?',
		},
		commitTransaction: {},
		rollbackTransaction: {},
		prepare: {
			name: 'string',
			parameterTypes: 'type[]',
			statement: 'preparedStatement',
		},
		execute: {
			name: 'string',
			parameters: 'functionArgument[]',
		},
		deallocate: {
			name: 'string?',
		},
		explain: {
			...sharedExplain,
			options: 'utilityOption[]',
		},
		externalResource: {
			/** True for `NEW TEMPORARY EXTERNAL RESOURCE`, which creates the resource. Its name is then the type. */
			isNew: 'boolean',
			name: 'string',
		},
		createExternalResource: {
			resourceType: 'string',
			alias: 'string?',
			options: 'utilityOption[]',
		},
		registerExternalResource: {
			resourceType: 'string',
			alias: 'string?',
			source: 'expression',
		},
		destroyExternalResource: {
			name: 'string',
		},
		attachExternalResource: {
			resource: 'externalResource',
			alias: 'string',
			createOptions: 'utilityOption[]',
			options: 'utilityOption[]',
		},
		connect: {
			resource: 'externalResource?',
			/** The string or the name after CONNECT, or null. */
			target: 'string?',
			createOptions: 'utilityOption[]',
			options: 'utilityOption[]',
		},
		disconnect: {},
	},
});

export const childFields = /* @__PURE__ */ childFieldsOf(schema);

type Schema = typeof schema;
export type NodeKind = keyof Schema['nodes'];

/** The kinds of a group. */
export type KindsOf<Group extends keyof Schema['groups']> = Schema['groups'][Group][number];

/** The fields of a node kind. An interface in `types/` extends it, so that the compiler prints a short name for the node. */
export type NodeOf<Kind extends NodeKind, Types extends NodeTypesOf<Schema> = DuckdbNodes> = NodeFrom<
	Kind,
	Schema['nodes'][Kind],
	Types
>;

/** The fields of a set that several nodes have. */
export type FieldsOf<Fields> = FieldsFrom<Fields, DuckdbNodes>;
