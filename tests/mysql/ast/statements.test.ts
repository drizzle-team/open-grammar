import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Block, CreateProcedure } from '../../../dialects/mysql/src/index.ts';
import { assertSameAst, ast, column, data, integer, statementData, string } from './helpers.ts';

/** The fields of the AST of a statement that the test names, as plain data. */
function fields(sql: string, ...names: string[]): unknown {
	const node = data(ast(sql)) as Record<string, unknown>;
	return Object.fromEntries(names.map((name) => [name, node[name]]));
}

const account = (user: string | null, host: string | null = null) => ({ kind: 'accountName', user, host });

test('the synonyms of data definition give one AST', () => {
	assertSameAst(['CREATE DATABASE d', 'CREATE SCHEMA d']);
	assertSameAst(['DROP TABLES t', 'DROP TABLE t', 'DROP TABLE t RESTRICT', 'DROP TABLE t CASCADE']);
	assertSameAst(['RENAME TABLE a TO b', 'RENAME TABLES a TO b']);
	assertSameAst(['TRUNCATE t', 'TRUNCATE TABLE t']);
	assertSameAst(['ALTER TABLE t ADD COLUMN a INT', 'ALTER TABLE t ADD a INT']);
	assertSameAst(['ALTER TABLE t RENAME TO u', 'ALTER TABLE t RENAME AS u', 'ALTER TABLE t RENAME u']);
	assertSameAst([
		"CREATE JSON DUALITY VIEW v AS SELECT JSON_DUALITY_OBJECT('a': x) FROM t",
		"CREATE JSON RELATIONAL DUALITY VIEW v AS SELECT JSON_DUALITY_OBJECT('a': x) FROM t",
	]);
});

test('DROP names its objects and their type, and DROP INDEX has its table', () => {
	assert.deepEqual(statementData('DROP TEMPORARY TABLE IF EXISTS a, db.b'), {
		kind: 'drop',
		hasIfExists: true,
		objectType: 'table',
		isTemporary: true,
		objects: [
			{ kind: 'objectName', name: ['a'] },
			{ kind: 'objectName', name: ['db', 'b'] },
		],
		isForced: false,
		options: [],
	});
	assert.deepEqual(fields('DROP UNDO TABLESPACE u', 'objectType'), { objectType: 'undoTablespace' });
	assert.deepEqual(fields("DROP SERVER 's'", 'objectType', 'objects'), {
		objectType: 'server',
		objects: [{ kind: 'objectName', name: ['s'] }],
	});
	assert.deepEqual(fields('DROP PROCEDURE IF EXISTS db.p', 'objectType', 'hasIfExists'), {
		objectType: 'procedure',
		hasIfExists: true,
	});
	assert.deepEqual(fields('DROP MASKING POLICY p', 'objectType'), { objectType: 'maskingPolicy' });
	assert.deepEqual(fields('DROP RESOURCE GROUP g FORCE', 'objectType', 'isForced'), {
		objectType: 'resourceGroup',
		isForced: true,
	});
	assert.deepEqual(fields('DROP INDEX i ON t LOCK = NONE', 'name', 'table'), { name: 'i', table: ['t'] });
});

test('a view has its modifiers, its query and its check option', () => {
	const view = fields(
		'CREATE OR REPLACE ALGORITHM = MERGE DEFINER = u@h SQL SECURITY INVOKER VIEW v (a) AS SELECT 1 WITH LOCAL CHECK OPTION',
		'name',
		'columns',
		'hasOrReplace',
		'algorithm',
		'definer',
		'security',
		'checkOption',
	);
	assert.deepEqual(view, {
		name: ['v'],
		columns: ['a'],
		hasOrReplace: true,
		algorithm: 'merge',
		definer: account('u', 'h'),
		security: 'invoker',
		checkOption: 'local',
	});
	assert.deepEqual(fields('ALTER VIEW v AS SELECT 1 WITH CHECK OPTION', 'kind', 'checkOption', 'isJsonDuality'), {
		kind: 'alterView',
		checkOption: 'cascaded',
		isJsonDuality: false,
	});
});

test('a JSON duality object holds its annotations and its pairs, and ABSENT ON NULL is a field of the call', () => {
	const view = ast(
		"CREATE JSON DUALITY VIEW v AS SELECT JSON_ARRAYAGG(JSON_DUALITY_OBJECT(WITH (INSERT, NO DELETE) '_id': c.id, 'n': (SELECT JSON_DUALITY_OBJECT(WITH NO UPDATE 'x': 1))) ABSENT ON NULL) FROM c",
	);
	assert.equal(view.kind, 'createView');
	const target = view.kind === 'createView' && view.query.kind === 'select' ? view.query.targets[0].expression : null;
	const call = data(target) as {
		name: string[];
		isAbsentOnNull: boolean;
		arguments: {
			kind: string;
			name: string;
			annotations: string[];
			pairs: { key: unknown; value: { kind: string } }[];
		}[];
	};
	assert.deepEqual([call.name, call.isAbsentOnNull], [['JSON_ARRAYAGG'], true]);
	const object = call.arguments[0];
	assert.deepEqual([object.kind, object.name, object.annotations], ['jsonDualityObject', 'JSON_DUALITY_OBJECT', [
		'insert',
		'noDelete',
	]]);
	assert.deepEqual(object.pairs[0], { kind: 'jsonDualityPair', key: string('_id'), value: column('c', 'id') });
	assert.deepEqual([object.pairs[1].key, object.pairs[1].value.kind], [string('n'), 'scalarSubquery']);
	const nested =
		(object.pairs[1].value as unknown as { query: { targets: { expression: { annotations: string[] } }[] } }).query
			.targets[0].expression;
	assert.deepEqual(nested.annotations, ['noUpdate']);
});

test('ALTER TABLE has its commands in the written order', () => {
	const actions = (data(
		ast(
			'ALTER TABLE t ADD COLUMN b INT FIRST, DROP PRIMARY KEY, ENGINE = InnoDB, ALTER a SET DEFAULT (1), RENAME COLUMN c TO d, ORDER BY a DESC',
		),
	) as { actions: { kind: string }[] }).actions;
	assert.deepEqual(
		actions.map((action) => action.kind),
		['addColumn', 'dropConstraint', 'definitionOption', 'alterColumnAttribute', 'renameColumn', 'alterOrderBy'],
	);
	assert.deepEqual(actions[1], { kind: 'dropConstraint', constraintType: 'primaryKey', name: null });
	assert.deepEqual(actions[3], {
		kind: 'alterColumnAttribute',
		column: 'a',
		action: 'setDefault',
		default: { kind: 'columnDefault', expression: integer(1), isExpression: true },
		policy: null,
	});
	assert.deepEqual(actions[5], {
		kind: 'alterOrderBy',
		items: [{ kind: 'sortItem', expression: column('a'), direction: 'desc' }],
	});
	assert.deepEqual(
		fields('ALTER TABLE t REORGANIZE PARTITION LOCAL p0 INTO (PARTITION p1 VALUES LESS THAN (5))', 'actions'),
		{
			actions: [
				{
					kind: 'reorganizePartition',
					isLocal: true,
					partitions: ['p0'],
					definitions: [{
						kind: 'partitionDefinition',
						name: 'p1',
						values: { kind: 'partitionValues', operator: 'lessThan', values: [integer(5)] },
						options: [],
						subpartitions: [],
					}],
				},
			],
		},
	);
	assert.deepEqual(fields('ALTER TABLE t DISCARD PARTITION ALL TABLESPACE', 'actions'), {
		actions: [{ kind: 'tablespaceAction', action: 'discard', partitions: [], isAllPartitions: true }],
	});
});

test('CREATE INDEX shares the fields of the other dialects and has its type and options', () => {
	assert.deepEqual(
		statementData("CREATE UNIQUE INDEX i USING BTREE ON t (a(10) DESC, (b + 1)) COMMENT 'x' INVISIBLE"),
		{
			kind: 'createIndex',
			isUnique: true,
			table: ['t'],
			elements: [
				{ kind: 'indexElement', column: 'a', expression: null, direction: 'desc', length: 10 },
				{
					kind: 'indexElement',
					column: null,
					expression: { kind: 'binaryExpression', operator: ['+'], left: column('b'), right: integer(1) },
					direction: null,
					length: null,
				},
			],
			method: 'btree',
			options: [{ kind: 'definitionOption', name: 'comment', value: string('x') }],
			parser: null,
			isVisible: false,
			name: 'i',
			indexType: null,
		},
	);
});

test('the last one of a repeated characteristic of a routine or a library counts, as in MySQL', () => {
	const routine =
		"CREATE PROCEDURE p() COMMENT 'x' COMMENT 'y' DETERMINISTIC NOT DETERMINISTIC NO SQL READS SQL DATA SQL SECURITY DEFINER SQL SECURITY INVOKER SELECT 1";
	assert.deepEqual(fields(routine, 'comment', 'isDeterministic', 'dataAccess', 'security'), {
		comment: string('y'),
		isDeterministic: false,
		dataAccess: 'readsSqlData',
		security: 'invoker',
	});
	const { language, libraries } = ast(
		"CREATE PROCEDURE p() LANGUAGE SQL LANGUAGE JAVASCRIPT USING (l) USING (m) AS 'f'",
	) as CreateProcedure;
	assert.deepEqual([language, libraries.map(({ name }) => name)], ['JAVASCRIPT', [['m']]]);
	assert.deepEqual(
		fields("CREATE LIBRARY l COMMENT 'x' COMMENT 'y' LANGUAGE JAVASCRIPT LANGUAGE WASM AS 'f'", 'comment', 'language'),
		{ comment: string('y'), language: 'WASM' },
	);
});

test('a procedure has its parameters, its characteristics and a body whose names of variables are local variables', () => {
	const procedure = ast(
		"CREATE DEFINER = CURRENT_USER PROCEDURE p(IN a INT, OUT b VARCHAR(10) CHARSET latin1 COLLATE latin1_bin) COMMENT 'c' NOT DETERMINISTIC l: BEGIN DECLARE x INT DEFAULT a; SET x = a + 1; SELECT x, y INTO x FROM t LIMIT x; LEAVE l; END l",
	) as CreateProcedure;
	assert.deepEqual(data(procedure.definer), account(null));
	assert.deepEqual(data(procedure.parameters[1]), {
		kind: 'routineParameter',
		mode: 'out',
		name: 'b',
		type: {
			kind: 'typeName',
			name: 'varchar',
			length: 10,
			scale: null,
			isUnsigned: false,
			isZerofill: false,
			characterSet: 'latin1',
			isBinary: false,
			values: [],
			isArray: false,
		},
		collation: 'latin1_bin',
	});
	assert.deepEqual([
		data(procedure.comment),
		procedure.isDeterministic,
		procedure.dataAccess,
		procedure.security,
		procedure.libraries,
	], [string('c'), false, null, null, []]);
	const body = procedure.body as Block;
	assert.equal(body.label, 'l');
	assert.deepEqual(data(body.declarations[0]), {
		kind: 'declareVariables',
		names: ['x'],
		type: data(procedure.parameters[0].type),
		collation: null,
		default: { kind: 'localVariable', name: 'a' },
	});
	const local = (name: string) => ({ kind: 'localVariable', name });
	assert.deepEqual(data(body.statements[0]), {
		kind: 'setVariables',
		assignments: [{
			kind: 'variableSetting',
			variable: local('x'),
			value: { kind: 'binaryExpression', operator: ['+'], left: local('a'), right: integer(1) },
		}],
	});
	const select = data(body.statements[1]) as { targets: { expression: unknown }[]; into: unknown; limit: unknown };
	assert.deepEqual([select.targets[0].expression, select.targets[1].expression, select.into, select.limit], [
		local('x'),
		column('y'),
		{ kind: 'intoVariables', variables: [local('x')] },
		local('x'),
	]);
	assert.deepEqual(data(body.statements[2]), { kind: 'labelJump', jump: 'leave', label: 'l' });
	// A name that the body does not declare is a system variable in SET and a column in a query.
	assert.deepEqual(
		(data(ast('CREATE PROCEDURE p() SET autocommit = 0')) as { body: { assignments: { variable: unknown }[] } }).body
			.assignments[0].variable,
		{ kind: 'settingVariable', scope: null, name: ['autocommit'] },
	);
});

test('the characteristics of a routine are its fields', () => {
	const characteristics = ['comment', 'language', 'isDeterministic', 'dataAccess', 'security', 'libraries'];
	assert.deepEqual(
		fields("ALTER PROCEDURE p SQL SECURITY INVOKER READS SQL DATA COMMENT 'c' LANGUAGE SQL", ...characteristics),
		{
			comment: string('c'),
			language: 'SQL',
			isDeterministic: null,
			dataAccess: 'readsSqlData',
			security: 'invoker',
			libraries: [],
		},
	);
	assert.deepEqual(
		fields(
			'CREATE FUNCTION f() RETURNS INT DETERMINISTIC LANGUAGE JAVASCRIPT USING (l AS a, d.m) AS $$ return 1 $$',
			...characteristics,
		),
		{
			comment: null,
			language: 'JAVASCRIPT',
			isDeterministic: true,
			dataAccess: null,
			security: null,
			libraries: [
				{ kind: 'libraryReference', name: ['l'], alias: 'a' },
				{ kind: 'libraryReference', name: ['d', 'm'], alias: null },
			],
		},
	);
	assert.deepEqual(fields('ALTER PROCEDURE p NO SQL CONTAINS SQL NO SQL', 'dataAccess'), { dataAccess: 'noSql' });
	assert.deepEqual(
		fields("CREATE LIBRARY l COMMENT 'c' LANGUAGE JAVASCRIPT AS $$ x $$", 'language', 'comment', 'body'),
		{ language: 'JAVASCRIPT', comment: string('c'), body: string(' x ') },
	);
	assertSameAst(["ALTER FUNCTION f NO SQL COMMENT 'c'", "ALTER FUNCTION f COMMENT 'c' NO SQL"]);
});

test('the flow control of a body nests as the text writes it', () => {
	const procedure = ast(
		'CREATE PROCEDURE p() BEGIN DECLARE x INT; IF x > 1 THEN SELECT 1; ELSEIF x < 0 THEN SELECT 2; ELSE SELECT 3; END IF; CASE x WHEN 1 THEN SELECT 4; END CASE; w: WHILE x < 3 DO SET x = x + 1; END WHILE w; REPEAT SET x = x - 1; UNTIL x = 0 END REPEAT; END',
	) as CreateProcedure;
	const statements = (procedure.body as Block).statements;
	assert.deepEqual(
		statements.map((statement) => statement.kind),
		['ifStatement', 'caseStatement', 'whileStatement', 'repeatStatement'],
	);
	const ifStatement = data(statements[0]) as { branches: { condition: unknown }[]; otherwise: unknown[] };
	assert.deepEqual([ifStatement.branches.length, ifStatement.otherwise.length], [2, 1]);
	assert.deepEqual((data(statements[2]) as { label: string }).label, 'w');
	const handler = ast(
		"CREATE PROCEDURE p() BEGIN DECLARE c CONDITION FOR SQLSTATE VALUE '42000'; DECLARE EXIT HANDLER FOR c, 1051, SQLWARNING, NOT FOUND, SQLEXCEPTION BEGIN END; END",
	) as CreateProcedure;
	assert.deepEqual(data((handler.body as Block).declarations), [
		{ kind: 'declareCondition', name: 'c', condition: { kind: 'sqlStateCondition', sqlState: '42000' } },
		{
			kind: 'declareHandler',
			action: 'exit',
			conditions: [
				{ kind: 'namedCondition', name: 'c' },
				{ kind: 'errorCondition', code: 1051 },
				{ kind: 'conditionClass', conditionClass: 'sqlWarning' },
				{ kind: 'conditionClass', conditionClass: 'notFound' },
				{ kind: 'conditionClass', conditionClass: 'sqlException' },
			],
			statement: { kind: 'block', label: null, declarations: [], statements: [] },
		},
	]);
});

test('triggers, events, functions and libraries have their parts', () => {
	assert.deepEqual(
		fields(
			'CREATE TRIGGER g BEFORE UPDATE ON t FOR EACH ROW FOLLOWS h SET NEW.a = OLD.a + 1, @n = NEW.b',
			'timing',
			'event',
			'table',
			'order',
			'body',
		),
		{
			timing: 'before',
			event: 'update',
			table: ['t'],
			order: { kind: 'triggerOrder', order: 'follows', trigger: 'h' },
			body: {
				kind: 'setVariables',
				assignments: [
					{
						kind: 'variableSetting',
						variable: column('NEW', 'a'),
						value: { kind: 'binaryExpression', operator: ['+'], left: column('OLD', 'a'), right: integer(1) },
					},
					{ kind: 'variableSetting', variable: { kind: 'userVariable', name: 'n' }, value: column('NEW', 'b') },
				],
			},
		},
	);
	// Outside a trigger, `x.y` in SET is a variable of a component.
	assert.deepEqual((data(ast('SET new.a = 1')) as { assignments: { variable: unknown }[] }).assignments[0].variable, {
		kind: 'settingVariable',
		scope: null,
		name: ['new', 'a'],
	});
	assert.deepEqual(
		fields(
			"CREATE EVENT e ON SCHEDULE EVERY 1 HOUR STARTS '2026-01-01' ON COMPLETION NOT PRESERVE DISABLE ON SLAVE COMMENT 'c' DO DELETE FROM t",
			'schedule',
			'isPreserved',
			'status',
		),
		{
			schedule: { kind: 'eventEvery', interval: integer(1), unit: 'hour', starts: string('2026-01-01'), ends: null },
			isPreserved: false,
			status: 'disableOnReplica',
		},
	);
	assertSameAst([
		'CREATE EVENT e ON SCHEDULE AT NOW() DO SELECT 1',
		'CREATE EVENT e ON SCHEDULE AT NOW() ON COMPLETION NOT PRESERVE ENABLE DO SELECT 1',
	]);
	assert.deepEqual(fields('ALTER EVENT e ENABLE', 'isPreserved', 'status', 'schedule'), {
		isPreserved: null,
		status: 'enable',
		schedule: null,
	});
	assert.deepEqual(
		fields("CREATE AGGREGATE FUNCTION f RETURNS STRING SONAME 'f.so'", 'kind', 'isAggregate', 'returnType', 'library'),
		{ kind: 'createLoadableFunction', isAggregate: true, returnType: 'string', library: string('f.so') },
	);
	assert.deepEqual(
		fields('CREATE FUNCTION f(a INT) RETURNS INT LANGUAGE JAVASCRIPT AS $$ return a $$', 'returnType', 'body'),
		{
			returnType: {
				kind: 'typeName',
				name: 'int',
				length: null,
				scale: null,
				isUnsigned: false,
				isZerofill: false,
				characterSet: null,
				isBinary: false,
				values: [],
				isArray: false,
			},
			body: string(' return a '),
		},
	);
});

test('accounts, privileges and roles have their parts', () => {
	assert.deepEqual(
		fields(
			"CREATE USER IF NOT EXISTS 'a'@'%' IDENTIFIED WITH p BY 'x' AND IDENTIFIED BY RANDOM PASSWORD DEFAULT ROLE r REQUIRE SSL WITH MAX_QUERIES_PER_HOUR 3 ACCOUNT LOCK",
			'users',
			'defaultRoles',
			'tlsRequirement',
			'options',
		),
		{
			users: [
				{
					kind: 'userSpecification',
					account: account('a', '%'),
					identification: {
						kind: 'identification',
						plugin: 'p',
						password: string('x'),
						isRandomPassword: false,
						hash: null,
					},
					additionalFactors: [{
						kind: 'identification',
						plugin: null,
						password: null,
						isRandomPassword: true,
						hash: null,
					}],
					initialAuthentication: null,
					currentPassword: null,
					secondaryPassword: null,
					factorActions: [],
				},
			],
			defaultRoles: [account('r')],
			tlsRequirement: { kind: 'tlsRequirement', requirement: 'ssl', options: [] },
			options: [
				{ kind: 'accountOption', name: 'maxQueriesPerHour', value: 3 },
				{ kind: 'accountOption', name: 'account', value: 'lock' },
			],
		},
	);
	const user = (sql: string) => (statementData(sql) as { users: Record<string, unknown>[] }).users[0];
	const changed = user("ALTER USER u IDENTIFIED BY 'new' REPLACE 'old' RETAIN CURRENT PASSWORD");
	assert.deepEqual([changed.identification, changed.currentPassword, changed.secondaryPassword], [
		{ kind: 'identification', plugin: null, password: string('new'), isRandomPassword: false, hash: null },
		string('old'),
		'retainCurrent',
	]);
	assert.deepEqual(user('ALTER USER u DROP 2 FACTOR DROP 3 FACTOR').factorActions, [
		{ kind: 'factorChange', action: 'drop', factor: 2, identification: null },
		{ kind: 'factorChange', action: 'drop', factor: 3, identification: null },
	]);
	assert.deepEqual(
		statementData('GRANT SELECT (a), ALL PRIVILEGES, backup_admin ON TABLE db.* TO u@h WITH GRANT OPTION'),
		{
			kind: 'grantPrivileges',
			privileges: [
				{ kind: 'privilege', name: 'SELECT', columns: ['a'] },
				{ kind: 'privilege', name: 'ALL', columns: [] },
				{ kind: 'privilege', name: 'BACKUP_ADMIN', columns: [] },
			],
			target: { kind: 'privilegeTarget', objectType: 'table', level: 'database', database: 'db', name: null },
			grantees: [account('u', 'h')],
			hasGrantOption: true,
			grantAs: null,
		},
	);
	assert.deepEqual(fields('GRANT r1, r2 TO u WITH ADMIN OPTION', 'kind', 'roles', 'hasAdminOption'), {
		kind: 'grantRoles',
		roles: [account('r1'), account('r2')],
		hasAdminOption: true,
	});
	assert.deepEqual(fields('REVOKE ALL, GRANT OPTION FROM u', 'kind', 'target'), {
		kind: 'revokePrivileges',
		target: null,
	});
	assert.deepEqual(fields('SET ROLE ALL EXCEPT r', 'roles'), {
		roles: { kind: 'roleSelection', selection: 'allExcept', roles: [account('r')] },
	});
	assert.deepEqual(fields('GRANT SELECT ON *.* TO u', 'target'), {
		target: { kind: 'privilegeTarget', objectType: null, level: 'global', database: null, name: null },
	});
});

test('the statements of a session have their parts, and their synonyms give one AST', () => {
	assertSameAst(['BEGIN', 'BEGIN WORK', 'START TRANSACTION']);
	assertSameAst(['COMMIT', 'COMMIT WORK']);
	assertSameAst(['XA START 0x41', 'XA BEGIN 0x41']);
	assertSameAst(['DEALLOCATE PREPARE s', 'DROP PREPARE s']);
	assertSameAst(['LOCK TABLE t READ', 'LOCK TABLES t READ']);
	assertSameAst(['SET a := 1', 'SET a = 1']);
	assertSameAst(['SET LOCAL a = 1', 'SET SESSION a = 1', 'SET @@session.a = 1', 'SET @@local.a = 1']);
	assert.deepEqual(
		fields('START TRANSACTION READ ONLY, WITH CONSISTENT SNAPSHOT', 'hasConsistentSnapshot', 'isReadOnly'),
		{ hasConsistentSnapshot: true, isReadOnly: true },
	);
	assert.deepEqual(statementData('EXECUTE p USING @a, @b'), {
		kind: 'execute',
		name: 'p',
		parameters: [{ kind: 'userVariable', name: 'a' }, { kind: 'userVariable', name: 'b' }],
	});
	assert.deepEqual(fields('ROLLBACK AND NO CHAIN RELEASE', 'isChained', 'hasRelease'), {
		isChained: false,
		hasRelease: true,
	});
	assert.deepEqual(
		fields(
			'SET GLOBAL a = 1, @b = 2, PERSIST_ONLY c.d = DEFAULT, NAMES utf8mb4 COLLATE x, sql_mode = ON',
			'assignments',
		),
		{
			assignments: [
				{
					kind: 'variableSetting',
					variable: { kind: 'settingVariable', scope: 'global', name: ['a'] },
					value: integer(1),
				},
				{ kind: 'variableSetting', variable: { kind: 'userVariable', name: 'b' }, value: integer(2) },
				{
					kind: 'variableSetting',
					variable: { kind: 'settingVariable', scope: 'persistOnly', name: ['c', 'd'] },
					value: { kind: 'default' },
				},
				{ kind: 'setNames', characterSet: 'utf8mb4', collation: 'x' },
				{
					kind: 'variableSetting',
					variable: { kind: 'settingVariable', scope: null, name: ['sql_mode'] },
					value: column('ON'),
				},
			],
		},
	);
	assert.deepEqual(
		fields(
			"SET PASSWORD FOR u = 'x' REPLACE 'y' RETAIN CURRENT PASSWORD",
			'account',
			'password',
			'currentPassword',
			'isRetainingCurrent',
		),
		{ account: account('u'), password: string('x'), currentPassword: string('y'), isRetainingCurrent: true },
	);
	assert.deepEqual(fields('HANDLER t READ i >= (1, 2) WHERE a LIMIT 3', 'index', 'position', 'values', 'limit'), {
		index: 'i',
		position: '>=',
		values: [integer(1), integer(2)],
		limit: integer(3),
	});
	assert.deepEqual(fields('CALL db.p', 'name', 'arguments'), { name: ['db', 'p'], arguments: [] });
	assert.deepEqual(
		fields(
			"LOAD DATA LOCAL INFILE 'f' REPLACE INTO TABLE t COLUMNS TERMINATED BY ',' IGNORE 1 LINES (a, @b) SET c = @b",
			'isLocal',
			'duplicates',
			'options',
			'ignoreLines',
			'columns',
		),
		{
			isLocal: true,
			duplicates: 'replace',
			options: [{ kind: 'exportOption', clause: 'fields', option: 'terminatedBy', value: string(',') }],
			ignoreLines: { kind: 'ignoreLines', count: 1, unit: 'lines' },
			columns: [column('a'), { kind: 'userVariable', name: 'b' }],
		},
	);
});

test('SHOW is a few general nodes, and its synonyms give one AST', () => {
	assertSameAst(['SHOW DATABASES', 'SHOW SCHEMAS']);
	assertSameAst(['SHOW COLUMNS FROM t FROM db', 'SHOW COLUMNS FROM db.t', 'SHOW FIELDS IN db.t']);
	assertSameAst(['SHOW INDEX FROM t', 'SHOW INDEXES FROM t', 'SHOW KEYS IN t']);
	assertSameAst(['SHOW BINARY LOGS', 'SHOW MASTER LOGS']);
	assertSameAst(['SHOW REPLICA STATUS', 'SHOW SLAVE STATUS']);
	assertSameAst(['SHOW LOCAL STATUS', 'SHOW SESSION STATUS']);
	assertSameAst(['SHOW ENGINES', 'SHOW STORAGE ENGINES']);
	assert.deepEqual(statementData("SHOW FULL TABLES FROM d LIKE 'a%'"), {
		kind: 'show',
		object: 'tables',
		scope: null,
		isFull: true,
		isExtended: false,
		name: null,
		database: 'd',
		like: string('a%'),
		where: null,
		channel: null,
	});
	assert.deepEqual(statementData('SHOW CREATE USER u'), {
		kind: 'showCreate',
		objectType: 'user',
		hasIfNotExists: false,
		name: null,
		account: account('u'),
	});
	assert.deepEqual(statementData('SHOW COUNT(*) WARNINGS'), {
		kind: 'showDiagnostics',
		diagnostics: 'warnings',
		isCount: true,
		limit: null,
		offset: null,
	});
	assert.deepEqual(statementData('SHOW PROFILE BLOCK IO, CPU FOR QUERY 2'), {
		kind: 'showProfile',
		types: ['blockIo', 'cpu'],
		queryId: 2,
		limit: null,
		offset: null,
	});
	assert.deepEqual(statementData("DESC t 'a%'"), { kind: 'describe', table: ['t'], column: 'a%' });
});

test('EXPLAIN has its options, and DESCRIBE and DESC are EXPLAIN', () => {
	assertSameAst(['EXPLAIN SELECT 1', 'DESCRIBE SELECT 1', 'DESC SELECT 1']);
	assert.deepEqual(
		fields('EXPLAIN ANALYZE FORMAT = JSON INTO @p FOR SCHEMA d SELECT 1', 'isAnalyze', 'format', 'into', 'schema'),
		{ isAnalyze: true, format: 'JSON', into: { kind: 'userVariable', name: 'p' }, schema: 'd' },
	);
	assert.deepEqual(statementData('EXPLAIN FORMAT = TREE FOR CONNECTION 5'), {
		kind: 'explainConnection',
		format: 'TREE',
		schema: null,
		connectionId: 5,
	});
});

test('replication and administration have a few general nodes with typed data', () => {
	assertSameAst(["CHANGE MASTER TO MASTER_HOST = 'h'", "CHANGE REPLICATION SOURCE TO MASTER_HOST = 'h'"]);
	assertSameAst(['START SLAVE', 'START REPLICA']);
	assertSameAst(["PURGE MASTER LOGS TO 'f'", "PURGE BINARY LOGS TO 'f'"]);
	assertSameAst(['KILL 5', 'KILL CONNECTION 5']);
	assert.deepEqual(
		statementData(
			"CHANGE REPLICATION SOURCE TO SOURCE_HOST = 'h', SOURCE_PORT = 3306, IGNORE_SERVER_IDS = (1, 2) FOR CHANNEL 'c'",
		),
		{
			kind: 'changeReplication',
			target: 'source',
			options: [
				{ kind: 'replicationOption', name: 'SOURCE_HOST', value: string('h') },
				{ kind: 'replicationOption', name: 'SOURCE_PORT', value: integer(3306) },
				{
					kind: 'replicationOption',
					name: 'IGNORE_SERVER_IDS',
					value: { kind: 'replicationList', items: [integer(1), integer(2)] },
				},
			],
			channel: 'c',
		},
	);
	assert.deepEqual(statementData('FLUSH LOCAL HOSTS, USER_RESOURCES'), {
		kind: 'flush',
		isLocal: true,
		options: [
			{ kind: 'flushOption', option: 'hosts', channel: null },
			{ kind: 'flushOption', option: 'userResources', channel: null },
		],
	});
	assert.deepEqual(statementData('FLUSH RELAY LOGS FOR CHANNEL c'), {
		kind: 'flush',
		isLocal: false,
		options: [{ kind: 'flushOption', option: 'relayLogs', channel: 'c' }],
	});
	assert.deepEqual(
		fields(
			'ANALYZE NO_WRITE_TO_BINLOG TABLE t UPDATE HISTOGRAM ON a, b WITH 8 BUCKETS',
			'operation',
			'isLocal',
			'histogram',
		),
		{
			operation: 'analyze',
			isLocal: true,
			histogram: { kind: 'histogram', action: 'update', columns: ['a', 'b'], buckets: 8, updateMode: null, data: null },
		},
	);
	assert.deepEqual(statementData("INSTALL COMPONENT 'file://a' SET GLOBAL x = 1"), {
		kind: 'install',
		objectType: 'component',
		names: ['file://a'],
		library: null,
		settings: [{
			kind: 'variableSetting',
			variable: { kind: 'settingVariable', scope: 'global', name: ['x'] },
			value: integer(1),
		}],
	});
	assert.deepEqual(statementData('LOAD INDEX INTO CACHE t PARTITION (ALL) INDEX (a, PRIMARY) IGNORE LEAVES'), {
		kind: 'loadIndex',
		tables: [{
			kind: 'keyCacheTable',
			table: ['t'],
			partitions: [],
			isAllPartitions: true,
			indexes: ['a', 'PRIMARY'],
			hasIndexList: true,
			isIgnoringLeaves: true,
		}],
	});
	assert.deepEqual(statementData('ALTER INSTANCE RELOAD TLS FOR CHANNEL mysql_main NO ROLLBACK ON ERROR'), {
		kind: 'alterInstance',
		action: 'reloadTls',
		component: null,
		feature: null,
		channel: 'mysql_main',
		hasRollbackOnError: false,
	});
});
