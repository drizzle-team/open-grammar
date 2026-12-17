import type { Expression, IntegerLiteral, NumericLiteral, StringLiteral, TypeName } from './expressions.ts';
import type { NodeBase, QualifiedName } from './node.ts';
import type { DefinitionElement } from './options.ts';
import type { Relation } from './queries.ts';
import type { AggregateSignature, CreateTrigger, FunctionSignature } from './routines.ts';
import type { CreateIndex, CreateSequence, CreateTable, CreateView, GenericOptionChange, PartitionBound, TableElement } from './tables.ts';
import type { LargeObjectReference, ObjectName, ObjectType, SettingChange, SettingReset } from './utility.ts';

/**
 * A role in GRANT, OWNER TO, policies and the role statements (`RoleSpec`).
 * `public` is the pseudo role PUBLIC, also when it is quoted. `USER` in a user mapping is `currentUser`.
 */
export interface RoleSpecification extends NodeBase {
	readonly kind: 'roleSpecification';
	readonly roleType: 'name' | 'public' | 'currentRole' | 'currentUser' | 'sessionUser';
	/** The role name for `name`, otherwise null. */
	readonly name: string | null;
}

/**
 * A privilege of GRANT and REVOKE, or a granted role of a role grant, with its optional column list.
 * The name is in lower case, and `ALTER SYSTEM` is `alter system`. `ALL` and `ALL PRIVILEGES` have the name null.
 */
export interface Privilege extends NodeBase {
	readonly kind: 'privilege';
	readonly name: string | null;
	readonly columns: readonly string[];
}

/** The object types of `GRANT ... ON type names`. A target without a type is `table`. */
export type GrantObjectType =
	| 'table'
	| 'sequence'
	| 'foreignDataWrapper'
	| 'foreignServer'
	| 'database'
	| 'domain'
	| 'language'
	| 'parameter'
	| 'schema'
	| 'tablespace'
	| 'type';

/**
 * Named objects as a grant target. Tables, sequences, domains and types can have a schema.
 * A parameter name such as `a.b` has one entry per part.
 */
export interface GrantObjects extends NodeBase {
	readonly kind: 'grantObjects';
	readonly objectType: GrantObjectType;
	readonly names: readonly QualifiedName[];
}

/** `FUNCTION`, `PROCEDURE` or `ROUTINE` signatures as a grant target. */
export interface GrantRoutines extends NodeBase {
	readonly kind: 'grantRoutines';
	readonly routineType: 'function' | 'procedure' | 'routine';
	readonly routines: readonly FunctionSignature[];
}

/** `LARGE OBJECT id, ...` as a grant target. */
export interface GrantLargeObjects extends NodeBase {
	readonly kind: 'grantLargeObjects';
	readonly ids: readonly (IntegerLiteral | NumericLiteral)[];
}

/** `ALL TABLES IN SCHEMA s, ...` and the other `ALL ... IN SCHEMA` targets. */
export interface GrantAllInSchemas extends NodeBase {
	readonly kind: 'grantAllInSchemas';
	readonly objectType: 'table' | 'sequence' | 'function' | 'procedure' | 'routine';
	readonly schemas: readonly string[];
}

/** The object type of `ALTER DEFAULT PRIVILEGES ... ON TABLES`. `ROUTINES` is `function`, as in Postgres. */
export interface DefaultPrivilegesTarget extends NodeBase {
	readonly kind: 'defaultPrivilegesTarget';
	readonly objectType: 'table' | 'function' | 'sequence' | 'type' | 'schema' | 'largeObject';
}

/** The target of GRANT and REVOKE. `DefaultPrivilegesTarget` occurs only in ALTER DEFAULT PRIVILEGES. */
export type GrantTarget = GrantObjects | GrantRoutines | GrantLargeObjects | GrantAllInSchemas | DefaultPrivilegesTarget;

/** `GRANT privileges ON target TO grantees`. `GROUP` before a grantee adds nothing. */
export interface Grant extends NodeBase {
	readonly kind: 'grant';
	/** `ALL` and `ALL PRIVILEGES` give one privilege with the name null. */
	readonly privileges: readonly Privilege[];
	readonly target: GrantTarget;
	readonly grantees: readonly RoleSpecification[];
	/** True for `WITH GRANT OPTION`. */
	readonly hasGrantOption: boolean;
	readonly grantedBy: RoleSpecification | null;
}

/** `REVOKE [GRANT OPTION FOR] privileges ON target FROM grantees`. */
export interface Revoke extends NodeBase {
	readonly kind: 'revoke';
	/** True for `REVOKE GRANT OPTION FOR`: only the grant option is revoked. */
	readonly isGrantOptionFor: boolean;
	readonly privileges: readonly Privilege[];
	readonly target: GrantTarget;
	readonly grantees: readonly RoleSpecification[];
	readonly grantedBy: RoleSpecification | null;
	readonly behavior: 'cascade' | 'restrict';
}

/** An option of a role grant: `ADMIN OPTION`, `INHERIT TRUE`, `SET FALSE`. `OPTION` is `TRUE`. */
export interface RoleGrantOption extends NodeBase {
	readonly kind: 'roleGrantOption';
	readonly name: string;
	readonly isEnabled: boolean;
}

/**
 * `GRANT roles TO grantees [WITH options] [GRANTED BY role]`. The granted roles are privileges without the name null,
 * because the grammar reads them as privileges: `GRANT a(b) TO c` is valid syntax, and Postgres rejects the columns later.
 */
export interface GrantRole extends NodeBase {
	readonly kind: 'grantRole';
	readonly roles: readonly Privilege[];
	readonly grantees: readonly RoleSpecification[];
	readonly options: readonly RoleGrantOption[];
	readonly grantedBy: RoleSpecification | null;
}

/** `REVOKE [option OPTION FOR] roles FROM grantees`. `ADMIN OPTION FOR` gives the option `admin` with `isEnabled: false`. */
export interface RevokeRole extends NodeBase {
	readonly kind: 'revokeRole';
	readonly roles: readonly Privilege[];
	readonly grantees: readonly RoleSpecification[];
	readonly options: readonly RoleGrantOption[];
	readonly grantedBy: RoleSpecification | null;
	readonly behavior: 'cascade' | 'restrict';
}

/** `IN SCHEMA schemas` of ALTER DEFAULT PRIVILEGES. */
export interface DefaultPrivilegesSchemas extends NodeBase {
	readonly kind: 'defaultPrivilegesSchemas';
	readonly schemas: readonly string[];
}

/** `FOR ROLE roles` of ALTER DEFAULT PRIVILEGES. `FOR USER` is `FOR ROLE`. */
export interface DefaultPrivilegesRoles extends NodeBase {
	readonly kind: 'defaultPrivilegesRoles';
	readonly roles: readonly RoleSpecification[];
}

/** `ALTER DEFAULT PRIVILEGES [IN SCHEMA ...] [FOR ROLE ...] GRANT | REVOKE ...`. The action has a `DefaultPrivilegesTarget`. */
export interface AlterDefaultPrivileges extends NodeBase {
	readonly kind: 'alterDefaultPrivileges';
	readonly options: readonly (DefaultPrivilegesSchemas | DefaultPrivilegesRoles)[];
	readonly action: Grant | Revoke;
}

/**
 * A yes/no role option. The lower case options give these flags: `superuser`, `createrole` → `createRole`,
 * `replication`, `createdb` → `createDatabase`, `login`, `bypassrls` → `bypassRowLevelSecurity`, `inherit`.
 * The `no` forms, such as `NOLOGIN`, give `isEnabled: false`.
 */
export interface RoleFlag extends NodeBase {
	readonly kind: 'roleFlag';
	readonly flag: 'superuser' | 'createRole' | 'replication' | 'createDatabase' | 'login' | 'bypassRowLevelSecurity' | 'inherit';
	readonly isEnabled: boolean;
}

/** `[ENCRYPTED] PASSWORD 'x'` or `PASSWORD NULL`, which gives the password null. */
export interface RolePassword extends NodeBase {
	readonly kind: 'rolePassword';
	readonly password: string | null;
}

/** `CONNECTION LIMIT n`. */
export interface RoleConnectionLimit extends NodeBase {
	readonly kind: 'roleConnectionLimit';
	readonly limit: number;
}

/** `VALID UNTIL 'timestamp'`. */
export interface RoleValidUntil extends NodeBase {
	readonly kind: 'roleValidUntil';
	readonly timestamp: string;
}

/**
 * A role list option. `ROLE` and `USER` give `members`, `ADMIN` gives `adminMembers`,
 * and `IN ROLE` and `IN GROUP` give `memberOf`.
 */
export interface RoleMembership extends NodeBase {
	readonly kind: 'roleMembership';
	readonly relation: 'members' | 'adminMembers' | 'memberOf';
	readonly roles: readonly RoleSpecification[];
}

/** `SYSID n`. Postgres ignores it. */
export interface RoleSystemId extends NodeBase {
	readonly kind: 'roleSystemId';
	readonly id: number;
}

/** An option of CREATE ROLE and ALTER ROLE, in the written order. Repeated options stay, and Postgres rejects them later. */
export type RoleOption = RoleFlag | RolePassword | RoleConnectionLimit | RoleValidUntil | RoleMembership | RoleSystemId;

/**
 * `CREATE ROLE`, `CREATE USER` and `CREATE GROUP`. `WITH` adds nothing.
 * `CREATE USER` has an implied `LOGIN` flag when no login flag is written, so it is `CREATE ROLE ... LOGIN`.
 */
export interface CreateRole extends NodeBase {
	readonly kind: 'createRole';
	readonly name: string;
	readonly options: readonly RoleOption[];
}

/**
 * `ALTER ROLE`, `ALTER USER` and `ALTER GROUP ... ADD | DROP USER`. `ALTER GROUP g ADD USER u` is `ALTER ROLE g USER u`.
 * `memberAction` is `remove` only for `ALTER GROUP ... DROP USER`, and it applies to the `members` option.
 */
export interface AlterRole extends NodeBase {
	readonly kind: 'alterRole';
	readonly role: RoleSpecification;
	readonly memberAction: 'add' | 'remove';
	readonly options: readonly RoleOption[];
}

/** `ALTER ROLE | USER role | ALL [IN DATABASE db] SET ... | RESET ...`. `ALL` gives the role null. */
export interface AlterRoleSetting extends NodeBase {
	readonly kind: 'alterRoleSetting';
	readonly role: RoleSpecification | null;
	readonly database: string | null;
	readonly setting: SettingChange | SettingReset;
}

/** `DROP ROLE`, `DROP USER` and `DROP GROUP`. */
export interface DropRole extends NodeBase {
	readonly kind: 'dropRole';
	readonly hasIfExists: boolean;
	readonly roles: readonly RoleSpecification[];
}

/** `DROP OWNED BY roles`. */
export interface DropOwned extends NodeBase {
	readonly kind: 'dropOwned';
	readonly roles: readonly RoleSpecification[];
	readonly behavior: 'cascade' | 'restrict';
}

/** `REASSIGN OWNED BY roles TO role`. */
export interface ReassignOwned extends NodeBase {
	readonly kind: 'reassignOwned';
	readonly roles: readonly RoleSpecification[];
	readonly newRole: RoleSpecification;
}

/** A statement inside CREATE SCHEMA. */
export type SchemaElement = CreateTable | CreateIndex | CreateSequence | CreateTrigger | Grant | CreateView;

/** `CREATE SCHEMA [IF NOT EXISTS] [name] [AUTHORIZATION role] elements`. Without a name, Postgres uses the role name. */
export interface CreateSchema extends NodeBase {
	readonly kind: 'createSchema';
	readonly name: string | null;
	readonly authorization: RoleSpecification | null;
	readonly hasIfNotExists: boolean;
	readonly elements: readonly SchemaElement[];
}

/** `CREATE POLICY`. Without `AS`, `FOR` and `TO`, it is `AS PERMISSIVE FOR ALL TO PUBLIC`, with an implied PUBLIC. */
export interface CreatePolicy extends NodeBase {
	readonly kind: 'createPolicy';
	readonly name: string;
	readonly table: QualifiedName;
	readonly isPermissive: boolean;
	readonly command: 'all' | 'select' | 'insert' | 'update' | 'delete';
	readonly roles: readonly RoleSpecification[];
	readonly using: Expression | null;
	readonly withCheck: Expression | null;
}

/** `ALTER POLICY name ON table [TO roles] [USING (...)] [WITH CHECK (...)]`. A missing `TO` gives no roles: the roles stay. */
export interface AlterPolicy extends NodeBase {
	readonly kind: 'alterPolicy';
	readonly name: string;
	readonly table: QualifiedName;
	readonly roles: readonly RoleSpecification[];
	readonly using: Expression | null;
	readonly withCheck: Expression | null;
}

/**
 * An option of CREATE DATABASE and ALTER DATABASE. The name is in lower case, and `CONNECTION LIMIT` is `connection_limit`.
 * A word value is a string, as in Postgres: `x = true`, `x = 'true'` and `x true` are the same. `DEFAULT` gives the value null.
 */
export interface DatabaseOption extends NodeBase {
	readonly kind: 'databaseOption';
	readonly name: string;
	readonly value: IntegerLiteral | NumericLiteral | StringLiteral | null;
}

/** `CREATE DATABASE name [WITH] options`. */
export interface CreateDatabase extends NodeBase {
	readonly kind: 'createDatabase';
	readonly name: string;
	readonly options: readonly DatabaseOption[];
}

/** `ALTER DATABASE name [WITH] options`. `SET TABLESPACE t` is the option `TABLESPACE t`. */
export interface AlterDatabase extends NodeBase {
	readonly kind: 'alterDatabase';
	readonly name: string;
	readonly options: readonly DatabaseOption[];
}

/** `ALTER DATABASE name REFRESH COLLATION VERSION`. */
export interface AlterDatabaseRefreshCollation extends NodeBase {
	readonly kind: 'alterDatabaseRefreshCollation';
	readonly name: string;
}

/** `ALTER DATABASE name SET ... | RESET ...`. */
export interface AlterDatabaseSetting extends NodeBase {
	readonly kind: 'alterDatabaseSetting';
	readonly name: string;
	readonly setting: SettingChange | SettingReset;
}

/** `DROP DATABASE [IF EXISTS] name [[WITH] (FORCE)]`. */
export interface DropDatabase extends NodeBase {
	readonly kind: 'dropDatabase';
	readonly name: string;
	readonly hasIfExists: boolean;
	readonly isForced: boolean;
}

/** `CREATE TABLESPACE name [OWNER role] LOCATION 'dir' [WITH (options)]`. */
export interface CreateTablespace extends NodeBase {
	readonly kind: 'createTablespace';
	readonly name: string;
	readonly owner: RoleSpecification | null;
	readonly location: string;
	readonly options: readonly DefinitionElement[];
}

/** `ALTER TABLESPACE name SET | RESET (options)`. */
export interface AlterTablespace extends NodeBase {
	readonly kind: 'alterTablespace';
	readonly name: string;
	readonly action: 'set' | 'reset';
	readonly options: readonly DefinitionElement[];
}

/** `DROP TABLESPACE [IF EXISTS] name`. */
export interface DropTablespace extends NodeBase {
	readonly kind: 'dropTablespace';
	readonly name: string;
	readonly hasIfExists: boolean;
}

/** `HANDLER f`, `VALIDATOR f` or `CONNECTION f` of a foreign data wrapper. `NO HANDLER` gives the function null. */
export interface ForeignDataWrapperFunction extends NodeBase {
	readonly kind: 'foreignDataWrapperFunction';
	readonly role: 'handler' | 'validator' | 'connection';
	readonly function: QualifiedName | null;
}

/** `CREATE FOREIGN DATA WRAPPER name [functions] [OPTIONS (...)]`. */
export interface CreateForeignDataWrapper extends NodeBase {
	readonly kind: 'createForeignDataWrapper';
	readonly name: string;
	readonly functions: readonly ForeignDataWrapperFunction[];
	readonly options: readonly DefinitionElement[];
}

/** `ALTER FOREIGN DATA WRAPPER name [functions] [OPTIONS (...)]`. */
export interface AlterForeignDataWrapper extends NodeBase {
	readonly kind: 'alterForeignDataWrapper';
	readonly name: string;
	readonly functions: readonly ForeignDataWrapperFunction[];
	readonly options: readonly GenericOptionChange[];
}

/** `CREATE SERVER [IF NOT EXISTS] name [TYPE 'x'] [VERSION 'v'] FOREIGN DATA WRAPPER w [OPTIONS (...)]`. `VERSION NULL` is no version. */
export interface CreateForeignServer extends NodeBase {
	readonly kind: 'createForeignServer';
	readonly name: string;
	readonly hasIfNotExists: boolean;
	readonly serverType: string | null;
	readonly version: string | null;
	readonly wrapper: string;
	readonly options: readonly DefinitionElement[];
}

/** `ALTER SERVER name [VERSION 'v' | VERSION NULL] [OPTIONS (...)]`. `VERSION NULL` gives `hasVersion: true` and the version null. */
export interface AlterForeignServer extends NodeBase {
	readonly kind: 'alterForeignServer';
	readonly name: string;
	readonly hasVersion: boolean;
	readonly version: string | null;
	readonly options: readonly GenericOptionChange[];
}

/**
 * `CREATE FOREIGN TABLE [IF NOT EXISTS] name (elements) [INHERITS (...)] SERVER s [OPTIONS (...)]`, or the form
 * `PARTITION OF parent [(elements)] FOR VALUES ...`, where `partitionOf` and `partitionBound` are set.
 */
export interface CreateForeignTable extends NodeBase {
	readonly kind: 'createForeignTable';
	readonly name: QualifiedName;
	readonly hasIfNotExists: boolean;
	readonly elements: readonly TableElement[];
	readonly inherits: readonly QualifiedName[];
	readonly partitionOf: QualifiedName | null;
	readonly partitionBound: PartitionBound | null;
	readonly server: string;
	readonly options: readonly DefinitionElement[];
}

/** `IMPORT FOREIGN SCHEMA remote [LIMIT TO | EXCEPT (tables)] FROM SERVER s INTO local [OPTIONS (...)]`. */
export interface ImportForeignSchema extends NodeBase {
	readonly kind: 'importForeignSchema';
	readonly remoteSchema: string;
	/** `all` when there is no `LIMIT TO` or `EXCEPT`. */
	readonly qualification: 'all' | 'limitTo' | 'except';
	readonly tables: readonly Relation[];
	readonly server: string;
	readonly localSchema: string;
	readonly options: readonly DefinitionElement[];
}

/** `CREATE USER MAPPING [IF NOT EXISTS] FOR user SERVER s [OPTIONS (...)]`. `FOR USER` is `FOR CURRENT_USER`. */
export interface CreateUserMapping extends NodeBase {
	readonly kind: 'createUserMapping';
	readonly user: RoleSpecification;
	readonly server: string;
	readonly hasIfNotExists: boolean;
	readonly options: readonly DefinitionElement[];
}

/** `ALTER USER MAPPING FOR user SERVER s OPTIONS (...)`. */
export interface AlterUserMapping extends NodeBase {
	readonly kind: 'alterUserMapping';
	readonly user: RoleSpecification;
	readonly server: string;
	readonly options: readonly GenericOptionChange[];
}

/** `DROP USER MAPPING [IF EXISTS] FOR user SERVER s`. */
export interface DropUserMapping extends NodeBase {
	readonly kind: 'dropUserMapping';
	readonly user: RoleSpecification;
	readonly server: string;
	readonly hasIfExists: boolean;
}

/** A table of a publication, also in `EXCEPT (TABLE ...)`. `t *` is `t`. */
export interface PublicationTable extends NodeBase {
	readonly kind: 'publicationTable';
	readonly name: QualifiedName;
	readonly isOnly: boolean;
	readonly columns: readonly string[];
	readonly where: Expression | null;
}

/** `TABLES IN SCHEMA name`. `CURRENT_SCHEMA` gives the name null. */
export interface PublicationSchema extends NodeBase {
	readonly kind: 'publicationSchema';
	readonly name: string | null;
}

/** `ALL TABLES [EXCEPT (TABLE t, ...)]`. */
export interface PublicationAllTables extends NodeBase {
	readonly kind: 'publicationAllTables';
	readonly exceptTables: readonly PublicationTable[];
}

/** `ALL SEQUENCES`. */
export interface PublicationAllSequences extends NodeBase {
	readonly kind: 'publicationAllSequences';
}

/**
 * An object of a publication. An entry without `TABLE` or `TABLES IN SCHEMA` has the kind of the entry before it,
 * so `TABLE a, b` gives two tables and `TABLES IN SCHEMA s, t` gives two schemas.
 */
export type PublicationObject = PublicationTable | PublicationSchema | PublicationAllTables | PublicationAllSequences;

/** `CREATE PUBLICATION name [FOR objects] [WITH (options)]`. */
export interface CreatePublication extends NodeBase {
	readonly kind: 'createPublication';
	readonly name: string;
	readonly objects: readonly PublicationObject[];
	readonly options: readonly DefinitionElement[];
}

/** `ALTER PUBLICATION name SET (options)`, or `ADD`, `SET` or `DROP` with objects. */
export interface AlterPublication extends NodeBase {
	readonly kind: 'alterPublication';
	readonly name: string;
	readonly action: 'setOptions' | 'add' | 'set' | 'drop';
	readonly objects: readonly PublicationObject[];
	readonly options: readonly DefinitionElement[];
}

/** `CREATE SUBSCRIPTION name CONNECTION 'x' | SERVER s PUBLICATION names [WITH (options)]`. */
export interface CreateSubscription extends NodeBase {
	readonly kind: 'createSubscription';
	readonly name: string;
	readonly connection: string | null;
	readonly server: string | null;
	readonly publications: readonly string[];
	readonly options: readonly DefinitionElement[];
}

/** The forms of ALTER SUBSCRIPTION. The fields that a form does not have are null or empty. */
export interface AlterSubscription extends NodeBase {
	readonly kind: 'alterSubscription';
	readonly name: string;
	readonly action:
		| 'setOptions'
		| 'connection'
		| 'server'
		| 'refreshPublication'
		| 'refreshSequences'
		| 'addPublication'
		| 'dropPublication'
		| 'setPublication'
		| 'enable'
		| 'disable'
		| 'skip';
	readonly connection: string | null;
	readonly server: string | null;
	readonly publications: readonly string[];
	readonly options: readonly DefinitionElement[];
}

/** `DROP SUBSCRIPTION [IF EXISTS] name`. */
export interface DropSubscription extends NodeBase {
	readonly kind: 'dropSubscription';
	readonly name: string;
	readonly hasIfExists: boolean;
	readonly behavior: 'cascade' | 'restrict';
}

/** The object of SECURITY LABEL, with the same nodes as the object of COMMENT. */
export type SecurityLabelObject = ObjectName | TypeName | AggregateSignature | FunctionSignature | LargeObjectReference;

/** `SECURITY LABEL [FOR provider] ON type object IS 'label' | NULL`. `IS NULL` gives the label null. */
export interface SecurityLabel extends NodeBase {
	readonly kind: 'securityLabel';
	readonly provider: string | null;
	readonly objectType: ObjectType;
	readonly object: SecurityLabelObject;
	readonly label: string | null;
}

/** The statements of roles, privileges, policies, databases, tablespaces, schemas, replication and foreign data. */
export type AccessStatement =
	| Grant
	| Revoke
	| GrantRole
	| RevokeRole
	| AlterDefaultPrivileges
	| CreateRole
	| AlterRole
	| AlterRoleSetting
	| DropRole
	| DropOwned
	| ReassignOwned
	| CreateSchema
	| CreatePolicy
	| AlterPolicy
	| CreateDatabase
	| AlterDatabase
	| AlterDatabaseRefreshCollation
	| AlterDatabaseSetting
	| DropDatabase
	| CreateTablespace
	| AlterTablespace
	| DropTablespace
	| CreateForeignDataWrapper
	| AlterForeignDataWrapper
	| CreateForeignServer
	| AlterForeignServer
	| CreateForeignTable
	| ImportForeignSchema
	| CreateUserMapping
	| AlterUserMapping
	| DropUserMapping
	| CreatePublication
	| AlterPublication
	| CreateSubscription
	| AlterSubscription
	| DropSubscription
	| SecurityLabel;
