import type { RoleSpecification } from './access.ts';
import type { AllColumns, CastExpression, Expression, FunctionCall, IntegerLiteral, NullLiteral, NumericLiteral, StringLiteral, TypeName } from './expressions.ts';
import type { NodeBase, QualifiedName } from './node.ts';
import type { DefinitionElement } from './options.ts';
import type { PreparableStatement, Relation, SelectStatement } from './queries.ts';
import type { AggregateSignature, FunctionSignature, OperatorSignature } from './routines.ts';
import type { CreateMaterializedView, CreateTableAs, OnCommitAction, RelationPersistence } from './tables.ts';

/**
 * A value of a setting. A word, `TRUE`, `FALSE` and `ON` are string literals, as in Postgres:
 * `SET x = on` and `SET x = 'on'` give the same AST. A numeric value stays a number.
 * An interval time zone such as `INTERVAL '-8' HOUR` is a cast.
 */
export type SettingValue = StringLiteral | IntegerLiteral | NumericLiteral | NullLiteral | CastExpression;

/**
 * `name TO value, ...` or `name = value, ...`. The special forms use the name of their parameter:
 * `TIME ZONE` is `timezone`, `NAMES` is `client_encoding`, `SCHEMA` is `search_path`, `ROLE` is `role`,
 * `SESSION AUTHORIZATION` is `session_authorization` and `XML OPTION` is `xmloption` with the value `DOCUMENT` or `CONTENT`.
 */
export interface SetValue extends NodeBase {
	readonly kind: 'setValue';
	readonly name: QualifiedName;
	readonly values: readonly SettingValue[];
}

/** `name TO DEFAULT`. `TIME ZONE DEFAULT`, `TIME ZONE LOCAL`, `NAMES` without a value and `SESSION AUTHORIZATION DEFAULT` have this form. */
export interface SetDefault extends NodeBase {
	readonly kind: 'setDefault';
	readonly name: QualifiedName;
}

/** `name FROM CURRENT`. */
export interface SetFromCurrent extends NodeBase {
	readonly kind: 'setFromCurrent';
	readonly name: QualifiedName;
}

/** `TRANSACTION modes`, or `SESSION CHARACTERISTICS AS TRANSACTION modes` with `isSessionDefault`. */
export interface SetTransaction extends NodeBase {
	readonly kind: 'setTransaction';
	readonly isSessionDefault: boolean;
	readonly modes: readonly TransactionMode[];
}

/** `TRANSACTION SNAPSHOT 'id'`. */
export interface SetTransactionSnapshot extends NodeBase {
	readonly kind: 'setTransactionSnapshot';
	readonly snapshot: string;
}

/** The part after `SET` in `SET`, `ALTER SYSTEM SET`, `ALTER ROLE ... SET` and the `SET` clause of a function. */
export type SettingChange = SetValue | SetDefault | SetFromCurrent | SetTransaction | SetTransactionSnapshot;

/**
 * `RESET name`. The special forms use the name of their parameter: `TIME ZONE` is `timezone`,
 * `TRANSACTION ISOLATION LEVEL` is `transaction_isolation` and `SESSION AUTHORIZATION` is `session_authorization`.
 */
export interface ResetSetting extends NodeBase {
	readonly kind: 'resetSetting';
	readonly name: QualifiedName;
}

/** `RESET ALL`. */
export interface ResetAllSettings extends NodeBase {
	readonly kind: 'resetAllSettings';
}

export type SettingReset = ResetSetting | ResetAllSettings;

export type IsolationLevel = 'readUncommitted' | 'readCommitted' | 'repeatableRead' | 'serializable';

/** `ISOLATION LEVEL level`. */
export interface TransactionIsolationLevel extends NodeBase {
	readonly kind: 'transactionIsolationLevel';
	readonly level: IsolationLevel;
}

/** `READ ONLY` or `READ WRITE`. */
export interface TransactionAccessMode extends NodeBase {
	readonly kind: 'transactionAccessMode';
	readonly isReadOnly: boolean;
}

/** `DEFERRABLE` or `NOT DEFERRABLE`. */
export interface TransactionDeferrableMode extends NodeBase {
	readonly kind: 'transactionDeferrableMode';
	readonly isDeferrable: boolean;
}

/** A transaction mode. The list keeps the written order and repeated modes, because Postgres checks them later. */
export type TransactionMode = TransactionIsolationLevel | TransactionAccessMode | TransactionDeferrableMode;

/** The kind of a database object, as in DROP, COMMENT, RENAME and similar statements. */
export type ObjectType =
	| 'accessMethod'
	| 'aggregate'
	| 'attribute'
	| 'cast'
	| 'collation'
	| 'column'
	| 'conversion'
	| 'database'
	| 'domain'
	| 'domainConstraint'
	| 'eventTrigger'
	| 'extension'
	| 'foreignDataWrapper'
	| 'foreignServer'
	| 'foreignTable'
	| 'function'
	| 'index'
	| 'language'
	| 'largeObject'
	| 'materializedView'
	| 'operator'
	| 'operatorClass'
	| 'operatorFamily'
	| 'policy'
	| 'procedure'
	| 'publication'
	| 'role'
	| 'routine'
	| 'rule'
	| 'schema'
	| 'sequence'
	| 'statistics'
	| 'subscription'
	| 'table'
	| 'tableConstraint'
	| 'tablespace'
	| 'textSearchConfiguration'
	| 'textSearchDictionary'
	| 'textSearchParser'
	| 'textSearchTemplate'
	| 'transform'
	| 'trigger'
	| 'type'
	| 'view';

/** A dotted or single name of an object, such as a schema, a collation or a column `t.a`. */
export interface ObjectName extends NodeBase {
	readonly kind: 'objectName';
	readonly name: QualifiedName;
}

/** A name on a table: a column, constraint, trigger, policy or rule, such as `tr ON t`. */
export interface ObjectMember extends NodeBase {
	readonly kind: 'objectMember';
	readonly name: string;
	readonly relation: Relation;
}

/** `CONSTRAINT name ON DOMAIN domain`, or the constraint of `ALTER DOMAIN domain RENAME CONSTRAINT`. */
export interface DomainConstraintReference extends NodeBase {
	readonly kind: 'domainConstraintReference';
	readonly name: string;
	readonly domain: QualifiedName;
}

/** `name USING method` of an operator class or operator family. */
export interface OperatorClassReference extends NodeBase {
	readonly kind: 'operatorClassReference';
	readonly name: QualifiedName;
	readonly accessMethod: string;
}

/** `FOR type LANGUAGE language` of a transform. */
export interface TransformReference extends NodeBase {
	readonly kind: 'transformReference';
	readonly type: TypeName;
	readonly language: string;
}

/** `(source AS target)` of a cast. */
export interface CastReference extends NodeBase {
	readonly kind: 'castReference';
	readonly source: TypeName;
	readonly target: TypeName;
}

/** The id of a large object. An id that does not fit 32 bits is a numeric literal. */
export interface LargeObjectReference extends NodeBase {
	readonly kind: 'largeObjectReference';
	readonly id: IntegerLiteral | NumericLiteral;
}

/**
 * The object of DROP, COMMENT, RENAME, SET SCHEMA, OWNER TO and DEPENDS ON. The object type of the statement tells what it names.
 * A table, view, index, sequence and the table of a column rename are a `relation` where the grammar takes a relation:
 * in RENAME, SET SCHEMA and DEPENDS ON. A type or domain written as a type name is a `typeName`.
 */
export type ObjectReference =
	| ObjectName
	| Relation
	| TypeName
	| FunctionSignature
	| AggregateSignature
	| OperatorSignature
	| ObjectMember
	| DomainConstraintReference
	| OperatorClassReference
	| TransformReference
	| CastReference
	| LargeObjectReference;

/**
 * An option of EXPLAIN, VACUUM, ANALYZE, CLUSTER, REPACK, REINDEX, CHECKPOINT, WAIT and COPY, such as `VERBOSE` or `FORMAT json`.
 * The keyword forms of the old syntax give the same options as the list syntax: `EXPLAIN ANALYZE` is `EXPLAIN (ANALYZE)`,
 * and `COPY ... CSV HEADER` is `COPY ... (FORMAT csv, HEADER)`. The name is in lower case unless it was quoted.
 */
export interface UtilityOption extends NodeBase {
	readonly kind: 'utilityOption';
	readonly name: string;
	/** Null when the option has no value. */
	readonly value: UtilityOptionValue | null;
}

/** A list of values, as in `FORCE_QUOTE (a, b)` of COPY. A column list of the old COPY syntax gives the same list. */
export interface UtilityOptionList extends NodeBase {
	readonly kind: 'utilityOptionList';
	readonly values: readonly StringLiteral[];
}

/** A word, `TRUE`, `FALSE`, `ON` and `DEFAULT` are string literals, as in Postgres. `*` is `allColumns`. */
export type UtilityOptionValue = StringLiteral | IntegerLiteral | NumericLiteral | AllColumns | UtilityOptionList;

/** `SET [LOCAL | SESSION] ...`. `SESSION` is the default and adds nothing. */
export interface SetStatement extends NodeBase {
	readonly kind: 'set';
	readonly isLocal: boolean;
	readonly setting: SettingChange;
}

/** `RESET ...`. */
export interface ResetStatement extends NodeBase {
	readonly kind: 'reset';
	readonly setting: SettingReset;
}

/**
 * `SHOW name`. The special forms use the name of their parameter, as in Postgres: `TIME ZONE` is `timezone`,
 * `TRANSACTION ISOLATION LEVEL` is `transaction_isolation`, `SESSION AUTHORIZATION` is `session_authorization` and `ALL` is `all`.
 */
export interface Show extends NodeBase {
	readonly kind: 'show';
	readonly name: QualifiedName;
}

/** `ALTER SYSTEM SET ...` or `ALTER SYSTEM RESET ...`. */
export interface AlterSystem extends NodeBase {
	readonly kind: 'alterSystem';
	readonly setting: SetValue | SetDefault | SettingReset;
}

/** `SET CONSTRAINTS ALL | names DEFERRED | IMMEDIATE`. */
export interface SetConstraints extends NodeBase {
	readonly kind: 'setConstraints';
	/** The constraints, or an empty list for `ALL`. */
	readonly constraints: readonly QualifiedName[];
	readonly isDeferred: boolean;
}

/** `BEGIN [WORK | TRANSACTION] [modes]` and `START TRANSACTION [modes]`. */
export interface BeginTransaction extends NodeBase {
	readonly kind: 'beginTransaction';
	readonly modes: readonly TransactionMode[];
}

/** `COMMIT` and `END` with `[WORK | TRANSACTION] [AND [NO] CHAIN]`. `AND NO CHAIN` adds nothing. */
export interface CommitTransaction extends NodeBase {
	readonly kind: 'commitTransaction';
	readonly isChained: boolean;
}

/** `ROLLBACK` and `ABORT` with `[WORK | TRANSACTION] [AND [NO] CHAIN]`. */
export interface RollbackTransaction extends NodeBase {
	readonly kind: 'rollbackTransaction';
	readonly isChained: boolean;
}

/** `SAVEPOINT name`. */
export interface Savepoint extends NodeBase {
	readonly kind: 'savepoint';
	readonly name: string;
}

/** `RELEASE [SAVEPOINT] name`. */
export interface ReleaseSavepoint extends NodeBase {
	readonly kind: 'releaseSavepoint';
	readonly name: string;
}

/** `ROLLBACK [WORK | TRANSACTION] TO [SAVEPOINT] name`. */
export interface RollbackToSavepoint extends NodeBase {
	readonly kind: 'rollbackToSavepoint';
	readonly name: string;
}

/** `PREPARE TRANSACTION 'id'`. */
export interface PrepareTransaction extends NodeBase {
	readonly kind: 'prepareTransaction';
	readonly transactionId: string;
}

/** `COMMIT PREPARED 'id'`. */
export interface CommitPrepared extends NodeBase {
	readonly kind: 'commitPrepared';
	readonly transactionId: string;
}

/** `ROLLBACK PREPARED 'id'`. */
export interface RollbackPrepared extends NodeBase {
	readonly kind: 'rollbackPrepared';
	readonly transactionId: string;
}

export type TransactionStatement =
	| BeginTransaction
	| CommitTransaction
	| RollbackTransaction
	| Savepoint
	| ReleaseSavepoint
	| RollbackToSavepoint
	| PrepareTransaction
	| CommitPrepared
	| RollbackPrepared;

/** The statements that EXPLAIN can show. */
export type ExplainableStatement =
	| PreparableStatement
	| DeclareCursor
	| CreateTableAs
	| CreateTableAsExecute
	| CreateMaterializedView
	| RefreshMaterializedView
	| Execute;

/** `EXPLAIN [options] statement`. `EXPLAIN ANALYZE VERBOSE` and `EXPLAIN (ANALYZE, VERBOSE)` give the same options. */
export interface Explain extends NodeBase {
	readonly kind: 'explain';
	readonly options: readonly UtilityOption[];
	readonly statement: ExplainableStatement;
}

/**
 * `COPY table [(columns)] FROM | TO file [options] [WHERE ...]` or `COPY (query) TO file [options]`.
 * `STDIN` and `STDOUT` are both a null file name, as in Postgres. The options of the old syntax, also a leading `BINARY`
 * and `USING DELIMITERS`, are options in the written order.
 */
export interface Copy extends NodeBase {
	readonly kind: 'copy';
	readonly relation: Relation | null;
	readonly columns: readonly string[];
	readonly query: PreparableStatement | null;
	readonly isFrom: boolean;
	readonly isProgram: boolean;
	/** The file name or the program, or null for `STDIN` and `STDOUT`. */
	readonly fileName: string | null;
	readonly options: readonly UtilityOption[];
	readonly where: Expression | null;
}

/** A table of VACUUM or ANALYZE with its columns. `t *` is `t`. */
export interface VacuumRelation extends NodeBase {
	readonly kind: 'vacuumRelation';
	readonly relation: Relation;
	readonly columns: readonly string[];
}

/** `VACUUM [options] [tables]`. `VACUUM FULL FREEZE VERBOSE ANALYZE` and `VACUUM (FULL, FREEZE, VERBOSE, ANALYZE)` give the same options. */
export interface Vacuum extends NodeBase {
	readonly kind: 'vacuum';
	readonly options: readonly UtilityOption[];
	readonly relations: readonly VacuumRelation[];
}

/** `ANALYZE [options] [tables]`. `ANALYSE` is `ANALYZE`, and `ANALYZE VERBOSE` is `ANALYZE (VERBOSE)`. */
export interface Analyze extends NodeBase {
	readonly kind: 'analyze';
	readonly options: readonly UtilityOption[];
	readonly relations: readonly VacuumRelation[];
}

/**
 * `REPACK [options] [table [(columns)] [USING INDEX [index]]]` and `CLUSTER [options] [table [USING index]]`.
 * `CLUSTER VERBOSE` is `CLUSTER (VERBOSE)`, and `CLUSTER index ON table` is `CLUSTER table USING index`.
 */
export interface Repack extends NodeBase {
	readonly kind: 'repack';
	readonly command: 'repack' | 'cluster';
	readonly options: readonly UtilityOption[];
	readonly relation: Relation | null;
	readonly columns: readonly string[];
	readonly indexName: string | null;
	/** True for `USING INDEX` of REPACK, and always true for CLUSTER. */
	readonly usesIndex: boolean;
}

/** `REINDEX [options] INDEX | TABLE | SCHEMA | DATABASE | SYSTEM [CONCURRENTLY] name`. `CONCURRENTLY` is the option `concurrently` at the end of the list. */
export interface Reindex extends NodeBase {
	readonly kind: 'reindex';
	readonly target: 'index' | 'table' | 'schema' | 'database' | 'system';
	readonly options: readonly UtilityOption[];
	/** The index or table of `INDEX` and `TABLE`. */
	readonly relation: Relation | null;
	/** The name of `SCHEMA`, `DATABASE` and `SYSTEM`. It is optional for `DATABASE` and `SYSTEM`. */
	readonly name: string | null;
}

/** `CHECKPOINT [options]`. */
export interface Checkpoint extends NodeBase {
	readonly kind: 'checkpoint';
	readonly options: readonly UtilityOption[];
}

/** `TRUNCATE [TABLE] tables [RESTART | CONTINUE IDENTITY] [CASCADE | RESTRICT]`. `CONTINUE IDENTITY` adds nothing. */
export interface Truncate extends NodeBase {
	readonly kind: 'truncate';
	readonly relations: readonly Relation[];
	readonly restartsIdentity: boolean;
	readonly behavior: 'cascade' | 'restrict';
}

export type LockMode = 'accessShare' | 'rowShare' | 'rowExclusive' | 'shareUpdateExclusive' | 'share' | 'shareRowExclusive' | 'exclusive' | 'accessExclusive';

/** `LOCK [TABLE] tables [IN mode MODE] [NOWAIT]`. Without a mode the mode is `accessExclusive`, as in Postgres. */
export interface Lock extends NodeBase {
	readonly kind: 'lock';
	readonly relations: readonly Relation[];
	readonly mode: LockMode;
	/** `noWait` for `NOWAIT`. */
	readonly waitPolicy: 'wait' | 'noWait';
}

/** `REFRESH MATERIALIZED VIEW [CONCURRENTLY] name [WITH [NO] DATA]`. */
export interface RefreshMaterializedView extends NodeBase {
	readonly kind: 'refreshMaterializedView';
	readonly isConcurrent: boolean;
	readonly relation: Relation;
	/** False for `WITH NO DATA`. `WITH DATA` and a missing clause are true. */
	readonly hasData: boolean;
}

/** `DISCARD ALL | PLANS | SEQUENCES | TEMPORARY`. `TEMP` is `temporary`. */
export interface Discard extends NodeBase {
	readonly kind: 'discard';
	readonly target: 'all' | 'plans' | 'sequences' | 'temporary';
}

export type CursorOption = 'binary' | 'scroll' | 'noScroll' | 'insensitive' | 'asensitive';

/** `DECLARE name [options] CURSOR [WITH | WITHOUT HOLD] FOR query`. `WITHOUT HOLD` adds nothing. */
export interface DeclareCursor extends NodeBase {
	readonly kind: 'declareCursor';
	readonly name: string;
	/**
	 * Each written option once, in the order of the type `CursorOption`, as the flags of Postgres.
	 * The grammar accepts `SCROLL` with `NO SCROLL`, which Postgres rejects later.
	 */
	readonly options: readonly CursorOption[];
	readonly isHold: boolean;
	readonly query: SelectStatement;
}

/**
 * `FETCH` or `MOVE` with a direction and a cursor. The spellings of one fetch give one form:
 * `FETCH c`, `NEXT`, `FORWARD` and `FORWARD 1` are `forward` 1, `PRIOR` is `backward` 1,
 * `FIRST` is `absolute` 1 and `LAST` is `absolute` -1. `FROM` and `IN` add nothing.
 */
export interface Fetch extends NodeBase {
	readonly kind: 'fetch';
	readonly isMove: boolean;
	readonly direction: 'forward' | 'backward' | 'absolute' | 'relative';
	/** The row count, or the position for `absolute` and `relative`. Null for `ALL`. */
	readonly count: number | null;
	readonly cursorName: string;
}

/** `CLOSE name` or `CLOSE ALL` with a null name. */
export interface CloseCursor extends NodeBase {
	readonly kind: 'closeCursor';
	readonly name: string | null;
}

/** `PREPARE name [(types)] AS statement`. */
export interface Prepare extends NodeBase {
	readonly kind: 'prepare';
	readonly name: string;
	readonly parameterTypes: readonly TypeName[];
	readonly statement: PreparableStatement;
}

/** `EXECUTE name [(parameters)]`. */
export interface Execute extends NodeBase {
	readonly kind: 'execute';
	readonly name: string;
	readonly parameters: readonly Expression[];
}

/** `CREATE [TEMPORARY | UNLOGGED] TABLE [IF NOT EXISTS] name [(columns)] ... AS EXECUTE name [(parameters)] [WITH [NO] DATA]`. */
export interface CreateTableAsExecute extends NodeBase {
	readonly kind: 'createTableAsExecute';
	readonly name: QualifiedName;
	readonly persistence: RelationPersistence;
	readonly hasIfNotExists: boolean;
	readonly columns: readonly string[];
	readonly accessMethod: string | null;
	readonly options: readonly DefinitionElement[];
	readonly onCommit: OnCommitAction | null;
	readonly tablespace: string | null;
	readonly execute: Execute;
	/** False for `WITH NO DATA`. `WITH DATA` and a missing clause are true. */
	readonly hasData: boolean;
}

/** `DEALLOCATE [PREPARE] name` or `DEALLOCATE [PREPARE] ALL` with a null name. */
export interface Deallocate extends NodeBase {
	readonly kind: 'deallocate';
	readonly name: string | null;
}

/**
 * `DO [LANGUAGE name] 'body'`, with the bodies and languages in the written order.
 * The grammar accepts any number of each. Postgres rejects a missing body and a repeated body or language only when it runs the statement.
 */
export interface Do extends NodeBase {
	readonly kind: 'do';
	readonly bodies: readonly string[];
	readonly languages: readonly string[];
}

/** `CALL procedure(arguments)`. */
export interface Call extends NodeBase {
	readonly kind: 'call';
	readonly function: FunctionCall;
}

/** `LISTEN channel`. */
export interface Listen extends NodeBase {
	readonly kind: 'listen';
	readonly channel: string;
}

/** `UNLISTEN channel`, or `UNLISTEN *` with a null channel. */
export interface Unlisten extends NodeBase {
	readonly kind: 'unlisten';
	readonly channel: string | null;
}

/** `NOTIFY channel [, 'payload']`. */
export interface Notify extends NodeBase {
	readonly kind: 'notify';
	readonly channel: string;
	readonly payload: string | null;
}

/** `LOAD 'file'`. */
export interface Load extends NodeBase {
	readonly kind: 'load';
	readonly fileName: string;
}

/** `WAIT FOR LSN 'lsn' [WITH (options)]`. */
export interface WaitForLsn extends NodeBase {
	readonly kind: 'waitForLsn';
	readonly lsn: string;
	readonly options: readonly UtilityOption[];
}

/** `DROP type [IF EXISTS] objects [CASCADE | RESTRICT]` for the object types without a statement of their own. */
export interface Drop extends NodeBase {
	readonly kind: 'drop';
	readonly objectType: ObjectType;
	readonly objects: readonly ObjectReference[];
	readonly hasIfExists: boolean;
	/** True for `DROP INDEX CONCURRENTLY`. */
	readonly isConcurrent: boolean;
	readonly behavior: 'cascade' | 'restrict';
}

/** `COMMENT ON type object IS 'text' | NULL`. */
export interface Comment extends NodeBase {
	readonly kind: 'comment';
	readonly objectType: ObjectType;
	readonly object: ObjectReference;
	/** The text, or null for `IS NULL`, which removes the comment. */
	readonly comment: string | null;
}

/**
 * `ALTER type object RENAME [TO | COLUMN | CONSTRAINT | ATTRIBUTE ...]`. `ALTER ROLE`, `ALTER USER` and `ALTER GROUP` are `role`.
 * `RENAME COLUMN a TO b` and `RENAME a TO b` are one form.
 */
export interface Rename extends NodeBase {
	readonly kind: 'rename';
	readonly objectType: ObjectType;
	/** The type of the relation of a column or an attribute, such as `view` in `ALTER VIEW v RENAME COLUMN a TO b`, otherwise null. */
	readonly relationType: ObjectType | null;
	readonly object: ObjectReference;
	readonly newName: string;
	readonly hasIfExists: boolean;
	/** The behavior of `RENAME ATTRIBUTE`. It is `restrict` for the other forms. */
	readonly behavior: 'cascade' | 'restrict';
}

/** `ALTER type [IF EXISTS] object SET SCHEMA schema`. */
export interface AlterObjectSchema extends NodeBase {
	readonly kind: 'alterObjectSchema';
	readonly objectType: ObjectType;
	readonly object: ObjectReference;
	readonly newSchema: string;
	readonly hasIfExists: boolean;
}

/** `ALTER type object OWNER TO role`. */
export interface AlterOwner extends NodeBase {
	readonly kind: 'alterOwner';
	readonly objectType: ObjectType;
	readonly object: ObjectReference;
	readonly newOwner: RoleSpecification;
}

/** `ALTER type object [NO] DEPENDS ON EXTENSION name`. */
export interface AlterObjectDepends extends NodeBase {
	readonly kind: 'alterObjectDepends';
	readonly objectType: ObjectType;
	readonly object: ObjectReference;
	readonly extension: string;
	/** True for `NO DEPENDS`, which removes the dependency. */
	readonly removesDependency: boolean;
}

/** The statements that no other family covers: transactions, settings, maintenance, cursors and other commands. */
export type UtilityStatement =
	| SetStatement
	| ResetStatement
	| Show
	| AlterSystem
	| SetConstraints
	| TransactionStatement
	| Explain
	| Copy
	| Vacuum
	| Analyze
	| Repack
	| Reindex
	| Checkpoint
	| Truncate
	| Lock
	| RefreshMaterializedView
	| Discard
	| DeclareCursor
	| Fetch
	| CloseCursor
	| Prepare
	| Execute
	| CreateTableAsExecute
	| Deallocate
	| Do
	| Call
	| Listen
	| Unlisten
	| Notify
	| Load
	| WaitForLsn
	| Drop
	| Comment
	| Rename
	| AlterObjectSchema
	| AlterOwner
	| AlterObjectDepends;
