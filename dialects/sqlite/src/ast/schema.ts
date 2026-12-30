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
import { childFieldsOf, defineNodes, type NodeFrom, type NodeTypesOf } from '../../../../shared/ast/node-schema.ts';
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
} from '../../../../shared/ast/tables.ts';
import {
	objectName,
	releaseSavepoint,
	rollbackToSavepoint,
	savepoint,
	sharedDrop,
	sharedExplain,
} from '../../../../shared/ast/utility.ts';
import type { SqliteNodes } from './types/nodes.ts';

export const conflictAction = ['rollback', 'abort', 'fail', 'ignore', 'replace'] as const;

/** The nodes of the SQLite AST. The schema is the only source of their shapes: the types in `types/` and the checks of the tests read it. */
export const schema = defineNodes({
	groups: {
		expression: [
			'integerLiteral',
			'numericLiteral',
			'stringLiteral',
			'blobLiteral',
			'booleanLiteral',
			'nullLiteral',
			'columnReference',
			'allColumns',
			'parameter',
			'sqlValueFunction',
			'binaryExpression',
			'unaryExpression',
			'and',
			'or',
			'not',
			'nullTest',
			'distinctFrom',
			'like',
			'patternMatch',
			'between',
			'inList',
			'inSubquery',
			'inTable',
			'exists',
			'scalarSubquery',
			'row',
			'case',
			'cast',
			'collate',
			'functionCall',
			'raise',
		],
		numberValue: ['integerLiteral', 'numericLiteral'],
		selectStatement: ['select', 'values', 'setOperation'],
		fromItem: ['relation', 'subquerySource', 'functionSource', 'join'],
		setItem: ['assignment', 'multipleAssignment'],
		preparableStatement: ['selectStatement'],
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
		tableConstraint: ['primaryKeyConstraint', 'uniqueConstraint', 'checkConstraint', 'foreignKeyConstraint'],
		triggerStep: ['insert', 'update', 'delete', 'selectStatement'],
		alterTableAction: [
			'renameTable',
			'addColumn',
			'dropColumn',
			'renameColumn',
			'addConstraint',
			'dropConstraint',
			'alterColumnNotNull',
		],
		tableStatement: [
			'createTable',
			'createTableAs',
			'createView',
			'createIndex',
			'createTrigger',
			'createVirtualTable',
			'alterTable',
		],
		explainableStatement: [
			'selectStatement',
			'insert',
			'update',
			'delete',
			'tableStatement',
			'beginTransaction',
			'commitTransaction',
			'rollbackTransaction',
			'savepoint',
			'releaseSavepoint',
			'rollbackToSavepoint',
			'drop',
			'pragma',
			'attach',
			'detach',
			'vacuum',
			'reindex',
			'analyze',
		],
		utilityStatement: [
			'beginTransaction',
			'commitTransaction',
			'rollbackTransaction',
			'savepoint',
			'releaseSavepoint',
			'rollbackToSavepoint',
			'drop',
			'explain',
			'pragma',
			'attach',
			'detach',
			'vacuum',
			'reindex',
			'analyze',
		],
		statement: ['explainableStatement', 'explain'],
		dataType: ['typeName'],
		functionArgument: ['expression'],
		windowTarget: ['windowReference', 'windowSpecification'],
		groupingElement: ['expression'],
		functionExpression: ['functionCall'],
	},
	nodes: {
		allColumns,
		booleanLiteral,
		integerLiteral,
		nullLiteral: {},
		numericLiteral,
		stringLiteral,
		windowReference,
		blobLiteral: {
			/** The hexadecimal digits in lower case. */
			value: 'string',
		},
		columnReference: {
			...columnReference,
			/**
			 * The value that SQLite reads a name of one part as when no column has the name: `'stringLiteral'` for a name in double quotes,
			 * and `'booleanLiteral'` for `true` and `false` without quotes. Null for the other names.
			 */
			withoutColumn: ['stringLiteral', 'booleanLiteral', null],
		},
		parameter: {
			...parameter,
			/** The name with its first character, such as `:id`, or null for `?` and `?5`. */
			name: 'string?',
		},
		sqlValueFunction: {
			function: ['currentDate', 'currentTime', 'currentTimestamp'],
		},
		binaryExpression: sharedBinaryExpression,
		unaryExpression: sharedUnaryExpression,
		and: sharedAnd,
		or: sharedOr,
		not: sharedNot,
		nullTest: sharedNullTest,
		distinctFrom: sharedDistinctFrom,
		like: sharedLike,
		patternMatch: {
			operator: ['glob', 'regexp', 'match'],
			expression: 'expression',
			pattern: 'expression',
			escape: 'expression?',
			isNegated: 'boolean',
		},
		between: sharedBetween,
		inList: sharedInList,
		inSubquery: sharedInSubquery,
		inTable: {
			expression: 'expression',
			table: 'qualifiedName',
			/** The arguments of a table-valued function, or null for a table. `x IN f()` has an empty list. */
			arguments: 'expression[]?',
			isNegated: 'boolean',
		},
		exists: sharedExists,
		scalarSubquery: sharedScalarSubquery,
		row: sharedRow,
		case: sharedCase,
		whenClause: sharedWhenClause,
		cast: sharedCast,
		collate: sharedCollate,
		functionCall: {
			...sharedFunctionCall,
			/** The `ORDER BY` inside the argument list. */
			orderBy: 'sortItem[]',
			filter: 'expression?',
		},
		raise: {
			action: ['ignore', 'rollback', 'abort', 'fail'],
			/** The message, or null for `IGNORE`. */
			message: 'expression?',
		},
		sortItem: {
			...sharedSortItem,
			/** Null when not written. */
			nulls: ['first', 'last', null],
			direction: ['asc', 'desc'],
		},
		windowSpecification: sharedWindowSpecification,
		windowFrame: {
			...sharedWindowFrame,
			exclusion: frameExclusion,
			unit: ['range', 'rows', 'groups'],
		},
		frameBound: sharedFrameBound,
		windowDefinition: sharedWindowDefinition,
		typeName: {
			/** The words of the type. `CAST(x AS)` has the empty text. */
			name: 'string',
			/** The numbers in parentheses after the name, such as `10` and `2` of `decimal(10, 2)`. */
			modifiers: 'numberValue[]',
		},

		insertTarget,
		select: {
			...sharedSelect,
			/** True for `DISTINCT`. `ALL` and no word are false. */
			isDistinct: 'boolean',
		},
		values: {
			...sharedValues,
			with: 'with?',
		},
		setOperation: {
			...sharedSetOperation,
			...sharedSelectTail,
		},
		target: sharedTarget,
		with: sharedWith,
		commonTableExpression: {
			...sharedCommonTableExpression,
			materialized: ['materialized', 'notMaterialized', null],
		},
		alias: sharedAlias,
		relation: {
			...sharedRelation,
			/** The index of `INDEXED BY name`, or null. */
			indexedBy: 'string?',
			/** False for `NOT INDEXED`, which keeps SQLite from using an index of the table. */
			canUseIndex: 'boolean',
		},
		subquerySource: sharedSubquerySource,
		functionSource: sharedFunctionSource,
		join: {
			...sharedJoin,
			joinType: ['inner', 'left', 'right', 'full', 'cross'],
			alias: 'alias?',
		},
		assignmentTarget: sharedAssignmentTarget,
		assignment: sharedAssignment,
		multipleAssignment: sharedMultipleAssignment,
		returning: sharedReturning,
		indexElement: {
			...sharedIndexElement,
			collation: 'qualifiedName?',
			nulls: ['first', 'last', null],
		},
		conflictTarget: sharedConflictTarget,
		onConflict: {
			...sharedOnConflict,
			target: 'conflictTarget?',
			action: ['nothing', 'update'],
		},
		insert: {
			...sharedInsert,
			with: 'with?',
			alias: 'string?',
			returning: 'returning?',
			conflictAction: [...conflictAction, null],
			/** The ON CONFLICT clauses in the written order. */
			upserts: 'onConflict[]',
		},
		update: {
			...sharedUpdate,
			with: 'with?',
			table: 'relation',
			from: 'fromItem[]',
			returning: 'returning?',
			conflictAction: [...conflictAction, null],
			where: 'expression?',
		},
		delete: {
			with: 'with?',
			table: 'relation',
			returning: 'returning?',
			where: 'expression?',
		},

		columnDefinition: {
			...sharedColumnDefinition,
			generated: 'columnGenerated?',
			checks: 'columnCheck[]',
			unique: 'columnUnique?',
			references: 'columnForeignKey[]',
		},
		columnNotNull: {
			name: 'string?',
			conflictAction: [...conflictAction, null],
		},
		columnNull: {
			name: 'string?',
			conflictAction: [...conflictAction, null],
		},
		columnPrimaryKey: {
			name: 'string?',
			/** Null when not written. */
			direction: ['asc', 'desc', null],
			conflictAction: [...conflictAction, null],
			isAutoIncrement: 'boolean',
		},
		columnUnique: {
			name: 'string?',
			conflictAction: [...conflictAction, null],
		},
		columnCheck: sharedColumnCheck,
		columnDefault: {
			...sharedColumnDefault,
			name: 'string?',
		},
		columnGenerated: {
			...sharedColumnGenerated,
			name: 'string?',
		},
		columnForeignKey: {
			...sharedColumnForeignKey,
			name: 'string?',
			columns: 'string[]',
			/** True for `DEFERRABLE INITIALLY DEFERRED`. The other forms check at once. */
			isDeferred: 'boolean',
		},
		primaryKeyConstraint: {
			name: 'string?',
			columns: 'indexElement[]',
			isAutoIncrement: 'boolean',
			conflictAction: [...conflictAction, null],
		},
		uniqueConstraint: {
			name: 'string?',
			columns: 'indexElement[]',
			conflictAction: [...conflictAction, null],
		},
		checkConstraint: sharedCheckConstraint,
		foreignKeyConstraint: {
			name: 'string?',
			columns: 'string[]',
			referencedTable: 'qualifiedName',
			referencedColumns: 'string[]',
			onUpdate: referentialAction,
			onDelete: referentialAction,
			/** True for `DEFERRABLE INITIALLY DEFERRED`. */
			isDeferred: 'boolean',
		},
		createTable: {
			...sharedCreateTable,
			/** True for `TEMP` and `TEMPORARY`. */
			isTemporary: 'boolean',
			/** False for `WITHOUT ROWID`. */
			hasRowid: 'boolean',
			/** True for `STRICT`. */
			isStrict: 'boolean',
		},
		createTableAs: {
			...sharedCreateTableAs,
			isTemporary: 'boolean',
		},
		createView: {
			...sharedCreateView,
			isTemporary: 'boolean',
			hasIfNotExists: 'boolean',
		},
		createIndex: {
			...sharedCreateIndex,
			hasIfNotExists: 'boolean',
			where: 'expression?',
			name: 'qualifiedName',
		},
		createTrigger: {
			...sharedCreateTrigger,
			timing: ['before', 'after', 'insteadOf'],
			/** The columns of `UPDATE OF columns`. */
			updateColumns: 'string[]',
			when: 'expression?',
			isTemporary: 'boolean',
			hasIfNotExists: 'boolean',
			name: 'qualifiedName',
			event: ['insert', 'update', 'delete'],
			steps: 'triggerStep[]',
		},
		createVirtualTable: {
			name: 'qualifiedName',
			hasIfNotExists: 'boolean',
			module: 'string',
			arguments: 'string[]',
		},
		renameTable: {
			newName: 'string',
		},
		addColumn: {
			column: 'columnDefinition',
		},
		dropColumn: {
			column: 'string',
		},
		renameColumn: {
			column: 'string',
			newName: 'string',
		},
		addConstraint: {
			constraint: 'checkConstraint',
		},
		dropConstraint: {
			name: 'string',
		},
		alterColumnNotNull: {
			column: 'string',
			isNotNull: 'boolean',
			conflictAction: [...conflictAction, null],
		},
		alterTable: {
			name: 'qualifiedName',
			actions: 'alterTableAction[]',
		},

		objectName,
		releaseSavepoint,
		rollbackToSavepoint,
		savepoint,
		beginTransaction: {
			mode: ['deferred', 'immediate', 'exclusive'],
		},
		commitTransaction: {},
		rollbackTransaction: {},
		drop: {
			...sharedDrop,
			objectType: ['table', 'view', 'index', 'trigger'],
			objects: 'objectName[]',
		},
		explain: {
			...sharedExplain,
			isQueryPlan: 'boolean',
		},
		pragma: {
			name: 'qualifiedName',
			value: 'string?',
		},
		attach: {
			file: 'expression',
			schema: 'expression',
			key: 'expression?',
		},
		detach: {
			schema: 'expression',
		},
		vacuum: {
			schema: 'string?',
			into: 'expression?',
		},
		reindex: {
			name: 'qualifiedName?',
		},
		analyze: {
			name: 'qualifiedName?',
		},
	},
});

export const childFields = /* @__PURE__ */ childFieldsOf(schema);

type Schema = typeof schema;
export type NodeKind = keyof Schema['nodes'];

/** The kinds of a group. */
export type KindsOf<Group extends keyof Schema['groups']> = Schema['groups'][Group][number];

/** The fields of a node kind. An interface in `types/` extends it, so that the compiler prints a short name for the node. */
export type NodeOf<Kind extends NodeKind, Types extends NodeTypesOf<Schema> = SqliteNodes> = NodeFrom<
	Kind,
	Schema['nodes'][Kind],
	Types
>;
