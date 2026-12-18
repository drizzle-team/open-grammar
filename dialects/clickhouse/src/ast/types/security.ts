import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { CreateMode, WordClause } from './definitions.ts';
import type { QueryParameter } from './expressions.ts';
import type { Statement } from './statement.ts';

/** The kinds of the objects of access management. ROW POLICY and POLICY are one kind, and PROFILE is SETTINGS PROFILE. */
export type AccessObjectType = 'user' | 'role' | 'quota' | 'rowPolicy' | 'settingsProfile' | 'maskingPolicy';

/** A user, a role or another object of access management: `name`, `name@host`, or a query parameter. */
export interface AccessName extends NodeBase {
	readonly kind: 'accessName';
	readonly name: string | QueryParameter;
	/** The host of `name@host`, or null. */
	readonly host: string | null;
}

/** The parts of CREATE, ALTER and DROP of access management. */
interface AccessParts {
	readonly objectType: AccessObjectType;
	readonly names: readonly AccessName[];
	/** The tables of a row policy or a masking policy, after ON. */
	readonly on: readonly QualifiedName[];
	readonly cluster: string | null;
}

/** `CREATE USER | ROLE | QUOTA | ROW POLICY | SETTINGS PROFILE | MASKING POLICY [IF NOT EXISTS] names ...` and its clauses. */
export interface CreateAccess extends NodeBase, AccessParts {
	readonly kind: 'createAccess';
	readonly mode: CreateMode;
	readonly hasIfNotExists: boolean;
	readonly clauses: readonly WordClause[];
}

/** `ALTER USER | ROLE | ... [IF EXISTS] names ...` and its clauses. */
export interface AlterAccess extends NodeBase, AccessParts {
	readonly kind: 'alterAccess';
	readonly hasIfExists: boolean;
	readonly clauses: readonly WordClause[];
}

/** `DROP USER | ROLE | ... [IF EXISTS] names [ON CLUSTER c] [FROM storage]`. */
export interface DropAccess extends NodeBase, AccessParts {
	readonly kind: 'dropAccess';
	readonly hasIfExists: boolean;
	/** The storage of the objects, such as `local_directory`. */
	readonly storage: string | null;
}

/** `MOVE USER | ROLE | ... names TO storage`. */
export interface MoveAccess extends NodeBase, AccessParts {
	readonly kind: 'moveAccess';
	readonly storage: string;
}

/** A privilege with its columns and the objects of its ON, such as `SELECT(a, b) ON db.t`. */
export interface Privilege extends NodeBase {
	readonly kind: 'privilege';
	/** The words of the privilege in upper case, with one space between them. ALL PRIVILEGES is ALL. */
	readonly name: string;
	readonly columns: readonly string[];
	/** The objects of ON: `db.t`, `db.*`, `*.*`, `*` or a name with `*`. Null for a role. */
	readonly on: GrantObject | null;
}

/** The object of ON, with `*` as a part for all objects. */
export interface GrantObject extends NodeBase {
	readonly kind: 'grantObject';
	/** The parts, with the object last. A part `*` stands for every object, and a part can end with `*`. */
	readonly name: QualifiedName;
	/** The kind of the object for a privilege on another object than a table, such as `URL` or `NAMED COLLECTION`. */
	readonly objectType: string | null;
	/** The regular expression of the sources of a privilege on a source, such as `S3('bucket/.*')`. */
	readonly pattern: string | null;
}

/** `GRANT [ON CLUSTER c] privileges ON object TO grantees [WITH GRANT OPTION] [WITH REPLACE OPTION]` and GRANT of roles. */
export interface Grant extends NodeBase {
	readonly kind: 'grant';
	readonly cluster: string | null;
	readonly privileges: readonly Privilege[];
	/** The roles of GRANT role TO user. */
	readonly roles: readonly AccessName[];
	/** True for GRANT CURRENT GRANTS, which gives the privileges of the current user. */
	readonly isCurrentGrants: boolean;
	/** The users and roles after TO, also `ALL EXCEPT ...`. */
	readonly grantees: RoleList | null;
	readonly withGrantOption: boolean;
	readonly withAdminOption: boolean;
	readonly withReplaceOption: boolean;
}

/** `REVOKE [ON CLUSTER c] [GRANT OPTION FOR | ADMIN OPTION FOR] privileges ON object FROM grantees` and REVOKE of roles. */
export interface Revoke extends NodeBase {
	readonly kind: 'revoke';
	readonly cluster: string | null;
	readonly privileges: readonly Privilege[];
	readonly roles: readonly AccessName[];
	/** The users and roles after FROM, also `ALL EXCEPT ...`. */
	readonly grantees: RoleList | null;
	readonly isGrantOption: boolean;
	readonly isAdminOption: boolean;
}

/** `ALL`, `NONE`, `ALL EXCEPT roles` or a list of roles, the roles of SET ROLE, SET DEFAULT ROLE and of the grantees. */
export interface RoleList extends NodeBase {
	readonly kind: 'roleList';
	readonly names: readonly AccessName[];
	readonly isAll: boolean;
	readonly isNone: boolean;
	readonly except: readonly AccessName[];
}

/** `SET ROLE roles`, the roles of the session. DEFAULT gives the default roles. */
export interface SetRole extends NodeBase {
	readonly kind: 'setRole';
	readonly roles: RoleList | null;
	readonly isDefault: boolean;
}

/** `SET DEFAULT ROLE roles TO users`. */
export interface SetDefaultRole extends NodeBase {
	readonly kind: 'setDefaultRole';
	readonly cluster: string | null;
	readonly roles: RoleList;
	readonly users: readonly AccessName[];
}

/** `CHECK GRANT privileges ON object`, a row with 1 when the current user has the privileges. */
export interface CheckGrant extends NodeBase {
	readonly kind: 'checkGrant';
	readonly privileges: readonly Privilege[];
}

/** `EXECUTE AS user [statement]`: the statement, or the rest of the session without one, runs as the user. */
export interface ExecuteAs extends NodeBase {
	readonly kind: 'executeAs';
	readonly user: AccessName;
	readonly statement: Statement | null;
}

export type SecurityStatement = CreateAccess | AlterAccess | DropAccess | MoveAccess | Grant | Revoke | SetRole | SetDefaultRole | CheckGrant | ExecuteAs;

export type SecurityNode = SecurityStatement | AccessName | Privilege | GrantObject | RoleList;
