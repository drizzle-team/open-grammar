import type { KindsOf, NodeOf, grantObjectType } from '../schema.ts';
import type { PostgresNodes } from './nodes.ts';

/**
 * A role in GRANT, OWNER TO, policies and the role statements (`RoleSpec`).
 * `public` is the pseudo role PUBLIC, also when it is quoted. `USER` in a user mapping is `currentUser`.
 */
export interface RoleSpecification extends NodeOf<'roleSpecification'> {}

/**
 * A privilege of GRANT and REVOKE, or a granted role of a role grant, with its optional column list.
 * The name is in lower case, and `ALTER SYSTEM` is `alter system`. `ALL` and `ALL PRIVILEGES` have the name null.
 */
export interface Privilege extends NodeOf<'privilege'> {}

/** The object types of `GRANT ... ON type names`. A target without a type is `table`. */
export type GrantObjectType = (typeof grantObjectType)[number];

/**
 * Named objects as a grant target. Tables, sequences, domains and types can have a schema.
 * A parameter name such as `a.b` has one entry per part.
 */
export interface GrantObjects extends NodeOf<'grantObjects'> {}

/** `FUNCTION`, `PROCEDURE` or `ROUTINE` signatures as a grant target. */
export interface GrantRoutines extends NodeOf<'grantRoutines'> {}

/** `LARGE OBJECT id, ...` as a grant target. */
export interface GrantLargeObjects extends NodeOf<'grantLargeObjects'> {}

/** `ALL TABLES IN SCHEMA s, ...` and the other `ALL ... IN SCHEMA` targets. */
export interface GrantAllInSchemas extends NodeOf<'grantAllInSchemas'> {}

/** The object type of `ALTER DEFAULT PRIVILEGES ... ON TABLES`. `ROUTINES` is `function`, as in Postgres. */
export interface DefaultPrivilegesTarget extends NodeOf<'defaultPrivilegesTarget'> {}

/** The target of GRANT and REVOKE. `DefaultPrivilegesTarget` occurs only in ALTER DEFAULT PRIVILEGES. */
export type GrantTarget = PostgresNodes[KindsOf<'grantTarget'>];

/** `GRANT privileges ON target TO grantees`. `GROUP` before a grantee adds nothing. */
export interface Grant extends NodeOf<'grant'> {}

/** `REVOKE [GRANT OPTION FOR] privileges ON target FROM grantees`. */
export interface Revoke extends NodeOf<'revoke'> {}

/** An option of a role grant: `ADMIN OPTION`, `INHERIT TRUE`, `SET FALSE`. `OPTION` is `TRUE`. */
export interface RoleGrantOption extends NodeOf<'roleGrantOption'> {}

/**
 * `GRANT roles TO grantees [WITH options] [GRANTED BY role]`. The granted roles are privileges without the name null,
 * because the grammar reads them as privileges: `GRANT a(b) TO c` is valid syntax, and Postgres rejects the columns later.
 */
export interface GrantRole extends NodeOf<'grantRole'> {}

/** `REVOKE [option OPTION FOR] roles FROM grantees`. `ADMIN OPTION FOR` gives the option `admin` with `isEnabled: false`. */
export interface RevokeRole extends NodeOf<'revokeRole'> {}

/** `ALTER DEFAULT PRIVILEGES [IN SCHEMA ...] [FOR ROLE ...] GRANT | REVOKE ...`. The action has a `DefaultPrivilegesTarget`. */
export interface AlterDefaultPrivileges extends NodeOf<'alterDefaultPrivileges'> {}

/**
 * `CREATE ROLE`, `CREATE USER` and `CREATE GROUP`. `WITH` adds nothing.
 * `CREATE USER` without `NOLOGIN` has `canLogin: true`, so it is `CREATE ROLE ... LOGIN`.
 */
export interface CreateRole extends NodeOf<'createRole'> {}

/**
 * `ALTER ROLE`, `ALTER USER` and `ALTER GROUP ... ADD | DROP USER`. `ALTER GROUP g ADD USER u` is `ALTER ROLE g USER u`.
 * `memberAction` is `remove` only for `ALTER GROUP ... DROP USER`, and it applies to `members`.
 */
export interface AlterRole extends NodeOf<'alterRole'> {}

/** `ALTER ROLE | USER role | ALL [IN DATABASE db] SET ... | RESET ...`. `ALL` gives the role null. */
export interface AlterRoleSetting extends NodeOf<'alterRoleSetting'> {}

/** `DROP ROLE`, `DROP USER` and `DROP GROUP`. */
export interface DropRole extends NodeOf<'dropRole'> {}

/** `DROP OWNED BY roles`. */
export interface DropOwned extends NodeOf<'dropOwned'> {}

/** `REASSIGN OWNED BY roles TO role`. */
export interface ReassignOwned extends NodeOf<'reassignOwned'> {}

/** A statement inside CREATE SCHEMA. */
export type SchemaElement = PostgresNodes[KindsOf<'schemaElement'>];

/** `CREATE SCHEMA [IF NOT EXISTS] [name] [AUTHORIZATION role] elements`. Without a name, Postgres uses the role name. */
export interface CreateSchema extends NodeOf<'createSchema'> {}

/** `CREATE POLICY`. Without `AS`, `FOR` and `TO`, it is `AS PERMISSIVE FOR ALL TO PUBLIC`, with an implied PUBLIC. */
export interface CreatePolicy extends NodeOf<'createPolicy'> {}

/** `ALTER POLICY name ON table [TO roles] [USING (...)] [WITH CHECK (...)]`. A missing `TO` gives no roles: the roles stay. */
export interface AlterPolicy extends NodeOf<'alterPolicy'> {}

/**
 * An option of CREATE DATABASE and ALTER DATABASE. The name is in lower case, and `CONNECTION LIMIT` is `connection_limit`.
 * A word value is a string, as in Postgres: `x = true`, `x = 'true'` and `x true` are the same. `DEFAULT` gives the value null.
 */
export interface DatabaseOption extends NodeOf<'databaseOption'> {}

/** `CREATE DATABASE name [WITH] options`. */
export interface CreateDatabase extends NodeOf<'createDatabase'> {}

/** `ALTER DATABASE name [WITH] options`. `SET TABLESPACE t` is the option `TABLESPACE t`. */
export interface AlterDatabase extends NodeOf<'alterDatabase'> {}

/** `ALTER DATABASE name REFRESH COLLATION VERSION`. */
export interface AlterDatabaseRefreshCollation extends NodeOf<'alterDatabaseRefreshCollation'> {}

/** `ALTER DATABASE name SET ... | RESET ...`. */
export interface AlterDatabaseSetting extends NodeOf<'alterDatabaseSetting'> {}

/** `DROP DATABASE [IF EXISTS] name [[WITH] (FORCE)]`. */
export interface DropDatabase extends NodeOf<'dropDatabase'> {}

/** `CREATE TABLESPACE name [OWNER role] LOCATION 'dir' [WITH (options)]`. */
export interface CreateTablespace extends NodeOf<'createTablespace'> {}

/** `ALTER TABLESPACE name SET | RESET (options)`. */
export interface AlterTablespace extends NodeOf<'alterTablespace'> {}

/** `DROP TABLESPACE [IF EXISTS] name`. */
export interface DropTablespace extends NodeOf<'dropTablespace'> {}

/** `HANDLER f`, `VALIDATOR f` or `CONNECTION f` of a foreign data wrapper. `NO HANDLER` gives the function null. */
export interface ForeignDataWrapperFunction extends NodeOf<'foreignDataWrapperFunction'> {}

/** `CREATE FOREIGN DATA WRAPPER name [functions] [OPTIONS (...)]`. */
export interface CreateForeignDataWrapper extends NodeOf<'createForeignDataWrapper'> {}

/** `ALTER FOREIGN DATA WRAPPER name [functions] [OPTIONS (...)]`. */
export interface AlterForeignDataWrapper extends NodeOf<'alterForeignDataWrapper'> {}

/** `CREATE SERVER [IF NOT EXISTS] name [TYPE 'x'] [VERSION 'v'] FOREIGN DATA WRAPPER w [OPTIONS (...)]`. `VERSION NULL` is no version. */
export interface CreateForeignServer extends NodeOf<'createForeignServer'> {}

/** `ALTER SERVER name [VERSION 'v' | VERSION NULL] [OPTIONS (...)]`. `VERSION NULL` gives `hasVersion: true` and the version null. */
export interface AlterForeignServer extends NodeOf<'alterForeignServer'> {}

/**
 * `CREATE FOREIGN TABLE [IF NOT EXISTS] name (elements) [INHERITS (...)] SERVER s [OPTIONS (...)]`, or the form
 * `PARTITION OF parent [(elements)] FOR VALUES ...`, where `partitionOf` and `partitionBound` are set.
 */
export interface CreateForeignTable extends NodeOf<'createForeignTable'> {}

/** `IMPORT FOREIGN SCHEMA remote [LIMIT TO | EXCEPT (tables)] FROM SERVER s INTO local [OPTIONS (...)]`. */
export interface ImportForeignSchema extends NodeOf<'importForeignSchema'> {}

/** `CREATE USER MAPPING [IF NOT EXISTS] FOR user SERVER s [OPTIONS (...)]`. `FOR USER` is `FOR CURRENT_USER`. */
export interface CreateUserMapping extends NodeOf<'createUserMapping'> {}

/** `ALTER USER MAPPING FOR user SERVER s OPTIONS (...)`. */
export interface AlterUserMapping extends NodeOf<'alterUserMapping'> {}

/** `DROP USER MAPPING [IF EXISTS] FOR user SERVER s`. */
export interface DropUserMapping extends NodeOf<'dropUserMapping'> {}

/** A table of a publication, also in `EXCEPT (TABLE ...)`. `t *` is `t`. */
export interface PublicationTable extends NodeOf<'publicationTable'> {}

/** `TABLES IN SCHEMA name`. `CURRENT_SCHEMA` gives the name null. */
export interface PublicationSchema extends NodeOf<'publicationSchema'> {}

/** `ALL TABLES [EXCEPT (TABLE t, ...)]`. */
export interface PublicationAllTables extends NodeOf<'publicationAllTables'> {}

/** `ALL SEQUENCES`. */
export interface PublicationAllSequences extends NodeOf<'publicationAllSequences'> {}

/**
 * An object of a publication. An entry without `TABLE` or `TABLES IN SCHEMA` has the kind of the entry before it,
 * so `TABLE a, b` gives two tables and `TABLES IN SCHEMA s, t` gives two schemas.
 */
export type PublicationObject = PostgresNodes[KindsOf<'publicationObject'>];

/** `CREATE PUBLICATION name [FOR objects] [WITH (options)]`. */
export interface CreatePublication extends NodeOf<'createPublication'> {}

/** `ALTER PUBLICATION name SET (options)`, or `ADD`, `SET` or `DROP` with objects. */
export interface AlterPublication extends NodeOf<'alterPublication'> {}

/** `CREATE SUBSCRIPTION name CONNECTION 'x' | SERVER s PUBLICATION names [WITH (options)]`. */
export interface CreateSubscription extends NodeOf<'createSubscription'> {}

/** The forms of ALTER SUBSCRIPTION. The fields that a form does not have are null or empty. */
export interface AlterSubscription extends NodeOf<'alterSubscription'> {}

/** `DROP SUBSCRIPTION [IF EXISTS] name`. */
export interface DropSubscription extends NodeOf<'dropSubscription'> {}

/** The object of SECURITY LABEL, with the same nodes as the object of COMMENT. */
export type SecurityLabelObject = PostgresNodes[KindsOf<'securityLabelObject'>];

/** `SECURITY LABEL [FOR provider] ON type object IS 'label' | NULL`. `IS NULL` gives the label null. */
export interface SecurityLabel extends NodeOf<'securityLabel'> {}

/** The statements of roles, privileges, policies, databases, tablespaces, schemas, replication and foreign data. */
export type AccessStatement = PostgresNodes[KindsOf<'accessStatement'>];
