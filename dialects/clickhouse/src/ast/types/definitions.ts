import type { SharedCreateIndex, SharedCreateTable, SharedCreateTableAs, SharedCreateView } from '../../../../../shared/ast/tables.ts';
import type { SharedIndexElement } from '../../../../../shared/ast/queries.ts';
import type { ObjectName, SharedDrop } from '../../../../../shared/ast/utility.ts';
import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { Expression, FunctionCall, Lambda, TypeName } from './expressions.ts';
import type { ClickhouseNodes } from './nodes.ts';
import type { ProjectionQuery, Storage, TableElement, TableElements } from './tables.ts';
import type { Setting } from './queries.ts';
import type { Statement } from './statement.ts';

export type { ObjectName };

/**
 * The word before the kind of the object: CREATE, CREATE OR REPLACE, REPLACE, or ATTACH, which adds an object whose data
 * the server has, such as a detached table. REPLACE replaces an object that exists, and CREATE OR REPLACE also creates it.
 */
export type CreateMode = 'create' | 'createOrReplace' | 'replace' | 'attach';

/** The parts of CREATE that every kind of object has. */
interface CreateParts {
	readonly mode: CreateMode;
	readonly uuid: string | null;
	readonly cluster: string | null;
}

/** The parts of CREATE TABLE after the name. */
interface TableParts extends CreateParts {
	readonly isTemporary: boolean;
	readonly storage: Storage | null;
	readonly sqlSecurity: SqlSecurity | null;
	readonly comment: string | null;
}

/**
 * `CREATE TABLE name (elements) [storage]`, also without elements when the engine gives the columns, `AS other_table` to
 * copy the structure of a table, `AS table_function(...)`, and `ATTACH TABLE name FROM 'path'`.
 */
export interface CreateTable extends SharedCreateTable<ClickhouseNodes>, TableElements, TableParts {
	readonly columns: TableElements['columns'];
	readonly constraints: TableElements['constraints'];
	/** The table of `AS other_table`, whose structure the table copies. */
	readonly likeTable: QualifiedName | null;
	/** The table function of `AS f(...)`, which gives the structure and the data. */
	readonly function: FunctionCall | null;
	/** True for `CLONE AS other_table`, which also copies the data. */
	readonly isClone: boolean;
	/** The path of `ATTACH TABLE name FROM 'path'`, the data of the table on the disk. */
	readonly path: string | null;
}

/** `CREATE TABLE name [(elements)] [storage] [EMPTY] AS query`. EMPTY creates the table without the rows of the query. */
export interface CreateTableAs extends SharedCreateTableAs<ClickhouseNodes>, TableElements, TableParts {
	readonly isEmpty: boolean;
}

/** `DEFINER = user` and `SQL SECURITY DEFINER | INVOKER | NONE`. */
export interface SqlSecurity extends NodeBase {
	readonly kind: 'sqlSecurity';
	/** The user, or null for CURRENT_USER, or no DEFINER. */
	readonly definer: string | null;
	readonly isDefinerCurrentUser: boolean;
	readonly security: 'definer' | 'invoker' | 'none' | null;
}

/** `REFRESH EVERY interval [OFFSET interval] | AFTER interval [RANDOMIZE FOR interval] [DEPENDS ON ...] [SETTINGS ...] [APPEND]`. */
export interface RefreshClause extends NodeBase {
	readonly kind: 'refreshClause';
	readonly schedule: 'every' | 'after';
	readonly interval: readonly RefreshInterval[];
	readonly offset: readonly RefreshInterval[];
	readonly randomize: readonly RefreshInterval[];
	readonly dependsOn: readonly QualifiedName[];
	readonly settings: readonly Setting[];
	readonly isAppend: boolean;
	readonly isIncremental: boolean;
}

/** `1 HOUR` in a refresh. The unit keeps its spelling, because the refresh reads more words than an interval. */
export interface RefreshInterval extends NodeBase {
	readonly kind: 'refreshInterval';
	readonly count: number;
	readonly unit: string;
}

/**
 * `CREATE [MATERIALIZED | TEMPORARY] VIEW name ... AS query`. A materialized view has a REFRESH, `TO table`, its own
 * columns and storage, and POPULATE or EMPTY. The columns of `(...)` are column definitions, and `columns` holds their names.
 */
export interface CreateView extends SharedCreateView<ClickhouseNodes>, CreateParts {
	readonly isMaterialized: boolean;
	readonly isTemporary: boolean;
	readonly hasIfNotExists: boolean;
	readonly refresh: RefreshClause | null;
	/** The table of `TO name`, which receives the rows of a materialized view. */
	readonly to: QualifiedName | null;
	/** The UUID of `TO INNER UUID 'uuid'`, the inner table of a materialized view. */
	readonly innerUuid: string | null;
	readonly elements: readonly TableElement[];
	readonly storage: Storage | null;
	/** POPULATE fills the view with the rows of the table at the start, and EMPTY with none. */
	readonly population: 'populate' | 'empty' | null;
	readonly sqlSecurity: SqlSecurity | null;
	readonly comment: string | null;
}

/** `CREATE DATABASE [IF NOT EXISTS] name [ENGINE = engine(args)] [SETTINGS ...] [COMMENT 'text']`. */
export interface CreateDatabase extends NodeBase, CreateParts {
	readonly kind: 'createDatabase';
	readonly name: string;
	readonly hasIfNotExists: boolean;
	readonly engine: import('./tables.ts').Engine | null;
	readonly settings: readonly Setting[];
	readonly comment: string | null;
}

/** `CREATE DICTIONARY name (attributes) PRIMARY KEY ... SOURCE(...) LAYOUT(...) LIFETIME(...)`. */
export interface CreateDictionary extends NodeBase, CreateParts {
	readonly kind: 'createDictionary';
	readonly name: QualifiedName;
	readonly hasIfNotExists: boolean;
	readonly attributes: readonly DictionaryAttribute[];
	readonly primaryKey: readonly Expression[];
	/** The source of the data, such as `CLICKHOUSE(TABLE 't')`, `HTTP(URL '...')` or `MYSQL(...)`. */
	readonly source: KeyValueFunction | null;
	readonly layout: KeyValueFunction | null;
	readonly lifetime: DictionaryLifetime | null;
	readonly range: DictionaryRange | null;
	readonly settings: readonly Setting[];
	readonly comment: string | null;
}

/** `name Type [DEFAULT expr] [EXPRESSION expr] [HIERARCHICAL] [BIDIRECTIONAL] [INJECTIVE] [IS_OBJECT_ID]`. */
export interface DictionaryAttribute extends NodeBase {
	readonly kind: 'dictionaryAttribute';
	readonly name: string;
	readonly type: TypeName;
	readonly default: Expression | null;
	readonly expression: Expression | null;
	readonly isHierarchical: boolean;
	readonly isBidirectional: boolean;
	readonly isInjective: boolean;
	readonly isObjectId: boolean;
}

/** `name(key value ...)`, the source and the layout of a dictionary. A missing list differs from an empty one. */
export interface KeyValueFunction extends NodeBase {
	readonly kind: 'keyValueFunction';
	readonly name: string;
	readonly pairs: readonly KeyValuePair[] | null;
}

/** `key value`, where the value is a literal, a name, a call, a list or pairs in brackets. */
export interface KeyValuePair extends NodeBase {
	readonly kind: 'keyValuePair';
	readonly key: string;
	readonly value: Expression | KeyValueList;
}

/** `(key value ...)` as a value of a pair. */
export interface KeyValueList extends NodeBase {
	readonly kind: 'keyValueList';
	readonly pairs: readonly KeyValuePair[];
}

/** `LIFETIME(n)` or `LIFETIME(MIN a MAX b)`, in seconds. */
export interface DictionaryLifetime extends NodeBase {
	readonly kind: 'dictionaryLifetime';
	readonly min: number | null;
	readonly max: number;
}

/** `RANGE(MIN a MAX b)`, the columns of the ranges of a range dictionary. */
export interface DictionaryRange extends NodeBase {
	readonly kind: 'dictionaryRange';
	readonly min: string;
	readonly max: string;
}

/** `CREATE FUNCTION name AS (params) -> body`, a function of SQL. */
export interface CreateSqlFunction extends NodeBase {
	readonly kind: 'createSqlFunction';
	readonly mode: CreateMode;
	readonly name: string;
	readonly hasIfNotExists: boolean;
	readonly cluster: string | null;
	/** The lambda, or another expression that the server rejects when it runs the statement. */
	readonly body: Lambda | Expression;
}

/** `CREATE FUNCTION name LANGUAGE WASM ...`, a function of a WebAssembly module. */
export interface CreateWasmFunction extends NodeBase {
	readonly kind: 'createWasmFunction';
	readonly mode: CreateMode;
	readonly name: string;
	readonly hasIfNotExists: boolean;
	readonly cluster: string | null;
	readonly module: string | null;
	/** The function of the module, after `::`. */
	readonly sourceFunction: string | null;
	/** The arguments of `ARGUMENTS (name Type, ...)`, each a named element. */
	readonly arguments: readonly import('./expressions.ts').TypeArgument[];
	readonly returns: TypeName | null;
	readonly abi: string | null;
	readonly hash: string | null;
	readonly settings: readonly Setting[];
	readonly isDeterministic: boolean | null;
}

/** `CREATE [UNIQUE | HYPOTHETICAL] INDEX [IF NOT EXISTS] name ON table (expr) [TYPE type] [GRANULARITY n]`. */
export interface CreateIndex extends SharedCreateIndex<ClickhouseNodes> {
	readonly isHypothetical: boolean;
	readonly hasIfNotExists: boolean;
	readonly name: string;
	readonly type: TypeName | null;
	readonly granularity: number | null;
}

/** An element of CREATE INDEX: a column or an expression, with its order. */
export interface IndexElement extends SharedIndexElement<ClickhouseNodes> {}

/** `CREATE HYPOTHETICAL PROJECTION name ON table (query) [WITH SETTINGS (...)]`. */
export interface CreateProjection extends NodeBase {
	readonly kind: 'createProjection';
	readonly hasIfNotExists: boolean;
	readonly name: string;
	readonly table: QualifiedName;
	readonly query: ProjectionQuery;
	readonly settings: readonly Setting[];
}

/** `DROP [HYPOTHETICAL] INDEX` and `DROP PROJECTION`, `name ON table`. */
export interface DropIndex extends NodeBase {
	readonly kind: 'dropIndex';
	readonly objectType: 'index' | 'projection';
	readonly isHypothetical: boolean;
	readonly hasIfExists: boolean;
	readonly name: string;
	readonly table: QualifiedName;
}

/** The kinds of the objects of DROP, DETACH and TRUNCATE. */
export type DropObjectType = 'database' | 'table' | 'view' | 'dictionary' | 'function';

/** `DROP [TEMPORARY] TABLE | VIEW | DICTIONARY | DATABASE [IF EXISTS] [IF EMPTY] names [ON CLUSTER c] [SYNC]` and DROP FUNCTION. */
export interface Drop extends SharedDrop {
	readonly objectType: DropObjectType;
	readonly objects: readonly ObjectName[];
	readonly isTemporary: boolean;
	/** IF EMPTY drops only an empty object. */
	readonly hasIfEmpty: boolean;
	readonly cluster: string | null;
	/** SYNC and NO DELAY wait until the data is gone. */
	readonly isSync: boolean;
}

/** `DETACH ... [PERMANENTLY]`: the server forgets the object until ATTACH, and keeps its data. */
export interface Detach extends NodeBase {
	readonly kind: 'detach';
	readonly objectType: Exclude<DropObjectType, 'function'>;
	readonly objects: readonly ObjectName[];
	readonly isTemporary: boolean;
	readonly hasIfExists: boolean;
	readonly hasIfEmpty: boolean;
	readonly cluster: string | null;
	readonly isPermanent: boolean;
	readonly isSync: boolean;
}

/**
 * `TRUNCATE [TEMPORARY] [TABLE] [IF EXISTS] name`, `TRUNCATE DATABASE` and `TRUNCATE ALL TABLES FROM db [[NOT] LIKE 'p']`:
 * the rows go, and the object stays.
 */
export interface Truncate extends NodeBase {
	readonly kind: 'truncate';
	/** `allTables` for TRUNCATE ALL TABLES, whose name is the database. */
	readonly objectType: 'table' | 'view' | 'dictionary' | 'database' | 'allTables';
	readonly name: QualifiedName;
	readonly isTemporary: boolean;
	readonly hasIfExists: boolean;
	readonly like: NamePattern | null;
	readonly cluster: string | null;
	readonly isSync: boolean;
}

/** `[NOT] LIKE 'pattern'` and `[NOT] ILIKE 'pattern'` of the names of tables. */
export interface NamePattern extends NodeBase {
	readonly kind: 'namePattern';
	readonly pattern: string;
	readonly isNegated: boolean;
	readonly isCaseInsensitive: boolean;
}

/** `UNDROP TABLE name [UUID 'uuid'] [ON CLUSTER c]`. */
export interface Undrop extends NodeBase {
	readonly kind: 'undrop';
	readonly name: QualifiedName;
	readonly uuid: string | null;
	readonly cluster: string | null;
}

/** `RENAME [TABLE | DICTIONARY | DATABASE] [IF EXISTS] a TO b, ... [ON CLUSTER c]`. RENAME without a kind renames tables. */
export interface Rename extends NodeBase {
	readonly kind: 'renameObjects';
	readonly objectType: 'table' | 'dictionary' | 'database';
	readonly hasIfExists: boolean;
	readonly pairs: readonly RenamePair[];
	readonly cluster: string | null;
}

export interface RenamePair extends NodeBase {
	readonly kind: 'renamePair';
	readonly from: QualifiedName;
	readonly to: QualifiedName;
}

/** `EXCHANGE TABLES a AND b` and `EXCHANGE DICTIONARIES a AND b`: the two objects swap their names. */
export interface Exchange extends NodeBase {
	readonly kind: 'exchange';
	readonly objectType: 'table' | 'dictionary';
	readonly left: QualifiedName;
	readonly right: QualifiedName;
	readonly cluster: string | null;
}

/** A value of the words of a statement that the grammar takes as words: a name, a literal, a call or a list in brackets. */
export type WordValue = Expression | TypeName;

/** The kinds of the named objects of the server. */
export type NamedObjectType = 'namedCollection' | 'workload' | 'resource' | 'handler';

/** `CREATE NAMED COLLECTION name AS key = value, ...`, `CREATE WORKLOAD`, `CREATE RESOURCE` and `CREATE HANDLER`. */
export interface CreateNamedObject extends NodeBase {
	readonly kind: 'createNamedObject';
	readonly mode: CreateMode;
	readonly objectType: NamedObjectType;
	readonly name: string;
	readonly hasIfNotExists: boolean;
	readonly cluster: string | null;
	readonly clauses: readonly WordClause[];
}

/** `ALTER NAMED COLLECTION name SET ... DELETE ...`, `ALTER WORKLOAD`, `ALTER RESOURCE` and `ALTER HANDLER`. */
export interface AlterNamedObject extends NodeBase {
	readonly kind: 'alterNamedObject';
	readonly objectType: NamedObjectType;
	readonly name: string;
	readonly hasIfExists: boolean;
	readonly cluster: string | null;
	readonly clauses: readonly WordClause[];
}

/** `DROP NAMED COLLECTION`, `DROP WORKLOAD`, `DROP RESOURCE` and `DROP HANDLER`, `[IF EXISTS] name [ON CLUSTER c]`. */
export interface DropNamedObject extends NodeBase {
	readonly kind: 'dropNamedObject';
	readonly objectType: NamedObjectType;
	readonly name: string;
	readonly hasIfExists: boolean;
	readonly cluster: string | null;
}

/**
 * A clause of a statement that the grammar takes as words: its keywords in upper case with one space between them, such
 * as `IDENTIFIED WITH` or `SETTINGS`, then its values. A clause of SQL, such as the query of a handler, is its statement.
 */
export interface WordClause extends NodeBase {
	readonly kind: 'wordClause';
	readonly name: string;
	readonly values: readonly (WordValue | Setting | WordPair)[];
	readonly statement: Statement | null;
}

/** `key = value` among the values of a clause, as the items of a named collection. */
export interface WordPair extends NodeBase {
	readonly kind: 'wordPair';
	readonly key: string;
	readonly value: WordValue;
}

export type DefinitionStatement =
	| CreateTable
	| CreateTableAs
	| CreateView
	| CreateDatabase
	| CreateDictionary
	| CreateSqlFunction
	| CreateWasmFunction
	| CreateIndex
	| CreateProjection
	| DropIndex
	| Drop
	| Detach
	| Truncate
	| Undrop
	| Rename
	| Exchange
	| CreateNamedObject
	| AlterNamedObject
	| DropNamedObject;

export type DefinitionNode =
	| DefinitionStatement
	| SqlSecurity
	| RefreshClause
	| RefreshInterval
	| DictionaryAttribute
	| KeyValueFunction
	| KeyValuePair
	| KeyValueList
	| DictionaryLifetime
	| DictionaryRange
	| ObjectName
	| IndexElement
	| NamePattern
	| RenamePair
	| WordClause
	| WordPair;
