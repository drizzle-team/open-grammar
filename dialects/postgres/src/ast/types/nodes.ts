import type {
	AlterDatabase,
	AlterDatabaseRefreshCollation,
	AlterDatabaseSetting,
	AlterDefaultPrivileges,
	AlterForeignDataWrapper,
	AlterForeignServer,
	AlterPolicy,
	AlterPublication,
	AlterRole,
	AlterRoleSetting,
	AlterSubscription,
	AlterTablespace,
	AlterUserMapping,
	CreateDatabase,
	CreateForeignDataWrapper,
	CreateForeignServer,
	CreateForeignTable,
	CreatePolicy,
	CreatePublication,
	CreateRole,
	CreateSchema,
	CreateSubscription,
	CreateTablespace,
	CreateUserMapping,
	DatabaseOption,
	DefaultPrivilegesRoles,
	DefaultPrivilegesSchemas,
	DefaultPrivilegesTarget,
	DropDatabase,
	DropOwned,
	DropRole,
	DropSubscription,
	DropTablespace,
	DropUserMapping,
	ForeignDataWrapperFunction,
	Grant,
	GrantAllInSchemas,
	GrantLargeObjects,
	GrantObjects,
	GrantRole,
	GrantRoutines,
	ImportForeignSchema,
	Privilege,
	PublicationAllSequences,
	PublicationAllTables,
	PublicationSchema,
	PublicationTable,
	ReassignOwned,
	Revoke,
	RevokeRole,
	RoleConnectionLimit,
	RoleFlag,
	RoleGrantOption,
	RoleMembership,
	RolePassword,
	RoleSpecification,
	RoleSystemId,
	RoleValidUntil,
	SecurityLabel,
} from './access.ts';
import type {
	AllColumns,
	AllFieldsSelection,
	AndExpression,
	ArrayComparison,
	ArrayConstructor,
	ArraySubquery,
	AtLocal,
	AtTimeZone,
	BetweenExpression,
	BinaryExpression,
	BitStringLiteral,
	BooleanLiteral,
	BooleanTest,
	CaseExpression,
	CastExpression,
	CoalesceExpression,
	CollateExpression,
	CollationFor,
	ColumnReference,
	DefaultValue,
	DistinctFrom,
	DocumentTest,
	ExistsExpression,
	ExtractExpression,
	FieldSelection,
	FrameBound,
	FunctionCall,
	GreatestExpression,
	GroupingExpression,
	InList,
	InSubquery,
	Indirection,
	IntegerLiteral,
	JsonArgument,
	JsonArrayAggregate,
	JsonArrayConstructor,
	JsonArrayQuery,
	JsonBehavior,
	JsonExists,
	JsonFormat,
	JsonInput,
	JsonKeyValue,
	JsonObjectAggregate,
	JsonObjectConstructor,
	JsonParse,
	JsonQuery,
	JsonReturning,
	JsonScalar,
	JsonSerialize,
	JsonTest,
	JsonValue,
	LabeledExpression,
	LeastExpression,
	LikeExpression,
	MergeActionFunction,
	NamedArgument,
	NormalizeExpression,
	NormalizedTest,
	NotExpression,
	NullIfExpression,
	NullLiteral,
	NullTest,
	NumericLiteral,
	OrExpression,
	OverlapsExpression,
	OverlayExpression,
	Parameter,
	PositionExpression,
	RowConstructor,
	ScalarSubquery,
	SimilarToExpression,
	Slice,
	SortItem,
	SqlValueFunction,
	StringLiteral,
	SubqueryComparison,
	Subscript,
	SubstringExpression,
	SubstringSimilarExpression,
	TreatExpression,
	TrimExpression,
	TypeName,
	UnaryExpression,
	WhenClause,
	WindowDefinition,
	WindowFrame,
	WindowReference,
	WindowSpecification,
	XmlConcat,
	XmlElement,
	XmlExists,
	XmlForest,
	XmlParse,
	XmlProcessingInstruction,
	XmlRoot,
	XmlSerialize,
} from './expressions.ts';
import type {
	DefinitionElement,
	KeywordArgument,
	OperatorArgument,
} from './options.ts';
import type {
	Alias,
	Assignment,
	AssignmentTarget,
	CommonTableExpression,
	ConflictConstraint,
	ConflictTarget,
	Cube,
	CurrentOf,
	CycleClause,
	Delete,
	Distinct,
	EmptyGroupingSet,
	FunctionColumn,
	FunctionSource,
	GroupingSets,
	IndexElement,
	Insert,
	IntoClause,
	Join,
	JsonTable,
	JsonTableExistsColumn,
	JsonTableNestedColumns,
	JsonTableValueColumn,
	LockingClause,
	Merge,
	MergeDelete,
	MergeDoNothing,
	MergeInsert,
	MergeUpdate,
	MergeWhenClause,
	MultipleAssignment,
	OnConflict,
	OrdinalityColumn,
	Relation,
	ReturningAlias,
	ReturningClause,
	Rollup,
	RowsFrom,
	RowsFromItem,
	SearchClause,
	Select,
	SetOperation,
	SubquerySource,
	TableSample,
	Target,
	Update,
	Values,
	WithClause,
	XmlNamespace,
	XmlTable,
	XmlTableColumn,
} from './queries.ts';
import type {
	AddAttribute,
	AggregateSignature,
	AlterAttributeType,
	AlterCollationRefreshVersion,
	AlterCompositeType,
	AlterDomain,
	AlterEnumAddValue,
	AlterEnumRenameValue,
	AlterEventTrigger,
	AlterExtensionMembers,
	AlterExtensionUpdate,
	AlterFunction,
	AlterOperator,
	AlterOperatorFamilyAdd,
	AlterOperatorFamilyDrop,
	AlterTextSearchConfiguration,
	AlterTextSearchDictionary,
	AlterTypeOptions,
	AtomicBlock,
	CreateAccessMethod,
	CreateAggregate,
	CreateBaseType,
	CreateCast,
	CreateCollation,
	CreateCompositeType,
	CreateConversion,
	CreateDomain,
	CreateEnumType,
	CreateEventTrigger,
	CreateExtension,
	CreateFunction,
	CreateLanguage,
	CreateOperator,
	CreateOperatorClass,
	CreateOperatorFamily,
	CreateRangeType,
	CreateRule,
	CreateShellType,
	CreateTextSearchConfiguration,
	CreateTextSearchDictionary,
	CreateTextSearchParser,
	CreateTextSearchTemplate,
	CreateTransform,
	CreateTrigger,
	DomainAddConstraint,
	DomainDropConstraint,
	DomainDropDefault,
	DomainDropNotNull,
	DomainSetDefault,
	DomainSetNotNull,
	DomainValidateConstraint,
	DropAggregate,
	DropAttribute,
	DropCast,
	DropFunction,
	DropOperator,
	DropOperatorClass,
	DropTransform,
	EventTriggerCondition,
	ExtensionCascade,
	ExtensionSchema,
	ExtensionVersion,
	FunctionCost,
	FunctionDefinition,
	FunctionLanguage,
	FunctionLeakproof,
	FunctionParallel,
	FunctionParameter,
	FunctionReturn,
	FunctionRows,
	FunctionSecurity,
	FunctionSetting,
	FunctionSignature,
	FunctionStrictness,
	FunctionSupport,
	FunctionTransforms,
	FunctionVolatility,
	FunctionWindow,
	OperatorClassFunction,
	OperatorClassOperator,
	OperatorClassStorage,
	OperatorFamilyDropItem,
	OperatorSignature,
	ReturnsTable,
	TriggerTransition,
} from './routines.ts';
import type {
	AlterSequence,
	AlterStatistics,
	AlterTable,
	AlterTableAddColumn,
	AlterTableAddConstraint,
	AlterTableAddIdentity,
	AlterTableAlterConstraint,
	AlterTableAttachPartition,
	AlterTableCluster,
	AlterTableColumnDefault,
	AlterTableColumnGenericOptions,
	AlterTableColumnNotNull,
	AlterTableColumnOptions,
	AlterTableColumnType,
	AlterTableDetachPartition,
	AlterTableDropColumn,
	AlterTableDropConstraint,
	AlterTableDropExpression,
	AlterTableDropIdentity,
	AlterTableGenericOptions,
	AlterTableInherit,
	AlterTableMoveAll,
	AlterTableOf,
	AlterTableOwner,
	AlterTableRelationOptions,
	AlterTableReplicaIdentity,
	AlterTableRowSecurity,
	AlterTableRuleState,
	AlterTableSetAccessMethod,
	AlterTableSetCompression,
	AlterTableSetExpression,
	AlterTableSetIdentity,
	AlterTableSetPersistence,
	AlterTableSetStatistics,
	AlterTableSetStorage,
	AlterTableSetTablespace,
	AlterTableSetWithoutOids,
	AlterTableTriggerState,
	AlterTableValidateConstraint,
	CheckConstraint,
	ColumnCheck,
	ColumnConstraintAttribute,
	ColumnDefault,
	ColumnDefinition,
	ColumnForeignKey,
	ColumnGenerated,
	ColumnIdentity,
	ColumnNotNull,
	ColumnNull,
	ColumnPrimaryKey,
	ColumnUnique,
	CreateIndex,
	CreateMaterializedView,
	CreateSequence,
	CreateStatistics,
	CreateTable,
	CreateTableAs,
	CreateView,
	DefaultPartitionBound,
	ExclusionConstraint,
	ExclusionElement,
	ForeignKeyConstraint,
	GenericOptionChange,
	HashPartitionBound,
	IdentityGenerationOption,
	ListPartitionBound,
	NotNullConstraint,
	PartitionElement,
	PartitionSpecification,
	PrimaryKeyConstraint,
	RangePartitionBound,
	SequenceCycle,
	SequenceDataType,
	SequenceNameOption,
	SequenceNumberOption,
	SequenceOwnedBy,
	SequencePersistence,
	StatisticsElement,
	TableLikeClause,
	UniqueConstraint,
} from './tables.ts';
import type {
	AlterObjectDepends,
	AlterObjectSchema,
	AlterOwner,
	AlterSystem,
	Analyze,
	BeginTransaction,
	Call,
	CastReference,
	Checkpoint,
	CloseCursor,
	Comment,
	CommitPrepared,
	CommitTransaction,
	Copy,
	CreateTableAsExecute,
	Deallocate,
	DeclareCursor,
	Discard,
	Do,
	DomainConstraintReference,
	Drop,
	Execute,
	Explain,
	ExplainableStatement,
	Fetch,
	LargeObjectReference,
	Listen,
	Load,
	Lock,
	Notify,
	ObjectMember,
	ObjectName,
	OperatorClassReference,
	Prepare,
	PrepareTransaction,
	RefreshMaterializedView,
	Reindex,
	ReleaseSavepoint,
	Rename,
	Repack,
	ResetAllSettings,
	ResetSetting,
	ResetStatement,
	RollbackPrepared,
	RollbackToSavepoint,
	RollbackTransaction,
	Savepoint,
	SetConstraints,
	SetDefault,
	SetFromCurrent,
	SetStatement,
	SetTransaction,
	SetTransactionSnapshot,
	SetValue,
	Show,
	TransactionAccessMode,
	TransactionDeferrableMode,
	TransactionIsolationLevel,
	TransformReference,
	Truncate,
	Unlisten,
	UtilityOption,
	UtilityOptionList,
	Vacuum,
	VacuumRelation,
	WaitForLsn,
} from './utility.ts';
import type { DialectNodes } from '../../../../../shared/ast/node.ts';
import type { Expression, FunctionArgument, FunctionExpression } from './expressions.ts';
import type { FromItem, GroupingElement, InsertTarget, PreparableStatement, SelectStatement, SetItem } from './queries.ts';
import type { Statement } from './statement.ts';
import type { ColumnConstraintClause, TableElement } from './tables.ts';

/** Every node type of the Postgres AST. A test checks that each node interface of the type files is in this union. */
export type AstNode =
	| AddAttribute
	| AggregateSignature
	| Alias
	| AllColumns
	| AllFieldsSelection
	| AlterAttributeType
	| AlterCollationRefreshVersion
	| AlterCompositeType
	| AlterDatabase
	| AlterDatabaseRefreshCollation
	| AlterDatabaseSetting
	| AlterDefaultPrivileges
	| AlterDomain
	| AlterEnumAddValue
	| AlterEnumRenameValue
	| AlterEventTrigger
	| AlterExtensionMembers
	| AlterExtensionUpdate
	| AlterForeignDataWrapper
	| AlterForeignServer
	| AlterFunction
	| AlterObjectDepends
	| AlterObjectSchema
	| AlterOperator
	| AlterOperatorFamilyAdd
	| AlterOperatorFamilyDrop
	| AlterOwner
	| AlterPolicy
	| AlterPublication
	| AlterRole
	| AlterRoleSetting
	| AlterSequence
	| AlterStatistics
	| AlterSubscription
	| AlterSystem
	| AlterTable
	| AlterTableAddColumn
	| AlterTableAddConstraint
	| AlterTableAddIdentity
	| AlterTableAlterConstraint
	| AlterTableAttachPartition
	| AlterTableCluster
	| AlterTableColumnDefault
	| AlterTableColumnGenericOptions
	| AlterTableColumnNotNull
	| AlterTableColumnOptions
	| AlterTableColumnType
	| AlterTableDetachPartition
	| AlterTableDropColumn
	| AlterTableDropConstraint
	| AlterTableDropExpression
	| AlterTableDropIdentity
	| AlterTableGenericOptions
	| AlterTableInherit
	| AlterTableMoveAll
	| AlterTableOf
	| AlterTableOwner
	| AlterTableRelationOptions
	| AlterTableReplicaIdentity
	| AlterTableRowSecurity
	| AlterTableRuleState
	| AlterTableSetAccessMethod
	| AlterTableSetCompression
	| AlterTableSetExpression
	| AlterTableSetIdentity
	| AlterTableSetPersistence
	| AlterTableSetStatistics
	| AlterTableSetStorage
	| AlterTableSetTablespace
	| AlterTableSetWithoutOids
	| AlterTableTriggerState
	| AlterTableValidateConstraint
	| AlterTablespace
	| AlterTextSearchConfiguration
	| AlterTextSearchDictionary
	| AlterTypeOptions
	| AlterUserMapping
	| Analyze
	| AndExpression
	| ArrayComparison
	| ArrayConstructor
	| ArraySubquery
	| Assignment
	| AssignmentTarget
	| AtLocal
	| AtTimeZone
	| AtomicBlock
	| BeginTransaction
	| BetweenExpression
	| BinaryExpression
	| BitStringLiteral
	| BooleanLiteral
	| BooleanTest
	| Call
	| CaseExpression
	| CastExpression
	| CastReference
	| CheckConstraint
	| Checkpoint
	| CloseCursor
	| CoalesceExpression
	| CollateExpression
	| CollationFor
	| ColumnCheck
	| ColumnConstraintAttribute
	| ColumnDefault
	| ColumnDefinition
	| ColumnForeignKey
	| ColumnGenerated
	| ColumnIdentity
	| ColumnNotNull
	| ColumnNull
	| ColumnPrimaryKey
	| ColumnReference
	| ColumnUnique
	| Comment
	| CommitPrepared
	| CommitTransaction
	| CommonTableExpression
	| ConflictConstraint
	| ConflictTarget
	| Copy
	| CreateAccessMethod
	| CreateAggregate
	| CreateBaseType
	| CreateCast
	| CreateCollation
	| CreateCompositeType
	| CreateConversion
	| CreateDatabase
	| CreateDomain
	| CreateEnumType
	| CreateEventTrigger
	| CreateExtension
	| CreateForeignDataWrapper
	| CreateForeignServer
	| CreateForeignTable
	| CreateFunction
	| CreateIndex
	| CreateLanguage
	| CreateMaterializedView
	| CreateOperator
	| CreateOperatorClass
	| CreateOperatorFamily
	| CreatePolicy
	| CreatePublication
	| CreateRangeType
	| CreateRole
	| CreateRule
	| CreateSchema
	| CreateSequence
	| CreateShellType
	| CreateStatistics
	| CreateSubscription
	| CreateTable
	| CreateTableAs
	| CreateTableAsExecute
	| CreateTablespace
	| CreateTextSearchConfiguration
	| CreateTextSearchDictionary
	| CreateTextSearchParser
	| CreateTextSearchTemplate
	| CreateTransform
	| CreateTrigger
	| CreateUserMapping
	| CreateView
	| Cube
	| CurrentOf
	| CycleClause
	| DatabaseOption
	| Deallocate
	| DeclareCursor
	| DefaultPartitionBound
	| DefaultPrivilegesRoles
	| DefaultPrivilegesSchemas
	| DefaultPrivilegesTarget
	| DefaultValue
	| DefinitionElement
	| Delete
	| Discard
	| Distinct
	| DistinctFrom
	| Do
	| DocumentTest
	| DomainAddConstraint
	| DomainConstraintReference
	| DomainDropConstraint
	| DomainDropDefault
	| DomainDropNotNull
	| DomainSetDefault
	| DomainSetNotNull
	| DomainValidateConstraint
	| Drop
	| DropAggregate
	| DropAttribute
	| DropCast
	| DropDatabase
	| DropFunction
	| DropOperator
	| DropOperatorClass
	| DropOwned
	| DropRole
	| DropSubscription
	| DropTablespace
	| DropTransform
	| DropUserMapping
	| EmptyGroupingSet
	| EventTriggerCondition
	| ExclusionConstraint
	| ExclusionElement
	| Execute
	| ExistsExpression
	| Explain
	| ExtensionCascade
	| ExtensionSchema
	| ExtensionVersion
	| ExtractExpression
	| Fetch
	| FieldSelection
	| ForeignDataWrapperFunction
	| ForeignKeyConstraint
	| FrameBound
	| FunctionCall
	| FunctionColumn
	| FunctionCost
	| FunctionDefinition
	| FunctionLanguage
	| FunctionLeakproof
	| FunctionParallel
	| FunctionParameter
	| FunctionReturn
	| FunctionRows
	| FunctionSecurity
	| FunctionSetting
	| FunctionSignature
	| FunctionSource
	| FunctionStrictness
	| FunctionSupport
	| FunctionTransforms
	| FunctionVolatility
	| FunctionWindow
	| GenericOptionChange
	| Grant
	| GrantAllInSchemas
	| GrantLargeObjects
	| GrantObjects
	| GrantRole
	| GrantRoutines
	| GreatestExpression
	| GroupingExpression
	| GroupingSets
	| HashPartitionBound
	| IdentityGenerationOption
	| ImportForeignSchema
	| InList
	| InSubquery
	| IndexElement
	| Indirection
	| Insert
	| InsertTarget
	| IntegerLiteral
	| IntoClause
	| Join
	| JsonArgument
	| JsonArrayAggregate
	| JsonArrayConstructor
	| JsonArrayQuery
	| JsonBehavior
	| JsonExists
	| JsonFormat
	| JsonInput
	| JsonKeyValue
	| JsonObjectAggregate
	| JsonObjectConstructor
	| JsonParse
	| JsonQuery
	| JsonReturning
	| JsonScalar
	| JsonSerialize
	| JsonTable
	| JsonTableExistsColumn
	| JsonTableNestedColumns
	| JsonTableValueColumn
	| JsonTest
	| JsonValue
	| KeywordArgument
	| LabeledExpression
	| LargeObjectReference
	| LeastExpression
	| LikeExpression
	| ListPartitionBound
	| Listen
	| Load
	| Lock
	| LockingClause
	| Merge
	| MergeActionFunction
	| MergeDelete
	| MergeDoNothing
	| MergeInsert
	| MergeUpdate
	| MergeWhenClause
	| MultipleAssignment
	| NamedArgument
	| NormalizeExpression
	| NormalizedTest
	| NotExpression
	| NotNullConstraint
	| Notify
	| NullIfExpression
	| NullLiteral
	| NullTest
	| NumericLiteral
	| ObjectMember
	| ObjectName
	| OnConflict
	| OperatorArgument
	| OperatorClassFunction
	| OperatorClassOperator
	| OperatorClassReference
	| OperatorClassStorage
	| OperatorFamilyDropItem
	| OperatorSignature
	| OrExpression
	| OrdinalityColumn
	| OverlapsExpression
	| OverlayExpression
	| Parameter
	| PartitionElement
	| PartitionSpecification
	| PositionExpression
	| Prepare
	| PrepareTransaction
	| PrimaryKeyConstraint
	| Privilege
	| PublicationAllSequences
	| PublicationAllTables
	| PublicationSchema
	| PublicationTable
	| RangePartitionBound
	| ReassignOwned
	| RefreshMaterializedView
	| Reindex
	| Relation
	| ReleaseSavepoint
	| Rename
	| Repack
	| ResetAllSettings
	| ResetSetting
	| ResetStatement
	| ReturningAlias
	| ReturningClause
	| ReturnsTable
	| Revoke
	| RevokeRole
	| RoleConnectionLimit
	| RoleFlag
	| RoleGrantOption
	| RoleMembership
	| RolePassword
	| RoleSpecification
	| RoleSystemId
	| RoleValidUntil
	| RollbackPrepared
	| RollbackToSavepoint
	| RollbackTransaction
	| Rollup
	| RowConstructor
	| RowsFrom
	| RowsFromItem
	| Savepoint
	| ScalarSubquery
	| SearchClause
	| SecurityLabel
	| Select
	| SequenceCycle
	| SequenceDataType
	| SequenceNameOption
	| SequenceNumberOption
	| SequenceOwnedBy
	| SequencePersistence
	| SetConstraints
	| SetDefault
	| SetFromCurrent
	| SetOperation
	| SetStatement
	| SetTransaction
	| SetTransactionSnapshot
	| SetValue
	| Show
	| SimilarToExpression
	| Slice
	| SortItem
	| SqlValueFunction
	| StatisticsElement
	| StringLiteral
	| SubqueryComparison
	| SubquerySource
	| Subscript
	| SubstringExpression
	| SubstringSimilarExpression
	| TableLikeClause
	| TableSample
	| Target
	| TransactionAccessMode
	| TransactionDeferrableMode
	| TransactionIsolationLevel
	| TransformReference
	| TreatExpression
	| TriggerTransition
	| TrimExpression
	| Truncate
	| TypeName
	| UnaryExpression
	| UniqueConstraint
	| Unlisten
	| Update
	| UtilityOption
	| UtilityOptionList
	| Vacuum
	| VacuumRelation
	| Values
	| WaitForLsn
	| WhenClause
	| WindowDefinition
	| WindowFrame
	| WindowReference
	| WindowSpecification
	| WithClause
	| XmlConcat
	| XmlElement
	| XmlExists
	| XmlForest
	| XmlNamespace
	| XmlParse
	| XmlProcessingInstruction
	| XmlRoot
	| XmlSerialize
	| XmlTable
	| XmlTableColumn;

/** The node types of Postgres, as the parameter of the shared nodes. */
export interface PostgresNodes extends DialectNodes {
	readonly node: AstNode;
	readonly statement: Statement;
	readonly expression: Expression;
	readonly selectStatement: SelectStatement;
	readonly preparableStatement: PreparableStatement;
	readonly explainableStatement: ExplainableStatement;
	readonly fromItem: FromItem;
	readonly alias: Alias;
	readonly relation: Relation;
	readonly target: Target;
	readonly withClause: WithClause;
	readonly commonTableExpression: CommonTableExpression;
	readonly groupingElement: GroupingElement;
	readonly sortItem: SortItem;
	readonly typeName: TypeName;
	readonly functionArgument: FunctionArgument;
	readonly functionExpression: FunctionExpression;
	readonly whenClause: WhenClause;
	readonly windowDefinition: WindowDefinition;
	readonly windowSpecification: WindowSpecification;
	readonly windowFrame: WindowFrame;
	readonly frameBound: FrameBound;
	readonly assignmentTarget: AssignmentTarget;
	readonly setItem: SetItem;
	readonly returning: ReturningClause;
	readonly indexElement: IndexElement;
	readonly columnConstraint: ColumnConstraintClause;
	readonly tableElement: TableElement;
}
