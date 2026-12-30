import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, parse } from '../../dialects/libsql/src/index.ts';
import { parse as parseSqlite } from '../../dialects/sqlite/src/index.ts';
import { openDatabase } from '../sqlite/conformance/database.ts';
import { readCorpus } from '../sqlite/conformance/oracle.ts';
import { libsqlStatements } from './ast/helpers.ts';

const sqlite = openDatabase();

/** The message of SQLite for a statement that its parser rejects, or null when it parses. */
function sqliteSyntaxError(sql: string): string | null {
	const { message } = sqlite.prepare(sql);
	return message !== null && /syntax error|incomplete input|unknown table option/.test(message) ? message : null;
}

test('libSQL parses each statement that it adds, and SQLite rejects each of them', () => {
	for (const sql of libsqlStatements) {
		assert.deepEqual(parse(sql).errors, [], sql);
		assert.ok(createDocument(sql).ast(0), sql);
		assert.notDeepEqual(parseSqlite(sql).errors, [], sql);
		assert.notEqual(sqliteSyntaxError(sql), null, sql);
	}
});

test('the words that libSQL adds stay names, as in SQLite', () => {
	for (
		const sql of [
			'CREATE TABLE function (language, random, readonly)',
			'SELECT random(), function.language FROM function WHERE readonly',
			'CREATE INDEX random ON function (language)',
			'BEGIN; COMMIT',
			'ALTER TABLE t ALTER COLUMN language DROP NOT NULL',
			'CREATE TABLE readonly (a) WITHOUT ROWID',
		]
	) {
		assert.deepEqual(parse(sql).errors, [], sql);
		assert.deepEqual(parseSqlite(sql).errors, [], sql);
	}
});

test('libSQL gives the errors of SQLite on each statement of the SQLite corpus', () => {
	const differences: string[] = [];
	for (const { sql } of readCorpus()) {
		const errors = (result: ReturnType<typeof parse>) =>
			result.errors.map(({ message, start, end }) => ({ message, start, end }));
		if (JSON.stringify(errors(parse(sql))) !== JSON.stringify(errors(parseSqlite(sql)))) differences.push(sql);
	}
	assert.deepEqual(differences, []);
});
