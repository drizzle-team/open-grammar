import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AstBuildError } from '../../../dialects/duckdb/src/index.ts';
import { assertSameAst, ast, data, integer, string } from './helpers.ts';

function kindOf(sql: string): string {
	return ast(sql).kind;
}

test('each statement kind of DuckDB has a node', () => {
	const kinds: Record<string, string> = {
		'INSERT OR REPLACE INTO t BY NAME SELECT 1 AS a ON CONFLICT DO NOTHING RETURNING *': 'insert',
		'UPDATE t SET a = 1 FROM u WHERE t.b = u.b RETURNING a': 'update',
		'DELETE FROM t USING u WHERE t.a = u.a': 'delete',
		'TRUNCATE t': 'truncate',
		'MERGE INTO t USING s ON t.id = s.id WHEN MATCHED THEN UPDATE SET a = s.a WHEN NOT MATCHED THEN INSERT VALUES (s.id, s.a)':
			'merge',
		"CREATE OR REPLACE TEMP TABLE t (a INTEGER PRIMARY KEY, b VARCHAR DEFAULT 'x', c AS (a + 1))": 'createTable',
		'CREATE TABLE t AS SELECT 1': 'createTableAs',
		'CREATE VIEW v AS SELECT 1': 'createView',
		'CREATE UNIQUE INDEX i ON t (a)': 'createIndex',
		'CREATE SEQUENCE s START 1 INCREMENT BY 2 CYCLE': 'createSequence',
		'ALTER SEQUENCE s RESTART WITH 5': 'alterSequence',
		'CREATE SCHEMA IF NOT EXISTS db.s': 'createSchema',
		'CREATE MACRO m(a, b := 2) AS a + b': 'createMacro',
		"CREATE TYPE mood AS ENUM ('sad', 'ok')": 'createType',
		"CREATE PERSISTENT SECRET s IN storage (TYPE s3, KEY_ID 'k')": 'createSecret',
		'DROP SECRET s': 'dropSecret',
		'CREATE TRIGGER tr AFTER INSERT ON t FOR EACH ROW INSERT INTO log SELECT 1': 'createTrigger',
		'DROP TABLE IF EXISTS a, b CASCADE': 'drop',
		'ALTER TABLE t ADD COLUMN c INTEGER': 'alterTable',
		'ALTER TABLE t RENAME TO u': 'alterTable',
		'ALTER TABLE t SET SCHEMA s': 'alterTable',
		'ALTER SCHEMA s RENAME TO r': 'alterSchema',
		'ALTER DATABASE d SET ALIAS TO e': 'alterDatabase',
		"COMMENT ON TABLE t IS 'x'": 'comment',
		"COPY t (a) FROM 'x.csv' (FORMAT csv, HEADER)": 'copy',
		'COPY FROM DATABASE a TO b': 'copyDatabase',
		"EXPORT DATABASE 'dir' (FORMAT parquet)": 'exportDatabase',
		"IMPORT DATABASE 'dir'": 'importDatabase',
		"ATTACH 'file.db' AS f (READ_ONLY)": 'attach',
		'DETACH f': 'detach',
		'USE f.main': 'use',
		'LOAD httpfs': 'loadExtension',
		'FORCE INSTALL httpfs FROM community': 'installExtension',
		'UPDATE EXTENSIONS': 'updateExtensions',
		"CREATE EXTENSION REPOSITORY r WITH PREFIX 'https://x'": 'createExtensionRepository',
		'DROP EXTENSION REPOSITORY r': 'drop',
		"PRAGMA table_info('t')": 'pragma',
		"CALL pragma_table_info('t')": 'call',
		'SET threads = 4': 'setVariable',
		'RESET threads': 'resetVariable',
		CHECKPOINT: 'checkpoint',
		'VACUUM ANALYZE t': 'vacuum',
		'ANALYZE t': 'vacuum',
		'BEGIN TRANSACTION READ ONLY': 'beginTransaction',
		COMMIT: 'commitTransaction',
		ABORT: 'rollbackTransaction',
		'PREPARE p AS SELECT $1': 'prepare',
		'EXECUTE p(1)': 'execute',
		'DEALLOCATE p': 'deallocate',
		'EXPLAIN ANALYZE SELECT 1': 'explain',
		'CREATE EXTERNAL RESOURCE quack AS q': 'createExternalResource',
		"REGISTER EXTERNAL RESOURCE quack AS q FROM 'x'": 'registerExternalResource',
		'DESTROY EXTERNAL RESOURCE q': 'destroyExternalResource',
		"ATTACH TO NEW TEMPORARY EXTERNAL RESOURCE 'quack@local' AS q": 'attachExternalResource',
		CONNECT: 'connect',
		DISCONNECT: 'disconnect',
		'SUMMARIZE t': 'select',
	};
	for (const [sql, kind] of Object.entries(kinds)) assert.equal(kindOf(sql), kind, sql);
});

test('macros: scalar and table macros with defaults and overloads, and FUNCTION is MACRO', () => {
	const macro = ast('CREATE MACRO m(a, b := 2) AS a + b, (a) AS a');
	assert.ok(macro.kind === 'createMacro' && macro.definitions.length === 2 && !macro.isTableMacro);
	assert.deepEqual(data(macro.kind === 'createMacro' ? macro.definitions[0].parameters[1] : null), {
		kind: 'macroParameter',
		name: 'b',
		type: null,
		defaultValue: integer(2),
	});
	const table = ast('CREATE MACRO t(x) AS TABLE SELECT x');
	assert.ok(table.kind === 'createMacro' && table.isTableMacro && table.definitions[0].body.kind === 'select');
	assertSameAst(['CREATE MACRO m() AS 1', 'CREATE FUNCTION m() AS 1']);
});

test('COPY, COMMENT, PREPARE and EXECUTE have the field names of Postgres', () => {
	const from = ast("COPY t FROM 'x.csv'");
	const to = ast("COPY t TO 'x.csv'");
	assert.ok(from.kind === 'copy' && from.isFrom && to.kind === 'copy' && !to.isFrom);
	assert.deepEqual(data(ast("COMMENT ON COLUMN t.a IS 'x'")), {
		kind: 'comment',
		objectType: 'column',
		object: { kind: 'objectName', name: ['t', 'a'] },
		comment: 'x',
	});
	assert.deepEqual(data(ast('EXECUTE p(1)')), { kind: 'execute', name: 'p', parameters: [integer(1)] });
});

test('COPY: the old options are the options of the list, and a name without quotes is a file name', () => {
	assertSameAst(["COPY t TO 'x.csv' (FORMAT csv, HEADER)", "COPY t TO 'x.csv' CSV HEADER"]);
	const copy = ast('COPY (SELECT 1) TO result.csv (PARTITION_BY (a, b), ORDER_BY (a DESC))');
	assert.ok(
		copy.kind === 'copy' && copy.query !== null && copy.file?.kind === 'stringLiteral'
			&& copy.file.value === 'result.csv',
	);
	assert.deepEqual(copy.kind === 'copy' && copy.options.map((option) => [option.name, option.value?.kind]), [[
		'partition_by',
		'row',
	], ['order_by', 'sortList']]);
});

test('SET and RESET: the scope, and the special forms with their setting names', () => {
	assert.deepEqual(data(ast("SET GLOBAL memory_limit = '1GB'")), {
		kind: 'setVariable',
		scope: 'global',
		name: 'memory_limit',
		values: [string('1GB')],
		isFromCurrent: false,
	});
	const zone = ast("SET TIME ZONE 'UTC'");
	assert.ok(zone.kind === 'setVariable' && zone.name === 'timezone');
	const variable = ast('SET VARIABLE x = 1');
	assert.ok(variable.kind === 'setVariable' && variable.scope === 'variable');
	assert.deepEqual(data(ast('RESET ALL')), { kind: 'resetVariable', scope: null, name: 'all' });
});

test('EXPLAIN: the words are options of the list', () => {
	assertSameAst(['EXPLAIN ANALYZE SELECT 1', 'EXPLAIN (ANALYZE) SELECT 1']);
	const explain = ast('EXPLAIN (FORMAT json) SELECT 1');
	assert.deepEqual(explain.kind === 'explain' && data(explain.options), [{
		kind: 'utilityOption',
		name: 'format',
		value: string('json'),
	}]);
});

test('triggers, secrets, sequences and ATTACH keep their parts', () => {
	const trigger = ast(
		'CREATE TRIGGER tr BEFORE UPDATE OF a, b ON t REFERENCING NEW TABLE AS n FOR EACH STATEMENT UPDATE t SET a = 1',
	);
	assert.ok(
		trigger.kind === 'createTrigger' && trigger.timing === 'before' && trigger.event === 'update'
			&& trigger.columns.length === 2 && trigger.forEach === 'statement' && trigger.referencing[0].isNew
			&& trigger.body.kind === 'update',
	);
	const secret = ast("CREATE OR REPLACE SECRET IF NOT EXISTS s (TYPE s3, KEY_ID 'k')");
	assert.ok(
		secret.kind === 'createSecret' && secret.hasOrReplace && secret.hasIfNotExists
			&& secret.options.map((option) => option.name).join() === 'type,key_id',
	);
	const sequence = ast('CREATE SEQUENCE s NO MAXVALUE NO CYCLE START WITH 5 OWNED BY t');
	const options = sequence.kind === 'createSequence' ? data(sequence.options) : null;
	assert.deepEqual(options, {
		kind: 'sequenceOptions',
		dataType: null,
		startValue: integer(5),
		restart: null,
		increment: null,
		minValue: null,
		maxValue: 'none',
		cache: null,
		isCyclic: false,
		ownedBy: ['t'],
		sequenceName: null,
	});
	for (
		const [text, words] of [
			['AS INTEGER AS BIGINT', 'AS'],
			['START 1 START 2', 'START'],
			['INCREMENT 1 INCREMENT 2', 'INCREMENT'],
			['MINVALUE 1 NO MINVALUE', 'MINVALUE'],
			['MAXVALUE 1 NO MAXVALUE', 'MAXVALUE'],
			['CACHE 1 CACHE 2', 'CACHE'],
			['CYCLE NO CYCLE', 'CYCLE'],
			['OWNED BY a OWNED BY b', 'OWNED BY'],
		]
	) {
		assert.throws(
			() => ast(`CREATE SEQUENCE s ${text}`),
			new AstBuildError(`The statement repeats ${words}, which the server rejects, so it has no AST.`),
			text,
		);
	}
	for (const text of ['SET GENERATED ALWAYS SET GENERATED ALWAYS', 'RESTART RESTART WITH 7']) {
		assert.throws(() => ast(`ALTER TABLE t ALTER a ${text}`), AstBuildError, text);
	}
	const attach = ast("ATTACH IF NOT EXISTS 'x.db' AS x (TYPE sqlite, READ_ONLY)");
	assert.ok(attach.kind === 'attach' && attach.alias === 'x' && attach.hasIfNotExists && attach.options.length === 2);
});

test('MERGE: the clauses and their actions', () => {
	const merge = ast(
		'MERGE INTO t USING s USING (id) WHEN MATCHED AND s.a > 1 THEN DELETE WHEN NOT MATCHED BY SOURCE THEN UPDATE SET a = 0 WHEN NOT MATCHED THEN INSERT BY NAME',
	);
	assert.ok(merge.kind === 'merge');
	assert.deepEqual(merge.kind === 'merge' && merge.whenClauses.map((clause) => [clause.match, clause.action.kind]), [
		['matched', 'mergeOtherAction'],
		['notMatchedBySource', 'mergeUpdate'],
		['notMatchedByTarget', 'mergeInsert'],
	]);
});
