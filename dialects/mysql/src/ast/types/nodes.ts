import type { DialectNodes } from '../../../../../shared/ast/node.ts';
import type {
	AliasedArgument,
	AllColumns,
	AndExpression,
	BetweenExpression,
	BinaryExpression,
	BitValueLiteral,
	BooleanLiteral,
	BooleanTest,
	CaseExpression,
	CastExpression,
	CollateExpression,
	ColumnReference,
	ConvertUsing,
	DefaultValue,
	ExistsExpression,
	Expression,
	Extract,
	FrameBound,
	FullTextMatch,
	FunctionArgument,
	FunctionCall,
	GetFormat,
	HexadecimalLiteral,
	InList,
	InSubquery,
	IntegerLiteral,
	Interval,
	JsonBehavior,
	JsonDualityObject,
	JsonDualityPair,
	JsonValue,
	LikeExpression,
	LocalVariable,
	MemberOf,
	NotExpression,
	NullLiteral,
	NullTest,
	NumericLiteral,
	OdbcEscape,
	OrExpression,
	Parameter,
	RegexpMatch,
	RowConstructor,
	ScalarSubquery,
	SortItem,
	SoundsLike,
	StringLiteral,
	SubqueryComparison,
	SystemVariable,
	TemporalLiteral,
	TimestampAdd,
	TimestampDiff,
	TrimExpression,
	TypeName,
	TypedArgument,
	UnaryExpression,
	UserVariable,
	VariableAssignment,
	WhenClause,
	WindowDefinition,
	WindowFrame,
	WindowReference,
	WindowSpecification,
} from './expressions.ts';
import type {
	Alias,
	Assignment,
	AssignmentTarget,
	CommonTableExpression,
	Cube,
	Delete,
	DeleteTarget,
	EmptyGroupingSet,
	ExportOption,
	FromItem,
	GroupingElement,
	GroupingSets,
	IndexElement,
	IndexHint,
	Insert,
	InsertTarget,
	IntoDumpfile,
	IntoOutfile,
	IntoVariables,
	Join,
	JsonTable,
	JsonTableExistsColumn,
	JsonTableNestedColumns,
	JsonTableValueColumn,
	LockingClause,
	OrdinalityColumn,
	ParenthesizedQuery,
	PreparableStatement,
	Relation,
	Rollup,
	RowAlias,
	Select,
	SelectStatement,
	SetItem,
	SetOperation,
	SubquerySource,
	TableSample,
	Target,
	Update,
	Values,
	WithClause,
} from './queries.ts';
import type {
	AddColumn,
	AddColumns,
	AddConstraint,
	AddPartition,
	AlterColumnAttribute,
	AlterConstraint,
	AlterIndex,
	AlterKeys,
	AlterOrderBy,
	AlterTable,
	ChangeColumn,
	CheckConstraint,
	CoalescePartition,
	ColumnPosition,
	ConvertCharacterSet,
	CreateIndex,
	DropColumn,
	DropConstraint,
	DropPartition,
	ExchangePartition,
	ForceRebuild,
	ModifyColumn,
	PartitionMaintenance,
	RemovePartitioning,
	RenameColumn,
	RenameIndex,
	RenameTo,
	ReorganizePartition,
	SecondaryEngineAction,
	TablespaceAction,
	Validation,
	ColumnAutoIncrement,
	ColumnCheck,
	ColumnComment,
	ColumnConstraint,
	ColumnDefault,
	ColumnDefinition,
	ColumnEngineAttribute,
	ColumnForeignKey,
	ColumnFormat,
	ColumnGenerated,
	ColumnMaskingPolicy,
	ColumnNotNull,
	ColumnNull,
	ColumnOnUpdate,
	ColumnPrimaryKey,
	ColumnSecondaryExclusion,
	ColumnSrid,
	ColumnStorage,
	ColumnUnique,
	ColumnVisibility,
	CreateTable,
	CreateTableAs,
	CreateTableLike,
	DefinitionOption,
	FileFormat,
	FileList,
	FileSpecification,
	ForeignKeyConstraint,
	IndexConstraint,
	MaxValue,
	OptionTables,
	OptionWord,
	PartitionBy,
	PartitionDefinition,
	PartitionMethod,
	PartitionValues,
	PrimaryKeyConstraint,
	SubpartitionDefinition,
	TableElement,
	UniqueConstraint,
} from './tables.ts';
import type {
	AlterInstance,
	CacheIndex,
	ChangeReplication,
	DatabasePair,
	Describe,
	Explain,
	ExplainConnection,
	Flush,
	FlushOption,
	FlushTables,
	GroupReplication,
	Histogram,
	Install,
	KeyCacheTable,
	Kill,
	LoadIndex,
	Maintenance,
	PurgeBinaryLogs,
	ReplicationList,
	ReplicationOption,
	ResetReplication,
	ResetPersist,
	ResetTarget,
	ServerCommand,
	Show,
	ShowCreate,
	ShowDiagnostics,
	ShowEngine,
	ShowGrants,
	ShowLogEvents,
	ShowProfile,
	StartReplica,
	StopReplica,
	Uninstall,
} from './administration.ts';
import type {
	AlterDatabase,
	AlterResourceGroup,
	AlterServer,
	AlterTablespace,
	AlterView,
	CpuRange,
	CreateDatabase,
	CreateResourceGroup,
	CreateServer,
	CreateSpatialReferenceSystem,
	CreateTablespace,
	CreateView,
	Drop,
	DropIndex,
	DropSpatialReferenceSystem,
	LogfileGroup,
	ObjectName,
	RenameTables,
	ServerOption,
	SpatialReferenceAttribute,
	TableRename,
	Truncate,
} from './definitions.ts';
import type {
	AlterEvent,
	AlterLibrary,
	AlterRoutine,
	Block,
	CaseStatement,
	ConditionClass,
	ConditionalBranch,
	CreateEvent,
	CreateFunction,
	CreateLibrary,
	CreateLoadableFunction,
	CreateProcedure,
	CreateTrigger,
	CursorStatement,
	DeclareCondition,
	DeclareCursor,
	DeclareHandler,
	DeclareVariables,
	DiagnosticsItem,
	ErrorCondition,
	EventAt,
	EventEvery,
	FetchCursor,
	GetDiagnostics,
	IfStatement,
	LabelJump,
	LibraryReference,
	LoopStatement,
	NamedCondition,
	RepeatStatement,
	Resignal,
	Return,
	RoutineComment,
	RoutineDataAccess,
	RoutineDeterminism,
	RoutineLanguage,
	RoutineLibraries,
	RoutineParameter,
	RoutineSecurity,
	Signal,
	SignalItem,
	SqlStateCondition,
	TriggerOrder,
	WhileStatement,
} from './programs.ts';
import type {
	AccountName,
	AccountOption,
	AccountRename,
	AdditionalFactor,
	AlterUser,
	AlterUserDefaultRole,
	CreateMaskingPolicy,
	CreateRole,
	CreateUser,
	DropAccount,
	FactorChange,
	FactorRegistration,
	GrantAs,
	GrantPrivileges,
	GrantProxy,
	GrantRoles,
	Identification,
	InitialAuthentication,
	Privilege,
	PrivilegeTarget,
	RenameUser,
	ReplacePassword,
	RevokePrivileges,
	RevokeProxy,
	RevokeRoles,
	RoleSelection,
	SecondaryPassword,
	SetDefaultRole,
	SetResourceGroup,
	SetRole,
	TlsOption,
	TlsRequirement,
	UserSpecification,
} from './security.ts';
import type {
	BeginTransaction,
	Binlog,
	BulkLoadSetting,
	Call,
	CloneInstance,
	CloneLocal,
	CommitTransaction,
	Deallocate,
	DoExpressions,
	Execute,
	HandlerClose,
	HandlerOpen,
	HandlerRead,
	Help,
	IgnoreLines,
	ImportTable,
	LoadData,
	LockInstance,
	LockTables,
	Prepare,
	ReleaseSavepoint,
	RollbackToSavepoint,
	RollbackTransaction,
	Savepoint,
	SetCharacterSet,
	SetNames,
	SetPassword,
	SetTransaction,
	SetVariables,
	SettingVariable,
	TableLock,
	Unlock,
	Use,
	VariableSetting,
	XaStatement,
	Xid,
} from './sessions.ts';
import type { ExplainableStatement, Statement } from './statement.ts';

/** Every node type of the MySQL AST. A test checks that each node interface of the type files is in this union. */
export type AstNode =
	| AccountName
	| AccountOption
	| AccountRename
	| AddColumn
	| AddColumns
	| AddConstraint
	| AddPartition
	| AdditionalFactor
	| Alias
	| AliasedArgument
	| AllColumns
	| AlterColumnAttribute
	| AlterConstraint
	| AlterDatabase
	| AlterEvent
	| AlterIndex
	| AlterInstance
	| AlterKeys
	| AlterLibrary
	| AlterOrderBy
	| AlterResourceGroup
	| AlterRoutine
	| AlterServer
	| AlterTable
	| AlterTablespace
	| AlterUser
	| AlterUserDefaultRole
	| AlterView
	| AndExpression
	| Assignment
	| AssignmentTarget
	| BeginTransaction
	| BetweenExpression
	| BinaryExpression
	| Binlog
	| BitValueLiteral
	| Block
	| BooleanLiteral
	| BooleanTest
	| BulkLoadSetting
	| CacheIndex
	| Call
	| CaseExpression
	| CaseStatement
	| CastExpression
	| ChangeColumn
	| ChangeReplication
	| CheckConstraint
	| CloneInstance
	| CloneLocal
	| CoalescePartition
	| CollateExpression
	| ColumnAutoIncrement
	| ColumnCheck
	| ColumnComment
	| ColumnDefault
	| ColumnDefinition
	| ColumnEngineAttribute
	| ColumnForeignKey
	| ColumnFormat
	| ColumnGenerated
	| ColumnMaskingPolicy
	| ColumnNotNull
	| ColumnNull
	| ColumnOnUpdate
	| ColumnPosition
	| ColumnPrimaryKey
	| ColumnReference
	| ColumnSecondaryExclusion
	| ColumnSrid
	| ColumnStorage
	| ColumnUnique
	| ColumnVisibility
	| CommitTransaction
	| CommonTableExpression
	| ConditionClass
	| ConditionalBranch
	| ConvertCharacterSet
	| ConvertUsing
	| CpuRange
	| CreateDatabase
	| CreateEvent
	| CreateFunction
	| CreateIndex
	| CreateLibrary
	| CreateLoadableFunction
	| CreateMaskingPolicy
	| CreateProcedure
	| CreateResourceGroup
	| CreateRole
	| CreateServer
	| CreateSpatialReferenceSystem
	| CreateTable
	| CreateTableAs
	| CreateTableLike
	| CreateTablespace
	| CreateTrigger
	| CreateUser
	| CreateView
	| Cube
	| CursorStatement
	| DatabasePair
	| Deallocate
	| DeclareCondition
	| DeclareCursor
	| DeclareHandler
	| DeclareVariables
	| DefaultValue
	| DefinitionOption
	| Delete
	| DeleteTarget
	| Describe
	| DiagnosticsItem
	| DoExpressions
	| Drop
	| DropAccount
	| DropColumn
	| DropConstraint
	| DropIndex
	| DropPartition
	| DropSpatialReferenceSystem
	| EmptyGroupingSet
	| ErrorCondition
	| EventAt
	| EventEvery
	| ExchangePartition
	| Execute
	| ExistsExpression
	| Explain
	| ExplainConnection
	| ExportOption
	| Extract
	| FactorChange
	| FactorRegistration
	| FetchCursor
	| FileFormat
	| FileList
	| FileSpecification
	| Flush
	| FlushOption
	| FlushTables
	| ForceRebuild
	| ForeignKeyConstraint
	| FrameBound
	| FullTextMatch
	| FunctionCall
	| GetDiagnostics
	| GetFormat
	| GrantAs
	| GrantPrivileges
	| GrantProxy
	| GrantRoles
	| GroupReplication
	| GroupingSets
	| HandlerClose
	| HandlerOpen
	| HandlerRead
	| Help
	| HexadecimalLiteral
	| Histogram
	| Identification
	| IfStatement
	| IgnoreLines
	| ImportTable
	| InList
	| InSubquery
	| IndexConstraint
	| IndexElement
	| IndexHint
	| InitialAuthentication
	| Insert
	| InsertTarget
	| Install
	| IntegerLiteral
	| Interval
	| IntoDumpfile
	| IntoOutfile
	| IntoVariables
	| Join
	| JsonBehavior
	| JsonDualityObject
	| JsonDualityPair
	| JsonTable
	| JsonTableExistsColumn
	| JsonTableNestedColumns
	| JsonTableValueColumn
	| JsonValue
	| KeyCacheTable
	| Kill
	| LabelJump
	| LibraryReference
	| LikeExpression
	| LoadData
	| LoadIndex
	| LocalVariable
	| LockInstance
	| LockTables
	| LockingClause
	| LogfileGroup
	| LoopStatement
	| Maintenance
	| MaxValue
	| MemberOf
	| ModifyColumn
	| NamedCondition
	| NotExpression
	| NullLiteral
	| NullTest
	| NumericLiteral
	| ObjectName
	| OdbcEscape
	| OptionTables
	| OptionWord
	| OrExpression
	| OrdinalityColumn
	| Parameter
	| ParenthesizedQuery
	| PartitionBy
	| PartitionDefinition
	| PartitionMaintenance
	| PartitionMethod
	| PartitionValues
	| Prepare
	| PrimaryKeyConstraint
	| Privilege
	| PrivilegeTarget
	| PurgeBinaryLogs
	| RegexpMatch
	| Relation
	| ReleaseSavepoint
	| RemovePartitioning
	| RenameColumn
	| RenameIndex
	| RenameTables
	| RenameTo
	| RenameUser
	| ReorganizePartition
	| RepeatStatement
	| ReplacePassword
	| ReplicationList
	| ReplicationOption
	| ResetReplication
	| ResetPersist
	| ResetTarget
	| Resignal
	| Return
	| RevokePrivileges
	| RevokeProxy
	| RevokeRoles
	| RoleSelection
	| RollbackToSavepoint
	| RollbackTransaction
	| Rollup
	| RoutineComment
	| RoutineDataAccess
	| RoutineDeterminism
	| RoutineLanguage
	| RoutineLibraries
	| RoutineParameter
	| RoutineSecurity
	| RowAlias
	| RowConstructor
	| Savepoint
	| ScalarSubquery
	| SecondaryEngineAction
	| SecondaryPassword
	| Select
	| ServerCommand
	| ServerOption
	| SetCharacterSet
	| SetDefaultRole
	| SetNames
	| SetOperation
	| SetPassword
	| SetResourceGroup
	| SetRole
	| SetTransaction
	| SetVariables
	| SettingVariable
	| Show
	| ShowCreate
	| ShowDiagnostics
	| ShowEngine
	| ShowGrants
	| ShowLogEvents
	| ShowProfile
	| Signal
	| SignalItem
	| SortItem
	| SoundsLike
	| SpatialReferenceAttribute
	| SqlStateCondition
	| StartReplica
	| StopReplica
	| StringLiteral
	| SubpartitionDefinition
	| SubqueryComparison
	| SubquerySource
	| SystemVariable
	| TableLock
	| TableRename
	| TableSample
	| TablespaceAction
	| Target
	| TemporalLiteral
	| TimestampAdd
	| TimestampDiff
	| TlsOption
	| TlsRequirement
	| TriggerOrder
	| TrimExpression
	| Truncate
	| TypeName
	| TypedArgument
	| UnaryExpression
	| Uninstall
	| UniqueConstraint
	| Unlock
	| Update
	| Use
	| UserSpecification
	| UserVariable
	| Validation
	| Values
	| VariableAssignment
	| VariableSetting
	| WhenClause
	| WhileStatement
	| WindowDefinition
	| WindowFrame
	| WindowReference
	| WindowSpecification
	| WithClause
	| XaStatement
	| Xid;

/** The node types of MySQL, as the parameter of the shared nodes. */
export interface MysqlNodes extends DialectNodes {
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
	readonly functionExpression: FunctionCall;
	readonly whenClause: WhenClause;
	readonly windowDefinition: WindowDefinition;
	readonly windowSpecification: WindowSpecification;
	readonly windowFrame: WindowFrame;
	readonly frameBound: FrameBound;
	readonly assignmentTarget: AssignmentTarget;
	readonly setItem: SetItem;
	readonly returning: never;
	readonly indexElement: IndexElement;
	readonly columnConstraint: ColumnConstraint;
	readonly tableElement: TableElement;
}
