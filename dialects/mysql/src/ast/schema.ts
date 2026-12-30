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
import { childFieldsOf, defineNodes, type NodeFrom, type NodeTypesOf } from '../../../../shared/ast/node-schema.ts';
import {
	insertTarget,
	sharedAlias,
	sharedAssignment,
	sharedAssignmentTarget,
	sharedCommonTableExpression,
	sharedIndexElement,
	sharedInsert,
	sharedJoin,
	sharedRelation,
	sharedSelect,
	sharedSelectTail,
	sharedSetOperation,
	sharedSortAndLimit,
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
	sharedColumnForeignKey,
	sharedColumnGenerated,
	sharedCreateIndex,
	sharedCreateTable,
	sharedCreateTableAs,
	sharedCreateTrigger,
	sharedCreateView,
} from '../../../../shared/ast/tables.ts';
import {
	objectName,
	releaseSavepoint,
	rollbackToSavepoint,
	savepoint,
	sharedDrop,
	sharedExplain,
} from '../../../../shared/ast/utility.ts';
import type { MysqlNodes } from './types/nodes.ts';

export const intervalUnit = [
	'microsecond',
	'second',
	'minute',
	'hour',
	'day',
	'week',
	'month',
	'quarter',
	'year',
	'secondMicrosecond',
	'minuteMicrosecond',
	'minuteSecond',
	'hourMicrosecond',
	'hourSecond',
	'hourMinute',
	'dayMicrosecond',
	'daySecond',
	'dayMinute',
	'dayHour',
	'yearMonth',
] as const;
export const selectModifier = [
	'highPriority',
	'straightJoin',
	'sqlSmallResult',
	'sqlBigResult',
	'sqlBufferResult',
	'sqlNoCache',
	'sqlCalcFoundRows',
] as const;
export const writeModifier = ['lowPriority', 'delayed', 'highPriority', 'quick', 'ignore'] as const;
export const dropObjectType = [
	'table',
	'view',
	'database',
	'tablespace',
	'undoTablespace',
	'logfileGroup',
	'resourceGroup',
	'server',
	'procedure',
	'function',
	'trigger',
	'event',
	'library',
	'maskingPolicy',
] as const;
export const eventStatus = ['enable', 'disable', 'disableOnReplica'] as const;
export const showObject = [
	'status',
	'variables',
	'tables',
	'tableStatus',
	'openTables',
	'databases',
	'characterSet',
	'collation',
	'events',
	'triggers',
	'functionStatus',
	'procedureStatus',
	'libraryStatus',
	'plugins',
	'privileges',
	'processlist',
	'engines',
	'profiles',
	'columns',
	'indexes',
	'binaryLogs',
	'binaryLogStatus',
	'masterStatus',
	'replicaStatus',
	'replicas',
	'functionCode',
	'procedureCode',
] as const;

/** The fields of `QueryTail`. */
const queryTail = {
	into: 'selectInto?',
	locking: 'lockingClause[]',
} as const;

/** The fields of `IndexProperties`. */
const indexProperties = {
	method: ['btree', 'hash', 'rtree', null],
	/** KEY_BLOCK_SIZE, COMMENT, ENGINE_ATTRIBUTE and SECONDARY_ENGINE_ATTRIBUTE, in the written order. */
	options: 'definitionOption[]',
	/** The parser of `WITH PARSER name`, or null. */
	parser: 'string?',
	/** False for INVISIBLE. */
	isVisible: 'boolean',
} as const;

/** The fields of `TableProperties`. */
const tableProperties = {
	/** True for `CREATE TEMPORARY TABLE`. */
	isTemporary: 'boolean',
	/** True for `CREATE EXTERNAL TABLE` of 9.x, which needs an ENGINE option. */
	isExternal: 'boolean',
	/**
	 * The storage engine of `ENGINE = name` or `ENGINE = 'name'`. MySQL accepts a repeated table option. The last one
	 * counts.
	 */
	engine: 'string?',
	/** The default character set of the columns. */
	characterSet: 'string?',
	/** The default collation of the columns. */
	collation: 'string?',
	comment: 'stringLiteral?',
	/** The first value of the AUTO_INCREMENT column. */
	autoIncrement: 'numberValue?',
	/** The other table options, in the written order. */
	options: 'definitionOption[]',
} as const;

/** The fields of `PartitionLogging`. */
const partitionLogging = {
	/** True for LOCAL and NO_WRITE_TO_BINLOG, which keep the operation out of the binary log. */
	isLocal: 'boolean',
} as const;

/** The fields of `ViewProperties`. */
const viewProperties = {
	/** Null when not written. */
	algorithm: ['undefined', 'merge', 'temptable', null],
	definer: 'accountName?',
	/** Null when not written. */
	security: ['definer', 'invoker', null],
	/** True for MATERIALIZED of 9.x. */
	isMaterialized: 'boolean',
	/** True for `JSON [RELATIONAL] DUALITY VIEW` of 9.x. RELATIONAL adds nothing. */
	isJsonDuality: 'boolean',
	/** The option of `WITH [CASCADED | LOCAL] CHECK OPTION`, or null. CASCADED is the default. */
	checkOption: ['cascaded', 'local', null],
} as const;

/** The fields of `ResourceGroupProperties`. */
const resourceGroupProperties = {
	name: 'string',
	cpus: 'cpuRange[]',
	threadPriority: 'number?',
	/** True for ENABLE, false for DISABLE, null when not written. */
	isEnabled: 'boolean?',
} as const;

/** The fields of `RoutineCharacteristics`. */
const routineCharacteristics = {
	comment: 'stringLiteral?',
	/** `LANGUAGE {SQL | name}`, such as JAVASCRIPT. The name keeps the spelling of the source. */
	language: 'string?',
	/** `DETERMINISTIC` is true and `NOT DETERMINISTIC` is false. */
	isDeterministic: 'boolean?',
	/** `CONTAINS SQL`, `NO SQL`, `READS SQL DATA` and `MODIFIES SQL DATA`. */
	dataAccess: ['containsSql', 'noSql', 'readsSqlData', 'modifiesSqlData', null],
	/** `SQL SECURITY {DEFINER | INVOKER}`. */
	security: ['definer', 'invoker', null],
	/** `USING (libraries)` of a JavaScript routine of 9.x. */
	libraries: 'libraryReference[]',
} as const;

/** The fields of `RevokeProperties`. */
const revokeProperties = {
	hasIfExists: 'boolean',
	accounts: 'accountName[]',
	/** True for `IGNORE UNKNOWN USER`. */
	isIgnoringUnknownUser: 'boolean',
} as const;

/** The fields of `ExplainOptions`. */
const explainOptions = {
	/** The format of `FORMAT = name` in the spelling of the source, or null. */
	format: 'string?',
	/** The database of `FOR {SCHEMA | DATABASE} name` of 9.x, or null. */
	schema: 'string?',
} as const;

/** The fields of `TransactionCompletion`. */
const transactionCompletion = {
	/** `AND CHAIN` is true and `AND NO CHAIN` is false. */
	isChained: 'boolean?',
	/** `RELEASE` is true and `NO RELEASE` is false. */
	hasRelease: 'boolean?',
} as const;

/** The nodes of the MySQL AST. The schema is the only source of their shapes: the types in `types/` and the checks of the tests read it. */
export const schema = defineNodes({
	groups: {
		expression: [
			'integerLiteral',
			'numericLiteral',
			'stringLiteral',
			'hexadecimalLiteral',
			'bitValueLiteral',
			'booleanLiteral',
			'nullLiteral',
			'temporalLiteral',
			'odbcEscape',
			'columnReference',
			'allColumns',
			'parameter',
			'userVariable',
			'systemVariable',
			'localVariable',
			'variableAssignment',
			'default',
			'binaryExpression',
			'unaryExpression',
			'and',
			'or',
			'not',
			'nullTest',
			'booleanTest',
			'like',
			'regexpMatch',
			'soundsLike',
			'memberOf',
			'between',
			'inList',
			'inSubquery',
			'subqueryComparison',
			'exists',
			'scalarSubquery',
			'row',
			'case',
			'cast',
			'collate',
			'convertUsing',
			'functionCall',
			'interval',
			'extract',
			'timestampAdd',
			'timestampDiff',
			'getFormat',
			'trim',
			'jsonValue',
			'fullTextMatch',
			'jsonDualityObject',
		],
		selectStatement: ['select', 'values', 'setOperation', 'parenthesizedQuery'],
		functionArgument: ['expression', 'aliasedArgument', 'typedArgument'],
		textValue: ['stringLiteral', 'hexadecimalLiteral', 'bitValueLiteral'],
		variableTarget: ['userVariable', 'localVariable'],
		selectInto: ['intoOutfile', 'intoDumpfile', 'intoVariables'],
		groupingElement: ['expression', 'rollup', 'cube', 'groupingSets', 'emptyGroupingSet'],
		jsonTableColumn: ['ordinalityColumn', 'jsonTableValueColumn', 'jsonTableExistsColumn', 'jsonTableNestedColumns'],
		fromItem: ['relation', 'subquerySource', 'jsonTable', 'join'],
		preparableStatement: ['selectStatement'],
		optionValue: [
			'stringLiteral',
			'integerLiteral',
			'numericLiteral',
			'hexadecimalLiteral',
			'bitValueLiteral',
			'nullLiteral',
			'default',
			'optionWord',
			'optionTables',
			'fileFormat',
			'fileList',
		],
		sridValue: ['integerLiteral', 'numericLiteral', 'hexadecimalLiteral'],
		columnClause: [
			'columnNotNull',
			'columnNull',
			'columnPrimaryKey',
			'columnUnique',
			'columnCheck',
			'columnDefault',
			'columnGenerated',
			'columnForeignKey',
		],
		tableConstraint: [
			'indexConstraint',
			'primaryKeyConstraint',
			'uniqueConstraint',
			'foreignKeyConstraint',
			'checkConstraint',
		],
		partitionValue: ['expression', 'maxValue'],
		numberValue: ['integerLiteral', 'numericLiteral'],
		alterTableAction: [
			'addColumn',
			'addColumns',
			'addConstraint',
			'dropConstraint',
			'alterConstraint',
			'alterColumnAttribute',
			'alterIndex',
			'changeColumn',
			'modifyColumn',
			'convertCharacterSet',
			'alterKeys',
			'dropColumn',
			'forceRebuild',
			'renameColumn',
			'renameIndex',
			'renameTable',
			'validation',
			'definitionOption',
			'alterOrderBy',
			'partitionBy',
			'removePartitioning',
			'addPartition',
			'dropPartition',
			'tablespaceAction',
			'partitionMaintenance',
			'coalescePartition',
			'reorganizePartition',
			'exchangePartition',
			'secondaryEngineAction',
		],
		tableStatement: ['createTable', 'createTableAs', 'createTableLike', 'alterTable', 'createIndex'],
		serverOptionValue: ['stringLiteral', 'integerLiteral', 'numericLiteral'],
		definitionStatement: [
			'createDatabase',
			'alterDatabase',
			'createView',
			'alterView',
			'drop',
			'dropIndex',
			'renameTables',
			'truncate',
			'createTablespace',
			'alterTablespace',
			'logfileGroup',
			'createServer',
			'alterServer',
			'createSpatialReferenceSystem',
			'dropSpatialReferenceSystem',
			'createResourceGroup',
			'alterResourceGroup',
		],
		programText: ['stringLiteral', 'hexadecimalLiteral', 'bitValueLiteral'],
		programStatement: [
			'statement',
			'block',
			'ifStatement',
			'caseStatement',
			'loopStatement',
			'whileStatement',
			'repeatStatement',
			'labelJump',
			'return',
			'cursorStatement',
			'fetchCursor',
		],
		statement: [
			'selectStatement',
			'insert',
			'update',
			'delete',
			'tableStatement',
			'definitionStatement',
			'programDefinitionStatement',
			'securityStatement',
			'sessionStatement',
			'administrationStatement',
		],
		programDefinitionStatement: [
			'createProcedure',
			'createStoredFunction',
			'createLoadableFunction',
			'createTrigger',
			'createEvent',
			'alterEvent',
			'createLibrary',
			'alterLibrary',
			'alterRoutine',
			'signal',
			'resignal',
			'getDiagnostics',
		],
		securityStatement: [
			'createUser',
			'alterUser',
			'alterUserDefaultRole',
			'dropAccount',
			'createRole',
			'renameUser',
			'grantPrivileges',
			'grantRoles',
			'grantProxy',
			'revokePrivileges',
			'revokeRoles',
			'revokeProxy',
			'createMaskingPolicy',
			'setRole',
			'setDefaultRole',
			'setResourceGroup',
		],
		sessionStatement: [
			'beginTransaction',
			'commitTransaction',
			'rollbackTransaction',
			'savepoint',
			'releaseSavepoint',
			'rollbackToSavepoint',
			'lockTables',
			'lockInstance',
			'unlock',
			'xa',
			'prepare',
			'execute',
			'deallocate',
			'setVariables',
			'setTransaction',
			'setPassword',
			'call',
			'doExpressions',
			'handlerOpen',
			'handlerRead',
			'handlerClose',
			'loadData',
			'importTable',
			'use',
			'help',
			'binlog',
			'cloneLocal',
			'cloneInstance',
		],
		administrationStatement: [
			'show',
			'showCreate',
			'showLogEvents',
			'showEngine',
			'showDiagnostics',
			'showGrants',
			'showProfile',
			'explain',
			'explainConnection',
			'describe',
			'changeReplication',
			'startReplica',
			'stopReplica',
			'groupReplication',
			'purgeBinaryLogs',
			'resetReplication',
			'resetPersist',
			'kill',
			'flush',
			'flushTables',
			'cacheIndex',
			'loadIndex',
			'serverCommand',
			'maintenance',
			'install',
			'uninstall',
			'alterInstance',
		],
		routineBody: ['programStatement', 'programText'],
		eventSchedule: ['eventAt', 'eventEvery'],
		handlerCondition: ['errorCondition', 'sqlStateCondition', 'namedCondition', 'conditionClass'],
		declaredCondition: ['errorCondition', 'sqlStateCondition'],
		declaration: ['declareVariables', 'declareCondition', 'declareCursor', 'declareHandler'],
		signalCondition: ['sqlStateCondition', 'namedCondition'],
		factorAction: ['factorChange', 'factorRegistration'],
		replicationItem: ['integerLiteral', 'stringLiteral', 'objectName', 'databasePair'],
		replicationOptionValue: [
			'stringLiteral',
			'integerLiteral',
			'numericLiteral',
			'nullLiteral',
			'optionWord',
			'accountName',
			'replicationList',
		],
		formatIdValue: ['integerLiteral', 'hexadecimalLiteral'],
		preparedText: ['stringLiteral', 'userVariable', 'parameter'],
		setValue: ['expression', 'default'],
		settableVariable: ['settingVariable', 'userVariable', 'localVariable', 'columnReference'],
		setAssignment: ['variableSetting', 'setNames', 'setCharacterSet'],
		loadSource: ['stringLiteral', 'expression'],
		loadTarget: ['columnReference', 'userVariable'],
		explainableStatement: ['selectStatement', 'insert', 'update', 'delete'],
		setItem: ['assignment'],
		dataType: ['typeName'],
		windowTarget: ['windowReference', 'windowSpecification'],
	},
	nodes: {
		allColumns,
		booleanLiteral,
		columnReference,
		integerLiteral,
		nullLiteral: {},
		numericLiteral,
		parameter,
		windowReference,
		stringLiteral: {
			...stringLiteral,
			/** The character set of the introducer, such as `utf8mb4` of `_utf8mb4'x'`, and `utf8mb3` for `N'x'`. Null without one. */
			characterSet: 'string?',
		},
		hexadecimalLiteral: {
			/** The digits in lower case, with a leading 0 for an odd number of digits, as `0xaaa` is `0x0aaa`. */
			value: 'string',
			characterSet: 'string?',
		},
		bitValueLiteral: {
			/** The digits as written. */
			value: 'string',
			characterSet: 'string?',
		},
		temporalLiteral: {
			type: ['date', 'time', 'timestamp'],
			value: 'string',
		},
		odbcEscape: {
			/** The name after the brace, in the spelling of the source, such as `d`, `t` or `ts`. */
			type: 'string',
			expression: 'expression',
		},
		userVariable: {
			name: 'string',
		},
		systemVariable: {
			/** Null without a scope: the session value, or the global value for a variable without a session value. */
			scope: ['global', 'session', null],
			/** The name, with the name of its component first when it has one. */
			name: 'string[]',
		},
		localVariable: {
			name: 'string',
		},
		variableAssignment: {
			variable: 'userVariable',
			value: 'expression',
		},
		default: {},
		binaryExpression: sharedBinaryExpression,
		unaryExpression: sharedUnaryExpression,
		and: sharedAnd,
		or: sharedOr,
		not: sharedNot,
		nullTest: sharedNullTest,
		booleanTest: {
			expression: 'expression',
			value: ['true', 'false', 'unknown'],
			isNegated: 'boolean',
		},
		like: sharedLike,
		regexpMatch: {
			expression: 'expression',
			pattern: 'expression',
			isNegated: 'boolean',
		},
		soundsLike: {
			left: 'expression',
			right: 'expression',
		},
		memberOf: {
			value: 'expression',
			array: 'expression',
		},
		between: sharedBetween,
		inList: sharedInList,
		inSubquery: sharedInSubquery,
		subqueryComparison: {
			expression: 'expression',
			operator: 'string[]',
			quantifier: ['any', 'all'],
			query: 'selectStatement',
		},
		exists: sharedExists,
		scalarSubquery: sharedScalarSubquery,
		row: sharedRow,
		case: sharedCase,
		whenClause: sharedWhenClause,
		cast: {
			...sharedCast,
			/** The time zone of `CAST(x AT TIME ZONE [INTERVAL] 'zone' AS DATETIME)`, or null. */
			timeZone: 'string?',
		},
		collate: sharedCollate,
		convertUsing: {
			expression: 'expression',
			characterSet: 'string',
		},
		functionCall: {
			...sharedFunctionCall,
			/** The `ORDER BY` inside the argument list. */
			orderBy: 'sortItem[]',
			/** The SEPARATOR of GROUP_CONCAT, or null. */
			separator: 'stringLiteral?',
			/** The character set of `CHAR(... USING charset)`, or null. */
			characterSet: 'string?',
			/** `RESPECT NULLS` or `IGNORE NULLS` of a window function, or null. */
			nullTreatment: ['respect', 'ignore', null],
			/** True for `ABSENT ON NULL` of JSON_ARRAYAGG in a JSON duality view. `NULL ON NULL` is the default. */
			isAbsentOnNull: 'boolean',
			/** True for `NTH_VALUE(...) FROM LAST`. `FROM FIRST` is the default. */
			isFromLast: 'boolean',
		},
		aliasedArgument: {
			expression: 'expression',
			alias: 'string',
		},
		typedArgument: {
			expression: 'expression',
			type: 'typeName',
		},
		interval: {
			value: 'expression',
			unit: intervalUnit,
		},
		extract: {
			field: intervalUnit,
			source: 'expression',
		},
		timestampAdd: {
			unit: intervalUnit,
			interval: 'expression',
			expression: 'expression',
		},
		timestampDiff: {
			unit: intervalUnit,
			startValue: 'expression',
			endValue: 'expression',
		},
		getFormat: {
			type: ['date', 'time', 'datetime', 'timestamp'],
			locale: 'expression',
		},
		trim: {
			side: ['both', 'leading', 'trailing'],
			/** The characters to remove, or null for spaces. */
			characters: 'expression?',
			expression: 'expression',
		},
		jsonBehavior: {
			behavior: ['error', 'null', 'default'],
			/** The value of `DEFAULT value`, or null. */
			expression: 'expression?',
		},
		jsonValue: {
			document: 'expression',
			path: 'stringLiteral',
			returning: 'typeName?',
			onEmpty: 'jsonBehavior?',
			onError: 'jsonBehavior?',
		},
		fullTextMatch: {
			columns: 'columnReference[]',
			query: 'expression',
			mode: ['naturalLanguage', 'boolean'],
			hasQueryExpansion: 'boolean',
		},
		sortItem: {
			...sharedSortItem,
			direction: ['asc', 'desc'],
		},
		windowSpecification: sharedWindowSpecification,
		windowFrame: {
			...sharedWindowFrame,
			exclusion: frameExclusion,
			unit: ['range', 'rows'],
		},
		frameBound: sharedFrameBound,
		windowDefinition: sharedWindowDefinition,
		typeName: {
			name: 'string',
			/** The length, the display width, the precision or the precision of the fractional seconds, or null. */
			length: 'number?',
			/** The number of digits after the decimal point of `decimal(10, 2)`, or null. */
			scale: 'number?',
			/** True for UNSIGNED and ZEROFILL, which implies UNSIGNED. SIGNED adds nothing. */
			isUnsigned: 'boolean',
			isZerofill: 'boolean',
			/** The character set of the type: CHARACTER SET, `ascii` (latin1), `unicode` (ucs2), and utf8mb3 for NATIONAL types. */
			characterSet: 'string?',
			/** True for the BINARY attribute of a string type, which selects the `_bin` collation of the character set. */
			isBinary: 'boolean',
			/** The values of ENUM and SET. */
			values: 'textValue[]',
			/** True for `CAST(x AS type ARRAY)`. */
			isArray: 'boolean',
		},
		jsonDualityPair: {
			key: 'stringLiteral',
			value: 'expression',
		},
		jsonDualityObject: {
			name: 'string',
			annotations: { listOf: ['insert', 'update', 'delete', 'noInsert', 'noUpdate', 'noDelete'] },
			pairs: 'jsonDualityPair[]',
		},

		insertTarget,
		lockingClause: {
			strength: ['update', 'share'],
			/** The tables of `OF`, or an empty list. */
			tables: 'qualifiedName[]',
			waitPolicy: ['wait', 'noWait', 'skipLocked'],
		},
		exportOption: {
			clause: ['fields', 'lines'],
			option: ['terminatedBy', 'enclosedBy', 'optionallyEnclosedBy', 'escapedBy', 'startingBy'],
			value: 'textValue',
		},
		intoOutfile: {
			file: 'stringLiteral',
			characterSet: 'string?',
			/** The options in the written order. */
			options: 'exportOption[]',
		},
		intoDumpfile: {
			file: 'stringLiteral',
		},
		intoVariables: {
			variables: 'variableTarget[]',
		},
		rollup: {
			items: 'expression[]',
		},
		cube: {
			items: 'expression[]',
		},
		groupingSets: {
			items: 'groupingElement[]',
		},
		emptyGroupingSet: {},
		select: {
			...sharedSelect,
			...queryTail,
			/** The text of the optimizer hint `/*+ ... *\/` after SELECT, with its delimiters, or null. */
			hint: 'string?',
			/** True for `DISTINCT` and `DISTINCTROW`. `ALL` and no word are false. */
			isDistinct: 'boolean',
			/** The modifiers in a fixed order, each once. */
			modifiers: { listOf: selectModifier },
			/** True for `GROUP BY ... WITH ROLLUP`. */
			hasRollup: 'boolean',
			qualify: 'expression?',
		},
		values: {
			...sharedValues,
			...sharedSortAndLimit,
			...queryTail,
			with: 'with?',
		},
		setOperation: {
			...sharedSetOperation,
			...sharedSelectTail,
			...queryTail,
		},
		parenthesizedQuery: {
			...sharedSelectTail,
			...queryTail,
			query: 'selectStatement',
		},
		target: sharedTarget,
		with: sharedWith,
		commonTableExpression: sharedCommonTableExpression,
		alias: {
			...sharedAlias,
			columns: 'string[]',
		},
		indexHint: {
			action: ['use', 'ignore', 'force'],
			/** The scope of `FOR JOIN`, `FOR ORDER BY` and `FOR GROUP BY`, or null for all of them. */
			scope: ['join', 'orderBy', 'groupBy', null],
			/** The names of the indexes in the spelling of the source. `PRIMARY` is the primary key. `USE INDEX ()` has none. */
			indexes: 'string[]',
		},
		tableSample: {
			method: ['system', 'bernoulli'],
			percentage: 'expression',
		},
		relation: {
			...sharedRelation,
			/** The partitions of `PARTITION (p1, p2)`, or an empty list. */
			partitions: 'string[]',
			indexHints: 'indexHint[]',
			tableSample: 'tableSample?',
		},
		subquerySource: {
			...sharedSubquerySource,
			isLateral: 'boolean',
		},
		ordinalityColumn: {
			name: 'string',
		},
		jsonTableValueColumn: {
			name: 'string',
			type: 'typeName',
			collation: 'string?',
			path: 'stringLiteral',
			onEmpty: 'jsonBehavior?',
			onError: 'jsonBehavior?',
		},
		jsonTableExistsColumn: {
			name: 'string',
			type: 'typeName',
			collation: 'string?',
			path: 'stringLiteral',
			onEmpty: 'jsonBehavior?',
			onError: 'jsonBehavior?',
		},
		jsonTableNestedColumns: {
			path: 'stringLiteral',
			columns: 'jsonTableColumn[]',
		},
		jsonTable: {
			document: 'expression',
			path: 'stringLiteral',
			columns: 'jsonTableColumn[]',
			alias: 'alias?',
		},
		join: {
			...sharedJoin,
			joinType: ['inner', 'left', 'right'],
			/** True for `STRAIGHT_JOIN`, which reads the left table first. */
			isStraight: 'boolean',
		},
		assignmentTarget: {
			...sharedAssignmentTarget,
			/** The table, or the database and the table, before the column name. Empty for a column name alone. */
			qualifier: 'qualifiedName',
		},
		assignment: sharedAssignment,
		indexElement: {
			...sharedIndexElement,
			/** The prefix length of `a(10)`, or null. */
			length: 'number?',
		},
		rowAlias: {
			name: 'string',
			columns: 'string[]',
		},
		insert: {
			...sharedInsert,
			/** True for REPLACE, which deletes an old row with the same key first. */
			isReplace: 'boolean',
			hint: 'string?',
			modifiers: { listOf: writeModifier },
			partitions: 'string[]',
			assignments: 'assignment[]',
			rowAlias: 'rowAlias?',
			/** The SET items of `ON DUPLICATE KEY UPDATE`, or an empty list. */
			onDuplicateKeyUpdate: 'assignment[]',
		},
		update: {
			...sharedUpdate,
			with: 'with?',
			hint: 'string?',
			modifiers: { listOf: writeModifier },
			tables: 'fromItem[]',
			where: 'expression?',
			orderBy: 'sortItem[]',
			/** The count of `LIMIT n`. UPDATE and DELETE have no offset. */
			limit: 'expression?',
		},
		deleteTarget: {
			name: 'qualifiedName',
		},
		delete: {
			with: 'with?',
			hint: 'string?',
			modifiers: { listOf: writeModifier },
			targets: 'deleteTarget[]',
			from: 'fromItem[]',
			where: 'expression?',
			orderBy: 'sortItem[]',
			/** The count of `LIMIT n`. UPDATE and DELETE have no offset. */
			limit: 'expression?',
		},

		optionWord: {
			word: 'string',
		},
		optionTables: {
			tables: 'qualifiedName[]',
		},
		fileFormat: {
			options: 'definitionOption[]',
		},
		fileSpecification: {
			attributes: 'definitionOption[]',
		},
		fileList: {
			files: 'fileSpecification[]',
		},
		definitionOption: {
			name: 'string',
			/** Null for an option without a value, such as `START TRANSACTION`. */
			value: 'optionValue?',
		},
		columnDefinition: {
			...sharedColumnDefinition,
			/** Null for a column without a type. In Postgres, only a column of a typed table or a partition has no type. */
			type: 'typeName',
			generated: 'columnGenerated?',
			/** Before `unique`, because the walk visits two children with the same start in the order of these fields, and `SERIAL DEFAULT VALUE` gives both. */
			notNull: 'columnNotNull?',
			checks: 'columnCheck[]',
			unique: 'columnUnique?',
			references: 'columnForeignKey[]',
			isAutoIncrement: 'boolean',
			comment: 'stringLiteral?',
			/** The word of `COLUMN_FORMAT`. */
			format: ['fixed', 'dynamic', 'default', null],
			storage: ['disk', 'memory', 'default', null],
			/** The JSON text of `ENGINE_ATTRIBUTE [=] 'json'`. */
			engineAttribute: 'stringLiteral?',
			secondaryEngineAttribute: 'stringLiteral?',
			/** True for `VISIBLE`, false for `INVISIBLE`, and null without a word. */
			isVisible: 'boolean?',
			/** The time of `ON UPDATE CURRENT_TIMESTAMP [(n)]` and its synonyms. */
			onUpdate: 'functionCall?',
			srid: 'sridValue?',
			maskingPolicy: 'string?',
			/** False for `NOT SECONDARY`, which keeps the column out of the secondary engine. */
			isInSecondaryEngine: 'boolean',
		},
		columnNotNull: {},
		columnNull: {},
		columnUnique: {},
		columnPrimaryKey: {},
		columnCheck: {
			...sharedColumnCheck,
			isEnforced: 'boolean',
		},
		columnDefault: {
			...sharedColumnDefault,
			isExpression: 'boolean',
		},
		columnGenerated: sharedColumnGenerated,
		columnForeignKey: {
			...sharedColumnForeignKey,
			columns: 'indexElement[]',
			match: ['full', 'partial', 'simple', null],
		},
		indexConstraint: {
			...indexProperties,
			indexType: ['index', 'fulltext', 'spatial'],
			name: 'string?',
			columns: 'indexElement[]',
		},
		primaryKeyConstraint: {
			...indexProperties,
			name: 'string?',
			columns: 'indexElement[]',
		},
		uniqueConstraint: {
			...indexProperties,
			name: 'string?',
			indexName: 'string?',
			columns: 'indexElement[]',
		},
		foreignKeyConstraint: {
			name: 'string?',
			indexName: 'string?',
			columns: 'indexElement[]',
			referencedTable: 'qualifiedName',
			referencedColumns: 'indexElement[]',
			match: ['full', 'partial', 'simple', null],
			onUpdate: referentialAction,
			onDelete: referentialAction,
		},
		checkConstraint: {
			...sharedCheckConstraint,
			isEnforced: 'boolean',
		},
		maxValue: {},
		partitionValues: {
			operator: ['lessThan', 'in'],
			values: 'partitionValue[]',
		},
		subpartitionDefinition: {
			name: 'string',
			options: 'definitionOption[]',
		},
		partitionDefinition: {
			name: 'string',
			values: 'partitionValues?',
			options: 'definitionOption[]',
			subpartitions: 'subpartitionDefinition[]',
		},
		partitionMethod: {
			/** `range` and `list` with `columns` are RANGE COLUMNS and LIST COLUMNS. */
			method: ['hash', 'key', 'range', 'list'],
			isLinear: 'boolean',
			/** The expression of HASH, RANGE and LIST, or null. */
			expression: 'expression?',
			/** The columns of KEY, RANGE COLUMNS and LIST COLUMNS. */
			columns: 'string[]',
			/** The ALGORITHM of KEY, or null. */
			algorithm: 'number?',
		},
		partitionBy: {
			method: 'partitionMethod',
			partitionCount: 'number?',
			subpartitionMethod: 'partitionMethod?',
			subpartitionCount: 'number?',
			partitions: 'partitionDefinition[]',
		},
		createTable: {
			...sharedCreateTable,
			...tableProperties,
			partitionBy: 'partitionBy?',
		},
		createTableAs: {
			...sharedCreateTableAs,
			...tableProperties,
			columns: 'columnDefinition[]',
			constraints: 'tableConstraint[]',
			partitionBy: 'partitionBy?',
			/** What a row with a duplicate key does: IGNORE keeps the old row, REPLACE the new one. Null is an error. */
			duplicates: ['ignore', 'replace', null],
		},
		createTableLike: {
			isTemporary: 'boolean',
			name: 'qualifiedName',
			hasIfNotExists: 'boolean',
			table: 'qualifiedName',
		},
		createIndex: {
			...sharedCreateIndex,
			...indexProperties,
			name: 'string',
			/** `fulltext` and `spatial`, or null for a plain or UNIQUE index. */
			indexType: ['fulltext', 'spatial', null],
		},
		columnPosition: {
			after: 'string?',
		},
		addColumn: {
			column: 'columnDefinition',
			position: 'columnPosition?',
		},
		addColumns: {
			columns: 'columnDefinition[]',
			constraints: 'tableConstraint[]',
		},
		addConstraint: {
			constraint: 'tableConstraint',
		},
		dropConstraint: {
			constraintType: ['check', 'constraint', 'index', 'primaryKey', 'foreignKey'],
			/** Null for PRIMARY KEY. */
			name: 'string?',
		},
		alterConstraint: {
			constraintType: ['check', 'constraint'],
			name: 'string',
			isEnforced: 'boolean',
		},
		alterColumnAttribute: {
			column: 'string',
			action: ['setDefault', 'dropDefault', 'setVisible', 'setInvisible', 'setMaskingPolicy', 'dropMaskingPolicy'],
			/** The default of SET DEFAULT, or null. */
			default: 'columnDefault?',
			/** The policy of SET MASKING POLICY, or null. */
			policy: 'string?',
		},
		alterIndex: {
			name: 'string',
			isVisible: 'boolean',
		},
		changeColumn: {
			column: 'string',
			definition: 'columnDefinition',
			position: 'columnPosition?',
		},
		modifyColumn: {
			definition: 'columnDefinition',
			position: 'columnPosition?',
		},
		convertCharacterSet: {
			characterSet: 'string?',
			collation: 'string?',
		},
		alterKeys: {
			isEnabled: 'boolean',
		},
		dropColumn: {
			column: 'string',
			behavior: ['restrict', 'cascade', null],
		},
		forceRebuild: {},
		renameColumn: {
			column: 'string',
			newName: 'string',
		},
		renameIndex: {
			name: 'string',
			newName: 'string',
		},
		renameTable: {
			newName: 'qualifiedName',
		},
		validation: {
			isValidated: 'boolean',
		},
		alterOrderBy: {
			items: 'sortItem[]',
		},
		removePartitioning: {},
		addPartition: {
			...partitionLogging,
			partitions: 'partitionDefinition[]',
			count: 'number?',
		},
		dropPartition: {
			partitions: 'string[]',
		},
		tablespaceAction: {
			action: ['discard', 'import'],
			partitions: 'string[]',
			isAllPartitions: 'boolean',
		},
		partitionMaintenance: {
			...partitionLogging,
			operation: ['truncate', 'check', 'analyze', 'optimize', 'rebuild', 'repair'],
			partitions: 'string[]',
			isAllPartitions: 'boolean',
		},
		coalescePartition: {
			...partitionLogging,
			count: 'number',
		},
		reorganizePartition: {
			...partitionLogging,
			partitions: 'string[]',
			definitions: 'partitionDefinition[]',
		},
		exchangePartition: {
			partition: 'string',
			table: 'qualifiedName',
			/** Null when not written. */
			isValidated: 'boolean?',
		},
		secondaryEngineAction: {
			action: ['load', 'unload'],
			partitions: 'string[]',
		},
		alterTable: {
			name: 'qualifiedName',
			actions: 'alterTableAction[]',
		},

		objectName,
		createDatabase: {
			hasIfNotExists: 'boolean',
			name: 'string',
			options: 'definitionOption[]',
		},
		alterDatabase: {
			name: 'string?',
			options: 'definitionOption[]',
		},
		createView: {
			...sharedCreateView,
			...viewProperties,
			hasOrReplace: 'boolean',
			hasIfNotExists: 'boolean',
		},
		alterView: {
			...viewProperties,
			name: 'qualifiedName',
			columns: 'string[]',
			query: 'selectStatement',
		},
		drop: {
			...sharedDrop,
			objectType: dropObjectType,
			isTemporary: 'boolean',
			objects: 'objectName[]',
			/** True for FORCE after DROP RESOURCE GROUP. */
			isForced: 'boolean',
			/** The options after the names, such as `ENGINE = NDB` of DROP TABLESPACE. */
			options: 'definitionOption[]',
		},
		dropIndex: {
			name: 'string',
			table: 'qualifiedName',
			options: 'definitionOption[]',
		},
		tableRename: {
			name: 'qualifiedName',
			newName: 'qualifiedName',
		},
		renameTables: {
			renames: 'tableRename[]',
		},
		truncate: {
			table: 'qualifiedName',
		},
		createTablespace: {
			isUndo: 'boolean',
			name: 'string',
			dataFile: 'stringLiteral?',
			options: 'definitionOption[]',
		},
		alterTablespace: {
			isUndo: 'boolean',
			name: 'string',
			/** The change of the data files, or null. */
			dataFileAction: ['add', 'drop', null],
			dataFile: 'stringLiteral?',
			/** The state of `SET ACTIVE` and `SET INACTIVE` of an undo tablespace, or null. */
			state: ['active', 'inactive', null],
			options: 'definitionOption[]',
		},
		logfileGroup: {
			isAlter: 'boolean',
			name: 'string',
			undoFile: 'stringLiteral',
			options: 'definitionOption[]',
		},
		serverOption: {
			name: ['host', 'database', 'user', 'password', 'socket', 'owner', 'port'],
			value: 'serverOptionValue',
		},
		createServer: {
			name: 'string',
			wrapper: 'string',
			options: 'serverOption[]',
		},
		alterServer: {
			name: 'string',
			options: 'serverOption[]',
		},
		spatialReferenceAttribute: {
			name: ['name', 'definition', 'description', 'organization'],
			value: 'stringLiteral',
			/** The number of `ORGANIZATION 'name' IDENTIFIED BY number`, or null. */
			identifier: 'number?',
		},
		createSpatialReferenceSystem: {
			hasOrReplace: 'boolean',
			hasIfNotExists: 'boolean',
			srid: 'number',
			attributes: 'spatialReferenceAttribute[]',
		},
		dropSpatialReferenceSystem: {
			hasIfExists: 'boolean',
			srid: 'number',
		},
		cpuRange: {
			first: 'number',
			/** The last CPU of a range, or null for one CPU. */
			last: 'number?',
		},
		createResourceGroup: {
			...resourceGroupProperties,
			groupType: ['system', 'user'],
		},
		alterResourceGroup: {
			...resourceGroupProperties,
			isForced: 'boolean',
		},

		routineParameter: {
			mode: ['in', 'out', 'inOut', null],
			name: 'string',
			type: 'typeName',
			/** The COLLATE of the type, or null. */
			collation: 'string?',
		},
		libraryReference: {
			name: 'qualifiedName',
			alias: 'string?',
		},
		createProcedure: {
			...routineCharacteristics,
			definer: 'accountName?',
			hasIfNotExists: 'boolean',
			name: 'qualifiedName',
			parameters: 'routineParameter[]',
			body: 'routineBody',
		},
		createStoredFunction: {
			...routineCharacteristics,
			definer: 'accountName?',
			hasIfNotExists: 'boolean',
			name: 'qualifiedName',
			parameters: 'routineParameter[]',
			returnType: 'typeName',
			/** The COLLATE of the return type, or null. */
			returnCollation: 'string?',
			body: 'routineBody',
		},
		createLoadableFunction: {
			isAggregate: 'boolean',
			hasIfNotExists: 'boolean',
			name: 'qualifiedName',
			returnType: ['string', 'integer', 'real', 'decimal'],
			library: 'stringLiteral',
		},
		triggerOrder: {
			order: ['follows', 'precedes'],
			trigger: 'string',
		},
		createTrigger: {
			...sharedCreateTrigger,
			definer: 'accountName?',
			hasIfNotExists: 'boolean',
			name: 'qualifiedName',
			timing: ['before', 'after'],
			event: ['insert', 'update', 'delete'],
			order: 'triggerOrder?',
			body: 'programStatement',
		},
		eventAt: {
			time: 'expression',
		},
		eventEvery: {
			interval: 'expression',
			unit: intervalUnit,
			starts: 'expression?',
			ends: 'expression?',
		},
		createEvent: {
			definer: 'accountName?',
			hasIfNotExists: 'boolean',
			name: 'qualifiedName',
			schedule: 'eventSchedule',
			/** True for ON COMPLETION PRESERVE. */
			isPreserved: 'boolean',
			status: eventStatus,
			comment: 'stringLiteral?',
			body: 'programStatement',
		},
		alterEvent: {
			definer: 'accountName?',
			name: 'qualifiedName',
			schedule: 'eventSchedule?',
			isPreserved: 'boolean?',
			newName: 'qualifiedName?',
			status: [...eventStatus, null],
			comment: 'stringLiteral?',
			body: 'programStatement?',
		},
		createLibrary: {
			hasIfNotExists: 'boolean',
			name: 'qualifiedName',
			language: 'string?',
			comment: 'stringLiteral?',
			body: 'programText',
		},
		alterLibrary: {
			name: 'qualifiedName',
			comment: 'stringLiteral',
		},
		alterRoutine: {
			...routineCharacteristics,
			routineType: ['procedure', 'function'],
			name: 'qualifiedName',
		},
		errorCondition: {
			code: 'number',
		},
		sqlStateCondition: {
			sqlState: 'string',
		},
		namedCondition: {
			name: 'string',
		},
		conditionClass: {
			conditionClass: ['sqlWarning', 'notFound', 'sqlException'],
		},
		declareVariables: {
			names: 'string[]',
			type: 'typeName',
			collation: 'string?',
			default: 'expression?',
		},
		declareCondition: {
			name: 'string',
			condition: 'declaredCondition',
		},
		declareCursor: {
			name: 'string',
			query: 'selectStatement',
		},
		declareHandler: {
			action: ['continue', 'exit'],
			conditions: 'handlerCondition[]',
			statement: 'programStatement',
		},
		block: {
			label: 'string?',
			declarations: 'declaration[]',
			statements: 'programStatement[]',
		},
		conditionalBranch: {
			condition: 'expression',
			statements: 'programStatement[]',
		},
		ifStatement: {
			/** The IF branch and the ELSEIF branches, in the written order. */
			branches: 'conditionalBranch[]',
			/** The statements of ELSE, or an empty list. */
			otherwise: 'programStatement[]',
		},
		caseStatement: {
			value: 'expression?',
			branches: 'conditionalBranch[]',
			otherwise: 'programStatement[]',
		},
		loopStatement: {
			label: 'string?',
			statements: 'programStatement[]',
		},
		whileStatement: {
			label: 'string?',
			condition: 'expression',
			statements: 'programStatement[]',
		},
		repeatStatement: {
			label: 'string?',
			statements: 'programStatement[]',
			condition: 'expression',
		},
		labelJump: {
			jump: ['leave', 'iterate'],
			label: 'string',
		},
		return: {
			value: 'expression',
		},
		cursorStatement: {
			action: ['open', 'close'],
			cursor: 'string',
		},
		fetchCursor: {
			cursor: 'string',
			variables: 'localVariable[]',
		},
		signalItem: {
			name: 'string',
			value: 'expression',
		},
		signal: {
			condition: 'signalCondition',
			items: 'signalItem[]',
		},
		resignal: {
			condition: 'signalCondition?',
			items: 'signalItem[]',
		},
		diagnosticsItem: {
			target: 'variableTarget',
			item: 'string',
		},
		getDiagnostics: {
			area: ['current', 'stacked'],
			/** The number of the condition, or null for the items of the statement. */
			condition: 'expression?',
			items: 'diagnosticsItem[]',
		},

		accountName: {
			/** Null for CURRENT_USER. */
			user: 'string?',
			host: 'string?',
		},
		identification: {
			/** The plugin of `IDENTIFIED WITH plugin`, or null. */
			plugin: 'string?',
			/** The password of BY, or null. */
			password: 'stringLiteral?',
			/** True for `BY RANDOM PASSWORD`. */
			isRandomPassword: 'boolean',
			/** The stored value of `AS 'hash'`, or null. */
			hash: 'textValue?',
		},
		factorChange: {
			action: ['add', 'modify', 'drop'],
			factor: 'number',
			/** Null for DROP. */
			identification: 'identification?',
		},
		factorRegistration: {
			factor: 'number',
			action: ['initiate', 'finish', 'unregister'],
			/** The text of FINISH REGISTRATION, or null. */
			challengeResponse: 'stringLiteral?',
		},
		userSpecification: {
			account: 'accountName',
			identification: 'identification?',
			/** The factors after `AND`, in the written order. The first item is the second factor. */
			additionalFactors: 'identification[]',
			/** `INITIAL AUTHENTICATION identification`, or null. */
			initialAuthentication: 'identification?',
			/** The password of `REPLACE 'current password'`, or null. */
			currentPassword: 'stringLiteral?',
			/** `RETAIN CURRENT PASSWORD` and `DISCARD OLD PASSWORD`, or null. */
			secondaryPassword: ['retainCurrent', 'discardOld', null],
			factorActions: 'factorAction[]',
		},
		tlsOption: {
			name: ['cipher', 'issuer', 'subject'],
			value: 'stringLiteral',
		},
		tlsRequirement: {
			/** `options` for a list of CIPHER, ISSUER and SUBJECT. */
			requirement: ['none', 'ssl', 'x509', 'options'],
			options: 'tlsOption[]',
		},
		accountOption: {
			name: 'string',
			value: { anyOf: ['number', 'string', 'stringLiteral?'] },
		},
		createUser: {
			hasIfNotExists: 'boolean',
			users: 'userSpecification[]',
			defaultRoles: 'accountName[]',
			tlsRequirement: 'tlsRequirement?',
			options: 'accountOption[]',
		},
		alterUser: {
			hasIfExists: 'boolean',
			users: 'userSpecification[]',
			tlsRequirement: 'tlsRequirement?',
			options: 'accountOption[]',
		},
		roleSelection: {
			selection: ['default', 'all', 'allExcept', 'roles'],
			roles: 'accountName[]',
		},
		alterUserDefaultRole: {
			hasIfExists: 'boolean',
			account: 'accountName',
			roles: 'roleSelection',
		},
		dropAccount: {
			accountType: ['user', 'role'],
			hasIfExists: 'boolean',
			accounts: 'accountName[]',
		},
		createRole: {
			hasIfNotExists: 'boolean',
			roles: 'accountName[]',
		},
		accountRename: {
			account: 'accountName',
			newAccount: 'accountName',
		},
		renameUser: {
			renames: 'accountRename[]',
		},
		privilege: {
			name: 'string',
			columns: 'string[]',
		},
		privilegeTarget: {
			/** TABLE, FUNCTION, PROCEDURE or LIBRARY before the level, or null. */
			objectType: ['table', 'function', 'procedure', 'library', null],
			level: ['global', 'database', 'object'],
			database: 'string?',
			name: 'string?',
		},
		grantAs: {
			account: 'accountName',
			roles: 'roleSelection?',
		},
		grantPrivileges: {
			privileges: 'privilege[]',
			target: 'privilegeTarget',
			grantees: 'accountName[]',
			hasGrantOption: 'boolean',
			grantAs: 'grantAs?',
		},
		grantRoles: {
			roles: 'accountName[]',
			grantees: 'accountName[]',
			hasAdminOption: 'boolean',
		},
		grantProxy: {
			account: 'accountName',
			grantees: 'accountName[]',
			hasGrantOption: 'boolean',
		},
		revokePrivileges: {
			...revokeProperties,
			privileges: 'privilege[]',
			target: 'privilegeTarget?',
		},
		revokeRoles: {
			...revokeProperties,
			roles: 'accountName[]',
		},
		revokeProxy: {
			...revokeProperties,
			account: 'accountName',
		},
		createMaskingPolicy: {
			hasIfNotExists: 'boolean',
			name: 'qualifiedName',
			column: 'string',
			expression: 'expression',
		},
		setRole: {
			roles: 'roleSelection',
		},
		setDefaultRole: {
			roles: 'roleSelection',
			accounts: 'accountName[]',
		},
		setResourceGroup: {
			name: 'string',
			threads: 'number[]',
		},

		show: {
			object: showObject,
			scope: ['global', 'session', null],
			isFull: 'boolean',
			isExtended: 'boolean',
			/** The table of COLUMNS and INDEXES, or the routine of CODE, or null. */
			name: 'qualifiedName?',
			/** The database of `FROM database`, or null. */
			database: 'string?',
			like: 'stringLiteral?',
			where: 'expression?',
			/** The channel of REPLICA STATUS, or null. */
			channel: 'string?',
		},
		showCreate: {
			objectType: [
				'database',
				'table',
				'view',
				'event',
				'function',
				'procedure',
				'trigger',
				'library',
				'maskingPolicy',
				'user',
			],
			hasIfNotExists: 'boolean',
			/** Null for a user. */
			name: 'qualifiedName?',
			/** The account of SHOW CREATE USER, or null. */
			account: 'accountName?',
		},
		showLogEvents: {
			log: ['binary', 'relay'],
			file: 'stringLiteral?',
			position: 'number?',
			limit: 'expression?',
			offset: 'expression?',
			channel: 'string?',
		},
		showEngine: {
			engine: 'string?',
			information: ['status', 'mutex', 'logs'],
		},
		showDiagnostics: {
			diagnostics: ['errors', 'warnings'],
			isCount: 'boolean',
			limit: 'expression?',
			offset: 'expression?',
		},
		showGrants: {
			account: 'accountName?',
			roles: 'accountName[]',
		},
		showProfile: {
			types: 'string[]',
			queryId: 'number?',
			limit: 'expression?',
			offset: 'expression?',
		},
		explain: {
			...sharedExplain,
			...explainOptions,
			isAnalyze: 'boolean',
			/** The user variable of `INTO */
			into: 'userVariable?',
		},
		explainConnection: {
			...explainOptions,
			connectionId: 'number',
		},
		describe: {
			table: 'qualifiedName',
			column: 'string?',
		},
		databasePair: {
			from: 'string',
			to: 'string',
		},
		replicationList: {
			items: 'replicationItem[]',
		},
		replicationOption: {
			name: 'string',
			value: 'replicationOptionValue?',
		},
		changeReplication: {
			target: ['source', 'filter'],
			options: 'replicationOption[]',
			channel: 'string?',
		},
		startReplica: {
			threads: { listOf: ['ioThread', 'sqlThread'] },
			until: 'replicationOption[]',
			connectionOptions: 'replicationOption[]',
			channel: 'string?',
		},
		stopReplica: {
			threads: { listOf: ['ioThread', 'sqlThread'] },
			channel: 'string?',
		},
		groupReplication: {
			action: ['start', 'stop'],
			options: 'replicationOption[]',
		},
		purgeBinaryLogs: {
			to: 'stringLiteral?',
			before: 'expression?',
		},
		resetTarget: {
			target: ['replica', 'master', 'binaryLogsAndGtids'],
			isAll: 'boolean',
			channel: 'string?',
			/** The number of the first binary log file after the reset, or null. */
			binaryLogIndex: 'number?',
		},
		resetReplication: {
			targets: 'resetTarget[]',
		},
		resetPersist: {
			hasIfExists: 'boolean',
			/** The name, with the name of its component first when it has one, or null for all variables. */
			variable: 'string[]?',
		},
		kill: {
			target: ['connection', 'query'],
			id: 'expression',
		},
		flushOption: {
			option: 'string',
			/** The channel of RELAY LOGS, or null. */
			channel: 'string?',
		},
		flush: {
			/** True for NO_WRITE_TO_BINLOG and LOCAL: the statement is not written to the binary log. */
			isLocal: 'boolean',
			options: 'flushOption[]',
		},
		flushTables: {
			isLocal: 'boolean',
			tables: 'qualifiedName[]',
			mode: ['withReadLock', 'forExport', null],
		},
		keyCacheTable: {
			table: 'qualifiedName',
			partitions: 'string[]',
			/** True for `PARTITION (ALL)`. */
			isAllPartitions: 'boolean',
			/** The indexes of `INDEX (...)`, or an empty list. `PRIMARY` is the primary key. */
			indexes: 'string[]',
			/** False without an INDEX clause, which takes every index. */
			hasIndexList: 'boolean',
			/** True for IGNORE LEAVES of LOAD INDEX INTO CACHE. */
			isIgnoringLeaves: 'boolean',
		},
		cacheIndex: {
			tables: 'keyCacheTable[]',
			keyCache: 'string?',
		},
		loadIndex: {
			tables: 'keyCacheTable[]',
		},
		serverCommand: {
			command: ['shutdown', 'restart'],
		},
		histogram: {
			action: ['update', 'drop'],
			columns: 'string[]',
			buckets: 'number?',
			updateMode: ['manual', 'auto', null],
			data: 'stringLiteral?',
		},
		maintenance: {
			operation: ['analyze', 'check', 'checksum', 'optimize', 'repair'],
			isLocal: 'boolean',
			tables: 'qualifiedName[]',
			options: 'string[]',
			histogram: 'histogram?',
		},
		install: {
			objectType: ['plugin', 'component'],
			names: 'string[]',
			/** The library of a plugin, or null. */
			library: 'stringLiteral?',
			settings: 'variableSetting[]',
		},
		uninstall: {
			objectType: ['plugin', 'component'],
			names: 'string[]',
		},
		alterInstance: {
			action: ['enable', 'disable', 'rotateMasterKey', 'reloadTls', 'reloadKeyring'],
			component: 'string?',
			feature: 'string?',
			channel: 'string?',
			/** False for NO ROLLBACK ON ERROR. */
			hasRollbackOnError: 'boolean',
		},

		releaseSavepoint,
		rollbackToSavepoint,
		savepoint,
		beginTransaction: {
			hasConsistentSnapshot: 'boolean',
			/** `READ ONLY` is true and `READ WRITE` is false. */
			isReadOnly: 'boolean?',
		},
		commitTransaction: transactionCompletion,
		rollbackTransaction: transactionCompletion,
		tableLock: {
			table: 'qualifiedName',
			alias: 'alias?',
			lock: ['read', 'readLocal', 'write', 'lowPriorityWrite'],
		},
		lockTables: {
			tables: 'tableLock[]',
		},
		lockInstance: {},
		unlock: {
			target: ['tables', 'instance'],
		},
		xid: {
			globalId: 'textValue',
			branch: 'textValue?',
			formatId: 'formatIdValue?',
		},
		xa: {
			action: ['start', 'end', 'prepare', 'commit', 'rollback', 'recover'],
			/** Null for RECOVER. */
			xid: 'xid?',
			option: ['join', 'resume', 'suspend', 'suspendForMigrate', 'onePhase', 'convertXid', null],
		},
		prepare: {
			name: 'string',
			text: 'preparedText',
		},
		execute: {
			name: 'string',
			parameters: 'userVariable[]',
		},
		deallocate: {
			name: 'string',
		},
		variableSetting: {
			variable: 'settableVariable',
			value: 'setValue',
		},
		settingVariable: {
			scope: ['global', 'session', 'persist', 'persistOnly', null],
			/** The name, with the name of its component first when it has one. */
			name: 'string[]',
		},
		setNames: {
			characterSet: 'string?',
			collation: 'string?',
		},
		setCharacterSet: {
			characterSet: 'string?',
		},
		setVariables: {
			assignments: 'setAssignment[]',
		},
		setTransaction: {
			scope: ['global', 'session', 'persist', 'persistOnly', null],
			isolationLevel: ['repeatableRead', 'readCommitted', 'readUncommitted', 'serializable', null],
			/** `READ ONLY` is true and `READ WRITE` is false. */
			isReadOnly: 'boolean?',
		},
		setPassword: {
			account: 'accountName?',
			/** Null for TO RANDOM. */
			password: 'stringLiteral?',
			isRandom: 'boolean',
			currentPassword: 'stringLiteral?',
			isRetainingCurrent: 'boolean',
		},
		call: {
			name: 'qualifiedName',
			arguments: 'expression[]',
		},
		doExpressions: {
			expressions: 'target[]',
		},
		handlerOpen: {
			table: 'qualifiedName',
			alias: 'alias?',
		},
		handlerRead: {
			table: 'qualifiedName',
			/** The index, or null for the order of the table. */
			index: 'string?',
			position: ['first', 'next', 'prev', 'last', '=', '<=', '>=', '<', '>'],
			/** The values of a comparison. */
			values: 'expression[]',
			where: 'expression?',
			limit: 'expression?',
			offset: 'expression?',
		},
		handlerClose: {
			table: 'qualifiedName',
		},
		ignoreLines: {
			count: 'number',
			unit: ['lines', 'rows'],
		},
		bulkLoadSetting: {
			name: ['parallel', 'memory', 'algorithm', 'compression'],
			value: 'expression',
		},
		loadData: {
			format: ['data', 'xml'],
			priority: ['lowPriority', 'concurrent', null],
			isLocal: 'boolean',
			/** INFILE for a file, or URL, URI and S3 of a bulk load. */
			sourceType: ['infile', 'url', 'uri', 's3'],
			/** The file, or the call of JSON_OBJECT of a bulk load. */
			source: 'loadSource',
			/** The count of files of a bulk load, or null. */
			fileCount: 'number?',
			/** True for `IN PRIMARY KEY ORDER` of a bulk load. */
			isInPrimaryKeyOrder: 'boolean',
			duplicates: ['replace', 'ignore', null],
			table: 'qualifiedName',
			partitions: 'string[]',
			characterSet: 'string?',
			/** The tag of `ROWS IDENTIFIED BY '<tag>'` of LOAD XML, or null. */
			rowTag: 'stringLiteral?',
			/** The options of FIELDS and LINES in the written order. */
			options: 'exportOption[]',
			ignoreLines: 'ignoreLines?',
			/** The columns and user variables of the column list. */
			columns: 'loadTarget[]',
			assignments: 'assignment[]',
			settings: 'bulkLoadSetting[]',
		},
		importTable: {
			files: 'stringLiteral[]',
		},
		use: {
			database: 'string',
		},
		help: {
			topic: 'string',
		},
		binlog: {
			event: 'stringLiteral',
		},
		cloneLocal: {
			directory: 'stringLiteral',
		},
		cloneInstance: {
			account: 'accountName',
			port: 'number',
			password: 'stringLiteral',
			directory: 'stringLiteral?',
			/** True for REQUIRE SSL, false for REQUIRE NO SSL, null when not written. */
			isSslRequired: 'boolean?',
		},
	},
});

export const childFields = /* @__PURE__ */ childFieldsOf(schema);

type Schema = typeof schema;
export type NodeKind = keyof Schema['nodes'];

/** The kinds of a group. */
export type KindsOf<Group extends keyof Schema['groups']> = Schema['groups'][Group][number];

/** The fields of a node kind. An interface in `types/` extends it, so that the compiler prints a short name for the node. */
export type NodeOf<Kind extends NodeKind, Types extends NodeTypesOf<Schema> = MysqlNodes> = NodeFrom<
	Kind,
	Schema['nodes'][Kind],
	Types
>;
