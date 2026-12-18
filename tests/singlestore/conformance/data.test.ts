import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

interface PageStatements {
	readonly page: string;
	readonly statements: readonly string[];
}

const pages = JSON.parse(readFileSync(new URL('statements.json', import.meta.url), 'utf8')) as PageStatements[];
const sources = readFileSync(new URL('../../../dialects/singlestore/sources.md', import.meta.url), 'utf8');

test('each page of the statements is a page of dialects/singlestore/sources.md, once, with statements', () => {
	assert.deepEqual(pages.filter((item) => !sources.includes(item.page)).map((item) => item.page), []);
	assert.equal(new Set(pages.map((item) => item.page)).size, pages.length);
	assert.deepEqual(pages.filter((item) => item.statements.length === 0).map((item) => item.page), []);
});

test('each statement stands once in the statements', () => {
	const statements = pages.flatMap((item) => item.statements);
	assert.deepEqual(statements.filter((sql, index) => statements.indexOf(sql) !== index), []);
});
