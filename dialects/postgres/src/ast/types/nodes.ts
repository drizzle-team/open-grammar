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
	Expression,
	ExtractExpression,
	FieldSelection,
	FrameBound,
	FunctionArgument,
	FunctionCall,
	FunctionExpression,
	GreatestExpression,
	GroupingExpression,
	InList,
	InSubquery,
	Indirection,
	IndirectionStep,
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
	Literal,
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
	SpecialFunction,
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
	FromItem,
	FunctionColumn,
	FunctionSource,
	GroupingElement,
	GroupingSets,
	IndexElement,
	Insert,
	InsertTarget,
	IntoClause,
	Join,
	JsonTable,
	JsonTableColumn,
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
	PreparableStatement,
	Relation,
	ReturningAlias,
	ReturningClause,
	Rollup,
	RowsFrom,
	RowsFromItem,
	SearchClause,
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
	XmlNamespace,
	XmlTable,
	XmlTableColumn,
} from './queries.ts';
import type {
	AlterSequence,
	AlterStatistics,
	AlterTable,
	AlterTableAction,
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
	ListPartitionBound,
	NotNullConstraint,
	PartitionBound,
	PartitionElement,
	PartitionSpecification,
	PrimaryKeyConstraint,
	RangePartitionBound,
	SequenceOptions,
	StatisticsElement,
	TableConstraint,
	TableLikeClause,
	TableStatement,
	UniqueConstraint,
} from './tables.ts';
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
	CompositeTypeAction,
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
	DomainAction,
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
	FunctionDefinition,
	FunctionParameter,
	FunctionReturn,
	FunctionSignature,
	OperatorClassFunction,
	OperatorClassItem,
	OperatorClassOperator,
	OperatorClassStorage,
	OperatorFamilyDropItem,
	OperatorSignature,
	ReturnsTable,
	RoutineStatement,
	RuleAction,
	TriggerTransition,
} from './routines.ts';
import type {
	AccessStatement,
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
	GrantTarget,
	ImportForeignSchema,
	Privilege,
	PublicationAllSequences,
	PublicationAllTables,
	PublicationObject,
	PublicationSchema,
	PublicationTable,
	ReassignOwned,
	Revoke,
	RevokeRole,
	RoleGrantOption,
	RoleSpecification,
	SchemaElement,
	SecurityLabel,
	SecurityLabelObject,
} from './access.ts';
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
	ObjectReference,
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
	SettingChange,
	SettingReset,
	SettingValue,
	Show,
	TransactionStatement,
	TransformReference,
	Truncate,
	Unlisten,
	UtilityOption,
	UtilityOptionList,
	UtilityOptionValue,
	UtilityStatement,
	Vacuum,
	VacuumRelation,
	WaitForLsn,
} from './utility.ts';
import type {
	DefinitionArgument,
	DefinitionElement,
	KeywordArgument,
	OperatorArgument,
} from './options.ts';
import type {
	Statement,
} from './statement.ts';
import type { KindsOf, NodeKind } from '../schema.ts';

/** Every node type of the AST. */
export type AstNode = PostgresNodes[NodeKind];

/**
 * The type of each kind and each group of the schema by its name there. The fields of the nodes take their types from this map,
 * so that hover texts and errors show the names of the interfaces. The compiler reports a name of the schema that is missing here.
 */
export interface PostgresNodes {
	readonly node: AstNode;

	readonly expression: Expression;
	readonly literal: Literal;
	readonly functionExpression: FunctionExpression;
	readonly specialFunction: SpecialFunction;
	readonly indirectionStep: IndirectionStep;
	readonly selectStatement: SelectStatement;
	readonly functionArgument: FunctionArgument;
	readonly windowTarget: PostgresNodes[KindsOf<'windowTarget'>];
	readonly xmlTableItem: PostgresNodes[KindsOf<'xmlTableItem'>];
	readonly jsonTableColumn: JsonTableColumn;
	readonly fromItem: FromItem;
	readonly groupingElement: GroupingElement;
	readonly setItem: SetItem;
	readonly conflictArbiter: PostgresNodes[KindsOf<'conflictArbiter'>];
	readonly rowCondition: PostgresNodes[KindsOf<'rowCondition'>];
	readonly mergeOperation: PostgresNodes[KindsOf<'mergeOperation'>];
	readonly preparableStatement: PreparableStatement;
	readonly columnClause: ColumnClause;
	readonly tableConstraint: TableConstraint;
	readonly partitionBound: PartitionBound;
	readonly alterTableAction: AlterTableAction;
	readonly tableStatement: TableStatement;
	readonly statement: Statement;
	readonly routineStatement: RoutineStatement;
	readonly accessStatement: AccessStatement;
	readonly utilityStatement: UtilityStatement;
	readonly transactionStatement: TransactionStatement;
	readonly blockStatement: PostgresNodes[KindsOf<'blockStatement'>];
	readonly numberValue: PostgresNodes[KindsOf<'numberValue'>];
	readonly settingChange: SettingChange;
	readonly settingReset: SettingReset;
	readonly settingAction: PostgresNodes[KindsOf<'settingAction'>];
	readonly functionResult: PostgresNodes[KindsOf<'functionResult'>];
	readonly functionBody: PostgresNodes[KindsOf<'functionBody'>];
	readonly compositeTypeAction: CompositeTypeAction;
	readonly domainConstraint: PostgresNodes[KindsOf<'domainConstraint'>];
	readonly domainAction: DomainAction;
	readonly operatorClassItem: OperatorClassItem;
	readonly objectReference: ObjectReference;
	readonly ruleAction: RuleAction;
	readonly grantTarget: GrantTarget;
	readonly privilegeStatement: PostgresNodes[KindsOf<'privilegeStatement'>];
	readonly passwordValue: PostgresNodes[KindsOf<'passwordValue'>];
	readonly schemaElement: SchemaElement;
	readonly optionValue: PostgresNodes[KindsOf<'optionValue'>];
	readonly publicationObject: PublicationObject;
	readonly securityLabelObject: SecurityLabelObject;
	readonly settingValue: SettingValue;
	readonly utilityOptionValue: UtilityOptionValue;
	readonly systemSetting: PostgresNodes[KindsOf<'systemSetting'>];
	readonly explainableStatement: ExplainableStatement;
	readonly definitionArgument: DefinitionArgument;
	readonly dataType: PostgresNodes[KindsOf<'dataType'>];

	readonly addAttribute: AddAttribute;
	readonly addColumn: AlterTableAddColumn;
	readonly addConstraint: AlterTableAddConstraint;
	readonly addIdentity: AlterTableAddIdentity;
	readonly aggregateSignature: AggregateSignature;
	readonly alias: Alias;
	readonly allColumns: AllColumns;
	readonly allFieldsSelection: AllFieldsSelection;
	readonly alterAttributeType: AlterAttributeType;
	readonly alterCollationRefreshVersion: AlterCollationRefreshVersion;
	readonly alterColumnDefault: AlterTableColumnDefault;
	readonly alterColumnGenericOptions: AlterTableColumnGenericOptions;
	readonly alterColumnNotNull: AlterTableColumnNotNull;
	readonly alterColumnOptions: AlterTableColumnOptions;
	readonly alterColumnType: AlterTableColumnType;
	readonly alterCompositeType: AlterCompositeType;
	readonly alterConstraint: AlterTableAlterConstraint;
	readonly alterDatabase: AlterDatabase;
	readonly alterDatabaseRefreshCollation: AlterDatabaseRefreshCollation;
	readonly alterDatabaseSetting: AlterDatabaseSetting;
	readonly alterDefaultPrivileges: AlterDefaultPrivileges;
	readonly alterDomain: AlterDomain;
	readonly alterEnumAddValue: AlterEnumAddValue;
	readonly alterEnumRenameValue: AlterEnumRenameValue;
	readonly alterEventTrigger: AlterEventTrigger;
	readonly alterExtensionMembers: AlterExtensionMembers;
	readonly alterExtensionUpdate: AlterExtensionUpdate;
	readonly alterForeignDataWrapper: AlterForeignDataWrapper;
	readonly alterForeignServer: AlterForeignServer;
	readonly alterFunction: AlterFunction;
	readonly alterGenericOptions: AlterTableGenericOptions;
	readonly alterInherit: AlterTableInherit;
	readonly alterObjectDepends: AlterObjectDepends;
	readonly alterObjectSchema: AlterObjectSchema;
	readonly alterOperator: AlterOperator;
	readonly alterOperatorFamilyAdd: AlterOperatorFamilyAdd;
	readonly alterOperatorFamilyDrop: AlterOperatorFamilyDrop;
	readonly alterOwner: AlterOwner;
	readonly alterPolicy: AlterPolicy;
	readonly alterPublication: AlterPublication;
	readonly alterRelationOptions: AlterTableRelationOptions;
	readonly alterRole: AlterRole;
	readonly alterRoleSetting: AlterRoleSetting;
	readonly alterSequence: AlterSequence;
	readonly alterStatistics: AlterStatistics;
	readonly alterSubscription: AlterSubscription;
	readonly alterSystem: AlterSystem;
	readonly alterTable: AlterTable;
	readonly alterTableMoveAll: AlterTableMoveAll;
	readonly alterTablespace: AlterTablespace;
	readonly alterTextSearchConfiguration: AlterTextSearchConfiguration;
	readonly alterTextSearchDictionary: AlterTextSearchDictionary;
	readonly alterTypeOptions: AlterTypeOptions;
	readonly alterUserMapping: AlterUserMapping;
	readonly analyze: Analyze;
	readonly and: AndExpression;
	readonly arrayComparison: ArrayComparison;
	readonly arrayConstructor: ArrayConstructor;
	readonly arraySubquery: ArraySubquery;
	readonly assignment: Assignment;
	readonly assignmentTarget: AssignmentTarget;
	readonly atLocal: AtLocal;
	readonly atTimeZone: AtTimeZone;
	readonly atomicBlock: AtomicBlock;
	readonly attachPartition: AlterTableAttachPartition;
	readonly beginTransaction: BeginTransaction;
	readonly between: BetweenExpression;
	readonly binaryExpression: BinaryExpression;
	readonly bitStringLiteral: BitStringLiteral;
	readonly booleanLiteral: BooleanLiteral;
	readonly booleanTest: BooleanTest;
	readonly call: Call;
	readonly case: CaseExpression;
	readonly cast: CastExpression;
	readonly castReference: CastReference;
	readonly checkConstraint: CheckConstraint;
	readonly checkpoint: Checkpoint;
	readonly closeCursor: CloseCursor;
	readonly coalesce: CoalesceExpression;
	readonly collate: CollateExpression;
	readonly collationFor: CollationFor;
	readonly columnCheck: ColumnCheck;
	readonly columnDefault: ColumnDefault;
	readonly columnDefinition: ColumnDefinition;
	readonly columnForeignKey: ColumnForeignKey;
	readonly columnGenerated: ColumnGenerated;
	readonly columnIdentity: ColumnIdentity;
	readonly columnNotNull: ColumnNotNull;
	readonly columnNull: ColumnNull;
	readonly columnPrimaryKey: ColumnPrimaryKey;
	readonly columnReference: ColumnReference;
	readonly columnUnique: ColumnUnique;
	readonly comment: Comment;
	readonly commitPrepared: CommitPrepared;
	readonly commitTransaction: CommitTransaction;
	readonly commonTableExpression: CommonTableExpression;
	readonly conflictConstraint: ConflictConstraint;
	readonly conflictTarget: ConflictTarget;
	readonly copy: Copy;
	readonly createAccessMethod: CreateAccessMethod;
	readonly createAggregate: CreateAggregate;
	readonly createBaseType: CreateBaseType;
	readonly createCast: CreateCast;
	readonly createCollation: CreateCollation;
	readonly createCompositeType: CreateCompositeType;
	readonly createConversion: CreateConversion;
	readonly createDatabase: CreateDatabase;
	readonly createDomain: CreateDomain;
	readonly createEnumType: CreateEnumType;
	readonly createEventTrigger: CreateEventTrigger;
	readonly createExtension: CreateExtension;
	readonly createForeignDataWrapper: CreateForeignDataWrapper;
	readonly createForeignServer: CreateForeignServer;
	readonly createForeignTable: CreateForeignTable;
	readonly createFunction: CreateFunction;
	readonly createIndex: CreateIndex;
	readonly createLanguage: CreateLanguage;
	readonly createMaterializedView: CreateMaterializedView;
	readonly createOperator: CreateOperator;
	readonly createOperatorClass: CreateOperatorClass;
	readonly createOperatorFamily: CreateOperatorFamily;
	readonly createPolicy: CreatePolicy;
	readonly createPublication: CreatePublication;
	readonly createRangeType: CreateRangeType;
	readonly createRole: CreateRole;
	readonly createRule: CreateRule;
	readonly createSchema: CreateSchema;
	readonly createSequence: CreateSequence;
	readonly createShellType: CreateShellType;
	readonly createStatistics: CreateStatistics;
	readonly createSubscription: CreateSubscription;
	readonly createTable: CreateTable;
	readonly createTableAs: CreateTableAs;
	readonly createTableAsExecute: CreateTableAsExecute;
	readonly createTablespace: CreateTablespace;
	readonly createTextSearchConfiguration: CreateTextSearchConfiguration;
	readonly createTextSearchDictionary: CreateTextSearchDictionary;
	readonly createTextSearchParser: CreateTextSearchParser;
	readonly createTextSearchTemplate: CreateTextSearchTemplate;
	readonly createTransform: CreateTransform;
	readonly createTrigger: CreateTrigger;
	readonly createUserMapping: CreateUserMapping;
	readonly createView: CreateView;
	readonly cube: Cube;
	readonly currentOf: CurrentOf;
	readonly cycleClause: CycleClause;
	readonly databaseOption: DatabaseOption;
	readonly deallocate: Deallocate;
	readonly declareCursor: DeclareCursor;
	readonly default: DefaultValue;
	readonly defaultPartitionBound: DefaultPartitionBound;
	readonly defaultPrivilegesTarget: DefaultPrivilegesTarget;
	readonly definitionElement: DefinitionElement;
	readonly delete: Delete;
	readonly detachPartition: AlterTableDetachPartition;
	readonly discard: Discard;
	readonly distinct: Distinct;
	readonly distinctFrom: DistinctFrom;
	readonly do: Do;
	readonly documentTest: DocumentTest;
	readonly domainAddConstraint: DomainAddConstraint;
	readonly domainConstraintReference: DomainConstraintReference;
	readonly domainDropConstraint: DomainDropConstraint;
	readonly domainDropDefault: DomainDropDefault;
	readonly domainDropNotNull: DomainDropNotNull;
	readonly domainSetDefault: DomainSetDefault;
	readonly domainSetNotNull: DomainSetNotNull;
	readonly domainValidateConstraint: DomainValidateConstraint;
	readonly drop: Drop;
	readonly dropAggregate: DropAggregate;
	readonly dropAttribute: DropAttribute;
	readonly dropCast: DropCast;
	readonly dropColumn: AlterTableDropColumn;
	readonly dropConstraint: AlterTableDropConstraint;
	readonly dropDatabase: DropDatabase;
	readonly dropExpression: AlterTableDropExpression;
	readonly dropFunction: DropFunction;
	readonly dropIdentity: AlterTableDropIdentity;
	readonly dropOperator: DropOperator;
	readonly dropOperatorClass: DropOperatorClass;
	readonly dropOwned: DropOwned;
	readonly dropRole: DropRole;
	readonly dropSubscription: DropSubscription;
	readonly dropTablespace: DropTablespace;
	readonly dropTransform: DropTransform;
	readonly dropUserMapping: DropUserMapping;
	readonly emptyGroupingSet: EmptyGroupingSet;
	readonly eventTriggerCondition: EventTriggerCondition;
	readonly exclusionConstraint: ExclusionConstraint;
	readonly exclusionElement: ExclusionElement;
	readonly execute: Execute;
	readonly exists: ExistsExpression;
	readonly explain: Explain;
	readonly extract: ExtractExpression;
	readonly fetch: Fetch;
	readonly fieldSelection: FieldSelection;
	readonly foreignDataWrapperFunction: ForeignDataWrapperFunction;
	readonly foreignKeyConstraint: ForeignKeyConstraint;
	readonly frameBound: FrameBound;
	readonly functionCall: FunctionCall;
	readonly functionColumn: FunctionColumn;
	readonly functionDefinition: FunctionDefinition;
	readonly functionParameter: FunctionParameter;
	readonly functionReturn: FunctionReturn;
	readonly functionSignature: FunctionSignature;
	readonly functionSource: FunctionSource;
	readonly genericOptionChange: GenericOptionChange;
	readonly grant: Grant;
	readonly grantAllInSchemas: GrantAllInSchemas;
	readonly grantLargeObjects: GrantLargeObjects;
	readonly grantObjects: GrantObjects;
	readonly grantRole: GrantRole;
	readonly grantRoutines: GrantRoutines;
	readonly greatest: GreatestExpression;
	readonly grouping: GroupingExpression;
	readonly groupingSets: GroupingSets;
	readonly hashPartitionBound: HashPartitionBound;
	readonly importForeignSchema: ImportForeignSchema;
	readonly inList: InList;
	readonly inSubquery: InSubquery;
	readonly indexElement: IndexElement;
	readonly indirection: Indirection;
	readonly insert: Insert;
	readonly insertTarget: InsertTarget;
	readonly integerLiteral: IntegerLiteral;
	readonly into: IntoClause;
	readonly join: Join;
	readonly jsonArgument: JsonArgument;
	readonly jsonArray: JsonArrayConstructor;
	readonly jsonArrayAggregate: JsonArrayAggregate;
	readonly jsonArrayQuery: JsonArrayQuery;
	readonly jsonBehavior: JsonBehavior;
	readonly jsonExists: JsonExists;
	readonly jsonFormat: JsonFormat;
	readonly jsonInput: JsonInput;
	readonly jsonKeyValue: JsonKeyValue;
	readonly jsonObject: JsonObjectConstructor;
	readonly jsonObjectAggregate: JsonObjectAggregate;
	readonly jsonParse: JsonParse;
	readonly jsonQuery: JsonQuery;
	readonly jsonReturning: JsonReturning;
	readonly jsonScalar: JsonScalar;
	readonly jsonSerialize: JsonSerialize;
	readonly jsonTable: JsonTable;
	readonly jsonTableExistsColumn: JsonTableExistsColumn;
	readonly jsonTableNestedColumns: JsonTableNestedColumns;
	readonly jsonTableValueColumn: JsonTableValueColumn;
	readonly jsonTest: JsonTest;
	readonly jsonValue: JsonValue;
	readonly keywordArgument: KeywordArgument;
	readonly labeledExpression: LabeledExpression;
	readonly largeObjectReference: LargeObjectReference;
	readonly least: LeastExpression;
	readonly like: LikeExpression;
	readonly listPartitionBound: ListPartitionBound;
	readonly listen: Listen;
	readonly load: Load;
	readonly lock: Lock;
	readonly lockingClause: LockingClause;
	readonly merge: Merge;
	readonly mergeAction: MergeActionFunction;
	readonly mergeDelete: MergeDelete;
	readonly mergeDoNothing: MergeDoNothing;
	readonly mergeInsert: MergeInsert;
	readonly mergeUpdate: MergeUpdate;
	readonly mergeWhenClause: MergeWhenClause;
	readonly multipleAssignment: MultipleAssignment;
	readonly namedArgument: NamedArgument;
	readonly normalize: NormalizeExpression;
	readonly normalizedTest: NormalizedTest;
	readonly not: NotExpression;
	readonly notNullConstraint: NotNullConstraint;
	readonly notify: Notify;
	readonly nullIf: NullIfExpression;
	readonly nullLiteral: NullLiteral;
	readonly nullTest: NullTest;
	readonly numericLiteral: NumericLiteral;
	readonly objectMember: ObjectMember;
	readonly objectName: ObjectName;
	readonly onConflict: OnConflict;
	readonly operatorArgument: OperatorArgument;
	readonly operatorClassFunction: OperatorClassFunction;
	readonly operatorClassOperator: OperatorClassOperator;
	readonly operatorClassReference: OperatorClassReference;
	readonly operatorClassStorage: OperatorClassStorage;
	readonly operatorFamilyDropItem: OperatorFamilyDropItem;
	readonly operatorSignature: OperatorSignature;
	readonly or: OrExpression;
	readonly ordinalityColumn: OrdinalityColumn;
	readonly overlaps: OverlapsExpression;
	readonly overlay: OverlayExpression;
	readonly parameter: Parameter;
	readonly partitionElement: PartitionElement;
	readonly partitionSpecification: PartitionSpecification;
	readonly position: PositionExpression;
	readonly prepare: Prepare;
	readonly prepareTransaction: PrepareTransaction;
	readonly primaryKeyConstraint: PrimaryKeyConstraint;
	readonly privilege: Privilege;
	readonly publicationAllSequences: PublicationAllSequences;
	readonly publicationAllTables: PublicationAllTables;
	readonly publicationSchema: PublicationSchema;
	readonly publicationTable: PublicationTable;
	readonly rangePartitionBound: RangePartitionBound;
	readonly reassignOwned: ReassignOwned;
	readonly refreshMaterializedView: RefreshMaterializedView;
	readonly reindex: Reindex;
	readonly relation: Relation;
	readonly releaseSavepoint: ReleaseSavepoint;
	readonly rename: Rename;
	readonly repack: Repack;
	readonly reset: ResetStatement;
	readonly resetAllSettings: ResetAllSettings;
	readonly resetSetting: ResetSetting;
	readonly returning: ReturningClause;
	readonly returningAlias: ReturningAlias;
	readonly returnsTable: ReturnsTable;
	readonly revoke: Revoke;
	readonly revokeRole: RevokeRole;
	readonly roleGrantOption: RoleGrantOption;
	readonly roleSpecification: RoleSpecification;
	readonly rollbackPrepared: RollbackPrepared;
	readonly rollbackToSavepoint: RollbackToSavepoint;
	readonly rollbackTransaction: RollbackTransaction;
	readonly rollup: Rollup;
	readonly row: RowConstructor;
	readonly rowsFrom: RowsFrom;
	readonly rowsFromItem: RowsFromItem;
	readonly savepoint: Savepoint;
	readonly scalarSubquery: ScalarSubquery;
	readonly searchClause: SearchClause;
	readonly securityLabel: SecurityLabel;
	readonly select: Select;
	readonly sequenceOptions: SequenceOptions;
	readonly set: SetStatement;
	readonly setAccessMethod: AlterTableSetAccessMethod;
	readonly setCluster: AlterTableCluster;
	readonly setCompression: AlterTableSetCompression;
	readonly setConstraints: SetConstraints;
	readonly setDefault: SetDefault;
	readonly setExpression: AlterTableSetExpression;
	readonly setFromCurrent: SetFromCurrent;
	readonly setIdentity: AlterTableSetIdentity;
	readonly setOf: AlterTableOf;
	readonly setOperation: SetOperation;
	readonly setOwner: AlterTableOwner;
	readonly setPersistence: AlterTableSetPersistence;
	readonly setReplicaIdentity: AlterTableReplicaIdentity;
	readonly setRowSecurity: AlterTableRowSecurity;
	readonly setRuleState: AlterTableRuleState;
	readonly setStatistics: AlterTableSetStatistics;
	readonly setStorage: AlterTableSetStorage;
	readonly setTablespace: AlterTableSetTablespace;
	readonly setTransaction: SetTransaction;
	readonly setTransactionSnapshot: SetTransactionSnapshot;
	readonly setTriggerState: AlterTableTriggerState;
	readonly setValue: SetValue;
	readonly setWithoutOids: AlterTableSetWithoutOids;
	readonly show: Show;
	readonly similarTo: SimilarToExpression;
	readonly slice: Slice;
	readonly sortItem: SortItem;
	readonly sqlValueFunction: SqlValueFunction;
	readonly statisticsElement: StatisticsElement;
	readonly stringLiteral: StringLiteral;
	readonly subqueryComparison: SubqueryComparison;
	readonly subquerySource: SubquerySource;
	readonly subscript: Subscript;
	readonly substring: SubstringExpression;
	readonly substringSimilar: SubstringSimilarExpression;
	readonly tableLike: TableLikeClause;
	readonly tableSample: TableSample;
	readonly target: Target;
	readonly transformReference: TransformReference;
	readonly treat: TreatExpression;
	readonly triggerTransition: TriggerTransition;
	readonly trim: TrimExpression;
	readonly truncate: Truncate;
	readonly typeName: TypeName;
	readonly unaryExpression: UnaryExpression;
	readonly uniqueConstraint: UniqueConstraint;
	readonly unlisten: Unlisten;
	readonly update: Update;
	readonly utilityOption: UtilityOption;
	readonly utilityOptionList: UtilityOptionList;
	readonly vacuum: Vacuum;
	readonly vacuumRelation: VacuumRelation;
	readonly validateConstraint: AlterTableValidateConstraint;
	readonly values: Values;
	readonly waitForLsn: WaitForLsn;
	readonly whenClause: WhenClause;
	readonly windowDefinition: WindowDefinition;
	readonly windowFrame: WindowFrame;
	readonly windowReference: WindowReference;
	readonly windowSpecification: WindowSpecification;
	readonly with: WithClause;
	readonly xmlConcat: XmlConcat;
	readonly xmlElement: XmlElement;
	readonly xmlExists: XmlExists;
	readonly xmlForest: XmlForest;
	readonly xmlNamespace: XmlNamespace;
	readonly xmlParse: XmlParse;
	readonly xmlProcessingInstruction: XmlProcessingInstruction;
	readonly xmlRoot: XmlRoot;
	readonly xmlSerialize: XmlSerialize;
	readonly xmlTable: XmlTable;
	readonly xmlTableColumn: XmlTableColumn;
}
