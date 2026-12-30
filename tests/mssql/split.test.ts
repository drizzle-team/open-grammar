import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from '../../dialects/mssql/src/index.ts';

const texts = (sql: string) =>
	parse(sql).statements.map((statement) => sql.slice(statement.start, statement.terminator?.end ?? statement.end));

test('a statement ends where the next token cannot continue it, with or without a semicolon', () => {
	assert.deepEqual(texts('SELECT 1 SELECT 2; UPDATE t SET a = 1 DELETE FROM t'), [
		'SELECT 1',
		'SELECT 2;',
		'UPDATE t SET a = 1',
		'DELETE FROM t',
	]);
	assert.deepEqual(texts('SELECT a b FROM t (NOLOCK) WHERE a = 1 PRINT 1'), [
		'SELECT a b FROM t (NOLOCK) WHERE a = 1',
		'PRINT 1',
	]);
	assert.deepEqual(texts('DECLARE @a int SET @a = 1 SELECT @a'), ['DECLARE @a int', 'SET @a = 1', 'SELECT @a']);
});

test('GO ends a batch and is a statement of its own, with its count', () => {
	assert.deepEqual(texts('SELECT 1\nGO 3\nSELECT 2\ngo'), ['SELECT 1', 'GO 3', 'SELECT 2', 'go']);
});

test('a block, a branch and a procedure are one statement each, and a procedure runs to the end of the batch', () => {
	assert.deepEqual(texts('IF 1 = 1 SELECT 1; ELSE SELECT 2 SELECT 3'), [
		'IF 1 = 1 SELECT 1; ELSE SELECT 2',
		'SELECT 3',
	]);
	assert.deepEqual(texts('BEGIN TRY SELECT 1 END TRY BEGIN CATCH SELECT 2 END CATCH WHILE 1 = 0 BREAK'), [
		'BEGIN TRY SELECT 1 END TRY BEGIN CATCH SELECT 2 END CATCH',
		'WHILE 1 = 0 BREAK',
	]);
	assert.deepEqual(texts('CREATE PROCEDURE p AS SELECT 1; CREATE TABLE t (a int)\nGO\nSELECT 2'), [
		'CREATE PROCEDURE p AS SELECT 1; CREATE TABLE t (a int)',
		'GO',
		'SELECT 2',
	]);
});

test('a statement with a syntax error runs to the next word that starts a statement', () => {
	assert.deepEqual(texts('SELECT a FROM WHERE x SELECT 2'), ['SELECT a FROM WHERE x', 'SELECT 2']);
	assert.deepEqual(parse('SELECT a FROM WHERE x SELECT 2').errors.map((error) => error.start), [14]);
});

test('a block or a procedure with a syntax error in its body stays one statement with one error', () => {
	const cases: [string, string[]][] = [
		['BEGIN\n\tSELECT * FROM\nEND\nSELECT 2', ['BEGIN\n\tSELECT * FROM\nEND', 'SELECT 2']],
		['BEGIN SELECT a FROM t WHERE a = END; SELECT 2', ['BEGIN SELECT a FROM t WHERE a = END;', 'SELECT 2']],
		['WHILE 1 = 1 BEGIN SET @a = IF @a > 1 BREAK END SELECT 1', [
			'WHILE 1 = 1 BEGIN SET @a = IF @a > 1 BREAK END',
			'SELECT 1',
		]],
		['BEGIN SELECT CASE WHEN a = 1 THEN 1 END FROM WHERE END SELECT 2', [
			'BEGIN SELECT CASE WHEN a = 1 THEN 1 END FROM WHERE END',
			'SELECT 2',
		]],
		['IF 1 = 1 BEGIN SELECT FROM END ELSE BEGIN SELECT 2 END SELECT 3', [
			'IF 1 = 1 BEGIN SELECT FROM END ELSE BEGIN SELECT 2 END',
			'SELECT 3',
		]],
		['BEGIN TRY SELECT * FROM END TRY BEGIN CATCH SELECT 1 END CATCH SELECT 2', [
			'BEGIN TRY SELECT * FROM END TRY BEGIN CATCH SELECT 1 END CATCH',
			'SELECT 2',
		]],
		['BEGIN BEGIN TRAN UPDATE t SET END COMMIT END SELECT 2', [
			'BEGIN BEGIN TRAN UPDATE t SET END COMMIT END',
			'SELECT 2',
		]],
		['CREATE PROCEDURE p AS SELECT * FROM t WHERE SELECT 2\nGO\nSELECT 3', [
			'CREATE PROCEDURE p AS SELECT * FROM t WHERE SELECT 2',
			'GO',
			'SELECT 3',
		]],
		['CREATE OR ALTER TRIGGER r ON t AFTER INSERT AS BEGIN UPDATE t SET a = END\nGO\nSELECT 3', [
			'CREATE OR ALTER TRIGGER r ON t AFTER INSERT AS BEGIN UPDATE t SET a = END',
			'GO',
			'SELECT 3',
		]],
	];
	for (const [sql, statements] of cases) {
		const result = parse(sql);
		assert.deepEqual(texts(sql), statements, sql);
		assert.equal(result.errors.length, 1, sql);
		assert.equal(result.statements[0].errors.length, 1, sql);
	}
});

test('a block without its END in the batch ends at the next statement word after the error', () => {
	assert.deepEqual(texts('BEGIN SELECT * FROM t WHERE\nSELECT 2'), ['BEGIN SELECT * FROM t WHERE', 'SELECT 2']);
	assert.deepEqual(texts('BEGIN TRAN SELECT FROM SELECT 2'), ['BEGIN TRAN', 'SELECT FROM', 'SELECT 2']);
	assert.deepEqual(texts('BEGIN SELECT CASE WHEN a = 1 THEN 1 FROM t END SELECT 2'), [
		'BEGIN SELECT CASE WHEN a = 1 THEN 1 FROM t END',
		'SELECT 2',
	]);
});

test('each statement parses alone as it parses in its batch', () => {
	const sql =
		"SELECT a FROM t WITH (NOLOCK) WHERE a AT TIME ZONE 'UTC' > 1 INSERT t (a) SELECT 1 EXEC p 1, @b = @c OUTPUT RETURN";
	const together = parse(sql).statements.map((statement) => statement.cst);
	const alone = texts(sql).map((text) => parse(text).statements[0].cst.children.length);
	assert.equal(together.length, 4);
	assert.deepEqual(alone, together.map((cst) => cst.children.length));
	for (const text of texts(sql)) assert.deepEqual(parse(text).errors, []);
});

test('the words that the filter joins stay apart where a statement ends between them', () => {
	assert.deepEqual(texts('SELECT 1 AS start UPDATE t SET a = 1'), ['SELECT 1 AS start', 'UPDATE t SET a = 1']);
	assert.deepEqual(texts('SELECT x after INSERT t VALUES (1)'), ['SELECT x after', 'INSERT t VALUES (1)']);
	assert.deepEqual(parse('MERGE range USING s ON t.a = s.a WHEN MATCHED THEN DELETE;').errors, []);
	assert.deepEqual(
		parse('ALTER PARTITION FUNCTION f() MERGE RANGE (1) ALTER FULLTEXT INDEX ON t START UPDATE POPULATION').errors,
		[],
	);
});
