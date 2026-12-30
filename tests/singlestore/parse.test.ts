import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from '../../dialects/singlestore/src/index.ts';

interface PageStatements {
	readonly page: string;
	readonly statements: readonly string[];
}

const pages = JSON.parse(
	readFileSync(new URL('conformance/statements.json', import.meta.url), 'utf8'),
) as PageStatements[];

const errors = (sql: string) => parse(sql).errors.map((error) => `${error.message} @${error.start}`);

test('each statement of conformance/statements.json parses as one statement without errors', () => {
	const failures = pages.flatMap(({ page, statements }) =>
		statements.flatMap((sql) => {
			const result = parse(sql);
			return result.errors.length === 0 && result.statements.length === 1
				? []
				: [{ page, sql, errors: errors(sql), statements: result.statements.length }];
		})
	);
	assert.deepEqual(failures, []);
});

test('the keywords that SingleStore adds stay names', () => {
	assert.deepEqual(errors('SELECT shard, sort, pipeline, test, version() FROM sync WHERE leaf = 1'), []);
	assert.deepEqual(errors('CREATE TABLE test (shard INT, sort INT, timeout INT, raise INT)'), []);
	assert.deepEqual(errors('SELECT a minus FROM t'), []);
	assert.deepEqual(errors('CREATE PROCEDURE p() AS BEGIN raise = 1; elsif = 2; END'), []);
});

test('the checks of MySQL still reject the text of MySQL', () => {
	assert.deepEqual(errors('CREATE TABLE t (a INT, KEY i ())'), ['syntax error near ")" @30']);
	assert.deepEqual(errors('DROP VIEW v FORCE'), ['syntax error near "FORCE" @12']);
	assert.deepEqual(errors('ANALYZE TABLE t INDEX'), ['syntax error near "INDEX" @16']);
	assert.deepEqual(errors('SELECT 1 FROM'), ['syntax error at the end of the statement @13']);
});

test('MySQL bodies keep DO of WHILE and of CREATE EVENT', () => {
	assert.deepEqual(errors('CREATE EVENT e ON SCHEDULE EVERY 1 DAY DO BEGIN SELECT 1; END'), []);
	assert.deepEqual(errors('CREATE PROCEDURE p() BEGIN WHILE 1 DO BEGIN END; END WHILE; END'), []);
});
