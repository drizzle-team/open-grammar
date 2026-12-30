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
	sharedSelectTail,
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
	sharedColumnForeignKey,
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
import type { PostgresNodes } from './types/nodes.ts';

export const intervalFields = [
	'year',
	'month',
	'day',
	'hour',
	'minute',
	'second',
	'yearToMonth',
	'dayToHour',
	'dayToMinute',
	'dayToSecond',
	'hourToMinute',
	'hourToSecond',
	'minuteToSecond',
] as const;
export const normalForm = ['nfc', 'nfd', 'nfkc', 'nfkd'] as const;
export const quantifier = ['any', 'all'] as const;
export const sqlValueFunctionName = [
	'currentDate',
	'currentTime',
	'currentTimestamp',
	'localTime',
	'localTimestamp',
	'currentRole',
	'currentUser',
	'user',
	'sessionUser',
	'systemUser',
	'currentCatalog',
	'currentSchema',
] as const;
export const jsonWrapper = ['none', 'conditional', 'unconditional'] as const;
export const jsonQuotes = ['keep', 'omit'] as const;
export const lockingStrength = ['update', 'noKeyUpdate', 'share', 'keyShare'] as const;
export const relationPersistence = ['permanent', 'temporary', 'unlogged'] as const;
export const constraintDeferral = ['notDeferrable', 'deferrable', 'initiallyDeferred'] as const;
export const identityGeneration = ['always', 'byDefault'] as const;
export const foreignKeyMatch = ['simple', 'full'] as const;
export const tableLikeOption = [
	'comments',
	'compression',
	'constraints',
	'defaults',
	'generated',
	'identity',
	'indexes',
	'statistics',
	'storage',
] as const;
export const onCommitAction = ['drop', 'deleteRows', 'preserveRows'] as const;
export const alterTableObjectType = ['table', 'index', 'sequence', 'view', 'materializedView', 'foreignTable'] as const;
export const triggerFiring = ['enabled', 'always', 'replica', 'disabled'] as const;
export const functionParameterMode = ['in', 'out', 'inOut', 'variadic', 'table'] as const;
export const objectType = [
	'accessMethod',
	'aggregate',
	'attribute',
	'cast',
	'collation',
	'column',
	'conversion',
	'database',
	'domain',
	'domainConstraint',
	'eventTrigger',
	'extension',
	'foreignDataWrapper',
	'foreignServer',
	'foreignTable',
	'function',
	'index',
	'language',
	'largeObject',
	'materializedView',
	'operator',
	'operatorClass',
	'operatorFamily',
	'policy',
	'procedure',
	'publication',
	'role',
	'routine',
	'rule',
	'schema',
	'sequence',
	'statistics',
	'subscription',
	'table',
	'tableConstraint',
	'tablespace',
	'textSearchConfiguration',
	'textSearchDictionary',
	'textSearchParser',
	'textSearchTemplate',
	'transform',
	'trigger',
	'type',
	'view',
] as const;
export const triggerEvent = ['insert', 'update', 'delete', 'truncate'] as const;
export const grantObjectType = [
	'table',
	'sequence',
	'foreignDataWrapper',
	'foreignServer',
	'database',
	'domain',
	'language',
	'parameter',
	'schema',
	'tablespace',
	'type',
] as const;
export const isolationLevel = ['readUncommitted', 'readCommitted', 'repeatableRead', 'serializable'] as const;
export const lockMode = [
	'accessShare',
	'rowShare',
	'rowExclusive',
	'shareUpdateExclusive',
	'share',
	'shareRowExclusive',
	'exclusive',
	'accessExclusive',
] as const;
export const cursorOption = ['binary', 'scroll', 'noScroll', 'insensitive', 'asensitive'] as const;

/** The fields of `SelectTail`. */
export const selectTail = {
	...sharedSelectTail,
	/** True for `FETCH ... WITH TIES`. */
	hasTies: 'boolean',
	/** `FOR UPDATE` and the other locking clauses. `FOR READ ONLY` is an empty list. */
	locking: 'lockingClause[]',
} as const;

/** The fields of `FunctionOptions`. */
const functionOptions = {
	/** `STRICT` and `RETURNS NULL ON NULL INPUT` give true, `CALLED ON NULL INPUT` gives false. */
	isStrict: 'boolean?',
	volatility: ['immutable', 'stable', 'volatile', null],
	/** `[EXTERNAL] SECURITY DEFINER` or `[EXTERNAL] SECURITY INVOKER`. */
	security: ['definer', 'invoker', null],
	/** `LEAKPROOF` is true and `NOT LEAKPROOF` is false. */
	isLeakproof: 'boolean?',
	cost: 'numberValue?',
	rows: 'numberValue?',
	/** The function of `SUPPORT function`. */
	support: 'qualifiedName?',
	/** The word of `PARALLEL`. Postgres checks the word later, so any identifier is kept. */
	parallel: 'string?',
	/** `SET ...` and `RESET ...` for the run time of the function, in the written order. */
	settings: 'settingAction[]',
} as const;

/** The fields of `RoleOptions`. */
const roleOptions = {
	/** `SUPERUSER` is true and `NOSUPERUSER` is false. Each option with a `NO` form has a boolean of this kind. */
	isSuperuser: 'boolean?',
	/** `CREATEDB`. */
	canCreateDatabase: 'boolean?',
	/** `CREATEROLE`. */
	canCreateRole: 'boolean?',
	/** `INHERIT`. */
	canInherit: 'boolean?',
	canLogin: 'boolean?',
	/** `REPLICATION`. */
	canReplicate: 'boolean?',
	/** `BYPASSRLS`. */
	canBypassRowLevelSecurity: 'boolean?',
	/** `[ENCRYPTED] PASSWORD 'x'`. `PASSWORD NULL` is a `nullLiteral`, because it removes the password. */
	password: 'passwordValue?',
	connectionLimit: 'number?',
	/** The timestamp of `VALID UNTIL 'timestamp'`. */
	validUntil: 'string?',
	/** The roles of `ROLE` or `USER`. */
	members: 'roleSpecification[]',
	/** The roles of `ADMIN`. */
	adminMembers: 'roleSpecification[]',
	/** The roles of `IN ROLE` or `IN GROUP`. */
	memberOf: 'roleSpecification[]',
	/** The number of `SYSID n`. Postgres ignores it. */
	systemId: 'number?',
} as const;

/** The fields of `ForeignDataWrapperFunctions`. */
const foreignDataWrapperFunctions = {
	handler: 'foreignDataWrapperFunction?',
	validator: 'foreignDataWrapperFunction?',
	connection: 'foreignDataWrapperFunction?',
} as const;

/** The fields of `TransactionModes`. */
const transactionModes = {
	isolationLevel: [...isolationLevel, null],
	/** `READ ONLY` is true and `READ WRITE` is false. */
	isReadOnly: 'boolean?',
	/** `DEFERRABLE` is true and `NOT DEFERRABLE` is false. */
	isDeferrable: 'boolean?',
} as const;

/** The nodes of the Postgres AST. The schema is the only source of their shapes: the types in `types/` and the checks of the tests read it. */
export const schema = defineNodes({
	groups: {
		expression: [
			'literal',
			'columnReference',
			'allColumns',
			'parameter',
			'indirection',
			'binaryExpression',
			'unaryExpression',
			'and',
			'or',
			'not',
			'nullTest',
			'booleanTest',
			'distinctFrom',
			'documentTest',
			'normalizedTest',
			'jsonTest',
			'like',
			'similarTo',
			'between',
			'inList',
			'inSubquery',
			'subqueryComparison',
			'arrayComparison',
			'exists',
			'scalarSubquery',
			'arraySubquery',
			'arrayConstructor',
			'row',
			'overlaps',
			'grouping',
			'case',
			'collate',
			'atTimeZone',
			'atLocal',
			'default',
			'functionExpression',
		],
		literal: ['integerLiteral', 'numericLiteral', 'stringLiteral', 'bitStringLiteral', 'booleanLiteral', 'nullLiteral'],
		functionExpression: ['functionCall', 'specialFunction', 'jsonObjectAggregate', 'jsonArrayAggregate'],
		specialFunction: [
			'sqlValueFunction',
			'cast',
			'treat',
			'collationFor',
			'extract',
			'normalize',
			'overlay',
			'position',
			'substring',
			'substringSimilar',
			'trim',
			'nullIf',
			'coalesce',
			'greatest',
			'least',
			'mergeAction',
			'xmlConcat',
			'xmlElement',
			'xmlExists',
			'xmlForest',
			'xmlParse',
			'xmlProcessingInstruction',
			'xmlRoot',
			'xmlSerialize',
			'jsonObject',
			'jsonArray',
			'jsonArrayQuery',
			'jsonParse',
			'jsonScalar',
			'jsonSerialize',
			'jsonQuery',
			'jsonValue',
			'jsonExists',
		],
		indirectionStep: ['fieldSelection', 'allFieldsSelection', 'subscript', 'slice'],
		selectStatement: ['select', 'values', 'setOperation'],
		functionArgument: ['expression', 'namedArgument'],
		windowTarget: ['windowSpecification', 'windowReference'],
		xmlTableItem: ['xmlTableColumn', 'ordinalityColumn'],
		jsonTableColumn: ['ordinalityColumn', 'jsonTableValueColumn', 'jsonTableExistsColumn', 'jsonTableNestedColumns'],
		fromItem: ['relation', 'subquerySource', 'functionSource', 'rowsFrom', 'xmlTable', 'jsonTable', 'join'],
		groupingElement: ['expression', 'emptyGroupingSet', 'rollup', 'cube', 'groupingSets'],
		setItem: ['assignment', 'multipleAssignment'],
		conflictArbiter: ['conflictTarget', 'conflictConstraint'],
		rowCondition: ['expression', 'currentOf'],
		mergeOperation: ['mergeUpdate', 'mergeDelete', 'mergeInsert', 'mergeDoNothing'],
		preparableStatement: ['selectStatement', 'insert', 'update', 'delete', 'merge'],
		columnClause: [
			'columnNotNull',
			'columnNull',
			'columnUnique',
			'columnPrimaryKey',
			'columnCheck',
			'columnDefault',
			'columnIdentity',
			'columnGenerated',
			'columnForeignKey',
		],
		tableConstraint: [
			'checkConstraint',
			'notNullConstraint',
			'uniqueConstraint',
			'primaryKeyConstraint',
			'exclusionConstraint',
			'foreignKeyConstraint',
		],
		partitionBound: ['hashPartitionBound', 'listPartitionBound', 'rangePartitionBound', 'defaultPartitionBound'],
		alterTableAction: [
			'addColumn',
			'alterColumnDefault',
			'alterColumnNotNull',
			'setExpression',
			'dropExpression',
			'setStatistics',
			'alterColumnOptions',
			'setStorage',
			'setCompression',
			'addIdentity',
			'setIdentity',
			'dropIdentity',
			'dropColumn',
			'alterColumnType',
			'alterColumnGenericOptions',
			'addConstraint',
			'alterConstraint',
			'validateConstraint',
			'dropConstraint',
			'setWithoutOids',
			'setCluster',
			'setPersistence',
			'setTriggerState',
			'setRuleState',
			'alterInherit',
			'setOf',
			'setOwner',
			'setAccessMethod',
			'setTablespace',
			'alterRelationOptions',
			'setReplicaIdentity',
			'setRowSecurity',
			'alterGenericOptions',
			'attachPartition',
			'detachPartition',
		],
		tableStatement: [
			'createTable',
			'createTableAs',
			'createMaterializedView',
			'createView',
			'createIndex',
			'createStatistics',
			'alterStatistics',
			'createSequence',
			'alterSequence',
			'alterTable',
			'alterTableMoveAll',
		],
		statement: ['preparableStatement', 'tableStatement', 'routineStatement', 'accessStatement', 'utilityStatement'],
		routineStatement: [
			'createFunction',
			'alterFunction',
			'dropFunction',
			'dropAggregate',
			'dropOperator',
			'dropOperatorClass',
			'dropCast',
			'dropTransform',
			'createAggregate',
			'createOperator',
			'createShellType',
			'createBaseType',
			'createCompositeType',
			'createEnumType',
			'createRangeType',
			'createTextSearchParser',
			'createTextSearchDictionary',
			'createTextSearchTemplate',
			'createTextSearchConfiguration',
			'createCollation',
			'alterCollationRefreshVersion',
			'createDomain',
			'alterDomain',
			'alterCompositeType',
			'alterTypeOptions',
			'alterEnumAddValue',
			'alterEnumRenameValue',
			'alterOperator',
			'createCast',
			'createTransform',
			'createOperatorClass',
			'createOperatorFamily',
			'alterOperatorFamilyAdd',
			'alterOperatorFamilyDrop',
			'alterTextSearchDictionary',
			'alterTextSearchConfiguration',
			'createConversion',
			'createAccessMethod',
			'createLanguage',
			'createExtension',
			'alterExtensionUpdate',
			'alterExtensionMembers',
			'createTrigger',
			'createEventTrigger',
			'alterEventTrigger',
			'createRule',
		],
		accessStatement: [
			'grant',
			'revoke',
			'grantRole',
			'revokeRole',
			'alterDefaultPrivileges',
			'createRole',
			'alterRole',
			'alterRoleSetting',
			'dropRole',
			'dropOwned',
			'reassignOwned',
			'createSchema',
			'createPolicy',
			'alterPolicy',
			'createDatabase',
			'alterDatabase',
			'alterDatabaseRefreshCollation',
			'alterDatabaseSetting',
			'dropDatabase',
			'createTablespace',
			'alterTablespace',
			'dropTablespace',
			'createForeignDataWrapper',
			'alterForeignDataWrapper',
			'createForeignServer',
			'alterForeignServer',
			'createForeignTable',
			'importForeignSchema',
			'createUserMapping',
			'alterUserMapping',
			'dropUserMapping',
			'createPublication',
			'alterPublication',
			'createSubscription',
			'alterSubscription',
			'dropSubscription',
			'securityLabel',
		],
		utilityStatement: [
			'set',
			'reset',
			'show',
			'alterSystem',
			'setConstraints',
			'transactionStatement',
			'explain',
			'copy',
			'vacuum',
			'analyze',
			'repack',
			'reindex',
			'checkpoint',
			'truncate',
			'lock',
			'refreshMaterializedView',
			'discard',
			'declareCursor',
			'fetch',
			'closeCursor',
			'prepare',
			'execute',
			'createTableAsExecute',
			'deallocate',
			'do',
			'call',
			'listen',
			'unlisten',
			'notify',
			'load',
			'waitForLsn',
			'drop',
			'comment',
			'rename',
			'alterObjectSchema',
			'alterOwner',
			'alterObjectDepends',
		],
		transactionStatement: [
			'beginTransaction',
			'commitTransaction',
			'rollbackTransaction',
			'savepoint',
			'releaseSavepoint',
			'rollbackToSavepoint',
			'prepareTransaction',
			'commitPrepared',
			'rollbackPrepared',
		],
		blockStatement: ['statement', 'functionReturn'],
		numberValue: ['integerLiteral', 'numericLiteral'],
		settingChange: ['setValue', 'setDefault', 'setFromCurrent', 'setTransaction', 'setTransactionSnapshot'],
		settingReset: ['resetSetting', 'resetAllSettings'],
		settingAction: ['settingChange', 'settingReset'],
		functionResult: ['typeName', 'returnsTable'],
		functionBody: ['functionReturn', 'atomicBlock'],
		compositeTypeAction: ['addAttribute', 'dropAttribute', 'alterAttributeType'],
		domainConstraint: ['checkConstraint', 'columnNotNull'],
		domainAction: [
			'domainSetDefault',
			'domainDropDefault',
			'domainSetNotNull',
			'domainDropNotNull',
			'domainAddConstraint',
			'domainDropConstraint',
			'domainValidateConstraint',
		],
		operatorClassItem: ['operatorClassOperator', 'operatorClassFunction', 'operatorClassStorage'],
		objectReference: [
			'objectName',
			'relation',
			'typeName',
			'functionSignature',
			'aggregateSignature',
			'operatorSignature',
			'objectMember',
			'domainConstraintReference',
			'operatorClassReference',
			'transformReference',
			'castReference',
			'largeObjectReference',
		],
		ruleAction: ['selectStatement', 'insert', 'update', 'delete', 'notify'],
		grantTarget: ['grantObjects', 'grantRoutines', 'grantLargeObjects', 'grantAllInSchemas', 'defaultPrivilegesTarget'],
		privilegeStatement: ['grant', 'revoke'],
		passwordValue: ['stringLiteral', 'nullLiteral'],
		schemaElement: ['createTable', 'createIndex', 'createSequence', 'createTrigger', 'grant', 'createView'],
		optionValue: ['integerLiteral', 'numericLiteral', 'stringLiteral'],
		publicationObject: ['publicationTable', 'publicationSchema', 'publicationAllTables', 'publicationAllSequences'],
		securityLabelObject: ['objectName', 'typeName', 'aggregateSignature', 'functionSignature', 'largeObjectReference'],
		settingValue: ['stringLiteral', 'integerLiteral', 'numericLiteral', 'nullLiteral', 'cast'],
		utilityOptionValue: ['stringLiteral', 'integerLiteral', 'numericLiteral', 'allColumns', 'utilityOptionList'],
		systemSetting: ['setValue', 'setDefault', 'settingReset'],
		explainableStatement: [
			'preparableStatement',
			'declareCursor',
			'createTableAs',
			'createTableAsExecute',
			'createMaterializedView',
			'refreshMaterializedView',
			'execute',
		],
		definitionArgument: [
			'typeName',
			'keywordArgument',
			'operatorArgument',
			'integerLiteral',
			'numericLiteral',
			'stringLiteral',
		],
		dataType: ['typeName'],
	},
	nodes: {
		allColumns,
		booleanLiteral,
		columnReference,
		integerLiteral,
		nullLiteral: {},
		numericLiteral,
		parameter,
		stringLiteral,
		windowReference,
		typeName: {
			name: 'qualifiedName',
			/** The type modifiers, such as the length of `varchar(20)` or the precision of `timestamp(3)` and `interval second(3)`. */
			modifiers: 'expression[]',
			/** One entry per array dimension: the written size, or null for `[]` and `ARRAY`. */
			arrayBounds: 'number?[]',
			isSetOf: 'boolean',
			/** The fields of an interval type, such as `dayToSecond` for `interval day to second`. */
			intervalFields: [...intervalFields, null],
			/** True for `name%TYPE`, where `name` is a column whose type is copied. */
			isColumnTypeReference: 'boolean',
		},
		bitStringLiteral: {
			/** The bits as `0` and `1` characters. `X'1F'` gives `00011111`. */
			value: 'string',
		},
		indirection: {
			base: 'expression',
			path: 'indirectionStep[]',
		},
		fieldSelection: {
			name: 'string',
		},
		allFieldsSelection: {},
		subscript: {
			index: 'expression',
		},
		slice: {
			lower: 'expression?',
			upper: 'expression?',
		},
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
		distinctFrom: sharedDistinctFrom,
		documentTest: {
			expression: 'expression',
			isNegated: 'boolean',
		},
		normalizedTest: {
			expression: 'expression',
			form: normalForm,
			isNegated: 'boolean',
		},
		jsonTest: {
			expression: 'expression',
			type: ['value', 'array', 'object', 'scalar'],
			hasUniqueKeys: 'boolean',
			isNegated: 'boolean',
		},
		like: {
			...sharedLike,
			isCaseInsensitive: 'boolean',
		},
		similarTo: {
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
		subqueryComparison: {
			expression: 'expression',
			operator: 'qualifiedName',
			quantifier: quantifier,
			query: 'selectStatement',
		},
		arrayComparison: {
			expression: 'expression',
			operator: 'qualifiedName',
			quantifier: quantifier,
			array: 'expression',
		},
		exists: sharedExists,
		scalarSubquery: sharedScalarSubquery,
		arraySubquery: {
			query: 'selectStatement',
		},
		arrayConstructor: {
			elements: 'expression[]',
		},
		row: sharedRow,
		overlaps: {
			left: 'row',
			right: 'row',
		},
		grouping: {
			arguments: 'expression[]',
		},
		case: sharedCase,
		whenClause: sharedWhenClause,
		cast: sharedCast,
		treat: {
			expression: 'expression',
			type: 'typeName',
		},
		collate: sharedCollate,
		atTimeZone: {
			expression: 'expression',
			zone: 'expression',
		},
		atLocal: {
			expression: 'expression',
		},
		default: {},
		functionCall: {
			...sharedFunctionCall,
			/** The `ORDER BY` inside the argument list. */
			orderBy: 'sortItem[]',
			filter: 'expression?',
			/** True when the last argument has `VARIADIC`. */
			isVariadic: 'boolean',
			/** The `ORDER BY` of `WITHIN GROUP (...)`. */
			withinGroup: 'sortItem[]',
			nullTreatment: ['ignoreNulls', 'respectNulls', null],
		},
		namedArgument: {
			name: 'string',
			value: 'expression',
		},
		sqlValueFunction: {
			function: sqlValueFunctionName,
			precision: 'number?',
		},
		extract: {
			field: 'string',
			source: 'expression',
		},
		overlay: {
			expression: 'expression',
			placing: 'expression',
			from: 'expression',
			for: 'expression?',
		},
		position: {
			substring: 'expression',
			string: 'expression',
		},
		substring: {
			expression: 'expression',
			from: 'expression?',
			for: 'expression?',
		},
		substringSimilar: {
			expression: 'expression',
			pattern: 'expression',
			escape: 'expression',
		},
		trim: {
			side: ['both', 'leading', 'trailing'],
			characters: 'expression?',
			arguments: 'expression[]',
		},
		coalesce: {
			arguments: 'expression[]',
		},
		greatest: {
			arguments: 'expression[]',
		},
		least: {
			arguments: 'expression[]',
		},
		nullIf: {
			left: 'expression',
			right: 'expression',
		},
		collationFor: {
			expression: 'expression',
		},
		normalize: {
			expression: 'expression',
			form: normalForm,
		},
		mergeAction: {},
		xmlConcat: {
			arguments: 'expression[]',
		},
		xmlElement: {
			name: 'string',
			attributes: 'labeledExpression[]',
			content: 'expression[]',
		},
		labeledExpression: {
			value: 'expression',
			name: 'string?',
		},
		xmlExists: {
			query: 'expression',
			document: 'expression',
		},
		xmlForest: {
			elements: 'labeledExpression[]',
		},
		xmlParse: {
			isDocument: 'boolean',
			expression: 'expression',
			isWhitespacePreserved: 'boolean',
		},
		xmlProcessingInstruction: {
			name: 'string',
			content: 'expression?',
		},
		xmlRoot: {
			expression: 'expression',
			version: 'expression?',
			standalone: ['yes', 'no', 'noValue', null],
		},
		xmlSerialize: {
			isDocument: 'boolean',
			expression: 'expression',
			type: 'typeName',
			isIndented: 'boolean',
		},
		jsonFormat: {
			encoding: 'string?',
		},
		jsonInput: {
			expression: 'expression',
			format: 'jsonFormat?',
		},
		jsonReturning: {
			type: 'typeName',
			format: 'jsonFormat?',
		},
		jsonKeyValue: {
			key: 'expression',
			value: 'jsonInput',
		},
		jsonArgument: {
			value: 'jsonInput',
			name: 'string',
		},
		jsonBehavior: {
			behavior: ['error', 'null', 'true', 'false', 'unknown', 'emptyArray', 'emptyObject', 'default'],
			/** The expression of `DEFAULT x`, or null. */
			expression: 'expression?',
		},
		jsonObject: {
			entries: 'jsonKeyValue[]',
			isAbsentOnNull: 'boolean',
			hasUniqueKeys: 'boolean',
			returning: 'jsonReturning?',
		},
		jsonArray: {
			elements: 'jsonInput[]',
			isAbsentOnNull: 'boolean',
			returning: 'jsonReturning?',
		},
		jsonArrayQuery: {
			query: 'selectStatement',
			format: 'jsonFormat?',
			returning: 'jsonReturning?',
		},
		jsonParse: {
			input: 'jsonInput',
			hasUniqueKeys: 'boolean',
		},
		jsonScalar: {
			expression: 'expression',
		},
		jsonSerialize: {
			input: 'jsonInput',
			returning: 'jsonReturning?',
		},
		jsonQuery: {
			context: 'jsonInput',
			path: 'expression',
			passing: 'jsonArgument[]',
			returning: 'jsonReturning?',
			wrapper: [...jsonWrapper, null],
			quotes: [...jsonQuotes, null],
			onEmpty: 'jsonBehavior?',
			onError: 'jsonBehavior?',
		},
		jsonValue: {
			context: 'jsonInput',
			path: 'expression',
			passing: 'jsonArgument[]',
			returning: 'jsonReturning?',
			onEmpty: 'jsonBehavior?',
			onError: 'jsonBehavior?',
		},
		jsonExists: {
			context: 'jsonInput',
			path: 'expression',
			passing: 'jsonArgument[]',
			onError: 'jsonBehavior?',
		},
		jsonObjectAggregate: {
			entry: 'jsonKeyValue',
			isAbsentOnNull: 'boolean',
			hasUniqueKeys: 'boolean',
			returning: 'jsonReturning?',
			filter: 'expression?',
			over: 'windowTarget?',
		},
		jsonArrayAggregate: {
			element: 'jsonInput',
			orderBy: 'sortItem[]',
			/** `ABSENT ON NULL` is the default. */
			isAbsentOnNull: 'boolean',
			returning: 'jsonReturning?',
			filter: 'expression?',
			over: 'windowTarget?',
		},
		sortItem: {
			...sharedSortItem,
			/** Null when not written. Postgres then puts nulls last for `asc` and first for `desc`. */
			nulls: ['first', 'last', null],
			/** A missing direction is `asc`. */
			direction: ['asc', 'desc', 'using'],
			/** The operator of `USING op`, or null. */
			usingOperator: 'qualifiedName?',
		},
		windowSpecification: sharedWindowSpecification,
		windowFrame: {
			...sharedWindowFrame,
			exclusion: frameExclusion,
			unit: ['range', 'rows', 'groups'],
		},
		frameBound: sharedFrameBound,
		windowDefinition: sharedWindowDefinition,

		insertTarget,
		select: {
			...sharedSelect,
			...selectTail,
			/** Null for no `DISTINCT` and for `ALL`. */
			distinct: 'distinct?',
			into: 'into?',
			/** True for `GROUP BY DISTINCT`. */
			isGroupByDistinct: 'boolean',
		},
		values: {
			...sharedValues,
			...selectTail,
		},
		setOperation: {
			...sharedSetOperation,
			...selectTail,
		},
		distinct: {
			on: 'expression[]',
		},
		target: sharedTarget,
		into: {
			table: 'qualifiedName',
			persistence: ['permanent', 'temporary', 'unlogged'],
		},
		with: sharedWith,
		commonTableExpression: {
			...sharedCommonTableExpression,
			materialized: ['materialized', 'notMaterialized', null],
			search: 'searchClause?',
			cycle: 'cycleClause?',
		},
		searchClause: {
			isBreadthFirst: 'boolean',
			columns: 'string[]',
			sequenceColumn: 'string',
		},
		cycleClause: {
			columns: 'string[]',
			markColumn: 'string',
			markValue: 'expression',
			markDefault: 'expression',
			pathColumn: 'string',
		},
		alias: {
			...sharedAlias,
			columns: 'string[]',
		},
		relation: {
			...sharedRelation,
			/** True for `ONLY t`: the inheritance children are not included. */
			isOnly: 'boolean',
			tableSample: 'tableSample?',
		},
		tableSample: {
			method: 'qualifiedName',
			arguments: 'expression[]',
			repeatable: 'expression?',
		},
		subquerySource: {
			...sharedSubquerySource,
			isLateral: 'boolean',
		},
		functionColumn: {
			name: 'string',
			type: 'typeName',
			collation: 'qualifiedName?',
		},
		functionSource: {
			...sharedFunctionSource,
			hasOrdinality: 'boolean',
			isLateral: 'boolean',
			columnDefinitions: 'functionColumn[]',
		},
		rowsFrom: {
			functions: 'rowsFromItem[]',
			hasOrdinality: 'boolean',
			isLateral: 'boolean',
			alias: 'alias?',
			/** The column definitions after the alias. Postgres rejects them later, in the analysis. */
			columnDefinitions: 'functionColumn[]',
		},
		rowsFromItem: {
			function: 'functionExpression',
			columnDefinitions: 'functionColumn[]',
		},
		xmlTable: {
			namespaces: 'xmlNamespace[]',
			rowExpression: 'expression',
			document: 'expression',
			columns: 'xmlTableItem[]',
			isLateral: 'boolean',
			alias: 'alias?',
		},
		xmlNamespace: {
			name: 'string?',
			uri: 'expression',
		},
		xmlTableColumn: {
			name: 'string',
			type: 'typeName',
			path: 'expression?',
			defaultValue: 'expression?',
			/** True for `NOT NULL`. `NULL` and a missing clause give false. */
			isNotNull: 'boolean',
		},
		ordinalityColumn: {
			name: 'string',
		},
		jsonTable: {
			context: 'jsonInput',
			path: 'expression',
			pathName: 'string?',
			passing: 'jsonArgument[]',
			columns: 'jsonTableColumn[]',
			onError: 'jsonBehavior?',
			isLateral: 'boolean',
			alias: 'alias?',
		},
		jsonTableValueColumn: {
			name: 'string',
			type: 'typeName',
			format: 'jsonFormat?',
			/** The string of `PATH '...'`, or null. */
			path: 'string?',
			wrapper: [...jsonWrapper, null],
			quotes: [...jsonQuotes, null],
			onEmpty: 'jsonBehavior?',
			onError: 'jsonBehavior?',
		},
		jsonTableExistsColumn: {
			name: 'string',
			type: 'typeName',
			path: 'string?',
			onError: 'jsonBehavior?',
		},
		jsonTableNestedColumns: {
			path: 'string',
			pathName: 'string?',
			columns: 'jsonTableColumn[]',
		},
		join: {
			...sharedJoin,
			joinType: ['inner', 'left', 'right', 'full', 'cross'],
			/** The alias of `USING (...) AS name`. */
			usingAlias: 'string?',
			alias: 'alias?',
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
		lockingClause: {
			strength: lockingStrength,
			tables: 'qualifiedName[]',
			waitPolicy: ['wait', 'noWait', 'skipLocked'],
		},
		assignmentTarget: {
			...sharedAssignmentTarget,
			indirection: 'indirectionStep[]',
		},
		assignment: sharedAssignment,
		multipleAssignment: sharedMultipleAssignment,
		returning: {
			...sharedReturning,
			aliases: 'returningAlias[]',
		},
		returningAlias: {
			row: ['old', 'new'],
			name: 'string',
		},
		indexElement: {
			...sharedIndexElement,
			collation: 'qualifiedName?',
			operatorClass: 'qualifiedName?',
			operatorClassOptions: 'definitionElement[]',
			nulls: ['first', 'last', null],
		},
		conflictTarget: sharedConflictTarget,
		conflictConstraint: {
			name: 'string',
		},
		onConflict: {
			...sharedOnConflict,
			target: 'conflictArbiter?',
			action: ['nothing', 'update', 'select'],
			/** The locking strength of `DO SELECT FOR ...`, or null. */
			lockingStrength: [...lockingStrength, null],
		},
		insert: {
			...sharedInsert,
			with: 'with?',
			alias: 'string?',
			returning: 'returning?',
			overriding: ['user', 'system', null],
			onConflict: 'onConflict?',
		},
		currentOf: {
			cursorName: 'string',
		},
		update: {
			...sharedUpdate,
			with: 'with?',
			table: 'relation',
			from: 'fromItem[]',
			returning: 'returning?',
			where: 'rowCondition?',
		},
		delete: {
			with: 'with?',
			table: 'relation',
			returning: 'returning?',
			using: 'fromItem[]',
			where: 'rowCondition?',
		},
		merge: {
			with: 'with?',
			target: 'relation',
			source: 'fromItem',
			condition: 'expression',
			whenClauses: 'mergeWhenClause[]',
			returning: 'returning?',
		},
		mergeWhenClause: {
			match: ['matched', 'notMatchedBySource', 'notMatchedByTarget'],
			condition: 'expression?',
			action: 'mergeOperation',
		},
		mergeUpdate: {
			assignments: 'setItem[]',
		},
		mergeDelete: {},
		mergeInsert: {
			columns: 'assignmentTarget[]',
			overriding: ['user', 'system', null],
			/** The values, or null for `DEFAULT VALUES`. */
			values: 'expression[]?',
		},
		mergeDoNothing: {},

		columnDefinition: {
			...sharedColumnDefinition,
			/** The storage mode as written, such as `plain`. `STORAGE DEFAULT` is `default`. */
			storage: 'string?',
			/** The compression method as written. `COMPRESSION DEFAULT` is `default`. */
			compression: 'string?',
			/** The foreign-data wrapper options of `OPTIONS (name 'value', ...)`. */
			options: 'definitionElement[]',
			generated: 'columnGenerated?',
			identity: 'columnIdentity?',
			checks: 'columnCheck[]',
			unique: 'columnUnique?',
			references: 'columnForeignKey[]',
		},
		columnNotNull: {
			name: 'string?',
			/** False for `NO INHERIT`. */
			isInheritable: 'boolean',
		},
		columnNull: {
			name: 'string?',
		},
		columnUnique: {
			name: 'string?',
			/** False for `NULLS NOT DISTINCT`. */
			areNullsDistinct: 'boolean',
			options: 'definitionElement[]',
			indexTablespace: 'string?',
			deferral: constraintDeferral,
		},
		columnPrimaryKey: {
			name: 'string?',
			options: 'definitionElement[]',
			indexTablespace: 'string?',
			deferral: constraintDeferral,
		},
		columnCheck: {
			...sharedColumnCheck,
			/** False for `NO INHERIT`. */
			isInheritable: 'boolean',
			/** False for `NOT ENFORCED`. */
			isEnforced: 'boolean',
		},
		columnDefault: {
			...sharedColumnDefault,
			name: 'string?',
		},
		columnIdentity: {
			name: 'string?',
			generation: identityGeneration,
			options: 'sequenceOptions?',
		},
		columnGenerated: {
			...sharedColumnGenerated,
			name: 'string?',
		},
		columnForeignKey: {
			...sharedColumnForeignKey,
			name: 'string?',
			columns: 'string[]',
			match: foreignKeyMatch,
			/** The columns of `ON DELETE SET NULL (columns)` and `ON DELETE SET DEFAULT (columns)`. */
			onDeleteColumns: 'string[]',
			deferral: constraintDeferral,
			/** False for `NOT ENFORCED`. */
			isEnforced: 'boolean',
		},
		checkConstraint: {
			...sharedCheckConstraint,
			/** False for `NO INHERIT`. */
			isInheritable: 'boolean',
			/** False for `NOT ENFORCED`. */
			isEnforced: 'boolean',
			/** False for `NOT VALID` and for `NOT ENFORCED`, which implies it. */
			isValidated: 'boolean',
		},
		notNullConstraint: {
			name: 'string?',
			column: 'string',
			isInheritable: 'boolean',
			isValidated: 'boolean',
		},
		uniqueConstraint: {
			name: 'string?',
			areNullsDistinct: 'boolean',
			columns: 'string[]',
			/** True for `WITHOUT OVERLAPS` after the last column. */
			isWithoutOverlaps: 'boolean',
			include: 'string[]',
			options: 'definitionElement[]',
			indexTablespace: 'string?',
			/** The index of `USING INDEX name`. The columns are then empty. */
			existingIndex: 'string?',
			deferral: constraintDeferral,
		},
		primaryKeyConstraint: {
			name: 'string?',
			columns: 'string[]',
			isWithoutOverlaps: 'boolean',
			include: 'string[]',
			options: 'definitionElement[]',
			indexTablespace: 'string?',
			existingIndex: 'string?',
			deferral: constraintDeferral,
		},
		exclusionElement: {
			element: 'indexElement',
			operator: 'qualifiedName',
		},
		exclusionConstraint: {
			name: 'string?',
			accessMethod: 'string',
			elements: 'exclusionElement[]',
			include: 'string[]',
			options: 'definitionElement[]',
			indexTablespace: 'string?',
			where: 'expression?',
			deferral: constraintDeferral,
		},
		foreignKeyConstraint: {
			name: 'string?',
			columns: 'string[]',
			/** The column of `PERIOD column` after the columns. */
			periodColumn: 'string?',
			referencedTable: 'qualifiedName',
			referencedColumns: 'string[]',
			referencedPeriodColumn: 'string?',
			match: foreignKeyMatch,
			onUpdate: referentialAction,
			onDelete: referentialAction,
			onDeleteColumns: 'string[]',
			deferral: constraintDeferral,
			isEnforced: 'boolean',
			isValidated: 'boolean',
		},
		tableLike: {
			table: 'qualifiedName',
			including: { listOf: tableLikeOption },
		},
		hashPartitionBound: {
			modulus: 'number',
			remainder: 'number',
		},
		listPartitionBound: {
			values: 'expression[]',
		},
		rangePartitionBound: {
			from: 'expression[]',
			to: 'expression[]',
		},
		defaultPartitionBound: {},
		partitionElement: {
			/** The column name, or null for an expression. */
			column: 'string?',
			expression: 'expression?',
			collation: 'qualifiedName?',
			operatorClass: 'qualifiedName?',
		},
		partitionSpecification: {
			strategy: ['list', 'range', 'hash'],
			elements: 'partitionElement[]',
		},
		sequenceOptions: {
			...sharedSequenceOptions,
			/** `LOGGED` or `UNLOGGED`. */
			persistence: ['logged', 'unlogged', null],
		},
		createTable: {
			...sharedCreateTable,
			likes: 'tableLike[]',
			persistence: relationPersistence,
			/** The type of `OF type`. */
			ofType: 'qualifiedName?',
			/** The parent of `PARTITION OF parent`. */
			partitionOf: 'qualifiedName?',
			/** The bound of `PARTITION OF parent`. */
			partitionBound: 'partitionBound?',
			inherits: 'qualifiedName[]',
			partitionBy: 'partitionSpecification?',
			accessMethod: 'string?',
			options: 'definitionElement[]',
			onCommit: [...onCommitAction, null],
			tablespace: 'string?',
		},
		createTableAs: {
			...sharedCreateTableAs,
			persistence: relationPersistence,
			columns: 'string[]',
			accessMethod: 'string?',
			options: 'definitionElement[]',
			onCommit: [...onCommitAction, null],
			tablespace: 'string?',
			/** False for `WITH NO DATA`. `WITH DATA` and a missing clause are true. */
			hasData: 'boolean',
		},
		createMaterializedView: {
			name: 'qualifiedName',
			isUnlogged: 'boolean',
			hasIfNotExists: 'boolean',
			columns: 'string[]',
			accessMethod: 'string?',
			options: 'definitionElement[]',
			tablespace: 'string?',
			query: 'selectStatement',
			hasData: 'boolean',
		},
		createView: {
			...sharedCreateView,
			hasOrReplace: 'boolean',
			persistence: relationPersistence,
			isRecursive: 'boolean',
			options: 'definitionElement[]',
			checkOption: ['cascaded', 'local', null],
		},
		createIndex: {
			...sharedCreateIndex,
			hasIfNotExists: 'boolean',
			where: 'expression?',
			isConcurrent: 'boolean',
			name: 'string?',
			isOnly: 'boolean',
			accessMethod: 'string',
			include: 'indexElement[]',
			areNullsDistinct: 'boolean',
			options: 'definitionElement[]',
			tablespace: 'string?',
		},
		statisticsElement: {
			column: 'string?',
			expression: 'expression?',
		},
		createStatistics: {
			name: 'qualifiedName?',
			hasIfNotExists: 'boolean',
			/** The statistics kinds as written, such as `ndistinct`. */
			statisticsKinds: 'string[]',
			elements: 'statisticsElement[]',
			from: 'fromItem[]',
		},
		alterStatistics: {
			name: 'qualifiedName',
			hasIfExists: 'boolean',
			target: 'number?',
		},
		createSequence: {
			name: 'qualifiedName',
			persistence: relationPersistence,
			hasIfNotExists: 'boolean',
			options: 'sequenceOptions?',
		},
		alterSequence: {
			name: 'qualifiedName',
			hasIfExists: 'boolean',
			options: 'sequenceOptions',
		},
		alterTable: {
			objectType: alterTableObjectType,
			name: 'qualifiedName',
			/** True for `ONLY name`, which only TABLE and FOREIGN TABLE accept. */
			isOnly: 'boolean',
			hasIfExists: 'boolean',
			actions: 'alterTableAction[]',
		},
		alterTableMoveAll: {
			objectType: ['table', 'index', 'materializedView'],
			tablespace: 'string',
			roles: 'roleSpecification[]',
			newTablespace: 'string',
			isNoWait: 'boolean',
		},
		addColumn: {
			hasIfNotExists: 'boolean',
			column: 'columnDefinition',
		},
		alterColumnDefault: {
			column: 'string',
			expression: 'expression?',
		},
		alterColumnNotNull: {
			column: 'string',
			isNotNull: 'boolean',
		},
		setExpression: {
			column: 'string',
			expression: 'expression',
		},
		dropExpression: {
			column: 'string',
			hasIfExists: 'boolean',
		},
		setStatistics: {
			column: 'string?',
			columnNumber: 'number?',
			target: 'number?',
		},
		alterColumnOptions: {
			column: 'string',
			isReset: 'boolean',
			options: 'definitionElement[]',
		},
		setStorage: {
			column: 'string',
			storage: 'string',
		},
		setCompression: {
			column: 'string',
			compression: 'string',
		},
		addIdentity: {
			column: 'string',
			generation: identityGeneration,
			options: 'sequenceOptions?',
		},
		setIdentity: {
			column: 'string',
			/** The value of `SET GENERATED`, or null. */
			generation: [...identityGeneration, null],
			options: 'sequenceOptions',
		},
		dropIdentity: {
			column: 'string',
			hasIfExists: 'boolean',
		},
		dropColumn: {
			column: 'string',
			hasIfExists: 'boolean',
			/** `RESTRICT` and a missing clause are both `restrict`. */
			behavior: ['cascade', 'restrict'],
		},
		alterColumnType: {
			column: 'string',
			type: 'typeName',
			collation: 'qualifiedName?',
			using: 'expression?',
		},
		genericOptionChange: {
			action: ['add', 'set', 'drop'],
			name: 'string',
			value: 'stringLiteral?',
		},
		alterColumnGenericOptions: {
			column: 'string',
			options: 'genericOptionChange[]',
		},
		addConstraint: {
			constraint: 'tableConstraint',
		},
		alterConstraint: {
			name: 'string',
			deferral: [...constraintDeferral, null],
			isEnforced: 'boolean?',
			/** True for `INHERIT`, false for `NO INHERIT`. */
			isInheritable: 'boolean?',
		},
		validateConstraint: {
			name: 'string',
		},
		dropConstraint: {
			name: 'string',
			hasIfExists: 'boolean',
			/** `RESTRICT` and a missing clause are both `restrict`. */
			behavior: ['cascade', 'restrict'],
		},
		setWithoutOids: {},
		setCluster: {
			index: 'string?',
		},
		setPersistence: {
			persistence: ['logged', 'unlogged'],
		},
		setTriggerState: {
			firing: triggerFiring,
			/** `all` and `user` are the keywords `ALL` and `USER`. */
			selection: ['named', 'all', 'user'],
			/** The trigger name, or null for `ALL` and `USER`. */
			trigger: 'string?',
		},
		setRuleState: {
			firing: triggerFiring,
			rule: 'string',
		},
		alterInherit: {
			isRemoved: 'boolean',
			parent: 'qualifiedName',
		},
		setOf: {
			type: 'qualifiedName?',
		},
		setOwner: {
			owner: 'roleSpecification',
		},
		setAccessMethod: {
			accessMethod: 'string?',
		},
		setTablespace: {
			tablespace: 'string',
		},
		alterRelationOptions: {
			isReset: 'boolean',
			options: 'definitionElement[]',
		},
		setReplicaIdentity: {
			identity: ['nothing', 'full', 'default', 'index'],
			index: 'string?',
		},
		setRowSecurity: {
			setting: ['enable', 'disable', 'force', 'noForce'],
		},
		alterGenericOptions: {
			options: 'genericOptionChange[]',
		},
		attachPartition: {
			partition: 'qualifiedName',
			bound: 'partitionBound?',
		},
		detachPartition: {
			partition: 'qualifiedName',
			mode: ['concurrently', 'finalize', null],
		},

		functionParameter: {
			name: 'string?',
			mode: [...functionParameterMode, null],
			type: 'typeName',
			defaultValue: 'expression?',
		},
		functionSignature: {
			name: 'qualifiedName',
			/** Null when the name has no parentheses, so any argument list matches. `f()` gives an empty list. */
			parameters: 'functionParameter[]?',
		},
		aggregateSignature: {
			name: 'qualifiedName',
			parameters: 'functionParameter[]',
			orderedParameters: 'functionParameter[]',
		},
		operatorSignature: {
			name: 'qualifiedName',
			leftType: 'typeName?',
			rightType: 'typeName?',
		},
		functionDefinition: {
			definition: 'string',
			linkSymbol: 'string?',
		},
		functionReturn: {
			value: 'expression',
		},
		atomicBlock: {
			statements: 'blockStatement[]',
		},
		returnsTable: {
			columns: 'functionParameter[]',
		},
		createFunction: {
			...functionOptions,
			isProcedure: 'boolean',
			hasOrReplace: 'boolean',
			name: 'qualifiedName',
			parameters: 'functionParameter[]',
			/** Null when there is no `RETURNS` clause. */
			returns: 'functionResult?',
			/** `LANGUAGE name`. `LANGUAGE 'name'` gives the same name. */
			language: 'string?',
			/** The types of `TRANSFORM FOR TYPE t, ...`. */
			transforms: 'typeName[]',
			isWindow: 'boolean',
			definition: 'functionDefinition?',
			/** The SQL-standard body. Null when there is none, for example when the body is a string in `AS`. */
			body: 'functionBody?',
		},
		alterFunction: {
			...functionOptions,
			objectType: ['function', 'procedure', 'routine'],
			function: 'functionSignature',
		},
		dropFunction: {
			objectType: ['function', 'procedure', 'routine'],
			hasIfExists: 'boolean',
			functions: 'functionSignature[]',
			behavior: ['cascade', 'restrict'],
		},
		dropAggregate: {
			hasIfExists: 'boolean',
			aggregates: 'aggregateSignature[]',
			behavior: ['cascade', 'restrict'],
		},
		dropOperator: {
			hasIfExists: 'boolean',
			operators: 'operatorSignature[]',
			behavior: ['cascade', 'restrict'],
		},
		dropOperatorClass: {
			isFamily: 'boolean',
			hasIfExists: 'boolean',
			operatorClass: 'operatorClassReference',
			behavior: ['cascade', 'restrict'],
		},
		dropCast: {
			hasIfExists: 'boolean',
			cast: 'castReference',
			behavior: ['cascade', 'restrict'],
		},
		dropTransform: {
			hasIfExists: 'boolean',
			transform: 'transformReference',
			behavior: ['cascade', 'restrict'],
		},
		createAggregate: {
			hasOrReplace: 'boolean',
			isOldStyle: 'boolean',
			name: 'qualifiedName',
			parameters: 'functionParameter[]',
			orderedParameters: 'functionParameter[]',
			options: 'definitionElement[]',
		},
		createOperator: {
			name: 'qualifiedName',
			options: 'definitionElement[]',
		},
		createShellType: {
			name: 'qualifiedName',
		},
		createBaseType: {
			name: 'qualifiedName',
			options: 'definitionElement[]',
		},
		createCompositeType: {
			name: 'qualifiedName',
			attributes: 'functionColumn[]',
		},
		createEnumType: {
			name: 'qualifiedName',
			labels: 'string[]',
		},
		createRangeType: {
			name: 'qualifiedName',
			options: 'definitionElement[]',
		},
		createTextSearchParser: {
			name: 'qualifiedName',
			options: 'definitionElement[]',
		},
		createTextSearchDictionary: {
			name: 'qualifiedName',
			options: 'definitionElement[]',
		},
		createTextSearchTemplate: {
			name: 'qualifiedName',
			options: 'definitionElement[]',
		},
		createTextSearchConfiguration: {
			name: 'qualifiedName',
			options: 'definitionElement[]',
		},
		createCollation: {
			hasIfNotExists: 'boolean',
			name: 'qualifiedName',
			options: 'definitionElement[]',
			/** The collation of `FROM collation`, or null. */
			copiedFrom: 'qualifiedName?',
		},
		alterCollationRefreshVersion: {
			name: 'qualifiedName',
		},
		addAttribute: {
			attribute: 'functionColumn',
			behavior: ['cascade', 'restrict'],
		},
		dropAttribute: {
			hasIfExists: 'boolean',
			name: 'string',
			behavior: ['cascade', 'restrict'],
		},
		alterAttributeType: {
			name: 'string',
			type: 'typeName',
			collation: 'qualifiedName?',
			behavior: ['cascade', 'restrict'],
		},
		alterCompositeType: {
			name: 'qualifiedName',
			actions: 'compositeTypeAction[]',
		},
		alterTypeOptions: {
			name: 'qualifiedName',
			options: 'definitionElement[]',
		},
		alterEnumAddValue: {
			name: 'qualifiedName',
			hasIfNotExists: 'boolean',
			label: 'string',
			/** Null when the label goes to the end. */
			position: ['before', 'after', null],
			neighbor: 'string?',
		},
		alterEnumRenameValue: {
			name: 'qualifiedName',
			oldLabel: 'string',
			newLabel: 'string',
		},
		createDomain: {
			name: 'qualifiedName',
			type: 'typeName',
			collation: 'qualifiedName?',
			default: 'columnDefault?',
			notNull: 'columnNotNull?',
			explicitNull: 'columnNull?',
			checks: 'columnCheck[]',
		},
		domainSetDefault: {
			expression: 'expression',
		},
		domainDropDefault: {},
		domainSetNotNull: {},
		domainDropNotNull: {},
		domainAddConstraint: {
			constraint: 'domainConstraint',
		},
		domainDropConstraint: {
			hasIfExists: 'boolean',
			name: 'string',
			behavior: ['cascade', 'restrict'],
		},
		domainValidateConstraint: {
			name: 'string',
		},
		alterDomain: {
			name: 'qualifiedName',
			action: 'domainAction',
		},
		alterOperator: {
			operator: 'operatorSignature',
			options: 'definitionElement[]',
		},
		createCast: {
			cast: 'castReference',
			/** `binary` for `WITHOUT FUNCTION`. */
			method: ['function', 'binary', 'inOut'],
			function: 'functionSignature?',
			/** `explicit` when no `AS` clause is written. */
			context: ['implicit', 'assignment', 'explicit'],
		},
		createTransform: {
			hasOrReplace: 'boolean',
			transform: 'transformReference',
			fromSql: 'functionSignature?',
			toSql: 'functionSignature?',
		},
		operatorClassOperator: {
			/** The strategy number. */
			number: 'number',
			operator: 'qualifiedName',
			/** The operand types, with null for `NONE`. Null when no types are written. */
			operandTypes: 'typeName?[]?',
			/** The operator family of `FOR ORDER BY family`. `FOR SEARCH` and no clause give null. */
			orderFamily: 'qualifiedName?',
		},
		operatorClassFunction: {
			/** The support function number. */
			number: 'number',
			/** The types in parentheses before the function. */
			operandTypes: 'typeName[]',
			function: 'functionSignature',
		},
		operatorClassStorage: {
			type: 'typeName',
		},
		operatorFamilyDropItem: {
			itemType: ['operator', 'function'],
			number: 'number',
			operandTypes: 'typeName[]',
		},
		createOperatorClass: {
			name: 'qualifiedName',
			isDefault: 'boolean',
			type: 'typeName',
			accessMethod: 'string',
			family: 'qualifiedName?',
			items: 'operatorClassItem[]',
		},
		createOperatorFamily: {
			operatorFamily: 'operatorClassReference',
		},
		alterOperatorFamilyAdd: {
			operatorFamily: 'operatorClassReference',
			items: 'operatorClassItem[]',
		},
		alterOperatorFamilyDrop: {
			operatorFamily: 'operatorClassReference',
			items: 'operatorFamilyDropItem[]',
		},
		alterTextSearchDictionary: {
			name: 'qualifiedName',
			options: 'definitionElement[]',
		},
		alterTextSearchConfiguration: {
			name: 'qualifiedName',
			action: ['addMapping', 'alterMapping', 'replaceDictionary', 'dropMapping'],
			/** The token types after `FOR`. `replaceDictionary` without `FOR` has an empty list. */
			tokenTypes: 'string[]',
			/** The dictionaries after `WITH`. For `replaceDictionary` it is the one new dictionary. */
			dictionaries: 'qualifiedName[]',
			/** The old dictionary of `replaceDictionary`, or null. */
			replacedDictionary: 'qualifiedName?',
			hasIfExists: 'boolean',
		},
		createConversion: {
			isDefault: 'boolean',
			name: 'qualifiedName',
			sourceEncoding: 'string',
			targetEncoding: 'string',
			function: 'qualifiedName',
		},
		createAccessMethod: {
			name: 'string',
			accessMethodType: ['index', 'table'],
			handler: 'qualifiedName',
		},
		createLanguage: {
			hasOrReplace: 'boolean',
			isTrusted: 'boolean',
			name: 'string',
			handler: 'qualifiedName',
			inlineHandler: 'qualifiedName?',
			validator: 'qualifiedName?',
		},
		createExtension: {
			hasIfNotExists: 'boolean',
			name: 'string',
			schema: 'string?',
			version: 'string?',
			hasCascade: 'boolean',
		},
		alterExtensionUpdate: {
			name: 'string',
			version: 'string?',
		},
		alterExtensionMembers: {
			name: 'string',
			action: ['add', 'drop'],
			objectType: objectType,
			member: 'objectReference',
		},
		triggerTransition: {
			row: ['old', 'new'],
			isTable: 'boolean',
			name: 'string',
		},
		createTrigger: {
			...sharedCreateTrigger,
			timing: ['before', 'after', 'insteadOf'],
			/** The columns of `UPDATE OF columns`. */
			updateColumns: 'string[]',
			when: 'expression?',
			hasOrReplace: 'boolean',
			isConstraint: 'boolean',
			name: 'string',
			/** The events in the order insert, update, delete, truncate, whatever the written order. */
			events: { listOf: triggerEvent },
			transitions: 'triggerTransition[]',
			/** False for `FOR EACH STATEMENT` and for no `FOR` clause. */
			isForEachRow: 'boolean',
			function: 'qualifiedName',
			/** The arguments as strings, as Postgres passes them: `f(0x10)` gives `'16'`. */
			arguments: 'string[]',
			/** The table of `FROM table` of a constraint trigger. */
			referencedTable: 'qualifiedName?',
			/** The deferral of a constraint trigger. A plain trigger is `notDeferrable`. */
			deferral: constraintDeferral,
		},
		eventTriggerCondition: {
			variable: 'string',
			values: 'string[]',
		},
		createEventTrigger: {
			name: 'string',
			event: 'string',
			conditions: 'eventTriggerCondition[]',
			function: 'qualifiedName',
		},
		alterEventTrigger: {
			name: 'string',
			firing: ['origin', 'replica', 'always', 'disabled'],
		},
		createRule: {
			hasOrReplace: 'boolean',
			name: 'string',
			event: ['select', 'insert', 'update', 'delete'],
			table: 'qualifiedName',
			where: 'expression?',
			/** False for `ALSO` and for no keyword. */
			isInstead: 'boolean',
			/** The statements. `NOTHING` and `()` give an empty list, and empty statements are not in the list. */
			actions: 'ruleAction[]',
		},

		roleSpecification: {
			roleType: ['name', 'public', 'currentRole', 'currentUser', 'sessionUser'],
			/** The role name for `name`, otherwise null. */
			name: 'string?',
		},
		privilege: {
			name: 'string?',
			columns: 'string[]',
		},
		grantObjects: {
			objectType: grantObjectType,
			names: 'qualifiedName[]',
		},
		grantRoutines: {
			routineType: ['function', 'procedure', 'routine'],
			routines: 'functionSignature[]',
		},
		grantLargeObjects: {
			ids: 'numberValue[]',
		},
		grantAllInSchemas: {
			objectType: ['table', 'sequence', 'function', 'procedure', 'routine'],
			schemas: 'string[]',
		},
		defaultPrivilegesTarget: {
			objectType: ['table', 'function', 'sequence', 'type', 'schema', 'largeObject'],
		},
		grant: {
			/** `ALL` and `ALL PRIVILEGES` give one privilege with the name null. */
			privileges: 'privilege[]',
			target: 'grantTarget',
			grantees: 'roleSpecification[]',
			/** True for `WITH GRANT OPTION`. */
			hasGrantOption: 'boolean',
			grantedBy: 'roleSpecification?',
		},
		revoke: {
			/** True for `REVOKE GRANT OPTION FOR`: only the grant option is revoked. */
			isGrantOptionFor: 'boolean',
			privileges: 'privilege[]',
			target: 'grantTarget',
			grantees: 'roleSpecification[]',
			grantedBy: 'roleSpecification?',
			behavior: ['cascade', 'restrict'],
		},
		roleGrantOption: {
			name: 'string',
			isEnabled: 'boolean',
		},
		grantRole: {
			roles: 'privilege[]',
			grantees: 'roleSpecification[]',
			options: 'roleGrantOption[]',
			grantedBy: 'roleSpecification?',
		},
		revokeRole: {
			roles: 'privilege[]',
			grantees: 'roleSpecification[]',
			options: 'roleGrantOption[]',
			grantedBy: 'roleSpecification?',
			behavior: ['cascade', 'restrict'],
		},
		alterDefaultPrivileges: {
			/** The roles of `FOR ROLE` or `FOR USER`. Empty without the clause. */
			roles: 'roleSpecification[]',
			/** The schemas of `IN SCHEMA`. Empty without the clause. */
			schemas: 'string[]',
			action: 'privilegeStatement',
		},
		createRole: {
			...roleOptions,
			name: 'string',
		},
		alterRole: {
			...roleOptions,
			role: 'roleSpecification',
			memberAction: ['add', 'remove'],
		},
		alterRoleSetting: {
			role: 'roleSpecification?',
			database: 'string?',
			setting: 'settingAction',
		},
		dropRole: {
			hasIfExists: 'boolean',
			roles: 'roleSpecification[]',
		},
		dropOwned: {
			roles: 'roleSpecification[]',
			behavior: ['cascade', 'restrict'],
		},
		reassignOwned: {
			roles: 'roleSpecification[]',
			newRole: 'roleSpecification',
		},
		createSchema: {
			name: 'string?',
			authorization: 'roleSpecification?',
			hasIfNotExists: 'boolean',
			elements: 'schemaElement[]',
		},
		createPolicy: {
			name: 'string',
			table: 'qualifiedName',
			isPermissive: 'boolean',
			command: ['all', 'select', 'insert', 'update', 'delete'],
			roles: 'roleSpecification[]',
			using: 'expression?',
			withCheck: 'expression?',
		},
		alterPolicy: {
			name: 'string',
			table: 'qualifiedName',
			roles: 'roleSpecification[]',
			using: 'expression?',
			withCheck: 'expression?',
		},
		databaseOption: {
			name: 'string',
			value: 'optionValue?',
		},
		createDatabase: {
			name: 'string',
			options: 'databaseOption[]',
		},
		alterDatabase: {
			name: 'string',
			options: 'databaseOption[]',
		},
		alterDatabaseRefreshCollation: {
			name: 'string',
		},
		alterDatabaseSetting: {
			name: 'string',
			setting: 'settingAction',
		},
		dropDatabase: {
			name: 'string',
			hasIfExists: 'boolean',
			isForced: 'boolean',
		},
		createTablespace: {
			name: 'string',
			owner: 'roleSpecification?',
			location: 'string',
			options: 'definitionElement[]',
		},
		alterTablespace: {
			name: 'string',
			action: ['set', 'reset'],
			options: 'definitionElement[]',
		},
		dropTablespace: {
			name: 'string',
			hasIfExists: 'boolean',
		},
		foreignDataWrapperFunction: {
			function: 'qualifiedName?',
		},
		createForeignDataWrapper: {
			...foreignDataWrapperFunctions,
			name: 'string',
			options: 'definitionElement[]',
		},
		alterForeignDataWrapper: {
			...foreignDataWrapperFunctions,
			name: 'string',
			options: 'genericOptionChange[]',
		},
		createForeignServer: {
			name: 'string',
			hasIfNotExists: 'boolean',
			serverType: 'string?',
			version: 'string?',
			wrapper: 'string',
			options: 'definitionElement[]',
		},
		alterForeignServer: {
			name: 'string',
			hasVersion: 'boolean',
			version: 'string?',
			options: 'genericOptionChange[]',
		},
		createForeignTable: {
			name: 'qualifiedName',
			hasIfNotExists: 'boolean',
			columns: 'columnDefinition[]',
			constraints: 'tableConstraint[]',
			likes: 'tableLike[]',
			inherits: 'qualifiedName[]',
			partitionOf: 'qualifiedName?',
			partitionBound: 'partitionBound?',
			server: 'string',
			options: 'definitionElement[]',
		},
		importForeignSchema: {
			remoteSchema: 'string',
			/** `all` when there is no `LIMIT TO` or `EXCEPT`. */
			qualification: ['all', 'limitTo', 'except'],
			tables: 'relation[]',
			server: 'string',
			localSchema: 'string',
			options: 'definitionElement[]',
		},
		createUserMapping: {
			user: 'roleSpecification',
			server: 'string',
			hasIfNotExists: 'boolean',
			options: 'definitionElement[]',
		},
		alterUserMapping: {
			user: 'roleSpecification',
			server: 'string',
			options: 'genericOptionChange[]',
		},
		dropUserMapping: {
			user: 'roleSpecification',
			server: 'string',
			hasIfExists: 'boolean',
		},
		publicationTable: {
			name: 'qualifiedName',
			isOnly: 'boolean',
			columns: 'string[]',
			where: 'expression?',
		},
		publicationSchema: {
			name: 'string?',
		},
		publicationAllTables: {
			exceptTables: 'publicationTable[]',
		},
		publicationAllSequences: {},
		createPublication: {
			name: 'string',
			objects: 'publicationObject[]',
			options: 'definitionElement[]',
		},
		alterPublication: {
			name: 'string',
			action: ['setOptions', 'add', 'set', 'drop'],
			objects: 'publicationObject[]',
			options: 'definitionElement[]',
		},
		createSubscription: {
			name: 'string',
			connection: 'string?',
			server: 'string?',
			publications: 'string[]',
			options: 'definitionElement[]',
		},
		alterSubscription: {
			name: 'string',
			action: [
				'setOptions',
				'connection',
				'server',
				'refreshPublication',
				'refreshSequences',
				'addPublication',
				'dropPublication',
				'setPublication',
				'enable',
				'disable',
				'skip',
			],
			connection: 'string?',
			server: 'string?',
			publications: 'string[]',
			options: 'definitionElement[]',
		},
		dropSubscription: {
			name: 'string',
			hasIfExists: 'boolean',
			behavior: ['cascade', 'restrict'],
		},
		securityLabel: {
			provider: 'string?',
			objectType: objectType,
			object: 'securityLabelObject',
			label: 'string?',
		},

		objectName,
		releaseSavepoint,
		rollbackToSavepoint,
		savepoint,
		setValue: {
			name: 'qualifiedName',
			values: 'settingValue[]',
		},
		setDefault: {
			name: 'qualifiedName',
		},
		setFromCurrent: {
			name: 'qualifiedName',
		},
		setTransaction: {
			...transactionModes,
			isSessionDefault: 'boolean',
		},
		setTransactionSnapshot: {
			snapshot: 'string',
		},
		resetSetting: {
			name: 'qualifiedName',
		},
		resetAllSettings: {},
		objectMember: {
			name: 'string',
			relation: 'relation',
		},
		domainConstraintReference: {
			name: 'string',
			domain: 'qualifiedName',
		},
		operatorClassReference: {
			name: 'qualifiedName',
			accessMethod: 'string',
		},
		transformReference: {
			type: 'typeName',
			language: 'string',
		},
		castReference: {
			source: 'typeName',
			target: 'typeName',
		},
		largeObjectReference: {
			id: 'numberValue',
		},
		utilityOption: {
			name: 'string',
			/** Null when the option has no value. */
			value: 'utilityOptionValue?',
		},
		utilityOptionList: {
			values: 'stringLiteral[]',
		},
		set: {
			isLocal: 'boolean',
			setting: 'settingChange',
		},
		reset: {
			setting: 'settingReset',
		},
		show: {
			name: 'qualifiedName',
		},
		alterSystem: {
			setting: 'systemSetting',
		},
		setConstraints: {
			/** The constraints, or an empty list for `ALL`. */
			constraints: 'qualifiedName[]',
			isDeferred: 'boolean',
		},
		beginTransaction: transactionModes,
		commitTransaction: {
			isChained: 'boolean',
		},
		rollbackTransaction: {
			isChained: 'boolean',
		},
		prepareTransaction: {
			transactionId: 'string',
		},
		commitPrepared: {
			transactionId: 'string',
		},
		rollbackPrepared: {
			transactionId: 'string',
		},
		explain: {
			...sharedExplain,
			options: 'utilityOption[]',
		},
		copy: {
			relation: 'relation?',
			columns: 'string[]',
			query: 'preparableStatement?',
			isFrom: 'boolean',
			isProgram: 'boolean',
			/** The file name or the program, or null for `STDIN` and `STDOUT`. */
			fileName: 'string?',
			options: 'utilityOption[]',
			where: 'expression?',
		},
		vacuumRelation: {
			relation: 'relation',
			columns: 'string[]',
		},
		vacuum: {
			options: 'utilityOption[]',
			relations: 'vacuumRelation[]',
		},
		analyze: {
			options: 'utilityOption[]',
			relations: 'vacuumRelation[]',
		},
		repack: {
			command: ['repack', 'cluster'],
			options: 'utilityOption[]',
			relation: 'relation?',
			columns: 'string[]',
			indexName: 'string?',
			/** True for `USING INDEX` of REPACK, and always true for CLUSTER. */
			usesIndex: 'boolean',
		},
		reindex: {
			target: ['index', 'table', 'schema', 'database', 'system'],
			options: 'utilityOption[]',
			/** The index or table of `INDEX` and `TABLE`. */
			relation: 'relation?',
			/** The name of `SCHEMA`, `DATABASE` and `SYSTEM`. It is optional for `DATABASE` and `SYSTEM`. */
			name: 'string?',
		},
		checkpoint: {
			options: 'utilityOption[]',
		},
		truncate: {
			relations: 'relation[]',
			restartsIdentity: 'boolean',
			behavior: ['cascade', 'restrict'],
		},
		lock: {
			relations: 'relation[]',
			mode: lockMode,
			/** `noWait` for `NOWAIT`. */
			waitPolicy: ['wait', 'noWait'],
		},
		refreshMaterializedView: {
			isConcurrent: 'boolean',
			relation: 'relation',
			/** False for `WITH NO DATA`. `WITH DATA` and a missing clause are true. */
			hasData: 'boolean',
		},
		discard: {
			target: ['all', 'plans', 'sequences', 'temporary'],
		},
		declareCursor: {
			name: 'string',
			/**
			 * Each written option once, in the order of the type `CursorOption`, as the flags of Postgres.
			 * The grammar accepts `SCROLL` with `NO SCROLL`, which Postgres rejects later.
			 */
			options: { listOf: cursorOption },
			isHold: 'boolean',
			query: 'selectStatement',
		},
		fetch: {
			isMove: 'boolean',
			direction: ['forward', 'backward', 'absolute', 'relative'],
			/** The row count, or the position for `absolute` and `relative`. Null for `ALL`. */
			count: 'number?',
			cursorName: 'string',
		},
		closeCursor: {
			name: 'string?',
		},
		prepare: {
			name: 'string',
			parameterTypes: 'typeName[]',
			statement: 'preparableStatement',
		},
		execute: {
			name: 'string',
			parameters: 'expression[]',
		},
		createTableAsExecute: {
			name: 'qualifiedName',
			persistence: relationPersistence,
			hasIfNotExists: 'boolean',
			columns: 'string[]',
			accessMethod: 'string?',
			options: 'definitionElement[]',
			onCommit: [...onCommitAction, null],
			tablespace: 'string?',
			execute: 'execute',
			/** False for `WITH NO DATA`. `WITH DATA` and a missing clause are true. */
			hasData: 'boolean',
		},
		deallocate: {
			name: 'string?',
		},
		do: {
			bodies: 'string[]',
			languages: 'string[]',
		},
		call: {
			function: 'functionCall',
		},
		listen: {
			channel: 'string',
		},
		unlisten: {
			channel: 'string?',
		},
		notify: {
			channel: 'string',
			payload: 'string?',
		},
		load: {
			fileName: 'string',
		},
		waitForLsn: {
			lsn: 'string',
			options: 'utilityOption[]',
		},
		drop: {
			...sharedDrop,
			objectType: objectType,
			objects: 'objectReference[]',
			/** True for `DROP INDEX CONCURRENTLY`. */
			isConcurrent: 'boolean',
			behavior: ['cascade', 'restrict'],
		},
		comment: {
			objectType: objectType,
			object: 'objectReference',
			/** The text, or null for `IS NULL`, which removes the comment. */
			comment: 'string?',
		},
		rename: {
			objectType: objectType,
			/** The type of the relation of a column or an attribute, such as `view` in `ALTER VIEW v RENAME COLUMN a TO b`, otherwise null. */
			relationType: [...objectType, null],
			object: 'objectReference',
			newName: 'string',
			hasIfExists: 'boolean',
			/** The behavior of `RENAME ATTRIBUTE`. It is `restrict` for the other forms. */
			behavior: ['cascade', 'restrict'],
		},
		alterObjectSchema: {
			objectType: objectType,
			object: 'objectReference',
			newSchema: 'string',
			hasIfExists: 'boolean',
		},
		alterOwner: {
			objectType: objectType,
			object: 'objectReference',
			newOwner: 'roleSpecification',
		},
		alterObjectDepends: {
			objectType: objectType,
			object: 'objectReference',
			extension: 'string',
			/** True for `NO DEPENDS`, which removes the dependency. */
			removesDependency: 'boolean',
		},

		definitionElement: {
			/** The prefix of `namespace.name = value`, or null. */
			namespace: 'string?',
			name: 'string',
			/** Null when the item has no `= value`. */
			value: 'definitionArgument?',
		},
		keywordArgument: {
			keyword: 'string',
		},
		operatorArgument: {
			operator: 'qualifiedName',
		},
	},
});

export const childFields = /* @__PURE__ */ childFieldsOf(schema);

type Schema = typeof schema;
export type NodeKind = keyof Schema['nodes'];

/** The kinds of a group. */
export type KindsOf<Group extends keyof Schema['groups']> = Schema['groups'][Group][number];

/** The fields of a node kind. An interface in `types/` extends it, so that the compiler prints a short name for the node. */
export type NodeOf<Kind extends NodeKind, Types extends NodeTypesOf<Schema> = PostgresNodes> = NodeFrom<
	Kind,
	Schema['nodes'][Kind],
	Types
>;

/** The fields of a set that several nodes have. */
export type FieldsOf<Fields> = FieldsFrom<Fields, PostgresNodes>;
