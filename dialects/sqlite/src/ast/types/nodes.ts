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
import type {
	AddColumn,
	AddConstraint,
	AlterColumnNotNull,
	AlterTable,
	AlterTableAction,
	CheckConstraint,
	ColumnCheck,
	ColumnClause,
	ColumnDefault,
	ColumnDefinition,
	ColumnForeignKey,
	ColumnGenerated,
	ColumnNotNull,
	ColumnNull,
	ColumnPrimaryKey,
	ColumnUnique,
	CreateIndex,
	CreateTable,
	CreateTableAs,
	CreateTrigger,
	CreateView,
	CreateVirtualTable,
	DropColumn,
	DropConstraint,
	ForeignKeyConstraint,
	PrimaryKeyConstraint,
	RenameColumn,
	RenameTable,
	TableConstraint,
	TableStatement,
	TriggerStep,
	UniqueConstraint,
} from './tables.ts';
import type {
	Analyze,
	Attach,
	BeginTransaction,
	CommitTransaction,
	Detach,
	Drop,
	Explain,
	ExplainableStatement,
	ObjectName,
	Pragma,
	Reindex,
	ReleaseSavepoint,
	RollbackToSavepoint,
	RollbackTransaction,
	Savepoint,
	UtilityStatement,
	Vacuum,
} from './utility.ts';
import type {
	Statement,
} from './statement.ts';
import type { KindsOf, NodeKind } from '../schema.ts';

/** Every node type of the AST. */
export type AstNode = SqliteNodes[NodeKind];

/**
 * The type of each kind and each group of the schema by its name there. The fields of the nodes take their types from this map,
 * so that hover texts and errors show the names of the interfaces. The compiler reports a name of the schema that is missing here.
 */
export interface SqliteNodes {
	readonly node: AstNode;

	readonly expression: Expression;
	readonly numberValue: SqliteNodes[KindsOf<'numberValue'>];
	readonly selectStatement: SelectStatement;
	readonly fromItem: FromItem;
	readonly setItem: SetItem;
	readonly preparableStatement: PreparableStatement;
	readonly columnClause: ColumnClause;
	readonly tableConstraint: TableConstraint;
	readonly triggerStep: TriggerStep;
	readonly alterTableAction: AlterTableAction;
	readonly tableStatement: TableStatement;
	readonly explainableStatement: ExplainableStatement;
	readonly utilityStatement: UtilityStatement;
	readonly statement: Statement;
	readonly dataType: SqliteNodes[KindsOf<'dataType'>];
	readonly functionArgument: SqliteNodes[KindsOf<'functionArgument'>];
	readonly windowTarget: SqliteNodes[KindsOf<'windowTarget'>];
	readonly groupingElement: SqliteNodes[KindsOf<'groupingElement'>];
	readonly functionExpression: SqliteNodes[KindsOf<'functionExpression'>];

	readonly addColumn: AddColumn;
	readonly addConstraint: AddConstraint;
	readonly alias: Alias;
	readonly allColumns: AllColumns;
	readonly alterColumnNotNull: AlterColumnNotNull;
	readonly alterTable: AlterTable;
	readonly analyze: Analyze;
	readonly and: AndExpression;
	readonly assignment: Assignment;
	readonly assignmentTarget: AssignmentTarget;
	readonly attach: Attach;
	readonly beginTransaction: BeginTransaction;
	readonly between: BetweenExpression;
	readonly binaryExpression: BinaryExpression;
	readonly blobLiteral: BlobLiteral;
	readonly booleanLiteral: BooleanLiteral;
	readonly case: CaseExpression;
	readonly cast: CastExpression;
	readonly checkConstraint: CheckConstraint;
	readonly collate: CollateExpression;
	readonly columnCheck: ColumnCheck;
	readonly columnDefault: ColumnDefault;
	readonly columnDefinition: ColumnDefinition;
	readonly columnForeignKey: ColumnForeignKey;
	readonly columnGenerated: ColumnGenerated;
	readonly columnNotNull: ColumnNotNull;
	readonly columnNull: ColumnNull;
	readonly columnPrimaryKey: ColumnPrimaryKey;
	readonly columnReference: ColumnReference;
	readonly columnUnique: ColumnUnique;
	readonly commitTransaction: CommitTransaction;
	readonly commonTableExpression: CommonTableExpression;
	readonly conflictTarget: ConflictTarget;
	readonly createIndex: CreateIndex;
	readonly createTable: CreateTable;
	readonly createTableAs: CreateTableAs;
	readonly createTrigger: CreateTrigger;
	readonly createView: CreateView;
	readonly createVirtualTable: CreateVirtualTable;
	readonly delete: Delete;
	readonly detach: Detach;
	readonly distinctFrom: DistinctFrom;
	readonly drop: Drop;
	readonly dropColumn: DropColumn;
	readonly dropConstraint: DropConstraint;
	readonly exists: ExistsExpression;
	readonly explain: Explain;
	readonly foreignKeyConstraint: ForeignKeyConstraint;
	readonly frameBound: FrameBound;
	readonly functionCall: FunctionCall;
	readonly functionSource: FunctionSource;
	readonly inList: InList;
	readonly inSubquery: InSubquery;
	readonly inTable: InTable;
	readonly indexElement: IndexElement;
	readonly insert: Insert;
	readonly insertTarget: InsertTarget;
	readonly integerLiteral: IntegerLiteral;
	readonly join: Join;
	readonly like: LikeExpression;
	readonly multipleAssignment: MultipleAssignment;
	readonly not: NotExpression;
	readonly nullLiteral: NullLiteral;
	readonly nullTest: NullTest;
	readonly numericLiteral: NumericLiteral;
	readonly objectName: ObjectName;
	readonly onConflict: OnConflict;
	readonly or: OrExpression;
	readonly parameter: Parameter;
	readonly patternMatch: PatternMatch;
	readonly pragma: Pragma;
	readonly primaryKeyConstraint: PrimaryKeyConstraint;
	readonly raise: Raise;
	readonly reindex: Reindex;
	readonly relation: Relation;
	readonly releaseSavepoint: ReleaseSavepoint;
	readonly renameColumn: RenameColumn;
	readonly renameTable: RenameTable;
	readonly returning: ReturningClause;
	readonly rollbackToSavepoint: RollbackToSavepoint;
	readonly rollbackTransaction: RollbackTransaction;
	readonly row: RowConstructor;
	readonly savepoint: Savepoint;
	readonly scalarSubquery: ScalarSubquery;
	readonly select: Select;
	readonly setOperation: SetOperation;
	readonly sortItem: SortItem;
	readonly sqlValueFunction: SqlValueFunction;
	readonly stringLiteral: StringLiteral;
	readonly subquerySource: SubquerySource;
	readonly target: Target;
	readonly typeName: TypeName;
	readonly unaryExpression: UnaryExpression;
	readonly uniqueConstraint: UniqueConstraint;
	readonly update: Update;
	readonly vacuum: Vacuum;
	readonly values: Values;
	readonly whenClause: WhenClause;
	readonly windowDefinition: WindowDefinition;
	readonly windowFrame: WindowFrame;
	readonly windowReference: WindowReference;
	readonly windowSpecification: WindowSpecification;
	readonly with: WithClause;
}
