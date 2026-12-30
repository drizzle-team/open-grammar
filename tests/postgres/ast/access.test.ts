import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSameAst, ast, integer, statementData, type } from './helpers.ts';

const role = (name: string) => ({ kind: 'roleSpecification', roleType: 'name', name });
const special = (roleType: string) => ({ kind: 'roleSpecification', roleType, name: null });
const privilege = (name: string | null, columns: string[] = []) => ({ kind: 'privilege', name, columns });
const objects = (objectType: string, names: string[][]) => ({ kind: 'grantObjects', objectType, names });

function grant(fields: Record<string, unknown>) {
	return {
		kind: 'grant',
		privileges: [privilege(null)],
		target: objects('table', [['t']]),
		grantees: [role('r')],
		hasGrantOption: false,
		grantedBy: null,
		...fields,
	};
}

function revoke(fields: Record<string, unknown>) {
	return {
		kind: 'revoke',
		isGrantOptionFor: false,
		privileges: [privilege(null)],
		target: objects('table', [['t']]),
		grantees: [role('r')],
		grantedBy: null,
		behavior: 'restrict',
		...fields,
	};
}

test('GRANT with privileges, columns, grantees, grant option and grantor', () => {
	assert.deepStrictEqual(
		statementData(
			'GRANT SELECT (a, b), ALTER SYSTEM, "Upd" ON PARAMETER x.y, z TO GROUP r, public, CURRENT_USER WITH GRANT OPTION GRANTED BY SESSION_USER',
		),
		{
			kind: 'grant',
			privileges: [privilege('select', ['a', 'b']), privilege('alter system'), privilege('Upd')],
			target: objects('parameter', [['x', 'y'], ['z']]),
			grantees: [role('r'), special('public'), special('currentUser')],
			hasGrantOption: true,
			grantedBy: special('sessionUser'),
		},
	);
	assert.deepStrictEqual(
		(statementData('GRANT ALL PRIVILEGES (a) ON t TO "public", CURRENT_ROLE') as { privileges: unknown }).privileges,
		[privilege(null, ['a'])],
	);
	assert.deepStrictEqual(
		(statementData('GRANT ALL ON t TO "public", CURRENT_ROLE') as { grantees: unknown }).grantees,
		[special('public'), special('currentRole')],
	);
	assert.deepStrictEqual((statementData('GRANT ALL (a, b) ON t TO r') as { privileges: unknown }).privileges, [
		privilege(null, ['a', 'b']),
	]);
	assert.deepStrictEqual(
		(statementData('GRANT REFERENCES (a), CREATE, TRIGGER ON t TO r') as { privileges: unknown }).privileges,
		[privilege('references', ['a']), privilege('create'), privilege('trigger')],
	);
});

test('GRANT targets of every form', () => {
	const target = (text: string): unknown => (statementData(`GRANT ALL ON ${text} TO r`) as { target: unknown }).target;
	assert.deepStrictEqual(target('s.t, u'), objects('table', [['s', 't'], ['u']]));
	assert.deepStrictEqual(target('SEQUENCE s.q'), objects('sequence', [['s', 'q']]));
	assert.deepStrictEqual(target('FOREIGN DATA WRAPPER w'), objects('foreignDataWrapper', [['w']]));
	assert.deepStrictEqual(target('FOREIGN SERVER s1, s2'), objects('foreignServer', [['s1'], ['s2']]));
	assert.deepStrictEqual(target('DATABASE d'), objects('database', [['d']]));
	assert.deepStrictEqual(target('DOMAIN s.d'), objects('domain', [['s', 'd']]));
	assert.deepStrictEqual(target('LANGUAGE plpgsql'), objects('language', [['plpgsql']]));
	assert.deepStrictEqual(target('SCHEMA a, b'), objects('schema', [['a'], ['b']]));
	assert.deepStrictEqual(target('TABLESPACE ts'), objects('tablespace', [['ts']]));
	assert.deepStrictEqual(target('TYPE s.ty'), objects('type', [['s', 'ty']]));
	assert.deepStrictEqual(target('LARGE OBJECT 1, -2.5'), {
		kind: 'grantLargeObjects',
		ids: [integer(1), { kind: 'numericLiteral', value: '-2.5' }],
	});
	assert.deepStrictEqual(target('FUNCTION f(int), g'), {
		kind: 'grantRoutines',
		routineType: 'function',
		routines: [
			{
				kind: 'functionSignature',
				name: ['f'],
				parameters: [{ kind: 'functionParameter', name: null, mode: null, type: type(['int4']), defaultValue: null }],
			},
			{ kind: 'functionSignature', name: ['g'], parameters: null },
		],
	});
	assert.deepStrictEqual((target('PROCEDURE p()') as { routineType: string }).routineType, 'procedure');
	assert.deepStrictEqual((target('ROUTINE p()') as { routineType: string }).routineType, 'routine');
	const inSchema = (objectType: string) => ({ kind: 'grantAllInSchemas', objectType, schemas: ['a', 'b'] });
	assert.deepStrictEqual(target('ALL TABLES IN SCHEMA a, b'), inSchema('table'));
	assert.deepStrictEqual(target('ALL SEQUENCES IN SCHEMA a, b'), inSchema('sequence'));
	assert.deepStrictEqual(target('ALL FUNCTIONS IN SCHEMA a, b'), inSchema('function'));
	assert.deepStrictEqual(target('ALL PROCEDURES IN SCHEMA a, b'), inSchema('procedure'));
	assert.deepStrictEqual(target('ALL ROUTINES IN SCHEMA a, b'), inSchema('routine'));
});

test('GRANT spellings with one AST', () => {
	assertSameAst(['GRANT ALL ON t TO r', 'GRANT ALL PRIVILEGES ON TABLE t TO GROUP r', 'grant all on table t to r']);
	assert.deepStrictEqual(statementData('GRANT ALL ON t TO r'), grant({}));
});

test('REVOKE with GRANT OPTION FOR, grantor and behavior', () => {
	assert.deepStrictEqual(
		statementData(
			'REVOKE GRANT OPTION FOR ALL PRIVILEGES (c) ON ALL FUNCTIONS IN SCHEMA s FROM r GRANTED BY CURRENT_USER CASCADE',
		),
		revoke({
			isGrantOptionFor: true,
			privileges: [privilege(null, ['c'])],
			target: { kind: 'grantAllInSchemas', objectType: 'function', schemas: ['s'] },
			grantedBy: special('currentUser'),
			behavior: 'cascade',
		}),
	);
	assert.deepStrictEqual(
		statementData('REVOKE UPDATE, INSERT ON t FROM GROUP r'),
		revoke({ privileges: [privilege('update'), privilege('insert')] }),
	);
	assertSameAst(['REVOKE ALL ON t FROM r', 'REVOKE ALL PRIVILEGES ON TABLE t FROM r RESTRICT']);
});

test('GRANT and REVOKE of roles', () => {
	assert.deepStrictEqual(
		statementData('GRANT a, b(c) TO r, CURRENT_USER WITH ADMIN OPTION, INHERIT FALSE, SET TRUE GRANTED BY x'),
		{
			kind: 'grantRole',
			roles: [privilege('a'), privilege('b', ['c'])],
			grantees: [role('r'), special('currentUser')],
			options: [
				{ kind: 'roleGrantOption', name: 'admin', isEnabled: true },
				{ kind: 'roleGrantOption', name: 'inherit', isEnabled: false },
				{ kind: 'roleGrantOption', name: 'set', isEnabled: true },
			],
			grantedBy: role('x'),
		},
	);
	assertSameAst(['GRANT a TO r WITH ADMIN OPTION', 'GRANT a TO r WITH ADMIN TRUE']);
	assert.deepStrictEqual(statementData('REVOKE ADMIN OPTION FOR a FROM r GRANTED BY x CASCADE'), {
		kind: 'revokeRole',
		roles: [privilege('a')],
		grantees: [role('r')],
		options: [{ kind: 'roleGrantOption', name: 'admin', isEnabled: false }],
		grantedBy: role('x'),
		behavior: 'cascade',
	});
	assert.deepStrictEqual(statementData('REVOKE a FROM r'), {
		kind: 'revokeRole',
		roles: [privilege('a')],
		grantees: [role('r')],
		options: [],
		grantedBy: null,
		behavior: 'restrict',
	});
});

test('ALTER DEFAULT PRIVILEGES', () => {
	assert.deepStrictEqual(
		statementData(
			'ALTER DEFAULT PRIVILEGES IN SCHEMA s1, s2 FOR ROLE a, b GRANT SELECT ON TABLES TO r WITH GRANT OPTION',
		),
		{
			kind: 'alterDefaultPrivileges',
			roles: [role('a'), role('b')],
			schemas: ['s1', 's2'],
			action: grant({
				privileges: [privilege('select')],
				target: { kind: 'defaultPrivilegesTarget', objectType: 'table' },
				hasGrantOption: true,
			}),
		},
	);
	assert.deepStrictEqual(
		statementData('ALTER DEFAULT PRIVILEGES REVOKE GRANT OPTION FOR ALL ON LARGE OBJECTS FROM r CASCADE'),
		{
			kind: 'alterDefaultPrivileges',
			roles: [],
			schemas: [],
			action: revoke({
				isGrantOptionFor: true,
				target: { kind: 'defaultPrivilegesTarget', objectType: 'largeObject' },
				behavior: 'cascade',
			}),
		},
	);
	const objectType = (text: string): unknown =>
		(statementData(`ALTER DEFAULT PRIVILEGES REVOKE ALL ON ${text} FROM r`) as {
			action: { target: { objectType: unknown } };
		}).action.target.objectType;
	assert.deepStrictEqual(['SEQUENCES', 'TYPES', 'SCHEMAS', 'FUNCTIONS'].map(objectType), [
		'sequence',
		'type',
		'schema',
		'function',
	]);
	assertSameAst([
		'ALTER DEFAULT PRIVILEGES FOR ROLE a GRANT ALL ON FUNCTIONS TO r',
		'ALTER DEFAULT PRIVILEGES FOR USER a GRANT ALL ON ROUTINES TO r',
	]);
	assertSameAst([
		'ALTER DEFAULT PRIVILEGES FOR ROLE a IN SCHEMA s GRANT ALL ON TABLES TO r',
		'ALTER DEFAULT PRIVILEGES IN SCHEMA s FOR ROLE a GRANT ALL ON TABLES TO r',
	]);
	for (
		const [clauses, words] of [
			['FOR ROLE a FOR USER b', 'FOR ROLE'],
			['IN SCHEMA a IN SCHEMA b', 'IN SCHEMA'],
		]
	) {
		assert.throws(() => ast(`ALTER DEFAULT PRIVILEGES ${clauses} GRANT ALL ON TABLES TO r`), {
			name: 'AstBuildError',
			message: `The statement repeats ${words}, which the server rejects, so it has no AST.`,
		});
	}
});

const roleOptions = (fields: object) => ({
	isSuperuser: null,
	canCreateDatabase: null,
	canCreateRole: null,
	canInherit: null,
	canLogin: null,
	canReplicate: null,
	canBypassRowLevelSecurity: null,
	password: null,
	connectionLimit: null,
	validUntil: null,
	members: [],
	adminMembers: [],
	memberOf: [],
	systemId: null,
	...fields,
});

test('CREATE ROLE with every option', () => {
	const sql =
		"CREATE ROLE r WITH SUPERUSER NOCREATEROLE REPLICATION NOCREATEDB LOGIN NOBYPASSRLS INHERIT PASSWORD 'p' CONNECTION LIMIT -1 VALID UNTIL '2030-01-01' ROLE a, b ADMIN c IN ROLE d SYSID 7";
	assert.deepStrictEqual(statementData(sql), {
		kind: 'createRole',
		name: 'r',
		isSuperuser: true,
		canCreateDatabase: false,
		canCreateRole: false,
		canInherit: true,
		canLogin: true,
		canReplicate: true,
		canBypassRowLevelSecurity: false,
		password: { kind: 'stringLiteral', value: 'p' },
		connectionLimit: -1,
		validUntil: '2030-01-01',
		members: [role('a'), role('b')],
		adminMembers: [role('c')],
		memberOf: [role('d')],
		systemId: 7,
	});
	assert.deepStrictEqual(statementData('CREATE ROLE r'), { kind: 'createRole', name: 'r', ...roleOptions({}) });
	assert.deepStrictEqual(statementData('CREATE ROLE r PASSWORD NULL'), {
		kind: 'createRole',
		name: 'r',
		...roleOptions({ password: { kind: 'nullLiteral' } }),
	});
	assertSameAst(['CREATE ROLE r LOGIN CREATEDB', 'CREATE ROLE r CREATEDB LOGIN']);
});

test('a repeated role option has no AST', () => {
	for (
		const [options, words] of [
			['SUPERUSER NOSUPERUSER', 'SUPERUSER'],
			['CREATEDB CREATEDB', 'CREATEDB'],
			['LOGIN NOLOGIN', 'LOGIN'],
			['INHERIT NOINHERIT', 'INHERIT'],
			["PASSWORD 'p' PASSWORD NULL", 'PASSWORD'],
			['CONNECTION LIMIT 1 CONNECTION LIMIT 2', 'CONNECTION LIMIT'],
			["VALID UNTIL 'infinity' VALID UNTIL 'infinity'", 'VALID UNTIL'],
			['USER a ROLE b', 'ROLE'],
			['ADMIN a ADMIN b', 'ADMIN'],
			['IN ROLE a IN GROUP b', 'IN ROLE'],
		]
	) {
		assert.throws(() => ast(`CREATE ROLE r ${options}`), {
			name: 'AstBuildError',
			message: `The statement repeats ${words}, which the server rejects, so it has no AST.`,
		});
	}
	assert.strictEqual((ast('CREATE ROLE r SYSID 1 SYSID 2') as { systemId?: unknown }).systemId, 1);
});

test('CREATE ROLE, CREATE USER and CREATE GROUP give one AST', () => {
	assertSameAst(['CREATE ROLE u LOGIN', 'CREATE USER u', 'CREATE USER u WITH LOGIN']);
	assertSameAst(['CREATE ROLE u NOLOGIN', 'CREATE USER u NOLOGIN']);
	assertSameAst([
		"CREATE ROLE g PASSWORD 'x' USER a IN ROLE b",
		"CREATE GROUP g WITH ENCRYPTED PASSWORD 'x' ROLE a IN GROUP b",
	]);
});

test('ALTER ROLE, ALTER USER and ALTER GROUP', () => {
	assert.deepStrictEqual(statementData("ALTER ROLE CURRENT_USER WITH NOLOGIN VALID UNTIL 'infinity'"), {
		kind: 'alterRole',
		role: special('currentUser'),
		memberAction: 'add',
		...roleOptions({ canLogin: false, validUntil: 'infinity' }),
	});
	assertSameAst(['ALTER ROLE g USER a, b', 'ALTER USER g WITH USER a, b', 'ALTER GROUP g ADD USER a, b']);
	assert.deepStrictEqual(statementData('ALTER GROUP g DROP USER a'), {
		kind: 'alterRole',
		role: role('g'),
		memberAction: 'remove',
		...roleOptions({ members: [role('a')] }),
	});
});

test('ALTER ROLE SET and RESET', () => {
	assert.deepStrictEqual(statementData('ALTER ROLE ALL IN DATABASE d SET x TO 1'), {
		kind: 'alterRoleSetting',
		role: null,
		database: 'd',
		setting: { kind: 'setValue', name: ['x'], values: [integer(1)] },
	});
	assertSameAst(['ALTER ROLE r RESET ALL', 'ALTER USER r RESET ALL']);
	assertSameAst(['ALTER ROLE ALL SET x = 1', 'ALTER USER ALL SET x TO 1']);
	assert.deepStrictEqual(
		(statementData('ALTER USER SESSION_USER RESET x') as { role: unknown }).role,
		special('sessionUser'),
	);
});

test('DROP ROLE, DROP OWNED and REASSIGN OWNED', () => {
	assert.deepStrictEqual(statementData('DROP ROLE IF EXISTS a, b'), {
		kind: 'dropRole',
		hasIfExists: true,
		roles: [role('a'), role('b')],
	});
	assertSameAst(['DROP ROLE a', 'DROP USER a', 'DROP GROUP a']);
	assertSameAst(['DROP ROLE IF EXISTS a', 'DROP USER IF EXISTS a', 'DROP GROUP IF EXISTS a']);
	assert.deepStrictEqual(statementData('DROP OWNED BY a, CURRENT_ROLE CASCADE'), {
		kind: 'dropOwned',
		roles: [role('a'), special('currentRole')],
		behavior: 'cascade',
	});
	assert.deepStrictEqual(statementData('DROP OWNED BY a'), {
		kind: 'dropOwned',
		roles: [role('a')],
		behavior: 'restrict',
	});
	assert.deepStrictEqual(statementData('REASSIGN OWNED BY a, b TO SESSION_USER'), {
		kind: 'reassignOwned',
		roles: [role('a'), role('b')],
		newRole: special('sessionUser'),
	});
});

test('role offsets', () => {
	const statement = ast('GRANT x TO  "R"') as unknown as { grantees: { start: number; end: number }[] };
	assert.deepStrictEqual([statement.grantees[0].start, statement.grantees[0].end], [12, 15]);
});
