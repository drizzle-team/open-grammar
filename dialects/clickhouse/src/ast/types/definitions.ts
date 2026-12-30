export type { ObjectName } from '../../../../../shared/ast/utility.ts';
import type { createMode, dropObjectType, KindsOf, namedObjectType, NodeOf } from '../schema.ts';
import type { ClickhouseNodes } from './nodes.ts';

/**
 * The word before the kind of the object: CREATE, CREATE OR REPLACE, REPLACE, or ATTACH, which adds an object whose data
 * the server has, such as a detached table. REPLACE replaces an object that exists, and CREATE OR REPLACE also creates it.
 */
export type CreateMode = (typeof createMode)[number];

/**
 * `CREATE TABLE name (elements) [storage]`, also without elements when the engine gives the columns, `AS other_table` to
 * copy the structure of a table, `AS table_function(...)`, and `ATTACH TABLE name FROM 'path'`.
 */
export interface CreateTable extends NodeOf<'createTable'> {}

/** `CREATE TABLE name [(elements)] [storage] [EMPTY] AS query`. EMPTY creates the table without the rows of the query. */
export interface CreateTableAs extends NodeOf<'createTableAs'> {}

/** `DEFINER = user` and `SQL SECURITY DEFINER | INVOKER | NONE`. */
export interface SqlSecurity extends NodeOf<'sqlSecurity'> {}

/** `REFRESH EVERY interval [OFFSET interval] | AFTER interval [RANDOMIZE FOR interval] [DEPENDS ON ...] [SETTINGS ...] [APPEND]`. */
export interface RefreshClause extends NodeOf<'refreshClause'> {}

/** `1 HOUR` in a refresh. The unit keeps its spelling, because the refresh reads more words than an interval. */
export interface RefreshInterval extends NodeOf<'refreshInterval'> {}

/**
 * `CREATE [MATERIALIZED | TEMPORARY] VIEW name ... AS query`. A materialized view has a REFRESH, `TO table`, its own
 * columns and storage, and POPULATE or EMPTY. The columns of `(...)` are column definitions, and `columns` holds their names.
 */
export interface CreateView extends NodeOf<'createView'> {}

/** `CREATE DATABASE [IF NOT EXISTS] name [ENGINE = engine(args)] [SETTINGS ...] [COMMENT 'text']`. */
export interface CreateDatabase extends NodeOf<'createDatabase'> {}

/** `CREATE DICTIONARY name (attributes) PRIMARY KEY ... SOURCE(...) LAYOUT(...) LIFETIME(...)`. */
export interface CreateDictionary extends NodeOf<'createDictionary'> {}

/** `name Type [DEFAULT expr] [EXPRESSION expr] [HIERARCHICAL] [BIDIRECTIONAL] [INJECTIVE] [IS_OBJECT_ID]`. */
export interface DictionaryAttribute extends NodeOf<'dictionaryAttribute'> {}

/** `name(key value ...)`, the source and the layout of a dictionary. A missing list differs from an empty one. */
export interface KeyValueFunction extends NodeOf<'keyValueFunction'> {}

/** `key value`, where the value is a literal, a name, a call, a list or pairs in brackets. */
export interface KeyValuePair extends NodeOf<'keyValuePair'> {}

/** `(key value ...)` as a value of a pair. */
export interface KeyValueList extends NodeOf<'keyValueList'> {}

/** `LIFETIME(n)` or `LIFETIME(MIN a MAX b)`, in seconds. */
export interface DictionaryLifetime extends NodeOf<'dictionaryLifetime'> {}

/** `RANGE(MIN a MAX b)`, the columns of the ranges of a range dictionary. */
export interface DictionaryRange extends NodeOf<'dictionaryRange'> {}

/** `CREATE FUNCTION name AS (params) -> body`, a function of SQL. */
export interface CreateSqlFunction extends NodeOf<'createSqlFunction'> {}

/** `CREATE FUNCTION name LANGUAGE WASM ...`, a function of a WebAssembly module. */
export interface CreateWasmFunction extends NodeOf<'createWasmFunction'> {}

/** `CREATE [UNIQUE | HYPOTHETICAL] INDEX [IF NOT EXISTS] name ON table (expr) [TYPE type] [GRANULARITY n]`. */
export interface CreateIndex extends NodeOf<'createIndex'> {}

/** An element of CREATE INDEX: a column or an expression, with its order. */
export interface IndexElement extends NodeOf<'indexElement'> {}

/** `CREATE HYPOTHETICAL PROJECTION name ON table (query) [WITH SETTINGS (...)]`. */
export interface CreateProjection extends NodeOf<'createProjection'> {}

/** `DROP [HYPOTHETICAL] INDEX` and `DROP PROJECTION`, `name ON table`. */
export interface DropIndex extends NodeOf<'dropIndex'> {}

/** The kinds of the objects of DROP, DETACH and TRUNCATE. */
export type DropObjectType = (typeof dropObjectType)[number];

/** `DROP [TEMPORARY] TABLE | VIEW | DICTIONARY | DATABASE [IF EXISTS] [IF EMPTY] names [ON CLUSTER c] [SYNC]` and DROP FUNCTION. */
export interface Drop extends NodeOf<'drop'> {}

/** `DETACH ... [PERMANENTLY]`: the server forgets the object until ATTACH, and keeps its data. */
export interface Detach extends NodeOf<'detach'> {}

/**
 * `TRUNCATE [TEMPORARY] [TABLE] [IF EXISTS] name`, `TRUNCATE DATABASE` and `TRUNCATE ALL TABLES FROM db [[NOT] LIKE 'p']`:
 * the rows go, and the object stays.
 */
export interface Truncate extends NodeOf<'truncate'> {}

/** `[NOT] LIKE 'pattern'` and `[NOT] ILIKE 'pattern'` of the names of tables. */
export interface NamePattern extends NodeOf<'namePattern'> {}

/** `UNDROP TABLE name [UUID 'uuid'] [ON CLUSTER c]`. */
export interface Undrop extends NodeOf<'undrop'> {}

/** `RENAME [TABLE | DICTIONARY | DATABASE] [IF EXISTS] a TO b, ... [ON CLUSTER c]`. RENAME without a kind renames tables. */
export interface Rename extends NodeOf<'renameObjects'> {}

export interface RenamePair extends NodeOf<'renamePair'> {}

/** `EXCHANGE TABLES a AND b` and `EXCHANGE DICTIONARIES a AND b`: the two objects swap their names. */
export interface Exchange extends NodeOf<'exchange'> {}

/** A value of the words of a statement that the grammar takes as words: a name, a literal, a call or a list in brackets. */
export type WordValue = ClickhouseNodes[KindsOf<'wordValue'>];

/** The kinds of the named objects of the server. */
export type NamedObjectType = (typeof namedObjectType)[number];

/** `CREATE NAMED COLLECTION name AS key = value, ...`, `CREATE WORKLOAD`, `CREATE RESOURCE` and `CREATE HANDLER`. */
export interface CreateNamedObject extends NodeOf<'createNamedObject'> {}

/** `ALTER NAMED COLLECTION name SET ... DELETE ...`, `ALTER WORKLOAD`, `ALTER RESOURCE` and `ALTER HANDLER`. */
export interface AlterNamedObject extends NodeOf<'alterNamedObject'> {}

/** `DROP NAMED COLLECTION`, `DROP WORKLOAD`, `DROP RESOURCE` and `DROP HANDLER`, `[IF EXISTS] name [ON CLUSTER c]`. */
export interface DropNamedObject extends NodeOf<'dropNamedObject'> {}

/**
 * A clause of a statement that the grammar takes as words: its keywords in upper case with one space between them, such
 * as `IDENTIFIED WITH` or `SETTINGS`, then its values. A clause of SQL, such as the query of a handler, is its statement.
 */
export interface WordClause extends NodeOf<'wordClause'> {}

/** `key = value` among the values of a clause, as the items of a named collection. */
export interface WordPair extends NodeOf<'wordPair'> {}

export type DefinitionStatement = ClickhouseNodes[KindsOf<'definitionStatement'>];

export type DefinitionNode = ClickhouseNodes[KindsOf<'definitionNode'>];
