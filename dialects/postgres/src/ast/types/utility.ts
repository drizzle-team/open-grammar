export type {
	ObjectName,
	ReleaseSavepoint,
	RollbackToSavepoint,
	Savepoint,
} from '../../../../../shared/ast/utility.ts';
import type { cursorOption, isolationLevel, KindsOf, lockMode, NodeOf, objectType } from '../schema.ts';
import type { PostgresNodes } from './nodes.ts';

/**
 * A value of a setting. A word, `TRUE`, `FALSE` and `ON` are string literals, as in Postgres:
 * `SET x = on` and `SET x = 'on'` give the same AST. A numeric value stays a number.
 * An interval time zone such as `INTERVAL '-8' HOUR` is a cast.
 */
export type SettingValue = PostgresNodes[KindsOf<'settingValue'>];

/**
 * `name TO value, ...` or `name = value, ...`. The special forms use the name of their parameter:
 * `TIME ZONE` is `timezone`, `NAMES` is `client_encoding`, `SCHEMA` is `search_path`, `ROLE` is `role`,
 * `SESSION AUTHORIZATION` is `session_authorization` and `XML OPTION` is `xmloption` with the value `DOCUMENT` or `CONTENT`.
 */
export interface SetValue extends NodeOf<'setValue'> {}

/** `name TO DEFAULT`. `TIME ZONE DEFAULT`, `TIME ZONE LOCAL`, `NAMES` without a value and `SESSION AUTHORIZATION DEFAULT` have this form. */
export interface SetDefault extends NodeOf<'setDefault'> {}

/** `name FROM CURRENT`. */
export interface SetFromCurrent extends NodeOf<'setFromCurrent'> {}

/** `TRANSACTION modes`, or `SESSION CHARACTERISTICS AS TRANSACTION modes` with `isSessionDefault`. */
export interface SetTransaction extends NodeOf<'setTransaction'> {}

/** `TRANSACTION SNAPSHOT 'id'`. */
export interface SetTransactionSnapshot extends NodeOf<'setTransactionSnapshot'> {}

/** The part after `SET` in `SET`, `ALTER SYSTEM SET`, `ALTER ROLE ... SET` and the `SET` clause of a function. */
export type SettingChange = PostgresNodes[KindsOf<'settingChange'>];

/**
 * `RESET name`. The special forms use the name of their parameter: `TIME ZONE` is `timezone`,
 * `TRANSACTION ISOLATION LEVEL` is `transaction_isolation` and `SESSION AUTHORIZATION` is `session_authorization`.
 */
export interface ResetSetting extends NodeOf<'resetSetting'> {}

/** `RESET ALL`. */
export interface ResetAllSettings extends NodeOf<'resetAllSettings'> {}

export type SettingReset = PostgresNodes[KindsOf<'settingReset'>];

export type IsolationLevel = (typeof isolationLevel)[number];

/** The kind of a database object, as in DROP, COMMENT, RENAME and similar statements. */
export type ObjectType = (typeof objectType)[number];

/** A name on a table: a column, constraint, trigger, policy or rule, such as `tr ON t`. */
export interface ObjectMember extends NodeOf<'objectMember'> {}

/** `CONSTRAINT name ON DOMAIN domain`, or the constraint of `ALTER DOMAIN domain RENAME CONSTRAINT`. */
export interface DomainConstraintReference extends NodeOf<'domainConstraintReference'> {}

/** `name USING method` of an operator class or operator family. */
export interface OperatorClassReference extends NodeOf<'operatorClassReference'> {}

/** `FOR type LANGUAGE language` of a transform. */
export interface TransformReference extends NodeOf<'transformReference'> {}

/** `(source AS target)` of a cast. */
export interface CastReference extends NodeOf<'castReference'> {}

/** The id of a large object. An id that does not fit 32 bits is a numeric literal. */
export interface LargeObjectReference extends NodeOf<'largeObjectReference'> {}

/**
 * The object of DROP, COMMENT, RENAME, SET SCHEMA, OWNER TO and DEPENDS ON. The object type of the statement tells what it names.
 * A table, view, index, sequence and the table of a column rename are a `relation` where the grammar takes a relation:
 * in RENAME, SET SCHEMA and DEPENDS ON. A type or domain written as a type name is a `typeName`.
 */
export type ObjectReference = PostgresNodes[KindsOf<'objectReference'>];

/**
 * An option of EXPLAIN, VACUUM, ANALYZE, CLUSTER, REPACK, REINDEX, CHECKPOINT, WAIT and COPY, such as `VERBOSE` or `FORMAT json`.
 * The keyword forms of the old syntax give the same options as the list syntax: `EXPLAIN ANALYZE` is `EXPLAIN (ANALYZE)`,
 * and `COPY ... CSV HEADER` is `COPY ... (FORMAT csv, HEADER)`. The name is in lower case unless it was quoted.
 */
export interface UtilityOption extends NodeOf<'utilityOption'> {}

/** A list of values, as in `FORCE_QUOTE (a, b)` of COPY. A column list of the old COPY syntax gives the same list. */
export interface UtilityOptionList extends NodeOf<'utilityOptionList'> {}

/** A word, `TRUE`, `FALSE`, `ON` and `DEFAULT` are string literals, as in Postgres. `*` is `allColumns`. */
export type UtilityOptionValue = PostgresNodes[KindsOf<'utilityOptionValue'>];

/** `SET [LOCAL | SESSION] ...`. `SESSION` is the default and adds nothing. */
export interface SetStatement extends NodeOf<'set'> {}

/** `RESET ...`. */
export interface ResetStatement extends NodeOf<'reset'> {}

/**
 * `SHOW name`. The special forms use the name of their parameter, as in Postgres: `TIME ZONE` is `timezone`,
 * `TRANSACTION ISOLATION LEVEL` is `transaction_isolation`, `SESSION AUTHORIZATION` is `session_authorization` and `ALL` is `all`.
 */
export interface Show extends NodeOf<'show'> {}

/** `ALTER SYSTEM SET ...` or `ALTER SYSTEM RESET ...`. */
export interface AlterSystem extends NodeOf<'alterSystem'> {}

/** `SET CONSTRAINTS ALL | names DEFERRED | IMMEDIATE`. */
export interface SetConstraints extends NodeOf<'setConstraints'> {}

/** `BEGIN [WORK | TRANSACTION] [modes]` and `START TRANSACTION [modes]`. */
export interface BeginTransaction extends NodeOf<'beginTransaction'> {}

/** `COMMIT` and `END` with `[WORK | TRANSACTION] [AND [NO] CHAIN]`. `AND NO CHAIN` adds nothing. */
export interface CommitTransaction extends NodeOf<'commitTransaction'> {}

/** `ROLLBACK` and `ABORT` with `[WORK | TRANSACTION] [AND [NO] CHAIN]`. */
export interface RollbackTransaction extends NodeOf<'rollbackTransaction'> {}

/** `PREPARE TRANSACTION 'id'`. */
export interface PrepareTransaction extends NodeOf<'prepareTransaction'> {}

/** `COMMIT PREPARED 'id'`. */
export interface CommitPrepared extends NodeOf<'commitPrepared'> {}

/** `ROLLBACK PREPARED 'id'`. */
export interface RollbackPrepared extends NodeOf<'rollbackPrepared'> {}

export type TransactionStatement = PostgresNodes[KindsOf<'transactionStatement'>];

/** The statements that EXPLAIN can show. */
export type ExplainableStatement = PostgresNodes[KindsOf<'explainableStatement'>];

/** `EXPLAIN [options] statement`. `EXPLAIN ANALYZE VERBOSE` and `EXPLAIN (ANALYZE, VERBOSE)` give the same options. */
export interface Explain extends NodeOf<'explain'> {}

/**
 * `COPY table [(columns)] FROM | TO file [options] [WHERE ...]` or `COPY (query) TO file [options]`.
 * `STDIN` and `STDOUT` are both a null file name, as in Postgres. The options of the old syntax, also a leading `BINARY`
 * and `USING DELIMITERS`, are options in the written order.
 */
export interface Copy extends NodeOf<'copy'> {}

/** A table of VACUUM or ANALYZE with its columns. `t *` is `t`. */
export interface VacuumRelation extends NodeOf<'vacuumRelation'> {}

/** `VACUUM [options] [tables]`. `VACUUM FULL FREEZE VERBOSE ANALYZE` and `VACUUM (FULL, FREEZE, VERBOSE, ANALYZE)` give the same options. */
export interface Vacuum extends NodeOf<'vacuum'> {}

/** `ANALYZE [options] [tables]`. `ANALYSE` is `ANALYZE`, and `ANALYZE VERBOSE` is `ANALYZE (VERBOSE)`. */
export interface Analyze extends NodeOf<'analyze'> {}

/**
 * `REPACK [options] [table [(columns)] [USING INDEX [index]]]` and `CLUSTER [options] [table [USING index]]`.
 * `CLUSTER VERBOSE` is `CLUSTER (VERBOSE)`, and `CLUSTER index ON table` is `CLUSTER table USING index`.
 */
export interface Repack extends NodeOf<'repack'> {}

/** `REINDEX [options] INDEX | TABLE | SCHEMA | DATABASE | SYSTEM [CONCURRENTLY] name`. `CONCURRENTLY` is the option `concurrently` at the end of the list. */
export interface Reindex extends NodeOf<'reindex'> {}

/** `CHECKPOINT [options]`. */
export interface Checkpoint extends NodeOf<'checkpoint'> {}

/** `TRUNCATE [TABLE] tables [RESTART | CONTINUE IDENTITY] [CASCADE | RESTRICT]`. `CONTINUE IDENTITY` adds nothing. */
export interface Truncate extends NodeOf<'truncate'> {}

export type LockMode = (typeof lockMode)[number];

/** `LOCK [TABLE] tables [IN mode MODE] [NOWAIT]`. Without a mode the mode is `accessExclusive`, as in Postgres. */
export interface Lock extends NodeOf<'lock'> {}

/** `REFRESH MATERIALIZED VIEW [CONCURRENTLY] name [WITH [NO] DATA]`. */
export interface RefreshMaterializedView extends NodeOf<'refreshMaterializedView'> {}

/** `DISCARD ALL | PLANS | SEQUENCES | TEMPORARY`. `TEMP` is `temporary`. */
export interface Discard extends NodeOf<'discard'> {}

export type CursorOption = (typeof cursorOption)[number];

/** `DECLARE name [options] CURSOR [WITH | WITHOUT HOLD] FOR query`. `WITHOUT HOLD` adds nothing. */
export interface DeclareCursor extends NodeOf<'declareCursor'> {}

/**
 * `FETCH` or `MOVE` with a direction and a cursor. The spellings of one fetch give one form:
 * `FETCH c`, `NEXT`, `FORWARD` and `FORWARD 1` are `forward` 1, `PRIOR` is `backward` 1,
 * `FIRST` is `absolute` 1 and `LAST` is `absolute` -1. `FROM` and `IN` add nothing.
 */
export interface Fetch extends NodeOf<'fetch'> {}

/** `CLOSE name` or `CLOSE ALL` with a null name. */
export interface CloseCursor extends NodeOf<'closeCursor'> {}

/** `PREPARE name [(types)] AS statement`. */
export interface Prepare extends NodeOf<'prepare'> {}

/** `EXECUTE name [(parameters)]`. */
export interface Execute extends NodeOf<'execute'> {}

/** `CREATE [TEMPORARY | UNLOGGED] TABLE [IF NOT EXISTS] name [(columns)] ... AS EXECUTE name [(parameters)] [WITH [NO] DATA]`. */
export interface CreateTableAsExecute extends NodeOf<'createTableAsExecute'> {}

/** `DEALLOCATE [PREPARE] name` or `DEALLOCATE [PREPARE] ALL` with a null name. */
export interface Deallocate extends NodeOf<'deallocate'> {}

/**
 * `DO [LANGUAGE name] 'body'`, with the bodies and languages in the written order.
 * The grammar accepts any number of each. Postgres rejects a missing body and a repeated body or language only when it runs the statement.
 */
export interface Do extends NodeOf<'do'> {}

/** `CALL procedure(arguments)`. */
export interface Call extends NodeOf<'call'> {}

/** `LISTEN channel`. */
export interface Listen extends NodeOf<'listen'> {}

/** `UNLISTEN channel`, or `UNLISTEN *` with a null channel. */
export interface Unlisten extends NodeOf<'unlisten'> {}

/** `NOTIFY channel [, 'payload']`. */
export interface Notify extends NodeOf<'notify'> {}

/** `LOAD 'file'`. */
export interface Load extends NodeOf<'load'> {}

/** `WAIT FOR LSN 'lsn' [WITH (options)]`. */
export interface WaitForLsn extends NodeOf<'waitForLsn'> {}

/** `DROP type [IF EXISTS] objects [CASCADE | RESTRICT]` for the object types without a statement of their own. */
export interface Drop extends NodeOf<'drop'> {}

/** `COMMENT ON type object IS 'text' | NULL`. */
export interface Comment extends NodeOf<'comment'> {}

/**
 * `ALTER type object RENAME [TO | COLUMN | CONSTRAINT | ATTRIBUTE ...]`. `ALTER ROLE`, `ALTER USER` and `ALTER GROUP` are `role`.
 * `RENAME COLUMN a TO b` and `RENAME a TO b` are one form.
 */
export interface Rename extends NodeOf<'rename'> {}

/** `ALTER type [IF EXISTS] object SET SCHEMA schema`. */
export interface AlterObjectSchema extends NodeOf<'alterObjectSchema'> {}

/** `ALTER type object OWNER TO role`. */
export interface AlterOwner extends NodeOf<'alterOwner'> {}

/** `ALTER type object [NO] DEPENDS ON EXTENSION name`. */
export interface AlterObjectDepends extends NodeOf<'alterObjectDepends'> {}

/** The statements that no other family covers: transactions, settings, maintenance, cursors and other commands. */
export type UtilityStatement = PostgresNodes[KindsOf<'utilityStatement'>];
