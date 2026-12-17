import type { DialectNodes } from '../../../shared/ast/node.ts';
import type {
	AllColumns,
	AndExpression,
	BetweenExpression,
	BinaryExpression,
	BlobLiteral,
	BooleanLiteral,
	CaseExpression,
	CastExpression,
	CollateExpression,
	ColumnReference,
	DistinctFrom,
	ExistsExpression,
	Expression,
	FrameBound,
	FunctionCall,
	InList,
	InSubquery,
	InTable,
	IntegerLiteral,
	LikeExpression,
	NotExpression,
	NullLiteral,
	NullTest,
	NumericLiteral,
	OrExpression,
	Parameter,
	PatternMatch,
	Raise,
	RowConstructor,
	ScalarSubquery,
	SortItem,
	SqlValueFunction,
	StringLiteral,
	TypeName,
	UnaryExpression,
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
	ConflictTarget,
	Delete,
	FromItem,
	FunctionSource,
	IndexElement,
	Insert,
	InsertTarget,
	Join,
	MultipleAssignment,
	OnConflict,
	PreparableStatement,
	Relation,
	ReturningClause,
	Select,
	SelectStatement,
	SetItem,
	SetOperation,
	SubquerySource,
	Target,
	Update,
	Values,
	WithClause,
} from './queries.ts';
import type { Statement } from './statement.ts';
import type {
	CheckConstraint,
	ColumnCheck,
	ColumnConstraint,
	ColumnDefault,
	ColumnDeferral,
	ColumnDefinition,
	ColumnForeignKey,
	ColumnGenerated,
	ColumnNotNull,
	ColumnNull,
	ColumnPrimaryKey,
	ColumnUnique,
	CreateTable,
	CreateTableAs,
	ForeignKeyConstraint,
	PrimaryKeyConstraint,
	TableElement,
	UniqueConstraint,
} from './tables.ts';

/** Every node type of the SQLite AST. A test checks that each node interface of the type files is in this union. */
export type AstNode =
	| Alias
	| AllColumns
	| AndExpression
	| Assignment
	| AssignmentTarget
	| BetweenExpression
	| BinaryExpression
	| BlobLiteral
	| BooleanLiteral
	| CaseExpression
	| CastExpression
	| CheckConstraint
	| CollateExpression
	| ColumnCheck
	| ColumnDefault
	| ColumnDeferral
	| ColumnDefinition
	| ColumnForeignKey
	| ColumnGenerated
	| ColumnNotNull
	| ColumnNull
	| ColumnPrimaryKey
	| ColumnReference
	| ColumnUnique
	| CommonTableExpression
	| ConflictTarget
	| CreateTable
	| CreateTableAs
	| Delete
	| DistinctFrom
	| ExistsExpression
	| ForeignKeyConstraint
	| FrameBound
	| FunctionCall
	| FunctionSource
	| IndexElement
	| InList
	| Insert
	| InsertTarget
	| InSubquery
	| InTable
	| IntegerLiteral
	| Join
	| LikeExpression
	| MultipleAssignment
	| NotExpression
	| NullLiteral
	| NullTest
	| NumericLiteral
	| OnConflict
	| OrExpression
	| Parameter
	| PatternMatch
	| PrimaryKeyConstraint
	| Raise
	| Relation
	| ReturningClause
	| RowConstructor
	| ScalarSubquery
	| Select
	| SetOperation
	| SortItem
	| SqlValueFunction
	| StringLiteral
	| SubquerySource
	| Target
	| TypeName
	| UnaryExpression
	| UniqueConstraint
	| Update
	| Values
	| WhenClause
	| WindowDefinition
	| WindowFrame
	| WindowReference
	| WindowSpecification
	| WithClause;

/** The node types of SQLite, as the parameter of the shared nodes. */
export interface SqliteNodes extends DialectNodes {
	readonly node: AstNode;
	readonly statement: Statement;
	readonly expression: Expression;
	readonly selectStatement: SelectStatement;
	readonly preparableStatement: PreparableStatement;
	readonly fromItem: FromItem;
	readonly alias: Alias;
	readonly relation: Relation;
	readonly target: Target;
	readonly withClause: WithClause;
	readonly commonTableExpression: CommonTableExpression;
	readonly groupingElement: Expression;
	readonly sortItem: SortItem;
	readonly typeName: TypeName;
	readonly functionArgument: Expression;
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
