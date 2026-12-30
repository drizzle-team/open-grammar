import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSameAst, ast, binary, column, integer, relation, statementData, string, type } from './helpers.ts';

const role = (name: string) => ({ kind: 'roleSpecification', roleType: 'name', name });
const special = (roleType: string) => ({ kind: 'roleSpecification', roleType, name: null });
const option = (name: string, value: unknown) => ({ kind: 'definitionElement', namespace: null, name, value });
const objectName = (name: string[]) => ({ kind: 'objectName', name });
const change = (action: string, name: string, value: string | null) => ({
	kind: 'genericOptionChange',
	action,
	name,
	value: value === null ? null : string(value),
});

test('CREATE SCHEMA with its forms and elements', () => {
	const sql = 'CREATE SCHEMA AUTHORIZATION r CREATE SEQUENCE q GRANT SELECT ON t TO x';
	const statement = statementData(sql) as { elements: { kind: string }[] };
	assert.deepStrictEqual({ ...statement, elements: statement.elements.map((element) => element.kind) }, {
		kind: 'createSchema',
		name: null,
		authorization: role('r'),
		hasIfNotExists: false,
		elements: ['createSequence', 'grant'],
	});
	assert.deepStrictEqual(statementData('CREATE SCHEMA IF NOT EXISTS s AUTHORIZATION CURRENT_ROLE'), {
		kind: 'createSchema',
		name: 's',
		authorization: special('currentRole'),
		hasIfNotExists: true,
		elements: [],
	});
	assert.deepStrictEqual(statementData('CREATE SCHEMA IF NOT EXISTS s'), {
		kind: 'createSchema',
		name: 's',
		authorization: null,
		hasIfNotExists: true,
		elements: [],
	});
	assert.deepStrictEqual(statementData('CREATE SCHEMA s'), {
		kind: 'createSchema',
		name: 's',
		authorization: null,
		hasIfNotExists: false,
		elements: [],
	});
	assert.deepStrictEqual(statementData('CREATE SCHEMA s AUTHORIZATION r'), {
		kind: 'createSchema',
		name: 's',
		authorization: role('r'),
		hasIfNotExists: false,
		elements: [],
	});
	assert.deepStrictEqual(
		(statementData('CREATE SCHEMA IF NOT EXISTS AUTHORIZATION r') as { name: unknown }).name,
		null,
	);
});

test('CREATE POLICY and ALTER POLICY', () => {
	assert.deepStrictEqual(
		statementData('CREATE POLICY p ON s.t AS RESTRICTIVE FOR UPDATE TO a, PUBLIC USING (a > 0) WITH CHECK (b)'),
		{
			kind: 'createPolicy',
			name: 'p',
			table: ['s', 't'],
			isPermissive: false,
			command: 'update',
			roles: [role('a'), special('public')],
			using: binary('>', column('a'), integer(0)),
			withCheck: column('b'),
		},
	);
	assertSameAst(['CREATE POLICY p ON t', 'CREATE POLICY p ON t AS PERMISSIVE FOR ALL TO PUBLIC']);
	const implied = ast('CREATE POLICY p ON t') as unknown as { roles: { start: number; end: number }[] };
	assert.deepStrictEqual([implied.roles[0].start, implied.roles[0].end], [20, 20]);
	const command = (text: string): unknown =>
		(statementData(`CREATE POLICY p ON t FOR ${text}`) as { command: unknown }).command;
	assert.deepStrictEqual(['SELECT', 'INSERT', 'DELETE'].map(command), ['select', 'insert', 'delete']);
	assert.deepStrictEqual(statementData('ALTER POLICY p ON t TO CURRENT_USER USING (true)'), {
		kind: 'alterPolicy',
		name: 'p',
		table: ['t'],
		roles: [special('currentUser')],
		using: { kind: 'booleanLiteral', value: true },
		withCheck: null,
	});
	assert.deepStrictEqual(statementData('ALTER POLICY p ON t WITH CHECK (a)'), {
		kind: 'alterPolicy',
		name: 'p',
		table: ['t'],
		roles: [],
		using: null,
		withCheck: column('a'),
	});
});

const databaseOption = (name: string, value: unknown) => ({ kind: 'databaseOption', name, value });

test('CREATE DATABASE and ALTER DATABASE options', () => {
	assert.deepStrictEqual(
		statementData(
			"CREATE DATABASE d WITH OWNER = x CONNECTION LIMIT 5 is_template true LOCALE 'C' TEMPLATE DEFAULT ENCODING 'UTF8' TABLESPACE t LOCATION 'l' oid 1.5",
		),
		{
			kind: 'createDatabase',
			name: 'd',
			options: [
				databaseOption('owner', string('x')),
				databaseOption('connection_limit', integer(5)),
				databaseOption('is_template', string('true')),
				databaseOption('locale', string('C')),
				databaseOption('template', null),
				databaseOption('encoding', string('UTF8')),
				databaseOption('tablespace', string('t')),
				databaseOption('location', string('l')),
				databaseOption('oid', { kind: 'numericLiteral', value: '1.5' }),
			],
		},
	);
	assertSameAst([
		"CREATE DATABASE d is_template = 'true'",
		'CREATE DATABASE d WITH IS_TEMPLATE true',
		'CREATE DATABASE d is_template "true"',
	]);
	assert.deepStrictEqual(statementData('ALTER DATABASE d WITH ALLOW_CONNECTIONS false'), {
		kind: 'alterDatabase',
		name: 'd',
		options: [databaseOption('allow_connections', string('false'))],
	});
	assertSameAst([
		'ALTER DATABASE d SET TABLESPACE t',
		'ALTER DATABASE d TABLESPACE t',
		'ALTER DATABASE d WITH TABLESPACE = t',
	]);
	assert.deepStrictEqual(statementData('ALTER DATABASE d REFRESH COLLATION VERSION'), {
		kind: 'alterDatabaseRefreshCollation',
		name: 'd',
	});
});

test('ALTER DATABASE SET and DROP DATABASE', () => {
	assert.deepStrictEqual(statementData("ALTER DATABASE d SET x TO 'y'"), {
		kind: 'alterDatabaseSetting',
		name: 'd',
		setting: { kind: 'setValue', name: ['x'], values: [string('y')] },
	});
	assert.deepStrictEqual(statementData('ALTER DATABASE d RESET ALL'), {
		kind: 'alterDatabaseSetting',
		name: 'd',
		setting: { kind: 'resetAllSettings' },
	});
	assert.deepStrictEqual(statementData('DROP DATABASE IF EXISTS d WITH (FORCE)'), {
		kind: 'dropDatabase',
		name: 'd',
		hasIfExists: true,
		isForced: true,
	});
	assert.deepStrictEqual(statementData('DROP DATABASE d'), {
		kind: 'dropDatabase',
		name: 'd',
		hasIfExists: false,
		isForced: false,
	});
	assertSameAst(['DROP DATABASE d WITH (FORCE)', 'DROP DATABASE d (FORCE)']);
});

test('tablespaces', () => {
	assert.deepStrictEqual(statementData("CREATE TABLESPACE ts OWNER r LOCATION '/data' WITH (seq_page_cost = 2)"), {
		kind: 'createTablespace',
		name: 'ts',
		owner: role('r'),
		location: '/data',
		options: [option('seq_page_cost', integer(2))],
	});
	assert.deepStrictEqual(statementData("CREATE TABLESPACE ts LOCATION ''"), {
		kind: 'createTablespace',
		name: 'ts',
		owner: null,
		location: '',
		options: [],
	});
	assert.deepStrictEqual(statementData('ALTER TABLESPACE ts SET (random_page_cost = 1.5)'), {
		kind: 'alterTablespace',
		name: 'ts',
		action: 'set',
		options: [option('random_page_cost', { kind: 'numericLiteral', value: '1.5' })],
	});
	assert.deepStrictEqual(statementData('ALTER TABLESPACE ts RESET (random_page_cost)'), {
		kind: 'alterTablespace',
		name: 'ts',
		action: 'reset',
		options: [option('random_page_cost', null)],
	});
	assert.deepStrictEqual(statementData('DROP TABLESPACE IF EXISTS ts'), {
		kind: 'dropTablespace',
		name: 'ts',
		hasIfExists: true,
	});
	assert.deepStrictEqual(statementData('DROP TABLESPACE ts'), {
		kind: 'dropTablespace',
		name: 'ts',
		hasIfExists: false,
	});
});

const table = (name: string[], fields: Record<string, unknown> = {}) => ({
	kind: 'publicationTable',
	name,
	isOnly: false,
	columns: [],
	where: null,
	...fields,
});
const schema = (name: string | null) => ({ kind: 'publicationSchema', name });

test('publication objects take the kind of the entry before them', () => {
	assert.deepStrictEqual(
		statementData(
			'CREATE PUBLICATION p FOR TABLE a (x) WHERE (x > 1), s.b, ONLY c, d *, e (y), TABLES IN SCHEMA f, g, CURRENT_SCHEMA, TABLE h WITH (publish = insert)',
		),
		{
			kind: 'createPublication',
			name: 'p',
			objects: [
				table(['a'], { columns: ['x'], where: binary('>', column('x'), integer(1)) }),
				table(['s', 'b']),
				table(['c'], { isOnly: true }),
				table(['d']),
				table(['e'], { columns: ['y'] }),
				schema('f'),
				schema('g'),
				schema(null),
				table(['h']),
			],
			options: [option('publish', type(['insert']))],
		},
	);
	assertSameAst([
		'CREATE PUBLICATION p FOR TABLE a, b',
		'CREATE PUBLICATION p FOR TABLE a, TABLE b',
		'CREATE PUBLICATION p FOR TABLE a *, b',
	]);
	assertSameAst([
		'CREATE PUBLICATION p FOR TABLES IN SCHEMA a, CURRENT_SCHEMA',
		'CREATE PUBLICATION p FOR TABLES IN SCHEMA a, TABLES IN SCHEMA CURRENT_SCHEMA',
	]);
	assert.deepStrictEqual(statementData('CREATE PUBLICATION p FOR TABLE ONLY (a)'), {
		kind: 'createPublication',
		name: 'p',
		objects: [table(['a'], { isOnly: true })],
		options: [],
	});
});

test('publications for all tables and sequences', () => {
	assert.deepStrictEqual(
		statementData('CREATE PUBLICATION p FOR ALL TABLES EXCEPT (TABLE a, ONLY s.b, TABLE c), ALL SEQUENCES'),
		{
			kind: 'createPublication',
			name: 'p',
			objects: [{
				kind: 'publicationAllTables',
				exceptTables: [table(['a']), table(['s', 'b'], { isOnly: true }), table(['c'])],
			}, { kind: 'publicationAllSequences' }],
			options: [],
		},
	);
	assert.deepStrictEqual(statementData('CREATE PUBLICATION p'), {
		kind: 'createPublication',
		name: 'p',
		objects: [],
		options: [],
	});
	assert.deepStrictEqual(statementData('ALTER PUBLICATION p SET ALL TABLES'), {
		kind: 'alterPublication',
		name: 'p',
		action: 'set',
		objects: [{ kind: 'publicationAllTables', exceptTables: [] }],
		options: [],
	});
});

test('ALTER PUBLICATION forms', () => {
	assert.deepStrictEqual(statementData("ALTER PUBLICATION p SET (publish = 'update')"), {
		kind: 'alterPublication',
		name: 'p',
		action: 'setOptions',
		objects: [],
		options: [option('publish', string('update'))],
	});
	assert.deepStrictEqual(statementData('ALTER PUBLICATION p ADD TABLE a, TABLES IN SCHEMA s'), {
		kind: 'alterPublication',
		name: 'p',
		action: 'add',
		objects: [table(['a']), schema('s')],
		options: [],
	});
	assert.deepStrictEqual(statementData('ALTER PUBLICATION p SET TABLE a'), {
		kind: 'alterPublication',
		name: 'p',
		action: 'set',
		objects: [table(['a'])],
		options: [],
	});
	assert.deepStrictEqual(statementData('ALTER PUBLICATION p DROP TABLES IN SCHEMA s, t'), {
		kind: 'alterPublication',
		name: 'p',
		action: 'drop',
		objects: [schema('s'), schema('t')],
		options: [],
	});
});

function subscription(fields: Record<string, unknown>) {
	return {
		kind: 'alterSubscription',
		name: 's',
		action: 'setOptions',
		connection: null,
		server: null,
		publications: [],
		options: [],
		...fields,
	};
}

test('CREATE SUBSCRIPTION and DROP SUBSCRIPTION', () => {
	assert.deepStrictEqual(
		statementData("CREATE SUBSCRIPTION s CONNECTION 'host=x' PUBLICATION a, b WITH (enabled = false)"),
		{
			kind: 'createSubscription',
			name: 's',
			server: null,
			connection: 'host=x',
			publications: ['a', 'b'],
			options: [option('enabled', { kind: 'keywordArgument', keyword: 'false' })],
		},
	);
	assert.deepStrictEqual(statementData('CREATE SUBSCRIPTION s SERVER v PUBLICATION a'), {
		kind: 'createSubscription',
		name: 's',
		server: 'v',
		connection: null,
		publications: ['a'],
		options: [],
	});
	assert.deepStrictEqual(statementData('DROP SUBSCRIPTION IF EXISTS s CASCADE'), {
		kind: 'dropSubscription',
		name: 's',
		hasIfExists: true,
		behavior: 'cascade',
	});
	assert.deepStrictEqual(statementData('DROP SUBSCRIPTION s'), {
		kind: 'dropSubscription',
		name: 's',
		hasIfExists: false,
		behavior: 'restrict',
	});
});

test('ALTER SUBSCRIPTION forms', () => {
	const enabled = [option('enabled', { kind: 'keywordArgument', keyword: 'false' })];
	assert.deepStrictEqual(
		statementData('ALTER SUBSCRIPTION s SET (enabled = false)'),
		subscription({ options: enabled }),
	);
	assert.deepStrictEqual(
		statementData("ALTER SUBSCRIPTION s CONNECTION 'c'"),
		subscription({ action: 'connection', connection: 'c' }),
	);
	assert.deepStrictEqual(
		statementData('ALTER SUBSCRIPTION s SERVER v'),
		subscription({ action: 'server', server: 'v' }),
	);
	assert.deepStrictEqual(
		statementData('ALTER SUBSCRIPTION s REFRESH PUBLICATION WITH (enabled = false)'),
		subscription({ action: 'refreshPublication', options: enabled }),
	);
	assert.deepStrictEqual(
		statementData('ALTER SUBSCRIPTION s REFRESH SEQUENCES'),
		subscription({ action: 'refreshSequences' }),
	);
	assert.deepStrictEqual(
		statementData('ALTER SUBSCRIPTION s ADD PUBLICATION a, b'),
		subscription({ action: 'addPublication', publications: ['a', 'b'] }),
	);
	assert.deepStrictEqual(
		statementData('ALTER SUBSCRIPTION s DROP PUBLICATION a WITH (enabled = false)'),
		subscription({ action: 'dropPublication', publications: ['a'], options: enabled }),
	);
	assert.deepStrictEqual(
		statementData('ALTER SUBSCRIPTION s SET PUBLICATION a'),
		subscription({ action: 'setPublication', publications: ['a'] }),
	);
	assert.deepStrictEqual(statementData('ALTER SUBSCRIPTION s ENABLE'), subscription({ action: 'enable' }));
	assert.deepStrictEqual(statementData('ALTER SUBSCRIPTION s DISABLE'), subscription({ action: 'disable' }));
	assert.deepStrictEqual(
		statementData("ALTER SUBSCRIPTION s SKIP (lsn = '0/1')"),
		subscription({ action: 'skip', options: [option('lsn', string('0/1'))] }),
	);
});

const wrapperFunction = (name: string[] | null) => ({ kind: 'foreignDataWrapperFunction', function: name });

test('foreign data wrappers', () => {
	assert.deepStrictEqual(
		statementData("CREATE FOREIGN DATA WRAPPER w HANDLER s.h VALIDATOR v NO CONNECTION OPTIONS (a '1')"),
		{
			kind: 'createForeignDataWrapper',
			name: 'w',
			handler: wrapperFunction(['s', 'h']),
			validator: wrapperFunction(['v']),
			connection: wrapperFunction(null),
			options: [option('a', string('1'))],
		},
	);
	assert.deepStrictEqual(statementData('CREATE FOREIGN DATA WRAPPER w'), {
		kind: 'createForeignDataWrapper',
		name: 'w',
		handler: null,
		validator: null,
		connection: null,
		options: [],
	});
	assert.deepStrictEqual(
		statementData("ALTER FOREIGN DATA WRAPPER w NO HANDLER CONNECTION c OPTIONS (ADD a '1', DROP b)"),
		{
			kind: 'alterForeignDataWrapper',
			name: 'w',
			handler: wrapperFunction(null),
			validator: null,
			connection: wrapperFunction(['c']),
			options: [change('add', 'a', '1'), change('drop', 'b', null)],
		},
	);
	assert.deepStrictEqual(statementData('ALTER FOREIGN DATA WRAPPER w NO VALIDATOR'), {
		kind: 'alterForeignDataWrapper',
		name: 'w',
		handler: null,
		validator: wrapperFunction(null),
		connection: null,
		options: [],
	});
	for (
		const [functions, words] of [
			['HANDLER a NO HANDLER', 'HANDLER'],
			['VALIDATOR a VALIDATOR b', 'VALIDATOR'],
			['NO CONNECTION NO CONNECTION', 'CONNECTION'],
		]
	) {
		assert.throws(() => ast(`CREATE FOREIGN DATA WRAPPER w ${functions}`), {
			name: 'AstBuildError',
			message: `The statement repeats ${words}, which the server rejects, so it has no AST.`,
		});
	}
	assertSameAst(["ALTER FOREIGN DATA WRAPPER w OPTIONS (a '1')", "ALTER FOREIGN DATA WRAPPER w OPTIONS (ADD a '1')"]);
});

test('foreign servers', () => {
	assert.deepStrictEqual(
		statementData("CREATE SERVER IF NOT EXISTS s TYPE 't' VERSION '1' FOREIGN DATA WRAPPER w OPTIONS (host 'h')"),
		{
			kind: 'createForeignServer',
			name: 's',
			hasIfNotExists: true,
			serverType: 't',
			version: '1',
			wrapper: 'w',
			options: [option('host', string('h'))],
		},
	);
	assertSameAst(['CREATE SERVER s FOREIGN DATA WRAPPER w', 'CREATE SERVER s VERSION NULL FOREIGN DATA WRAPPER w']);
	assert.deepStrictEqual(statementData("ALTER SERVER s VERSION NULL OPTIONS (SET a 'b', DROP c, d 'e')"), {
		kind: 'alterForeignServer',
		name: 's',
		hasVersion: true,
		version: null,
		options: [change('set', 'a', 'b'), change('drop', 'c', null), change('add', 'd', 'e')],
	});
	assert.deepStrictEqual(statementData("ALTER SERVER s VERSION '2'"), {
		kind: 'alterForeignServer',
		name: 's',
		hasVersion: true,
		version: '2',
		options: [],
	});
	assert.deepStrictEqual(statementData('ALTER SERVER s OPTIONS (DROP a)'), {
		kind: 'alterForeignServer',
		name: 's',
		hasVersion: false,
		version: null,
		options: [change('drop', 'a', null)],
	});
});

test('CREATE FOREIGN TABLE with columns and as a partition', () => {
	const statement = statementData(
		"CREATE FOREIGN TABLE IF NOT EXISTS s.ft (a int OPTIONS (c 'x'), CHECK (a > 0)) INHERITS (p) SERVER v OPTIONS (t 'u')",
	) as { columns: { name: string }[]; constraints: { kind: string }[] };
	assert.deepStrictEqual({
		...statement,
		columns: statement.columns.map((item) => item.name),
		constraints: statement.constraints.map((item) => item.kind),
	}, {
		kind: 'createForeignTable',
		name: ['s', 'ft'],
		hasIfNotExists: true,
		columns: ['a'],
		constraints: ['checkConstraint'],
		likes: [],
		inherits: [['p']],
		partitionOf: null,
		partitionBound: null,
		server: 'v',
		options: [option('t', string('u'))],
	});
	const partition = statementData(
		'CREATE FOREIGN TABLE IF NOT EXISTS fp PARTITION OF p (a WITH OPTIONS NOT NULL) FOR VALUES IN (1) SERVER v',
	) as Record<string, unknown>;
	assert.deepStrictEqual({ ...partition, columns: (partition.columns as unknown[]).length }, {
		kind: 'createForeignTable',
		name: ['fp'],
		hasIfNotExists: true,
		columns: 1,
		constraints: [],
		likes: [],
		inherits: [],
		partitionOf: ['p'],
		partitionBound: { kind: 'listPartitionBound', values: [integer(1)] },
		server: 'v',
		options: [],
	});
	assert.deepStrictEqual(
		(statementData('CREATE FOREIGN TABLE fp PARTITION OF p DEFAULT SERVER v') as { columns: unknown }).columns,
		[],
	);
	assert.deepStrictEqual(statementData('CREATE FOREIGN TABLE ft () SERVER v'), {
		kind: 'createForeignTable',
		name: ['ft'],
		hasIfNotExists: false,
		columns: [],
		constraints: [],
		likes: [],
		inherits: [],
		partitionOf: null,
		partitionBound: null,
		server: 'v',
		options: [],
	});
});

test('IMPORT FOREIGN SCHEMA', () => {
	assert.deepStrictEqual(
		statementData("IMPORT FOREIGN SCHEMA r LIMIT TO (ONLY a, b) FROM SERVER s INTO l OPTIONS (x 'y')"),
		{
			kind: 'importForeignSchema',
			remoteSchema: 'r',
			qualification: 'limitTo',
			tables: [relation(['a'], { isOnly: true }), relation(['b'])],
			server: 's',
			localSchema: 'l',
			options: [option('x', string('y'))],
		},
	);
	assert.deepStrictEqual(
		(statementData('IMPORT FOREIGN SCHEMA r EXCEPT (a) FROM SERVER s INTO l') as { qualification: unknown })
			.qualification,
		'except',
	);
	assert.deepStrictEqual(statementData('IMPORT FOREIGN SCHEMA r FROM SERVER s INTO l'), {
		kind: 'importForeignSchema',
		remoteSchema: 'r',
		qualification: 'all',
		tables: [],
		server: 's',
		localSchema: 'l',
		options: [],
	});
});

test('user mappings', () => {
	assert.deepStrictEqual(statementData("CREATE USER MAPPING IF NOT EXISTS FOR r SERVER s OPTIONS (user 'u')"), {
		kind: 'createUserMapping',
		user: role('r'),
		server: 's',
		hasIfNotExists: true,
		options: [option('user', string('u'))],
	});
	assertSameAst(['CREATE USER MAPPING FOR USER SERVER s', 'CREATE USER MAPPING FOR CURRENT_USER SERVER s']);
	assert.deepStrictEqual(statementData("ALTER USER MAPPING FOR PUBLIC SERVER s OPTIONS (SET password 'p')"), {
		kind: 'alterUserMapping',
		user: special('public'),
		server: 's',
		options: [change('set', 'password', 'p')],
	});
	assert.deepStrictEqual(statementData('DROP USER MAPPING IF EXISTS FOR USER SERVER s'), {
		kind: 'dropUserMapping',
		user: special('currentUser'),
		server: 's',
		hasIfExists: true,
	});
	assert.deepStrictEqual(statementData('DROP USER MAPPING FOR r SERVER s'), {
		kind: 'dropUserMapping',
		user: role('r'),
		server: 's',
		hasIfExists: false,
	});
});

test('SECURITY LABEL on every object form', () => {
	const label = (text: string): unknown => {
		const statement = statementData(`SECURITY LABEL ON ${text} IS 'l'`) as { objectType: unknown; object: unknown };
		return [statement.objectType, statement.object];
	};
	assert.deepStrictEqual(statementData("SECURITY LABEL FOR 'p' ON TABLE s.t IS NULL"), {
		kind: 'securityLabel',
		provider: 'p',
		objectType: 'table',
		object: objectName(['s', 't']),
		label: null,
	});
	assert.deepStrictEqual(statementData("SECURITY LABEL FOR selinux ON ROLE r IS 'x'"), {
		kind: 'securityLabel',
		provider: 'selinux',
		objectType: 'role',
		object: objectName(['r']),
		label: 'x',
	});
	assert.deepStrictEqual(label('COLUMN t.c'), ['column', objectName(['t', 'c'])]);
	assert.deepStrictEqual(label('TYPE int'), ['type', type(['int4'])]);
	assert.deepStrictEqual(label('DOMAIN d'), ['domain', type(['d'])]);
	assert.deepStrictEqual(label('AGGREGATE a(*)'), ['aggregate', {
		kind: 'aggregateSignature',
		name: ['a'],
		parameters: [],
		orderedParameters: [],
	}]);
	assert.deepStrictEqual(label('FUNCTION f'), ['function', {
		kind: 'functionSignature',
		name: ['f'],
		parameters: null,
	}]);
	assert.deepStrictEqual(label('PROCEDURE f()'), ['procedure', {
		kind: 'functionSignature',
		name: ['f'],
		parameters: [],
	}]);
	assert.deepStrictEqual(label('ROUTINE f()'), ['routine', { kind: 'functionSignature', name: ['f'], parameters: [] }]);
	assert.deepStrictEqual(label('LARGE OBJECT 5'), ['largeObject', { kind: 'largeObjectReference', id: integer(5) }]);
	assertSameAst(["SECURITY LABEL FOR p ON SCHEMA s IS 'l'", "SECURITY LABEL FOR 'p' ON SCHEMA s IS 'l'"]);
	const object = (sql: string): unknown => (statementData(sql) as { object: unknown }).object;
	for (const text of ['TABLE s.t', 'COLUMN t.c', 'SCHEMA s', 'FUNCTION f(int)', 'LARGE OBJECT 5']) {
		assert.deepStrictEqual(object(`SECURITY LABEL ON ${text} IS 'l'`), object(`COMMENT ON ${text} IS 'l'`));
	}
});
