import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { corpusFiles } from './compare.ts';
import { servers } from './servers.ts';

type Answer = { accepted: true } | { accepted: false; code: number; message: string; position: number | null };

const versions = servers.map((server) => server.version).sort();
const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8'));

test('each statement of the corpus has an answer of each MariaDB version', () => {
	for (const [statementsPath, answersPath] of corpusFiles) {
		const statements = readJson<Array<{ sql: string }>>(statementsPath);
		const answers = readJson<Array<Record<string, Answer>>>(answersPath);
		assert.equal(answers.length, statements.length, answersPath);
		answers.forEach((byVersion, index) => {
			assert.deepEqual(Object.keys(byVersion).sort(), versions, `${answersPath}: statement ${index}`);
			for (const answer of Object.values(byVersion)) {
				if (answer.accepted) continue;
				const sql = statements[index].sql;
				assert.ok(
					Number.isInteger(answer.code)
						&& (answer.position === null || (answer.position >= 0 && answer.position <= sql.length)),
					`${answersPath}: statement ${index}`,
				);
			}
		});
	}
});

test('each statement of our own names its family', () => {
	const statements = readJson<Array<{ family: string; sql: string }>>(join(import.meta.dirname, 'mariadb.sql.json'));
	assert.ok(statements.length > 300);
	for (const statement of statements) {
		assert.ok(statement.family.length > 0 && statement.sql.trim().length > 0, statement.sql);
	}
});

test('the keyword list has the uses of each version that knows the word', () => {
	const keywords = readJson<
		Array<{ word: string; uses: Record<string, { column: boolean; alias: boolean; bareAlias: boolean }> }>
	>(join(import.meta.dirname, 'keywords.json'));
	assert.ok(keywords.length > 600);
	for (const keyword of keywords) {
		assert.match(keyword.word, /^[A-Z_][A-Z_0-9]*$/);
		assert.ok(Object.keys(keyword.uses).every((version) => versions.includes(version)), keyword.word);
	}
	assert.deepEqual(keywords.find((keyword) => keyword.word === 'SELECT')?.uses['13.1.2'], {
		column: false,
		alias: false,
		bareAlias: false,
	});
});

test('each structure case has the text that each MariaDB version printed', () => {
	const cases = readJson<Array<{ expression: string; printed: Record<string, string> }>>(
		join(import.meta.dirname, 'structure.json'),
	);
	assert.ok(cases.length > 0);
	for (const structureCase of cases) {
		assert.deepEqual(Object.keys(structureCase.printed).sort(), versions, structureCase.expression);
	}
});
