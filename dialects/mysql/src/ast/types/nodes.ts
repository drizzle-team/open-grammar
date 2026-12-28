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
	JsonTableColumn,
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
	SelectInto,
	SelectStatement,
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
	AlterTableAction,
	ChangeColumn,
	CheckConstraint,
	CoalescePartition,
	ColumnCheck,
	ColumnClause,
	ColumnDefault,
	ColumnDefinition,
	ColumnForeignKey,
	ColumnGenerated,
	ColumnNotNull,
	ColumnNull,
	ColumnPosition,
	ColumnPrimaryKey,
	ColumnUnique,
	ConvertCharacterSet,
	CreateIndex,
	CreateTable,
	CreateTableAs,
	CreateTableLike,
	DefinitionOption,
	DropColumn,
	DropConstraint,
	DropPartition,
	ExchangePartition,
	FileFormat,
	FileList,
	FileSpecification,
	ForceRebuild,
	ForeignKeyConstraint,
	IndexConstraint,
	MaxValue,
	ModifyColumn,
	OptionTables,
	OptionValue,
	OptionWord,
	PartitionBy,
	PartitionDefinition,
	PartitionMaintenance,
	PartitionMethod,
	PartitionValues,
	PrimaryKeyConstraint,
	RemovePartitioning,
	RenameColumn,
	RenameIndex,
	RenameTable,
	ReorganizePartition,
	SecondaryEngineAction,
	SubpartitionDefinition,
	TableConstraint,
	TableStatement,
	TablespaceAction,
	UniqueConstraint,
	Validation,
} from './tables.ts';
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
	DefinitionStatement,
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
	Declaration,
	DeclareCondition,
	DeclareCursor,
	DeclareHandler,
	DeclareVariables,
	DiagnosticsItem,
	ErrorCondition,
	EventAt,
	EventEvery,
	EventSchedule,
	FetchCursor,
	GetDiagnostics,
	HandlerCondition,
	IfStatement,
	LabelJump,
	LibraryReference,
	LoopStatement,
	NamedCondition,
	ProgramDefinitionStatement,
	ProgramStatement,
	ProgramText,
	RepeatStatement,
	Resignal,
	Return,
	RoutineParameter,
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
	Privilege,
	PrivilegeTarget,
	RenameUser,
	RevokePrivileges,
	RevokeProxy,
	RevokeRoles,
	RoleSelection,
	SecurityStatement,
	SetDefaultRole,
	SetResourceGroup,
	SetRole,
	TlsOption,
	TlsRequirement,
	UserSpecification,
} from './security.ts';
import type {
	AdministrationStatement,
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
	ResetPersist,
	ResetReplication,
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
	SessionStatement,
	SetAssignment,
	SetCharacterSet,
	SetNames,
	SetPassword,
	SetTransaction,
	SetValue,
	SetVariables,
	SettingVariable,
	TableLock,
	Unlock,
	Use,
	VariableSetting,
	XaStatement,
	Xid,
} from './sessions.ts';
import type {
	ExplainableStatement,
	Statement,
} from './statement.ts';
import type { KindsOf, NodeKind } from '../schema.ts';

/** Every node type of the AST. */
export type AstNode = MysqlNodes[NodeKind];

/**
 * The type of each kind and each group of the schema by its name there. The fields of the nodes take their types from this map,
 * so that hover texts and errors show the names of the interfaces. The compiler reports a name of the schema that is missing here.
 */
export interface MysqlNodes {
	readonly node: AstNode;

	readonly expression: Expression;
	readonly selectStatement: SelectStatement;
	readonly functionArgument: FunctionArgument;
	readonly textValue: MysqlNodes[KindsOf<'textValue'>];
	readonly variableTarget: MysqlNodes[KindsOf<'variableTarget'>];
	readonly selectInto: SelectInto;
	readonly groupingElement: GroupingElement;
	readonly jsonTableColumn: JsonTableColumn;
	readonly fromItem: FromItem;
	readonly preparableStatement: PreparableStatement;
	readonly optionValue: OptionValue;
	readonly sridValue: MysqlNodes[KindsOf<'sridValue'>];
	readonly columnClause: ColumnClause;
	readonly tableConstraint: TableConstraint;
	readonly partitionValue: MysqlNodes[KindsOf<'partitionValue'>];
	readonly numberValue: MysqlNodes[KindsOf<'numberValue'>];
	readonly alterTableAction: AlterTableAction;
	readonly tableStatement: TableStatement;
	readonly serverOptionValue: MysqlNodes[KindsOf<'serverOptionValue'>];
	readonly definitionStatement: DefinitionStatement;
	readonly programText: ProgramText;
	readonly programStatement: ProgramStatement;
	readonly statement: Statement;
	readonly programDefinitionStatement: ProgramDefinitionStatement;
	readonly securityStatement: SecurityStatement;
	readonly sessionStatement: SessionStatement;
	readonly administrationStatement: AdministrationStatement;
	readonly routineBody: MysqlNodes[KindsOf<'routineBody'>];
	readonly eventSchedule: EventSchedule;
	readonly handlerCondition: HandlerCondition;
	readonly declaredCondition: MysqlNodes[KindsOf<'declaredCondition'>];
	readonly declaration: Declaration;
	readonly signalCondition: MysqlNodes[KindsOf<'signalCondition'>];
	readonly factorAction: MysqlNodes[KindsOf<'factorAction'>];
	readonly replicationItem: MysqlNodes[KindsOf<'replicationItem'>];
	readonly replicationOptionValue: MysqlNodes[KindsOf<'replicationOptionValue'>];
	readonly formatIdValue: MysqlNodes[KindsOf<'formatIdValue'>];
	readonly preparedText: MysqlNodes[KindsOf<'preparedText'>];
	readonly setValue: SetValue;
	readonly settableVariable: MysqlNodes[KindsOf<'settableVariable'>];
	readonly setAssignment: SetAssignment;
	readonly loadSource: MysqlNodes[KindsOf<'loadSource'>];
	readonly loadTarget: MysqlNodes[KindsOf<'loadTarget'>];
	readonly explainableStatement: ExplainableStatement;
	readonly setItem: MysqlNodes[KindsOf<'setItem'>];
	readonly dataType: MysqlNodes[KindsOf<'dataType'>];
	readonly windowTarget: MysqlNodes[KindsOf<'windowTarget'>];

	readonly accountName: AccountName;
	readonly accountOption: AccountOption;
	readonly accountRename: AccountRename;
	readonly addColumn: AddColumn;
	readonly addColumns: AddColumns;
	readonly addConstraint: AddConstraint;
	readonly addPartition: AddPartition;
	readonly alias: Alias;
	readonly aliasedArgument: AliasedArgument;
	readonly allColumns: AllColumns;
	readonly alterColumnAttribute: AlterColumnAttribute;
	readonly alterConstraint: AlterConstraint;
	readonly alterDatabase: AlterDatabase;
	readonly alterEvent: AlterEvent;
	readonly alterIndex: AlterIndex;
	readonly alterInstance: AlterInstance;
	readonly alterKeys: AlterKeys;
	readonly alterLibrary: AlterLibrary;
	readonly alterOrderBy: AlterOrderBy;
	readonly alterResourceGroup: AlterResourceGroup;
	readonly alterRoutine: AlterRoutine;
	readonly alterServer: AlterServer;
	readonly alterTable: AlterTable;
	readonly alterTablespace: AlterTablespace;
	readonly alterUser: AlterUser;
	readonly alterUserDefaultRole: AlterUserDefaultRole;
	readonly alterView: AlterView;
	readonly and: AndExpression;
	readonly assignment: Assignment;
	readonly assignmentTarget: AssignmentTarget;
	readonly beginTransaction: BeginTransaction;
	readonly between: BetweenExpression;
	readonly binaryExpression: BinaryExpression;
	readonly binlog: Binlog;
	readonly bitValueLiteral: BitValueLiteral;
	readonly block: Block;
	readonly booleanLiteral: BooleanLiteral;
	readonly booleanTest: BooleanTest;
	readonly bulkLoadSetting: BulkLoadSetting;
	readonly cacheIndex: CacheIndex;
	readonly call: Call;
	readonly case: CaseExpression;
	readonly caseStatement: CaseStatement;
	readonly cast: CastExpression;
	readonly changeColumn: ChangeColumn;
	readonly changeReplication: ChangeReplication;
	readonly checkConstraint: CheckConstraint;
	readonly cloneInstance: CloneInstance;
	readonly cloneLocal: CloneLocal;
	readonly coalescePartition: CoalescePartition;
	readonly collate: CollateExpression;
	readonly columnCheck: ColumnCheck;
	readonly columnDefault: ColumnDefault;
	readonly columnDefinition: ColumnDefinition;
	readonly columnForeignKey: ColumnForeignKey;
	readonly columnGenerated: ColumnGenerated;
	readonly columnNotNull: ColumnNotNull;
	readonly columnNull: ColumnNull;
	readonly columnPosition: ColumnPosition;
	readonly columnPrimaryKey: ColumnPrimaryKey;
	readonly columnReference: ColumnReference;
	readonly columnUnique: ColumnUnique;
	readonly commitTransaction: CommitTransaction;
	readonly commonTableExpression: CommonTableExpression;
	readonly conditionClass: ConditionClass;
	readonly conditionalBranch: ConditionalBranch;
	readonly convertCharacterSet: ConvertCharacterSet;
	readonly convertUsing: ConvertUsing;
	readonly cpuRange: CpuRange;
	readonly createDatabase: CreateDatabase;
	readonly createEvent: CreateEvent;
	readonly createIndex: CreateIndex;
	readonly createLibrary: CreateLibrary;
	readonly createLoadableFunction: CreateLoadableFunction;
	readonly createMaskingPolicy: CreateMaskingPolicy;
	readonly createProcedure: CreateProcedure;
	readonly createResourceGroup: CreateResourceGroup;
	readonly createRole: CreateRole;
	readonly createServer: CreateServer;
	readonly createSpatialReferenceSystem: CreateSpatialReferenceSystem;
	readonly createStoredFunction: CreateFunction;
	readonly createTable: CreateTable;
	readonly createTableAs: CreateTableAs;
	readonly createTableLike: CreateTableLike;
	readonly createTablespace: CreateTablespace;
	readonly createTrigger: CreateTrigger;
	readonly createUser: CreateUser;
	readonly createView: CreateView;
	readonly cube: Cube;
	readonly cursorStatement: CursorStatement;
	readonly databasePair: DatabasePair;
	readonly deallocate: Deallocate;
	readonly declareCondition: DeclareCondition;
	readonly declareCursor: DeclareCursor;
	readonly declareHandler: DeclareHandler;
	readonly declareVariables: DeclareVariables;
	readonly default: DefaultValue;
	readonly definitionOption: DefinitionOption;
	readonly delete: Delete;
	readonly deleteTarget: DeleteTarget;
	readonly describe: Describe;
	readonly diagnosticsItem: DiagnosticsItem;
	readonly doExpressions: DoExpressions;
	readonly drop: Drop;
	readonly dropAccount: DropAccount;
	readonly dropColumn: DropColumn;
	readonly dropConstraint: DropConstraint;
	readonly dropIndex: DropIndex;
	readonly dropPartition: DropPartition;
	readonly dropSpatialReferenceSystem: DropSpatialReferenceSystem;
	readonly emptyGroupingSet: EmptyGroupingSet;
	readonly errorCondition: ErrorCondition;
	readonly eventAt: EventAt;
	readonly eventEvery: EventEvery;
	readonly exchangePartition: ExchangePartition;
	readonly execute: Execute;
	readonly exists: ExistsExpression;
	readonly explain: Explain;
	readonly explainConnection: ExplainConnection;
	readonly exportOption: ExportOption;
	readonly extract: Extract;
	readonly factorChange: FactorChange;
	readonly factorRegistration: FactorRegistration;
	readonly fetchCursor: FetchCursor;
	readonly fileFormat: FileFormat;
	readonly fileList: FileList;
	readonly fileSpecification: FileSpecification;
	readonly flush: Flush;
	readonly flushOption: FlushOption;
	readonly flushTables: FlushTables;
	readonly forceRebuild: ForceRebuild;
	readonly foreignKeyConstraint: ForeignKeyConstraint;
	readonly frameBound: FrameBound;
	readonly fullTextMatch: FullTextMatch;
	readonly functionCall: FunctionCall;
	readonly getDiagnostics: GetDiagnostics;
	readonly getFormat: GetFormat;
	readonly grantAs: GrantAs;
	readonly grantPrivileges: GrantPrivileges;
	readonly grantProxy: GrantProxy;
	readonly grantRoles: GrantRoles;
	readonly groupReplication: GroupReplication;
	readonly groupingSets: GroupingSets;
	readonly handlerClose: HandlerClose;
	readonly handlerOpen: HandlerOpen;
	readonly handlerRead: HandlerRead;
	readonly help: Help;
	readonly hexadecimalLiteral: HexadecimalLiteral;
	readonly histogram: Histogram;
	readonly identification: Identification;
	readonly ifStatement: IfStatement;
	readonly ignoreLines: IgnoreLines;
	readonly importTable: ImportTable;
	readonly inList: InList;
	readonly inSubquery: InSubquery;
	readonly indexConstraint: IndexConstraint;
	readonly indexElement: IndexElement;
	readonly indexHint: IndexHint;
	readonly insert: Insert;
	readonly insertTarget: InsertTarget;
	readonly install: Install;
	readonly integerLiteral: IntegerLiteral;
	readonly interval: Interval;
	readonly intoDumpfile: IntoDumpfile;
	readonly intoOutfile: IntoOutfile;
	readonly intoVariables: IntoVariables;
	readonly join: Join;
	readonly jsonBehavior: JsonBehavior;
	readonly jsonDualityObject: JsonDualityObject;
	readonly jsonDualityPair: JsonDualityPair;
	readonly jsonTable: JsonTable;
	readonly jsonTableExistsColumn: JsonTableExistsColumn;
	readonly jsonTableNestedColumns: JsonTableNestedColumns;
	readonly jsonTableValueColumn: JsonTableValueColumn;
	readonly jsonValue: JsonValue;
	readonly keyCacheTable: KeyCacheTable;
	readonly kill: Kill;
	readonly labelJump: LabelJump;
	readonly libraryReference: LibraryReference;
	readonly like: LikeExpression;
	readonly loadData: LoadData;
	readonly loadIndex: LoadIndex;
	readonly localVariable: LocalVariable;
	readonly lockInstance: LockInstance;
	readonly lockTables: LockTables;
	readonly lockingClause: LockingClause;
	readonly logfileGroup: LogfileGroup;
	readonly loopStatement: LoopStatement;
	readonly maintenance: Maintenance;
	readonly maxValue: MaxValue;
	readonly memberOf: MemberOf;
	readonly modifyColumn: ModifyColumn;
	readonly namedCondition: NamedCondition;
	readonly not: NotExpression;
	readonly nullLiteral: NullLiteral;
	readonly nullTest: NullTest;
	readonly numericLiteral: NumericLiteral;
	readonly objectName: ObjectName;
	readonly odbcEscape: OdbcEscape;
	readonly optionTables: OptionTables;
	readonly optionWord: OptionWord;
	readonly or: OrExpression;
	readonly ordinalityColumn: OrdinalityColumn;
	readonly parameter: Parameter;
	readonly parenthesizedQuery: ParenthesizedQuery;
	readonly partitionBy: PartitionBy;
	readonly partitionDefinition: PartitionDefinition;
	readonly partitionMaintenance: PartitionMaintenance;
	readonly partitionMethod: PartitionMethod;
	readonly partitionValues: PartitionValues;
	readonly prepare: Prepare;
	readonly primaryKeyConstraint: PrimaryKeyConstraint;
	readonly privilege: Privilege;
	readonly privilegeTarget: PrivilegeTarget;
	readonly purgeBinaryLogs: PurgeBinaryLogs;
	readonly regexpMatch: RegexpMatch;
	readonly relation: Relation;
	readonly releaseSavepoint: ReleaseSavepoint;
	readonly removePartitioning: RemovePartitioning;
	readonly renameColumn: RenameColumn;
	readonly renameIndex: RenameIndex;
	readonly renameTable: RenameTable;
	readonly renameTables: RenameTables;
	readonly renameUser: RenameUser;
	readonly reorganizePartition: ReorganizePartition;
	readonly repeatStatement: RepeatStatement;
	readonly replicationList: ReplicationList;
	readonly replicationOption: ReplicationOption;
	readonly resetPersist: ResetPersist;
	readonly resetReplication: ResetReplication;
	readonly resetTarget: ResetTarget;
	readonly resignal: Resignal;
	readonly return: Return;
	readonly revokePrivileges: RevokePrivileges;
	readonly revokeProxy: RevokeProxy;
	readonly revokeRoles: RevokeRoles;
	readonly roleSelection: RoleSelection;
	readonly rollbackToSavepoint: RollbackToSavepoint;
	readonly rollbackTransaction: RollbackTransaction;
	readonly rollup: Rollup;
	readonly routineParameter: RoutineParameter;
	readonly row: RowConstructor;
	readonly rowAlias: RowAlias;
	readonly savepoint: Savepoint;
	readonly scalarSubquery: ScalarSubquery;
	readonly secondaryEngineAction: SecondaryEngineAction;
	readonly select: Select;
	readonly serverCommand: ServerCommand;
	readonly serverOption: ServerOption;
	readonly setCharacterSet: SetCharacterSet;
	readonly setDefaultRole: SetDefaultRole;
	readonly setNames: SetNames;
	readonly setOperation: SetOperation;
	readonly setPassword: SetPassword;
	readonly setResourceGroup: SetResourceGroup;
	readonly setRole: SetRole;
	readonly setTransaction: SetTransaction;
	readonly setVariables: SetVariables;
	readonly settingVariable: SettingVariable;
	readonly show: Show;
	readonly showCreate: ShowCreate;
	readonly showDiagnostics: ShowDiagnostics;
	readonly showEngine: ShowEngine;
	readonly showGrants: ShowGrants;
	readonly showLogEvents: ShowLogEvents;
	readonly showProfile: ShowProfile;
	readonly signal: Signal;
	readonly signalItem: SignalItem;
	readonly sortItem: SortItem;
	readonly soundsLike: SoundsLike;
	readonly spatialReferenceAttribute: SpatialReferenceAttribute;
	readonly sqlStateCondition: SqlStateCondition;
	readonly startReplica: StartReplica;
	readonly stopReplica: StopReplica;
	readonly stringLiteral: StringLiteral;
	readonly subpartitionDefinition: SubpartitionDefinition;
	readonly subqueryComparison: SubqueryComparison;
	readonly subquerySource: SubquerySource;
	readonly systemVariable: SystemVariable;
	readonly tableLock: TableLock;
	readonly tableRename: TableRename;
	readonly tableSample: TableSample;
	readonly tablespaceAction: TablespaceAction;
	readonly target: Target;
	readonly temporalLiteral: TemporalLiteral;
	readonly timestampAdd: TimestampAdd;
	readonly timestampDiff: TimestampDiff;
	readonly tlsOption: TlsOption;
	readonly tlsRequirement: TlsRequirement;
	readonly triggerOrder: TriggerOrder;
	readonly trim: TrimExpression;
	readonly truncate: Truncate;
	readonly typeName: TypeName;
	readonly typedArgument: TypedArgument;
	readonly unaryExpression: UnaryExpression;
	readonly uninstall: Uninstall;
	readonly uniqueConstraint: UniqueConstraint;
	readonly unlock: Unlock;
	readonly update: Update;
	readonly use: Use;
	readonly userSpecification: UserSpecification;
	readonly userVariable: UserVariable;
	readonly validation: Validation;
	readonly values: Values;
	readonly variableAssignment: VariableAssignment;
	readonly variableSetting: VariableSetting;
	readonly whenClause: WhenClause;
	readonly whileStatement: WhileStatement;
	readonly windowDefinition: WindowDefinition;
	readonly windowFrame: WindowFrame;
	readonly windowReference: WindowReference;
	readonly windowSpecification: WindowSpecification;
	readonly with: WithClause;
	readonly xa: XaStatement;
	readonly xid: Xid;
}
