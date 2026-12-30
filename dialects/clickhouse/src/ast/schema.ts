import {
	allColumns,
	booleanLiteral,
	columnReference,
	integerLiteral,
	numericLiteral,
	sharedAnd,
	sharedBetween,
	sharedBinaryExpression,
	sharedCase,
	sharedCast,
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
	sharedFunctionSource,
	sharedIndexElement,
	sharedJoin,
	sharedRelation,
	sharedSelect,
	sharedSetOperation,
	sharedSubquerySource,
	sharedTarget,
	sharedUpdate,
	sharedValues,
	sharedWith,
} from '../../../../shared/ast/queries.ts';
import {
	sharedCheckConstraint,
	sharedColumnDefault,
	sharedColumnDefinition,
	sharedCreateIndex,
	sharedCreateTable,
	sharedCreateTableAs,
	sharedCreateView,
} from '../../../../shared/ast/tables.ts';
import { objectName, sharedDrop, sharedExplain } from '../../../../shared/ast/utility.ts';
import type { ClickhouseNodes } from './types/nodes.ts';

export const intervalUnit = [
	'nanosecond',
	'microsecond',
	'millisecond',
	'second',
	'minute',
	'hour',
	'day',
	'week',
	'month',
	'quarter',
	'year',
] as const;
export const referentialAction = ['noAction', 'restrict', 'cascade', 'setNull', 'setDefault'] as const;
export const createMode = ['create', 'createOrReplace', 'replace', 'attach'] as const;
export const dropObjectType = ['database', 'table', 'view', 'dictionary', 'function'] as const;
export const namedObjectType = ['namedCollection', 'workload', 'resource', 'handler'] as const;
export const accessObjectType = ['user', 'role', 'quota', 'rowPolicy', 'settingsProfile', 'maskingPolicy'] as const;

/** The fields of `TableModifiers`. */
const tableModifiers = {
	isFinal: 'boolean',
	sample: 'sampleClause?',
	stream: 'streamClause?',
} as const;

/** The fields of `InsertParts`. */
const insertParts = {
	with: 'with?',
	/** Expressions in the column list, such as `* EXCEPT (a)` or `COLUMNS('a')`. A name is a column of `columns`. */
	columnMatchers: 'expression[]',
	infile: 'insertInfile?',
	settings: 'setting[]',
	/** The input format of the data, or null for a query without FORMAT. */
	format: 'string?',
	/** The settings after the format, with the setting allow_settings_after_format_in_insert. */
	formatSettings: 'setting[]',
	/** The inline data as the text that the input format reads, or null when the statement has none. */
	data: 'string?',
	/** The query of RETURNING, which reads the inserted rows. */
	returningQuery: 'selectStatement?',
} as const;

/** The fields of `ColumnAttributes`. */
const columnAttributes = {
	/** `MATERIALIZED expr`: the server computes the column on insert. */
	materialized: 'expression?',
	/** `ALIAS expr`: the server computes the column on read and never stores it. */
	alias: 'expression?',
	ephemeral: 'columnEphemeral?',
	isAutoIncrement: 'boolean',
	comment: 'string?',
	/** `CODEC(Delta, ZSTD(3))`: the compression of the column, as calls or names. */
	codecs: 'expression[]',
	/** `STATISTICS(tdigest, minmax)`. */
	statistics: 'expression[]',
	/** `TTL expr`: when the values of the column expire. */
	ttl: 'expression?',
	/** `SETTINGS (name = value, ...)`. */
	settings: 'setting[]',
} as const;

/** The fields of `TableElements`. */
export const tableElements = {
	columns: 'columnDefinition[]',
	constraints: 'tableConstraint[]',
	indexes: 'indexDefinition[]',
	projections: 'projectionDefinition[]',
	codecs: 'codecDeclaration[]',
} as const;

/** The fields of `CreateParts`. */
const createParts = {
	mode: createMode,
	uuid: 'string?',
	cluster: 'string?',
} as const;

/** The fields of `TableParts`. */
const tableParts = {
	...createParts,
	isTemporary: 'boolean',
	storage: 'storage?',
	sqlSecurity: 'sqlSecurity?',
	comment: 'string?',
} as const;

/** The fields of `AccessParts`. */
const accessParts = {
	objectType: accessObjectType,
	names: 'accessName[]',
	/** The tables of a row policy or a masking policy, after ON. */
	on: 'qualifiedName[]',
	cluster: 'string?',
} as const;

/** The nodes of the ClickHouse AST. The schema is the only source of their shapes: the types in `types/` and the checks of the tests read it. */
export const schema = defineNodes({
	groups: {
		columnTransformer: ['columnsApply', 'columnsExcept', 'columnsReplace', 'columnsLike'],
		expression: [
			'integerLiteral',
			'numericLiteral',
			'stringLiteral',
			'booleanLiteral',
			'nullLiteral',
			'typedLiteral',
			'columnReference',
			'allColumns',
			'tupleExpansion',
			'columnsMatcher',
			'orderedKey',
			'queryParameter',
			'systemVariable',
			'binaryExpression',
			'unaryExpression',
			'and',
			'or',
			'not',
			'nullTest',
			'booleanTest',
			'distinctFrom',
			'like',
			'similarTo',
			'between',
			'inList',
			'inSubquery',
			'inExpression',
			'subqueryComparison',
			'arrayComparison',
			'exists',
			'scalarSubquery',
			'row',
			'arrayLiteral',
			'arrayElement',
			'tupleElement',
			'subcolumn',
			'aliasedExpression',
			'lambda',
			'conditional',
			'cast',
			'atTimeZone',
			'interval',
			'extract',
			'trim',
			'case',
			'functionCall',
		],
		selectStatement: ['select', 'setOperation'],
		functionArgument: ['expression', 'settingsArgument'],
		typeArgument: ['expression', 'typeName', 'enumElement', 'namedTypeElement', 'typeParameter', 'typePathSkip'],
		expressionNode: [
			'expression',
			'columnTransformer',
			'columnReplacement',
			'lambdaParameter',
			'whenClause',
			'settingsArgument',
			'sortItem',
			'withFill',
			'windowReference',
			'windowSpecification',
			'windowFrame',
			'frameBound',
			'windowDefinition',
			'typeName',
			'enumElement',
			'namedTypeElement',
			'typeParameter',
			'typePathSkip',
		],
		pipeStep: [
			'pipeWhere',
			'pipeSelect',
			'pipeDistinct',
			'pipeSet',
			'pipeDrop',
			'pipeAlias',
			'pipeOrderBy',
			'pipeLimit',
			'pipeTables',
			'pipeJoin',
			'pipeArrayJoin',
			'pipeSetOperation',
		],
		fromItem: ['relation', 'subquerySource', 'functionSource', 'nestedTables', 'join', 'arrayJoin'],
		groupingElement: ['expression', 'groupingFunction', 'groupingSets'],
		settingValue: ['expression', 'mapLiteral', 'settingDefault'],
		mapValue: ['expression', 'mapLiteral'],
		outputStatement: [
			'select',
			'setOperation',
			'alterTable',
			'alterDatabase',
			'createTable',
			'createTableAs',
			'createView',
			'createDatabase',
			'createDictionary',
			'drop',
			'detach',
			'truncate',
			'undrop',
			'renameObjects',
			'exchange',
			'explain',
			'explainTransaction',
			'describe',
			'existsObject',
			'checkTable',
			'optimize',
			'kill',
			'show',
			'backup',
		],
		insertQuery: ['selectStatement', 'values'],
		queryNode: [
			'select',
			'top',
			'sortAll',
			'interpolateItem',
			'limitBy',
			'limitRange',
			'setOperation',
			'target',
			'with',
			'commonTableExpression',
			'withExpression',
			'alias',
			'sampleClause',
			'sampleRatio',
			'streamClause',
			'watermark',
			'fromItem',
			'groupingFunction',
			'groupingSets',
			'setting',
			'settingDefault',
			'mapLiteral',
			'mapEntry',
			'queryOutput',
			'intoOutfile',
			'pipeStep',
			'insertTarget',
			'assignmentTarget',
			'assignment',
			'values',
			'insert',
			'insertIntoFunction',
			'insertInfile',
			'delete',
			'update',
		],
		tableConstraint: ['checkConstraint', 'assumeConstraint', 'primaryKeyDeclaration', 'foreignKeyDeclaration'],
		tableElement: [
			'columnDefinition',
			'indexDefinition',
			'tableConstraint',
			'projectionDefinition',
			'codecDeclaration',
		],
		alterAction: [
			'addElement',
			'modifyElement',
			'addEnumValues',
			'removeColumnProperty',
			'columnSettingChange',
			'alterColumnType',
			'renameColumn',
			'commentColumn',
			'alterElement',
			'modifyTableExpression',
			'modifyTtl',
			'removeTableProperty',
			'partsOperation',
			'tableSettingChange',
			'modifyComment',
			'modifyQuery',
			'modifySqlSecurity',
			'modifyRefresh',
			'deleteMutation',
			'updateMutation',
			'partitionCommand',
			'freeze',
			'executeCommand',
		],
		addedElement: [
			'columnDefinition',
			'indexDefinition',
			'projectionDefinition',
			'checkConstraint',
			'assumeConstraint',
			'statisticsDefinition',
		],
		modifiedElement: [
			'columnDefinition',
			'projectionDefinition',
			'checkConstraint',
			'assumeConstraint',
			'statisticsDefinition',
		],
		tableStatement: ['alterTable', 'alterDatabase'],
		tableNode: [
			'columnDefinition',
			'columnNull',
			'columnNotNull',
			'columnPrimaryKey',
			'columnDefault',
			'columnEphemeral',
			'tableElement',
			'projectionQuery',
			'engine',
			'storage',
			'storageOrderBy',
			'viewTarget',
			'ttlElement',
			'partition',
			'alterTable',
			'alterDatabase',
			'columnPosition',
			'statisticsDefinition',
			'alterAction',
			'moveDestination',
		],
		keyValue: ['expression', 'keyValueList'],
		functionBody: ['lambda', 'expression'],
		wordValue: ['expression', 'typeName'],
		wordClauseValue: ['wordValue', 'setting', 'wordPair'],
		statement: [
			'query',
			'insert',
			'insertIntoFunction',
			'update',
			'delete',
			'tableStatement',
			'definitionStatement',
			'administrationStatement',
			'securityStatement',
			'sessionStatement',
			'queryOutput',
			'parallel',
		],
		query: ['select', 'setOperation'],
		definitionStatement: [
			'createTable',
			'createTableAs',
			'createView',
			'createDatabase',
			'createDictionary',
			'createSqlFunction',
			'createWasmFunction',
			'createIndex',
			'createProjection',
			'dropIndex',
			'drop',
			'detach',
			'truncate',
			'undrop',
			'renameObjects',
			'exchange',
			'createNamedObject',
			'alterNamedObject',
			'dropNamedObject',
		],
		administrationStatement: [
			'explain',
			'explainTransaction',
			'describe',
			'existsObject',
			'checkTable',
			'optimize',
			'kill',
			'show',
			'system',
			'backup',
		],
		securityStatement: [
			'createAccess',
			'alterAccess',
			'dropAccess',
			'moveAccess',
			'grant',
			'revoke',
			'setRole',
			'setDefaultRole',
			'checkGrant',
			'executeAs',
		],
		sessionStatement: [
			'setSettings',
			'setTimeZone',
			'use',
			'beginTransaction',
			'commitTransaction',
			'rollbackTransaction',
			'setTransactionSnapshot',
		],
		definitionNode: [
			'definitionStatement',
			'sqlSecurity',
			'refreshClause',
			'refreshInterval',
			'dictionaryAttribute',
			'keyValueFunction',
			'keyValuePair',
			'keyValueList',
			'dictionaryLifetime',
			'dictionaryRange',
			'objectName',
			'indexElement',
			'namePattern',
			'renamePair',
			'wordClause',
			'wordPair',
		],
		securityNode: ['securityStatement', 'accessName', 'privilege', 'grantObject', 'roleList'],
		administrationNode: ['administrationStatement', 'deduplicate', 'backupElement'],
		setItem: ['assignment'],
		dataType: ['typeName'],
		windowTarget: ['windowReference', 'windowSpecification'],
		preparableStatement: ['selectStatement'],
		functionExpression: ['functionCall'],
		explainableStatement: ['statement'],
	},
	nodes: {
		booleanLiteral,
		columnReference,
		integerLiteral,
		nullLiteral: {},
		numericLiteral,
		stringLiteral,
		windowReference,
		allColumns: {
			...allColumns,
			transformers: 'columnTransformer[]',
		},
		columnsMatcher: {
			qualifier: 'string[]',
			/** The regular expression of `COLUMNS('regexp')`, or null for a list. */
			pattern: 'string?',
			columns: 'expression[]',
			transformers: 'columnTransformer[]',
		},
		columnsApply: {
			/** A name, a parametric call without arguments, or a lambda. */
			function: 'expression',
			/** The prefix of the names of the columns of `APPLY(f, 'prefix')`, an expression for a string. */
			prefix: 'expression?',
		},
		columnsExcept: {
			isStrict: 'boolean',
			columns: 'expression[]',
			pattern: 'string?',
		},
		columnsReplace: {
			isStrict: 'boolean',
			replacements: 'columnReplacement[]',
		},
		columnReplacement: {
			expression: 'expression',
			name: 'string',
		},
		columnsLike: {
			pattern: 'string',
			isCaseInsensitive: 'boolean',
		},
		binaryExpression: sharedBinaryExpression,
		unaryExpression: sharedUnaryExpression,
		and: sharedAnd,
		or: sharedOr,
		not: sharedNot,
		nullTest: sharedNullTest,
		booleanTest: {
			expression: 'expression',
			value: 'boolean',
			isNegated: 'boolean',
		},
		distinctFrom: sharedDistinctFrom,
		like: {
			...sharedLike,
			isCaseInsensitive: 'boolean',
		},
		similarTo: {
			expression: 'expression',
			pattern: 'expression',
			isNegated: 'boolean',
		},
		between: sharedBetween,
		inList: {
			...sharedInList,
			isGlobal: 'boolean',
		},
		inSubquery: {
			...sharedInSubquery,
			isGlobal: 'boolean',
		},
		inExpression: {
			expression: 'expression',
			set: 'expression',
			isNegated: 'boolean',
			isGlobal: 'boolean',
		},
		subqueryComparison: {
			left: 'expression',
			operator: 'string',
			quantifier: ['any', 'all'],
			query: 'selectStatement',
		},
		arrayComparison: {
			left: 'expression',
			operator: 'string',
			quantifier: ['any', 'all'],
			array: 'expression',
			/** The ESCAPE of LIKE. */
			escape: 'expression?',
		},
		exists: sharedExists,
		scalarSubquery: sharedScalarSubquery,
		row: sharedRow,
		arrayLiteral: {
			elements: 'expression[]',
		},
		arrayElement: {
			expression: 'expression',
			index: 'expression?',
		},
		tupleElement: {
			expression: 'expression',
			/** The position from 1, negative from the end, or null for a name. */
			index: 'number?',
			name: 'string?',
		},
		subcolumn: {
			expression: 'expression',
			/** `:` for the values of one type, `^` for the sub-object, `@` for the paths of a column of the type. */
			operator: [':', '^', '@'],
			name: 'string',
		},
		tupleExpansion: {
			expression: 'expression',
			transformers: 'columnTransformer[]',
		},
		orderedKey: {
			expression: 'expression',
			direction: ['asc', 'desc'],
		},
		queryParameter: {
			name: 'string',
			type: 'typeName',
		},
		systemVariable: {
			name: 'string',
		},
		aliasedExpression: {
			expression: 'expression',
			alias: 'string',
		},
		lambda: {
			parameters: 'lambdaParameter[]',
			body: 'expression',
		},
		lambdaParameter: {
			name: 'string',
			alias: 'string?',
		},
		conditional: {
			condition: 'expression',
			result: 'expression',
			alternative: 'expression',
		},
		cast: {
			...sharedCast,
			isTry: 'boolean',
		},
		atTimeZone: {
			expression: 'expression',
			zone: 'expression?',
		},
		typedLiteral: {
			type: ['date', 'timestamp'],
			value: 'string',
		},
		interval: {
			value: 'expression',
			unit: [...intervalUnit, null],
			endUnit: [...intervalUnit, null],
		},
		extract: {
			unit: 'string',
			expression: 'expression',
		},
		trim: {
			side: ['both', 'leading', 'trailing'],
			characters: 'expression?',
			expression: 'expression',
		},
		case: sharedCase,
		whenClause: sharedWhenClause,
		functionCall: {
			...sharedFunctionCall,
			/** The parameters of a parametric function, as `0.5` of `quantile(0.5)(x)`, or null for a call with one list. */
			parameters: 'functionArgument[]?',
			filter: 'expression?',
			nullTreatment: ['respect', 'ignore', null],
		},
		settingsArgument: {
			settings: 'setting[]',
		},
		sortItem: {
			...sharedSortItem,
			/** Null when not written. ASCENDING is ASC and DESCENDING is DESC. */
			direction: ['asc', 'desc', null],
			nulls: ['first', 'last', null],
			/** The collation of `COLLATE 'name'`. */
			collation: 'string?',
			fill: 'withFill?',
		},
		withFill: {
			from: 'expression?',
			to: 'expression?',
			step: 'expression?',
			staleness: 'expression?',
		},
		windowSpecification: sharedWindowSpecification,
		windowFrame: {
			...sharedWindowFrame,
			unit: ['rows', 'range', 'groups'],
		},
		frameBound: sharedFrameBound,
		windowDefinition: sharedWindowDefinition,
		typeName: {
			name: 'string',
			arguments: 'typeArgument[]',
		},
		enumElement: {
			name: 'string',
			value: 'number',
		},
		namedTypeElement: {
			/** The name, or the path with dots. */
			name: 'string',
			type: 'typeName',
			isShared: 'boolean',
		},
		typeParameter: {
			name: 'string',
			value: 'expression',
		},
		typePathSkip: {
			path: 'string?',
			pattern: 'string?',
		},

		insertTarget,
		select: {
			...sharedSelect,
			isDistinct: 'boolean',
			/** The expressions of DISTINCT ON (...). */
			distinctOn: 'expression[]',
			top: 'top?',
			prewhere: 'expression?',
			/** True for GROUP BY ALL, which groups by every column of the select list without an aggregate. */
			isGroupByAll: 'boolean',
			/** WITH ROLLUP, WITH CUBE and WITH TOTALS after GROUP BY, in the written order. */
			groupByModifiers: { listOf: ['rollup', 'cube', 'totals'] },
			qualify: 'expression?',
			/** ORDER BY ALL, which sorts by every column of the select list. The list of `orderBy` is then empty. */
			orderByAll: 'sortAll?',
			/** True for SHUFFLE, which gives the rows in a random order. */
			isShuffled: 'boolean',
			/** INTERPOLATE after ORDER BY, with its items, or null without the clause. */
			interpolate: 'interpolateItem[]?',
			limitBy: 'limitBy?',
			/** True for WITH TIES after LIMIT or FETCH. */
			hasTies: 'boolean',
			/** LIMIT AFTER and LIMIT UNTIL of a range of rows. */
			limitRange: 'limitRange?',
			settings: 'setting[]',
			/** The operators of the pipe syntax after the query, such as `|> WHERE x`. */
			pipeSteps: 'pipeStep[]',
		},
		top: {
			count: 'expression',
			hasTies: 'boolean',
		},
		sortAll: {
			direction: ['asc', 'desc', null],
			nulls: ['first', 'last', null],
		},
		interpolateItem: {
			column: 'string',
			expression: 'expression?',
		},
		limitBy: {
			limit: 'expression',
			offset: 'expression?',
			expressions: 'expression[]',
			/** True for `LIMIT n BY ALL`, which groups by every column of the select list. */
			isByAll: 'boolean',
		},
		limitRange: {
			after: 'expression?',
			isAfterAll: 'boolean',
			until: 'expression?',
		},
		setOperation: {
			...sharedSetOperation,
			isDistinct: 'boolean',
		},
		target: sharedTarget,
		with: {
			...sharedWith,
			expressions: 'withExpression[]',
		},
		commonTableExpression: {
			...sharedCommonTableExpression,
			isMaterialized: 'boolean',
		},
		withExpression: {
			expression: 'expression',
			alias: 'string?',
		},
		alias: {
			...sharedAlias,
			columns: 'string[]',
		},
		sampleClause: {
			ratio: 'sampleRatio',
			offset: 'sampleRatio?',
		},
		sampleRatio: {
			/** The number as written, which can be a fraction or a count of rows. */
			numerator: 'string',
			denominator: 'string?',
		},
		streamClause: {
			isBounded: 'boolean',
			isUnordered: 'boolean',
			cursor: 'mapLiteral?',
			watermark: 'watermark?',
		},
		watermark: {
			column: 'expression',
			expression: 'expression',
		},
		relation: {
			...sharedRelation,
			...tableModifiers,
			uuid: 'string?',
		},
		subquerySource: {
			...sharedSubquerySource,
			...tableModifiers,
			isLateral: 'boolean',
		},
		functionSource: {
			...sharedFunctionSource,
			...tableModifiers,
		},
		nestedTables: {
			...tableModifiers,
			tables: 'fromItem',
			alias: 'alias?',
		},
		join: {
			...sharedJoin,
			/** `comma` for a comma, which ClickHouse reads as a join of the chain without a condition. */
			joinType: ['inner', 'left', 'right', 'full', 'cross', 'paste', 'comma'],
			strictness: ['any', 'all', 'asof', 'semi', 'anti', null],
			locality: ['global', 'local', null],
			/** The items of USING that are no name, such as `a AS b` and `*`. */
			usingExpressions: 'expression[]',
		},
		arrayJoin: {
			left: 'fromItem',
			isLeft: 'boolean',
			targets: 'target[]',
		},
		groupingFunction: {
			function: ['rollup', 'cube'],
			items: 'expression[]',
		},
		groupingSets: {
			sets: 'expression[]',
		},
		setting: {
			name: 'string',
			/** The value, or null for a name alone. */
			value: 'settingValue?',
		},
		settingDefault: {},
		mapLiteral: {
			entries: 'mapEntry[]',
		},
		mapEntry: {
			key: 'expression',
			value: 'mapValue',
		},
		queryOutput: {
			statement: 'outputStatement',
			outfile: 'intoOutfile?',
			/** The name of the output format, with its spelling. */
			format: 'string?',
			settings: 'setting[]',
		},
		intoOutfile: {
			file: 'string',
			hasStdout: 'boolean',
			/** `append` adds to the file and `truncate` replaces it. Null fails when the file exists. */
			mode: ['append', 'truncate', null],
			compression: 'string?',
			compressionLevel: 'number?',
		},
		pipeWhere: {
			condition: 'expression',
		},
		pipeSelect: {
			operation: ['select', 'extend', 'aggregate'],
			isDistinct: 'boolean',
			targets: 'target[]',
			groupBy: 'expression[]',
		},
		pipeDistinct: {},
		pipeSet: {
			assignments: 'assignment[]',
		},
		pipeDrop: {
			columns: 'string[]',
		},
		pipeAlias: {
			name: 'string',
		},
		pipeOrderBy: {
			orderBy: 'sortItem[]',
			orderByAll: 'sortAll?',
			interpolate: 'interpolateItem[]?',
		},
		pipeLimit: {
			limit: 'expression?',
			offset: 'expression?',
		},
		pipeTables: {
			tables: 'fromItem[]',
		},
		pipeJoin: {
			joinType: ['inner', 'left', 'right', 'full', 'cross', 'paste', 'comma'],
			strictness: ['any', 'all', 'asof', 'semi', 'anti', null],
			locality: ['global', 'local', null],
			isNatural: 'boolean',
			right: 'fromItem',
			on: 'expression?',
			using: 'string[]',
			usingExpressions: 'expression[]',
		},
		pipeArrayJoin: {
			isLeft: 'boolean',
			targets: 'target[]',
		},
		pipeSetOperation: {
			operator: ['union', 'intersect', 'except'],
			isAll: 'boolean',
			isDistinct: 'boolean',
			query: 'selectStatement',
		},
		assignmentTarget: sharedAssignmentTarget,
		assignment: sharedAssignment,
		values: sharedValues,
		insert: {
			...insertParts,
			table: 'insertTarget',
			columns: 'assignmentTarget[]',
			query: 'insertQuery?',
		},
		insertIntoFunction: {
			...insertParts,
			function: 'functionCall',
			partitionBy: 'expression?',
			columns: 'assignmentTarget[]',
			query: 'insertQuery?',
		},
		insertInfile: {
			file: 'string',
			compression: 'string?',
		},
		delete: {
			table: 'relation',
			cluster: 'string?',
			partitions: 'partition[]',
			where: 'expression',
			settings: 'setting[]',
		},
		update: {
			...sharedUpdate,
			table: 'relation',
			cluster: 'string?',
			partitions: 'partition[]',
			where: 'expression',
			settings: 'setting[]',
		},

		columnDefinition: {
			...sharedColumnDefinition,
			...columnAttributes,
		},
		columnNull: {},
		columnNotNull: {},
		columnPrimaryKey: {},
		columnDefault: sharedColumnDefault,
		columnEphemeral: {
			expression: 'expression?',
		},
		indexDefinition: {
			name: 'string',
			expression: 'expression',
			type: 'typeName?',
			granularity: 'number?',
		},
		checkConstraint: sharedCheckConstraint,
		assumeConstraint: {
			name: 'string',
			expression: 'expression',
		},
		projectionDefinition: {
			name: 'string',
			/** The query of the projection, or null for an index. */
			query: 'projectionQuery?',
			index: 'expression[]',
			indexType: 'typeName?',
			settings: 'setting[]',
		},
		projectionQuery: {
			with: 'expression[]',
			targets: 'target[]',
			where: 'expression?',
			groupBy: 'expression[]',
			orderBy: 'expression[]',
		},
		codecDeclaration: {
			column: 'qualifiedName',
			codecs: 'expression[]',
		},
		primaryKeyDeclaration: {
			expression: 'expression',
		},
		foreignKeyDeclaration: {
			columns: 'expression',
			table: 'qualifiedName',
			referencedColumns: 'expression',
			onDelete: referentialAction,
			onUpdate: referentialAction,
		},
		engine: {
			name: 'string',
			arguments: 'expression[]?',
		},
		storage: {
			engine: 'engine?',
			partitionBy: 'expression?',
			primaryKey: 'expression?',
			orderBy: 'storageOrderBy?',
			sampleBy: 'expression?',
			uniqueKey: 'expression?',
			ttl: 'ttlElement[]',
			settings: 'setting[]',
			/** The inner tables of a TimeSeries table. */
			targets: 'viewTarget[]',
		},
		storageOrderBy: {
			expression: 'expression',
			direction: ['asc', 'desc', null],
		},
		viewTarget: {
			...tableElements,
			target: ['data', 'tags', 'metrics', 'samples', 'recentSamples', 'timeRanges', 'metricFamilies'],
			/** The table of `TO name` or of `name`, or null for an inner table. */
			table: 'qualifiedName?',
			isInner: 'boolean',
			uuid: 'string?',
			/** The storage of an inner table: its engine and the clauses after it. */
			storage: 'storage?',
		},
		ttlElement: {
			expression: 'expression',
			/** Null when not written, which deletes the rows. */
			action: ['delete', 'recompress', 'toDisk', 'toVolume', 'groupBy', null],
			codecs: 'expression[]',
			/** The disk or the volume. */
			destination: 'string?',
			hasIfExists: 'boolean',
			groupBy: 'expression[]',
			assignments: 'assignment[]',
			where: 'expression?',
		},
		partition: {
			value: 'expression?',
			/** The id of `ID 'id'`, a string or a query parameter. */
			id: 'expression?',
			isAll: 'boolean',
		},
		alterTable: {
			name: 'qualifiedName',
			isTemporary: 'boolean',
			cluster: 'string?',
			actions: 'alterAction[]',
			settings: 'setting[]',
		},
		alterDatabase: {
			name: 'string',
			cluster: 'string?',
			actions: 'alterAction[]',
		},
		columnPosition: {
			/** The column before the new place, or null for FIRST. */
			after: 'string?',
		},
		addElement: {
			element: 'addedElement',
			hasIfNotExists: 'boolean',
			position: 'columnPosition?',
		},
		statisticsDefinition: {
			columns: 'string[]',
			types: 'expression[]',
		},
		modifyElement: {
			element: 'modifiedElement',
			hasIfExists: 'boolean',
			position: 'columnPosition?',
		},
		addEnumValues: {
			column: 'string',
			hasIfExists: 'boolean',
			values: 'expression[]',
		},
		removeColumnProperty: {
			column: 'string',
			hasIfExists: 'boolean',
			/** The word of the property, in upper case. */
			property: 'string',
		},
		columnSettingChange: {
			column: 'string',
			hasIfExists: 'boolean',
			settings: 'setting[]',
			/** The names of RESET SETTING. */
			resets: 'string[]',
		},
		alterColumnType: {
			...columnAttributes,
			/** The `COLLATE` clause. */
			collation: 'qualifiedName?',
			default: 'columnDefault?',
			notNull: 'columnNotNull?',
			/** A written `NULL`. It is null for a column without the word, which can hold nulls too. */
			explicitNull: 'columnNull?',
			primaryKey: 'columnPrimaryKey?',
			column: 'string',
			hasIfExists: 'boolean',
			type: 'typeName',
		},
		renameColumn: {
			column: 'string',
			newName: 'string',
			hasIfExists: 'boolean',
		},
		commentColumn: {
			column: 'string',
			hasIfExists: 'boolean',
			comment: 'string',
		},
		alterElement: {
			action: ['drop', 'clear', 'materialize'],
			objectType: ['column', 'index', 'projection', 'constraint', 'statistics'],
			names: 'string[]',
			hasIfExists: 'boolean',
			partitions: 'partition[]',
		},
		modifyTableExpression: {
			property: ['orderBy', 'sampleBy'],
			expression: 'expression',
		},
		modifyTtl: {
			ttl: 'ttlElement[]',
		},
		removeTableProperty: {
			property: ['sampleBy', 'ttl'],
		},
		partsOperation: {
			operation: ['materializeTtl', 'applyDeletedMask', 'applyPatches', 'rewriteParts'],
			partitions: 'partition[]',
		},
		tableSettingChange: {
			settings: 'setting[]',
			resets: 'string[]',
		},
		modifyComment: {
			comment: 'string',
		},
		modifyQuery: {
			query: 'selectStatement',
		},
		modifySqlSecurity: {
			security: 'sqlSecurity',
		},
		modifyRefresh: {
			refresh: 'refreshClause',
		},
		deleteMutation: {
			partitions: 'partition[]',
			where: 'expression',
		},
		updateMutation: {
			assignments: 'assignment[]',
			partitions: 'partition[]',
			where: 'expression',
		},
		partitionCommand: {
			action: ['drop', 'forget', 'attach', 'detach', 'replace', 'fetch', 'move'],
			isPart: 'boolean',
			isDetached: 'boolean',
			partition: 'partition',
			fromTable: 'qualifiedName?',
			fromPath: 'string?',
			destination: 'moveDestination?',
		},
		moveDestination: {
			destinationType: ['disk', 'volume', 'table', 'shard'],
			name: 'string?',
			table: 'qualifiedName?',
		},
		freeze: {
			isUnfreeze: 'boolean',
			partition: 'partition?',
			name: 'string?',
		},
		executeCommand: {
			name: 'string',
			arguments: 'expression[]',
		},

		objectName,
		createTable: {
			...sharedCreateTable,
			...tableElements,
			...tableParts,
			/** The constraints that are items of the table. The constraints of a column are fields of the column. */
			constraints: 'tableConstraint[]',
			/** The table of `AS other_table`, whose structure the table copies. */
			likeTable: 'qualifiedName?',
			/** The table function of `AS f(...)`, which gives the structure and the data. */
			function: 'functionCall?',
			/** True for `CLONE AS other_table`, which also copies the data. */
			isClone: 'boolean',
			/** The path of `ATTACH TABLE name FROM 'path'`, the data of the table on the disk. */
			path: 'string?',
		},
		createTableAs: {
			...sharedCreateTableAs,
			...tableElements,
			...tableParts,
			isEmpty: 'boolean',
		},
		sqlSecurity: {
			/** The user, or null for CURRENT_USER, or no DEFINER. */
			definer: 'string?',
			isDefinerCurrentUser: 'boolean',
			security: ['definer', 'invoker', 'none', null],
		},
		refreshClause: {
			schedule: ['every', 'after'],
			interval: 'refreshInterval[]',
			offset: 'refreshInterval[]',
			randomize: 'refreshInterval[]',
			dependsOn: 'qualifiedName[]',
			settings: 'setting[]',
			isAppend: 'boolean',
			isIncremental: 'boolean',
		},
		refreshInterval: {
			count: 'number',
			unit: 'string',
		},
		createView: {
			...sharedCreateView,
			...createParts,
			isMaterialized: 'boolean',
			isTemporary: 'boolean',
			hasIfNotExists: 'boolean',
			refresh: 'refreshClause?',
			/** The table of `TO name`, which receives the rows of a materialized view. */
			to: 'qualifiedName?',
			/** The UUID of `TO INNER UUID 'uuid'`, the inner table of a materialized view. */
			innerUuid: 'string?',
			elements: 'tableElement[]',
			storage: 'storage?',
			/** POPULATE fills the view with the rows of the table at the start, and EMPTY with none. */
			population: ['populate', 'empty', null],
			sqlSecurity: 'sqlSecurity?',
			comment: 'string?',
		},
		createDatabase: {
			...createParts,
			name: 'string',
			hasIfNotExists: 'boolean',
			engine: 'engine?',
			settings: 'setting[]',
			comment: 'string?',
		},
		createDictionary: {
			...createParts,
			name: 'qualifiedName',
			hasIfNotExists: 'boolean',
			attributes: 'dictionaryAttribute[]',
			primaryKey: 'expression[]',
			/** The source of the data, such as `CLICKHOUSE(TABLE 't')`, `HTTP(URL '...')` or `MYSQL(...)`. */
			source: 'keyValueFunction?',
			layout: 'keyValueFunction?',
			lifetime: 'dictionaryLifetime?',
			range: 'dictionaryRange?',
			settings: 'setting[]',
			comment: 'string?',
		},
		dictionaryAttribute: {
			name: 'string',
			type: 'typeName',
			default: 'expression?',
			expression: 'expression?',
			isHierarchical: 'boolean',
			isBidirectional: 'boolean',
			isInjective: 'boolean',
			isObjectId: 'boolean',
		},
		keyValueFunction: {
			name: 'string',
			pairs: 'keyValuePair[]?',
		},
		keyValuePair: {
			key: 'string',
			value: 'keyValue',
		},
		keyValueList: {
			pairs: 'keyValuePair[]',
		},
		dictionaryLifetime: {
			min: 'number?',
			max: 'number',
		},
		dictionaryRange: {
			min: 'string',
			max: 'string',
		},
		createSqlFunction: {
			mode: createMode,
			name: 'string',
			hasIfNotExists: 'boolean',
			cluster: 'string?',
			/** The lambda, or another expression that the server rejects when it runs the statement. */
			body: 'functionBody',
		},
		createWasmFunction: {
			mode: createMode,
			name: 'string',
			hasIfNotExists: 'boolean',
			cluster: 'string?',
			module: 'string?',
			/** The function of the module, after `::`. */
			sourceFunction: 'string?',
			/** The arguments of `ARGUMENTS (name Type, ...)`, each a named element. */
			arguments: 'typeArgument[]',
			returns: 'typeName?',
			abi: 'string?',
			hash: 'string?',
			settings: 'setting[]',
			isDeterministic: 'boolean?',
		},
		createIndex: {
			...sharedCreateIndex,
			isHypothetical: 'boolean',
			hasIfNotExists: 'boolean',
			name: 'string',
			type: 'typeName?',
			granularity: 'number?',
		},
		indexElement: sharedIndexElement,
		createProjection: {
			hasIfNotExists: 'boolean',
			name: 'string',
			table: 'qualifiedName',
			query: 'projectionQuery',
			settings: 'setting[]',
		},
		dropIndex: {
			objectType: ['index', 'projection'],
			isHypothetical: 'boolean',
			hasIfExists: 'boolean',
			name: 'string',
			table: 'qualifiedName',
		},
		drop: {
			...sharedDrop,
			objectType: dropObjectType,
			objects: 'objectName[]',
			isTemporary: 'boolean',
			/** IF EMPTY drops only an empty object. */
			hasIfEmpty: 'boolean',
			cluster: 'string?',
			/** SYNC and NO DELAY wait until the data is gone. */
			isSync: 'boolean',
		},
		detach: {
			objectType: ['table', 'database', 'view', 'dictionary'],
			objects: 'objectName[]',
			isTemporary: 'boolean',
			hasIfExists: 'boolean',
			hasIfEmpty: 'boolean',
			cluster: 'string?',
			isPermanent: 'boolean',
			isSync: 'boolean',
		},
		truncate: {
			/** `allTables` for TRUNCATE ALL TABLES, whose name is the database. */
			objectType: ['table', 'view', 'dictionary', 'database', 'allTables'],
			name: 'qualifiedName',
			isTemporary: 'boolean',
			hasIfExists: 'boolean',
			like: 'namePattern?',
			cluster: 'string?',
			isSync: 'boolean',
		},
		namePattern: {
			pattern: 'string',
			isNegated: 'boolean',
			isCaseInsensitive: 'boolean',
		},
		undrop: {
			name: 'qualifiedName',
			uuid: 'string?',
			cluster: 'string?',
		},
		renameObjects: {
			objectType: ['table', 'dictionary', 'database'],
			hasIfExists: 'boolean',
			pairs: 'renamePair[]',
			cluster: 'string?',
		},
		renamePair: {
			from: 'qualifiedName',
			to: 'qualifiedName',
		},
		exchange: {
			objectType: ['table', 'dictionary'],
			left: 'qualifiedName',
			right: 'qualifiedName',
			cluster: 'string?',
		},
		createNamedObject: {
			mode: createMode,
			objectType: namedObjectType,
			name: 'string',
			hasIfNotExists: 'boolean',
			cluster: 'string?',
			clauses: 'wordClause[]',
		},
		alterNamedObject: {
			objectType: namedObjectType,
			name: 'string',
			hasIfExists: 'boolean',
			cluster: 'string?',
			clauses: 'wordClause[]',
		},
		dropNamedObject: {
			objectType: namedObjectType,
			name: 'string',
			hasIfExists: 'boolean',
			cluster: 'string?',
		},
		wordClause: {
			name: 'string',
			values: 'wordClauseValue[]',
			statement: 'statement?',
		},
		wordPair: {
			key: 'string',
			value: 'wordValue',
		},

		accessName: {
			name: { anyOf: ['string', 'queryParameter'] },
			/** The host of `name@host`, or null. */
			host: 'string?',
		},
		createAccess: {
			...accessParts,
			mode: createMode,
			hasIfNotExists: 'boolean',
			clauses: 'wordClause[]',
		},
		alterAccess: {
			...accessParts,
			hasIfExists: 'boolean',
			clauses: 'wordClause[]',
		},
		dropAccess: {
			...accessParts,
			hasIfExists: 'boolean',
			/** The storage of the objects, such as `local_directory`. */
			storage: 'string?',
		},
		moveAccess: {
			...accessParts,
			storage: 'string',
		},
		privilege: {
			/** The words of the privilege in upper case, with one space between them. ALL PRIVILEGES is ALL. */
			name: 'string',
			columns: 'string[]',
			/** The objects of ON: `db.t`, `db.*`, `*.*`, `*` or a name with `*`. Null for a role. */
			on: 'grantObject?',
		},
		grantObject: {
			/** The parts, with the object last. A part `*` stands for every object, and a part can end with `*`. */
			name: 'qualifiedName',
			/** The kind of the object for a privilege on another object than a table, such as `URL` or `NAMED COLLECTION`. */
			objectType: 'string?',
			/** The regular expression of the sources of a privilege on a source, such as `S3('bucket/.*')`. */
			pattern: 'string?',
		},
		grant: {
			cluster: 'string?',
			privileges: 'privilege[]',
			/** The roles of GRANT role TO user. */
			roles: 'accessName[]',
			/** True for GRANT CURRENT GRANTS, which gives the privileges of the current user. */
			isCurrentGrants: 'boolean',
			/** The users and roles after TO, also `ALL EXCEPT ...`. */
			grantees: 'roleList?',
			withGrantOption: 'boolean',
			withAdminOption: 'boolean',
			withReplaceOption: 'boolean',
		},
		revoke: {
			cluster: 'string?',
			privileges: 'privilege[]',
			roles: 'accessName[]',
			/** The users and roles after FROM, also `ALL EXCEPT ...`. */
			grantees: 'roleList?',
			isGrantOption: 'boolean',
			isAdminOption: 'boolean',
		},
		roleList: {
			names: 'accessName[]',
			isAll: 'boolean',
			isNone: 'boolean',
			except: 'accessName[]',
		},
		setRole: {
			roles: 'roleList?',
			isDefault: 'boolean',
		},
		setDefaultRole: {
			cluster: 'string?',
			roles: 'roleList',
			users: 'accessName[]',
		},
		checkGrant: {
			privileges: 'privilege[]',
		},
		executeAs: {
			user: 'accessName',
			statement: 'statement?',
		},

		explain: {
			...sharedExplain,
			explainType: ['ast', 'syntax', 'queryTree', 'pipeline', 'plan', 'estimate', 'analyze', 'whatIf'],
			settings: 'setting[]',
		},
		explainTransaction: {},
		describe: {
			isTemporary: 'boolean',
			table: 'fromItem?',
			query: 'selectStatement?',
			settings: 'setting[]',
		},
		existsObject: {
			objectType: ['table', 'database', 'dictionary', 'view'],
			isTemporary: 'boolean',
			name: 'qualifiedName',
		},
		checkTable: {
			/** Null for CHECK ALL TABLES. */
			name: 'qualifiedName?',
			partition: 'partition?',
			part: 'string?',
		},
		optimize: {
			name: 'qualifiedName',
			cluster: 'string?',
			partition: 'partition?',
			isFinal: 'boolean',
			isForce: 'boolean',
			deduplicate: 'deduplicate?',
			isCleanup: 'boolean',
			/** The parts of DRY RUN [PARTS 'a', ...], or null without DRY RUN. */
			dryRunParts: 'string[]?',
		},
		deduplicate: {
			columns: 'expression[]',
		},
		kill: {
			target: ['query', 'mutation', 'transaction'],
			cluster: 'string?',
			where: 'expression',
			/** TEST lists what KILL would stop and stops nothing. Null is ASYNC. */
			mode: ['sync', 'async', 'test', null],
		},
		show: {
			form: 'string',
			isFull: 'boolean',
			isExtended: 'boolean',
			isTemporary: 'boolean',
			/** The object of SHOW CREATE, of the columns and indexes of a table, of a cluster and of a setting. */
			target: 'qualifiedName?',
			/** The database of FROM or IN. */
			from: 'string?',
			like: 'namePattern?',
			where: 'expression?',
			limit: 'expression?',
			clauses: 'wordClause[]',
		},
		system: {
			command: 'string',
			cluster: 'string?',
			clauses: 'wordClause[]',
		},
		backup: {
			operation: ['backup', 'restore'],
			elements: 'backupElement[]',
			cluster: 'string?',
			/** The place of the backup, such as `Disk('backups', '1.zip')` or `S3(...)`. */
			destination: 'functionCall?',
			isAsync: 'boolean',
		},
		backupElement: {
			objectType: ['table', 'temporaryTable', 'view', 'dictionary', 'database', 'all'],
			name: 'qualifiedName?',
			alias: 'qualifiedName?',
			clauses: 'wordClause[]',
		},

		setSettings: {
			settings: 'setting[]',
		},
		setTimeZone: {
			zone: 'string',
		},
		use: {
			database: 'string',
		},
		beginTransaction: {},
		commitTransaction: {},
		rollbackTransaction: {},
		setTransactionSnapshot: {
			snapshot: 'string',
		},

		parallel: {
			statements: 'statement[]',
		},
	},
});

export const childFields = /* @__PURE__ */ childFieldsOf(schema);

type Schema = typeof schema;
export type NodeKind = keyof Schema['nodes'];

/** The kinds of a group. */
export type KindsOf<Group extends keyof Schema['groups']> = Schema['groups'][Group][number];

/** The fields of a node kind. An interface in `types/` extends it, so that the compiler prints a short name for the node. */
export type NodeOf<Kind extends NodeKind, Types extends NodeTypesOf<Schema> = ClickhouseNodes> = NodeFrom<
	Kind,
	Schema['nodes'][Kind],
	Types
>;

/** The fields of a set that several nodes have. */
export type FieldsOf<Fields> = FieldsFrom<Fields, ClickhouseNodes>;
