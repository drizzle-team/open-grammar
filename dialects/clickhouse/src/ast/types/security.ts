import type { KindsOf, NodeOf, accessObjectType } from '../schema.ts';
import type { ClickhouseNodes } from './nodes.ts';

/** The kinds of the objects of access management. ROW POLICY and POLICY are one kind, and PROFILE is SETTINGS PROFILE. */
export type AccessObjectType = (typeof accessObjectType)[number];

/** A user, a role or another object of access management: `name`, `name@host`, or a query parameter. */
export interface AccessName extends NodeOf<'accessName'> {}

/** `CREATE USER | ROLE | QUOTA | ROW POLICY | SETTINGS PROFILE | MASKING POLICY [IF NOT EXISTS] names ...` and its clauses. */
export interface CreateAccess extends NodeOf<'createAccess'> {}

/** `ALTER USER | ROLE | ... [IF EXISTS] names ...` and its clauses. */
export interface AlterAccess extends NodeOf<'alterAccess'> {}

/** `DROP USER | ROLE | ... [IF EXISTS] names [ON CLUSTER c] [FROM storage]`. */
export interface DropAccess extends NodeOf<'dropAccess'> {}

/** `MOVE USER | ROLE | ... names TO storage`. */
export interface MoveAccess extends NodeOf<'moveAccess'> {}

/** A privilege with its columns and the objects of its ON, such as `SELECT(a, b) ON db.t`. */
export interface Privilege extends NodeOf<'privilege'> {}

/** The object of ON, with `*` as a part for all objects. */
export interface GrantObject extends NodeOf<'grantObject'> {}

/** `GRANT [ON CLUSTER c] privileges ON object TO grantees [WITH GRANT OPTION] [WITH REPLACE OPTION]` and GRANT of roles. */
export interface Grant extends NodeOf<'grant'> {}

/** `REVOKE [ON CLUSTER c] [GRANT OPTION FOR | ADMIN OPTION FOR] privileges ON object FROM grantees` and REVOKE of roles. */
export interface Revoke extends NodeOf<'revoke'> {}

/** `ALL`, `NONE`, `ALL EXCEPT roles` or a list of roles, the roles of SET ROLE, SET DEFAULT ROLE and of the grantees. */
export interface RoleList extends NodeOf<'roleList'> {}

/** `SET ROLE roles`, the roles of the session. DEFAULT gives the default roles. */
export interface SetRole extends NodeOf<'setRole'> {}

/** `SET DEFAULT ROLE roles TO users`. */
export interface SetDefaultRole extends NodeOf<'setDefaultRole'> {}

/** `CHECK GRANT privileges ON object`, a row with 1 when the current user has the privileges. */
export interface CheckGrant extends NodeOf<'checkGrant'> {}

/** `EXECUTE AS user [statement]`: the statement, or the rest of the session without one, runs as the user. */
export interface ExecuteAs extends NodeOf<'executeAs'> {}

export type SecurityStatement = ClickhouseNodes[KindsOf<'securityStatement'>];

export type SecurityNode = ClickhouseNodes[KindsOf<'securityNode'>];
