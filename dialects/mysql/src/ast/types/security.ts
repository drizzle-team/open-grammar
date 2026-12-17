import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { BitValueLiteral, Expression, HexadecimalLiteral, StringLiteral } from './expressions.ts';

/**
 * `user`, `user@host` or CURRENT_USER, as a user, a role or a DEFINER. Each part keeps the spelling of the source without
 * its quotes. A name without `@` has the host null, which the servers read as `%` for a user. A lone `@` is the empty host.
 * `CURRENT_USER()` is CURRENT_USER.
 */
export interface AccountName extends NodeBase {
	readonly kind: 'accountName';
	/** Null for CURRENT_USER. */
	readonly user: string | null;
	readonly host: string | null;
}

/** `IDENTIFIED BY 'password'`, `IDENTIFIED WITH plugin [BY 'password' | AS 'hash']` and `BY RANDOM PASSWORD`. */
export interface Identification extends NodeBase {
	readonly kind: 'identification';
	/** The plugin of `IDENTIFIED WITH plugin`, or null. */
	readonly plugin: string | null;
	/** The password of BY, or null. */
	readonly password: StringLiteral | null;
	/** True for `BY RANDOM PASSWORD`. */
	readonly isRandomPassword: boolean;
	/** The stored value of `AS 'hash'`, or null. */
	readonly hash: StringLiteral | HexadecimalLiteral | BitValueLiteral | null;
}

/** `AND identification`, the next factor of a multifactor account. */
export interface AdditionalFactor extends NodeBase {
	readonly kind: 'additionalFactor';
	readonly identification: Identification;
}

/** `INITIAL AUTHENTICATION identification`. */
export interface InitialAuthentication extends NodeBase {
	readonly kind: 'initialAuthentication';
	readonly identification: Identification;
}

/** `REPLACE 'current password'`. */
export interface ReplacePassword extends NodeBase {
	readonly kind: 'replacePassword';
	readonly password: StringLiteral;
}

/** `RETAIN CURRENT PASSWORD` and `DISCARD OLD PASSWORD`. */
export interface SecondaryPassword extends NodeBase {
	readonly kind: 'secondaryPassword';
	readonly action: 'retainCurrent' | 'discardOld';
}

/** `ADD n FACTOR identification`, `MODIFY n FACTOR identification` and `DROP n FACTOR`. */
export interface FactorChange extends NodeBase {
	readonly kind: 'factorChange';
	readonly action: 'add' | 'modify' | 'drop';
	readonly factor: number;
	/** Null for DROP. */
	readonly identification: Identification | null;
}

/** `n FACTOR INITIATE REGISTRATION`, `n FACTOR FINISH REGISTRATION SET CHALLENGE_RESPONSE AS 'text'` and `n FACTOR UNREGISTER`. */
export interface FactorRegistration extends NodeBase {
	readonly kind: 'factorRegistration';
	readonly factor: number;
	readonly action: 'initiate' | 'finish' | 'unregister';
	/** The text of FINISH REGISTRATION, or null. */
	readonly challengeResponse: StringLiteral | null;
}

export type AuthenticationPart =
	| Identification
	| AdditionalFactor
	| InitialAuthentication
	| ReplacePassword
	| SecondaryPassword
	| FactorChange
	| FactorRegistration;

/** An account of CREATE USER and ALTER USER with its authentication, in the written order. */
export interface UserSpecification extends NodeBase {
	readonly kind: 'userSpecification';
	readonly account: AccountName;
	readonly authentication: readonly AuthenticationPart[];
}

/** `CIPHER 'text'`, `ISSUER 'text'` and `SUBJECT 'text'` of REQUIRE. AND between them adds nothing. */
export interface TlsOption extends NodeBase {
	readonly kind: 'tlsOption';
	readonly name: 'cipher' | 'issuer' | 'subject';
	readonly value: StringLiteral;
}

/** `REQUIRE {NONE | SSL | X509 | options}`. */
export interface TlsRequirement extends NodeBase {
	readonly kind: 'tlsRequirement';
	/** `options` for a list of CIPHER, ISSUER and SUBJECT. */
	readonly requirement: 'none' | 'ssl' | 'x509' | 'options';
	readonly options: readonly TlsOption[];
}

/**
 * An option of an account, in the written order: the resource limits of WITH, the password and lock options, and COMMENT
 * and ATTRIBUTE. The name is the option of the manual in camelCase, such as `maxQueriesPerHour`, `passwordExpire`,
 * `passwordHistory`, `passwordReuseInterval`, `passwordRequireCurrent`, `failedLoginAttempts`, `passwordLockTime`,
 * `account`, `comment` and `attribute`. A word value, such as DEFAULT, NEVER, OPTIONAL, UNBOUNDED, LOCK and UNLOCK, is in
 * lower case. `PASSWORD EXPIRE INTERVAL n DAY` and `PASSWORD REUSE INTERVAL n DAY` have the number of days. A missing
 * value is null.
 */
export interface AccountOption extends NodeBase {
	readonly kind: 'accountOption';
	readonly name: string;
	readonly value: number | string | StringLiteral | null;
}

/** `CREATE USER [IF NOT EXISTS] users [DEFAULT ROLE roles] [REQUIRE ...] [options]`. */
export interface CreateUser extends NodeBase {
	readonly kind: 'createUser';
	readonly hasIfNotExists: boolean;
	readonly users: readonly UserSpecification[];
	readonly defaultRoles: readonly AccountName[];
	readonly tlsRequirement: TlsRequirement | null;
	readonly options: readonly AccountOption[];
}

/**
 * `ALTER USER [IF EXISTS] users [REQUIRE ...] [options]`, and `ALTER USER USER() authentication`, which has the account
 * CURRENT_USER.
 */
export interface AlterUser extends NodeBase {
	readonly kind: 'alterUser';
	readonly hasIfExists: boolean;
	readonly users: readonly UserSpecification[];
	readonly tlsRequirement: TlsRequirement | null;
	readonly options: readonly AccountOption[];
}

/**
 * The roles of SET ROLE, SET DEFAULT ROLE, ALTER USER ... DEFAULT ROLE and GRANT ... AS ... WITH ROLE: DEFAULT, NONE,
 * ALL, ALL EXCEPT roles, or roles. NONE is a role name for the grammar, so it is a role `NONE` here.
 */
export interface RoleSelection extends NodeBase {
	readonly kind: 'roleSelection';
	readonly selection: 'default' | 'all' | 'allExcept' | 'roles';
	readonly roles: readonly AccountName[];
}

/** `ALTER USER [IF EXISTS] account DEFAULT ROLE {ALL | roles}`. */
export interface AlterUserDefaultRole extends NodeBase {
	readonly kind: 'alterUserDefaultRole';
	readonly hasIfExists: boolean;
	readonly account: AccountName;
	readonly roles: RoleSelection;
}

/** `DROP USER [IF EXISTS] accounts` and `DROP ROLE [IF EXISTS] roles`. */
export interface DropAccount extends NodeBase {
	readonly kind: 'dropAccount';
	readonly accountType: 'user' | 'role';
	readonly hasIfExists: boolean;
	readonly accounts: readonly AccountName[];
}

/** `CREATE ROLE [IF NOT EXISTS] roles`. */
export interface CreateRole extends NodeBase {
	readonly kind: 'createRole';
	readonly hasIfNotExists: boolean;
	readonly roles: readonly AccountName[];
}

/** `old TO new` of RENAME USER. */
export interface AccountRename extends NodeBase {
	readonly kind: 'accountRename';
	readonly account: AccountName;
	readonly newAccount: AccountName;
}

/** `RENAME USER old TO new, ...`. */
export interface RenameUser extends NodeBase {
	readonly kind: 'renameUser';
	readonly renames: readonly AccountRename[];
}

/**
 * A privilege with its columns. The name is the words of the privilege in upper case with one space between them, as the
 * manual writes it: `SELECT`, `CREATE TEMPORARY TABLES`, `BACKUP_ADMIN`. `ALL PRIVILEGES` is `ALL`.
 */
export interface Privilege extends NodeBase {
	readonly kind: 'privilege';
	readonly name: string;
	readonly columns: readonly string[];
}

/**
 * The object of a privilege. `*.*` is the level `global`, `*` and `db.*` are `database` (with the database null for `*`,
 * the default database), and `t` and `db.t` are `object` (with the database null for `t`).
 */
export interface PrivilegeTarget extends NodeBase {
	readonly kind: 'privilegeTarget';
	/** TABLE, FUNCTION, PROCEDURE or LIBRARY before the level, or null. */
	readonly objectType: 'table' | 'function' | 'procedure' | 'library' | null;
	readonly level: 'global' | 'database' | 'object';
	readonly database: string | null;
	readonly name: string | null;
}

/** `AS account [WITH ROLE roles]` of GRANT. */
export interface GrantAs extends NodeBase {
	readonly kind: 'grantAs';
	readonly account: AccountName;
	readonly roles: RoleSelection | null;
}

/** `GRANT privileges ON target TO accounts [WITH GRANT OPTION] [AS account ...]`. */
export interface GrantPrivileges extends NodeBase {
	readonly kind: 'grantPrivileges';
	readonly privileges: readonly Privilege[];
	readonly target: PrivilegeTarget;
	readonly grantees: readonly AccountName[];
	readonly hasGrantOption: boolean;
	readonly grantAs: GrantAs | null;
}

/** `GRANT roles TO accounts [WITH ADMIN OPTION]`. */
export interface GrantRoles extends NodeBase {
	readonly kind: 'grantRoles';
	readonly roles: readonly AccountName[];
	readonly grantees: readonly AccountName[];
	readonly hasAdminOption: boolean;
}

/** `GRANT PROXY ON account TO accounts [WITH GRANT OPTION]`. */
export interface GrantProxy extends NodeBase {
	readonly kind: 'grantProxy';
	readonly account: AccountName;
	readonly grantees: readonly AccountName[];
	readonly hasGrantOption: boolean;
}

/** The fields of the REVOKE statements. */
interface RevokeProperties {
	readonly hasIfExists: boolean;
	readonly accounts: readonly AccountName[];
	/** True for `IGNORE UNKNOWN USER`. */
	readonly isIgnoringUnknownUser: boolean;
}

/**
 * `REVOKE [IF EXISTS] privileges ON target FROM accounts [IGNORE UNKNOWN USER]`, and `REVOKE ALL [PRIVILEGES], GRANT OPTION
 * FROM accounts`, which revokes every privilege and has the target null.
 */
export interface RevokePrivileges extends NodeBase, RevokeProperties {
	readonly kind: 'revokePrivileges';
	readonly privileges: readonly Privilege[];
	readonly target: PrivilegeTarget | null;
}

/** `REVOKE [IF EXISTS] roles FROM accounts [IGNORE UNKNOWN USER]`. */
export interface RevokeRoles extends NodeBase, RevokeProperties {
	readonly kind: 'revokeRoles';
	readonly roles: readonly AccountName[];
}

/** `REVOKE [IF EXISTS] PROXY ON account FROM accounts [IGNORE UNKNOWN USER]`. */
export interface RevokeProxy extends NodeBase, RevokeProperties {
	readonly kind: 'revokeProxy';
	readonly account: AccountName;
}

/** `CREATE MASKING POLICY [IF NOT EXISTS] name (column) expression` of 9.x. */
export interface CreateMaskingPolicy extends NodeBase {
	readonly kind: 'createMaskingPolicy';
	readonly hasIfNotExists: boolean;
	readonly name: QualifiedName;
	readonly column: string;
	readonly expression: Expression;
}

/** `SET ROLE roles`. */
export interface SetRole extends NodeBase {
	readonly kind: 'setRole';
	readonly roles: RoleSelection;
}

/** `SET DEFAULT ROLE {ALL | roles} TO accounts`. */
export interface SetDefaultRole extends NodeBase {
	readonly kind: 'setDefaultRole';
	readonly roles: RoleSelection;
	readonly accounts: readonly AccountName[];
}

/** `SET RESOURCE GROUP name [FOR thread ids]`. */
export interface SetResourceGroup extends NodeBase {
	readonly kind: 'setResourceGroup';
	readonly name: string;
	readonly threads: readonly number[];
}

export type SecurityStatement =
	| CreateUser
	| AlterUser
	| AlterUserDefaultRole
	| DropAccount
	| CreateRole
	| RenameUser
	| GrantPrivileges
	| GrantRoles
	| GrantProxy
	| RevokePrivileges
	| RevokeRoles
	| RevokeProxy
	| CreateMaskingPolicy
	| SetRole
	| SetDefaultRole
	| SetResourceGroup;
