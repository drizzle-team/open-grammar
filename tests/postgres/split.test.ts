import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { tokenize } from '../../dialects/postgres/src/lexer.ts';
import { splitStatements } from '../../dialects/postgres/src/split.ts';

function split(sql: string): { text: string; terminator: string | undefined }[] {
	const { tokens } = tokenize(sql);
	return splitStatements(tokens).map((range) => ({
		text: range.end > range.start ? sql.slice(tokens[range.start].start, tokens[range.end - 1].end) : '',
		terminator: range.terminator === undefined
			? undefined
			: sql.slice(tokens[range.terminator].start, tokens[range.terminator].end),
	}));
}

function statementTexts(sql: string): string[] {
	return split(sql).map((statement) => statement.text);
}

const createFunction = 'CREATE FUNCTION f() RETURNS int LANGUAGE sql';

describe('splitStatements', () => {
	test('splits at each ";"', () => {
		assert.deepEqual(split('select 1; select 2'), [
			{ text: 'select 1', terminator: ';' },
			{ text: 'select 2', terminator: undefined },
		]);
	});

	test('trims trivia and keeps the terminator index', () => {
		const sql = '  -- c\n select 1 /* x */ ;\n  ';
		const { tokens } = tokenize(sql);
		const ranges = splitStatements(tokens);
		assert.equal(ranges.length, 1);
		const range = ranges[0];
		assert.equal(tokens[range.start].kind, 'SELECT');
		assert.equal(tokens[range.end - 1].kind, 'ICONST');
		assert.equal(tokens[range.terminator as number].kind, ';');
	});

	test('returns empty statements, but no statement for trailing trivia', () => {
		assert.deepEqual(split(';; select 1;  '), [
			{ text: '', terminator: ';' },
			{ text: '', terminator: ';' },
			{ text: 'select 1', terminator: ';' },
		]);
		assert.deepEqual(split(''), []);
		assert.deepEqual(split('  -- only a comment'), []);
	});

	test('does not split inside parentheses', () => {
		assert.deepEqual(statementTexts('select (1; 2); select 3'), ['select (1; 2)', 'select 3']);
		assert.deepEqual(statementTexts('select 1); select 2'), ['select 1)', 'select 2']);
	});

	test('does not split at ";" inside strings, identifiers or comments', () => {
		assert.deepEqual(statementTexts(`select ';', ";", $$;$$ /* ; */ -- ;\n; select 2`), [
			`select ';', ";", $$;$$`,
			'select 2',
		]);
	});

	test('does not split inside BEGIN ATOMIC ... END', () => {
		const body = `${createFunction} BEGIN ATOMIC select 1; select 2; END`;
		assert.deepEqual(statementTexts(`${body}; select 3`), [body, 'select 3']);
	});

	test('handles CASE ... END and END used as a label inside a body', () => {
		const body =
			`CREATE OR REPLACE PROCEDURE p() LANGUAGE sql BEGIN ATOMIC select case when true then 1 end, 1 as end, t.end from t; insert into t values (1); END`;
		assert.deepEqual(statementTexts(`${body}; select 3`), [body, 'select 3']);
	});

	test('handles an empty body and nested bodies', () => {
		const empty = `${createFunction} BEGIN ATOMIC END`;
		assert.deepEqual(statementTexts(`${empty}; select 1`), [empty, 'select 1']);
		const nested = `${createFunction} BEGIN ATOMIC ${createFunction} BEGIN ATOMIC select 1; END; select 2; END`;
		assert.deepEqual(statementTexts(`${nested};select 3`), [nested, 'select 3']);
	});

	test('a body without END runs to the end of the input', () => {
		const sql = `${createFunction} BEGIN ATOMIC select 1; select 2;`;
		assert.deepEqual(split(sql), [{ text: sql, terminator: undefined }]);
	});

	test('BEGIN ATOMIC outside a routine does not start a body', () => {
		assert.deepEqual(statementTexts('select begin atomic from t; select 2'), [
			'select begin atomic from t',
			'select 2',
		]);
		assert.deepEqual(statementTexts('BEGIN; select 1; END'), ['BEGIN', 'select 1', 'END']);
	});
});

describe('splitStatements compared with Postgres', () => {
	let db: PGlite;

	before(async () => {
		db = await PGlite.create();
	});

	after(async () => {
		await db.close();
	});

	const scripts = [
		'select 1;; select 2; ;',
		`CREATE FUNCTION f1() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT CASE WHEN true THEN 1 END; SELECT 1 AS end; END; select f1();`,
		`create table t (x int); CREATE OR REPLACE PROCEDURE p1() LANGUAGE sql BEGIN ATOMIC insert into t values (1); insert into t select case x when 1 then 2 else 3 end from t; END; call p1(); select count(*) from t`,
		`CREATE PROCEDURE p2() LANGUAGE sql BEGIN ATOMIC END; call p2(); select 'a;b'; select $x$;$x$`,
		`CREATE FUNCTION f3() RETURNS int LANGUAGE sql RETURN 1; select f3()`,
	];
	for (const sql of scripts) {
		test(JSON.stringify(sql), async () => {
			const results = await db.exec(sql);
			const nonEmpty = statementTexts(sql).filter((text) => text !== '');
			assert.equal(nonEmpty.length, results.length);
		});
	}
});
