import type { DialectNodes } from '../../../../../shared/ast/node.ts';
import type {
	AllColumns,
	AndExpression,
	ArrayConstructor,
	ArraySubquery,
	ArrayType,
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
	ColumnTypeReference,
	ColumnsExpression,
	DefaultValue,
	DistinctFrom,
	EnumType,
	ExistsExpression,
	Expression,
	FieldAccess,
	FrameBound,
	FunctionArgument,
	FunctionCall,
	GroupingExpression,
	HexStringLiteral,
	InExpression,
	InList,
	InSubquery,
	IntegerLiteral,
	IntervalExpression,
	IsOfType,
	Lambda,
	LikeExpression,
	ListComprehension,
	ListLiteral,
	ListType,
	MapEntry,
	MapLiteral,
	MapType,
	NamedArgument,
	NotExpression,
	NullLiteral,
	NullTest,
	NumericLiteral,
	OrExpression,
	Overlaps,
	Parameter,
	PatternMatch,
	PositionalReference,
	PostfixExpression,
	QuantifiedComparison,
	RowConstructor,
	ScalarSubquery,
	Slice,
	SortItem,
	StarRename,
	StarReplace,
	StringLiteral,
	StructField,
	StructLiteral,
	StructType,
	Subscript,
	TreatExpression,
	TupleType,
	Type,
	TypeField,
	TypeName,
	UnaryExpression,
	UnionType,
	UnpackExpression,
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
	AtClause,
	ColumnDefinitionItem,
	CommonTableExpression,
	ConflictTarget,
	Delete,
	Cube,
	EmptyGroupingSet,
	FromItem,
	GroupingElement,
	GroupingSets,
	FunctionSource,
	IndexElement,
	Insert,
	InsertTarget,
	Into,
	Join,
	LockingClause,
	Merge,
	MergeInsert,
	MergeOtherAction,
	MergeUpdate,
	MergeWhenClause,
	MultipleAssignment,
	Nearest,
	OnConflict,
	Pivot,
	PivotValue,
	PreparableStatement,
	Relation,
	ReturningClause,
	Rollup,
	Sample,
	Select,
	SelectStatement,
	SetItem,
	ShowSource,
	SetOperation,
	SubquerySource,
	Target,
	Truncate,
	Unpivot,
	UnpivotValue,
	Update,
	Values,
	WithClause,
} from './queries.ts';
import type {
	AddColumn,
	AddConstraint,
	AlterColumnDefault,
	AlterColumnIdentity,
	AlterColumnNotNull,
	AlterColumnSetting,
	AlterColumnType,
	AlterDatabase,
	AlterGenericOptions,
	AlterSchema,
	AlterSequence,
	AlterTable,
	CheckConstraint,
	ColumnCheck,
	ColumnCompression,
	ColumnConstraint,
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
	Comment,
	ConstraintAction,
	CreateIndex,
	CreateMacro,
	CreateSchema,
	CreateSecret,
	CreateSequence,
	CreateTable,
	CreateTableAs,
	CreateTableAsExecute,
	CreateTrigger,
	CreateType,
	CreateView,
	Drop,
	DropColumn,
	DropSecret,
	ForeignKeyConstraint,
	GenericOptionChange,
	MacroDefinition,
	MacroParameter,
	ObjectName,
	PrimaryKeyConstraint,
	RenameColumn,
	RenameConstraint,
	RenameTable,
	SequenceOption,
	SetPartitionedBy,
	SetSchema,
	SetSortedBy,
	SetTableOption,
	SortList,
	TableElement,
	TableLike,
	TableLikeOption,
	TriggerReference,
	UniqueConstraint,
	UtilityOption,
} from './tables.ts';
import type {
	Attach,
	AttachExternalResource,
	BeginTransaction,
	Call,
	Checkpoint,
	CommitTransaction,
	Connect,
	Copy,
	CopyDatabase,
	CreateExtensionRepository,
	CreateExternalResource,
	Deallocate,
	DestroyExternalResource,
	Detach,
	Disconnect,
	Execute,
	Explain,
	ExplainableStatement,
	ExportDatabase,
	ExternalResource,
	ImportDatabase,
	InstallExtension,
	LoadExtension,
	Pragma,
	Prepare,
	RegisterExternalResource,
	ReleaseSavepoint,
	ResetVariable,
	RollbackToSavepoint,
	RollbackTransaction,
	Savepoint,
	SetVariable,
	UpdateExtensions,
	Use,
	Vacuum,
} from './utility.ts';
import type { Statement } from './statement.ts';

/** Every node type of the DuckDB AST. A test checks that each node interface of the type files is in this union. */
export type AstNode =
	| AddColumn
	| AddConstraint
	| Alias
	| AllColumns
	| AlterColumnDefault
	| AlterColumnIdentity
	| AlterColumnNotNull
	| AlterColumnSetting
	| AlterColumnType
	| AlterDatabase
	| AlterGenericOptions
	| AlterSchema
	| AlterSequence
	| AlterTable
	| AndExpression
	| ArrayConstructor
	| ArraySubquery
	| ArrayType
	| Assignment
	| AssignmentTarget
	| AtClause
	| AtTimeZone
	| Attach
	| AttachExternalResource
	| BeginTransaction
	| BetweenExpression
	| BinaryExpression
	| BitStringLiteral
	| BooleanLiteral
	| BooleanTest
	| Call
	| CaseExpression
	| CastExpression
	| CheckConstraint
	| Checkpoint
	| CoalesceExpression
	| CollateExpression
	| CollationFor
	| ColumnCheck
	| ColumnCompression
	| ColumnConstraintAttribute
	| ColumnDefault
	| ColumnDefinition
	| ColumnDefinitionItem
	| ColumnForeignKey
	| ColumnGenerated
	| ColumnIdentity
	| ColumnNotNull
	| ColumnNull
	| ColumnPrimaryKey
	| ColumnReference
	| ColumnTypeReference
	| ColumnUnique
	| ColumnsExpression
	| Comment
	| CommitTransaction
	| CommonTableExpression
	| ConflictTarget
	| Connect
	| ConstraintAction
	| Copy
	| Cube
	| CopyDatabase
	| CreateExtensionRepository
	| CreateExternalResource
	| CreateIndex
	| CreateMacro
	| CreateSchema
	| CreateSecret
	| CreateSequence
	| CreateTable
	| CreateTableAs
	| CreateTableAsExecute
	| CreateTrigger
	| CreateType
	| CreateView
	| Deallocate
	| DefaultValue
	| Delete
	| DestroyExternalResource
	| Detach
	| Disconnect
	| DistinctFrom
	| Drop
	| EmptyGroupingSet
	| DropColumn
	| DropSecret
	| EnumType
	| Execute
	| ExistsExpression
	| Explain
	| ExportDatabase
	| ExternalResource
	| FieldAccess
	| ForeignKeyConstraint
	| FrameBound
	| FunctionCall
	| FunctionSource
	| GenericOptionChange
	| GroupingExpression
	| GroupingSets
	| HexStringLiteral
	| ImportDatabase
	| InExpression
	| InList
	| InSubquery
	| IndexElement
	| Insert
	| InsertTarget
	| InstallExtension
	| IntegerLiteral
	| IntervalExpression
	| Into
	| IsOfType
	| Join
	| Lambda
	| LikeExpression
	| ListComprehension
	| ListLiteral
	| ListType
	| LoadExtension
	| LockingClause
	| MacroDefinition
	| MacroParameter
	| MapEntry
	| MapLiteral
	| MapType
	| Merge
	| MergeInsert
	| MergeOtherAction
	| MergeUpdate
	| MergeWhenClause
	| MultipleAssignment
	| NamedArgument
	| Nearest
	| NotExpression
	| NullLiteral
	| NullTest
	| NumericLiteral
	| ObjectName
	| OnConflict
	| OrExpression
	| Overlaps
	| Parameter
	| PatternMatch
	| Pivot
	| PivotValue
	| PositionalReference
	| PostfixExpression
	| Pragma
	| Prepare
	| PrimaryKeyConstraint
	| QuantifiedComparison
	| RegisterExternalResource
	| Relation
	| ReleaseSavepoint
	| RenameColumn
	| RenameConstraint
	| RenameTable
	| ResetVariable
	| ReturningClause
	| Rollup
	| RollbackToSavepoint
	| RollbackTransaction
	| RowConstructor
	| Sample
	| Savepoint
	| ScalarSubquery
	| Select
	| SequenceOption
	| SetOperation
	| SetPartitionedBy
	| SetSchema
	| SetSortedBy
	| SetTableOption
	| SetVariable
	| ShowSource
	| Slice
	| SortItem
	| SortList
	| StarRename
	| StarReplace
	| StringLiteral
	| StructField
	| StructLiteral
	| StructType
	| SubquerySource
	| Subscript
	| TableLike
	| TableLikeOption
	| Target
	| TreatExpression
	| TriggerReference
	| Truncate
	| TupleType
	| TypeField
	| TypeName
	| UnaryExpression
	| UnionType
	| UniqueConstraint
	| UnpackExpression
	| Unpivot
	| UnpivotValue
	| Update
	| UpdateExtensions
	| Use
	| UtilityOption
	| Vacuum
	| Values
	| WhenClause
	| WindowDefinition
	| WindowFrame
	| WindowReference
	| WindowSpecification
	| WithClause;

/** The node types of DuckDB, as the parameter of the shared nodes. */
export interface DuckdbNodes extends DialectNodes {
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
	readonly typeName: Type;
	readonly functionArgument: FunctionArgument;
	readonly functionExpression: FunctionCall;
	readonly whenClause: WhenClause;
	readonly windowDefinition: WindowDefinition;
	readonly windowSpecification: WindowSpecification;
	readonly windowFrame: WindowFrame;
	readonly frameBound: FrameBound;
	readonly assignmentTarget: AssignmentTarget;
	readonly setItem: SetItem;
	readonly returning: ReturningClause;
	readonly indexElement: IndexElement;
	readonly columnConstraint: ColumnConstraint;
	readonly tableElement: TableElement;
}
