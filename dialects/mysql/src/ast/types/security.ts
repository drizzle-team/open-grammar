import type { KindsOf, NodeOf } from '../schema.ts';
import type { MysqlNodes } from './nodes.ts';

/**
 * `user`, `user@host` or CURRENT_USER, as a user, a role or a DEFINER. Each part keeps the spelling of the source without
 * its quotes. A name without `@` has the host null, which the servers read as `%` for a user. A lone `@` is the empty host.
 * `CURRENT_USER()` is CURRENT_USER.
 */
export interface AccountName extends NodeOf<'accountName'> {}

/** `IDENTIFIED BY 'password'`, `IDENTIFIED WITH plugin [BY 'password' | AS 'hash']` and `BY RANDOM PASSWORD`. */
export interface Identification extends NodeOf<'identification'> {}

/** `ADD n FACTOR identification`, `MODIFY n FACTOR identification` and `DROP n FACTOR`. */
export interface FactorChange extends NodeOf<'factorChange'> {}

/** `n FACTOR INITIATE REGISTRATION`, `n FACTOR FINISH REGISTRATION SET CHALLENGE_RESPONSE AS 'text'` and `n FACTOR UNREGISTER`. */
export interface FactorRegistration extends NodeOf<'factorRegistration'> {}

/** An account of CREATE USER and ALTER USER with its authentication. */
export interface UserSpecification extends NodeOf<'userSpecification'> {}

/** `CIPHER 'text'`, `ISSUER 'text'` and `SUBJECT 'text'` of REQUIRE. AND between them adds nothing. */
export interface TlsOption extends NodeOf<'tlsOption'> {}

/** `REQUIRE {NONE | SSL | X509 | options}`. */
export interface TlsRequirement extends NodeOf<'tlsRequirement'> {}

/**
 * An option of an account, in the written order: the resource limits of WITH, the password and lock options, and COMMENT
 * and ATTRIBUTE. The name is the option of the manual in camelCase, such as `maxQueriesPerHour`, `passwordExpire`,
 * `passwordHistory`, `passwordReuseInterval`, `passwordRequireCurrent`, `failedLoginAttempts`, `passwordLockTime`,
 * `account`, `comment` and `attribute`. A word value, such as DEFAULT, NEVER, OPTIONAL, UNBOUNDED, LOCK and UNLOCK, is in
 * lower case. `PASSWORD EXPIRE INTERVAL n DAY` and `PASSWORD REUSE INTERVAL n DAY` have the number of days. A missing
 * value is null.
 */
export interface AccountOption extends NodeOf<'accountOption'> {}

/** `CREATE USER [IF NOT EXISTS] users [DEFAULT ROLE roles] [REQUIRE ...] [options]`. */
export interface CreateUser extends NodeOf<'createUser'> {}

/**
 * `ALTER USER [IF EXISTS] users [REQUIRE ...] [options]`, and `ALTER USER USER() authentication`, which has the account
 * CURRENT_USER.
 */
export interface AlterUser extends NodeOf<'alterUser'> {}

/**
 * The roles of SET ROLE, SET DEFAULT ROLE, ALTER USER ... DEFAULT ROLE and GRANT ... AS ... WITH ROLE: DEFAULT, NONE,
 * ALL, ALL EXCEPT roles, or roles. NONE is a role name for the grammar, so it is a role `NONE` here.
 */
export interface RoleSelection extends NodeOf<'roleSelection'> {}

/** `ALTER USER [IF EXISTS] account DEFAULT ROLE {ALL | roles}`. */
export interface AlterUserDefaultRole extends NodeOf<'alterUserDefaultRole'> {}

/** `DROP USER [IF EXISTS] accounts` and `DROP ROLE [IF EXISTS] roles`. */
export interface DropAccount extends NodeOf<'dropAccount'> {}

/** `CREATE ROLE [IF NOT EXISTS] roles`. */
export interface CreateRole extends NodeOf<'createRole'> {}

/** `old TO new` of RENAME USER. */
export interface AccountRename extends NodeOf<'accountRename'> {}

/** `RENAME USER old TO new, ...`. */
export interface RenameUser extends NodeOf<'renameUser'> {}

/**
 * A privilege with its columns. The name is the words of the privilege in upper case with one space between them, as the
 * manual writes it: `SELECT`, `CREATE TEMPORARY TABLES`, `BACKUP_ADMIN`. `ALL PRIVILEGES` is `ALL`.
 */
export interface Privilege extends NodeOf<'privilege'> {}

/**
 * The object of a privilege. `*.*` is the level `global`, `*` and `db.*` are `database` (with the database null for `*`,
 * the default database), and `t` and `db.t` are `object` (with the database null for `t`).
 */
export interface PrivilegeTarget extends NodeOf<'privilegeTarget'> {}

/** `AS account [WITH ROLE roles]` of GRANT. */
export interface GrantAs extends NodeOf<'grantAs'> {}

/** `GRANT privileges ON target TO accounts [WITH GRANT OPTION] [AS account ...]`. */
export interface GrantPrivileges extends NodeOf<'grantPrivileges'> {}

/** `GRANT roles TO accounts [WITH ADMIN OPTION]`. */
export interface GrantRoles extends NodeOf<'grantRoles'> {}

/** `GRANT PROXY ON account TO accounts [WITH GRANT OPTION]`. */
export interface GrantProxy extends NodeOf<'grantProxy'> {}

/**
 * `REVOKE [IF EXISTS] privileges ON target FROM accounts [IGNORE UNKNOWN USER]`, and `REVOKE ALL [PRIVILEGES], GRANT OPTION
 * FROM accounts`, which revokes every privilege and has the target null.
 */
export interface RevokePrivileges extends NodeOf<'revokePrivileges'> {}

/** `REVOKE [IF EXISTS] roles FROM accounts [IGNORE UNKNOWN USER]`. */
export interface RevokeRoles extends NodeOf<'revokeRoles'> {}

/** `REVOKE [IF EXISTS] PROXY ON account FROM accounts [IGNORE UNKNOWN USER]`. */
export interface RevokeProxy extends NodeOf<'revokeProxy'> {}

/** `CREATE MASKING POLICY [IF NOT EXISTS] name (column) expression` of 9.x. */
export interface CreateMaskingPolicy extends NodeOf<'createMaskingPolicy'> {}

/** `SET ROLE roles`. */
export interface SetRole extends NodeOf<'setRole'> {}

/** `SET DEFAULT ROLE {ALL | roles} TO accounts`. */
export interface SetDefaultRole extends NodeOf<'setDefaultRole'> {}

/** `SET RESOURCE GROUP name [FOR thread ids]`. */
export interface SetResourceGroup extends NodeOf<'setResourceGroup'> {}

export type SecurityStatement = MysqlNodes[KindsOf<'securityStatement'>];
