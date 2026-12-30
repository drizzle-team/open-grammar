import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { servers } from './servers.ts';

const directory = import.meta.dirname;
const readJson = <T>(name: string): T => JSON.parse(readFileSync(join(directory, name), 'utf8'));

type Answer = { accepted: true } | { accepted: false; code: number; message: string; position: number | null };
type Source = {
	suite: string;
	repository: string;
	commit: string;
	path: string;
	sha256: string;
	license: string;
	copyright: string;
};

const versions = servers.map((server) => server.version);

function checkAnswers(entries: Array<{ sql: string }>, answers: Array<Record<string, Answer>>) {
	assert.equal(answers.length, entries.length, 'Each statement has one answer object.');
	answers.forEach((byVersion, index) => {
		assert.deepEqual(
			Object.keys(byVersion).sort(),
			[...versions].sort(),
			`Statement ${index} has an answer for each version.`,
		);
		for (const answer of Object.values(byVersion)) {
			if (answer.accepted) {
				assert.deepEqual(answer, { accepted: true });
				continue;
			}
			assert.equal(typeof answer.code, 'number');
			assert.equal(typeof answer.message, 'string');
			const sql = entries[index].sql;
			assert.ok(
				answer.position === null
					|| (Number.isInteger(answer.position) && answer.position >= 0 && answer.position <= sql.length),
			);
		}
	});
}

test('each ported statement names its source file and line', () => {
	const sources = readJson<Source[]>('sources.json');
	const statements = readJson<Array<{ file: string; line: number; sql: string; sqlMode?: string }>>('ported.json');
	const files = new Map(sources.map((source) => [`${source.repository}/${source.path}`, source]));
	for (const source of sources) {
		assert.match(source.commit, /^[0-9a-f]{40}$/);
		assert.match(source.sha256, /^[0-9a-f]{64}$/);
		assert.equal(source.license, 'Apache-2.0');
		assert.ok(source.copyright.length > 0);
	}
	assert.ok(statements.length > 0);
	for (const statement of statements) {
		assert.ok(files.has(statement.file), `${statement.file} is listed in sources.json.`);
		assert.ok(Number.isInteger(statement.line) && statement.line > 0);
		assert.equal(typeof statement.sql, 'string');
	}
	const suites = new Set(sources.map((source) => source.suite));
	assert.deepEqual([...suites].sort(), ['dolt', 'tidb', 'vitess']);
});

test('each ported statement has an answer for each server version', () => {
	checkAnswers(readJson('ported.json'), readJson('ported-oracle.json'));
});

test('each statement of our own names its family and has an answer for each server version', () => {
	const statements = readJson<Array<{ family: string; sql: string }>>('extra.sql.json');
	assert.ok(statements.length > 0);
	for (const statement of statements) assert.ok(statement.family.length > 0 && statement.sql.trim().length > 0);
	checkAnswers(statements, readJson('extra-oracle.json'));
});

test('the keyword list has a reserved flag for each version that knows the word', () => {
	const keywords = readJson<Array<{ word: string; reserved: Record<string, boolean> }>>('keywords.json');
	assert.ok(keywords.length > 500);
	for (const keyword of keywords) {
		assert.match(keyword.word, /^[A-Z_0-9]+$/);
		const known = Object.keys(keyword.reserved);
		assert.ok(known.length > 0 && known.every((version) => versions.includes(version)));
	}
	const select = keywords.find((keyword) => keyword.word === 'SELECT');
	assert.deepEqual(select?.reserved, Object.fromEntries(versions.map((version) => [version, true])));
});

test('each structure case has the grouping that each server version printed', () => {
	const cases = readJson<Array<{ expression: string; sqlMode?: string; printed: Record<string, string> }>>(
		'structure.json',
	);
	assert.ok(cases.length > 0);
	for (const structureCase of cases) assert.deepEqual(Object.keys(structureCase.printed).sort(), [...versions].sort());
});
