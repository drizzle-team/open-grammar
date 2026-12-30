import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { keywords } from '../../dialects/clickhouse/src/generated/keywords.ts';
import { parse } from '../../dialects/clickhouse/src/index.ts';

const errors = (sql: string, options = {}) => parse(sql, options).errors.map((error) => `${error.code} ${error.start}`);

test('every keyword of the grammar is a keyword of the parser, and the restricted ones are the words of ParserAlias', () => {
	const parserWords = new Set(
		(JSON.parse(readFileSync(new URL('conformance/keywords.json', import.meta.url), 'utf8')) as string[]).flatMap((
			keyword,
		) => keyword.toUpperCase().split(' ')),
	);
	assert.deepEqual(keywords.map((keyword) => keyword.name.toUpperCase()).filter((word) => !parserWords.has(word)), []);
	assert.equal(keywords.filter((keyword) => !keyword.isBareLabel).length, 47);
});

test('every keyword is a name where the parser cannot shift it', () => {
	assert.deepEqual(errors('SELECT select, key FROM where WHERE key = 1'), []);
	assert.deepEqual(errors('CREATE TABLE select (primary UInt8, default UInt8) ENGINE = Memory'), []);
	assert.deepEqual(errors('DROP TABLE if'), []);
});

test('an alias without AS cannot be a restricted word', () => {
	assert.deepEqual(errors('SELECT x key FROM t'), []);
	assert.deepEqual(errors('SELECT x where FROM t'), ['62 20']);
	assert.deepEqual(errors('SELECT 1 FROM t final'), []);
	assert.deepEqual(errors("SELECT 1 'x'"), ['62 9']);
});

test('INTERVAL and CASE are names when no construct follows them', () => {
	assert.deepEqual(errors('SELECT interval FROM t'), []);
	assert.deepEqual(errors("SELECT interval x, interval 1 + 2 day, interval '1 day'"), []);
	assert.deepEqual(errors('SELECT case FROM t WHERE case'), []);
});

test('implicit_select lets a statement be an expression', () => {
	assert.deepEqual(errors('1 + 2'), ['62 0']);
	assert.deepEqual(errors('1 + 2', { implicitSelect: true }), []);
});

test('the checks report what the upstream parser rejects after the syntax', () => {
	assert.deepEqual(errors('SELECT (x + 1) -> x'), ['62 15']);
	assert.deepEqual(errors('SELECT a ? b : c ? d : e'), ['62 24']);
	assert.deepEqual(errors("SELECT INTERVAL '1:60' HOUR TO MINUTE"), ['62 37']);
	assert.deepEqual(errors('SYSTEM FOO'), ['62 7']);
	assert.deepEqual(errors('CREATE TABLE t (x UInt8, PRIMARY KEY (x)) ENGINE = MergeTree PRIMARY KEY x'), ['36 0']);
	assert.deepEqual(errors('SELECT * FROM a JOIN b'), ['62 22']);
});
