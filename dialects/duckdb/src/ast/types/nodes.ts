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
	Cube,
	Delete,
	EmptyGroupingSet,
	FromItem,
	FunctionSource,
	GroupingElement,
	GroupingSets,
	IndexElement,
	Insert,
	InsertTarget,
	Into,
	Join,
	LockingClause,
	Merge,
	MergeAction,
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
	SetOperation,
	ShowSource,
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
	AlterTableAction,
	CheckConstraint,
	ColumnCheck,
	ColumnClause,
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
	SequenceOptions,
	SetPartitionedBy,
	SetSchema,
	SetSortedBy,
	SetTableOption,
	SortList,
	TableConstraint,
	TableLike,
	TableLikeOption,
	TableStatement,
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
	PreparedStatement,
	RegisterExternalResource,
	ReleaseSavepoint,
	ResetVariable,
	RollbackToSavepoint,
	RollbackTransaction,
	Savepoint,
	SetVariable,
	UpdateExtensions,
	Use,
	UtilityStatement,
	Vacuum,
} from './utility.ts';
import type {
	Statement,
} from './statement.ts';
import type { KindsOf, NodeKind } from '../schema.ts';

/** Every node type of the AST. */
export type AstNode = DuckdbNodes[NodeKind];

/**
 * The type of each kind and each group of the schema by its name there. The fields of the nodes take their types from this map,
 * so that hover texts and errors show the names of the interfaces. The compiler reports a name of the schema that is missing here.
 */
export interface DuckdbNodes {
	readonly node: AstNode;

	readonly expression: Expression;
	readonly selectStatement: SelectStatement;
	readonly type: Type;
	readonly functionArgument: FunctionArgument;
	readonly fromItem: FromItem;
	readonly setItem: SetItem;
	readonly mergeAction: MergeAction;
	readonly preparableStatement: PreparableStatement;
	readonly groupingElement: GroupingElement;
	readonly utilityOptionValue: DuckdbNodes[KindsOf<'utilityOptionValue'>];
	readonly columnClause: ColumnClause;
	readonly tableConstraint: TableConstraint;
	readonly schemaElement: DuckdbNodes[KindsOf<'schemaElement'>];
	readonly macroBody: DuckdbNodes[KindsOf<'macroBody'>];
	readonly triggerStatement: DuckdbNodes[KindsOf<'triggerStatement'>];
	readonly alterTableAction: AlterTableAction;
	readonly schemaAction: DuckdbNodes[KindsOf<'schemaAction'>];
	readonly tableStatement: TableStatement;
	readonly preparedStatement: PreparedStatement;
	readonly utilityStatement: UtilityStatement;
	readonly explainableStatement: ExplainableStatement;
	readonly statement: Statement;
	readonly dataType: DuckdbNodes[KindsOf<'dataType'>];
	readonly windowTarget: DuckdbNodes[KindsOf<'windowTarget'>];
	readonly functionExpression: DuckdbNodes[KindsOf<'functionExpression'>];
	readonly numberValue: DuckdbNodes[KindsOf<'numberValue'>];

	readonly addColumn: AddColumn;
	readonly addConstraint: AddConstraint;
	readonly alias: Alias;
	readonly allColumns: AllColumns;
	readonly alterColumnDefault: AlterColumnDefault;
	readonly alterColumnIdentity: AlterColumnIdentity;
	readonly alterColumnNotNull: AlterColumnNotNull;
	readonly alterColumnSetting: AlterColumnSetting;
	readonly alterColumnType: AlterColumnType;
	readonly alterDatabase: AlterDatabase;
	readonly alterGenericOptions: AlterGenericOptions;
	readonly alterSchema: AlterSchema;
	readonly alterSequence: AlterSequence;
	readonly alterTable: AlterTable;
	readonly and: AndExpression;
	readonly arrayConstructor: ArrayConstructor;
	readonly arraySubquery: ArraySubquery;
	readonly arrayType: ArrayType;
	readonly assignment: Assignment;
	readonly assignmentTarget: AssignmentTarget;
	readonly atClause: AtClause;
	readonly atTimeZone: AtTimeZone;
	readonly attach: Attach;
	readonly attachExternalResource: AttachExternalResource;
	readonly beginTransaction: BeginTransaction;
	readonly between: BetweenExpression;
	readonly binaryExpression: BinaryExpression;
	readonly bitStringLiteral: BitStringLiteral;
	readonly booleanLiteral: BooleanLiteral;
	readonly booleanTest: BooleanTest;
	readonly call: Call;
	readonly case: CaseExpression;
	readonly cast: CastExpression;
	readonly checkConstraint: CheckConstraint;
	readonly checkpoint: Checkpoint;
	readonly coalesce: CoalesceExpression;
	readonly collate: CollateExpression;
	readonly collationFor: CollationFor;
	readonly columnCheck: ColumnCheck;
	readonly columnDefault: ColumnDefault;
	readonly columnDefinition: ColumnDefinition;
	readonly columnDefinitionItem: ColumnDefinitionItem;
	readonly columnForeignKey: ColumnForeignKey;
	readonly columnGenerated: ColumnGenerated;
	readonly columnIdentity: ColumnIdentity;
	readonly columnNotNull: ColumnNotNull;
	readonly columnNull: ColumnNull;
	readonly columnPrimaryKey: ColumnPrimaryKey;
	readonly columnReference: ColumnReference;
	readonly columnTypeReference: ColumnTypeReference;
	readonly columnUnique: ColumnUnique;
	readonly columns: ColumnsExpression;
	readonly comment: Comment;
	readonly commitTransaction: CommitTransaction;
	readonly commonTableExpression: CommonTableExpression;
	readonly conflictTarget: ConflictTarget;
	readonly connect: Connect;
	readonly constraintAction: ConstraintAction;
	readonly copy: Copy;
	readonly copyDatabase: CopyDatabase;
	readonly createExtensionRepository: CreateExtensionRepository;
	readonly createExternalResource: CreateExternalResource;
	readonly createIndex: CreateIndex;
	readonly createMacro: CreateMacro;
	readonly createSchema: CreateSchema;
	readonly createSecret: CreateSecret;
	readonly createSequence: CreateSequence;
	readonly createTable: CreateTable;
	readonly createTableAs: CreateTableAs;
	readonly createTableAsExecute: CreateTableAsExecute;
	readonly createTrigger: CreateTrigger;
	readonly createType: CreateType;
	readonly createView: CreateView;
	readonly cube: Cube;
	readonly deallocate: Deallocate;
	readonly default: DefaultValue;
	readonly delete: Delete;
	readonly destroyExternalResource: DestroyExternalResource;
	readonly detach: Detach;
	readonly disconnect: Disconnect;
	readonly distinctFrom: DistinctFrom;
	readonly drop: Drop;
	readonly dropColumn: DropColumn;
	readonly dropSecret: DropSecret;
	readonly emptyGroupingSet: EmptyGroupingSet;
	readonly enumType: EnumType;
	readonly execute: Execute;
	readonly exists: ExistsExpression;
	readonly explain: Explain;
	readonly exportDatabase: ExportDatabase;
	readonly externalResource: ExternalResource;
	readonly fieldAccess: FieldAccess;
	readonly foreignKeyConstraint: ForeignKeyConstraint;
	readonly frameBound: FrameBound;
	readonly functionCall: FunctionCall;
	readonly functionSource: FunctionSource;
	readonly genericOptionChange: GenericOptionChange;
	readonly grouping: GroupingExpression;
	readonly groupingSets: GroupingSets;
	readonly hexStringLiteral: HexStringLiteral;
	readonly importDatabase: ImportDatabase;
	readonly inExpression: InExpression;
	readonly inList: InList;
	readonly inSubquery: InSubquery;
	readonly indexElement: IndexElement;
	readonly insert: Insert;
	readonly insertTarget: InsertTarget;
	readonly installExtension: InstallExtension;
	readonly integerLiteral: IntegerLiteral;
	readonly interval: IntervalExpression;
	readonly into: Into;
	readonly isOfType: IsOfType;
	readonly join: Join;
	readonly lambda: Lambda;
	readonly like: LikeExpression;
	readonly listComprehension: ListComprehension;
	readonly listLiteral: ListLiteral;
	readonly listType: ListType;
	readonly loadExtension: LoadExtension;
	readonly lockingClause: LockingClause;
	readonly macroDefinition: MacroDefinition;
	readonly macroParameter: MacroParameter;
	readonly mapEntry: MapEntry;
	readonly mapLiteral: MapLiteral;
	readonly mapType: MapType;
	readonly merge: Merge;
	readonly mergeInsert: MergeInsert;
	readonly mergeOtherAction: MergeOtherAction;
	readonly mergeUpdate: MergeUpdate;
	readonly mergeWhenClause: MergeWhenClause;
	readonly multipleAssignment: MultipleAssignment;
	readonly namedArgument: NamedArgument;
	readonly nearest: Nearest;
	readonly not: NotExpression;
	readonly nullLiteral: NullLiteral;
	readonly nullTest: NullTest;
	readonly numericLiteral: NumericLiteral;
	readonly objectName: ObjectName;
	readonly onConflict: OnConflict;
	readonly or: OrExpression;
	readonly overlaps: Overlaps;
	readonly parameter: Parameter;
	readonly patternMatch: PatternMatch;
	readonly pivot: Pivot;
	readonly pivotValue: PivotValue;
	readonly positionalReference: PositionalReference;
	readonly postfixExpression: PostfixExpression;
	readonly pragma: Pragma;
	readonly prepare: Prepare;
	readonly primaryKeyConstraint: PrimaryKeyConstraint;
	readonly quantifiedComparison: QuantifiedComparison;
	readonly registerExternalResource: RegisterExternalResource;
	readonly relation: Relation;
	readonly releaseSavepoint: ReleaseSavepoint;
	readonly renameColumn: RenameColumn;
	readonly renameConstraint: RenameConstraint;
	readonly renameTable: RenameTable;
	readonly resetVariable: ResetVariable;
	readonly returning: ReturningClause;
	readonly rollbackToSavepoint: RollbackToSavepoint;
	readonly rollbackTransaction: RollbackTransaction;
	readonly rollup: Rollup;
	readonly row: RowConstructor;
	readonly sample: Sample;
	readonly savepoint: Savepoint;
	readonly scalarSubquery: ScalarSubquery;
	readonly select: Select;
	readonly sequenceOptions: SequenceOptions;
	readonly setOperation: SetOperation;
	readonly setPartitionedBy: SetPartitionedBy;
	readonly setSchema: SetSchema;
	readonly setSortedBy: SetSortedBy;
	readonly setTableOption: SetTableOption;
	readonly setVariable: SetVariable;
	readonly showSource: ShowSource;
	readonly slice: Slice;
	readonly sortItem: SortItem;
	readonly sortList: SortList;
	readonly starRename: StarRename;
	readonly starReplace: StarReplace;
	readonly stringLiteral: StringLiteral;
	readonly structField: StructField;
	readonly structLiteral: StructLiteral;
	readonly structType: StructType;
	readonly subquerySource: SubquerySource;
	readonly subscript: Subscript;
	readonly tableLike: TableLike;
	readonly tableLikeOption: TableLikeOption;
	readonly target: Target;
	readonly treat: TreatExpression;
	readonly triggerReference: TriggerReference;
	readonly truncate: Truncate;
	readonly tupleType: TupleType;
	readonly typeField: TypeField;
	readonly typeName: TypeName;
	readonly unaryExpression: UnaryExpression;
	readonly unionType: UnionType;
	readonly uniqueConstraint: UniqueConstraint;
	readonly unpack: UnpackExpression;
	readonly unpivot: Unpivot;
	readonly unpivotValue: UnpivotValue;
	readonly update: Update;
	readonly updateExtensions: UpdateExtensions;
	readonly use: Use;
	readonly utilityOption: UtilityOption;
	readonly vacuum: Vacuum;
	readonly values: Values;
	readonly whenClause: WhenClause;
	readonly windowDefinition: WindowDefinition;
	readonly windowFrame: WindowFrame;
	readonly windowReference: WindowReference;
	readonly windowSpecification: WindowSpecification;
	readonly with: WithClause;
}
