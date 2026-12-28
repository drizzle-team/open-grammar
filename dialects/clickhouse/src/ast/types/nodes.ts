import type {
	AliasedExpression,
	AllColumns,
	AndExpression,
	ArrayComparison,
	ArrayElement,
	ArrayLiteral,
	AtTimeZone,
	BetweenExpression,
	BinaryExpression,
	BooleanLiteral,
	BooleanTest,
	CaseExpression,
	CastExpression,
	ColumnReference,
	ColumnReplacement,
	ColumnTransformer,
	ColumnsApply,
	ColumnsExcept,
	ColumnsLike,
	ColumnsMatcher,
	ColumnsReplace,
	Conditional,
	DistinctFrom,
	EnumElement,
	ExistsExpression,
	Expression,
	ExpressionNode,
	Extract,
	FrameBound,
	FunctionArgument,
	FunctionCall,
	InExpression,
	InList,
	InSubquery,
	IntegerLiteral,
	Interval,
	Lambda,
	LambdaParameter,
	LikeExpression,
	NamedTypeElement,
	NotExpression,
	NullLiteral,
	NullTest,
	NumericLiteral,
	OrExpression,
	OrderedKey,
	QueryParameter,
	RowConstructor,
	ScalarSubquery,
	SettingsArgument,
	SimilarTo,
	SortItem,
	StringLiteral,
	Subcolumn,
	SubqueryComparison,
	SystemVariable,
	TrimExpression,
	TupleElement,
	TupleExpansion,
	TypeArgument,
	TypeName,
	TypeParameter,
	TypePathSkip,
	TypedLiteral,
	UnaryExpression,
	WhenClause,
	WindowDefinition,
	WindowFrame,
	WindowReference,
	WindowSpecification,
	WithFill,
} from './expressions.ts';
import type {
	Alias,
	ArrayJoin,
	Assignment,
	AssignmentTarget,
	CommonTableExpression,
	Delete,
	FromItem,
	FunctionSource,
	GroupingElement,
	GroupingSets,
	GroupingSetsFunction,
	Insert,
	InsertInfile,
	InsertIntoFunction,
	InsertTarget,
	InterpolateItem,
	IntoOutfile,
	Join,
	LimitBy,
	LimitRange,
	MapEntry,
	MapLiteral,
	NestedTables,
	PipeAlias,
	PipeArrayJoin,
	PipeDistinct,
	PipeDrop,
	PipeJoin,
	PipeLimit,
	PipeOrderBy,
	PipeSelect,
	PipeSet,
	PipeSetOperation,
	PipeStep,
	PipeTables,
	PipeWhere,
	QueryNode,
	QueryOutput,
	Relation,
	SampleClause,
	SampleRatio,
	Select,
	SelectStatement,
	SetOperation,
	Setting,
	SettingDefault,
	SortAll,
	StreamClause,
	SubquerySource,
	Target,
	Top,
	Update,
	Values,
	Watermark,
	WithClause,
	WithExpression,
} from './queries.ts';
import type {
	AddElement,
	AddEnumValues,
	AlterAction,
	AlterColumnType,
	AlterDatabase,
	AlterElement,
	AlterTable,
	AssumeConstraint,
	CheckConstraint,
	CodecDeclaration,
	ColumnDefault,
	ColumnDefinition,
	ColumnEphemeral,
	ColumnNotNull,
	ColumnNull,
	ColumnPosition,
	ColumnPrimaryKey,
	ColumnSettingChange,
	CommentColumn,
	DeleteMutation,
	Engine,
	ExecuteCommand,
	ForeignKeyDeclaration,
	Freeze,
	IndexDefinition,
	ModifyComment,
	ModifyElement,
	ModifyQuery,
	ModifyRefresh,
	ModifySqlSecurity,
	ModifyTableExpression,
	ModifyTtl,
	MoveDestination,
	Partition,
	PartitionCommand,
	PartsOperation,
	PrimaryKeyDeclaration,
	ProjectionDefinition,
	ProjectionQuery,
	RemoveColumnProperty,
	RemoveTableProperty,
	RenameColumn,
	StatisticsDefinition,
	Storage,
	StorageOrderBy,
	TableConstraint,
	TableElement,
	TableNode,
	TableSettingChange,
	TableStatement,
	TtlElement,
	UpdateMutation,
	ViewTarget,
} from './tables.ts';
import type {
	AlterNamedObject,
	CreateDatabase,
	CreateDictionary,
	CreateIndex,
	CreateNamedObject,
	CreateProjection,
	CreateSqlFunction,
	CreateTable,
	CreateTableAs,
	CreateView,
	CreateWasmFunction,
	DefinitionNode,
	DefinitionStatement,
	Detach,
	DictionaryAttribute,
	DictionaryLifetime,
	DictionaryRange,
	Drop,
	DropIndex,
	DropNamedObject,
	Exchange,
	IndexElement,
	KeyValueFunction,
	KeyValueList,
	KeyValuePair,
	NamePattern,
	ObjectName,
	RefreshClause,
	RefreshInterval,
	Rename,
	RenamePair,
	SqlSecurity,
	Truncate,
	Undrop,
	WordClause,
	WordPair,
	WordValue,
} from './definitions.ts';
import type {
	AccessName,
	AlterAccess,
	CheckGrant,
	CreateAccess,
	DropAccess,
	ExecuteAs,
	Grant,
	GrantObject,
	MoveAccess,
	Privilege,
	Revoke,
	RoleList,
	SecurityNode,
	SecurityStatement,
	SetDefaultRole,
	SetRole,
} from './security.ts';
import type {
	AdministrationNode,
	AdministrationStatement,
	Backup,
	BackupElement,
	CheckTable,
	Deduplicate,
	Describe,
	ExistsObject,
	Explain,
	ExplainTransaction,
	Kill,
	Optimize,
	Show,
	SystemCommand,
} from './administration.ts';
import type {
	BeginTransaction,
	CommitTransaction,
	RollbackTransaction,
	SessionStatement,
	SetSettings,
	SetTimeZone,
	SetTransactionSnapshot,
	Use,
} from './sessions.ts';
import type {
	OutputStatement,
	Parallel,
	Query,
	Statement,
} from './statement.ts';
import type { KindsOf, NodeKind } from '../schema.ts';

/** Every node type of the AST. */
export type AstNode = ClickhouseNodes[NodeKind];

/**
 * The type of each kind and each group of the schema by its name there. The fields of the nodes take their types from this map,
 * so that hover texts and errors show the names of the interfaces. The compiler reports a name of the schema that is missing here.
 */
export interface ClickhouseNodes {
	readonly node: AstNode;

	readonly columnTransformer: ColumnTransformer;
	readonly expression: Expression;
	readonly selectStatement: SelectStatement;
	readonly functionArgument: FunctionArgument;
	readonly typeArgument: TypeArgument;
	readonly expressionNode: ExpressionNode;
	readonly pipeStep: PipeStep;
	readonly fromItem: FromItem;
	readonly groupingElement: GroupingElement;
	readonly settingValue: ClickhouseNodes[KindsOf<'settingValue'>];
	readonly mapValue: ClickhouseNodes[KindsOf<'mapValue'>];
	readonly outputStatement: OutputStatement;
	readonly insertQuery: ClickhouseNodes[KindsOf<'insertQuery'>];
	readonly queryNode: QueryNode;
	readonly tableConstraint: TableConstraint;
	readonly tableElement: TableElement;
	readonly alterAction: AlterAction;
	readonly addedElement: ClickhouseNodes[KindsOf<'addedElement'>];
	readonly modifiedElement: ClickhouseNodes[KindsOf<'modifiedElement'>];
	readonly tableStatement: TableStatement;
	readonly tableNode: TableNode;
	readonly keyValue: ClickhouseNodes[KindsOf<'keyValue'>];
	readonly functionBody: ClickhouseNodes[KindsOf<'functionBody'>];
	readonly wordValue: WordValue;
	readonly wordClauseValue: ClickhouseNodes[KindsOf<'wordClauseValue'>];
	readonly statement: Statement;
	readonly query: Query;
	readonly definitionStatement: DefinitionStatement;
	readonly administrationStatement: AdministrationStatement;
	readonly securityStatement: SecurityStatement;
	readonly sessionStatement: SessionStatement;
	readonly definitionNode: DefinitionNode;
	readonly securityNode: SecurityNode;
	readonly administrationNode: AdministrationNode;
	readonly setItem: ClickhouseNodes[KindsOf<'setItem'>];
	readonly dataType: ClickhouseNodes[KindsOf<'dataType'>];
	readonly windowTarget: ClickhouseNodes[KindsOf<'windowTarget'>];
	readonly preparableStatement: ClickhouseNodes[KindsOf<'preparableStatement'>];
	readonly functionExpression: ClickhouseNodes[KindsOf<'functionExpression'>];
	readonly explainableStatement: ClickhouseNodes[KindsOf<'explainableStatement'>];

	readonly accessName: AccessName;
	readonly addElement: AddElement;
	readonly addEnumValues: AddEnumValues;
	readonly alias: Alias;
	readonly aliasedExpression: AliasedExpression;
	readonly allColumns: AllColumns;
	readonly alterAccess: AlterAccess;
	readonly alterColumnType: AlterColumnType;
	readonly alterDatabase: AlterDatabase;
	readonly alterElement: AlterElement;
	readonly alterNamedObject: AlterNamedObject;
	readonly alterTable: AlterTable;
	readonly and: AndExpression;
	readonly arrayComparison: ArrayComparison;
	readonly arrayElement: ArrayElement;
	readonly arrayJoin: ArrayJoin;
	readonly arrayLiteral: ArrayLiteral;
	readonly assignment: Assignment;
	readonly assignmentTarget: AssignmentTarget;
	readonly assumeConstraint: AssumeConstraint;
	readonly atTimeZone: AtTimeZone;
	readonly backup: Backup;
	readonly backupElement: BackupElement;
	readonly beginTransaction: BeginTransaction;
	readonly between: BetweenExpression;
	readonly binaryExpression: BinaryExpression;
	readonly booleanLiteral: BooleanLiteral;
	readonly booleanTest: BooleanTest;
	readonly case: CaseExpression;
	readonly cast: CastExpression;
	readonly checkConstraint: CheckConstraint;
	readonly checkGrant: CheckGrant;
	readonly checkTable: CheckTable;
	readonly codecDeclaration: CodecDeclaration;
	readonly columnDefault: ColumnDefault;
	readonly columnDefinition: ColumnDefinition;
	readonly columnEphemeral: ColumnEphemeral;
	readonly columnNotNull: ColumnNotNull;
	readonly columnNull: ColumnNull;
	readonly columnPosition: ColumnPosition;
	readonly columnPrimaryKey: ColumnPrimaryKey;
	readonly columnReference: ColumnReference;
	readonly columnReplacement: ColumnReplacement;
	readonly columnSettingChange: ColumnSettingChange;
	readonly columnsApply: ColumnsApply;
	readonly columnsExcept: ColumnsExcept;
	readonly columnsLike: ColumnsLike;
	readonly columnsMatcher: ColumnsMatcher;
	readonly columnsReplace: ColumnsReplace;
	readonly commentColumn: CommentColumn;
	readonly commitTransaction: CommitTransaction;
	readonly commonTableExpression: CommonTableExpression;
	readonly conditional: Conditional;
	readonly createAccess: CreateAccess;
	readonly createDatabase: CreateDatabase;
	readonly createDictionary: CreateDictionary;
	readonly createIndex: CreateIndex;
	readonly createNamedObject: CreateNamedObject;
	readonly createProjection: CreateProjection;
	readonly createSqlFunction: CreateSqlFunction;
	readonly createTable: CreateTable;
	readonly createTableAs: CreateTableAs;
	readonly createView: CreateView;
	readonly createWasmFunction: CreateWasmFunction;
	readonly deduplicate: Deduplicate;
	readonly delete: Delete;
	readonly deleteMutation: DeleteMutation;
	readonly describe: Describe;
	readonly detach: Detach;
	readonly dictionaryAttribute: DictionaryAttribute;
	readonly dictionaryLifetime: DictionaryLifetime;
	readonly dictionaryRange: DictionaryRange;
	readonly distinctFrom: DistinctFrom;
	readonly drop: Drop;
	readonly dropAccess: DropAccess;
	readonly dropIndex: DropIndex;
	readonly dropNamedObject: DropNamedObject;
	readonly engine: Engine;
	readonly enumElement: EnumElement;
	readonly exchange: Exchange;
	readonly executeAs: ExecuteAs;
	readonly executeCommand: ExecuteCommand;
	readonly exists: ExistsExpression;
	readonly existsObject: ExistsObject;
	readonly explain: Explain;
	readonly explainTransaction: ExplainTransaction;
	readonly extract: Extract;
	readonly foreignKeyDeclaration: ForeignKeyDeclaration;
	readonly frameBound: FrameBound;
	readonly freeze: Freeze;
	readonly functionCall: FunctionCall;
	readonly functionSource: FunctionSource;
	readonly grant: Grant;
	readonly grantObject: GrantObject;
	readonly groupingFunction: GroupingSetsFunction;
	readonly groupingSets: GroupingSets;
	readonly inExpression: InExpression;
	readonly inList: InList;
	readonly inSubquery: InSubquery;
	readonly indexDefinition: IndexDefinition;
	readonly indexElement: IndexElement;
	readonly insert: Insert;
	readonly insertInfile: InsertInfile;
	readonly insertIntoFunction: InsertIntoFunction;
	readonly insertTarget: InsertTarget;
	readonly integerLiteral: IntegerLiteral;
	readonly interpolateItem: InterpolateItem;
	readonly interval: Interval;
	readonly intoOutfile: IntoOutfile;
	readonly join: Join;
	readonly keyValueFunction: KeyValueFunction;
	readonly keyValueList: KeyValueList;
	readonly keyValuePair: KeyValuePair;
	readonly kill: Kill;
	readonly lambda: Lambda;
	readonly lambdaParameter: LambdaParameter;
	readonly like: LikeExpression;
	readonly limitBy: LimitBy;
	readonly limitRange: LimitRange;
	readonly mapEntry: MapEntry;
	readonly mapLiteral: MapLiteral;
	readonly modifyComment: ModifyComment;
	readonly modifyElement: ModifyElement;
	readonly modifyQuery: ModifyQuery;
	readonly modifyRefresh: ModifyRefresh;
	readonly modifySqlSecurity: ModifySqlSecurity;
	readonly modifyTableExpression: ModifyTableExpression;
	readonly modifyTtl: ModifyTtl;
	readonly moveAccess: MoveAccess;
	readonly moveDestination: MoveDestination;
	readonly namePattern: NamePattern;
	readonly namedTypeElement: NamedTypeElement;
	readonly nestedTables: NestedTables;
	readonly not: NotExpression;
	readonly nullLiteral: NullLiteral;
	readonly nullTest: NullTest;
	readonly numericLiteral: NumericLiteral;
	readonly objectName: ObjectName;
	readonly optimize: Optimize;
	readonly or: OrExpression;
	readonly orderedKey: OrderedKey;
	readonly parallel: Parallel;
	readonly partition: Partition;
	readonly partitionCommand: PartitionCommand;
	readonly partsOperation: PartsOperation;
	readonly pipeAlias: PipeAlias;
	readonly pipeArrayJoin: PipeArrayJoin;
	readonly pipeDistinct: PipeDistinct;
	readonly pipeDrop: PipeDrop;
	readonly pipeJoin: PipeJoin;
	readonly pipeLimit: PipeLimit;
	readonly pipeOrderBy: PipeOrderBy;
	readonly pipeSelect: PipeSelect;
	readonly pipeSet: PipeSet;
	readonly pipeSetOperation: PipeSetOperation;
	readonly pipeTables: PipeTables;
	readonly pipeWhere: PipeWhere;
	readonly primaryKeyDeclaration: PrimaryKeyDeclaration;
	readonly privilege: Privilege;
	readonly projectionDefinition: ProjectionDefinition;
	readonly projectionQuery: ProjectionQuery;
	readonly queryOutput: QueryOutput;
	readonly queryParameter: QueryParameter;
	readonly refreshClause: RefreshClause;
	readonly refreshInterval: RefreshInterval;
	readonly relation: Relation;
	readonly removeColumnProperty: RemoveColumnProperty;
	readonly removeTableProperty: RemoveTableProperty;
	readonly renameColumn: RenameColumn;
	readonly renameObjects: Rename;
	readonly renamePair: RenamePair;
	readonly revoke: Revoke;
	readonly roleList: RoleList;
	readonly rollbackTransaction: RollbackTransaction;
	readonly row: RowConstructor;
	readonly sampleClause: SampleClause;
	readonly sampleRatio: SampleRatio;
	readonly scalarSubquery: ScalarSubquery;
	readonly select: Select;
	readonly setDefaultRole: SetDefaultRole;
	readonly setOperation: SetOperation;
	readonly setRole: SetRole;
	readonly setSettings: SetSettings;
	readonly setTimeZone: SetTimeZone;
	readonly setTransactionSnapshot: SetTransactionSnapshot;
	readonly setting: Setting;
	readonly settingDefault: SettingDefault;
	readonly settingsArgument: SettingsArgument;
	readonly show: Show;
	readonly similarTo: SimilarTo;
	readonly sortAll: SortAll;
	readonly sortItem: SortItem;
	readonly sqlSecurity: SqlSecurity;
	readonly statisticsDefinition: StatisticsDefinition;
	readonly storage: Storage;
	readonly storageOrderBy: StorageOrderBy;
	readonly streamClause: StreamClause;
	readonly stringLiteral: StringLiteral;
	readonly subcolumn: Subcolumn;
	readonly subqueryComparison: SubqueryComparison;
	readonly subquerySource: SubquerySource;
	readonly system: SystemCommand;
	readonly systemVariable: SystemVariable;
	readonly tableSettingChange: TableSettingChange;
	readonly target: Target;
	readonly top: Top;
	readonly trim: TrimExpression;
	readonly truncate: Truncate;
	readonly ttlElement: TtlElement;
	readonly tupleElement: TupleElement;
	readonly tupleExpansion: TupleExpansion;
	readonly typeName: TypeName;
	readonly typeParameter: TypeParameter;
	readonly typePathSkip: TypePathSkip;
	readonly typedLiteral: TypedLiteral;
	readonly unaryExpression: UnaryExpression;
	readonly undrop: Undrop;
	readonly update: Update;
	readonly updateMutation: UpdateMutation;
	readonly use: Use;
	readonly values: Values;
	readonly viewTarget: ViewTarget;
	readonly watermark: Watermark;
	readonly whenClause: WhenClause;
	readonly windowDefinition: WindowDefinition;
	readonly windowFrame: WindowFrame;
	readonly windowReference: WindowReference;
	readonly windowSpecification: WindowSpecification;
	readonly with: WithClause;
	readonly withExpression: WithExpression;
	readonly withFill: WithFill;
	readonly wordClause: WordClause;
	readonly wordPair: WordPair;
}
