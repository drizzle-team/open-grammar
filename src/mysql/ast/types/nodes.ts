import type { DialectNodes } from '../../../shared/ast/node.ts';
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
	CheckConstraint,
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
import type { Statement } from './statement.ts';

/** Every node type of the MySQL AST. A test checks that each node interface of the type files is in this union. */
export type AstNode =
	| Alias
	| AliasedArgument
	| AllColumns
	| AndExpression
	| Assignment
	| AssignmentTarget
	| BetweenExpression
	| BinaryExpression
	| BitValueLiteral
	| BooleanLiteral
	| BooleanTest
	| CaseExpression
	| CastExpression
	| CheckConstraint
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
	| ColumnPrimaryKey
	| ColumnReference
	| ColumnSecondaryExclusion
	| ColumnSrid
	| ColumnStorage
	| ColumnUnique
	| ColumnVisibility
	| CommonTableExpression
	| ConvertUsing
	| CreateTable
	| CreateTableAs
	| CreateTableLike
	| Cube
	| DefaultValue
	| DefinitionOption
	| Delete
	| DeleteTarget
	| EmptyGroupingSet
	| ExistsExpression
	| ExportOption
	| Extract
	| FileFormat
	| FileList
	| FileSpecification
	| ForeignKeyConstraint
	| FrameBound
	| FullTextMatch
	| FunctionCall
	| GetFormat
	| GroupingSets
	| HexadecimalLiteral
	| InList
	| InSubquery
	| IndexConstraint
	| IndexElement
	| IndexHint
	| Insert
	| InsertTarget
	| IntegerLiteral
	| Interval
	| IntoDumpfile
	| IntoOutfile
	| IntoVariables
	| Join
	| JsonBehavior
	| JsonTable
	| JsonTableExistsColumn
	| JsonTableNestedColumns
	| JsonTableValueColumn
	| JsonValue
	| LikeExpression
	| LocalVariable
	| LockingClause
	| MaxValue
	| MemberOf
	| NotExpression
	| NullLiteral
	| NullTest
	| NumericLiteral
	| OdbcEscape
	| OptionTables
	| OptionWord
	| OrExpression
	| OrdinalityColumn
	| Parameter
	| ParenthesizedQuery
	| PartitionBy
	| PartitionDefinition
	| PartitionMethod
	| PartitionValues
	| PrimaryKeyConstraint
	| RegexpMatch
	| Relation
	| Rollup
	| RowAlias
	| RowConstructor
	| ScalarSubquery
	| Select
	| SetOperation
	| SortItem
	| SoundsLike
	| StringLiteral
	| SubpartitionDefinition
	| SubqueryComparison
	| SubquerySource
	| SystemVariable
	| TableSample
	| Target
	| TemporalLiteral
	| TimestampAdd
	| TimestampDiff
	| TrimExpression
	| TypeName
	| TypedArgument
	| UnaryExpression
	| UniqueConstraint
	| Update
	| UserVariable
	| Values
	| VariableAssignment
	| WhenClause
	| WindowDefinition
	| WindowFrame
	| WindowReference
	| WindowSpecification
	| WithClause;

/** The node types of MySQL, as the parameter of the shared nodes. */
export interface MysqlNodes extends DialectNodes {
	readonly node: AstNode;
	readonly statement: Statement;
	readonly expression: Expression;
	readonly selectStatement: SelectStatement;
	readonly preparableStatement: PreparableStatement;
	readonly explainableStatement: Statement;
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
